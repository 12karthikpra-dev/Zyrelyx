import type {
  DesignMovement,
  FitConflictAlternative,
  FloorFinish,
  LayoutOption,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
  RoomType,
} from '../types/roomfit';
import { buildCoordinatedPalette } from './colorEngine';
import { DOOR_CLEARANCE_M, DOOR_SWING_RADIUS_M, ITEM_PROXIMITY_GAP_M, WALL_MARGIN_M, WINDOW_PROXIMITY_M, WINDOW_SPAN_FACTOR } from './constants';
import { estimateFurniturePriceInr, findCompactAlternativeReference } from './referenceRetriever';
import { computeLayoutMetrics, getBoundingBox, getOpeningCenter, validateLayoutGeometry, type BoundingBox } from './scoring';

type ItemRole =
  | 'hero-sofa'
  | 'hero-bed'
  | 'kitchen'
  | 'dining-table'
  | 'coffee-table'
  | 'nightstand'
  | 'tall-storage'
  | 'desk-vanity'
  | 'dining-chair'
  | 'lounge-chair'
  | 'accent';

type WallSide = 'top' | 'bottom' | 'left' | 'right';

export type LayoutStrategyId =
  | 'space-optimised'
  | 'aesthetic-focused'
  | 'functionality-focused'
  | 'natural-light-optimised'
  | 'balanced-designer';

export interface StrategyDescriptor {
  id: LayoutStrategyId;
  name: string;
  strategy: string;
  description: string;
  conceptTemplate: string;
  advantages: string[];
  tradeOffs: string[];
}

export const LAYOUT_STRATEGIES: StrategyDescriptor[] = [
  {
    id: 'space-optimised',
    name: 'Space Optimised',
    strategy: 'Unobstructed 900 mm circulation',
    description: 'Anchors primary massing to clean solid walls so entry-to-window walkways stay wide open.',
    conceptTemplate: 'Perimeter-hugged composition maximizing open central negative space and clear 900 mm movement corridors.',
    advantages: ['Widest walkable floor paths', 'Prevents visual clutter in compact rooms', 'Clear doorway & wardrobe swings'],
    tradeOffs: ['Fewer floated central conversation groupings', 'Secondary seating stays closer to perimeter'],
  },
  {
    id: 'aesthetic-focused',
    name: 'Aesthetic Focused',
    strategy: 'Balanced focal symmetry & visual poise',
    description: 'Frames a sculpted focal grouping with intentional corner depth and curated negative space.',
    conceptTemplate: 'Editorial vignette anchoring the hero piece opposite clear sightlines with sheltered accent seating.',
    advantages: ['Strong architectural symmetry & focal wall hierarchy', 'Showcase-ready material and color balance'],
    tradeOffs: ['Prioritizes focal composition over tightest utility shortcuts'],
  },
  {
    id: 'functionality-focused',
    name: 'Functionality Focused',
    strategy: 'Ergonomic task zones & appliance reach',
    description: 'Optimizes daily reach triangles (sofa-to-coffee 400 mm, desk glare-free angle, bed & kitchen clearance).',
    conceptTemplate: 'Task-first zoning enforcing ergonomic seating distances, work surfaces, and storage accessibility.',
    advantages: ['Tightly dialed daily ergonomics & work triangles', 'Guaranteed drawer, chair & wardrobe clearances'],
    tradeOffs: ['Less formal center symmetry in irregular footprints'],
  },
  {
    id: 'natural-light-optimised',
    name: 'Natural Light Optimised',
    strategy: 'Glare-free daylight & solar orientation',
    description: 'Orients seating and study zones toward natural glazing while keeping tall storage away from windows.',
    conceptTemplate: 'Daylight-driven orientation placing reading/study surfaces perpendicular to windows for glare-free light.',
    advantages: ['Highest natural illumination across lounge and desk', 'Zero tall obstructions shading windows'],
    tradeOffs: ['May float main seating away from back wall'],
  },
  {
    id: 'balanced-designer',
    name: 'Balanced Designer Recommendation',
    strategy: 'Integrated spatial, light & style harmony',
    description: 'Combines generous movement corridors, natural light reach, and conversation-ready social zoning.',
    conceptTemplate: 'Holistic architectural layout uniting 60-30-10 tonal hierarchy with natural conversation & clear walkways.',
    advantages: ['Top all-round balance across movement, light & style', 'Adaptable center zone for everyday living'],
    tradeOffs: ['Moderates extremes so no single metric monopolizes geometry'],
  },
];

const LEGACY_STRATEGY_MAP: Record<string, LayoutStrategyId> = {
  'open-flow': 'space-optimised',
  'cozy-corner': 'aesthetic-focused',
  'daylight-first': 'natural-light-optimised',
  'social-hub': 'balanced-designer',
};

function snapAngle(deg: number, step = 15): number {
  return ((Math.round(deg / step) * step) % 360 + 360) % 360;
}

function clampCoord(v: number, halfSpan: number, roomSpan: number, pad: number): number {
  const min = Math.min(roomSpan * 0.5, halfSpan + pad);
  const max = Math.max(min, roomSpan - halfSpan - pad);
  return Number(Math.min(max, Math.max(min, v)).toFixed(2));
}

function boxesGap(a: BoundingBox, b: BoundingBox): number {
  const dx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
  const dy = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));
  if (dx === 0 && dy === 0) return -Math.min(Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX), Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
  return Math.hypot(dx, dy);
}

function facePointAngle(fromX: number, fromY: number, targetX: number, targetY: number, orthogonal = false): number {
  const rad = Math.atan2(-(targetX - fromX), targetY - fromY);
  const rawDeg = ((rad * 180) / Math.PI + 360) % 360;
  return snapAngle(rawDeg, orthogonal ? 90 : 15);
}

function doorMinDist(box: BoundingBox, doors: RoomOpening[], dimensions: RoomDimensions): number {
  let minDist = Infinity;
  for (const door of doors) {
    const dc = getOpeningCenter(door, dimensions);
    const nx = Math.max(box.minX, Math.min(dc.x, box.maxX));
    const ny = Math.max(box.minY, Math.min(dc.y, box.maxY));
    minDist = Math.min(minDist, Math.hypot(dc.x - nx, dc.y - ny));
  }
  return minDist;
}

