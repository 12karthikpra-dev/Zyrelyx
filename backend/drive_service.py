import concurrent.futures
import html
import io
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaIoBaseDownload

from backend.config import (
    GOOGLE_DRIVE_API_KEY,
    GOOGLE_OAUTH_CLIENT_SECRETS,
    GOOGLE_OAUTH_REDIRECT_URI,
    GOOGLE_OAUTH_TOKEN_FILE,
    GOOGLE_SERVICE_ACCOUNT_FILE,
    RAW_DATA_DIR,
)

SCOPES = ["https://www.googleapis.com/auth/drive.readonly"]

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
ANNOTATION_SUGGESTIONS = [
    {
        "name": "Roboflow",
        "url": "https://roboflow.com",
        "note": "Upload your .jpg images, label classes (wall, door, window, bed, sofa, table, chair, wardrobe, desk), and export in YOLOv8 format.",
    },
    {
        "name": "CVAT",
        "url": "https://www.cvat.ai",
        "note": "Open-source bounding-box tool with YOLO 1.1 export and team review.",
    },
    {
        "name": "Label Studio",
        "url": "https://labelstud.io",
        "note": "Self-hosted labeling UI supporting YOLO .txt, COCO JSON, and Pascal VOC XML exports.",
    },
]


class DriveError(RuntimeError):
    """User-facing Google Drive error with actionable troubleshooting guidance."""


def extract_folder_id(link_or_id: str) -> str:
    raw = link_or_id.strip()
    if not raw:
        raise DriveError("Please provide a Google Drive folder URL or folder ID.")
    m = re.search(r"/folders/([a-zA-Z0-9_-]+)", raw)
    if m:
        return m.group(1)
    m = re.search(r"[?&]id=([a-zA-Z0-9_-]+)", raw)
    if m:
        return m.group(1)
    if re.fullmatch(r"[a-zA-Z0-9_-]{10,}", raw):
        return raw
    raise DriveError(
        f"Could not extract a valid Google Drive folder ID from '{link_or_id}'."
    )


def get_auth_status() -> Dict[str, Any]:
    oauth_configured = GOOGLE_OAUTH_CLIENT_SECRETS.exists()
    oauth_connected = False
    if GOOGLE_OAUTH_TOKEN_FILE.exists():
        try:
            creds = Credentials.from_authorized_user_file(
                str(GOOGLE_OAUTH_TOKEN_FILE), SCOPES
            )
            oauth_connected = bool(creds and (creds.valid or creds.refresh_token))
        except Exception:
            oauth_connected = False

    sa_configured = bool(
        GOOGLE_SERVICE_ACCOUNT_FILE and GOOGLE_SERVICE_ACCOUNT_FILE.exists()
    )
    api_key_configured = bool(GOOGLE_DRIVE_API_KEY)

    mode = (
        "oauth"
        if oauth_connected
        else "service_account"
        if sa_configured
        else "api_key"
        if api_key_configured
        else "public_fallback"
    )
    return {
        "mode": mode,
        "oauth_configured": oauth_configured,
        "oauth_connected": oauth_connected,
        "service_account_configured": sa_configured,
        "api_key_configured": api_key_configured,
    }


def create_oauth_authorization_url() -> Tuple[str, str]:
    if not GOOGLE_OAUTH_CLIENT_SECRETS.exists():
        raise DriveError(
            f"OAuth client_secrets.json not found at {GOOGLE_OAUTH_CLIENT_SECRETS}. "
            "Download OAuth 2.0 Web Client credentials from Google Cloud Console or use a public folder link."
        )
    flow = Flow.from_client_secrets_file(
        str(GOOGLE_OAUTH_CLIENT_SECRETS),
        scopes=SCOPES,
        redirect_uri=GOOGLE_OAUTH_REDIRECT_URI,
    )
    auth_url, state = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",
    )
    return auth_url, state


def exchange_oauth_code(code: str) -> None:
    if not GOOGLE_OAUTH_CLIENT_SECRETS.exists():
        raise DriveError("OAuth client_secrets.json is missing.")
    flow = Flow.from_client_secrets_file(
        str(GOOGLE_OAUTH_CLIENT_SECRETS),
        scopes=SCOPES,
        redirect_uri=GOOGLE_OAUTH_REDIRECT_URI,
    )
    flow.fetch_token(code=code)
    creds = flow.credentials
    GOOGLE_OAUTH_TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
    GOOGLE_OAUTH_TOKEN_FILE.write_text(creds.to_json(), encoding="utf-8")


