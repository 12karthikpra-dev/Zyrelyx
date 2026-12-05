import math
from typing import Any, Dict, List, Optional, Tuple

from ml.drive_pattern_learner import get_learned_patterns_summary


def _variant_for_item(item: Dict[str, Any]) -> str:
    if item.get("variant"):
        return str(item["variant"])
    name = str(item.get("name", "")).lower()
    cat = str(item.get("category", "")).lower()
    if "bed" in name or cat == "beds":
        return "bed"
    if "sofa" in name:
        return "sofa"
    if "desk" in name:
        return "desk"
    if "table" in name or cat == "tables":
        return "table"
    if "shelf" in name or "wardrobe" in name or cat == "storage":
        return "shelf"
    if "plant" in name:
        return "plant"
    if "lamp" in name:
        return "lamp"
    return "chair"


def _effective_bbox(item: Dict[str, Any]) -> Tuple[float, float, float, float, float]:
    rad = math.radians(float(item.get("rotation", 0)))
    w = float(item.get("widthCm", 80)) / 100.0
    d = float(item.get("depthCm", 80)) / 100.0
    cos_a = abs(math.cos(rad))
    sin_a = abs(math.sin(rad))
    eff_w = w * cos_a + d * sin_a
    eff_d = w * sin_a + d * cos_a
    x = float(item.get("x", 1.0))
    y = float(item.get("y", 1.0))
    return x - eff_w / 2.0, x + eff_w / 2.0, y - eff_d / 2.0, y + eff_d / 2.0, w * d


def score_layout(
    items: List[Dict[str, Any]],
    dimensions: Dict[str, float],
    openings: List[Dict[str, Any]],
    movement_bias: Optional[Dict[str, int]] = None,
) -> Dict[str, int]:
    if not items:
        return {"movement": 98, "light": 98, "space": 98, "total": 98}

    room_w = float(dimensions.get("width", 4.8))
    room_l = float(dimensions.get("length", 3.9))
    room_area = max(1.0, room_w * room_l)
    boxes = [_effective_bbox(it) for it in items]

    used_area = sum(b[4] for b in boxes)
    ratio = used_area / room_area
    space = 95.0 - abs(ratio - 0.30) * 85.0
    for min_x, max_x, min_y, max_y, _ in boxes:
        if min_x < 0.08 or max_x > room_w - 0.08 or min_y < 0.08 or max_y > room_l - 0.08:
            space -= 9.0

    movement = 94.0
    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            ax1, ax2, ay1, ay2, _ = boxes[i]
            bx1, bx2, by1, by2, _ = boxes[j]
            ox = min(ax2, bx2) - max(ax1, bx1)
            oy = min(ay2, by2) - max(ay1, by1)
            if ox > -0.15 and oy > -0.15:
                movement -= 14.0 if (ox > 0 and oy > 0) else 4.0

    light = 92.0
    for opening in openings:
        wall = opening.get("wall", "top")
        horizontal = wall in ("top", "bottom")
        span = room_w if horizontal else room_l
        center = float(opening.get("offsetRatio", 0.5)) * span
        half = float(opening.get("widthM", 0.9)) / 2
        for item, (left, right, top, bottom, _) in zip(items, boxes):
            low, high = (left, right) if horizontal else (top, bottom)
            if high <= center - half or low >= center + half:
                continue
            clearance = {"top": top, "bottom": room_l - bottom,
                         "left": left, "right": room_w - right}.get(wall, 0)
            if opening.get("type") == "door" and clearance < 2 * half:
                movement -= 18
            if opening.get("type") == "window" and clearance < 0.65:
                light -= 14 if _variant_for_item(item) == "shelf" else 4

    bias = movement_bias or {}
    clamp = lambda v: max(45, min(99, int(round(v))))
    m_score = clamp(movement + float(bias.get("movement", 0)))
    l_score = clamp(light + float(bias.get("light", 0)))
    s_score = clamp(space + float(bias.get("space", 0)))
    total = int(round((m_score + l_score + s_score) / 3.0))
    return {"movement": m_score, "light": l_score, "space": s_score, "total": total}


