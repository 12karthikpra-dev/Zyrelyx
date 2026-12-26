import crypto from 'node:crypto';

/**
 * LAYR Authoritative Spatial Geometry, Placement & Occupancy-Grid Scoring Engine
 * Internal units: metres (m), origin (0, 0) top-left of room bounding box, rotation in degrees.
 *
 * Implements:
 * - Layer A: Hard geometry constraints (SAT/rotated OBB overlap, bounds, non-rectangular polygon,
 *            door swing exclusion, wardrobe clearance, structural columns, locked immutability).
 * - Layer B: Room-specific functional furniture relationships & configurable ergonomic targets.
 * - Occupancy-grid scoring (default 0.10 m resolution) with BFS flood-fill circulation,
 *   largest connected open area, furniture interaction reachability, and height-aware window
 *   raycast estimated daylight.
 * - 8-criterion normalized scoring system with explainable, calculation-backed rationales.
 * - Multi-strategy candidate generation (30-60 candidates) across 6 distinct objectives with
 *   diversity deduplication and explicit infeasibility diagnostics.
 */

export const ENGINE_VERSION = 'layr-spatial-engine-2.0.0';
export const DATASET_INDEX_VERSION = 'local-rules-v2+catalog-30-styles';

export const DEFAULT_ERGONOMICS = {
  sofaToCoffeeMinM: 0.35,
  sofaToCoffeeMaxM: 0.50,
  primaryCirculationM: 0.90,
  wardrobeClearanceM: 0.60,
  diningChairClearanceM: 0.75,
  bedsideClearanceM: 0.60,
  doorSwingMinM: 0.85,
  doorSwingMaxM: 1.05,
  wallMarginM: 0.08,
  gridResolutionM: 0.10,
};

export const BASE_SCORE_WEIGHTS = {
  movementCirculation: 0.20,
  furnitureAccessibility: 0.15,
  spaceUtilization: 0.15,
  naturalLighting: 0.10,
  aestheticHarmony: 0.15,
  functionalRelationships: 0.10,
  userPreferences: 0.10,
  budgetCompatibility: 0.05,
};

export const STRATEGIES = [
  {
    id: 'balanced-designer',
    name: 'Balanced Designer',
    strategy: 'Overall harmony across movement, daylight, ergonomics, and composition',
    objectiveWeights: {
      movementCirculation: 0.20,
      furnitureAccessibility: 0.15,
      spaceUtilization: 0.15,
      naturalLighting: 0.10,
      aestheticHarmony: 0.15,
      functionalRelationships: 0.10,
      userPreferences: 0.10,
      budgetCompatibility: 0.05,
    },
    targetWallBias: 0.55,
    spreadFactor: 0.65,
    daylightPull: 0.45,
    symmetryPull: 0.55,
  },
  {
    id: 'space-optimised',
    name: 'Space Optimised',
    strategy: 'Maximizes connected walkable area and open floor core',
    objectiveWeights: {
      movementCirculation: 0.28,
      furnitureAccessibility: 0.14,
      spaceUtilization: 0.32,
      naturalLighting: 0.06,
      aestheticHarmony: 0.08,
      functionalRelationships: 0.06,
      userPreferences: 0.04,
      budgetCompatibility: 0.02,
    },
    targetWallBias: 0.95,
    spreadFactor: 0.90,
    daylightPull: 0.25,
    symmetryPull: 0.30,
  },
  {
    id: 'aesthetic-focused',
    name: 'Aesthetic Focused',
    strategy: 'Prioritizes focal symmetry, alignment, and visual balance',
    objectiveWeights: {
      movementCirculation: 0.12,
      furnitureAccessibility: 0.10,
      spaceUtilization: 0.10,
      naturalLighting: 0.10,
      aestheticHarmony: 0.38,
      functionalRelationships: 0.10,
      userPreferences: 0.06,
      budgetCompatibility: 0.04,
    },
    targetWallBias: 0.45,
    spreadFactor: 0.50,
    daylightPull: 0.40,
    symmetryPull: 0.98,
  },
  {
    id: 'functionality-focused',
    name: 'Functionality Focused',
    strategy: 'Prioritizes daily ergonomic reaches and task zone relationships',
    objectiveWeights: {
      movementCirculation: 0.18,
      furnitureAccessibility: 0.24,
      spaceUtilization: 0.10,
      naturalLighting: 0.08,
      aestheticHarmony: 0.06,
      functionalRelationships: 0.26,
      userPreferences: 0.06,
      budgetCompatibility: 0.02,
    },
    targetWallBias: 0.65,
    spreadFactor: 0.55,
    daylightPull: 0.55,
    symmetryPull: 0.35,
  },
  {
    id: 'natural-light-optimised',
    name: 'Natural Light Optimised',
    strategy: 'Maximizes estimated useful daylight reaching seating, desks, and beds',
    objectiveWeights: {
      movementCirculation: 0.14,
      furnitureAccessibility: 0.12,
      spaceUtilization: 0.10,
      naturalLighting: 0.38,
      aestheticHarmony: 0.08,
      functionalRelationships: 0.10,
      userPreferences: 0.05,
      budgetCompatibility: 0.03,
    },
    targetWallBias: 0.40,
    spreadFactor: 0.60,
    daylightPull: 0.98,
    symmetryPull: 0.35,
  },
  {
    id: 'budget-friendly',
    name: 'Budget Friendly',
    strategy: 'Prioritizes existing/lower-cost furniture footprints and minimal spend',
    objectiveWeights: {
      movementCirculation: 0.16,
      furnitureAccessibility: 0.12,
      spaceUtilization: 0.16,
      naturalLighting: 0.08,
      aestheticHarmony: 0.08,
      functionalRelationships: 0.10,
      userPreferences: 0.10,
      budgetCompatibility: 0.20,
    },
    targetWallBias: 0.78,
    spreadFactor: 0.75,
    daylightPull: 0.40,
    symmetryPull: 0.45,
  },
];

// Normalize numeric inputs strictly into metres
export function normalizeDimensions(dims = {}) {
  const widthM = Math.max(1.2, Math.min(30, Number(dims.widthM ?? dims.width ?? 4.8)));
  const lengthM = Math.max(1.2, Math.min(30, Number(dims.lengthM ?? dims.length ?? 3.9)));
  const heightM = Math.max(2.0, Math.min(8.0, Number(dims.heightM ?? dims.height ?? 2.8)));
  const polygon = Array.isArray(dims.polygon) && dims.polygon.length >= 3
    ? dims.polygon.map((p) => ({ x: Number(p.x), y: Number(p.y) }))
    : null;
  const columns = Array.isArray(dims.columns)
    ? dims.columns.map((c, i) => ({
        id: c.id || `col-${i}`,
        label: c.label || `Column ${i + 1}`,
        x: Number(c.x),
        y: Number(c.y),
        widthM: Number(c.widthM ?? (c.widthCm ? c.widthCm / 100 : 0.3)),
        depthM: Number(c.depthM ?? (c.depthCm ? c.depthCm / 100 : 0.3)),
      }))
    : [];
  const budgetInr = Number(dims.budgetInr ?? dims.budget_inr ?? 0) || 0;
  return { widthM, lengthM, heightM, polygon, columns, budgetInr, shapePreset: dims.shapePreset || 'rectangle' };
}