def _build_drive_service():
    # 1. Try OAuth 2.0 persisted token
    if GOOGLE_OAUTH_TOKEN_FILE.exists():
        creds = Credentials.from_authorized_user_file(
            str(GOOGLE_OAUTH_TOKEN_FILE), SCOPES
        )
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
            GOOGLE_OAUTH_TOKEN_FILE.write_text(creds.to_json(), encoding="utf-8")
        if creds and creds.valid:
            return build("drive", "v3", credentials=creds, cache_discovery=False), "oauth"

    # 2. Try Service Account
    if GOOGLE_SERVICE_ACCOUNT_FILE and GOOGLE_SERVICE_ACCOUNT_FILE.exists():
        creds = service_account.Credentials.from_service_account_file(
            str(GOOGLE_SERVICE_ACCOUNT_FILE), scopes=SCOPES
        )
        return (
            build("drive", "v3", credentials=creds, cache_discovery=False),
            "service_account",
        )

    # 3. Try Public API Key
    if GOOGLE_DRIVE_API_KEY:
        return (
            build("drive", "v3", developerKey=GOOGLE_DRIVE_API_KEY, cache_discovery=False),
            "api_key",
        )

    return None, "public_fallback"


def _list_via_drive_api(service, folder_id: str, prefix: str = "") -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    page_token: Optional[str] = None
    query = f"'{folder_id}' in parents and trashed = false"

    while True:
        resp = (
            service.files()
            .list(
                q=query,
                pageSize=1000,
                pageToken=page_token,
                fields="nextPageToken, files(id, name, mimeType, size, thumbnailLink)",
                includeItemsFromAllDrives=True,
                supportsAllDrives=True,
            )
            .execute()
        )
        for f in resp.get("files", []):
            rel_name = f"{prefix}{f['name']}" if prefix else f["name"]
            if f.get("mimeType") == "application/vnd.google-apps.folder":
                items.extend(_list_via_drive_api(service, f["id"], f"{rel_name}/"))
            else:
                items.append({**f, "rel_path": rel_name})

        page_token = resp.get("nextPageToken")
        if not page_token:
            break
    return items


def _list_via_public_folder(folder_id: str, prefix: str = "") -> List[Dict[str, Any]]:
    """Fallback for publicly shared Drive folders ('Anyone with the link') without API credentials."""
    url = f"https://drive.google.com/embeddedfolderview?id={folder_id}#list"
    try:
        resp = requests.get(url, timeout=20)
    except requests.RequestException as exc:
        raise DriveError(f"Network error contacting Google Drive: {exc}") from exc

    if resp.status_code == 404:
        raise DriveError(
            "Google Drive folder not found (404). Verify the folder link/ID."
        )
    if resp.status_code in (401, 403):
        raise DriveError(
            "Google Drive folder is private. Either connect OAuth 2.0 / Service Account or set sharing to 'Anyone with the link'."
        )

    body = resp.text
    if "ServiceLogin" in resp.url or "Sign in" in body[:1200]:
        raise DriveError(
            "This Google Drive folder requires authentication. Connect OAuth 2.0 in Settings or set folder access to 'Anyone with the link'."
        )

    # Parse entries from embeddedfolderview HTML
    items: List[Dict[str, Any]] = []
    # Pattern matches folder/file links inside embeddedfolderview
    pattern = re.compile(
        r'id="entry-([a-zA-Z0-9_-]+)".*?<div class="flip-entry-title">([^<]+)</div>',
        re.DOTALL,
    )
    for file_id, raw_name in pattern.findall(body):
        name = html.unescape(raw_name.strip())
        rel_name = f"{prefix}{name}" if prefix else name
        # Check if this entry links to a subfolder
        if f"/folders/{file_id}" in body:
            items.extend(_list_via_public_folder(file_id, f"{rel_name}/"))
        else:
            ext = Path(name).suffix.lower()
            mime = (
                "image/jpeg"
                if ext in {".jpg", ".jpeg"}
                else "image/png"
                if ext == ".png"
                else "text/plain"
                if ext == ".txt"
                else "application/json"
                if ext == ".json"
                else "application/xml"
                if ext == ".xml"
                else "application/octet-stream"
            )
            items.append(
                {
                    "id": file_id,
                    "name": name,
                    "rel_path": rel_name,
                    "mimeType": mime,
                    "size": None,
                    "thumbnailLink": f"https://drive.google.com/thumbnail?id={file_id}&sz=w320",
                }
            )
    return items


