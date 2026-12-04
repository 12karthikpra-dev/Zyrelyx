import hashlib
import json
import random
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import yaml
from PIL import Image

from backend.config import PROCESSED_DATA_DIR, RAW_DATA_DIR, ROOMFIT_CLASSES
from backend.drive_service import ANNOTATION_SUGGESTIONS

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
MIN_DIMENSION_PX = 128


def _compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _compute_ahash(img_bgr: np.ndarray) -> str:
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    small = cv2.resize(gray, (8, 8), interpolation=cv2.INTER_AREA)
    mean = small.mean()
    bits = (small >= mean).flatten()
    return "".join("1" if b else "0" for b in bits)


def validate_raw_images(raw_dir: Path) -> Dict[str, Any]:
    if not raw_dir.exists():
        raise FileNotFoundError(f"Raw dataset directory not found: {raw_dir}")

    all_images = sorted(
        p for p in raw_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    )
    if not all_images:
        raise ValueError(
            f"No supported images found in {raw_dir}. Download images from Google Drive first."
        )

    valid_images: List[Path] = []
    corrupt_files: List[Dict[str, str]] = []
    tiny_files: List[Dict[str, Any]] = []
    duplicate_files: List[Dict[str, str]] = []

    seen_sha: Dict[str, str] = {}
    seen_ahash: Dict[str, str] = {}

    for img_path in all_images:
        rel = str(img_path.relative_to(raw_dir))
        try:
            with Image.open(img_path) as pil_img:
                pil_img.verify()
            img_bgr = cv2.imread(str(img_path))
            if img_bgr is None:
                corrupt_files.append({"file": rel, "reason": "OpenCV failed to decode image"})
                continue
        except Exception as exc:
            corrupt_files.append({"file": rel, "reason": str(exc)})
            continue

        h, w = img_bgr.shape[:2]
        if w < MIN_DIMENSION_PX or h < MIN_DIMENSION_PX:
            tiny_files.append({"file": rel, "width": w, "height": h})
            continue

        sha = _compute_sha256(img_path)
        if sha in seen_sha:
            duplicate_files.append({"file": rel, "duplicate_of": seen_sha[sha], "type": "exact"})
            continue

        ahash = _compute_ahash(img_bgr)
        if ahash in seen_ahash:
            duplicate_files.append(
                {"file": rel, "duplicate_of": seen_ahash[ahash], "type": "near_duplicate"}
            )
            continue

        seen_sha[sha] = rel
        seen_ahash[ahash] = rel
        valid_images.append(img_path)

    return {
        "total_images": len(all_images),
        "valid_count": len(valid_images),
        "corrupt_count": len(corrupt_files),
        "tiny_count": len(tiny_files),
        "duplicate_count": len(duplicate_files),
        "corrupt_files": corrupt_files[:25],
        "tiny_files": tiny_files[:25],
        "duplicate_files": duplicate_files[:25],
        "valid_paths": valid_images,
    }


def _discover_yolo_class_names(raw_dir: Path) -> List[str]:
    classes_file = next(
        (p for p in raw_dir.rglob("classes.txt") if p.is_file()), None
    )
    if classes_file:
        lines = [ln.strip() for ln in classes_file.read_text(encoding="utf-8").splitlines() if ln.strip()]
        if lines:
            return lines

    data_yaml = next((p for p in raw_dir.rglob("data.yaml") if p.is_file()), None)
    if data_yaml:
        parsed = yaml.safe_load(data_yaml.read_text(encoding="utf-8")) or {}
        names = parsed.get("names")
        if isinstance(names, list) and names:
            return [str(n) for n in names]
        if isinstance(names, dict) and names:
            return [str(names[k]) for k in sorted(names.keys(), key=lambda x: int(x))]

    return list(ROOMFIT_CLASSES)


def _merge_class_list(existing: List[str], candidate: str) -> Tuple[List[str], int]:
    norm = candidate.strip()
    lower_map = {c.lower(): idx for idx, c in enumerate(existing)}
    if norm.lower() in lower_map:
        return existing, lower_map[norm.lower()]
    existing.append(norm)
    return existing, len(existing) - 1


