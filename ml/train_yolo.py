import argparse
import shutil
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.config import MODELS_DIR, PROCESSED_DATA_DIR, YOLO_BASE_MODEL
from backend.database import create_training_run, update_training_run

_ACTIVE_TRAIN_LOCK = threading.Lock()


def detect_training_device() -> str:
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda:0"
    except Exception:
        pass
    return "cpu"


def run_yolo_training(
    run_id: str,
    dataset_id: str,
    epochs: int = 50,
    imgsz: int = 640,
    batch_size: int = 16,
    base_model: str = YOLO_BASE_MODEL,
) -> Dict[str, Any]:
    proc_dir = PROCESSED_DATA_DIR / dataset_id
    data_yaml = proc_dir / "data.yaml"
    if not data_yaml.exists():
        msg = (
            f"Prepared dataset YAML not found at {data_yaml}. "
            "Download images from Google Drive and run dataset preparation with valid labels first."
        )
        update_training_run(run_id, status="failed", error_message=msg, finished=True)
        raise FileNotFoundError(msg)

    try:
        import torch
        from ultralytics import YOLO
    except ImportError as exc:
        msg = (
            "ML dependencies (ultralytics / torch) are not installed. "
            "Run: pip install -r requirements.txt"
        )
        update_training_run(run_id, status="failed", error_message=msg, finished=True)
        raise RuntimeError(msg) from exc

    device_label = "0" if torch.cuda.is_available() else "cpu"
    metrics_history: List[Dict[str, Any]] = []

    try:
        model = YOLO(base_model)

        def on_fit_epoch_end(trainer) -> None:
            epoch_num = int(getattr(trainer, "epoch", 0)) + 1
            loss_items = getattr(trainer, "tloss", None)
            box_loss = float(loss_items[0]) if loss_items is not None and len(loss_items) > 0 else 0.0
            cls_loss = float(loss_items[1]) if loss_items is not None and len(loss_items) > 1 else 0.0
            dfl_loss = float(loss_items[2]) if loss_items is not None and len(loss_items) > 2 else 0.0

            m = getattr(trainer, "metrics", {}) or {}
            precision = float(m.get("metrics/precision(B)", 0.0))
            recall = float(m.get("metrics/recall(B)", 0.0))
            map50 = float(m.get("metrics/mAP50(B)", 0.0))
            map50_95 = float(m.get("metrics/mAP50-95(B)", 0.0))

            entry = {
                "epoch": epoch_num,
                "box_loss": round(box_loss, 4),
                "cls_loss": round(cls_loss, 4),
                "dfl_loss": round(dfl_loss, 4),
                "precision": round(precision, 4),
                "recall": round(recall, 4),
                "map50": round(map50, 4),
                "map50_95": round(map50_95, 4),
            }
            metrics_history.append(entry)
            update_training_run(
                run_id,
                current_epoch=epoch_num,
                metrics_history=metrics_history,
            )

        model.add_callback("on_fit_epoch_end", on_fit_epoch_end)

        runs_project = MODELS_DIR / "runs"
        runs_project.mkdir(parents=True, exist_ok=True)
        model.train(
            data=str(data_yaml),
            epochs=epochs,
            imgsz=imgsz,
            batch=batch_size,
            device=device_label,
            project=str(runs_project),
            name=run_id,
            exist_ok=True,
            verbose=False,
        )

        best_src = runs_project / run_id / "weights" / "best.pt"
        if not best_src.exists():
            best_src = runs_project / run_id / "weights" / "last.pt"
        if not best_src.exists():
            raise RuntimeError("Training finished but no model weights (best.pt / last.pt) were produced.")

        saved_run_weights = MODELS_DIR / f"roomfit_{run_id}_best.pt"
        active_weights = MODELS_DIR / "roomfit_best.pt"
        shutil.copy2(best_src, saved_run_weights)
        shutil.copy2(best_src, active_weights)

        # Evaluate on test split
        eval_model = YOLO(str(saved_run_weights))
        val_res = eval_model.val(data=str(data_yaml), split="test", imgsz=imgsz, device=device_label, verbose=False)
        box_metrics = getattr(val_res, "box", None)

        best_metrics = {
            "precision": round(float(getattr(box_metrics, "mp", 0.0)), 4) if box_metrics else 0.0,
            "recall": round(float(getattr(box_metrics, "mr", 0.0)), 4) if box_metrics else 0.0,
            "map50": round(float(getattr(box_metrics, "map50", 0.0)), 4) if box_metrics else 0.0,
            "map50_95": round(float(getattr(box_metrics, "map", 0.0)), 4) if box_metrics else 0.0,
        }

        update_training_run(
            run_id,
            status="completed",
            current_epoch=epochs,
            metrics_history=metrics_history,
            best_metrics=best_metrics,
            weights_path=str(saved_run_weights),
            finished=True,
        )
        return {
            "run_id": run_id,
            "status": "completed",
            "best_metrics": best_metrics,
            "weights_path": str(saved_run_weights),
        }
    except Exception as exc:
        update_training_run(
            run_id,
            status="failed",
            metrics_history=metrics_history,
            error_message=str(exc),
            finished=True,
        )
        raise


def start_training_background(
    dataset_id: str,
    epochs: int = 50,
    imgsz: int = 640,
    batch_size: int = 16,
    base_model: str = YOLO_BASE_MODEL,
) -> str:
    proc_yaml = PROCESSED_DATA_DIR / dataset_id / "data.yaml"
    if not proc_yaml.exists():
        raise FileNotFoundError(
            f"Dataset '{dataset_id}' is not prepared for training yet. Prepare a labeled dataset first."
        )

    run_id = uuid.uuid4().hex[:12]
    device = detect_training_device()
    create_training_run(
        run_id=run_id,
        dataset_id=dataset_id,
        epochs=epochs,
        imgsz=imgsz,
        batch_size=batch_size,
        base_model=base_model,
        device=device,
    )

    def _worker() -> None:
        with _ACTIVE_TRAIN_LOCK:
            try:
                run_yolo_training(
                    run_id=run_id,
                    dataset_id=dataset_id,
                    epochs=epochs,
                    imgsz=imgsz,
                    batch_size=batch_size,
                    base_model=base_model,
                )
            except Exception:
                # Error persisted inside SQLite by run_yolo_training
                pass

    t = threading.Thread(target=_worker, name=f"yolo-train-{run_id}", daemon=True)
    t.start()
    return run_id


def get_active_weights_path() -> Optional[Path]:
    active = MODELS_DIR / "roomfit_best.pt"
    if active.exists():
        return active
    candidates = sorted(MODELS_DIR.glob("roomfit_*_best.pt"), key=lambda p: p.stat().st_mtime, reverse=True)
    return candidates[0] if candidates else None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train YOLOv8 RoomFit AI detector")
    parser.add_argument("--dataset", required=True, help="Prepared dataset ID (Drive folder ID)")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--model", default=YOLO_BASE_MODEL)
    args = parser.parse_args()

    from backend.database import init_db

    init_db()
    rid = uuid.uuid4().hex[:12]
    create_training_run(rid, args.dataset, args.epochs, args.imgsz, args.batch, args.model, detect_training_device())
    result = run_yolo_training(rid, args.dataset, args.epochs, args.imgsz, args.batch, args.model)
    print(result)