def inspect_drive_folder(link_or_id: str) -> Dict[str, Any]:
    folder_id = extract_folder_id(link_or_id)
    service, auth_mode = _build_drive_service()

    try:
        if service is not None:
            all_files = _list_via_drive_api(service, folder_id)
        else:
            all_files = _list_via_public_folder(folder_id)
    except HttpError as err:
        status = getattr(err.resp, "status", 500)
        if status in (401, 403):
            raise DriveError(
                "Permission denied reading Drive folder. Make sure you signed in with Google OAuth, "
                "shared the folder with your service account, or made it 'Anyone with the link'."
            ) from err
        if status == 404:
            raise DriveError(f"Drive folder '{folder_id}' does not exist or is inaccessible.") from err
        raise DriveError(f"Google Drive API error ({status}): {err}") from err

    if not all_files:
        raise DriveError(
            "Drive folder is empty or inaccessible. If it is private, connect Google OAuth 2.0 or Service Account credentials."
        )

    images: List[Dict[str, Any]] = []
    yolo_txt: List[Dict[str, Any]] = []
    coco_json: List[Dict[str, Any]] = []
    voc_xml: List[Dict[str, Any]] = []
    other_files: List[Dict[str, Any]] = []

    for f in all_files:
        name_lower = f["name"].lower()
        ext = Path(name_lower).suffix
        mime = (f.get("mimeType") or "").lower()
        if ext in IMAGE_EXTS or mime.startswith("image/"):
            images.append(f)
        elif ext == ".txt" and name_lower not in {"classes.txt", "readme.txt", "notes.txt"}:
            yolo_txt.append(f)
        elif ext == ".json":
            coco_json.append(f)
        elif ext == ".xml":
            voc_xml.append(f)
        else:
            other_files.append(f)

    if not images:
        raise DriveError(
            f"Found {len(all_files)} file(s) in the Drive folder, but 0 supported images (.jpg, .jpeg, .png, .webp)."
        )

    has_labels = False
    label_format = "none"
    label_count = 0
    if yolo_txt:
        has_labels = True
        label_format = "yolo"
        label_count = len(yolo_txt)
    elif coco_json:
        has_labels = True
        label_format = "coco"
        label_count = len(coco_json)
    elif voc_xml:
        has_labels = True
        label_format = "pascal_voc"
        label_count = len(voc_xml)

    warning_message = None
    if not has_labels:
        warning_message = (
            f"Found {len(images)} images but 0 annotation files (no YOLO .txt, COCO .json, or Pascal VOC .xml labels). "
            "Annotate these images before training instead of guessing labels."
        )

    return {
        "folder_id": folder_id,
        "auth_mode": auth_mode,
        "total_files": len(all_files),
        "image_count": len(images),
        "label_count": label_count,
        "has_labels": has_labels,
        "label_format": label_format,
        "warning": warning_message,
        "annotation_tools": ANNOTATION_SUGGESTIONS if not has_labels else [],
        "preview_images": [
            {
                "id": img["id"],
                "name": img["name"],
                "rel_path": img["rel_path"],
                "size": int(img["size"]) if img.get("size") else None,
                "thumbnail_url": f"/api/drive/file/{img['id']}/thumbnail",
            }
            for img in images[:48]
        ],
        "all_files": all_files,
    }