def _parse_annotations(
    raw_dir: Path, valid_images: List[Path]
) -> Tuple[str, Dict[Path, List[Tuple[int, float, float, float, float]]], List[str]]:
    txt_files = [
        p
        for p in raw_dir.rglob("*.txt")
        if p.is_file() and p.name.lower() not in {"classes.txt", "readme.txt", "notes.txt"}
    ]
    json_files = [p for p in raw_dir.rglob("*.json") if p.is_file()]
    xml_files = [p for p in raw_dir.rglob("*.xml") if p.is_file()]

    class_names = list(ROOMFIT_CLASSES)
    annotations_by_img: Dict[Path, List[Tuple[int, float, float, float, float]]] = {}

    # 1. YOLO .txt labels
    if txt_files:
        class_names = _discover_yolo_class_names(raw_dir)
        txt_by_stem: Dict[str, Path] = {p.stem: p for p in txt_files}
        for img_path in valid_images:
            candidate = img_path.with_suffix(".txt")
            if not candidate.exists():
                candidate = txt_by_stem.get(img_path.stem)  # type: ignore[assignment]
            if candidate and candidate.exists():
                boxes: List[Tuple[int, float, float, float, float]] = []
                for line in candidate.read_text(encoding="utf-8").splitlines():
                    parts = line.strip().split()
                    if len(parts) < 5:
                        continue
                    cls_id = int(float(parts[0]))
                    while cls_id >= len(class_names):
                        class_names.append(f"class_{len(class_names)}")
                    cx, cy, bw, bh = map(float, parts[1:5])
                    boxes.append((cls_id, cx, cy, bw, bh))
                if boxes:
                    annotations_by_img[img_path] = boxes
        if annotations_by_img:
            return "yolo", annotations_by_img, class_names

    # 2. COCO JSON labels
    if json_files:
        img_by_name = {p.name: p for p in valid_images}
        for jf in json_files:
            try:
                data = json.loads(jf.read_text(encoding="utf-8"))
            except Exception:
                continue
            if not (isinstance(data, dict) and "images" in data and "annotations" in data):
                continue
            cat_id_to_idx: Dict[int, int] = {}
            for cat in data.get("categories", []):
                class_names, idx = _merge_class_list(class_names, cat.get("name", "object"))
                cat_id_to_idx[int(cat["id"])] = idx
            id_to_img_meta = {int(im["id"]): im for im in data.get("images", [])}
            for ann in data.get("annotations", []):
                im_meta = id_to_img_meta.get(int(ann["image_id"]))
                if not im_meta:
                    continue
                fname = Path(im_meta["file_name"]).name
                img_path = img_by_name.get(fname)
                if not img_path:
                    continue
                iw = float(im_meta.get("width") or 1)
                ih = float(im_meta.get("height") or 1)
                x, y, bw, bh = map(float, ann["bbox"])
                cx = max(0.0, min(1.0, (x + bw / 2.0) / iw))
                cy = max(0.0, min(1.0, (y + bh / 2.0) / ih))
                nw = max(0.001, min(1.0, bw / iw))
                nh = max(0.001, min(1.0, bh / ih))
                cls_idx = cat_id_to_idx.get(int(ann["category_id"]), 0)
                annotations_by_img.setdefault(img_path, []).append((cls_idx, cx, cy, nw, nh))
        if annotations_by_img:
            return "coco", annotations_by_img, class_names

    # 3. Pascal VOC XML labels
    if xml_files:
        xml_by_stem = {p.stem: p for p in xml_files}
        for img_path in valid_images:
            xf = img_path.with_suffix(".xml")
            if not xf.exists():
                xf = xml_by_stem.get(img_path.stem)  # type: ignore[assignment]
            if not xf or not xf.exists():
                continue
            try:
                root = ET.parse(xf).getroot()
                size = root.find("size")
                iw = float(size.findtext("width", "1")) if size is not None else 1.0
                ih = float(size.findtext("height", "1")) if size is not None else 1.0
                boxes = []
                for obj in root.findall("object"):
                    cname = obj.findtext("name", "").strip()
                    if not cname:
                        continue
                    class_names, cls_idx = _merge_class_list(class_names, cname)
                    bnd = obj.find("bndbox")
                    if bnd is None:
                        continue
                    xmin = float(bnd.findtext("xmin", "0"))
                    ymin = float(bnd.findtext("ymin", "0"))
                    xmax = float(bnd.findtext("xmax", "0"))
                    ymax = float(bnd.findtext("ymax", "0"))
                    cx = max(0.0, min(1.0, ((xmin + xmax) / 2.0) / iw))
                    cy = max(0.0, min(1.0, ((ymin + ymax) / 2.0) / ih))
                    nw = max(0.001, min(1.0, (xmax - xmin) / iw))
                    nh = max(0.001, min(1.0, (ymax - ymin) / ih))
                    boxes.append((cls_idx, cx, cy, nw, nh))
                if boxes:
                    annotations_by_img[img_path] = boxes
            except Exception:
                continue
        if annotations_by_img:
            return "pascal_voc", annotations_by_img, class_names

    return "none", {}, class_names