function blocksWindow(
  box: BoundingBox,
  windows: RoomOpening[],
  dimensions: RoomDimensions,
  tallOnly: boolean,
  isTall: boolean,
): boolean {
  if (tallOnly && !isTall) return false;
  for (const win of windows) {
    const winCenter = win.offsetM + win.widthM / 2;
    const halfSpan = (win.widthM * WINDOW_SPAN_FACTOR) / 2;
    const spanMin = winCenter - halfSpan;
    const spanMax = winCenter + halfSpan;
    const nearWall =
      (win.wall === 'left' && box.minX < WINDOW_PROXIMITY_M) ||
      (win.wall === 'right' && dimensions.widthM - box.maxX < WINDOW_PROXIMITY_M) ||
      (win.wall === 'top' && box.minY < WINDOW_PROXIMITY_M) ||
      (win.wall === 'bottom' && dimensions.lengthM - box.maxY < WINDOW_PROXIMITY_M);
    const overlapsSpan =
      win.wall === 'left' || win.wall === 'right'
        ? box.maxY > spanMin && box.minY < spanMax
        : box.maxX > spanMin && box.minX < spanMax;
    if (nearWall && overlapsSpan) return true;
  }
  return false;
}

function distanceToNearestWall(box: BoundingBox, dims: RoomDimensions): number {
  return Math.min(box.minX, dims.widthM - box.maxX, box.minY, dims.lengthM - box.maxY);
}

function classifyRole(item: PlacedFurnitureItem, hasDiningTable: boolean): ItemRole {
  const n = item.name.toLowerCase();
  if (item.shape === 'sofa') return 'hero-sofa';
  if (item.shape === 'bed') return 'hero-bed';
  if (item.shape === 'kitchen') return 'kitchen';
  if (item.shape === 'dining-table' || (item.shape === 'table' && /dining/.test(n))) return 'dining-table';
  if (item.shape === 'coffee-table' || /coffee|center table/.test(n)) return 'coffee-table';
  if (item.shape === 'nightstand' || /nightstand|side table|bedside/.test(n)) return 'nightstand';
  if (item.shape === 'shelf' || item.shape === 'wardrobe' || item.category === 'Storage') return 'tall-storage';
  if (item.shape === 'desk' || item.shape === 'vanity' || /desk|study|vanity/.test(n)) return 'desk-vanity';
  if (item.shape === 'chair') {
    if (hasDiningTable && (/dining|task|desk/.test(n) || item.catalogId === 'dining-chair')) return 'dining-chair';
    return 'lounge-chair';
  }
  if (item.shape === 'table') return 'coffee-table';
  return 'accent';
}

const ROLE_ORDER: Record<ItemRole, number> = {
  'hero-bed': 0,
  'hero-sofa': 1,
  kitchen: 2,
  'dining-table': 3,
  'coffee-table': 4,
  nightstand: 5,
  'tall-storage': 6,
  'desk-vanity': 7,
  'dining-chair': 8,
  'lounge-chair': 9,
  accent: 10,
};

interface CandidatePose {
  x: number;
  y: number;
  rotation: number;
  wallHugging?: boolean;
  priorityBonus?: number;
}

function wallAlignedCandidates(
  item: PlacedFurnitureItem,
  dims: RoomDimensions,
  walls: WallSide[],
  pad: number,
  openings: RoomOpening[],
  avoidWindows: boolean,
): CandidatePose[] {
  const out: CandidatePose[] = [];
  const wallRot: Record<WallSide, number> = { top: 0, right: 90, bottom: 180, left: 270 };

  for (const wall of walls) {
    const rot = wallRot[wall];
    const isVert = wall === 'left' || wall === 'right';
    const wallSpan = isVert ? dims.lengthM : dims.widthM;
    const itemHalfAlong = item.widthM / 2;
    const itemHalfOut = item.depthM / 2;
    const wallOpenings = openings.filter((o) => o.wall === wall);

    // Small base bonus per clean wall edge; exact window overlap is tested per-slot via blocksWindow
    const hasDoor = wallOpenings.some((o) => o.kind === 'door');
    const isBackWall = wall === 'top' || wall === 'left';
    const wallCleanBonus = (hasDoor ? -2 : 4) + (avoidWindows && isBackWall ? 6 : 0);

    const fixedCoord =
      wall === 'top'
        ? pad + itemHalfOut
        : wall === 'bottom'
        ? dims.lengthM - pad - itemHalfOut
        : wall === 'left'
        ? pad + itemHalfOut
        : dims.widthM - pad - itemHalfOut;

    const minAlong = pad + itemHalfAlong;
    const maxAlong = Math.max(minAlong, wallSpan - pad - itemHalfAlong);
    const steps = 6;
    const sweepTargets = new Set<number>([wallSpan * 0.5, minAlong, maxAlong]);
    for (let i = 0; i <= steps; i++) {
      sweepTargets.add(minAlong + ((maxAlong - minAlong) * i) / steps);
    }

    for (const rawAlong of sweepTargets) {
      const along = Math.min(maxAlong, Math.max(minAlong, rawAlong));
      const x = isVert ? fixedCoord : along;
      const y = isVert ? along : fixedCoord;
      out.push({
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        rotation: rot,
        wallHugging: true,
        priorityBonus: wallCleanBonus - Math.abs(along - wallSpan * 0.5) * 0.6,
      });
    }
  }
  return out;
}

