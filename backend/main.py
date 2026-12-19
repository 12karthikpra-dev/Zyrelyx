import shutil
import uuid
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, Response
from pydantic import BaseModel, Field

import json
import urllib.request
from backend.config import (
    DEFAULT_BATCH_SIZE,
    DEFAULT_DRIVE_FOLDER_ID,
    DEFAULT_EPOCHS,
    DEFAULT_IMGSZ,
    FRONTEND_ORIGIN,
    KAGGLE_API_TOKEN,
    MODELS_DIR,
    POLYHAVEN_API_URL,
    POLYHAVEN_USER_AGENT,
    ENABLE_PAID_3D_GENERATION,
    TRIPO_API_KEY,
    MESHY_API_KEY,
    RAW_DATA_DIR,
    UPLOADS_DIR,
    YOLO_BASE_MODEL,
)
from backend.dataset_catalog import get_dataset_catalog, get_integrations_status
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
from backend.ai_service import (
    analyze_and_propose_redesign,
    evaluate_visual_render,
    parse_prompt_edit_deterministic,
)
from ml.dataset_prep import prepare_dataset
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
    movement_id: Optional[str] = None
    room_type: Optional[str] = None


class ScoreLayoutRequest(BaseModel):
    items: List[Dict[str, Any]]
    dimensions: Dict[str, float]
    openings: List[Dict[str, Any]]
    movement_bias: Optional[Dict[str, int]] = None
    movement_id: Optional[str] = None


class PromptEditRequest(BaseModel):
    prompt: str
    items: List[Dict[str, Any]] = []
    movement_id: Optional[str] = None


class RedesignRequest(BaseModel):
    items: List[Dict[str, Any]] = []
    dimensions: Dict[str, float] = {"width": 4.8, "length": 3.9}
    openings: List[Dict[str, Any]] = []
    movement_id: Optional[str] = None
    instruction: Optional[str] = None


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
    return RedirectResponse(url=f"{FRONTEND_ORIGIN}/train?drive_connected=1")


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
async def infer_floorplan(file: UploadFile = File(...)) -> Dict[str, Any]:
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    suffix = Path(file.filename or "plan.jpg").suffix or ".jpg"
    saved_path = UPLOADS_DIR / f"{uuid.uuid4().hex[:10]}{suffix}"
    with open(saved_path, "wb") as out:
        shutil.copyfileobj(file.file, out)

    try:
        result = run_floorplan_inference(saved_path)
        result["saved_image_path"] = str(saved_path)
        return result
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.post("/api/layouts/generate")
def layouts_generate(payload: GenerateLayoutsRequest) -> Dict[str, Any]:
    alts = generate_layout_alternatives(
        detected_items=payload.detected_items,
        dimensions=payload.dimensions,
        openings=payload.openings,
        movement_bias=payload.movement_bias,
        movement_id=payload.movement_id,
        room_type=payload.room_type,
    )
    return {"layouts": alts}


@app.post("/api/layouts/score")
def layouts_score(payload: ScoreLayoutRequest) -> Dict[str, Any]:
    return score_layout(
        items=payload.items,
        dimensions=payload.dimensions,
        openings=payload.openings,
        movement_bias=payload.movement_bias,
        movement_id=payload.movement_id,
    )


@app.post("/api/ai/prompt-edit")
def ai_prompt_edit(payload: PromptEditRequest) -> Dict[str, Any]:
    return parse_prompt_edit_deterministic(
        prompt=payload.prompt,
        items=payload.items,
        movement_id=payload.movement_id,
    )


@app.post("/api/ai/redesign")
def ai_redesign(payload: RedesignRequest) -> Dict[str, Any]:
    return analyze_and_propose_redesign(
        items=payload.items,
        dimensions=payload.dimensions,
        openings=payload.openings,
        movement_id=payload.movement_id,
        instruction=payload.instruction,
    )


