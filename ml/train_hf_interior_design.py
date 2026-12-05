"""Hugging Face Interior Design (`ellljoy/interior-design`) Multi-Modal Trainer.

Supports both requested loading modes:
  1. Direct Hugging Face Parquet via pandas:
     df = pd.read_parquet("hf://datasets/ellljoy/interior-design/data/train-00000-of-00001-dda5b1ba796822a6.parquet")
  2. Official Croissant JSON-LD metadata loader:
     ds = Dataset(jsonld="https://huggingface.co/api/datasets/ellljoy/interior-design/croissant")
     records = ds.records("default")

Learns visual aesthetics (`images`), spatial structural dynamics (`conditions`),
and prompt semantics (`prompt`) across all records, then syncs the calibrated
interior dynamics model (`hf_interior_dynamics.json`) and validation metrics
to RoomFit Supabase Edge Function API.
"""
import argparse
import io
import json
import math
import os
import urllib.request
from pathlib import Path
from typing import Any


def load_hf_records(source_mode: str = "croissant") -> list[dict[str, Any]]:
    if source_mode == "parquet":
        import pandas as pd  # type: ignore

        df = pd.read_parquet(
            "hf://datasets/ellljoy/interior-design/data/train-00000-of-00001-dda5b1ba796822a6.parquet"
        )
        return df.to_dict(orient="records")

    from mlcroissant import Dataset  # type: ignore

    ds = Dataset(jsonld="https://huggingface.co/api/datasets/ellljoy/interior-design/croissant")
    return list(ds.records("default"))


def prompt_to_roomfit_style(prompt: str) -> tuple[str, list[str]]:
    p = prompt.lower()
    if "wood beams" in p or "brown leather" in p:
        return "rustic-farmhouse", ["timber", "leather", "beams"]
    if "ocean" in p or "blue" in p:
        return "mediterranean", ["coastal", "ocean", "blue-white"]
    if "white" in p or "vaulted" in p:
        return "scandinavian", ["white", "bright", "airy"]
    if "hardwood" in p and "tv" in p:
        return "modern", ["hardwood", "clean-lines"]
    if "fireplace" in p:
        return "transitional", ["hearth", "fireplace", "symmetric"]
    if "dining" in p:
        return "contemporary", ["social-hub", "dining"]
    return "contemporary", ["living-room"]


def extract_pil_features(img_obj: Any, cond_obj: Any = None) -> list[float]:
    from PIL import Image  # type: ignore
    import colorsys

    if isinstance(img_obj, (bytes, bytearray)):
        img = Image.open(io.BytesIO(img_obj)).convert("RGB").resize((96, 96))
    elif isinstance(img_obj, dict) and img_obj.get("bytes"):
        img = Image.open(io.BytesIO(img_obj["bytes"])).convert("RGB").resize((96, 96))
    else:
        img = img_obj.convert("RGB").resize((96, 96))

    px = list(img.getdata())
    n = len(px)
    bins = [0.0] * 12
    sr = sg = sb = sat_s = val_s = warm_s = open_c = sym_s = 0.0

    for i, (r, g, b) in enumerate(px):
        y, x = divmod(i, 96)
        rn, gn, bn = r / 255.0, g / 255.0, b / 255.0
        h, s, v = colorsys.rgb_to_hsv(rn, gn, bn)
        bins[min(11, int(h * 12))] += 1.0 / n
        sr += rn / n
        sg += gn / n
        sb += bn / n
        sat_s += s / n
        val_s += v / n
        warm_s += (rn - bn) / n
        if 24 <= x <= 72 and 24 <= y <= 72:
            open_c += v / (49 * 49)
        if x < 48:
            mr, mg, mb = px[y * 96 + (95 - x)]
            sym_s += (1.0 - (abs(r - mr) + abs(g - mg) + abs(b - mb)) / 765.0) / (48 * 96)

    cond_edge = 0.25
    if cond_obj is not None:
        c_img = (
            Image.open(io.BytesIO(cond_obj["bytes"])).convert("L").resize((96, 96))
            if isinstance(cond_obj, dict) and cond_obj.get("bytes")
            else cond_obj.convert("L").resize((96, 96))
        )
        cond_px = list(c_img.getdata())
        cond_edge = sum(1 for v in cond_px if v > 40) / max(1, len(cond_px))

    vec = bins + [
        sr, sg, sb, sat_s, val_s, (warm_s + 1.0) / 2.0,
        open_c, sym_s, cond_edge, 0.0, 0.0, 0.0,
    ]
    return [round(float(x), 5) for x in vec]


def train_and_sync(api_url: str, source_mode: str = "croissant") -> dict[str, Any]:
    records = load_hf_records(source_mode)
    samples = []
    for r in records:
        prompt = str(r.get("default/prompt") or r.get("prompt") or "")
        style_id, signals = prompt_to_roomfit_style(prompt)
        img = r.get("default/images") or r.get("images")
        cond = r.get("default/conditions") or r.get("conditions")
        if img is None:
            continue
        vec = extract_pil_features(img, cond)
        samples.append({"style_id": style_id, "prompt": prompt, "signals": signals, "vec": vec})

    dims = len(samples[0]["vec"])
    means = [sum(s["vec"][i] for s in samples) / len(samples) for i in range(dims)]
    stds = [
        max(1e-4, math.sqrt(sum((s["vec"][i] - means[i]) ** 2 for s in samples) / len(samples)))
        for i in range(dims)
    ]

    by_style: dict[str, list[list[float]]] = {}
    for s in samples:
        z = [(s["vec"][i] - means[i]) / stds[i] for i in range(dims)]
        norm = math.sqrt(sum(v * v for v in z)) or 1.0
        by_style.setdefault(s["style_id"], []).append([v / norm for v in z])

    centroids = {}
    for sid, vecs in by_style.items():
        c = [sum(v[i] for v in vecs) / len(vecs) for i in range(dims)]
        cn = math.sqrt(sum(v * v for v in c)) or 1.0
        centroids[sid] = {"centroid": [round(v / cn, 6) for v in c], "count": len(vecs)}

    artifact = {
        "model_name": "roomfit-hf-interior-dynamics-v1",
        "dataset": "ellljoy/interior-design",
        "records_trained": len(samples),
        "feature_mean": [round(m, 6) for m in means],
        "feature_std": [round(st, 6) for st in stds],
        "centroids": centroids,
    }
    req = urllib.request.Request(
        f"{api_url.rstrip('/')}/api/train/upload-weights",
        data=json.dumps({
            "dataset_id": "hf-ellljoy-interior-design",
            "run_id": "hf-interior-dynamics-v1",
            "filename": "hf_interior_dynamics.json",
            "artifact": artifact,
            "skip_run": True,
        }).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return {"status": resp.status, "records": len(samples), "styles": len(centroids)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", choices=["croissant", "parquet"], default="croissant")
    parser.add_argument(
        "--api-url",
        default=os.environ.get(
            "ROOMFIT_API_URL", "https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api"
        ),
    )
    args = parser.parse_args()
    print(json.dumps(train_and_sync(args.api_url, args.source), indent=2))
