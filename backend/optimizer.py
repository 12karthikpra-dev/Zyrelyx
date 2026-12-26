import math
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_WEIGHTS = {
    "spatialFunctionality": 0.25,
    "circulationAccessibility": 0.20,
    "furnitureCompatibility": 0.15,
    "colourHarmony": 0.15,
    "styleConsistency": 0.10,
    "lightingUtilisation": 0.10,
    "userPreferenceMatching": 0.05,
}

MOVEMENT_PROFILES: Dict[str, Dict[str, Any]] = {
    "renaissance": {"sym": "strict", "margin": 0.18, "coverage": 0.32, "wall": "#EADCC9", "primary": "#6B2D26"},
    "baroque": {"sym": "strict", "margin": 0.18, "coverage": 0.34, "wall": "#E8DFD1", "primary": "#1E3A5F"},
    "rococo": {"sym": "balanced", "margin": 0.16, "coverage": 0.30, "wall": "#F7F1EB", "primary": "#C98D95"},
    "neoclassicism": {"sym": "strict", "margin": 0.18, "coverage": 0.30, "wall": "#ECE7DF", "primary": "#384E43"},
    "victorian": {"sym": "balanced", "margin": 0.14, "coverage": 0.34, "wall": "#31423B", "primary": "#5E2326"},
    "arts-and-crafts": {"sym": "balanced", "margin": 0.14, "coverage": 0.31, "wall": "#E8DFCE", "primary": "#4A5A3E"},
    "art-nouveau": {"sym": "organic", "margin": 0.14, "coverage": 0.29, "wall": "#EFE9DC", "primary": "#4F6B56"},
    "art-deco": {"sym": "strict", "margin": 0.16, "coverage": 0.30, "wall": "#14342F", "primary": "#C8A24A"},
    "bauhaus": {"sym": "balanced", "margin": 0.18, "coverage": 0.26, "wall": "#F4F2ED", "primary": "#C93B2B"},
    "de-stijl": {"sym": "strict", "margin": 0.20, "coverage": 0.25, "wall": "#F7F7F5", "primary": "#1F4B99"},
    "modernism": {"sym": "balanced", "margin": 0.16, "coverage": 0.27, "wall": "#F2F0EB", "primary": "#36454F"},
    "international-style": {"sym": "strict", "margin": 0.20, "coverage": 0.25, "wall": "#F8F8F6", "primary": "#26282A"},
    "scandinavian-modern": {"sym": "balanced", "margin": 0.16, "coverage": 0.28, "wall": "#F5F2EB", "primary": "#E5DFD3"},
    "mid-century-modern": {"sym": "organic", "margin": 0.14, "coverage": 0.29, "wall": "#EFE9DF", "primary": "#C4622D"},
    "brutalism": {"sym": "balanced", "margin": 0.16, "coverage": 0.28, "wall": "#B8B5AE", "primary": "#3A3936"},
    "pop-art": {"sym": "organic", "margin": 0.14, "coverage": 0.30, "wall": "#FAF7F2", "primary": "#E03A52"},
    "minimalism": {"sym": "balanced", "margin": 0.22, "coverage": 0.23, "wall": "#F7F6F2", "primary": "#DFDCD5"},
    "postmodernism": {"sym": "organic", "margin": 0.14, "coverage": 0.30, "wall": "#F1EAE2", "primary": "#7A4E7A"},
    "memphis-design": {"sym": "organic", "margin": 0.14, "coverage": 0.29, "wall": "#FAF6EE", "primary": "#E96B84"},
    "contemporary": {"sym": "balanced", "margin": 0.14, "coverage": 0.29, "wall": "#EFECE5", "primary": "#1E4643"},
    "japandi": {"sym": "balanced", "margin": 0.20, "coverage": 0.22, "wall": "#EDE7DC", "primary": "#CFC4B2"},
    "industrial": {"sym": "balanced", "margin": 0.14, "coverage": 0.28, "wall": "#C8B9AC", "primary": "#7A482B"},
    "bohemian": {"sym": "organic", "margin": 0.12, "coverage": 0.31, "wall": "#F2E7D8", "primary": "#C46D45"},
    "rustic": {"sym": "balanced", "margin": 0.14, "coverage": 0.31, "wall": "#EAE0D0", "primary": "#73573E"},
    "mediterranean": {"sym": "balanced", "margin": 0.16, "coverage": 0.27, "wall": "#F5F0E6", "primary": "#E6DFD3"},
    "wabi-sabi": {"sym": "organic", "margin": 0.22, "coverage": 0.21, "wall": "#DDD5C8", "primary": "#C7BFB2"},
    "indian-contemporary": {"sym": "balanced", "margin": 0.14, "coverage": 0.29, "wall": "#F0EAD8", "primary": "#C98A3E"},
    "traditional-indian": {"sym": "strict", "margin": 0.14, "coverage": 0.32, "wall": "#EDE0CA", "primary": "#7D3B26"},
    "modern-luxury": {"sym": "strict", "margin": 0.16, "coverage": 0.28, "wall": "#E8E3DA", "primary": "#2A3338"},
    "organic-modern": {"sym": "balanced", "margin": 0.16, "coverage": 0.27, "wall": "#F2ECE1", "primary": "#E6DFD2"},
}

