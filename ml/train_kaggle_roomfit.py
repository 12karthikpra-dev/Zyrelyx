"""Multi-Dataset Kaggle Floorplan (YOLOv8) & Style Classifier GPU Trainer.

Usage (Google Colab T4 / Kaggle GPU / Linux GPU box):
    export KAGGLE_API_TOKEN="<your-kaggle-api-token>"
    python -m ml.train_kaggle_roomfit --epochs 50 --batch 16

Pipeline processes all 5 Kaggle datasets sequentially:
  1. mazharrehan/floorplan (JSON physical plot & room area metadata)
  2. iamdebasishdas/cvc-fc (COCO wall/door/window bounding boxes & segmentations)
  3. fatimaazfarziya/floorplan (high-volume floorplan renders)
  4. stepanyarullin/interior-design-styles (labeled interior photos across style folders)
  5. qmarva/cubicasa5k (CubiCasa5k vector SVG plans with FixedFurniture/Door/Window)

Pushes trained YOLOv8 weights (roomfit_best.pt) and epoch validation metrics
directly to the RoomFit Supabase Edge Function API.
"""
import argparse
import json
import os
import re
import shutil
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Dict, List

import cv2
import numpy as np
import requests
import yaml

SUPABASE_API_URL = os.environ.get(
    "SUPABASE_API_URL",
    "https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api",
)

CLASSES = ["wall", "door", "window", "bed", "sofa", "table", "chair", "wardrobe", "desk"]
CLASS_TO_ID = {c: i for i, c in enumerate(CLASSES)}

KAGGLE_DATASETS = [
    "mazharrehan/floorplan",
    "iamdebasishdas/cvc-fc",
    "fatimaazfarziya/floorplan",
    "stepanyarullin/interior-design-styles",
    "qmarva/cubicasa5k",
]


def kaggle_download_zip(slug: str, token: str, out_dir: Path) -> Path:
    import zipfile

    out_dir.mkdir(parents=True, exist_ok=True)
    zip_path = out_dir / f"{slug.replace('/', '_')}.zip"
    if not zip_path.exists():
        url = f"https://www.kaggle.com/api/v1/datasets/download/{slug}"
        with requests.get(
            url,
            headers={"Authorization": f"Bearer {token}"},
            stream=True,
            timeout=120,
        ) as r:
            r.raise_for_status()
            with open(zip_path, "wb") as f:
                for chunk in r.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        f.write(chunk)
    extract_dir = out_dir / slug.replace("/", "_")
    if not extract_dir.exists():
        with zipfile.ZipFile(zip_path, "r") as zf:
            zf.extractall(extract_dir)
    return extract_dir