function buildHeroCandidates(
  item: PlacedFurnitureItem,
  strategyId: StrategyDescriptor['id'],
  dims: RoomDimensions,
  openings: RoomOpening[],
  pad: number,
): CandidatePose[] {
  const { widthM: w, lengthM: l } = dims;
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  const primaryDoor = doors[0];
  const primaryWin = windows[0];
  const poses: CandidatePose[] = [];

  const isBed = item.shape === 'bed';
  const anchorPad = Math.max(pad, isBed ? 0.14 : 0.18);

  // Clean wall-hugging anchors across all 4 walls
  const allWallPoses = wallAlignedCandidates(item, dims, ['top', 'left', 'right', 'bottom'], anchorPad, openings, isBed);

  if (strategyId === 'natural-light-optimised' && primaryWin) {
    const wc = getOpeningCenter(primaryWin, dims);
    const faceWinRot =
      primaryWin.wall === 'top'
        ? 180
        : primaryWin.wall === 'bottom'
        ? 0
        : primaryWin.wall === 'left'
        ? 90
        : 270;

    if (primaryWin.wall === 'top' || primaryWin.wall === 'bottom') {
      poses.push({
        x: clampCoord(wc.x, item.widthM / 2, w, anchorPad),
        y: clampCoord(primaryWin.wall === 'top' ? l * 0.62 : l * 0.38, item.depthM / 2, l, anchorPad),
        rotation: faceWinRot,
        priorityBonus: 38,
      });
      poses.push({
        x: clampCoord(w - item.depthM / 2 - anchorPad, item.depthM / 2, w, anchorPad),
        y: clampCoord(l * 0.5, item.widthM / 2, l, anchorPad),
        rotation: 90,
        wallHugging: true,
        priorityBonus: 26,
      });
    } else {
      poses.push({
        x: clampCoord(primaryWin.wall === 'left' ? w * 0.62 : w * 0.38, item.depthM / 2, w, anchorPad),
        y: clampCoord(wc.y, item.widthM / 2, l, anchorPad),
        rotation: faceWinRot,
        priorityBonus: 38,
      });
    }
  } else if (strategyId === 'aesthetic-focused') {
    const dc = primaryDoor ? getOpeningCenter(primaryDoor, dims) : { x: 0.9, y: l };
    const sideWall: WallSide = dc.x < w * 0.5 ? 'right' : 'left';
    const farBottom = dc.y < l * 0.5;
    const isRight = sideWall === 'right';
    poses.push({
      x: Number((isRight ? w - anchorPad - item.depthM / 2 - 0.08 : anchorPad + item.depthM / 2 + 0.08).toFixed(2)),
      y: clampCoord(farBottom ? l - item.widthM / 2 - anchorPad - 0.25 : anchorPad + item.widthM / 2 + 0.35, item.widthM / 2, l, anchorPad),
      rotation: isRight ? 90 : 270,
      wallHugging: true,
      priorityBonus: 38,
    });
    const endWall: WallSide = farBottom ? 'bottom' : 'top';
    poses.push({
      x: clampCoord(isRight ? w - item.widthM / 2 - anchorPad - 0.25 : anchorPad + item.widthM / 2 + 0.25, item.widthM / 2, w, anchorPad),
      y: Number((endWall === 'top' ? anchorPad + item.depthM / 2 + 0.08 : l - anchorPad - item.depthM / 2 - 0.08).toFixed(2)),
      rotation: endWall === 'top' ? 0 : 180,
      wallHugging: true,
      priorityBonus: 24,
    });
  } else if (strategyId === 'functionality-focused') {
    // Task-first ergonomic axis: push primary bed/desk/kitchen to quietest clean corner leaving full swing clear
    const dc = primaryDoor ? getOpeningCenter(primaryDoor, dims) : { x: 0.9, y: l };
    const quietWallX = dc.x < w * 0.5 ? w * 0.7 : w * 0.3;
    const quietWallY = dc.y < l * 0.5 ? l - anchorPad - item.depthM / 2 - 0.12 : anchorPad + item.depthM / 2 + 0.12;
    poses.push({
      x: clampCoord(quietWallX, item.widthM / 2, w, anchorPad),
      y: clampCoord(quietWallY, item.depthM / 2, l, anchorPad),
      rotation: dc.y < l * 0.5 ? 180 : 0,
      wallHugging: true,
      priorityBonus: 38,
    });
  } else if (strategyId === 'balanced-designer') {
    const dc = primaryDoor ? getOpeningCenter(primaryDoor, dims) : { x: 0.9, y: l };
    const topWallClear = dc.y > l * 0.5;
    poses.push({
      x: Number((w * 0.5).toFixed(2)),
      y: clampCoord(topWallClear ? l * 0.28 : l * 0.72, item.depthM / 2, l, anchorPad),
      rotation: topWallClear ? 0 : 180,
      wallHugging: true,
      priorityBonus: 38,
    });
  } else {
    // 'space-optimised': anchor along clean side wall keeping entry-to-window walkway wide open
    const dc = primaryDoor ? getOpeningCenter(primaryDoor, dims) : { x: 0.9, y: l };
    const anchorLeft = dc.x < w * 0.5;
    poses.push({
      x: clampCoord(anchorLeft ? anchorPad + item.depthM / 2 + 0.08 : w - anchorPad - item.depthM / 2 - 0.08, item.depthM / 2, w, anchorPad),
      y: clampCoord(dc.y > l * 0.5 ? l * 0.36 : l * 0.64, item.widthM / 2, l, anchorPad),
      rotation: anchorLeft ? 270 : 90,
      wallHugging: true,
      priorityBonus: 38,
    });
    poses.push({
      x: clampCoord(dc.x < w * 0.5 ? w * 0.62 : w * 0.38, item.widthM / 2, w, anchorPad),
      y: clampCoord(anchorPad + item.depthM / 2 + 0.14, item.depthM / 2, l, anchorPad),
      rotation: 0,
      wallHugging: true,
      priorityBonus: 24,
    });
  }

  return [...poses, ...allWallPoses];
}

