import os
from pathlib import Path
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
# Load backend/.env first (preferred server-side private secrets), then root .env fallback
load_dotenv(Path(__file__).resolve().parent / ".env")
load_dotenv(ROOT_DIR / ".env")


def _resolve_path(value: str, default_rel: str) -> Path:
    raw = value or default_rel
    p = Path(raw)
    if not p.is_absolute():
        p = (ROOT_DIR / p).resolve()
    return p


BACKEND_HOST = os.getenv("BACKEND_HOST", "127.0.0.1")
BACKEND_PORT = int(os.getenv("BACKEND_PORT", "8000"))
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

DATA_DIR = _resolve_path(os.getenv("DATA_DIR", ""), "data")
RAW_DATA_DIR = DATA_DIR / "raw"
PROCESSED_DATA_DIR = DATA_DIR / "processed"
MODELS_DIR = _resolve_path(os.getenv("MODELS_DIR", ""), "data/models")
UPLOADS_DIR = DATA_DIR / "uploads"
SQLITE_DB_PATH = _resolve_path(os.getenv("SQLITE_DB_PATH", ""), "data/roomfit.db")

DEFAULT_DRIVE_FOLDER_ID = os.getenv(
    "DEFAULT_DRIVE_FOLDER_ID", "1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q"
)
GOOGLE_OAUTH_CLIENT_SECRETS = _resolve_path(
    os.getenv("GOOGLE_OAUTH_CLIENT_SECRETS", ""),
    "backend/credentials/client_secrets.json",
)
GOOGLE_OAUTH_TOKEN_FILE = _resolve_path(
    os.getenv("GOOGLE_OAUTH_TOKEN_FILE", ""),
    "backend/credentials/token.json",
)
GOOGLE_OAUTH_REDIRECT_URI = os.getenv(
    "GOOGLE_OAUTH_REDIRECT_URI",
    "http://localhost:8000/api/drive/oauth/callback",
)
_sa_raw = os.getenv("GOOGLE_SERVICE_ACCOUNT_FILE", "").strip()
GOOGLE_SERVICE_ACCOUNT_FILE = _resolve_path(_sa_raw, "") if _sa_raw else None
GOOGLE_DRIVE_API_KEY = os.getenv("GOOGLE_DRIVE_API_KEY", "").strip() or None

YOLO_BASE_MODEL = os.getenv("YOLO_BASE_MODEL", "yolov8n.pt")
DEFAULT_EPOCHS = int(os.getenv("DEFAULT_EPOCHS", "50"))
DEFAULT_IMGSZ = int(os.getenv("DEFAULT_IMGSZ", "640"))
DEFAULT_BATCH_SIZE = int(os.getenv("DEFAULT_BATCH_SIZE", "16"))

# AI Providers, Dataset Tokens, and Asset APIs (server-side only; graceful fallback when absent)
DESIGN_PROVIDER = os.getenv("DESIGN_PROVIDER", "gemini").strip() or "gemini"
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip() or None
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip() or "gemini-3.8-flash"
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip() or None
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"
HF_TOKEN = os.getenv("HF_TOKEN", "").strip() or None
KAGGLE_API_TOKEN = os.getenv("KAGGLE_API_TOKEN", "").strip() or None
AMBIENTCG_API_KEY = os.getenv("AMBIENTCG_API_KEY", "").strip() or None
MESHY_API_KEY = os.getenv("MESHY_API_KEY", "").strip() or None
TRIPO_API_KEY = os.getenv("TRIPO_API_KEY", "").strip() or None
POLYHAVEN_API_URL = os.getenv("POLYHAVEN_API_URL", "https://api.polyhaven.com").strip().rstrip("/")
POLYHAVEN_USER_AGENT = os.getenv(
    "POLYHAVEN_USER_AGENT",
    "LAYR-InteriorStudio/1.0 (https://github.com/12karthikpra-dev/Zyrelyx; archviz scene builder)",
).strip()

ENABLE_AI_PLACEMENT = os.getenv("ENABLE_AI_PLACEMENT", "true").lower() == "true"
ENABLE_STYLE_MATCHING = os.getenv("ENABLE_STYLE_MATCHING", "true").lower() == "true"
ENABLE_REALISTIC_MATERIALS = os.getenv("ENABLE_REALISTIC_MATERIALS", "true").lower() == "true"
ENABLE_PAID_3D_GENERATION = (
    os.getenv("ENABLE_PAID_3D_GENERATION", os.getenv("ENABLE_3D_GENERATION", "false")).lower() == "true"
)
ENABLE_3D_GENERATION = ENABLE_PAID_3D_GENERATION

ROOMFIT_CLASSES = [
    "wall",
    "door",
    "window",
    "bed",
    "sofa",
    "table",
    "chair",
    "wardrobe",
    "desk",
]


def ensure_directories() -> None:
    for d in (
        DATA_DIR,
        RAW_DATA_DIR,
        PROCESSED_DATA_DIR,
        MODELS_DIR,
        UPLOADS_DIR,
        GOOGLE_OAUTH_CLIENT_SECRETS.parent,
    ):
        d.mkdir(parents=True, exist_ok=True)
