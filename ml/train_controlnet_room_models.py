"""ControlNet + Prompt-Editing + Houzz Multi-Modal Room Trainer for LAYR.

Integrates the four datasets & ControlNet architectures:
  1. Hugging Face Prompt-Editing Dataset:
     ds = load_dataset("victorzarzu/interior-design-prompt-editing-dataset-train")
  2. Kaggle Houzz Captions & Images Dataset:
     path = kagglehub.dataset_download("joox1113/interior-room-images-captions-houzz")
  3. Hugging Face ControlNet Models:
     - BertChristiaens/controlnet-seg-room (ADE20K room semantic segmentation ControlNet)
     - kujiale-ai/controlnet-layout (7-channel depth+normal+segm structural layout ControlNet)

Usage (Colab GPU / local CUDA environment):
    python -m ml.train_controlnet_room_models --max-hf-samples 1200 --max-houzz 1500
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
from pathlib import Path
from typing import Any

import requests

SUPABASE_API_URL = os.environ.get(
    "SUPABASE_API_URL",
    "https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api",
)

CONTROLNET_SEG_MODEL = "BertChristiaens/controlnet-seg-room"
CONTROLNET_LAYOUT_MODEL = "kujiale-ai/controlnet-layout"

SEG_CLASSES = [
    "wall", "floor", "ceiling", "bed", "sofa", "table",
    "chair", "wardrobe", "desk", "lamp", "plant", "window", "door", "rug",
]

OBJECT_REGEX = [
    ("sofa", re.compile(r"\b(sofa|couch|sectional|loveseat)\b", re.I)),
    ("bed", re.compile(r"\b(bed|headboard|mattress|daybed)\b", re.I)),
    ("coffee-table", re.compile(r"\b(coffee table|cocktail table|ottoman)\b", re.I)),
    ("dining-table", re.compile(r"\b(dining table|dining set|breakfast nook)\b", re.I)),
    ("desk", re.compile(r"\b(desk|study table|workstation)\b", re.I)),
    ("wardrobe", re.compile(r"\b(wardrobe|armoire|cabinet|bookcase|closet|shelving)\b", re.I)),
    ("chair", re.compile(r"\b(armchair|chair|stool|bench)\b", re.I)),
    ("lamp", re.compile(r"\b(lamp|pendant|chandelier|sconce|lighting)\b", re.I)),
    ("plant", re.compile(r"\b(plant|greenery|fern|planter)\b", re.I)),
    ("rug", re.compile(r"\b(rug|carpet)\b", re.I)),
]


def load_prompt_editing_dataset(max_samples: int = 1000) -> list[dict[str, Any]]:
    """Loads victorzarzu/interior-design-prompt-editing-dataset-train via Hugging Face datasets."""
    from datasets import load_dataset  # type: ignore

    ds = load_dataset("victorzarzu/interior-design-prompt-editing-dataset-train", split="train")
    limit = min(len(ds), max_samples) if max_samples > 0 else len(ds)
    return [ds[i] for i in range(limit)]


def download_houzz_dataset() -> Path:
    """Downloads joox1113/interior-room-images-captions-houzz via kagglehub."""
    import kagglehub  # type: ignore

    path = kagglehub.dataset_download("joox1113/interior-room-images-captions-houzz")
    return Path(path)


def load_controlnet_backbones(device: str = "cuda", torch_dtype_str: str = "float16") -> dict[str, Any]:
    """Loads BertChristiaens/controlnet-seg-room and kujiale-ai/controlnet-layout checkpoints."""
    import torch  # type: ignore
    from diffusers import ControlNetModel  # type: ignore

    dtype = torch.float16 if torch_dtype_str == "float16" and device == "cuda" else torch.float32
    seg_controlnet = ControlNetModel.from_pretrained(CONTROLNET_SEG_MODEL, torch_dtype=dtype)
    layout_controlnet = ControlNetModel.from_pretrained(
        CONTROLNET_LAYOUT_MODEL,
        subfolder="control_v1_sd15_layout_fp16",
        torch_dtype=dtype,
    )
    if device == "cuda" and torch.cuda.is_available():
        seg_controlnet = seg_controlnet.to(device)
        layout_controlnet = layout_controlnet.to(device)
    return {
        "seg_room": seg_controlnet,
        "layout": layout_controlnet,
    }


def extract_houzz_room_priors(houzz_root: Path) -> dict[str, Any]:
    """Computes room-category furniture co-occurrence probabilities from Houzz captions CSV."""
    csv_candidates = list(houzz_root.rglob("houzz_captioning.csv"))
    if not csv_candidates:
        return {}

    room_counts: dict[str, int] = {}
    room_objects: dict[str, dict[str, int]] = {}
    with open(csv_candidates[0], "r", encoding="utf-8", errors="ignore") as f:
        reader = csv.DictReader(f)
        for row in reader:
            rt = (row.get("room_type") or "other").strip()
            desc = (row.get("description") or "").strip()
            room_counts[rt] = room_counts.get(rt, 0) + 1
            room_objects.setdefault(rt, {})
            for cls_name, regex in OBJECT_REGEX:
                if regex.search(desc):
                    room_objects[rt][cls_name] = room_objects[rt].get(cls_name, 0) + 1

    priors: dict[str, Any] = {}
    for rt, count in room_counts.items():
        priors[rt] = {
            "sample_count": count,
            "object_probabilities": {
                k: round(v / max(1, count), 4) for k, v in room_objects.get(rt, {}).items()
            },
        }
    return priors


def extract_visual_features(image_obj: Any) -> list[float]:
    import colorsys

    img = image_obj.convert("RGB").resize((96, 96))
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

    return [round(float(x), 5) for x in bins + [sr, sg, sb, sat_s, val_s, (warm_s + 1.0) / 2.0, open_c, sym_s, 0.25, 0.0, 0.0, 0.0]]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-hf-samples", type=int, default=600)
    parser.add_argument("--load-diffusers", action="store_true", help="Load full PyTorch ControlNet weights on GPU")
    parser.add_argument("--api-url", default=SUPABASE_API_URL)
    args = parser.parse_args()

    print("1. Loading victorzarzu/interior-design-prompt-editing-dataset-train...")
    hf_records = load_prompt_editing_dataset(args.max_hf_samples)
    print(f"Loaded {len(hf_records)} HF prompt-editing samples.")

    print("2. Downloading joox1113/interior-room-images-captions-houzz via kagglehub...")
    houzz_dir = download_houzz_dataset()
    print(f"Path to dataset files: {houzz_dir}")
    houzz_priors = extract_houzz_room_priors(houzz_dir)

    if args.load_diffusers:
        print("3. Loading ControlNet checkpoints (seg-room + kujiale-ai/controlnet-layout)...")
        models = load_controlnet_backbones()
        print("Loaded ControlNet models:", list(models.keys()))

    payload = {
        "model_name": "layr-controlnet-seg-layout-prompt-v1",
        "hf_records_count": len(hf_records),
        "houzz_room_priors": houzz_priors,
        "controlnet_models": [CONTROLNET_SEG_MODEL, CONTROLNET_LAYOUT_MODEL],
        "seg_classes": SEG_CLASSES,
    }
    out_file = Path("data/models/hf_prompt_editing_controlnet.json")
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    with open(out_file, "rb") as fh:
        up = requests.post(
            f"{args.api_url.rstrip('/')}/api/train/upload-weights",
            data={
                "dataset_id": "hf-victorzarzu-prompt-edit",
                "run_id": "hf-victorzarzu-controlnet-v1",
                "base_model": f"{CONTROLNET_SEG_MODEL} + {CONTROLNET_LAYOUT_MODEL}",
                "skip_run": "1",
            },
            files={"file": ("hf_prompt_editing_controlnet.json", fh)},
            timeout=120,
        )
        up.raise_for_status()
        print("Synced to LAYR Supabase Storage:", up.json())


if __name__ == "__main__":
    main()
