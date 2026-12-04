import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, Generator, List, Optional

from backend.config import SQLITE_DB_PATH, ensure_directories


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db() -> None:
    ensure_directories()
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                source_kind TEXT NOT NULL,
                image_path TEXT,
                dimensions_json TEXT NOT NULL,
                openings_json TEXT NOT NULL,
                detected_items_json TEXT NOT NULL,
                selected_layout_id TEXT,
                selected_movement_id TEXT,
                editor_items_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS datasets (
                id TEXT PRIMARY KEY,
                drive_folder_id TEXT NOT NULL,
                image_count INTEGER NOT NULL DEFAULT 0,
                has_labels INTEGER NOT NULL DEFAULT 0,
                label_format TEXT NOT NULL DEFAULT 'none',
                validation_report_json TEXT,
                split_counts_json TEXT,
                classes_json TEXT,
                local_path TEXT,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS training_runs (
                id TEXT PRIMARY KEY,
                dataset_id TEXT NOT NULL,
                status TEXT NOT NULL,
                epochs INTEGER NOT NULL,
                current_epoch INTEGER NOT NULL DEFAULT 0,
                imgsz INTEGER NOT NULL,
                batch_size INTEGER NOT NULL,
                base_model TEXT NOT NULL,
                device TEXT NOT NULL DEFAULT 'cpu',
                metrics_history_json TEXT NOT NULL DEFAULT '[]',
                best_metrics_json TEXT,
                weights_path TEXT,
                error_message TEXT,
                created_at TEXT NOT NULL,
                finished_at TEXT
            );
            """
        )


@contextmanager
def get_connection() -> Generator[sqlite3.Connection, None, None]:
    conn = sqlite3.connect(str(SQLITE_DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def upsert_dataset(
    dataset_id: str,
    drive_folder_id: str,
    image_count: int,
    has_labels: bool,
    label_format: str,
    local_path: str,
    validation_report: Optional[Dict[str, Any]] = None,
    split_counts: Optional[Dict[str, int]] = None,
    classes: Optional[List[str]] = None,
) -> None:
    now = _utc_now()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO datasets (
                id, drive_folder_id, image_count, has_labels, label_format,
                validation_report_json, split_counts_json, classes_json, local_path, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                drive_folder_id=excluded.drive_folder_id,
                image_count=excluded.image_count,
                has_labels=excluded.has_labels,
                label_format=excluded.label_format,
                validation_report_json=COALESCE(excluded.validation_report_json, datasets.validation_report_json),
                split_counts_json=COALESCE(excluded.split_counts_json, datasets.split_counts_json),
                classes_json=COALESCE(excluded.classes_json, datasets.classes_json),
                local_path=excluded.local_path,
                updated_at=excluded.updated_at
            """,
            (
                dataset_id,
                drive_folder_id,
                image_count,
                1 if has_labels else 0,
                label_format,
                json.dumps(validation_report) if validation_report is not None else None,
                json.dumps(split_counts) if split_counts is not None else None,
                json.dumps(classes) if classes is not None else None,
                local_path,
                now,
            ),
        )