@app.post("/api/ai/visual-evaluate")
def ai_visual_evaluate(payload: RedesignRequest) -> Dict[str, Any]:
    return evaluate_visual_render(
        items=payload.items,
        dimensions=payload.dimensions,
        openings=payload.openings,
        movement_id=payload.movement_id,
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


# ---------------------------------------------------------------------------
# 6. Datasets, Provider Integrations & CC0 Asset APIs (LAYR_AI_Integration.md)
# ---------------------------------------------------------------------------
@app.get("/api/integrations/status")
def integrations_status() -> Dict[str, Any]:
    return get_integrations_status()


@app.get("/api/datasets/catalog")
def datasets_catalog() -> Dict[str, Any]:
    catalog = get_dataset_catalog()
    return {"datasets": catalog, "count": len(catalog)}


@app.get("/api/kaggle/models")
@app.get("/api/hf/models")
def kaggle_hf_models() -> Dict[str, Any]:
    return {
        "datasets": get_dataset_catalog(),
        "training_runs": list_training_runs(),
        "models": {
            "controlnet_models": ["BertChristiaens/controlnet-seg-room", "kujiale-ai/controlnet-layout"],
        },
    }


@app.post("/api/kaggle/inspect")
def kaggle_inspect(payload: Dict[str, Any]) -> Dict[str, Any]:
    slug = str(payload.get("slug") or "").strip()
    if not slug:
        raise HTTPException(status_code=400, detail="Provide a Kaggle dataset slug (owner/dataset).")
    token = KAGGLE_API_TOKEN or str(payload.get("kaggle_token") or "").strip()
    if not token:
        raise HTTPException(status_code=400, detail="KAGGLE_API_TOKEN is not configured on backend server.")
    req = urllib.request.Request(
        f"https://www.kaggle.com/api/v1/datasets/list/{slug}?pageSize=40",
        headers={"Authorization": f"Bearer {token}", "User-Agent": "LAYR-DatasetSync/1.0"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    files = data.get("datasetFiles") or []
    return {"slug": slug, "sample_count": len(files), "has_more": bool(data.get("nextPageToken")), "files": files[:30]}


@app.get("/api/assets/polyhaven")
def assets_polyhaven(t: str = Query("textures")) -> Dict[str, Any]:
    req = urllib.request.Request(
        f"{POLYHAVEN_API_URL}/v2/assets?type={t}",
        headers={"User-Agent": POLYHAVEN_USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    data = raw.get("data", raw) if isinstance(raw, dict) else {}
    items = [
        {"id": k, "name": v.get("name", k), "categories": v.get("categories", []), "tags": v.get("tags", [])}
        for k, v in list(data.items())[:24]
    ]
    return {"provider": "polyhaven-v2", "type": t, "assets": items}


@app.get("/api/assets/polyhaven/files/{asset_id}")
def assets_polyhaven_files(asset_id: str) -> Dict[str, Any]:
    req = urllib.request.Request(
        f"{POLYHAVEN_API_URL}/v2/files/{asset_id}",
        headers={"User-Agent": POLYHAVEN_USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


@app.get("/api/furniture/catalog")
def furniture_catalog() -> Dict[str, Any]:
    mf = Path(__file__).resolve().parent / "furniture_manifest.json"
    items = json.loads(mf.read_text(encoding="utf-8")) if mf.exists() else []
    return {"count": len(items), "items": items}


@app.post("/api/furniture/generate-model")
def furniture_generate_model(payload: Dict[str, Any]) -> Dict[str, Any]:
    if not ENABLE_PAID_3D_GENERATION:
        raise HTTPException(
            status_code=403,
            detail="Paid 3D generation is disabled (ENABLE_3D_GENERATION=false).",
        )
    if TRIPO_API_KEY:
        body = json.dumps({"type": "text_to_model", "prompt": str(payload.get("prompt") or "modern wood chair")}).encode("utf-8")
        req = urllib.request.Request(
            "https://api.tripo3d.ai/v2/openapi/task",
            data=body,
            headers={"Authorization": f"Bearer {TRIPO_API_KEY}", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            return {"provider": "tripo", "data": json.loads(resp.read().decode("utf-8"))}
    if MESHY_API_KEY:
        raise HTTPException(status_code=400, detail="Provide image_url for Meshy image-to-3d submission.")
    raise HTTPException(status_code=400, detail="Neither TRIPO_API_KEY nor MESHY_API_KEY is configured.")


@app.get("/api/integrations/health")
@app.get("/api/datasets/status")
@app.get("/api/models/status")
def integrations_health() -> Dict[str, Any]:
    intg = get_integrations_status()
    ds = get_dataset_catalog()
    return {
        "status": "ok",
        "integrations": intg,
        "datasetsCount": len(ds),
        "datasets": ds,
        "activeModelVersion": "roomfit-layr-v3",
    }


@app.post("/api/ai/chat")
def ai_chat(payload: Dict[str, Any]) -> Dict[str, Any]:
    return parse_prompt_edit_deterministic(
        prompt=str(payload.get("message") or payload.get("prompt") or ""),
        items=payload.get("items") or [],
        movement_id=payload.get("movement_id"),
    )