function buildRoleCandidates(
  item: PlacedFurnitureItem,
  role: ItemRole,
  placed: PlacedFurnitureItem[],
  strategyId: StrategyDescriptor['id'],
  dims: RoomDimensions,
  openings: RoomOpening[],
  movement: DesignMovement | undefined,
): CandidatePose[] {
  const { widthM: w, lengthM: l } = dims;
  const pad = Math.max(0.12, movement?.spatialProfile.wallMarginM ?? 0.14);
  const ortho = Boolean(movement?.spatialProfile.declutterBias || movement?.spatialProfile.symmetryMode === 'strict');
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');

  const placedSofa = placed.find((p) => p.shape === 'sofa');
  const placedBed = placed.find((p) => p.shape === 'bed');
  const placedCoffee = placed.find((p) => p.shape === 'coffee-table' || (p.shape === 'table' && !/dining/.test(p.name.toLowerCase())));
  const placedDining = placed.find((p) => p.shape === 'dining-table' || (p.shape === 'table' && /dining/.test(p.name.toLowerCase())));

  if (role === 'hero-sofa' || role === 'hero-bed') {
    return buildHeroCandidates(item, strategyId, dims, openings, pad);
  }

  if (role === 'tall-storage' || role === 'kitchen') {
    // Tall storage strictly prefers solid walls (top/bottom/left/right) without windows
    return wallAlignedCandidates(item, dims, ['left', 'bottom', 'right', 'top'], pad, openings, true);
  }

  if (role === 'desk-vanity') {
    const primaryWin = windows[0];
    // For study desks: perpendicular (side-lit) placement along adjacent walls reduces screen glare
    const cands: CandidatePose[] = [];
    if (primaryWin && item.shape === 'desk') {
      const wc = getOpeningCenter(primaryWin, dims);
      const isTopOrBotWin = primaryWin.wall === 'top' || primaryWin.wall === 'bottom';
      if (isTopOrBotWin) {
        const yPos = clampCoord(primaryWin.wall === 'top' ? Math.min(l * 0.45, pad + item.widthM / 2 + 0.55) : Math.max(l * 0.55, l - pad - item.widthM / 2 - 0.55), item.widthM / 2, l, pad);
        cands.push(
          { x: Number((pad + item.depthM / 2 + 0.04).toFixed(2)), y: yPos, rotation: 270, wallHugging: true, priorityBonus: 28 },
          { x: Number((w - pad - item.depthM / 2 - 0.04).toFixed(2)), y: yPos, rotation: 90, wallHugging: true, priorityBonus: 28 },
          { x: clampCoord(wc.x, item.widthM / 2, w, pad), y: Number((primaryWin.wall === 'top' ? pad + item.depthM / 2 + 0.08 : l - pad - item.depthM / 2 - 0.08).toFixed(2)), rotation: primaryWin.wall === 'top' ? 0 : 180, wallHugging: true, priorityBonus: 18 },
        );
      } else {
        const xPos = clampCoord(primaryWin.wall === 'left' ? Math.min(w * 0.45, pad + item.widthM / 2 + 0.55) : Math.max(w * 0.55, w - pad - item.widthM / 2 - 0.55), item.widthM / 2, w, pad);
        cands.push(
          { x: xPos, y: Number((pad + item.depthM / 2 + 0.04).toFixed(2)), rotation: 0, wallHugging: true, priorityBonus: 28 },
          { x: xPos, y: Number((l - pad - item.depthM / 2 - 0.04).toFixed(2)), rotation: 180, wallHugging: true, priorityBonus: 28 },
          { x: Number((primaryWin.wall === 'left' ? pad + item.depthM / 2 + 0.08 : w - pad - item.depthM / 2 - 0.08).toFixed(2)), y: clampCoord(wc.y, item.widthM / 2, l, pad), rotation: primaryWin.wall === 'left' ? 270 : 90, wallHugging: true, priorityBonus: 18 },
        );
      }
    }
    const winWall = primaryWin?.wall;
    const orderedWalls: WallSide[] = winWall
      ? [winWall, ...(['top', 'right', 'bottom', 'left'] as WallSide[]).filter((wl) => wl !== winWall)]
      : ['top', 'right', 'left', 'bottom'];
    return [...cands, ...wallAlignedCandidates(item, dims, orderedWalls, pad + 0.04, openings, false)];
  }

  if (role === 'coffee-table' && placedSofa) {
    const rad = (placedSofa.rotation * Math.PI) / 180;
    const fx = -Math.sin(rad);
    const fy = Math.cos(rad);
    const lx = Math.cos(rad);
    const ly = Math.sin(rad);
    const sofaBox = getBoundingBox(placedSofa);
    const baseDist = Math.abs(fy) > Math.abs(fx)
      ? sofaBox.effD / 2 + item.depthM / 2 + 0.44
      : sofaBox.effW / 2 + item.depthM / 2 + 0.44;
    const rot = placedSofa.rotation % 180;
    const candidates: CandidatePose[] = [];
    for (const dOff of [0, 0.08, -0.06, 0.16]) {
      for (const latOff of [0, -0.22, 0.22]) {
        const dist = baseDist + dOff;
        candidates.push({
          x: Number((placedSofa.x + fx * dist + lx * latOff).toFixed(2)),
          y: Number((placedSofa.y + fy * dist + ly * latOff).toFixed(2)),
          rotation: rot,
          priorityBonus: 26 - Math.abs(latOff) * 8 - Math.abs(dOff) * 6,
        });
      }
    }
    return candidates;
  }

  if (role === 'nightstand' && placedBed) {
    const rad = (placedBed.rotation * Math.PI) / 180;
    const fx = -Math.sin(rad);
    const fy = Math.cos(rad);
    const rx = Math.cos(rad);
    const ry = Math.sin(rad);
    const sideOffset = placedBed.widthM / 2 + item.widthM / 2 + 0.14;
    const headBackOffset = -placedBed.depthM * 0.34;
    return [
      {
        x: Number((placedBed.x + rx * sideOffset + fx * headBackOffset).toFixed(2)),
        y: Number((placedBed.y + ry * sideOffset + fy * headBackOffset).toFixed(2)),
        rotation: placedBed.rotation,
        wallHugging: true,
        priorityBonus: 24,
      },
      {
        x: Number((placedBed.x - rx * sideOffset + fx * headBackOffset).toFixed(2)),
        y: Number((placedBed.y - ry * sideOffset + fy * headBackOffset).toFixed(2)),
        rotation: placedBed.rotation,
        wallHugging: true,
        priorityBonus: 24,
      },
    ];
  }

  if (role === 'dining-table') {
    return [
      { x: Number((w * 0.5).toFixed(2)), y: Number((l * 0.52).toFixed(2)), rotation: 0, priorityBonus: 16 },
      { x: Number((w * 0.65).toFixed(2)), y: Number((l * 0.62).toFixed(2)), rotation: 0, priorityBonus: 14 },
      { x: Number((w * 0.35).toFixed(2)), y: Number((l * 0.42).toFixed(2)), rotation: 0, priorityBonus: 14 },
      { x: Number((w * 0.5).toFixed(2)), y: Number((l * 0.52).toFixed(2)), rotation: 90, priorityBonus: 12 },
    ];
  }

  if (role === 'dining-chair' && placedDining) {
    const dBox = getBoundingBox(placedDining);
    const gap = 0.18;
    const cx = placedDining.x;
    const cy = placedDining.y;
    const offsets = [
      { x: cx - 0.45, y: cy - dBox.effD / 2 - item.depthM / 2 - gap, rot: 0 },
      { x: cx + 0.45, y: cy - dBox.effD / 2 - item.depthM / 2 - gap, rot: 0 },
      { x: cx - 0.45, y: cy + dBox.effD / 2 + item.depthM / 2 + gap, rot: 180 },
      { x: cx + 0.45, y: cy + dBox.effD / 2 + item.depthM / 2 + gap, rot: 180 },
      { x: cx - dBox.effW / 2 - item.depthM / 2 - gap, y: cy, rot: 270 },
      { x: cx + dBox.effW / 2 + item.depthM / 2 + gap, y: cy, rot: 90 },
    ];
    return offsets.map((o) => ({ x: Number(o.x.toFixed(2)), y: Number(o.y.toFixed(2)), rotation: o.rot, priorityBonus: 22 }));
  }

  if (role === 'dining-chair' && !placedDining) {
    const placedDesk = placed.find((p) => p.shape === 'desk' || p.shape === 'vanity');
    if (placedDesk) {
      const drad = (placedDesk.rotation * Math.PI) / 180;
      const dfx = -Math.sin(drad);
      const dfy = Math.cos(drad);
      const out: CandidatePose[] = [];
      for (const gap of [0.12, 0.22, 0.32]) {
        const dist = placedDesk.depthM / 2 + item.depthM / 2 + gap;
        const cx = placedDesk.x + dfx * dist;
        const cy = placedDesk.y + dfy * dist;
        out.push({
          x: Number(cx.toFixed(2)),
          y: Number(cy.toFixed(2)),
          rotation: facePointAngle(cx, cy, placedDesk.x, placedDesk.y, ortho),
          priorityBonus: 32 - gap * 10,
        });
      }
      return out;
    }
  }

  // Lounge / accent seating around conversation focal point (coffee table or sofa front)
  const focalX =
    placedCoffee?.x ??
    (placedSofa ? placedSofa.x - Math.sin((placedSofa.rotation * Math.PI) / 180) * 1.35 : w * 0.5);
  const focalY =
    placedCoffee?.y ??
    (placedSofa ? placedSofa.y + Math.cos((placedSofa.rotation * Math.PI) / 180) * 1.35 : l * 0.5);

  const candidates: CandidatePose[] = [];
  if (placedSofa) {
    const rad = (placedSofa.rotation * Math.PI) / 180;
    const fx = -Math.sin(rad);
    const fy = Math.cos(rad);
    const rx = Math.cos(rad);
    const ry = Math.sin(rad);
    const wingSide = placedSofa.widthM * 0.5 + item.widthM * 0.5 + 0.32;
    const wingForward = 0.88;
    const oppositeDist = placedCoffee
      ? placedCoffee.depthM / 2 + item.depthM / 2 + 0.56
      : placedSofa.depthM / 2 + item.depthM / 2 + 1.25;

    const ringOffsets =
      strategyId === 'balanced-designer'
        ? [
            { x: placedSofa.x + rx * wingSide + fx * wingForward, y: placedSofa.y + ry * wingSide + fy * wingForward, b: 28 },
            { x: placedSofa.x - rx * wingSide + fx * wingForward, y: placedSofa.y - ry * wingSide + fy * wingForward, b: 28 },
            {
              x: (placedCoffee?.x ?? placedSofa.x) + fx * oppositeDist - rx * 0.45,
              y: (placedCoffee?.y ?? placedSofa.y) + fy * oppositeDist - ry * 0.45,
              b: placedCoffee ? 22 : 16,
            },
            {
              x: (placedCoffee?.x ?? placedSofa.x) + fx * oppositeDist + rx * 0.45,
              y: (placedCoffee?.y ?? placedSofa.y) + fy * oppositeDist + ry * 0.45,
              b: placedCoffee ? 22 : 16,
            },
          ]
        : [
            { x: placedSofa.x - rx * wingSide + fx * wingForward, y: placedSofa.y - ry * wingSide + fy * wingForward, b: 28 },
            { x: placedSofa.x + rx * wingSide + fx * wingForward, y: placedSofa.y + ry * wingSide + fy * wingForward, b: 28 },
            { x: placedSofa.x - rx * (wingSide - 0.12) + fx * 1.25, y: placedSofa.y - ry * (wingSide - 0.12) + fy * 1.25, b: 22 },
            { x: placedSofa.x + rx * (wingSide - 0.12) + fx * 1.25, y: placedSofa.y + ry * (wingSide - 0.12) + fy * 1.25, b: 22 },
            { x: (placedCoffee?.x ?? placedSofa.x) + fx * oppositeDist, y: (placedCoffee?.y ?? placedSofa.y) + fy * oppositeDist, b: placedCoffee ? 20 : 15 },
          ];

    for (const off of ringOffsets) {
      candidates.push({
        x: Number(off.x.toFixed(2)),
        y: Number(off.y.toFixed(2)),
        rotation: facePointAngle(off.x, off.y, focalX, focalY, ortho),
        priorityBonus: off.b,
      });
    }
  }

  // Fallback structured room grid + corner nooks pointing inward toward room center
  for (const r of [1.0, 1.35, 1.75]) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cx = Number((focalX + Math.cos(a) * r).toFixed(2));
      const cy = Number((focalY + Math.sin(a) * r).toFixed(2));
      candidates.push({
        x: cx,
        y: cy,
        rotation: role === 'accent' ? 0 : facePointAngle(cx, cy, focalX, focalY, ortho),
        priorityBonus: role === 'accent' ? 6 : 8,
      });
    }
  }

  // Dedicated window/corner pockets for accents (plants/lamps) and cozy reading chairs
  const dc = doors[0] ? getOpeningCenter(doors[0], dims) : null;
  const wc = windows[0] ? getOpeningCenter(windows[0], dims) : null;
  if (role === 'accent') {
    if (wc && item.shape === 'plant') {
      const wOff = windows[0].wall === 'top' || windows[0].wall === 'bottom'
        ? [wc.x - windows[0].widthM * 0.45 - 0.25, wc.x + windows[0].widthM * 0.45 + 0.25]
        : [wc.y - windows[0].widthM * 0.45 - 0.25, wc.y + windows[0].widthM * 0.45 + 0.25];
      for (const pos of wOff) {
        const px = windows[0].wall === 'left' ? pad + 0.25 : windows[0].wall === 'right' ? w - pad - 0.25 : pos;
        const py = windows[0].wall === 'top' ? pad + 0.25 : windows[0].wall === 'bottom' ? l - pad - 0.25 : pos;
        candidates.unshift({ x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), rotation: 0, priorityBonus: 20 });
      }
    }
    if (placedSofa && item.shape === 'lamp') {
      const rad = (placedSofa.rotation * Math.PI) / 180;
      const rx = Math.cos(rad);
      const ry = Math.sin(rad);
      const span = placedSofa.widthM / 2 + item.widthM / 2 + 0.16;
      candidates.unshift(
        { x: Number((placedSofa.x + rx * span).toFixed(2)), y: Number((placedSofa.y + ry * span).toFixed(2)), rotation: 0, priorityBonus: 22 },
        { x: Number((placedSofa.x - rx * span).toFixed(2)), y: Number((placedSofa.y - ry * span).toFixed(2)), rotation: 0, priorityBonus: 22 },
      );
    }
    const corners = [
      { x: pad + item.widthM / 2 + 0.08, y: pad + item.depthM / 2 + 0.08 },
      { x: w - pad - item.widthM / 2 - 0.08, y: pad + item.depthM / 2 + 0.08 },
      { x: pad + item.widthM / 2 + 0.08, y: l - pad - item.depthM / 2 - 0.08 },
      { x: w - pad - item.widthM / 2 - 0.08, y: l - pad - item.depthM / 2 - 0.08 },
    ];
    for (const c of corners) {
      const farDoor = dc ? Math.hypot(c.x - dc.x, c.y - dc.y) > DOOR_CLEARANCE_M + 0.25 : true;
      candidates.push({
        x: Number(c.x.toFixed(2)),
        y: Number(c.y.toFixed(2)),
        rotation: 0,
        priorityBonus: farDoor ? 16 : 4,
      });
    }
  }

  return candidates;
}

