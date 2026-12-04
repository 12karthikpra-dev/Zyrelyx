from pathlib import Path
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np

from ml.train_yolo import get_active_weights_path

CLASS_CATEGORY_MAP: Dict[str, Tuple[str, str, str, int, int]] = {
    # class_name: (display_name, category, icon, default_w_cm, default_d_cm)
    "sofa": ("3-Seat Sofa", "Seating", "weekend", 220, 95),
    "chair": ("Accent Chair", "Seating", "chair", 78, 82),
    "table": ("Oak Coffee Table", "Tables", "table_restaurant", 120, 65),
    "desk": ("Oak Desk", "Tables", "desk", 140, 70),
    "bed": ("Queen Bed", "Beds", "bed", 165, 210),
    "wardrobe": ("Wardrobe", "Storage", "door_sliding", 140, 60),
    "bookshelf": ("Bookshelf", "Storage", "shelves", 110, 38),
}


def _estimate_room_bounds_opencv(img_bgr: np.ndarray) -> Tuple[int, int, int, int]:
    h, w = img_bgr.shape[:2]
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 50, 150)
    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return int(w * 0.08), int(h * 0.08), int(w * 0.84), int(h * 0.84)
    largest = max(contours, key=cv2.contourArea)
    x, y, bw, bh = cv2.boundingRect(largest)
    if bw < w * 0.25 or bh < h * 0.25:
        return int(w * 0.08), int(h * 0.08), int(w * 0.84), int(h * 0.84)
    return x, y, bw, bh


def _infer_wall_side(cx_norm: float, cy_norm: float) -> Tuple[str, float]:
    dists = {
        "top": cy_norm,
        "bottom": 1.0 - cy_norm,
        "left": cx_norm,
        "right": 1.0 - cx_norm,
    }
    wall = min(dists, key=dists.get)  # type: ignore[arg-type]
    ratio = cx_norm if wall in {"top", "bottom"} else cy_norm
    return wall, round(max(0.15, min(0.85, ratio)), 2)