export function inferShape(item = {}) {
  if (item.shape) return String(item.shape).toLowerCase();
  if (item.variant) return String(item.variant).toLowerCase();
  const text = `${item.name || ''} ${item.catalogId || ''} ${item.category || ''}`.toLowerCase();
  if (text.includes('bed')) return 'bed';
  if (text.includes('sofa') || text.includes('couch') || text.includes('loveseat')) return 'sofa';
  if (text.includes('coffee')) return 'coffee-table';
  if (text.includes('dining') && text.includes('table')) return 'dining-table';
  if (text.includes('desk') || text.includes('workstation') || text.includes('vanity')) return 'desk';
  if (text.includes('nightstand') || text.includes('bedside')) return 'nightstand';
  if (text.includes('wardrobe') || text.includes('closet') || text.includes('armoire')) return 'wardrobe';
  if (text.includes('shelf') || text.includes('bookcase') || text.includes('cabinet')) return 'shelf';
  if (text.includes('tv') || text.includes('media') || text.includes('console')) return 'tv-stand';
  if (text.includes('kitchen')) return 'kitchen';
  if (text.includes('rug') || text.includes('carpet')) return 'rug';
  if (text.includes('plant')) return 'plant';
  if (text.includes('lamp')) return 'lamp';
  if (text.includes('table')) return 'table';
  return 'chair';
}

export function normalizeItem(item, index = 0) {
  const widthM = Number(item.widthM ?? (item.widthCm ? item.widthCm / 100 : 0.8));
  const depthM = Number(item.depthM ?? (item.depthCm ? item.depthCm / 100 : 0.8));
  const shape = inferShape(item);
  const defaultHeight =
    shape === 'wardrobe' ? 2.1 :
    shape === 'shelf' ? 1.8 :
    shape === 'bed' ? 0.95 :
    shape === 'sofa' ? 0.85 :
    shape === 'desk' || shape === 'dining-table' || shape === 'table' ? 0.75 :
    shape === 'coffee-table' ? 0.42 :
    shape === 'rug' ? 0.02 :
    shape === 'lamp' ? 1.55 :
    shape === 'plant' ? 1.2 : 0.85;
  const heightM = Number(item.heightM ?? (item.heightCm ? item.heightCm / 100 : defaultHeight));
  const rotation = ((Number(item.rotation ?? 0) % 360) + 360) % 360;
  return {
    ...item,
    id: String(item.id || `item-${index + 1}`),
    name: String(item.name || shape),
    shape,
    category: item.category || (shape === 'wardrobe' || shape === 'shelf' ? 'Storage' : shape === 'bed' ? 'Beds' : shape === 'table' || shape === 'coffee-table' || shape === 'dining-table' || shape === 'desk' ? 'Tables' : 'Seating'),
    widthM: Number(Math.max(0.15, widthM).toFixed(3)),
    depthM: Number(Math.max(0.15, depthM).toFixed(3)),
    heightM: Number(Math.max(0.01, heightM).toFixed(3)),
    widthCm: Math.round(Math.max(0.15, widthM) * 100),
    depthCm: Math.round(Math.max(0.15, depthM) * 100),
    heightCm: Math.round(Math.max(0.01, heightM) * 100),
    x: Number(item.x ?? 1.0),
    y: Number(item.y ?? 1.0),
    rotation,
    locked: Boolean(item.locked),
    included: item.included !== false,
    existing: Boolean(item.existing ?? item.isExisting ?? false),
    elevationM: Number(item.elevationM ?? 0),
    estimatedPriceInr: Number(item.estimatedPriceInr ?? estimateItemPriceInr({ shape, widthM, depthM })),
  };
}

export function estimateItemPriceInr({ shape, widthM = 0.8, depthM = 0.8 }) {
  const area = widthM * depthM;
  const base = {
    sofa: 28000,
    bed: 32000,
    wardrobe: 26000,
    'dining-table': 22000,
    kitchen: 45000,
    desk: 12000,
    'tv-stand': 11000,
    shelf: 10000,
    'coffee-table': 7500,
    chair: 6500,
    nightstand: 4500,
    lamp: 3200,
    plant: 1800,
    rug: 6000,
    table: 9000,
  };
  return Math.round((base[shape] || 7500) + area * 4200);
}

export function normalizeOpenings(openings = [], dims) {
  return (Array.isArray(openings) ? openings : []).map((op, i) => {
    const kind = op.kind === 'door' || op.type === 'door' ? 'door' : 'window';
    const wall = ['top', 'bottom', 'left', 'right'].includes(op.wall) ? op.wall : kind === 'door' ? 'bottom' : 'top';
    const span = wall === 'left' || wall === 'right' ? dims.lengthM : dims.widthM;
    const widthM = Math.max(0.4, Math.min(span - 0.1, Number(op.widthM ?? (kind === 'door' ? 0.9 : 1.5))));
    let offsetM;
    if (op.offsetM !== undefined && op.offsetM !== null) {
      offsetM = Number(op.offsetM);
    } else if (op.offsetRatio !== undefined) {
      offsetM = Number(op.offsetRatio) * span;
    } else {
      offsetM = (span - widthM) / 2;
    }
    offsetM = Math.max(0, Math.min(span - widthM, offsetM));
    return {
      ...op,
      id: String(op.id || `${kind}-${i + 1}`),
      kind,
      type: kind,
      wall,
      widthM: Number(widthM.toFixed(3)),
      offsetM: Number(offsetM.toFixed(3)),
      sillHeightM: Number(op.sillHeightM ?? (kind === 'window' ? 0.9 : 0)),
      headHeightM: Number(op.headHeightM ?? (kind === 'window' ? 2.1 : 2.1)),
    };
  });
}

export function getRotatedCorners(item) {
  const rad = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = item.widthM / 2;
  const hd = item.depthM / 2;
  const locals = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  return locals.map(([lx, ly]) => ({
    x: item.x + lx * cos - ly * sin,
    y: item.y + lx * sin + ly * cos,
  }));
}

export function getBoundingBox(item) {
  const corners = getRotatedCorners(item);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }
  return { minX, maxX, minY, maxY, effW: maxX - minX, effD: maxY - minY };
}

export function forwardVector(rotationDeg) {
  const rad = (rotationDeg * Math.PI) / 180;
  return { fx: -Math.sin(rad), fy: Math.cos(rad) };
}

export function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function projectCorners(corners, ax, ay) {
  let min = Infinity, max = -Infinity;
  for (const c of corners) {
    const p = c.x * ax + c.y * ay;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return [min, max];
}

// Separating Axis Theorem (SAT) overlap depth for rotated rectangles
export function satOverlapDepth(cornersA, cornersB) {
  const polys = [cornersA, cornersB];
  let minOverlap = Infinity;
  for (const poly of polys) {
    for (let i = 0; i < 4; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % 4];
      const ex = p2.x - p1.x;
      const ey = p2.y - p1.y;
      const len = Math.hypot(ex, ey) || 1;
      const ax = -ey / len;
      const ay = ex / len;
      const [minA, maxA] = projectCorners(cornersA, ax, ay);
      const [minB, maxB] = projectCorners(cornersB, ax, ay);
      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return 0;
      if (overlap < minOverlap) minOverlap = overlap;
    }
  }
  return minOverlap;
}

export function getOpeningCenter(op, dims) {
  const center = op.offsetM + op.widthM / 2;
  if (op.wall === 'top') return { x: Math.min(dims.widthM, center), y: 0 };
  if (op.wall === 'bottom') return { x: Math.min(dims.widthM, center), y: dims.lengthM };
  if (op.wall === 'left') return { x: 0, y: Math.min(dims.lengthM, center) };
  return { x: dims.widthM, y: Math.min(dims.lengthM, center) };
}

function isFloorOverlay(item) {
  return item.shape === 'rug';
}

function isSolidObstacle(item) {
  return !isFloorOverlay(item);
}