function addCoarseGridFallback(
  role: ItemRole,
  dims: RoomDimensions,
  movement: DesignMovement | undefined,
): CandidatePose[] {
  const out: CandidatePose[] = [];
  const ortho = Boolean(movement?.spatialProfile.declutterBias || movement?.spatialProfile.symmetryMode === 'strict');
  const rots = role === 'tall-storage' || role === 'desk-vanity' ? [0, 90, 180, 270] : [0, 90, 180, 270, 30, 330];
  for (const fx of [0.16, 0.34, 0.5, 0.66, 0.84]) {
    for (const fy of [0.16, 0.35, 0.52, 0.7, 0.84]) {
      const cx = Number((dims.widthM * fx).toFixed(2));
      const cy = Number((dims.lengthM * fy).toFixed(2));
      for (const r of rots) {
        out.push({
          x: cx,
          y: cy,
          rotation: role === 'lounge-chair' ? facePointAngle(cx, cy, dims.widthM * 0.5, dims.lengthM * 0.5, ortho) : r,
          priorityBonus: -8,
        });
      }
    }
  }
  return out;
}

function chooseBestCandidate(
  item: PlacedFurnitureItem,
  role: ItemRole,
  placed: PlacedFurnitureItem[],
  candidates: CandidatePose[],
  dims: RoomDimensions,
  openings: RoomOpening[],
  movement: DesignMovement | undefined,
  strategyId: StrategyDescriptor['id'],
): PlacedFurnitureItem {
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  const isTall = role === 'tall-storage' || item.shape === 'shelf' || item.shape === 'wardrobe';
  const pad = Math.max(WALL_MARGIN_M + 0.02, Math.min(0.16, movement?.spatialProfile.wallMarginM ?? 0.12));

  // Primary door-to-window walkway corridor so major pieces avoid cutting main path
  const primaryDoor = doors[0] ? getOpeningCenter(doors[0], dims) : null;
  const primaryWin = windows[0] ? getOpeningCenter(windows[0], dims) : null;

  // Enforce strict positive minimum gap (>= 0.04m); never force overlapping placements
  for (const minGap of [0.24, ITEM_PROXIMITY_GAP_M + 0.01, 0.04]) {
    let bestProbe: PlacedFurnitureItem | null = null;
    let bestScore = -Infinity;

    for (const cand of candidates) {
      const probe: PlacedFurnitureItem = {
        ...item,
        x: cand.x,
        y: cand.y,
        rotation: ((cand.rotation % 360) + 360) % 360,
      };
      const box = getBoundingBox(probe);
      if (
        box.minX < pad ||
        box.minY < pad ||
        box.maxX > dims.widthM - pad ||
        box.maxY > dims.lengthM - pad
      ) {
        continue;
      }

      // Check separation against all placed items
      const effectiveMinGap = role === 'nightstand' || role === 'dining-chair' ? Math.min(minGap, 0.08) : minGap;
      let collisionFail = false;
      for (const other of placed) {
        if (boxesGap(box, getBoundingBox(other)) < effectiveMinGap) {
          collisionFail = true;
          break;
        }
      }
      if (collisionFail) continue;

      const doorDist = doors.length > 0 ? doorMinDist(box, doors, dims) : Infinity;
      const reqDoor = Math.max(DOOR_SWING_RADIUS_M, DOOR_CLEARANCE_M);
      if (doorDist < reqDoor && minGap >= 0.04) continue;

      // Wardrobe 0.55m front door-opening clearance check
      if (item.shape === 'wardrobe' || /wardrobe|closet/i.test(item.name)) {
        const rad = (probe.rotation * Math.PI) / 180;
        const fx = -Math.sin(rad);
        const fy = Math.cos(rad);
        const frontX = probe.x + fx * (probe.depthM / 2 + 0.35);
        const frontY = probe.y + fy * (probe.depthM / 2 + 0.35);
        if (frontX < 0.15 || frontY < 0.15 || frontX > dims.widthM - 0.15 || frontY > dims.lengthM - 0.15) {
          continue;
        }
        const frontBlocked = placed.some((o) => {
          const ob = getBoundingBox(o);
          return frontX > ob.minX - 0.05 && frontX < ob.maxX + 0.05 && frontY > ob.minY - 0.05 && frontY < ob.maxY + 0.05;
        });
        if (frontBlocked && minGap >= 0.04) continue;
      }

      // Kitchen operational work-aisle clearance (1.0m in front of counter/island)
      if (role === 'kitchen') {
        const rad = (probe.rotation * Math.PI) / 180;
        const fx = -Math.sin(rad);
        const fy = Math.cos(rad);
        const workX = probe.x + fx * (probe.depthM / 2 + 0.55);
        const workY = probe.y + fy * (probe.depthM / 2 + 0.55);
        if (workX < 0.25 || workY < 0.25 || workX > dims.widthM - 0.25 || workY > dims.lengthM - 0.25) {
          continue;
        }
      }

      // Desk / Vanity front seating zone (reserve >= 0.78m clear depth for a chair)
      if (role === 'desk-vanity') {
        const rad = (probe.rotation * Math.PI) / 180;
        const fx = -Math.sin(rad);
        const fy = Math.cos(rad);
        const seatX = probe.x + fx * (probe.depthM / 2 + 0.45);
        const seatY = probe.y + fy * (probe.depthM / 2 + 0.45);
        if (seatX < 0.32 || seatY < 0.32 || seatX > dims.widthM - 0.32 || seatY > dims.lengthM - 0.32) {
          continue;
        }
        const seatBlocked = placed.some((o) => {
          if (o.shape === 'chair') return false;
          const ob = getBoundingBox(o);
          return seatX > ob.minX - 0.28 && seatX < ob.maxX + 0.28 && seatY > ob.minY - 0.28 && seatY < ob.maxY + 0.28;
        });
        if (seatBlocked && minGap >= 0.04) continue;
      }

      const blocksWin = blocksWindow(box, windows, dims, false, isTall);
      if (isTall && blocksWin && minGap > 0.04) continue;

      const tempItems = [...placed, probe];
      const metrics = computeLayoutMetrics(tempItems, dims, openings, movement?.metricBias, movement);

      let archBonus = cand.priorityBonus ?? 0;
      const wallDist = distanceToNearestWall(box, dims);

      // Tall storage & desks & TV consoles MUST hug walls cleanly
      if (role === 'tall-storage' || role === 'desk-vanity' || item.catalogId === 'tv-console') {
        archBonus += wallDist < 0.25 ? 24 : -wallDist * 40;
      }
      if (role === 'tall-storage') {
        const inForegroundCorner = probe.x > dims.widthM * 0.54 && probe.y > dims.lengthM * 0.45;
        archBonus += inForegroundCorner ? -32 : 10;
      }
      // Dining chairs prefer tucked proximity to dining table with outer pull-out margin
      if (role === 'dining-chair' && wallDist < 0.55) {
        archBonus -= 18;
      }

      // Space-optimised penalizes items sitting directly along the door->window sightline
      if (strategyId === 'space-optimised' && primaryDoor && primaryWin && role !== 'coffee-table') {
        const vx = primaryWin.x - primaryDoor.x;
        const vy = primaryWin.y - primaryDoor.y;
        const vLen = Math.hypot(vx, vy) || 1;
        const cross = Math.abs((probe.x - primaryDoor.x) * vy - (probe.y - primaryDoor.y) * vx) / vLen;
        if (cross < 0.45) archBonus -= 10;
      }

      const objScore =
        metrics.movement * 1.4 +
        metrics.light * 1.1 +
        metrics.space * 1.0 +
        archBonus -
        (doorDist < reqDoor ? 35 : 0) -
        (isTall && blocksWin ? 40 : 0);

      if (objScore > bestScore) {
        bestScore = objScore;
        bestProbe = probe;
      }
    }

    if (bestProbe) return bestProbe;
  }

  return {
    ...item,
    x: clampCoord(item.x, item.widthM / 2, dims.widthM, pad),
    y: clampCoord(item.y, item.depthM / 2, dims.lengthM, pad),
  };
}