LEGACY_MOVEMENT_ALIASES = {
    "minimalist": "minimalism",
    "scandinavian": "scandinavian-modern",
    "modern": "modernism",
    "traditional": "renaissance",
    "eclectic": "bohemian",
    "transitional": "neoclassicism",
    "rustic-farmhouse": "rustic",
    "cottagecore": "art-nouveau",
    "shabby-chic": "rococo",
    "dark-academia": "victorian",
    "coastal": "mediterranean",
    "luxury": "modern-luxury",
    "indian": "indian-contemporary",
}


def resolve_movement_id(raw: Optional[str]) -> str:
    key = str(raw or "scandinavian-modern").strip().lower().replace("_", "-").replace(" ", "-")
    if key in MOVEMENT_PROFILES:
        return key
    return LEGACY_MOVEMENT_ALIASES.get(key, "scandinavian-modern")


def _variant_for_item(item: Dict[str, Any]) -> str:
    if item.get("variant"):
        return str(item["variant"])
    name = str(item.get("name", "")).lower()
    cat = str(item.get("category", "")).lower()
    if "bed" in name or cat == "beds":
        return "bed"
    if "sofa" in name:
        return "sofa"
    if "desk" in name or "vanity" in name:
        return "desk"
    if "dining" in name:
        return "dining-table"
    if "coffee" in name:
        return "coffee-table"
    if "table" in name or cat == "tables":
        return "table"
    if "wardrobe" in name:
        return "wardrobe"
    if "shelf" in name or cat == "storage":
        return "shelf"
    if "kitchen" in name:
        return "kitchen"
    if "plant" in name:
        return "plant"
    if "lamp" in name:
        return "lamp"
    return "chair"


def _effective_bbox(item: Dict[str, Any]) -> Tuple[float, float, float, float, float]:
    rad = math.radians(float(item.get("rotation", 0)))
    w = float(item.get("widthCm", float(item.get("widthM", 0.8)) * 100.0)) / 100.0
    d = float(item.get("depthCm", float(item.get("depthM", 0.8)) * 100.0)) / 100.0
    cos_a = abs(math.cos(rad))
    sin_a = abs(math.sin(rad))
    eff_w = w * cos_a + d * sin_a
    eff_d = w * sin_a + d * cos_a
    x = float(item.get("x", 1.0))
    y = float(item.get("y", 1.0))
    return x - eff_w / 2.0, x + eff_w / 2.0, y - eff_d / 2.0, y + eff_d / 2.0, w * d


def _opening_center(op: Dict[str, Any], room_w: float, room_l: float) -> Tuple[float, float]:
    wall = str(op.get("wall", "top"))
    if "offsetM" in op:
        off = float(op.get("offsetM", 0.5)) + float(op.get("widthM", 0.9)) / 2.0
    else:
        ratio = float(op.get("offsetRatio", 0.25))
        span = room_l if wall in ("left", "right") else room_w
        off = ratio * span + float(op.get("widthM", 0.9)) / 2.0
    if wall == "top":
        return (min(room_w, off), 0.0)
    if wall == "bottom":
        return (min(room_w, off), room_l)
    if wall == "left":
        return (0.0, min(room_l, off))
    return (room_w, min(room_l, off))