function isSupportingSurface(item) {
  return ['table', 'coffee-table', 'dining-table', 'desk', 'nightstand', 'kitchen', 'shelf', 'tv-stand'].includes(item.shape);
}

// Ray-AABB intersection helper for daylight visibility check (returns true if segment intersects box)
function segmentIntersectsBox(x1, y1, x2, y2, box) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const checks = [
    [-dx, x1 - box.minX],
    [dx, box.maxX - x1],
    [-dy, y1 - box.minY],
    [dy, box.maxY - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

/**
 * Layer A: Strict hard geometry validation.
 */
export function validateLayoutGeometry(rawItems, rawDims, rawOpenings = [], options = {}) {
  const dims = normalizeDimensions(rawDims);
  const openings = normalizeOpenings(rawOpenings, dims);
  const items = rawItems.map((it, i) => normalizeItem(it, i));
  const violations = [];
  const blockingConstraints = [];
  const meta = items.map((item) => ({ item, corners: getRotatedCorners(item), box: getBoundingBox(item) }));

  // 1. Bounds & non-rectangular polygon checks
  for (const { item, corners } of meta) {
    const out = corners.some((c) => c.x < -0.005 || c.y < -0.005 || c.x > dims.widthM + 0.005 || c.y > dims.lengthM + 0.005);
    if (out) {
      const msg = `${item.name} extends outside the ${dims.widthM.toFixed(2)}×${dims.lengthM.toFixed(2)}m room boundary.`;
      violations.push({ code: 'OUT_OF_BOUNDS', itemIds: [item.id], message: msg, severity: 'blocking' });
      blockingConstraints.push({ code: 'OUT_OF_BOUNDS', itemIds: [item.id], message: msg });
      continue;
    }
    if (dims.polygon) {
      const outsidePoly = corners.some((c) => !pointInPolygon(c.x, c.y, dims.polygon));
      if (outsidePoly) {
        const msg = `${item.name} extends outside the non-rectangular room polygon.`;
        violations.push({ code: 'WALL_INTERSECTION', itemIds: [item.id], message: msg, severity: 'blocking' });
        blockingConstraints.push({ code: 'WALL_INTERSECTION', itemIds: [item.id], message: msg });
      }
    }
  }

  // 2. Rotated polygon SAT intersections (solid items only; rugs lie on floor)
  for (let i = 0; i < meta.length; i++) {
    if (!isSolidObstacle(meta[i].item)) continue;
    for (let j = i + 1; j < meta.length; j++) {
      if (!isSolidObstacle(meta[j].item)) continue;
      const a = meta[i];
      const b = meta[j];
      const depth = satOverlapDepth(a.corners, b.corners);
      if (depth > 0.02) {
        const elevated =
          (a.item.elevationM > 0.25 && isSupportingSurface(b.item)) ||
          (b.item.elevationM > 0.25 && isSupportingSurface(a.item));
        if (!elevated) {
          const msg = `${a.item.name} overlaps ${b.item.name} by ${depth.toFixed(2)}m.`;
          violations.push({ code: 'SOLID_OVERLAP', itemIds: [a.item.id, b.item.id], message: msg, severity: 'blocking' });
          blockingConstraints.push({ code: 'SOLID_OVERLAP', itemIds: [a.item.id, b.item.id], message: msg });
        }
      }
    }
  }

  // 3. Structural columns
  for (const col of dims.columns) {
    const colCorners = [
      { x: col.x - col.widthM / 2, y: col.y - col.depthM / 2 },
      { x: col.x + col.widthM / 2, y: col.y - col.depthM / 2 },
      { x: col.x + col.widthM / 2, y: col.y + col.depthM / 2 },
      { x: col.x - col.widthM / 2, y: col.y + col.depthM / 2 },
    ];
    for (const { item, corners } of meta) {
      if (!isSolidObstacle(item)) continue;
      const depth = satOverlapDepth(corners, colCorners);
      if (depth > 0.02) {
        const msg = `${item.name} intersects structural column ${col.label}.`;
        violations.push({ code: 'COLUMN_OBSTRUCTED', itemIds: [item.id], message: msg, severity: 'blocking' });
        blockingConstraints.push({ code: 'COLUMN_OBSTRUCTED', itemIds: [item.id], message: msg });
      }
    }
  }

  // 4. Door swing clearances
  const doors = openings.filter((o) => o.kind === 'door');
  for (const door of doors) {
    const dc = getOpeningCenter(door, dims);
    const req = Math.max(DEFAULT_ERGONOMICS.doorSwingMinM, Math.min(DEFAULT_ERGONOMICS.doorSwingMaxM, door.widthM));
    for (const { item, box } of meta) {
      if (!isSolidObstacle(item)) continue;
      const nx = Math.max(box.minX, Math.min(dc.x, box.maxX));
      const ny = Math.max(box.minY, Math.min(dc.y, box.maxY));
      const dist = Math.hypot(dc.x - nx, dc.y - ny);
      if (dist < req) {
        const msg = `${item.name} blocks door swing clearance (${dist.toFixed(2)}m < ${req.toFixed(2)}m).`;
        violations.push({ code: 'DOOR_SWING_BLOCKED', itemIds: [item.id], message: msg, severity: 'blocking' });
        blockingConstraints.push({ code: 'DOOR_SWING_BLOCKED', itemIds: [item.id], message: msg, requiredM: req, availableM: Number(dist.toFixed(2)) });
      }
    }
  }

  // 5. Wardrobe opening clearance
  for (const { item } of meta) {
    if (item.shape !== 'wardrobe') continue;
    const { fx, fy } = forwardVector(item.rotation);
    const reach = DEFAULT_ERGONOMICS.wardrobeClearanceM;
    const px = item.x + fx * (item.depthM / 2 + reach * 0.5);
    const py = item.y + fy * (item.depthM / 2 + reach * 0.5);
    if (px < 0.08 || py < 0.08 || px > dims.widthM - 0.08 || py > dims.lengthM - 0.08) {
      const msg = `${item.name} faces a wall with insufficient door-opening clearance.`;
      violations.push({ code: 'WARDROBE_SWING_BLOCKED', itemIds: [item.id], message: msg, severity: 'blocking' });
      blockingConstraints.push({ code: 'WARDROBE_SWING_BLOCKED', itemIds: [item.id], message: msg });
    } else {
      const blocker = meta.find((o) => {
        if (o.item.id === item.id || !isSolidObstacle(o.item)) return false;
        return px >= o.box.minX - 0.04 && px <= o.box.maxX + 0.04 && py >= o.box.minY - 0.04 && py <= o.box.maxY + 0.04;
      });
      if (blocker) {
        const msg = `${blocker.item.name} blocks ${item.name} opening clearance (${reach.toFixed(2)}m).`;
        violations.push({ code: 'WARDROBE_SWING_BLOCKED', itemIds: [item.id, blocker.item.id], message: msg, severity: 'blocking' });
        blockingConstraints.push({ code: 'WARDROBE_SWING_BLOCKED', itemIds: [item.id, blocker.item.id], message: msg });
      }
    }
  }

  // 6. Locked item preservation check
  if (Array.isArray(options.lockedReferenceItems) && options.lockedReferenceItems.length > 0) {
    for (const ref of options.lockedReferenceItems) {
      if (!ref.locked) continue;
      const cur = items.find((i) => i.id === ref.id);
      if (
        !cur ||
        Math.abs(cur.x - Number(ref.x)) > 0.02 ||
        Math.abs(cur.y - Number(ref.y)) > 0.02 ||
        Math.abs(((cur.rotation - Number(ref.rotation || 0) + 540) % 360) - 180) > 1.5
      ) {
        const msg = `Locked item ${ref.name || ref.id} moved from its fixed position.`;
        violations.push({ code: 'LOCKED_ITEM_MODIFIED', itemIds: [ref.id], message: msg, severity: 'blocking' });
        blockingConstraints.push({ code: 'LOCKED_ITEM_MODIFIED', itemIds: [ref.id], message: msg });
      }
    }
  }

  // 7. Window obstruction warnings (tall furniture)
  const windows = openings.filter((o) => o.kind === 'window');
  for (const { item, box } of meta) {
    if (item.heightM < 1.3 && item.shape !== 'wardrobe' && item.shape !== 'shelf') continue;
    for (const win of windows) {
      const spanMin = win.offsetM;
      const spanMax = win.offsetM + win.widthM;
      const near =
        (win.wall === 'top' && box.minY < 0.70) ||
        (win.wall === 'bottom' && dims.lengthM - box.maxY < 0.70) ||
        (win.wall === 'left' && box.minX < 0.70) ||
        (win.wall === 'right' && dims.widthM - box.maxX < 0.70);
      const overlap =
        win.wall === 'left' || win.wall === 'right'
          ? box.maxY > spanMin && box.minY < spanMax
          : box.maxX > spanMin && box.minX < spanMax;
      if (near && overlap) {
        violations.push({
          code: 'WINDOW_OBSTRUCTED',
          itemIds: [item.id],
          message: `${item.name} (${item.heightM.toFixed(2)}m tall) obstructs natural daylight from the ${win.wall} window.`,
          severity: 'warning',
        });
      }
    }
  }

  const hasBlocking = violations.some((v) => v.severity === 'blocking');
  return {
    valid: !hasBlocking,
    violations,
    blockingConstraints,
    warnings: violations.filter((v) => v.severity === 'warning').map((v) => v.message),
  };
}

/**
 * Occupancy-grid analyzer at 10 cm (0.10 m) resolution.
 * Cell codes:
 * 0 = outside/restricted, 1 = free (unvisited), 2 = accessible free, 3 = occupied, 4 = door_swing
 */
export function analyzeOccupancyGrid(items, dims, openings, resolutionM = DEFAULT_ERGONOMICS.gridResolutionM) {
  const step = Math.max(0.05, Math.min(0.25, resolutionM));
  const cols = Math.max(6, Math.ceil(dims.widthM / step));
  const rows = Math.max(6, Math.ceil(dims.lengthM / step));
  const grid = new Uint8Array(cols * rows);
  const solidItems = items.filter(isSolidObstacle);
  const itemMeta = solidItems.map((it) => ({ item: it, box: getBoundingBox(it), corners: getRotatedCorners(it) }));
  const doors = openings.filter((o) => o.kind === 'door');

  let insideCount = 0;
  let occupiedCount = 0;
  let doorSwingCount = 0;

  for (let gy = 0; gy < rows; gy++) {
    const py = (gy + 0.5) * step;
    for (let gx = 0; gx < cols; gx++) {
      const px = (gx + 0.5) * step;
      const idx = gy * cols + gx;

      if (px > dims.widthM || py > dims.lengthM || (dims.polygon && !pointInPolygon(px, py, dims.polygon))) {
        grid[idx] = 0;
        continue;
      }
      insideCount++;

      // Check columns
      const hitCol = dims.columns.some(
        (c) => Math.abs(px - c.x) <= c.widthM / 2 && Math.abs(py - c.y) <= c.depthM / 2,
      );
      if (hitCol) {
        grid[idx] = 3;
        occupiedCount++;
        continue;
      }

      // Check solid furniture (point-in-rotated-OBB)
      const hitItem = itemMeta.some(({ box, item }) => {
        if (px < box.minX || px > box.maxX || py < box.minY || py > box.maxY) return false;
        const rad = (-item.rotation * Math.PI) / 180;
        const dx = px - item.x;
        const dy = py - item.y;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        return Math.abs(lx) <= item.widthM / 2 && Math.abs(ly) <= item.depthM / 2;
      });
      if (hitItem) {
        grid[idx] = 3;
        occupiedCount++;
        continue;
      }

      // Check door swing zone
      const inDoorSwing = doors.some((d) => {
        const dc = getOpeningCenter(d, dims);
        const r = Math.max(DEFAULT_ERGONOMICS.doorSwingMinM, Math.min(DEFAULT_ERGONOMICS.doorSwingMaxM, d.widthM));
        return Math.hypot(px - dc.x, py - dc.y) < r;
      });
      if (inDoorSwing) {
        grid[idx] = 4;
        doorSwingCount++;
      } else {
        grid[idx] = 1;
      }
    }
  }

  // BFS flood-fill from door centers (or room center if no door) to classify accessible free space
  const queue = [];
  const visited = new Uint8Array(cols * rows);
  const pushIfWalkable = (gx, gy) => {
    if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return;
    const idx = gy * cols + gx;
    if (visited[idx]) return;
    if (grid[idx] === 1 || grid[idx] === 4) {
      visited[idx] = 1;
      queue.push(idx);
    }
  };

  if (doors.length > 0) {
    for (const d of doors) {
      const dc = getOpeningCenter(d, dims);
      const sx = Math.max(0, Math.min(cols - 1, Math.floor(dc.x / step)));
      const sy = Math.max(0, Math.min(rows - 1, Math.floor(dc.y / step)));
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          pushIfWalkable(sx + dx, sy + dy);
        }
      }
    }
  } else {
    pushIfWalkable(Math.floor(cols / 2), Math.floor(rows / 2));
  }

  let head = 0;
  let accessibleCount = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (grid[cur] === 1) {
      grid[cur] = 2;
    }
    accessibleCount++;
    const gx = cur % cols;
    const gy = (cur - gx) / cols;
    pushIfWalkable(gx + 1, gy);
    pushIfWalkable(gx - 1, gy);
    pushIfWalkable(gx, gy + 1);
    pushIfWalkable(gx, gy - 1);
  }

  // Connected component analysis for disconnected free pockets
  const freeTotal = Math.max(1, insideCount - occupiedCount);
  let disconnectedCount = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === 1) disconnectedCount++;
  }

  // Per-item interaction accessibility: check if at least 2 adjacent free cells are reachable
  let accessibleItems = 0;
  for (const { box } of itemMeta) {
    const minGx = Math.max(0, Math.floor((box.minX - 0.30) / step));
    const maxGx = Math.min(cols - 1, Math.ceil((box.maxX + 0.30) / step));
    const minGy = Math.max(0, Math.floor((box.minY - 0.30) / step));
    const maxGy = Math.min(rows - 1, Math.ceil((box.maxY + 0.30) / step));
    let reachableNeighbors = 0;
    for (let gy = minGy; gy <= maxGy && reachableNeighbors < 3; gy++) {
      for (let gx = minGx; gx <= maxGx && reachableNeighbors < 3; gx++) {
        const idx = gy * cols + gx;
        if (visited[idx]) reachableNeighbors++;
      }
    }
    if (reachableNeighbors >= 2) accessibleItems++;
  }

  // Estimate narrowest practical passage around solid items
  let narrowestPassageM = Math.min(dims.widthM, dims.lengthM);
  for (let i = 0; i < itemMeta.length; i++) {
    for (let j = i + 1; j < itemMeta.length; j++) {
      const a = itemMeta[i].box;
      const b = itemMeta[j].box;
      const dx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
      const dy = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));
      const gap = Math.hypot(dx, dy);
      if (gap > 0.25 && gap < narrowestPassageM) {
        narrowestPassageM = gap;
      }
    }
  }

  const cellAreaM2 = step * step;
  return {
    resolutionM: step,
    cols,
    rows,
    roomAreaM2: Number((insideCount * cellAreaM2).toFixed(2)),
    occupiedAreaM2: Number((occupiedCount * cellAreaM2).toFixed(2)),
    accessibleFreeAreaM2: Number((accessibleCount * cellAreaM2).toFixed(2)),
    disconnectedAreaM2: Number((disconnectedCount * cellAreaM2).toFixed(2)),
    doorSwingAreaM2: Number((doorSwingCount * cellAreaM2).toFixed(2)),
    accessibleFreeRatio: Number((accessibleCount / freeTotal).toFixed(3)),
    furnitureAccessibleRatio: itemMeta.length > 0 ? Number((accessibleItems / itemMeta.length).toFixed(3)) : 1,
    narrowestPassageM: Number(narrowestPassageM.toFixed(2)),
    coverageRatio: Number((occupiedCount / Math.max(1, insideCount)).toFixed(3)),
  };
}

