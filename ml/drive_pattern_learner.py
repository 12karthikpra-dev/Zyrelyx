"""Learn visual, material, and spatial layout patterns directly from Google Drive images.

Run manually via:
    python -m ml.drive_pattern_learner --folder 1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q
Also supports syncing learned reference patterns directly to the Supabase Edge Function backend.
"""
import argparse
import hashlib
import json
import os
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import joblib
import numpy as np
import requests
from sklearn.cluster import KMeans
from sklearn.neighbors import NearestNeighbors

from backend.config import DEFAULT_DRIVE_FOLDER_ID, MODELS_DIR, RAW_DATA_DIR
from backend.drive_service import DriveError, download_drive_folder

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

MOVEMENT_PROFILES: List[Tuple[str, str, Tuple[float, float, float, float, float, float]]] = [
    ("scandinavian-modern", "Scandinavian Modern", (232, 223, 209, 0.22, 0.85, 0.78)),
    ("mid-century-modern", "Mid-Century Modern", (178, 134, 98, 0.42, 0.66, 0.72)),
    ("minimalism", "Minimalism", (238, 236, 232, 0.10, 0.90, 0.86)),
    ("contemporary-design", "Contemporary Design", (222, 218, 212, 0.16, 0.82, 0.82)),
    ("brutalism", "Brutalism", (165, 162, 156, 0.08, 0.56, 0.88)),
    ("art-deco", "Art Deco", (72, 92, 92, 0.36, 0.46, 0.76)),
    ("bauhaus", "Bauhaus", (205, 198, 188, 0.30, 0.76, 0.92)),
    ("de-stijl", "De Stijl", (180, 175, 195, 0.45, 0.74, 0.96)),
    ("memphis-design", "Memphis Design", (224, 186, 178, 0.58, 0.80, 0.54)),
    ("modernism", "Modernism", (224, 218, 208, 0.18, 0.82, 0.84)),
    ("international-style", "International Style", (215, 220, 222, 0.14, 0.84, 0.90)),
    ("victorian", "Victorian", (135, 114, 98, 0.38, 0.44, 0.64)),
    ("arts-and-crafts", "Arts and Crafts", (175, 152, 122, 0.36, 0.60, 0.70)),
    ("pop-art", "Pop Art", (228, 172, 148, 0.65, 0.82, 0.60)),
    ("postmodernism", "Postmodernism", (218, 194, 186, 0.35, 0.76, 0.62)),
    ("neoclassicism", "Neoclassicism", (226, 222, 214, 0.14, 0.84, 0.80)),
]