function solveStrategy(
  baseItems: PlacedFurnitureItem[],
  strategy: StrategyDescriptor,
  dims: RoomDimensions,
  openings: RoomOpening[],
  movementBias?: { movement?: number; light?: number; space?: number },
  movement?: DesignMovement,
  options?: {
    roomType?: RoomType;
    polygon?: Array<{ x: number; y: number }>;
    wallColorOverride?: string;
    floorFinishOverride?: FloorFinish;
  },
): LayoutOption {
  const hasDiningTable = baseItems.some(
    (i) => i.shape === 'dining-table' || (i.shape === 'table' && /dining/.test(i.name.toLowerCase())) || i.shape === 'desk' || i.shape === 'vanity',
  );

  const lockedItems = baseItems.filter((it) => it.locked).map((it) => ({ ...it }));
  const unlockedOrdered = [...baseItems]
    .filter((it) => !it.locked)
    .map((item) => ({ item: { ...item }, role: classifyRole(item, hasDiningTable) }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);

  const placed: PlacedFurnitureItem[] = [...lockedItems];
  for (const { item, role } of unlockedOrdered) {
    const roleCands = buildRoleCandidates(item, role, placed, strategy.id, dims, openings, movement);
    const allCands = [...roleCands, ...addCoarseGridFallback(role, dims, movement)];
    const chosen = chooseBestCandidate(item, role, placed, allCands, dims, openings, movement, strategy.id);
    placed.push(chosen);
  }

  // Keep original item array ordering stable while updating solved coordinates
  const byId = new Map(placed.map((p) => [p.id, p]));
  let finalItems = baseItems.map((b) => byId.get(b.id) ?? b);

  // Single coordinate-descent polish pass to eliminate any remaining sub-optimal placements
  for (let idx = 0; idx < finalItems.length; idx++) {
    const cur = finalItems[idx];
    if (cur.locked) continue;
    const role = classifyRole(cur, hasDiningTable);
    if (role === 'coffee-table' || role === 'nightstand') continue;
    const others = finalItems.filter((it) => it.id !== cur.id);
    const cands = [
      { x: cur.x, y: cur.y, rotation: cur.rotation, priorityBonus: 2 },
      ...buildRoleCandidates(cur, role, others, strategy.id, dims, openings, movement),
    ];
    const improved = chooseBestCandidate(cur, role, others, cands, dims, openings, movement, strategy.id);
    const curMetrics = computeLayoutMetrics(finalItems, dims, openings, movementBias ?? movement?.metricBias, movement, options);
    const nextList = finalItems.map((it) => (it.id === cur.id ? improved : it));
    const nextMetrics = computeLayoutMetrics(nextList, dims, openings, movementBias ?? movement?.metricBias, movement, options);
    const nextValid = validateLayoutGeometry(nextList, dims, openings, {
      polygon: options?.polygon,
      lockedReferenceItems: baseItems,
      roomType: options?.roomType,
    });
    const curValid = validateLayoutGeometry(finalItems, dims, openings, {
      polygon: options?.polygon,
      lockedReferenceItems: baseItems,
      roomType: options?.roomType,
    });
    if (
      (nextValid.valid && !curValid.valid) ||
      (nextValid.valid === curValid.valid &&
        (nextMetrics.total > curMetrics.total || (nextMetrics.total === curMetrics.total && nextMetrics.movement > curMetrics.movement)))
    ) {
      finalItems = nextList;
    }
  }

  const validation = validateLayoutGeometry(finalItems, dims, openings, {
    polygon: options?.polygon,
    lockedReferenceItems: baseItems,
    roomType: options?.roomType,
  });
  const metrics = computeLayoutMetrics(finalItems, dims, openings, movementBias ?? movement?.metricBias, movement, options);
  const roomArea = Math.max(1, dims.widthM * dims.lengthM);
  const usedArea = finalItems.reduce((sum, it) => sum + it.widthM * it.depthM, 0);
  const spaceUtilisationPct = Math.round((usedArea / roomArea) * 100);
  const estimatedBudgetInr = finalItems.reduce(
    (s, it) =>
      s +
      estimateFurniturePriceInr({
        shape: it.shape,
        widthM: it.widthM,
        depthM: it.depthM,
        name: it.name,
        materialNote: it.variantTag ?? '',
      }),
    0,
  );
  const coordinated = movement
    ? buildCoordinatedPalette(finalItems, movement, options?.wallColorOverride, options?.floorFinishOverride)
    : undefined;

  const fitConflicts: FitConflictAlternative[] = [];
  if (!validation.valid) {
    const styleKey = movement?.id ?? 'scandinavian-modern';
    const seenConflictIds = new Set<string>();
    for (const v of validation.violations) {
      if (v.severity !== 'blocking') continue;
      for (const id of v.itemIds) {
        if (seenConflictIds.has(id)) continue;
        seenConflictIds.add(id);
        const item = finalItems.find((i) => i.id === id);
        if (!item) continue;
        const alt = findCompactAlternativeReference(item.shape, item.widthM * 0.85, item.depthM * 0.88, styleKey);
        fitConflicts.push({
          itemId: item.id,
          itemName: item.name,
          reason: v.message,
          suggestedAlternative: alt
            ? { catalogId: alt.catalogId, name: alt.name, widthM: alt.widthM, depthM: alt.depthM }
            : undefined,
        });
      }
    }
  }

  return {
    id: strategy.id,
    name: strategy.name,
    strategy: strategy.strategy,
    description: validation.valid
      ? strategy.description
      : `${strategy.description} (Constraint conflict: ${validation.blockingConstraints[0]?.message || validation.violations[0]?.message || 'insufficient clearance'})`,
    items: finalItems,
    metrics,
    explainable: metrics.explainable,
    violations: validation.violations,
    valid: validation.valid,
    designConcept: movement
      ? `${movement.name} — ${strategy.conceptTemplate}`
      : strategy.conceptTemplate,
    colourPalette: coordinated
      ? {
          primary: [coordinated.dominant60.hex],
          secondary: [coordinated.secondary30.hex],
          accent: [coordinated.accent10.hex],
        }
      : undefined,
    materialSelection: movement?.aesthetics?.materialLibrary ?? [],
    lightingRecommendations: movement?.aesthetics?.lighting.fixtureCues ?? [
      '2700K–3000K layered ambient & task lighting',
    ],
    spaceUtilisationPct,
    estimatedBudgetInr,
    advantages: strategy.advantages,
    tradeOffs: strategy.tradeOffs,
    fitConflicts: fitConflicts.length > 0 ? fitConflicts : undefined,
  };
}

function layoutSignature(items: PlacedFurnitureItem[]): string {
  return [...items]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((i) => `${i.id}:${Math.round(i.x * 6)}:${Math.round(i.y * 6)}:${Math.round(i.rotation / 15) * 15}`)
    .join('|');
}

/**
 * Generates up to 5 ergonomically scored, opening-aware architectural layout concepts
 * (filtering geometrically invalid candidates and deduplicating identical poses).
 */
export function generateArchitecturalLayouts(
  baseItems: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movementBias?: { movement?: number; light?: number; space?: number },
  movement?: DesignMovement,
  options?: {
    roomType?: RoomType;
    polygon?: Array<{ x: number; y: number }>;
    wallColorOverride?: string;
    floorFinishOverride?: FloorFinish;
  },
): LayoutOption[] {
  const candidates = LAYOUT_STRATEGIES.map((strategy) =>
    solveStrategy(baseItems, strategy, dimensions, openings, movementBias, movement, options),
  );
  const validOnly = candidates.filter((c) => c.valid !== false);
  const pool = validOnly.length > 0 ? validOnly : candidates;

  const seen = new Set<string>();
  const deduped: LayoutOption[] = [];
  for (const opt of pool.sort((a, b) => b.metrics.total - a.metrics.total || b.metrics.movement - a.metrics.movement)) {
    const sig = layoutSignature(opt.items);
    if (!seen.has(sig)) {
      seen.add(sig);
      deduped.push(opt);
    }
  }
  return deduped;
}

/**
 * Re-optimizes an existing arrangement cleanly while preserving overall room flow
 * and fixing any overlapping, door-blocking, window-blocking, or mid-room floating storage items.
 */
export function solveAutoArrangeLayout(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement?: DesignMovement,
  preferredLayoutId?: string | null,
): PlacedFurnitureItem[] {
  if (items.length === 0) return [];
  const mappedId = preferredLayoutId ? LEGACY_STRATEGY_MAP[preferredLayoutId] ?? preferredLayoutId : undefined;
  const strategy =
    LAYOUT_STRATEGIES.find((s) => s.id === mappedId) ?? LAYOUT_STRATEGIES[0];
  const solved = solveStrategy(items, strategy, dimensions, openings, movement?.metricBias, movement);
  const currentMetrics = computeLayoutMetrics(items, dimensions, openings, movement?.metricBias, movement);
  if (solved.metrics.total >= currentMetrics.total || currentMetrics.movement < 90) {
    return solved.items;
  }
  return items;
}