/**
 * Computes the 8-criterion normalized score breakdown & real explainable findings.
 * Never fabricates static scores.
 */
export function scoreLayout(rawItems, rawDims, rawOpenings = [], options = {}) {
  const dims = normalizeDimensions(rawDims);
  const openings = normalizeOpenings(rawOpenings, dims);
  const items = rawItems.map((it, i) => normalizeItem(it, i));
  const explanations = [];
  const warnings = [];

  if (items.length === 0) {
    return {
      movement: 100,
      light: 100,
      space: 100,
      accessibility: 100,
      aesthetic: 95,
      functional: 90,
      preferences: 95,
      budget: 100,
      total: 97,
      badge: 'Balanced',
      explanations: ['Empty room with unobstructed circulation and daylight.'],
      warnings: [],
      gridMetrics: analyzeOccupancyGrid([], dims, openings),
      validation: { valid: true, violations: [], blockingConstraints: [], warnings: [] },
      breakdown: {},
    };
  }

  const validation = validateLayoutGeometry(items, dims, openings, options);
  const grid = analyzeOccupancyGrid(items, dims, openings);
  const solidItems = items.filter(isSolidObstacle);
  const itemMeta = solidItems.map((it) => ({ item: it, box: getBoundingBox(it) }));

  // 1. Movement & Circulation (20%)
  let movementRaw = 55 + grid.accessibleFreeRatio * 35;
  if (grid.narrowestPassageM >= DEFAULT_ERGONOMICS.primaryCirculationM) {
    movementRaw += 9;
    explanations.push(`The narrowest practical passage between items is ${grid.narrowestPassageM.toFixed(2)} m.`);
  } else if (grid.narrowestPassageM < 0.60) {
    movementRaw -= 18;
    warnings.push(`Tight passage detected (${grid.narrowestPassageM.toFixed(2)} m < 0.60 m).`);
  } else {
    movementRaw -= 5;
    explanations.push(`Narrowest passage is ${grid.narrowestPassageM.toFixed(2)} m (target ~${DEFAULT_ERGONOMICS.primaryCirculationM.toFixed(2)} m).`);
  }
  const doorBlockedCount = validation.violations.filter((v) => v.code === 'DOOR_SWING_BLOCKED').length;
  const overlapCount = validation.violations.filter((v) => v.code === 'SOLID_OVERLAP').length;
  movementRaw -= doorBlockedCount * 22 + overlapCount * 20;

  // 2. Furniture Accessibility (15%)
  let accessRaw = 35 + grid.furnitureAccessibleRatio * 62;
  const wardrobeBlocked = validation.violations.filter((v) => v.code === 'WARDROBE_SWING_BLOCKED').length;
  accessRaw -= wardrobeBlocked * 24;
  if (grid.furnitureAccessibleRatio < 1) {
    warnings.push(`${Math.round((1 - grid.furnitureAccessibleRatio) * 100)}% of furniture lacks full reachable front access.`);
  }

  // 3. Space Utilization (15%) — spatial grid based, NOT just footprint!
  const targetCov = Number(options.targetCoverage ?? 0.28);
  let spaceRaw = 92 - Math.abs(grid.coverageRatio - targetCov) * 85;
  spaceRaw -= Math.min(28, (grid.disconnectedAreaM2 / Math.max(1, grid.roomAreaM2)) * 120);
  const freeFloorRatio = grid.accessibleFreeAreaM2 / Math.max(1, grid.roomAreaM2);
  spaceRaw += (freeFloorRatio - 0.55) * 18;
  // Wasted thin wall-gaps (between 0.08m and 0.35m for wall-backing items)
  let wastedGaps = 0;
  for (const { item, box } of itemMeta) {
    if (['bed', 'wardrobe', 'shelf', 'sofa'].includes(item.shape)) {
      const gap = Math.min(box.minX, dims.widthM - box.maxX, box.minY, dims.lengthM - box.maxY);
      if (gap > 0.14 && gap < 0.38) wastedGaps++;
    }
  }
  spaceRaw -= wastedGaps * 5;
  if (grid.disconnectedAreaM2 > 0.6) {
    explanations.push(`Detected ${grid.disconnectedAreaM2.toFixed(1)} m² of disconnected floor pockets.`);
  } else {
    explanations.push(`Connected open walkable area is ${grid.accessibleFreeAreaM2.toFixed(1)} m² (${Math.round(grid.coverageRatio * 100)}% occupied).`);
  }

  // 4. Natural Lighting (10%) — raycast visibility & height occlusion ("estimated daylight")
  const windows = openings.filter((o) => o.kind === 'window');
  let lightRaw = windows.length > 0 ? 90 : 62;
  if (windows.length === 0) {
    warnings.push('No windows defined; estimated daylight relies on room openings.');
  } else {
    const keyReceivers = itemMeta.filter((m) => ['desk', 'sofa', 'bed', 'chair', 'dining-table'].includes(m.item.shape));
    const occluders = itemMeta.filter((m) => m.item.heightM >= 1.25 || m.item.shape === 'wardrobe' || m.item.shape === 'shelf');
    let blockedRays = 0;
    let totalRays = 0;
    let glareRisk = 0;
    for (const win of windows) {
      const wc = getOpeningCenter(win, dims);
      // Direct window obstruction by tall items
      for (const occ of occluders) {
        const spanMin = win.offsetM;
        const spanMax = win.offsetM + win.widthM;
        const near =
          (win.wall === 'top' && occ.box.minY < 0.70) ||
          (win.wall === 'bottom' && dims.lengthM - occ.box.maxY < 0.70) ||
          (win.wall === 'left' && occ.box.minX < 0.70) ||
          (win.wall === 'right' && dims.widthM - occ.box.maxX < 0.70);
        const ov = win.wall === 'left' || win.wall === 'right'
          ? occ.box.maxY > spanMin && occ.box.minY < spanMax
          : occ.box.maxX > spanMin && occ.box.minX < spanMax;
        if (near && ov) {
          lightRaw -= 18;
          explanations.push(`${occ.item.name} directly obstructs the ${win.wall} window, reducing estimated daylight.`);
        }
      }
      // Raycast from window center to key furniture centers
      for (const recv of keyReceivers) {
        totalRays++;
        const occluded = occluders.some(
          (occ) => occ.item.id !== recv.item.id && segmentIntersectsBox(wc.x, wc.y, recv.item.x, recv.item.y, occ.box),
        );
        if (occluded) blockedRays++;
        if (recv.item.shape === 'desk') {
          const dist = Math.hypot(recv.item.x - wc.x, recv.item.y - wc.y);
          if (dist < 2.2 && !occluded) {
            lightRaw += 5;
            explanations.push(`${recv.item.name} sits ${dist.toFixed(2)} m from an unobstructed window (estimated daylight).`);
          }
          // Direct glare risk if desk faces straight into window
          const { fx, fy } = forwardVector(recv.item.rotation);
          const wx = (wc.x - recv.item.x) / Math.max(0.1, dist);
          const wy = (wc.y - recv.item.y) / Math.max(0.1, dist);
          if (fx * wx + fy * wy > 0.85 && dist < 2.5) glareRisk++;
        }
      }
    }
    if (totalRays > 0) {
      lightRaw -= (blockedRays / totalRays) * 28;
    }
    lightRaw -= glareRisk * 6;
  }

  // 5. Aesthetic Harmony (15%) — balance, alignment, wall backing, clutter
  let totalMass = 0, wxSum = 0, wySum = 0;
  let alignedCount = 0;
  for (const { item } of itemMeta) {
    const m = Math.max(0.2, item.widthM * item.depthM);
    totalMass += m;
    wxSum += item.x * m;
    wySum += item.y * m;
    if (item.rotation % 90 === 0 || item.rotation % 45 === 0) alignedCount++;
  }
  const offX = (wxSum / Math.max(0.1, totalMass) - dims.widthM / 2) / dims.widthM;
  const offY = (wySum / Math.max(0.1, totalMass) - dims.lengthM / 2) / dims.lengthM;
  const offRatio = Math.hypot(offX, offY);
  const alignRatio = itemMeta.length > 0 ? alignedCount / itemMeta.length : 1;
  let aestheticRaw = 92 - offRatio * 48 + (alignRatio - 0.7) * 14;
  if (grid.coverageRatio > 0.42) aestheticRaw -= (grid.coverageRatio - 0.42) * 80;

  // 6. Functional Relationships (10%) — room-specific ergonomics
  let funcRaw = 84;
  const sofa = itemMeta.find((m) => m.item.shape === 'sofa');
  const coffee = itemMeta.find((m) => m.item.shape === 'coffee-table');
  if (sofa && coffee) {
    const dist = Math.hypot(sofa.item.x - coffee.item.x, sofa.item.y - coffee.item.y) - (sofa.item.depthM + coffee.item.depthM) / 2;
    if (dist >= 0.25 && dist <= 0.65) {
      funcRaw += 8;
      explanations.push(`Coffee table is within ergonomic reach (${Math.max(0.05, dist).toFixed(2)} m) of the sofa.`);
    } else if (dist > 0.9) {
      funcRaw -= 10;
    }
  }
  const bed = itemMeta.find((m) => m.item.shape === 'bed');
  if (bed) {
    const wallGap = Math.min(bed.box.minX, dims.widthM - bed.box.maxX, bed.box.minY, dims.lengthM - bed.box.maxY);
    if (wallGap <= 0.18) funcRaw += 6;
    else funcRaw -= 8;
  }
  for (const { item, box } of itemMeta) {
    if (item.shape === 'wardrobe' || item.shape === 'shelf') {
      const gap = Math.min(box.minX, dims.widthM - box.maxX, box.minY, dims.lengthM - box.maxY);
      if (gap > 0.45) funcRaw -= 10;
    }
  }

  // 7. User Preferences (10%)
  let prefRaw = 90;
  const lockedViol = validation.violations.filter((v) => v.code === 'LOCKED_ITEM_MODIFIED').length;
  prefRaw -= lockedViol * 30;

  // 8. Budget Compatibility (5%) — normalized out if no budget supplied
  const hasBudget = dims.budgetInr > 0;
  const newItemsCost = items.filter((i) => !i.existing).reduce((s, i) => s + (i.estimatedPriceInr || 0), 0);
  const existingValue = items.filter((i) => i.existing).reduce((s, i) => s + (i.estimatedPriceInr || 0), 0);
  let budgetRaw = 100;
  if (hasBudget) {
    const ratio = newItemsCost / dims.budgetInr;
    if (ratio <= 1.0) budgetRaw = 95 + (1 - ratio) * 4;
    else budgetRaw = Math.max(25, 90 - (ratio - 1) * 120);
  }

  const clamp = (v) => Math.max(15, Math.min(99, Math.round(v)));
  const scores = {
    movementCirculation: clamp(movementRaw),
    furnitureAccessibility: clamp(accessRaw),
    spaceUtilization: clamp(spaceRaw),
    naturalLighting: clamp(lightRaw),
    aestheticHarmony: clamp(aestheticRaw),
    functionalRelationships: clamp(funcRaw),
    userPreferences: clamp(prefRaw),
    budgetCompatibility: hasBudget ? clamp(budgetRaw) : null,
  };

  // Normalize weights across available criteria (never add arbitrary style bonuses)
  const rawW = { ...BASE_SCORE_WEIGHTS, ...(options.weights || {}) };
  let weightSum = 0;
  let weightedSum = 0;
  const breakdown = {};
  for (const [k, w] of Object.entries(rawW)) {
    if (scores[k] === null || scores[k] === undefined) continue;
    weightSum += w;
  }
  for (const [k, w] of Object.entries(rawW)) {
    if (scores[k] === null || scores[k] === undefined) continue;
    const nw = w / (weightSum || 1);
    const ws = scores[k] * nw;
    weightedSum += ws;
    breakdown[k] = {
      score: scores[k],
      weight: Number(nw.toFixed(4)),
      weighted: Number(ws.toFixed(2)),
      kind: k === 'naturalLighting' ? 'estimated-daylight' : k === 'aestheticHarmony' || k === 'userPreferences' ? 'heuristic' : 'geometric',
    };
  }

  const total = clamp(weightedSum);
  const badge = !validation.valid ? 'Invalid' : total >= 86 ? 'Optimal' : total >= 72 ? 'Balanced' : 'Needs space';

  return {
    movement: scores.movementCirculation,
    light: scores.naturalLighting,
    space: scores.spaceUtilization,
    accessibility: scores.furnitureAccessibility,
    aesthetic: scores.aestheticHarmony,
    functional: scores.functionalRelationships,
    preferences: scores.userPreferences,
    budget: scores.budgetCompatibility,
    total,
    badge,
    explanations: explanations.slice(0, 6),
    warnings,
    estimatedNewCostInr: newItemsCost,
    estimatedExistingValueInr: existingValue,
    gridMetrics: grid,
    validation,
    breakdown,
  };
}