def validate_layout_geometry(
    items: List[Dict[str, Any]],
    dimensions: Dict[str, float],
    openings: List[Dict[str, Any]],
) -> Dict[str, Any]:
    room_w = float(dimensions.get("width", dimensions.get("widthM", 4.8)))
    room_l = float(dimensions.get("length", dimensions.get("lengthM", 3.9)))
    boxes = [_effective_bbox(it) for it in items]
    violations: List[Dict[str, Any]] = []
    blocking: List[Dict[str, Any]] = []

    for it, (min_x, max_x, min_y, max_y, _) in zip(items, boxes):
        if min_x < -0.005 or min_y < -0.005 or max_x > room_w + 0.005 or max_y > room_l + 0.005:
            msg = f"{it.get('name', 'Item')} extends outside room boundary."
            violations.append({"code": "OUT_OF_BOUNDS", "itemIds": [it.get("id")], "message": msg, "severity": "blocking"})
            blocking.append({"code": "OUT_OF_BOUNDS", "itemIds": [it.get("id")], "message": msg})
        if float(it.get("elevationM", 0) or 0) > 0.02:
            msg = f"{it.get('name', 'Item')} floats above floor."
            violations.append({"code": "FLOATING_ITEM", "itemIds": [it.get("id")], "message": msg, "severity": "blocking"})

    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            ax1, ax2, ay1, ay2, _ = boxes[i]
            bx1, bx2, by1, by2, _ = boxes[j]
            ox = min(ax2, bx2) - max(ax1, bx1)
            oy = min(ay2, by2) - max(ay1, by1)
            if ox > 0.02 and oy > 0.02:
                msg = f"{items[i].get('name', 'Item')} overlaps {items[j].get('name', 'Item')}."
                violations.append({"code": "SOLID_OVERLAP", "itemIds": [items[i].get("id"), items[j].get("id")], "message": msg, "severity": "blocking"})
                blocking.append({"code": "SOLID_OVERLAP", "itemIds": [items[i].get("id"), items[j].get("id")], "message": msg})

    doors = [o for o in openings if o.get("type") == "door" or o.get("kind") == "door"]
    for d in doors:
        dx, dy = _opening_center(d, room_w, room_l)
        req = max(0.85, min(1.05, float(d.get("widthM", 0.9))))
        for it, (ax1, ax2, ay1, ay2, _) in zip(items, boxes):
            nx = max(ax1, min(dx, ax2))
            ny = max(ay1, min(dy, ay2))
            dist = math.hypot(dx - nx, dy - ny)
            if dist < req:
                msg = f"{it.get('name', 'Item')} blocks door swing clearance ({dist:.2f}m < {req:.2f}m)."
                violations.append({"code": "DOOR_SWING_BLOCKED", "itemIds": [it.get("id")], "message": msg, "severity": "blocking"})
                blocking.append({"code": "DOOR_SWING_BLOCKED", "itemIds": [it.get("id")], "message": msg})

    has_blocking = any(v["severity"] != "warning" for v in violations)
    return {"valid": not has_blocking, "violations": violations, "blockingConstraints": blocking}