def run_floorplan_inference(
    image_path: Path,
    conf_threshold: float = 0.25,
    user_width_m: float | None = None,
    user_length_m: float | None = None,
    user_height_m: float | None = None,
    room_type: str = "Living Room",
) -> Dict[str, Any]:
    img_bgr = cv2.imread(str(image_path))
    if img_bgr is None:
        raise ValueError(f"Could not decode uploaded image: {image_path.name}")

    img_h, img_w = img_bgr.shape[:2]
    rx, ry, rw, rh = _estimate_room_bounds_opencv(img_bgr)

    # Entered measurements are ALWAYS the primary source of dimensional truth.
    aspect = max(0.55, min(1.8, rh / max(1, rw)))
    room_width_m = round(user_width_m, 2) if user_width_m and user_width_m > 0 else 4.80
    room_length_m = (
        round(user_length_m, 2)
        if user_length_m and user_length_m > 0
        else round(room_width_m * aspect, 2)
    )
    room_height_m = round(user_height_m, 2) if user_height_m and user_height_m > 0 else 2.75

    weights_path = get_active_weights_path()
    detections: List[Dict[str, Any]] = []
    model_source = "opencv_fallback"
    notice = (
        "No trained YOLOv8 weights (roomfit_best.pt) found yet — using OpenCV structural estimation. "
        "Train your model on the Train Model page to power detections from your dataset."
    )

    if weights_path is not None and weights_path.exists():
        try:
            from ultralytics import YOLO

            model = YOLO(str(weights_path))
            results = model.predict(source=str(image_path), conf=conf_threshold, verbose=False)
            if results:
                res = results[0]
                names = res.names or {}
                for box in res.boxes:
                    cls_id = int(box.cls[0])
                    cls_name = str(names.get(cls_id, f"class_{cls_id}")).lower()
                    conf = float(box.conf[0])
                    x1, y1, x2, y2 = map(float, box.xyxy[0].tolist())
                    detections.append(
                        {
                            "class_name": cls_name,
                            "confidence": round(conf, 3),
                            "xyxy": [x1, y1, x2, y2],
                        }
                    )
            model_source = f"trained_yolo ({weights_path.name})"
            notice = None
        except Exception as exc:
            notice = f"Trained model failed to run ({exc}); fell back to OpenCV structural estimation."

    wall_boxes = [d for d in detections if d["class_name"] == "wall"]
    if wall_boxes:
        wx1 = min(d["xyxy"][0] for d in wall_boxes)
        wy1 = min(d["xyxy"][1] for d in wall_boxes)
        wx2 = max(d["xyxy"][2] for d in wall_boxes)
        wy2 = max(d["xyxy"][3] for d in wall_boxes)
        if wx2 - wx1 > img_w * 0.25 and wy2 - wy1 > img_h * 0.25:
            rx, ry, rw, rh = int(wx1), int(wy1), int(wx2 - wx1), int(wy2 - wy1)
            room_length_m = round(room_width_m * max(0.55, min(1.8, rh / max(1, rw))), 2)

    px_to_m = room_width_m / max(1, rw)
    openings: List[Dict[str, Any]] = []
    detected_items: List[Dict[str, Any]] = []

    for idx, det in enumerate(detections):
        cls_name = det["class_name"]
        x1, y1, x2, y2 = det["xyxy"]
        bw_px = max(12.0, x2 - x1)
        bh_px = max(12.0, y2 - y1)
        cx_norm = ((x1 + x2) / 2.0 - rx) / max(1, rw)
        cy_norm = ((y1 + y2) / 2.0 - ry) / max(1, rh)

        if cls_name in {"door", "window"}:
            wall_side, offset_ratio = _infer_wall_side(cx_norm, cy_norm)
            width_m = round(max(0.7, min(3.2, max(bw_px, bh_px) * px_to_m)), 2)
            openings.append(
                {
                    "id": f"{cls_name}-{idx + 1}",
                    "type": cls_name,
                    "label": f"{cls_name.title()} · {width_m:.2f} m",
                    "wall": wall_side,
                    "offsetRatio": offset_ratio,
                    "widthM": width_m,
                }
            )
        elif cls_name != "wall":
            meta = CLASS_CATEGORY_MAP.get(
                cls_name,
                (cls_name.replace("_", " ").title(), "Decor", "category", 80, 80),
            )
            est_w_cm = int(max(35, min(280, round(bw_px * px_to_m * 100))))
            est_d_cm = int(max(35, min(250, round(bh_px * px_to_m * 100))))
            detected_items.append(
                {
                    "id": f"{cls_name}-{idx + 1}",
                    "name": meta[0],
                    "category": meta[1],
                    "widthCm": est_w_cm or meta[3],
                    "depthCm": est_d_cm or meta[4],
                    "included": True,
                    "icon": meta[2],
                    "confidence": det["confidence"],
                    "overlayBox": {
                        "topPct": round((y1 / img_h) * 100, 1),
                        "leftPct": round((x1 / img_w) * 100, 1),
                        "widthPct": round((bw_px / img_w) * 100, 1),
                        "heightPct": round((bh_px / img_h) * 100, 1),
                    },
                }
            )

    if not openings:
        openings = [
            {"id": "win-1", "type": "window", "label": "Window · 2.10 m", "wall": "top", "offsetRatio": 0.5, "widthM": 2.1},
            {"id": "door-1", "type": "door", "label": "Door · 0.90 m", "wall": "bottom", "offsetRatio": 0.2, "widthM": 0.9},
        ]

    if not detected_items and model_source == "opencv_fallback":
        detected_items = [
            {
                "id": "sofa-1",
                "name": "3-Seat Sofa",
                "category": "Seating",
                "widthCm": 220,
                "depthCm": 95,
                "included": True,
                "icon": "weekend",
                "confidence": 0.0,
                "overlayBox": {"topPct": 30, "leftPct": 22, "widthPct": 36, "heightPct": 18},
            },
            {
                "id": "table-1",
                "name": "Oak Coffee Table",
                "category": "Tables",
                "widthCm": 120,
                "depthCm": 65,
                "included": True,
                "icon": "table_restaurant",
                "confidence": 0.0,
                "overlayBox": {"topPct": 52, "leftPct": 28, "widthPct": 22, "heightPct": 12},
            },
            {
                "id": "chair-1",
                "name": "Accent Chair",
                "category": "Seating",
                "widthCm": 78,
                "depthCm": 82,
                "included": True,
                "icon": "chair",
                "confidence": 0.0,
                "overlayBox": {"topPct": 34, "leftPct": 68, "widthPct": 16, "heightPct": 18},
            },
            {
                "id": "shelf-1",
                "name": "Bookshelf",
                "category": "Storage",
                "widthCm": 110,
                "depthCm": 38,
                "included": True,
                "icon": "shelves",
                "confidence": 0.0,
                "overlayBox": {"topPct": 68, "leftPct": 62, "widthPct": 22, "heightPct": 16},
            },
        ]

    # Architectural element analysis from image brightness & tone
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    mean_v = float(hsv[:, :, 2].mean())
    bottom_region = img_bgr[int(img_h * 0.65) :, :]
    b_mean, g_mean, r_mean = [float(x) for x in bottom_region.mean(axis=(0, 1))]
    flooring = (
        "Warm natural timber planks"
        if r_mean > b_mean + 12
        else "Light concrete / stone tile"
        if mean_v > 175
        else "Dark stained hardwood / slate"
    )
    natural_lighting = (
        "Bright natural daylight across main floor"
        if mean_v > 165
        else "Moderate ambient lighting — prioritize clear window paths"
        if mean_v > 110
        else "Low ambient daylight — prioritize reflective light finishes"
    )

    return {
        "model_source": model_source,
        "notice": notice,
        "dimensions": {
            "width": room_width_m,
            "length": room_length_m,
            "height": room_height_m,
        },
        "openings": openings,
        "detected_items": detected_items,
        "analysis": {
            "geometry": f"Rectangular {room_type.lower()} · 4 walls · 4 corners",
            "cornersCount": 4,
            "flooring": flooring,
            "ceiling": f"Flat ceiling · {room_height_m:.2f} m clear height",
            "naturalLighting": natural_lighting,
            "structuralObstacles": [
                f"{op['label']} ({op['wall']} wall)" for op in openings if op["type"] == "door"
            ]
            or ["Entry door swing clearance"],
            "placementZones": [
                "Primary central zone",
                "Natural daylight window zone",
                "Perimeter storage & circulation wall",
            ],
            "confirmed": False,
        },
        "raw_detection_count": len(detections),
    }