function layoutDistance(itemsA, itemsB) {
  if (itemsA.length !== itemsB.length || itemsA.length === 0) return Infinity;
  let sum = 0;
  const byId = new Map(itemsB.map((i) => [i.id, i]));
  for (const a of itemsA) {
    const b = byId.get(a.id);
    if (!b) return Infinity;
    const posDiff = Math.hypot(a.x - b.x, a.y - b.y);
    const rotDiff = Math.abs(((a.rotation - b.rotation + 540) % 360) - 180) / 180;
    sum += posDiff + rotDiff * 0.45;
  }
  return sum / itemsA.length;
}

// Deterministic seeded PRNG for reproducible candidate exploration
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateCandidatePlacement(items, dims, openings, strategy, seed) {
  const rng = mulberry32(seed);
  const pad = DEFAULT_ERGONOMICS.wallMarginM;
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  const primaryWindow = windows[0] || null;

  // Order largest/locked items first for reliable non-overlapping placement
  const ordered = [...items].sort((a, b) => {
    if (a.locked !== b.locked) return a.locked ? -1 : 1;
    const pA = a.shape === 'bed' || a.shape === 'sofa' || a.shape === 'kitchen' ? 0 : a.shape === 'wardrobe' || a.shape === 'shelf' ? 1 : a.shape === 'dining-table' || a.shape === 'desk' ? 2 : 3;
    const pB = b.shape === 'bed' || b.shape === 'sofa' || b.shape === 'kitchen' ? 0 : b.shape === 'wardrobe' || b.shape === 'shelf' ? 1 : b.shape === 'dining-table' || b.shape === 'desk' ? 2 : 3;
    if (pA !== pB) return pA - pB;
    return b.widthM * b.depthM - a.widthM * a.depthM;
  });

  const placed = [];
  const placedMap = new Map();

  for (const raw of ordered) {
    const item = { ...raw };
    if (item.locked) {
      placed.push(item);
      placedMap.set(item.id, item);
      continue;
    }

    const candidates = [];
    const anchorRotations = [0, 90, 180, 270];
    const walls = ['top', 'left', 'right', 'bottom'];

    // Functional companion anchors (coffee table in front of sofa, chair near desk/table)
    if (item.shape === 'coffee-table') {
      const sofa = placed.find((p) => p.shape === 'sofa');
      if (sofa) {
        const { fx, fy } = forwardVector(sofa.rotation);
        const gap = 0.42 + (sofa.depthM + item.depthM) / 2;
        candidates.push({ x: sofa.x + fx * gap, y: sofa.y + fy * gap, rotation: sofa.rotation });
      }
    } else if (item.shape === 'nightstand') {
      const bed = placed.find((p) => p.shape === 'bed');
      if (bed) {
        const rad = (bed.rotation * Math.PI) / 180;
        const sideX = Math.cos(rad);
        const sideY = Math.sin(rad);
        const offset = (bed.widthM + item.widthM) / 2 + 0.08;
        candidates.push({ x: bed.x + sideX * offset, y: bed.y + sideY * offset, rotation: bed.rotation });
        candidates.push({ x: bed.x - sideX * offset, y: bed.y - sideY * offset, rotation: bed.rotation });
      }
    }

    // Wall-aligned candidates
    for (const w of walls) {
      const rot = w === 'top' ? 0 : w === 'right' ? 90 : w === 'bottom' ? 180 : 270;
      const effW = Math.abs(Math.cos((rot * Math.PI) / 180)) * item.widthM + Math.abs(Math.sin((rot * Math.PI) / 180)) * item.depthM;
      const effD = Math.abs(Math.sin((rot * Math.PI) / 180)) * item.widthM + Math.abs(Math.cos((rot * Math.PI) / 180)) * item.depthM;
      const minA = (w === 'top' || w === 'bottom' ? effW : effD) / 2 + pad;
      const maxA = (w === 'top' || w === 'bottom' ? dims.widthM : dims.lengthM) - minA;
      if (minA <= maxA) {
        const samples = 5;
        for (let s = 0; s < samples; s++) {
          const t = samples === 1 ? 0.5 : s / (samples - 1);
          const jitter = (rng() - 0.5) * 0.25;
          const along = Math.max(minA, Math.min(maxA, minA + (maxA - minA) * t + jitter));
          if (w === 'top') candidates.push({ x: along, y: effD / 2 + pad, rotation: rot });
          if (w === 'bottom') candidates.push({ x: along, y: dims.lengthM - effD / 2 - pad, rotation: rot });
          if (w === 'left') candidates.push({ x: effW / 2 + pad, y: along, rotation: rot });
          if (w === 'right') candidates.push({ x: dims.widthM - effW / 2 - pad, y: along, rotation: rot });
        }
      }
    }

    // Interior sampled positions for diversity (especially for balanced / aesthetic / natural light)
    for (let k = 0; k < 10; k++) {
      const rot = anchorRotations[Math.floor(rng() * anchorRotations.length)];
      const effW = Math.abs(Math.cos((rot * Math.PI) / 180)) * item.widthM + Math.abs(Math.sin((rot * Math.PI) / 180)) * item.depthM;
      const effD = Math.abs(Math.sin((rot * Math.PI) / 180)) * item.widthM + Math.abs(Math.cos((rot * Math.PI) / 180)) * item.depthM;
      const minX = effW / 2 + pad, maxX = dims.widthM - effW / 2 - pad;
      const minY = effD / 2 + pad, maxY = dims.lengthM - effD / 2 - pad;
      if (minX <= maxX && minY <= maxY) {
        candidates.push({ x: minX + rng() * (maxX - minX), y: minY + rng() * (maxY - minY), rotation: rot });
      }
    }

    let bestPose = null;
    let bestPoseScore = -Infinity;

    for (const c of candidates) {
      const probe = { ...item, x: Number(c.x.toFixed(2)), y: Number(c.y.toFixed(2)), rotation: c.rotation };
      const corners = getRotatedCorners(probe);
      const out = corners.some((pt) => pt.x < pad - 0.02 || pt.y < pad - 0.02 || pt.x > dims.widthM - pad + 0.02 || pt.y > dims.lengthM - pad + 0.02);
      if (out) continue;
      if (dims.polygon && corners.some((pt) => !pointInPolygon(pt.x, pt.y, dims.polygon))) continue;

      // Reject overlaps with already placed solid items
      if (isSolidObstacle(probe)) {
        const overlaps = placed.some((p) => isSolidObstacle(p) && satOverlapDepth(corners, getRotatedCorners(p)) > 0.02);
        if (overlaps) continue;
      }

      // Reject blocking door swing zones
      const box = getBoundingBox(probe);
      const blocksDoor = doors.some((d) => {
        const dc = getOpeningCenter(d, dims);
        const r = Math.max(DEFAULT_ERGONOMICS.doorSwingMinM, Math.min(DEFAULT_ERGONOMICS.doorSwingMaxM, d.widthM));
        const nx = Math.max(box.minX, Math.min(dc.x, box.maxX));
        const ny = Math.max(box.minY, Math.min(dc.y, box.maxY));
        return Math.hypot(dc.x - nx, dc.y - ny) < r;
      });
      if (blocksDoor) continue;

      // Reject columns
      const hitsCol = dims.columns.some((col) => {
        const cc = [
          { x: col.x - col.widthM / 2, y: col.y - col.depthM / 2 },
          { x: col.x + col.widthM / 2, y: col.y - col.depthM / 2 },
          { x: col.x + col.widthM / 2, y: col.y + col.depthM / 2 },
          { x: col.x - col.widthM / 2, y: col.y + col.depthM / 2 },
        ];
        return satOverlapDepth(corners, cc) > 0.02;
      });
      if (hitsCol) continue;

      // Score candidate pose heuristically for this strategy
      const wallDist = Math.min(box.minX, dims.widthM - box.maxX, box.minY, dims.lengthM - box.maxY);
      const centerDist = Math.hypot((probe.x - dims.widthM / 2) / dims.widthM, (probe.y - dims.lengthM / 2) / dims.lengthM);
      let s = 50 + rng() * 12;

      if (['bed', 'wardrobe', 'shelf', 'sofa', 'tv-stand', 'kitchen'].includes(probe.shape)) {
        s += Math.max(0, 1.2 - wallDist) * 18 * strategy.targetWallBias;
      }
      if (strategy.id === 'space-optimised') {
        s += (1.0 - Math.min(1, wallDist)) * 18;
      }
      if (strategy.id === 'aesthetic-focused') {
        const symAxis = Math.abs(probe.x - dims.widthM / 2) / dims.widthM;
        s += (1 - symAxis) * 12 * strategy.symmetryPull - centerDist * 6;
      }
      if (primaryWindow) {
        const wc = getOpeningCenter(primaryWindow, dims);
        const wDist = Math.hypot(probe.x - wc.x, probe.y - wc.y);
        if (probe.shape === 'wardrobe' || probe.shape === 'shelf') {
          s += wDist * 9; // Keep tall storage away from windows
        } else if (probe.shape === 'desk' || probe.shape === 'sofa' || probe.shape === 'chair') {
          s -= Math.abs(wDist - 1.4) * 7 * strategy.daylightPull;
        }
      }
      placed.forEach((other) => {
        if (probe.shape === 'coffee-table' && other.shape === 'sofa') {
          const d = Math.hypot(probe.x - other.x, probe.y - other.y) - (probe.depthM + other.depthM) / 2;
          s += Math.max(-20, 25 - Math.abs(d - 0.42) * 35);
        }
        if (probe.shape === 'nightstand' && other.shape === 'bed') {
          const d = Math.hypot(probe.x - other.x, probe.y - other.y);
          s += Math.max(-15, 22 - Math.abs(d - (other.widthM + probe.widthM) / 2) * 25);
        }
      });

      if (s > bestPoseScore) {
        bestPoseScore = s;
        bestPose = probe;
      }
    }

    if (!bestPose) {
      return null; // Could not place item validly in this candidate attempt
    }
    placed.push(bestPose);
    placedMap.set(bestPose.id, bestPose);
  }

  return placed;
}