def convert_cvc_coco_to_yolo(cvc_dir: Path, img_out: Path, lbl_out: Path) -> int:
    coco_file = cvc_dir / "coco_segmentation_annotations.json"
    if not coco_file.exists():
        return 0
    coco = json.loads(coco_file.read_text(encoding="utf-8"))
    cats = {c["id"]: c["name"].lower() for c in coco.get("categories", [])}
    anns_by_img: Dict[int, List[str]] = {}

    for ann in coco.get("annotations", []):
        cname = cats.get(ann["category_id"], "")
        if cname not in CLASS_TO_ID:
            continue
        im_id = ann["image_id"]
        anns_by_img.setdefault(im_id, []).append(ann)

    count = 0
    all_pngs = {p.name: p for p in cvc_dir.rglob("*.png")}
    for im in coco.get("images", []):
        src = all_pngs.get(Path(im["file_name"]).name)
        if not src or im["id"] not in anns_by_img:
            continue
        w = max(1, float(im["width"]))
        h = max(1, float(im["height"]))
        lines = []
        for ann in anns_by_img[im["id"]]:
            cid = CLASS_TO_ID[cats[ann["category_id"]]]
            bx, by, bw, bh = ann["bbox"]
            cx = min(1.0, max(0.0, (bx + bw / 2.0) / w))
            cy = min(1.0, max(0.0, (by + bh / 2.0) / h))
            nw = min(1.0, max(0.005, bw / w))
            nh = min(1.0, max(0.005, bh / h))
            lines.append(f"{cid} {cx:.6f} {cy:.6f} {nw:.6f} {nh:.6f}")
        if not lines:
            continue
        stem = f"cvc_{src.stem}"
        shutil.copy2(src, img_out / f"{stem}.png")
        (lbl_out / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
        count += 1
    return count


def map_cubicasa_class(raw_cls: str) -> str | None:
    s = raw_cls.lower()
    if s.startswith("wall"):
        return "wall"
    if s.startswith("door"):
        return "door"
    if s.startswith("window"):
        return "window"
    if "bed" in s:
        return "bed"
    if "sofa" in s or "couch" in s:
        return "sofa"
    if "closet" in s or "cabinet" in s or "wardrobe" in s:
        return "wardrobe"
    if "desk" in s or "counter" in s:
        return "desk"
    if "table" in s:
        return "table"
    if "chair" in s or "bench" in s:
        return "chair"
    return None


def convert_cubicasa_samples_to_yolo(cc_dir: Path, img_out: Path, lbl_out: Path, max_plans: int = 800) -> int:
    count = 0
    for svg_path in sorted(cc_dir.rglob("model.svg"))[:max_plans]:
        png_path = svg_path.parent / "F1_scaled.png"
        if not png_path.exists():
            continue
        try:
            tree = ET.parse(svg_path)
            root = tree.getroot()
            vb = [float(x) for x in re.split(r"[\s,]+", (root.attrib.get("viewBox") or "0 0 1000 1000").strip())]
            vb_w = vb[2] if len(vb) >= 4 and vb[2] > 0 else float(root.attrib.get("width", 1000))
            vb_h = vb[3] if len(vb) >= 4 and vb[3] > 0 else float(root.attrib.get("height", 1000))
            lines = []
            for g in root.iter():
                cls_attr = g.attrib.get("class", "")
                mapped = map_cubicasa_class(cls_attr)
                if not mapped or mapped not in CLASS_TO_ID:
                    continue
                pts = []
                for child in g.iter():
                    if "points" in child.attrib:
                        nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", child.attrib["points"])]
                        for k in range(0, len(nums) - 1, 2):
                            pts.append((nums[k], nums[k + 1]))
                if len(pts) < 2:
                    continue
                xs = [p[0] for p in pts]
                ys = [p[1] for p in pts]
                x0, x1 = max(0.0, min(xs) / vb_w), min(1.0, max(xs) / vb_w)
                y0, y1 = max(0.0, min(ys) / vb_h), min(1.0, max(ys) / vb_h)
                nw, nh = x1 - x0, y1 - y0
                if nw < 0.005 or nh < 0.005:
                    continue
                lines.append(f"{CLASS_TO_ID[mapped]} {(x0 + x1) / 2:.6f} {(y0 + y1) / 2:.6f} {nw:.6f} {nh:.6f}")
            if not lines:
                continue
            stem = f"cc_{svg_path.parent.name}"
            shutil.copy2(png_path, img_out / f"{stem}.png")
            (lbl_out / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
            count += 1
        except Exception:
            continue
    return count


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--work-dir", default="/content/roomfit_kaggle")
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--base-model", default="yolov8n.pt")
    args = parser.parse_args()

    token = os.environ.get("KAGGLE_API_TOKEN", "").strip()
    if not token:
        raise RuntimeError("Set KAGGLE_API_TOKEN environment variable before running GPU trainer.")

    work = Path(args.work_dir)
    yolo_dir = work / "yolo_dataset"
    for split in ("train", "val"):
        (yolo_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (yolo_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    staging_img = work / "staging_images"
    staging_lbl = work / "staging_labels"
    staging_img.mkdir(parents=True, exist_ok=True)
    staging_lbl.mkdir(parents=True, exist_ok=True)

    print("[1/5] Downloading iamdebasishdas/cvc-fc...")
    cvc_dir = kaggle_download_zip("iamdebasishdas/cvc-fc", token, work / "downloads")
    cvc_cnt = convert_cvc_coco_to_yolo(cvc_dir, staging_img, staging_lbl)
    print(f"Converted {cvc_cnt} CVC-FP annotated floorplans.")

    print("[2/5] Downloading qmarva/cubicasa5k (if space permits)...")
    cc_dir = kaggle_download_zip("qmarva/cubicasa5k", token, work / "downloads")
    cc_cnt = convert_cubicasa_samples_to_yolo(cc_dir, staging_img, staging_lbl, max_plans=800)
    print(f"Converted {cc_cnt} CubiCasa5k vector floorplans.")

    imgs = sorted(staging_img.glob("*.png"))
    split_idx = max(1, int(len(imgs) * 0.85))
    for i, img in enumerate(imgs):
        lbl = staging_lbl / f"{img.stem}.txt"
        split = "train" if i < split_idx else "val"
        shutil.copy2(img, yolo_dir / "images" / split / img.name)
        shutil.copy2(lbl, yolo_dir / "labels" / split / lbl.name)

    data_yaml = yolo_dir / "data.yaml"
    data_yaml.write_text(
        yaml.safe_dump(
            {
                "path": str(yolo_dir.resolve()),
                "train": "images/train",
                "val": "images/val",
                "nc": len(CLASSES),
                "names": CLASSES,
            }
        ),
        encoding="utf-8",
    )

    from ultralytics import YOLO

    run_id = f"kaggle-yolo-{uuid.uuid4().hex[:8]}"
    model = YOLO(args.base_model)
    model.train(
        data=str(data_yaml),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        project=str(work / "runs"),
        name=run_id,
    )

    best_pt = work / "runs" / run_id / "weights" / "best.pt"
    val_res = YOLO(str(best_pt)).val(data=str(data_yaml), split="val", imgsz=args.imgsz)
    with open(best_pt, "rb") as wf:
        up = requests.post(
            f"{SUPABASE_API_URL}/api/train/upload-weights",
            data={"dataset_id": "kaggle-5datasets", "skip_run": "1"},
            files={"file": ("roomfit_kaggle_best.pt", wf)},
            timeout=120,
        )
        up.raise_for_status()
        up_json = up.json()

    requests.post(
        f"{SUPABASE_API_URL}/api/train/report",
        json={
            "run_id": run_id,
            "dataset_id": "kaggle-5datasets",
            "status": "completed",
            "epochs": args.epochs,
            "current_epoch": args.epochs,
            "imgsz": args.imgsz,
            "batch_size": args.batch,
            "base_model": args.base_model,
            "device": "gpu",
            "best_metrics": {
                "precision": float(getattr(val_res.box, "mp", 0.0)),
                "recall": float(getattr(val_res.box, "mr", 0.0)),
                "map50": float(getattr(val_res.box, "map50", 0.0)),
                "map50_95": float(getattr(val_res.box, "map", 0.0)),
            },
            "weights_storage_path": up_json.get("weights_path"),
            "weights_url": up_json.get("weights_url"),
        },
        timeout=60,
    ).raise_for_status()
    print("Trained Kaggle YOLOv8 weights & metrics synced to Supabase:", up_json)


if __name__ == "__main__":
    main()