def extract_design_signature(image_bytes: bytes) -> Dict[str, Any]:
    arr = np.frombuffer(image_bytes, np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError("Could not decode image for pattern extraction")

    resized = cv2.resize(bgr, (192, 192), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
    hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)

    pixels = rgb.reshape(-1, 3).astype(np.float32)
    sample_idx = np.linspace(0, len(pixels) - 1, min(2500, len(pixels)), dtype=int)
    km = KMeans(n_clusters=4, n_init=4, random_state=42)
    km.fit(pixels[sample_idx])
    counts = np.bincount(km.labels_, minlength=4)
    order = np.argsort(-counts)
    palette_hex = [
        f"#{int(c[0]):02x}{int(c[1]):02x}{int(c[2]):02x}" for c in km.cluster_centers_[order]
    ]

    mean_rgb = rgb.mean(axis=(0, 1))
    mean_sat = float(hsv[:, :, 1].mean() / 255.0)
    mean_val = float(hsv[:, :, 2].mean() / 255.0)

    edges = cv2.Canny(gray, 60, 150)
    grid_edges: List[float] = []
    for r in range(3):
        for c in range(3):
            patch = edges[r * 64 : (r + 1) * 64, c * 64 : (c + 1) * 64]
            grid_edges.append(float(patch.mean() / 255.0))

    center_density = grid_edges[4]
    perimeter_density = float(np.mean([grid_edges[i] for i in (0, 1, 2, 3, 5, 6, 7, 8)]))
    open_center_ratio = float(
        max(0.0, min(1.0, 1.0 - (center_density / max(0.02, center_density + perimeter_density))))
    )

    left_half = gray[:, :96].astype(np.float32)
    right_half = np.fliplr(gray[:, 96:]).astype(np.float32)
    symmetry_score = float(max(0.0, 1.0 - np.mean(np.abs(left_half - right_half)) / 128.0))

    gx = np.abs(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3))
    gy = np.abs(cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3))
    axis_aligned = float(np.mean(np.maximum(gx, gy) / (gx + gy + 1e-5)))

    best_mov_id = "scandinavian-modern"
    best_mov_name = "Scandinavian Modern"
    best_dist = float("inf")
    query_vec = np.array(
        [
            mean_rgb[0] / 255.0,
            mean_rgb[1] / 255.0,
            mean_rgb[2] / 255.0,
            mean_sat,
            mean_val,
            axis_aligned,
        ],
        dtype=np.float32,
    )
    for mid, mname, prof in MOVEMENT_PROFILES:
        pvec = np.array(
            [prof[0] / 255.0, prof[1] / 255.0, prof[2] / 255.0, prof[3], prof[4], prof[5]],
            dtype=np.float32,
        )
        dist = float(np.linalg.norm(query_vec - pvec))
        if dist < best_dist:
            best_dist = dist
            best_mov_id = mid
            best_mov_name = mname

    if open_center_ratio >= 0.56:
        layout_archetype = "open-flow"
    elif mean_val >= 0.75:
        layout_archetype = "daylight-first"
    elif symmetry_score >= 0.72:
        layout_archetype = "social-hub"
    else:
        layout_archetype = "cozy-corner"

    hsv_hist = cv2.calcHist([hsv], [0, 1], None, [8, 2], [0, 180, 0, 256]).ravel()
    hsv_hist = hsv_hist / (hsv_hist.sum() + 1e-6)
    feature_vector = (
        [float(x) for x in hsv_hist]
        + grid_edges[:4]
        + [open_center_ratio, symmetry_score, axis_aligned, mean_val]
    )

    return {
        "feature_vector": feature_vector,
        "palette_hex": palette_hex,
        "mean_brightness": round(mean_val, 3),
        "mean_saturation": round(mean_sat, 3),
        "open_center_ratio": round(open_center_ratio, 3),
        "symmetry_score": round(symmetry_score, 3),
        "orthogonal_score": round(axis_aligned, 3),
        "movement_id": best_mov_id,
        "movement_name": best_mov_name,
        "layout_archetype": layout_archetype,
    }


def learn_patterns_from_drive(
    folder_link_or_id: str = DEFAULT_DRIVE_FOLDER_ID,
    sync_from_drive: bool = True,
) -> Dict[str, Any]:
    raw_dir = RAW_DATA_DIR / folder_link_or_id
    if sync_from_drive:
        try:
            dl = download_drive_folder(folder_link_or_id)
            raw_dir = Path(dl["local_path"])
        except DriveError:
            if not raw_dir.exists():
                raise

    image_paths = sorted(
        p for p in raw_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    )
    if not image_paths:
        raise FileNotFoundError(
            f"No images found in {raw_dir}. Ensure Google Drive is connected or images are synced."
        )

    seen_hashes = set()
    records: List[Dict[str, Any]] = []
    vectors: List[List[float]] = []

    for img_path in image_paths:
        raw = img_path.read_bytes()
        sha = hashlib.sha256(raw).hexdigest()
        if sha in seen_hashes:
            continue
        seen_hashes.add(sha)
        try:
            sig = extract_design_signature(raw)
        except ValueError:
            continue
        vec = sig.pop("feature_vector")
        vectors.append(vec)
        records.append({"file": img_path.name, "drive_file_id": f"{folder_link_or_id}_{img_path.name}", **sig})

    if not records:
        raise ValueError("All images in Drive folder were unreadable or corrupt.")

    x = np.array(vectors, dtype=np.float32)
    n_clusters = max(1, min(6, len(records)))
    kmeans = KMeans(n_clusters=n_clusters, n_init=6, random_state=42)
    cluster_ids = kmeans.fit_predict(x)
    nn = NearestNeighbors(n_neighbors=min(5, len(records)), metric="cosine").fit(x)

    for rec, cid in zip(records, cluster_ids):
        rec["cluster_id"] = int(cid)

    movement_counts = Counter(r["movement_id"] for r in records)
    archetype_counts = Counter(r["layout_archetype"] for r in records)

    summary = {
        "folder_id": folder_link_or_id,
        "learned_images": len(records),
        "cluster_count": n_clusters,
        "top_movements": [
            {"movement_id": mid, "count": cnt} for mid, cnt in movement_counts.most_common(5)
        ],
        "top_layout_archetypes": [
            {"archetype": aid, "count": cnt} for aid, cnt in archetype_counts.most_common(4)
        ],
        "avg_open_center_ratio": round(float(np.mean([r["open_center_ratio"] for r in records])), 3),
        "avg_symmetry_score": round(float(np.mean([r["symmetry_score"] for r in records])), 3),
        "avg_brightness": round(float(np.mean([r["mean_brightness"] for r in records])), 3),
        "sample_patterns": records[:24],
    }

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    (MODELS_DIR / "drive_patterns.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    joblib.dump(
        {"nn": nn, "kmeans": kmeans, "records": records},
        MODELS_DIR / "drive_pattern_index.joblib",
    )
    return summary