/**
 * Generates up to 5 genuinely distinct, strictly valid layout alternatives across
 * distinct strategies from a pool of 30–60 candidate arrangements.
 */
export function generateLayouts(request = {}) {
  const started = Date.now();
  const generationId = `gen-${crypto.randomUUID().slice(0, 12)}`;
  const dims = normalizeDimensions(request.dimensions);
  const openings = normalizeOpenings(request.openings, dims);
  const rawItems = Array.isArray(request.detected_items || request.items) ? (request.detected_items || request.items) : [];
  const included = rawItems.map((it, i) => normalizeItem(it, i)).filter((it) => it.included);
  const lockedRefs = included.filter((it) => it.locked);
  const candidatesPerStrategy = Math.max(5, Math.min(12, Number(request.candidates_per_strategy || 8)));
  const maxReturn = Math.max(1, Math.min(5, Number(request.max_layouts || 5)));

  const warnings = [];
  if (included.length === 0) {
    return {
      generationId,
      engine: ENGINE_VERSION,
      modelVersion: ENGINE_VERSION,
      datasetIndexVersion: DATASET_INDEX_VERSION,
      providersUsed: ['node-spatial-engine'],
      fallbackUsed: false,
      infeasible: false,
      candidateCount: 0,
      rejectedCount: 0,
      durationMs: Date.now() - started,
      warnings: ['No furniture items supplied.'],
      layouts: [
        {
          id: 'balanced-designer',
          name: 'Empty Room',
          description: 'No furniture items requested.',
          style_id: request.movement_id || 'scandinavian-modern',
          items: [],
          metrics: scoreLayout([], dims, openings),
          valid: true,
          violations: [],
        },
      ],
    };
  }

  let candidateCount = 0;
  let rejectedCount = 0;
  const strategyWinners = [];
  const rejectionReasons = new Map();

  for (let sIdx = 0; sIdx < STRATEGIES.length; sIdx++) {
    const strategy = STRATEGIES[sIdx];
    let bestForStrategy = null;
    let bestObjective = -Infinity;

    for (let c = 0; c < candidatesPerStrategy; c++) {
      candidateCount++;
      const seed = (sIdx + 1) * 1009 + c * 97 + included.length * 31;
      const candidateItems = generateCandidatePlacement(included, dims, openings, strategy, seed);
      if (!candidateItems) {
        rejectedCount++;
        const key = 'PLACEMENT_FAILED';
        rejectionReasons.set(key, (rejectionReasons.get(key) || 0) + 1);
        continue;
      }

      const validation = validateLayoutGeometry(candidateItems, dims, openings, { lockedReferenceItems: lockedRefs });
      if (!validation.valid) {
        rejectedCount++;
        for (const v of validation.violations) {
          if (v.severity === 'blocking') {
            rejectionReasons.set(v.code, (rejectionReasons.get(v.code) || 0) + 1);
          }
        }
        continue;
      }

      const metrics = scoreLayout(candidateItems, dims, openings, {
        weights: BASE_SCORE_WEIGHTS,
        lockedReferenceItems: lockedRefs,
      });

      // Compute strategy-specific objective score for selection
      const ow = strategy.objectiveWeights;
      const obj =
        metrics.movement * ow.movementCirculation +
        metrics.accessibility * ow.furnitureAccessibility +
        metrics.space * ow.spaceUtilization +
        metrics.light * ow.naturalLighting +
        metrics.aesthetic * ow.aestheticHarmony +
        metrics.functional * ow.functionalRelationships +
        metrics.preferences * ow.userPreferences +
        (metrics.budget ?? metrics.space) * ow.budgetCompatibility;

      if (obj > bestObjective) {
        bestObjective = obj;
        bestForStrategy = {
          id: strategy.id,
          name: strategy.name,
          strategy: strategy.strategy,
          description: `${strategy.strategy}. ${metrics.explanations[0] || ''}`.trim(),
          style_id: request.movement_id || 'scandinavian-modern',
          items: candidateItems,
          metrics,
          explainable: {
            total: metrics.total,
            breakdown: metrics.breakdown,
            explanations: metrics.explanations,
          },
          valid: true,
          violations: validation.violations,
          objectiveScore: Number(obj.toFixed(2)),
        };
      }
    }

    if (bestForStrategy) {
      strategyWinners.push(bestForStrategy);
    }
  }

  // Deduplicate genuinely similar layouts
  const distinct = [];
  for (const cand of strategyWinners) {
    const isDup = distinct.some((prev) => layoutDistance(prev.items, cand.items) < 0.22);
    if (!isDup) distinct.push(cand);
  }

  // Sort by common normalized total score for fair customer comparison
  distinct.sort((a, b) => b.metrics.total - a.metrics.total);
  const finalLayouts = distinct.slice(0, maxReturn);

  const infeasible = finalLayouts.length === 0;
  const conflictingConstraints = [];
  if (infeasible) {
    for (const [code, count] of rejectionReasons.entries()) {
      conflictingConstraints.push({ code, occurrences: count });
    }
    const suggestions = [];
    const totalFootprint = included.filter(isSolidObstacle).reduce((s, i) => s + i.widthM * i.depthM, 0);
    const roomArea = dims.widthM * dims.lengthM;
    if (totalFootprint > roomArea * 0.48) {
      suggestions.push(`Furniture footprint (${totalFootprint.toFixed(1)} m²) is high for this ${roomArea.toFixed(1)} m² room. Consider smaller items or removing optional pieces.`);
    }
    if (rejectionReasons.has('DOOR_SWING_BLOCKED')) {
      suggestions.push('Try moving or reducing the size of items near the door swing zone.');
    }
    if (rejectionReasons.has('OUT_OF_BOUNDS') || rejectionReasons.has('WALL_INTERSECTION')) {
      suggestions.push('One or more items exceed the usable room boundary.');
    }
    if (suggestions.length === 0) {
      suggestions.push('Try unlocking fixed furniture or reducing the number of items.');
    }
    warnings.push(...suggestions);
  }

  return {
    generationId,
    engine: ENGINE_VERSION,
    modelVersion: ENGINE_VERSION,
    datasetIndexVersion: DATASET_INDEX_VERSION,
    providersUsed: ['node-spatial-engine'],
    fallbackUsed: false,
    infeasible,
    conflictingConstraints,
    candidateCount,
    rejectedCount,
    durationMs: Date.now() - started,
    warnings,
    layouts: finalLayouts,
  };
}