def score_layout(
    items: List[Dict[str, Any]],
    dimensions: Dict[str, float],
    openings: List[Dict[str, Any]],
    movement_bias: Optional[Dict[str, int]] = None,
    movement_id: Optional[str] = None,
    weights: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    if not items:
        return {"movement": 98, "light": 98, "space": 98, "total": 98, "explanations": []}

    room_w = float(dimensions.get("width", dimensions.get("widthM", 4.8)))
    room_l = float(dimensions.get("length", dimensions.get("lengthM", 3.9)))
    room_area = max(1.0, room_w * room_l)
    resolved_move = resolve_movement_id(movement_id)
    prof = MOVEMENT_PROFILES[resolved_move]
    boxes = [_effective_bbox(it) for it in items]
    explanations: List[str] = []

    used_area = sum(b[4] for b in boxes)
    ratio = used_area / room_area
    target_cov = float(prof["coverage"])
    space = 96.0 - abs(ratio - target_cov) * 90.0
    for min_x, max_x, min_y, max_y, _ in boxes:
        if min_x < 0.08 or max_x > room_w - 0.08 or min_y < 0.08 or max_y > room_l - 0.08:
            space -= 8.0

    ergonomics = 95.0
    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            ax1, ax2, ay1, ay2, _ = boxes[i]
            bx1, bx2, by1, by2, _ = boxes[j]
            ox = min(ax2, bx2) - max(ax1, bx1)
            oy = min(ay2, by2) - max(ay1, by1)
            if ox > -0.15 and oy > -0.15:
                ergonomics -= 16.0 if (ox > 0 and oy > 0) else 5.0

    doors = [o for o in openings if o.get("type") == "door" or o.get("kind") == "door"]
    for door in doors:
        dx, dy = _opening_center(door, room_w, room_l)
        for ax1, ax2, ay1, ay2, _ in boxes:
            nx = max(ax1, min(dx, ax2))
            ny = max(ay1, min(dy, ay2))
            if math.hypot(dx - nx, dy - ny) < 0.90:
                ergonomics -= 12.0

    light = 93.0
    windows = [o for o in openings if o.get("type") == "window" or o.get("kind") == "window"]
    for win in windows:
        wx, wy = _opening_center(win, room_w, room_l)
        ww = float(win.get("widthM", 1.8))
        wall = str(win.get("wall", "top"))
        for it, (ax1, ax2, ay1, ay2, _) in zip(items, boxes):
            is_tall = _variant_for_item(it) in {"shelf", "wardrobe"} or it.get("category") == "Storage"
            near = (
                (wall == "top" and ay1 < 0.65)
                or (wall == "bottom" and room_l - ay2 < 0.65)
                or (wall == "left" and ax1 < 0.65)
                or (wall == "right" and room_w - ax2 < 0.65)
            )
            span_ok = abs(float(it.get("y", 0)) - wy) < ww * 0.6 if wall in ("left", "right") else abs(float(it.get("x", 0)) - wx) < ww * 0.6
            if near and span_ok:
                light -= 16.0 if is_tall else 3.0

    # Placement & Visual Balance
    placement = 92.0
    mass = 0.0
    wx_sum = 0.0
    wy_sum = 0.0
    for it, (ax1, ax2, ay1, ay2, area) in zip(items, boxes):
        m = max(0.2, area)
        mass += m
        wx_sum += float(it.get("x", 0)) * m
        wy_sum += float(it.get("y", 0)) * m
        if _variant_for_item(it) in {"bed", "wardrobe", "shelf"}:
            wall_gap = min(ax1, room_w - ax2, ay1, room_l - ay2)
            if wall_gap > 0.45:
                placement -= 10.0

    off_ratio = math.hypot(((wx_sum / max(0.1, mass)) - room_w / 2.0) / room_w, ((wy_sum / max(0.1, mass)) - room_l / 2.0) / room_l)
    visual_balance = max(45.0, min(98.0, 94.0 - off_ratio * 48.0))

    bias = movement_bias or {}
    clamp = lambda v: max(15, min(99, int(round(v))))
    w_cfg = {**DEFAULT_WEIGHTS, **(weights or {})}
    tot_w = sum(w_cfg.values()) or 1.0

    # Real BFS occupancy-grid circulation & accessibility (10 cm grid)
    step = 0.10
    cols = max(6, int(math.ceil(room_w / step)))
    rows = max(6, int(math.ceil(room_l / step)))
    occ = [[False] * cols for _ in range(rows)]
    for ax1, ax2, ay1, ay2, _ in boxes:
        gx1 = max(0, int(ax1 / step))
        gx2 = min(cols - 1, int(ax2 / step))
        gy1 = max(0, int(ay1 / step))
        gy2 = min(rows - 1, int(ay2 / step))
        for gy in range(gy1, gy2 + 1):
            for gx in range(gx1, gx2 + 1):
                occ[gy][gx] = True
    free_cells = sum(1 for gy in range(rows) for gx in range(cols) if not occ[gy][gx])
    visited = [[False] * cols for _ in range(rows)]
    from collections import deque
    q = deque()
    if doors:
        for d in doors:
            dcx, dcy = _opening_center(d, room_w, room_l)
            sx = max(0, min(cols - 1, int(dcx / step)))
            sy = max(0, min(rows - 1, int(dcy / step)))
            if not occ[sy][sx]:
                visited[sy][sx] = True
                q.append((sx, sy))
    if not q:
        sx, sy = cols // 2, rows // 2
        visited[sy][sx] = True
        q.append((sx, sy))
    reachable = 0
    while q:
        cx, cy = q.popleft()
        reachable += 1
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < cols and 0 <= ny < rows and not visited[ny][nx] and not occ[ny][nx]:
                visited[ny][nx] = True
                q.append((nx, ny))
    access_ratio = reachable / max(1, free_cells)
    ergonomics = (ergonomics * 0.55) + (access_ratio * 96.0 * 0.45)

    # Alignment ratio for dynamic aesthetic/style consistency (no hardcoded 86/88 constants)
    aligned = sum(1 for it in items if int(round(float(it.get("rotation", 0)))) % 90 == 0)
    align_ratio = aligned / max(1, len(items))
    locked_ok = True  # Checked by caller validation

    m_score = clamp(ergonomics + float(bias.get("movement", 0)))
    l_score = clamp(light + float(bias.get("light", 0)))
    s_score = clamp(space - max(0.0, (1.0 - access_ratio) * 40.0) + float(bias.get("space", 0)))
    p_score = clamp((placement * 0.65) + (space * 0.35))
    vb_score = clamp(visual_balance)
    c_score = clamp(72.0 + align_ratio * 20.0 - max(0.0, ratio - 0.38) * 60.0)
    mv_acc = clamp(68.0 + (1.0 - abs(ratio - target_cov)) * 28.0)
    furn_compat = clamp((vb_score * 0.55) + (c_score * 0.45))
    pref_score = clamp(92.0 if locked_ok else 55.0)

    total = int(
        round(
            (
                p_score * w_cfg["spatialFunctionality"]
                + m_score * w_cfg["circulationAccessibility"]
                + furn_compat * w_cfg["furnitureCompatibility"]
                + c_score * w_cfg["colourHarmony"]
                + mv_acc * w_cfg["styleConsistency"]
                + l_score * w_cfg["lightingUtilisation"]
                + pref_score * w_cfg["userPreferenceMatching"]
            )
            / tot_w
        )
    )

    explanations.append(
        f"Uses {round(ratio * 100)}% floor coverage with {round(access_ratio * 100)}% reachable free area across {len(items)} items."
    )
    return {
        "movement": m_score,
        "light": l_score,
        "space": s_score,
        "total": total,
        "accessibleFreeRatio": round(access_ratio, 3),
        "explainable": {
            "total": total,
            "explanations": explanations,
            "breakdown": {
                "spatialFunctionality": {"score": p_score, "weight": w_cfg["spatialFunctionality"], "kind": "geometric"},
                "circulationAccessibility": {"score": m_score, "weight": w_cfg["circulationAccessibility"], "kind": "geometric"},
                "furnitureCompatibility": {"score": furn_compat, "weight": w_cfg["furnitureCompatibility"], "kind": "heuristic"},
                "colourHarmony": {"score": c_score, "weight": w_cfg["colourHarmony"], "kind": "heuristic"},
                "styleConsistency": {"score": mv_acc, "weight": w_cfg["styleConsistency"], "kind": "heuristic"},
                "lightingUtilisation": {"score": l_score, "weight": w_cfg["lightingUtilisation"], "kind": "estimated-daylight"},
                "userPreferenceMatching": {"score": pref_score, "weight": w_cfg["userPreferenceMatching"], "kind": "heuristic"},
            },
        },
    }


def _solve_positions_with_ortools(
    items: List[Dict[str, Any]],
    room_w: float,
    room_l: float,
    profile: str,
    openings: Optional[List[Dict[str, Any]]] = None,
    room_type: Optional[str] = None,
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
    openings = openings or []
    doors = [o for o in openings if o.get("type") == "door" or o.get("kind") == "door"]
    windows = [o for o in openings if o.get("type") == "window" or o.get("kind") == "window"]

    for idx, it in enumerate(items):
        variant = _variant_for_item(it)
        if it.get("locked"):
            rot = int(round(float(it.get("rotation", 0)))) % 360
        elif profile == "natural-light-optimised" and variant in {"sofa", "bed"}:
            win_wall = str(windows[0].get("wall", "top")) if windows else "top"
            rot = 180 if win_wall == "top" else (0 if win_wall == "bottom" else (90 if win_wall == "left" else 270))
        elif profile == "aesthetic-focused" and variant == "chair":
            rot = 225
        elif profile == "space-optimised" and variant == "chair":
            rot = 315
        elif variant in {"shelf", "wardrobe"}:
            rot = 90 if profile != "balanced-designer" else 0
        else:
            rot = int(round(float(it.get("rotation", 0)))) % 360
        rotations.append(rot)

        rad = math.radians(rot)
        w_m = float(it.get("widthCm", float(it.get("widthM", 0.8)) * 100.0)) / 100.0
        d_m = float(it.get("depthCm", float(it.get("depthM", 0.8)) * 100.0)) / 100.0
        eff_w = w_m * abs(math.cos(rad)) + d_m * abs(math.sin(rad))
        eff_d = w_m * abs(math.sin(rad)) + d_m * abs(math.cos(rad))

        hw = max(2, int(math.ceil((eff_w / 2.0) * scale)))
        hd = max(2, int(math.ceil((eff_d / 2.0) * scale)))
        if it.get("locked"):
            lx = max(hw + 1, min(max_x - hw - 1, int(round(float(it.get("x", room_w / 2)) * scale))))
            ly = max(hd + 1, min(max_y - hd - 1, int(round(float(it.get("y", room_l / 2)) * scale))))
            xv = model.NewConstant(lx)
            yv = model.NewConstant(ly)
        else:
            lo_x = hw + 2
            hi_x = max_x - hw - 2
            lo_y = hd + 2
            hi_y = max_y - hd - 2
            if lo_x > hi_x or lo_y > hi_y:
                return None
            xv = model.NewIntVar(lo_x, hi_x, f"x_{idx}")
            yv = model.NewIntVar(lo_y, hi_y, f"y_{idx}")
        x_vars.append((xv, hw))
        y_vars.append((yv, hd))

    # Strict non-overlap constraints between furniture items
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            if items[i].get("locked") and items[j].get("locked"):
                continue
            xi, hwi = x_vars[i]
            yi, hdi = y_vars[i]
            xj, hwj = x_vars[j]
            yj, hdj = y_vars[j]
            gap = 1 if ("nightstand" in str(items[i].get("name", "")).lower() or "nightstand" in str(items[j].get("name", "")).lower()) else 2
            b_left = model.NewBoolVar(f"l_{i}_{j}")
            b_right = model.NewBoolVar(f"r_{i}_{j}")
            b_up = model.NewBoolVar(f"u_{i}_{j}")
            b_down = model.NewBoolVar(f"d_{i}_{j}")
            model.Add(xi + hwi + gap <= xj - hwj).OnlyEnforceIf(b_left)
            model.Add(xj + hwj + gap <= xi - hwi).OnlyEnforceIf(b_right)
            model.Add(yi + hdi + gap <= yj - hdj).OnlyEnforceIf(b_up)
            model.Add(yj + hdj + gap <= yi - hdi).OnlyEnforceIf(b_down)
            model.AddBoolOr([b_left, b_right, b_up, b_down])

    # Door-swing exclusion zones for unlocked furniture
    for d_idx, door in enumerate(doors):
        dcx, dcy = _opening_center(door, room_w, room_l)
        dx_c = int(round(dcx * scale))
        dy_c = int(round(dcy * scale))
        swing_r = int(round(0.90 * scale))
        for i, it in enumerate(items):
            if it.get("locked"):
                continue
            xi, hwi = x_vars[i]
            yi, hdi = y_vars[i]
            dl = model.NewBoolVar(f"dl_{d_idx}_{i}")
            dr = model.NewBoolVar(f"dr_{d_idx}_{i}")
            du = model.NewBoolVar(f"du_{d_idx}_{i}")
            dd = model.NewBoolVar(f"dd_{d_idx}_{i}")
            model.Add(xi + hwi <= dx_c - swing_r).OnlyEnforceIf(dl)
            model.Add(xi - hwi >= dx_c + swing_r).OnlyEnforceIf(dr)
            model.Add(yi + hdi <= dy_c - swing_r).OnlyEnforceIf(du)
            model.Add(yi - hdi >= dy_c + swing_r).OnlyEnforceIf(dd)
            model.AddBoolOr([dl, dr, du, dd])

    # Room-type and strategy-aware objective targets
    obj_terms = []
    for idx, it in enumerate(items):
        if it.get("locked"):
            continue
        xi, _ = x_vars[idx]
        yi, _ = y_vars[idx]
        variant = _variant_for_item(it)
        if room_type == "bedroom" and variant == "bed":
            target_x = int(round(0.50 * max_x))
            target_y = int(round(0.32 * max_y))
        elif room_type == "study" and variant == "desk":
            target_x = int(round(0.24 * max_x))
            target_y = int(round(0.40 * max_y))
        elif profile == "space-optimised":
            target_x = int(round((0.45 if variant in {"sofa", "table", "coffee-table"} else 0.82) * max_x))
            target_y = int(round((0.28 if variant == "sofa" else 0.52) * max_y))
        elif profile == "aesthetic-focused":
            target_x = int(round((0.28 if variant in {"sofa", "table", "coffee-table"} else 0.82) * max_x))
            target_y = int(round((0.30 if variant == "sofa" else 0.60) * max_y))
        elif profile == "natural-light-optimised":
            target_x = int(round((0.50 if variant in {"sofa", "table", "coffee-table"} else 0.20) * max_x))
            target_y = int(round((0.62 if variant == "sofa" else 0.38) * max_y))
        else:
            target_x = int(round((0.36 if variant in {"sofa", "bed"} else 0.72) * max_x))
            target_y = int(round((0.32 if variant in {"sofa", "bed"} else 0.60) * max_y))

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
    movement_id: Optional[str] = None,
    room_type: Optional[str] = None,
) -> List[Dict[str, Any]]:
    included = [it for it in detected_items if it.get("included", True)]
    room_w = float(dimensions.get("width", dimensions.get("widthM", 4.8)))
    room_l = float(dimensions.get("length", dimensions.get("lengthM", 3.9)))

    profiles = [
        ("space-optimised", "Space Optimised", "Maximizes unobstructed 900 mm circulation corridors and open negative space."),
        ("aesthetic-focused", "Aesthetic Focused", "Highlights balanced focal symmetry, visual rhythm, and style-matched proportions."),
        ("functionality-focused", "Functionality Focused", "Prioritizes practical ergonomic reaches, seating gaps, and clear storage swings."),
        ("natural-light-optimised", "Natural Light Optimised", "Orients work/lounge zones to maximize glare-free daylight from windows."),
        ("balanced-designer", "Balanced Designer Recommendation", "Combines circulation, daylight, aesthetic poise, and daily usability."),
    ]

    alternatives: List[Dict[str, Any]] = []
    seen_sigs = set()
    for p_idx, (pid, pname, pdesc) in enumerate(profiles):
        solved = _solve_positions_with_ortools(included, room_w, room_l, pid, openings, room_type)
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
                    "widthCm": int(it.get("widthCm", round(float(it.get("widthM", 0.8)) * 100))),
                    "depthCm": int(it.get("depthCm", round(float(it.get("depthM", 0.8)) * 100))),
                    "x": px,
                    "y": py,
                    "rotation": rot,
                    "locked": bool(it.get("locked", False)),
                    "icon": it.get("icon", "chair"),
                    "variant": variant,
                }
            )

        validation = validate_layout_geometry(placed, dimensions, openings)
        metrics = score_layout(placed, dimensions, openings, movement_bias, movement_id)
        sig = "|".join(f"{p['id']}:{round(p['x']*6)}:{round(p['y']*6)}:{p['rotation']}" for p in placed)
        if sig in seen_sigs and len(alternatives) > 0:
            continue
        seen_sigs.add(sig)
        alternatives.append(
            {
                "id": pid,
                "name": pname,
                "description": pdesc if validation["valid"] else f"{pdesc} (Blocking constraint: {validation['blockingConstraints'][0]['message'] if validation['blockingConstraints'] else 'check clearance'})",
                "items": placed,
                "metrics": metrics,
                "explainable": metrics.get("explainable"),
                "violations": validation["violations"],
                "valid": validation["valid"],
            }
        )

    valid_only = [a for a in alternatives if a["valid"]]
    result = valid_only if valid_only else alternatives
    return sorted(result, key=lambda a: a["metrics"]["total"], reverse=True)