def get_dataset(dataset_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
        if not row:
            return None
        d = dict(row)
        d["has_labels"] = bool(d["has_labels"])
        d["validation_report"] = json.loads(d["validation_report_json"]) if d["validation_report_json"] else None
        d["split_counts"] = json.loads(d["split_counts_json"]) if d["split_counts_json"] else None
        d["classes"] = json.loads(d["classes_json"]) if d["classes_json"] else []
        return d


def create_training_run(
    run_id: str,
    dataset_id: str,
    epochs: int,
    imgsz: int,
    batch_size: int,
    base_model: str,
    device: str,
) -> None:
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO training_runs (
                id, dataset_id, status, epochs, current_epoch, imgsz, batch_size,
                base_model, device, metrics_history_json, created_at
            ) VALUES (?, ?, 'running', ?, 0, ?, ?, ?, ?, '[]', ?)
            """,
            (run_id, dataset_id, epochs, imgsz, batch_size, base_model, device, _utc_now()),
        )


def update_training_run(
    run_id: str,
    *,
    status: Optional[str] = None,
    current_epoch: Optional[int] = None,
    metrics_history: Optional[List[Dict[str, Any]]] = None,
    best_metrics: Optional[Dict[str, Any]] = None,
    weights_path: Optional[str] = None,
    error_message: Optional[str] = None,
    finished: bool = False,
) -> None:
    fields: List[str] = []
    values: List[Any] = []
    if status is not None:
        fields.append("status = ?")
        values.append(status)
    if current_epoch is not None:
        fields.append("current_epoch = ?")
        values.append(current_epoch)
    if metrics_history is not None:
        fields.append("metrics_history_json = ?")
        values.append(json.dumps(metrics_history))
    if best_metrics is not None:
        fields.append("best_metrics_json = ?")
        values.append(json.dumps(best_metrics))
    if weights_path is not None:
        fields.append("weights_path = ?")
        values.append(weights_path)
    if error_message is not None:
        fields.append("error_message = ?")
        values.append(error_message)
    if finished:
        fields.append("finished_at = ?")
        values.append(_utc_now())

    if not fields:
        return

    values.append(run_id)
    with get_connection() as conn:
        conn.execute(f"UPDATE training_runs SET {', '.join(fields)} WHERE id = ?", values)


def get_training_run(run_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM training_runs WHERE id = ?", (run_id,)).fetchone()
        if not row:
            return None
        return _hydrate_run(dict(row))


def list_training_runs(limit: int = 20) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM training_runs ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
        return [_hydrate_run(dict(r)) for r in rows]


def _hydrate_run(d: Dict[str, Any]) -> Dict[str, Any]:
    d["metrics_history"] = json.loads(d["metrics_history_json"]) if d["metrics_history_json"] else []
    d["best_metrics"] = json.loads(d["best_metrics_json"]) if d["best_metrics_json"] else None
    return d


def save_project_record(record: Dict[str, Any]) -> Dict[str, Any]:
    now = _utc_now()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO projects (
                id, name, source_kind, image_path, dimensions_json, openings_json,
                detected_items_json, selected_layout_id, selected_movement_id,
                editor_items_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name=excluded.name,
                source_kind=excluded.source_kind,
                image_path=excluded.image_path,
                dimensions_json=excluded.dimensions_json,
                openings_json=excluded.openings_json,
                detected_items_json=excluded.detected_items_json,
                selected_layout_id=excluded.selected_layout_id,
                selected_movement_id=excluded.selected_movement_id,
                editor_items_json=excluded.editor_items_json,
                updated_at=excluded.updated_at
            """,
            (
                record["id"],
                record["name"],
                record.get("source_kind", "upload"),
                record.get("image_path"),
                json.dumps(record["dimensions"]),
                json.dumps(record.get("openings", [])),
                json.dumps(record.get("detected_items", [])),
                record.get("selected_layout_id"),
                record.get("selected_movement_id", "scandinavian-modern"),
                json.dumps(record.get("editor_items", [])),
                now,
                now,
            ),
        )
    return {**record, "updated_at": now}


def list_projects(limit: int = 25) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM projects ORDER BY updated_at DESC LIMIT ?", (limit,)
        ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            out.append(
                {
                    "id": d["id"],
                    "name": d["name"],
                    "source_kind": d["source_kind"],
                    "image_path": d["image_path"],
                    "dimensions": json.loads(d["dimensions_json"]),
                    "openings": json.loads(d["openings_json"]),
                    "detected_items": json.loads(d["detected_items_json"]),
                    "selected_layout_id": d["selected_layout_id"],
                    "selected_movement_id": d["selected_movement_id"],
                    "editor_items": json.loads(d["editor_items_json"]),
                    "created_at": d["created_at"],
                    "updated_at": d["updated_at"],
                }
            )
        return out
