import shutil
import threading
import uuid
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, Response
from pydantic import BaseModel, Field

from backend.config import (
    DEFAULT_BATCH_SIZE,
    DEFAULT_DRIVE_FOLDER_ID,
    DEFAULT_EPOCHS,
    DEFAULT_IMGSZ,
    FRONTEND_ORIGIN,
    MODELS_DIR,
    RAW_DATA_DIR,
    UPLOADS_DIR,
    YOLO_BASE_MODEL,
)
from backend.database import (
    get_dataset,
    get_training_run,
    init_db,
    list_projects,
    list_training_runs,
    save_project_record,
    upsert_dataset,
)
from backend.drive_service import (
    DriveError,
    create_oauth_authorization_url,
    download_drive_folder,
    exchange_oauth_code,
    fetch_drive_thumbnail,
    get_auth_status,
    inspect_drive_folder,
)
from backend.optimizer import generate_layout_alternatives, score_layout
from ml.dataset_prep import prepare_dataset
from ml.drive_pattern_learner import (
    get_learned_patterns_summary,
    learn_patterns_from_drive,
    match_design_patterns,
)
from ml.infer_yolo import run_floorplan_inference
from ml.train_yolo import (
    detect_training_device,
    get_active_weights_path,
    start_training_background,
)

app = FastAPI(title="RoomFit AI API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN, "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _on_startup() -> None:
    init_db()
    if get_learned_patterns_summary() is None:
        def _bg_learn() -> None:
            try:
                learn_patterns_from_drive(DEFAULT_DRIVE_FOLDER_ID, sync_from_drive=True)
            except Exception:
                # Folder may require OAuth or local sync first; silent background attempt
                pass

        threading.Thread(target=_bg_learn, name="drive-pattern-sync", daemon=True).start()


class DriveFolderRequest(BaseModel):
    folder_link_or_id: str = DEFAULT_DRIVE_FOLDER_ID
    max_files: Optional[int] = None


class PrepareDatasetRequest(BaseModel):
    dataset_id: str
    augment: bool = True
    augment_copies: int = Field(default=1, ge=0, le=5)


class TrainStartRequest(BaseModel):
    dataset_id: str
    epochs: int = Field(default=DEFAULT_EPOCHS, ge=1, le=300)
    imgsz: int = Field(default=DEFAULT_IMGSZ, ge=256, le=1280)
    batch_size: int = Field(default=DEFAULT_BATCH_SIZE, ge=1, le=128)
    base_model: str = YOLO_BASE_MODEL


class GenerateLayoutsRequest(BaseModel):
    detected_items: List[Dict[str, Any]]
    dimensions: Dict[str, float]
    openings: List[Dict[str, Any]]
    movement_bias: Optional[Dict[str, int]] = None


class ScoreLayoutRequest(BaseModel):
    items: List[Dict[str, Any]]
    dimensions: Dict[str, float]
    openings: List[Dict[str, Any]]
    movement_bias: Optional[Dict[str, int]] = None


class ProjectPayload(BaseModel):
    id: str
    name: str
    source_kind: str = "upload"
    image_path: Optional[str] = None
    dimensions: Dict[str, float]
    openings: List[Dict[str, Any]] = []
    detected_items: List[Dict[str, Any]] = []
    selected_layout_id: Optional[str] = None
    selected_movement_id: str = "scandinavian-modern"
    editor_items: List[Dict[str, Any]] = []


@app.get("/api/health")
def health() -> Dict[str, Any]:
    active_weights = get_active_weights_path()
    return {
        "status": "ok",
        "device": detect_training_device(),
        "default_drive_folder_id": DEFAULT_DRIVE_FOLDER_ID,
        "drive_auth": get_auth_status(),
        "trained_weights_ready": active_weights is not None,
        "active_weights": active_weights.name if active_weights else None,
    }


# ---------------------------------------------------------------------------
# 1. Google Drive Integration
# ---------------------------------------------------------------------------
@app.get("/api/drive/auth-status")
def drive_auth_status() -> Dict[str, Any]:
    return get_auth_status()


@app.get("/api/drive/oauth/url")
def drive_oauth_url() -> Dict[str, str]:
    try:
        url, state = create_oauth_authorization_url()
        return {"auth_url": url, "state": state}
    except DriveError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.get("/api/drive/oauth/callback")
def drive_oauth_callback(code: str = Query(...)) -> RedirectResponse:
    try:
        exchange_oauth_code(code)
    except Exception as err:
        raise HTTPException(status_code=400, detail=f"Google OAuth callback failed: {err}") from err
    return RedirectResponse(url=f"{FRONTEND_ORIGIN}/upload?drive_synced=1")


@app.post("/api/drive/inspect")
def drive_inspect(payload: DriveFolderRequest) -> Dict[str, Any]:
    try:
        info = inspect_drive_folder(payload.folder_link_or_id)
        info.pop("all_files", None)
        return info
    except DriveError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.post("/api/drive/download")
def drive_download(payload: DriveFolderRequest) -> Dict[str, Any]:
    try:
        res = download_drive_folder(payload.folder_link_or_id, max_files=payload.max_files)
        upsert_dataset(
            dataset_id=res["folder_id"],
            drive_folder_id=res["folder_id"],
            image_count=res["image_count"],
            has_labels=res["has_labels"],
            label_format=res["label_format"],
            local_path=res["local_path"],
        )
        return res
    except DriveError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.get("/api/drive/file/{file_id}/thumbnail")
def drive_thumbnail(file_id: str) -> Response:
    try:
        data, content_type = fetch_drive_thumbnail(file_id)
        return Response(content=data, media_type=content_type)
    except DriveError as err:
        raise HTTPException(status_code=404, detail=str(err)) from err


# ---------------------------------------------------------------------------
# 2. Dataset Preparation Pipeline
# ---------------------------------------------------------------------------
@app.post("/api/dataset/prepare")
def dataset_prepare(payload: PrepareDatasetRequest) -> Dict[str, Any]:
    try:
        report = prepare_dataset(
            dataset_id=payload.dataset_id,
            augment=payload.augment,
            augment_copies=payload.augment_copies,
        )
        upsert_dataset(
            dataset_id=payload.dataset_id,
            drive_folder_id=payload.dataset_id,
            image_count=report["validation_report"]["total_images"],
            has_labels=report["has_labels"],
            label_format=report["label_format"],
            local_path=str(RAW_DATA_DIR / payload.dataset_id),
            validation_report=report["validation_report"],
            split_counts=report["split_counts"],
            classes=report["classes"],
        )
        return report
    except (FileNotFoundError, ValueError) as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.post("/api/dataset/{dataset_id}/upload-labels")
async def dataset_upload_labels(dataset_id: str, file: UploadFile = File(...)) -> Dict[str, Any]:
    raw_dir = RAW_DATA_DIR / dataset_id
    raw_dir.mkdir(parents=True, exist_ok=True)
    fname = (file.filename or "labels.zip").lower()
    content = await file.read()

    if fname.endswith(".zip"):
        tmp_zip = raw_dir / "_uploaded_labels.zip"
        tmp_zip.write_bytes(content)
        with zipfile.ZipFile(tmp_zip, "r") as zf:
            zf.extractall(raw_dir)
        tmp_zip.unlink(missing_ok=True)
        return {"dataset_id": dataset_id, "message": "Extracted label archive into dataset folder."}
    elif fname.endswith((".json", ".xml", ".txt", ".yaml")):
        target = raw_dir / Path(file.filename or "annotations").name
        target.write_bytes(content)
        return {"dataset_id": dataset_id, "message": f"Saved {target.name} into dataset folder."}

    raise HTTPException(
        status_code=400,
        detail="Upload a .zip of YOLO/VOC/COCO labels or a single .json / .xml / .txt file.",
    )


@app.get("/api/dataset/{dataset_id}")
def dataset_status(dataset_id: str) -> Dict[str, Any]:
    ds = get_dataset(dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    return ds


# ---------------------------------------------------------------------------
# 3. Model Training & Weights Management
# ---------------------------------------------------------------------------
@app.post("/api/train/start")
def train_start(payload: TrainStartRequest) -> Dict[str, Any]:
    ds = get_dataset(payload.dataset_id)
    if ds and not ds.get("has_labels"):
        raise HTTPException(
            status_code=400,
            detail=(
                "Cannot start training: no annotation labels were found in this dataset. "
                "Label your images in Roboflow, CVAT, or Label Studio and run Prepare Dataset first."
            ),
        )
    try:
        run_id = start_training_background(
            dataset_id=payload.dataset_id,
            epochs=payload.epochs,
            imgsz=payload.imgsz,
            batch_size=payload.batch_size,
            base_model=payload.base_model,
        )
        return {"run_id": run_id, "status": "running"}
    except FileNotFoundError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.get("/api/train/runs")
def train_runs() -> Dict[str, Any]:
    return {"runs": list_training_runs()}


@app.get("/api/train/runs/{run_id}")
def train_run_detail(run_id: str) -> Dict[str, Any]:
    run = get_training_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail=f"Training run '{run_id}' not found.")
    return run


@app.get("/api/train/runs/{run_id}/weights")
def train_download_weights(run_id: str) -> FileResponse:
    run = get_training_run(run_id)
    if not run or not run.get("weights_path"):
        raise HTTPException(status_code=404, detail="Model weights are not available for this run.")
    wp = Path(run["weights_path"])
    if not wp.exists():
        raise HTTPException(status_code=404, detail="Weights file missing on disk.")
    return FileResponse(path=wp, filename=wp.name, media_type="application/octet-stream")


@app.post("/api/train/upload-weights")
async def train_upload_weights(file: UploadFile = File(...)) -> Dict[str, Any]:
    if not (file.filename or "").lower().endswith(".pt"):
        raise HTTPException(status_code=400, detail="Please upload a valid PyTorch/YOLO .pt weights file (e.g. best.pt).")
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    target = MODELS_DIR / "roomfit_best.pt"
    content = await file.read()
    target.write_bytes(content)
    return {"message": "Uploaded Colab/custom weights as active roomfit_best.pt", "weights_path": str(target)}


# ---------------------------------------------------------------------------
# 4. Inference & Layout Optimization
# ---------------------------------------------------------------------------
@app.post("/api/infer")
async def infer_floorplan(
    file: UploadFile = File(...),
    room_width_m: Optional[float] = Form(default=None),
    room_length_m: Optional[float] = Form(default=None),
    room_height_m: Optional[float] = Form(default=None),
    room_type: str = Form(default="Living Room"),
) -> Dict[str, Any]:
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    suffix = Path(file.filename or "plan.jpg").suffix or ".jpg"
    saved_path = UPLOADS_DIR / f"{uuid.uuid4().hex[:10]}{suffix}"
    with open(saved_path, "wb") as out:
        shutil.copyfileobj(file.file, out)

    try:
        result = run_floorplan_inference(
            saved_path,
            user_width_m=room_width_m,
            user_length_m=room_length_m,
            user_height_m=room_height_m,
            room_type=room_type,
        )
        result["saved_image_path"] = str(saved_path)
        try:
            result["design_pattern"] = match_design_patterns(saved_path.read_bytes())
        except Exception:
            result["design_pattern"] = None
        return result
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.get("/api/patterns")
def patterns_status() -> Dict[str, Any]:
    summary = get_learned_patterns_summary()
    return {
        "learned": summary is not None,
        "summary": summary,
    }


@app.post("/api/patterns/sync")
def patterns_sync(payload: DriveFolderRequest) -> Dict[str, Any]:
    try:
        return learn_patterns_from_drive(payload.folder_link_or_id, sync_from_drive=True)
    except (DriveError, FileNotFoundError, ValueError) as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.post("/api/layouts/generate")
def layouts_generate(payload: GenerateLayoutsRequest) -> Dict[str, Any]:
    alts = generate_layout_alternatives(
        detected_items=payload.detected_items,
        dimensions=payload.dimensions,
        openings=payload.openings,
        movement_bias=payload.movement_bias,
    )
    return {"layouts": alts}


@app.post("/api/layouts/score")
def layouts_score(payload: ScoreLayoutRequest) -> Dict[str, int]:
    return score_layout(
        items=payload.items,
        dimensions=payload.dimensions,
        openings=payload.openings,
        movement_bias=payload.movement_bias,
    )


# ---------------------------------------------------------------------------
# 5. Projects (SQLite)
# ---------------------------------------------------------------------------
@app.get("/api/projects")
def projects_list() -> Dict[str, Any]:
    return {"projects": list_projects()}


@app.post("/api/projects")
def projects_save(payload: ProjectPayload) -> Dict[str, Any]:
    return save_project_record(payload.model_dump())


@app.post("/api/style/reference")
async def reference_movement(file: UploadFile = File(...)):
    import joblib
    from ml.style_reference import features
    path = MODELS_DIR / "movement.joblib"
    if not path.exists():
        raise HTTPException(409, "Train the movement classifier with labeled reference rooms first.")
    raw = await file.read(12 * 1024 * 1024 + 1)
    if len(raw) > 12 * 1024 * 1024:
        raise HTTPException(413, "Choose an image smaller than 12 MB.")
    try:
        vector = features(raw)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    model = joblib.load(path)
    scores = model.predict_proba([vector])[0]
    return {"movements": [{"id": str(model.classes_[i]), "score": float(scores[i])}
                          for i in scores.argsort()[::-1][:3]]}