def push_patterns_to_supabase(
    summary: Dict[str, Any],
    supabase_api_url: str,
) -> Dict[str, Any]:
    api = supabase_api_url.rstrip("/")
    payload = {
        "dataset_id": summary["folder_id"],
        "image_count": summary["learned_images"],
        "has_labels": False,
        "label_format": "reference_patterns",
        "learned_summary": summary,
        "reference_images": [
            {
                "drive_file_id": r["drive_file_id"],
                "file_name": r["file"],
                "movement_id": r["movement_id"],
                "layout_archetype": r["layout_archetype"],
                "palette_hex": r["palette_hex"],
                "spatial_signature": {
                    "open_center_ratio": r["open_center_ratio"],
                    "symmetry_score": r["symmetry_score"],
                    "orthogonal_score": r["orthogonal_score"],
                    "cluster_id": r["cluster_id"],
                },
            }
            for r in summary.get("sample_patterns", [])
        ],
    }
    res = requests.post(f"{api}/api/train/report", json=payload, timeout=30)
    res.raise_for_status()
    return res.json()


def get_learned_patterns_summary() -> Optional[Dict[str, Any]]:
    path = MODELS_DIR / "drive_patterns.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def match_design_patterns(image_bytes: bytes) -> Dict[str, Any]:
    sig = extract_design_signature(image_bytes)
    query = np.array([sig["feature_vector"]], dtype=np.float32)

    idx_path = MODELS_DIR / "drive_pattern_index.joblib"
    if idx_path.exists():
        bundle = joblib.load(idx_path)
        nn: NearestNeighbors = bundle["nn"]
        records: List[Dict[str, Any]] = bundle["records"]
        dists, indices = nn.kneighbors(query)
        matched = [records[int(i)] for i in indices[0]]
        mov_votes = Counter(m["movement_id"] for m in matched)
        arch_votes = Counter(m["layout_archetype"] for m in matched)
        top_mov = mov_votes.most_common(1)[0][0]
        top_arch = arch_votes.most_common(1)[0][0]
        sim = round(max(0.0, 1.0 - float(dists[0][0])), 3)
        return {
            "source": "drive_learned_patterns",
            "learned_count": len(records),
            "recommended_movement_id": top_mov,
            "recommended_layout_id": top_arch,
            "similarity": sim,
            "palette_hex": matched[0]["palette_hex"],
            "spatial_signature": {
                "open_center_ratio": sig["open_center_ratio"],
                "symmetry_score": sig["symmetry_score"],
                "orthogonal_score": sig["orthogonal_score"],
            },
        }

    return {
        "source": "vision_signature",
        "learned_count": 0,
        "recommended_movement_id": sig["movement_id"],
        "recommended_layout_id": sig["layout_archetype"],
        "similarity": 0.8,
        "palette_hex": sig["palette_hex"],
        "spatial_signature": {
            "open_center_ratio": sig["open_center_ratio"],
            "symmetry_score": sig["symmetry_score"],
            "orthogonal_score": sig["orthogonal_score"],
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Learn room design & spatial patterns from Google Drive images")
    parser.add_argument("--folder", default=DEFAULT_DRIVE_FOLDER_ID)
    parser.add_argument("--local-only", action="store_true", help="Learn from already-synced data/raw folder")
    parser.add_argument(
        "--supabase-api-url",
        default=os.getenv("VITE_API_URL", "https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api"),
    )
    args = parser.parse_args()

    res = learn_patterns_from_drive(args.folder, sync_from_drive=not args.local_only)
    print(
        f"Learned {res['learned_images']} design patterns into {MODELS_DIR / 'drive_patterns.json'} "
        f"(clusters={res['cluster_count']}, top_movement={res['top_movements'][0]['movement_id']})"
    )
    if args.supabase_api_url:
        pushed = push_patterns_to_supabase(res, args.supabase_api_url)
        print("Synced learned patterns to Supabase:", pushed)