def _write_yolo_label(path: Path, boxes: List[Tuple[int, float, float, float, float]]) -> None:
    lines = [f"{cls_id} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}" for cls_id, cx, cy, bw, bh in boxes]
    path.write_text("\n".join(lines), encoding="utf-8")


def _augment_sample(
    img_bgr: np.ndarray,
    boxes: List[Tuple[int, float, float, float, float]],
    rng: random.Random,
) -> Tuple[np.ndarray, List[Tuple[int, float, float, float, float]]]:
    aug_img = img_bgr.copy()
    aug_boxes = list(boxes)

    # 1. Random horizontal flip
    if rng.random() < 0.5:
        aug_img = cv2.flip(aug_img, 1)
        aug_boxes = [(c, 1.0 - cx, cy, bw, bh) for (c, cx, cy, bw, bh) in aug_boxes]

    # 2. Random 90-degree rotation
    rot_k = rng.choice([0, 1, 2, 3])
    if rot_k == 1:
        aug_img = cv2.rotate(aug_img, cv2.ROTATE_90_CLOCKWISE)
        aug_boxes = [(c, 1.0 - cy, cx, bh, bw) for (c, cx, cy, bw, bh) in aug_boxes]
    elif rot_k == 2:
        aug_img = cv2.rotate(aug_img, cv2.ROTATE_180)
        aug_boxes = [(c, 1.0 - cx, 1.0 - cy, bw, bh) for (c, cx, cy, bw, bh) in aug_boxes]
    elif rot_k == 3:
        aug_img = cv2.rotate(aug_img, cv2.ROTATE_90_COUNTERCLOCKWISE)
        aug_boxes = [(c, cy, 1.0 - cx, bh, bw) for (c, cx, cy, bw, bh) in aug_boxes]

    # 3. Brightness & contrast adjustment
    alpha = rng.uniform(0.85, 1.15)
    beta = rng.uniform(-18, 18)
    aug_img = cv2.convertScaleAbs(aug_img, alpha=alpha, beta=beta)

    # 4. Mild zoom-in scale (0.90 - 0.98) centered
    if rng.random() < 0.6:
        scale = rng.uniform(0.90, 0.97)
        h, w = aug_img.shape[:2]
        cw, ch = int(w * scale), int(h * scale)
        x0 = (w - cw) // 2
        y0 = (h - ch) // 2
        cropped = aug_img[y0 : y0 + ch, x0 : x0 + cw]
        aug_img = cv2.resize(cropped, (w, h), interpolation=cv2.INTER_LINEAR)

        scaled_boxes: List[Tuple[int, float, float, float, float]] = []
        for c, cx, cy, bw, bh in aug_boxes:
            nx = (cx - 0.5) / scale + 0.5
            ny = (cy - 0.5) / scale + 0.5
            nw = bw / scale
            nh = bh / scale
            x1 = max(0.0, nx - nw / 2)
            y1 = max(0.0, ny - nh / 2)
            x2 = min(1.0, nx + nw / 2)
            y2 = min(1.0, ny + nh / 2)
            if x2 - x1 > 0.01 and y2 - y1 > 0.01:
                scaled_boxes.append((c, (x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1))
        if scaled_boxes:
            aug_boxes = scaled_boxes

    return aug_img, aug_boxes


def prepare_dataset(
    dataset_id: str,
    augment: bool = True,
    augment_copies: int = 1,
    seed: int = 42,
) -> Dict[str, Any]:
    raw_dir = RAW_DATA_DIR / dataset_id
    val_report = validate_raw_images(raw_dir)
    valid_paths: List[Path] = val_report.pop("valid_paths")

    label_format, annotations_by_img, class_names = _parse_annotations(raw_dir, valid_paths)

    if label_format == "none" or not annotations_by_img:
        return {
            "dataset_id": dataset_id,
            "ready_for_training": False,
            "has_labels": False,
            "label_format": "none",
            "validation_report": val_report,
            "split_counts": {"train": 0, "val": 0, "test": 0},
            "classes": class_names,
            "error": (
                f"Validated {val_report['valid_count']} images, but 0 annotation files were found "
                "(checked YOLO .txt, COCO .json, and Pascal VOC .xml). Annotate your images first."
            ),
            "annotation_tools": ANNOTATION_SUGGESTIONS,
        }

    labeled_images = list(annotations_by_img.keys())
    rng = random.Random(seed)
    rng.shuffle(labeled_images)

    n = len(labeled_images)
    n_train = max(1, int(n * 0.8))
    n_val = max(1, int(n * 0.1)) if n >= 3 else 0
    if n_train + n_val >= n and n >= 3:
        n_train = max(1, n - 2)
        n_val = 1

    splits = {
        "train": labeled_images[:n_train],
        "val": labeled_images[n_train : n_train + n_val],
        "test": labeled_images[n_train + n_val :],
    }

    proc_dir = PROCESSED_DATA_DIR / dataset_id
    if proc_dir.exists():
        shutil.rmtree(proc_dir)

    split_counts: Dict[str, int] = {"train": 0, "val": 0, "test": 0}
    for split_name, split_paths in splits.items():
        img_out = proc_dir / split_name / "images"
        lbl_out = proc_dir / split_name / "labels"
        img_out.mkdir(parents=True, exist_ok=True)
        lbl_out.mkdir(parents=True, exist_ok=True)

        for idx, src_img in enumerate(split_paths):
            stem = f"{idx:05d}_{src_img.stem}"
            dst_img = img_out / f"{stem}{src_img.suffix.lower()}"
            dst_lbl = lbl_out / f"{stem}.txt"
            shutil.copy2(src_img, dst_img)
            _write_yolo_label(dst_lbl, annotations_by_img[src_img])
            split_counts[split_name] += 1

            if split_name == "train" and augment and augment_copies > 0:
                img_bgr = cv2.imread(str(src_img))
                if img_bgr is not None:
                    for copy_i in range(augment_copies):
                        aug_img, aug_boxes = _augment_sample(
                            img_bgr, annotations_by_img[src_img], rng
                        )
                        aug_stem = f"{stem}_aug{copy_i + 1}"
                        cv2.imwrite(str(img_out / f"{aug_stem}.jpg"), aug_img)
                        _write_yolo_label(lbl_out / f"{aug_stem}.txt", aug_boxes)
                        split_counts["train"] += 1

    data_yaml_path = proc_dir / "data.yaml"
    data_yaml = {
        "path": str(proc_dir.resolve()),
        "train": "train/images",
        "val": "val/images",
        "test": "test/images" if split_counts["test"] > 0 else "val/images",
        "nc": len(class_names),
        "names": class_names,
    }
    data_yaml_path.write_text(yaml.safe_dump(data_yaml, sort_keys=False), encoding="utf-8")

    return {
        "dataset_id": dataset_id,
        "ready_for_training": True,
        "has_labels": True,
        "label_format": label_format,
        "validation_report": val_report,
        "split_counts": split_counts,
        "classes": class_names,
        "data_yaml": str(data_yaml_path),
        "processed_path": str(proc_dir),
    }