def _solve_positions_with_ortools(
    items: List[Dict[str, Any]],
    room_w: float,
    room_l: float,
    profile: str,
) -> Optional[List[Tuple[float, float, int]]]:
    try:
        from ortools.sat.python import cp_model
    except ImportError:
        return None

    model = cp_model.CpModel()
    scale = 10  # 10 cm grid resolution
    max_x = int(round(room_w * scale))
    max_y = int(round(room_l * scale))

    x_vars = []
    y_vars = []
    rotations = []

    for idx, it in enumerate(items):
        variant = _variant_for_item(it)
        rot = 0
        if profile == "daylight-first" and variant in {"sofa", "bed"}:
            rot = 180
        elif profile == "cozy-corner" and variant == "chair":
            rot = 225
        elif profile == "open-flow" and variant == "chair":
            rot = 315
        elif variant == "shelf":
            rot = 90 if profile != "social-hub" else 0
        rotations.append(rot)

        rad = math.radians(rot)
        w_m = float(it.get("widthCm", 80)) / 100.0
        d_m = float(it.get("depthCm", 80)) / 100.0
        eff_w = w_m * abs(math.cos(rad)) + d_m * abs(math.sin(rad))
        eff_d = w_m * abs(math.sin(rad)) + d_m * abs(math.cos(rad))

        hw = max(2, int(math.ceil((eff_w / 2.0) * scale)))
        hd = max(2, int(math.ceil((eff_d / 2.0) * scale)))
        xv = model.NewIntVar(hw + 2, max(hw + 2, max_x - hw - 2), f"x_{idx}")
        yv = model.NewIntVar(hd + 2, max(hd + 2, max_y - hd - 2), f"y_{idx}")
        x_vars.append((xv, hw))
        y_vars.append((yv, hd))

    # Non-overlap constraints
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            xi, hwi = x_vars[i]
            yi, hdi = y_vars[i]
            xj, hwj = x_vars[j]
            yj, hdj = y_vars[j]
            gap = 2  # 20cm clearance
            b_left = model.NewBoolVar(f"l_{i}_{j}")
            b_right = model.NewBoolVar(f"r_{i}_{j}")
            b_up = model.NewBoolVar(f"u_{i}_{j}")
            b_down = model.NewBoolVar(f"d_{i}_{j}")
            model.Add(xi + hwi + gap <= xj - hwj).OnlyEnforceIf(b_left)
            model.Add(xj + hwj + gap <= xi - hwi).OnlyEnforceIf(b_right)
            model.Add(yi + hdi + gap <= yj - hdj).OnlyEnforceIf(b_up)
            model.Add(yj + hdj + gap <= yi - hdi).OnlyEnforceIf(b_down)
            model.AddBoolOr([b_left, b_right, b_up, b_down])

    # Profile-specific objective targets
    obj_terms = []
    for idx, it in enumerate(items):
        xi, _ = x_vars[idx]
        yi, _ = y_vars[idx]
        variant = _variant_for_item(it)
        if profile == "open-flow":
            target_x = int(round((0.45 if variant in {"sofa", "table"} else 0.82) * max_x))
            target_y = int(round((0.28 if variant == "sofa" else 0.52) * max_y))
        elif profile == "cozy-corner":
            target_x = int(round((0.28 if variant in {"sofa", "table"} else 0.82) * max_x))
            target_y = int(round((0.30 if variant == "sofa" else 0.60) * max_y))
        elif profile == "daylight-first":
            target_x = int(round((0.50 if variant in {"sofa", "table"} else 0.20) * max_x))
            target_y = int(round((0.62 if variant == "sofa" else 0.38) * max_y))
        else:  # social-hub / perimeter
            target_x = int(round((0.36 if variant == "sofa" else 0.72) * max_x))
            target_y = int(round((0.32 if variant == "sofa" else 0.60) * max_y))

        dx = model.NewIntVar(0, max_x, f"dx_{idx}")
        dy = model.NewIntVar(0, max_y, f"dy_{idx}")
        model.AddAbsEquality(dx, xi - target_x)
        model.AddAbsEquality(dy, yi - target_y)
        obj_terms.extend([dx, dy])

    model.Minimize(sum(obj_terms))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 1.5
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None

    return [
        (round(solver.Value(x_vars[i][0]) / scale, 2), round(solver.Value(y_vars[i][0]) / scale, 2), rotations[i])
        for i in range(len(items))
    ]


def generate_layout_alternatives(
    detected_items: List[Dict[str, Any]],
    dimensions: Dict[str, float],
    openings: List[Dict[str, Any]],
    movement_bias: Optional[Dict[str, int]] = None,
) -> List[Dict[str, Any]]:
    included = [it for it in detected_items if it.get("included", True)]
    room_w = float(dimensions.get("width", 4.8))
    room_l = float(dimensions.get("length", 3.9))

    profiles = [
        ("open-flow", "Open flow", "Unobstructed central walkway from entry to window."),
        ("cozy-corner", "Cozy corner", "Anchored corner seating with dedicated reading nook."),
        ("daylight-first", "Daylight first", "Seating oriented toward windows for maximum natural light."),
        ("social-hub", "Social hub", "Balanced face-to-face seating around a central table."),
    ]

    learned = get_learned_patterns_summary()
    learned_bonus_map: Dict[str, int] = {}
    if learned:
        for idx_rank, entry in enumerate(learned.get("top_layout_archetypes", [])):
            arch = entry.get("archetype")
            if arch:
                learned_bonus_map[str(arch)] = max(0, 3 - idx_rank)

    alternatives: List[Dict[str, Any]] = []
    for p_idx, (pid, pname, pdesc) in enumerate(profiles):
        solved = _solve_positions_with_ortools(included, room_w, room_l, pid)
        placed: List[Dict[str, Any]] = []
        for idx, it in enumerate(included):
            variant = _variant_for_item(it)
            if solved is not None:
                px, py, rot = solved[idx]
            else:
                col = idx % 2
                row = idx // 2
                px = round(min(room_w - 0.65, 1.15 + col * (room_w * 0.42) + p_idx * 0.12), 2)
                py = round(min(room_l - 0.65, 1.05 + row * (room_l * 0.34)), 2)
                rot = (p_idx * 45) % 360 if variant == "chair" else 0

            placed.append(
                {
                    "id": it["id"],
                    "name": it["name"],
                    "category": it.get("category", "Seating"),
                    "widthCm": int(it.get("widthCm", 80)),
                    "depthCm": int(it.get("depthCm", 80)),
                    "x": px,
                    "y": py,
                    "rotation": rot,
                    "icon": it.get("icon", "chair"),
                    "variant": variant,
                }
            )

        metrics = score_layout(placed, dimensions, openings, movement_bias)
        bonus = learned_bonus_map.get(pid, 0)
        if bonus:
            metrics = {
                **metrics,
                "total": min(99, metrics["total"] + bonus),
            }
        alternatives.append(
            {
                "id": pid,
                "name": pname,
                "description": pdesc,
                "items": placed,
                "metrics": metrics,
            }
        )

    alternatives.sort(key=lambda a: a["metrics"]["total"], reverse=True)
    return alternatives