def _download_single_file(service, file_meta: Dict[str, Any], dest_root: Path) -> Path:
    rel_path = file_meta.get("rel_path") or file_meta["name"]
    target = (dest_root / rel_path).resolve()
    if not str(target).startswith(str(dest_root.resolve())):
        target = dest_root / Path(rel_path).name
    target.parent.mkdir(parents=True, exist_ok=True)

    expected_size = int(file_meta["size"]) if file_meta.get("size") else None
    if target.exists() and expected_size and target.stat().st_size == expected_size:
        return target

    if service is not None:
        request = service.files().get_media(fileId=file_meta["id"], supportsAllDrives=True)
        buf = io.BytesIO()
        downloader = MediaIoBaseDownload(buf, request)
        done = False
        while not done:
            _, done = downloader.next_chunk()
        target.write_bytes(buf.getvalue())
        return target

    # Public download fallback
    session = requests.Session()
    dl_url = f"https://drive.google.com/uc?export=download&id={file_meta['id']}"
    resp = session.get(dl_url, stream=True, timeout=30)
    if "confirm=" in resp.text[:2000] and resp.headers.get("Content-Type", "").startswith("text/html"):
        m = re.search(r"confirm=([0-9A-Za-z_]+)", resp.text)
        if m:
            resp = session.get(f"{dl_url}&confirm={m.group(1)}", stream=True, timeout=30)
    resp.raise_for_status()
    with open(target, "wb") as fh:
        for chunk in resp.iter_content(chunk_size=65536):
            if chunk:
                fh.write(chunk)
    return target


def download_drive_folder(link_or_id: str, max_files: Optional[int] = None) -> Dict[str, Any]:
    info = inspect_drive_folder(link_or_id)
    folder_id = info["folder_id"]
    dest_root = RAW_DATA_DIR / folder_id
    dest_root.mkdir(parents=True, exist_ok=True)

    service, _ = _build_drive_service()
    files_to_fetch = info["all_files"]
    if max_files is not None and max_files > 0:
        # Always include label files plus up to max_files images
        imgs = [f for f in files_to_fetch if Path(f["name"]).suffix.lower() in IMAGE_EXTS][:max_files]
        non_imgs = [f for f in files_to_fetch if Path(f["name"]).suffix.lower() not in IMAGE_EXTS]
        files_to_fetch = imgs + non_imgs

    downloaded = 0
    errors: List[str] = []

    if service is not None:
        # googleapiclient is not thread-safe with shared Http; download sequentially or build per thread
        for f in files_to_fetch:
            try:
                _download_single_file(service, f, dest_root)
                downloaded += 1
            except Exception as exc:
                errors.append(f"{f['name']}: {exc}")
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            futs = {
                pool.submit(_download_single_file, None, f, dest_root): f["name"]
                for f in files_to_fetch
            }
            for fut in concurrent.futures.as_completed(futs):
                name = futs[fut]
                try:
                    fut.result()
                    downloaded += 1
                except Exception as exc:
                    errors.append(f"{name}: {exc}")

    return {
        "folder_id": folder_id,
        "local_path": str(dest_root),
        "downloaded_files": downloaded,
        "image_count": info["image_count"],
        "has_labels": info["has_labels"],
        "label_format": info["label_format"],
        "warning": info["warning"],
        "annotation_tools": info["annotation_tools"],
        "errors": errors[:20],
    }


def fetch_drive_thumbnail(file_id: str) -> Tuple[bytes, str]:
    service, _ = _build_drive_service()
    if service is not None:
        meta = service.files().get(fileId=file_id, fields="thumbnailLink,mimeType", supportsAllDrives=True).execute()
        thumb_url = meta.get("thumbnailLink")
        if thumb_url:
            resp = requests.get(thumb_url, timeout=15)
            if resp.ok:
                return resp.content, resp.headers.get("Content-Type", "image/jpeg")
        req = service.files().get_media(fileId=file_id, supportsAllDrives=True)
        buf = io.BytesIO()
        downloader = MediaIoBaseDownload(buf, req)
        done = False
        while not done:
            _, done = downloader.next_chunk()
        return buf.getvalue(), meta.get("mimeType", "image/jpeg")

    thumb_url = f"https://drive.google.com/thumbnail?id={file_id}&sz=w320"
    resp = requests.get(thumb_url, timeout=15)
    if resp.ok and resp.headers.get("Content-Type", "").startswith("image/"):
        return resp.content, resp.headers["Content-Type"]
    raise DriveError("Thumbnail unavailable; connect OAuth 2.0 or make the folder publicly viewable.")
