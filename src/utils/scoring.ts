import type {
  AISuggestion,
  DesignMovement,
  LayoutMetrics,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
} from '../types/roomfit';
import { adaptItemsToStyleGrammar, generateStyleSpecificSuggestion } from './styleIntelligence';
import {
  DOOR_CLEARANCE_M,
  DOOR_SWING_RADIUS_M,
  ITEM_PROXIMITY_GAP_M,
  TARGET_COVERAGE_RATIO,
  WALKWAY_WIDTH_M,
  WALL_MARGIN_M,
  WINDOW_PROXIMITY_M,
  WINDOW_SPAN_FACTOR,
} from './constants';

export interface BoundingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  effW: number;
  effD: number;
}

export function getBoundingBox(item: {
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  rotation: number;
}): BoundingBox {
  const rad = (item.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const effW = item.widthM * cos + item.depthM * sin;
  const effD = item.widthM * sin + item.depthM * cos;
  return {
    minX: item.x - effW / 2,
    maxX: item.x + effW / 2,
    minY: item.y - effD / 2,
    maxY: item.y + effD / 2,
    effW,
    effD,
  };
}

export function getOpeningCenter(
  opening: RoomOpening,
  dimensions: RoomDimensions
): { x: number; y: number } {
  const centerOffset = opening.offsetM + opening.widthM / 2;
  switch (opening.wall) {
    case 'top':
      return { x: Math.min(dimensions.widthM, centerOffset), y: 0 };
    case 'bottom':
      return { x: Math.min(dimensions.widthM, centerOffset), y: dimensions.lengthM };
    case 'left':
      return { x: 0, y: Math.min(dimensions.lengthM, centerOffset) };
    case 'right':
      return { x: dimensions.widthM, y: Math.min(dimensions.lengthM, centerOffset) };
  }
}

function clampScore(v: number): number {
  return Math.max(45, Math.min(99, Math.round(v)));
}

function boxesGap(a: BoundingBox, b: BoundingBox): number {
  const dx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
  const dy = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));
  if (dx === 0 && dy === 0) return -1;
  return Math.hypot(dx, dy);
}

export function computeLayoutMetrics(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movementBias?: { movement?: number; light?: number; space?: number }
): LayoutMetrics {
  const roomArea = Math.max(1, dimensions.widthM * dimensions.lengthM);
  const boxes = items.map((item) => ({ item, box: getBoundingBox(item) }));

  // 1. Space score
  const totalFootprint = items.reduce((sum, it) => sum + it.widthM * it.depthM, 0);
  const ratio = totalFootprint / roomArea;
  let space = 95 - Math.abs(ratio - TARGET_COVERAGE_RATIO) * 85;
  for (const { box } of boxes) {
    if (
      box.minX < WALL_MARGIN_M ||
      box.minY < WALL_MARGIN_M ||
      dimensions.widthM - box.maxX < WALL_MARGIN_M ||
      dimensions.lengthM - box.maxY < WALL_MARGIN_M
    ) {
      space -= 9;
    }
  }

  // 2. Movement score
  let movement = 94;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const gap = boxesGap(boxes[i].box, boxes[j].box);
      if (gap < 0) {
        movement -= 14;
      } else if (gap < ITEM_PROXIMITY_GAP_M) {
        movement -= 4;
      }
    }
  }

  const doors = openings.filter((o) => o.kind === 'door');
  for (const door of doors) {
    const dc = getOpeningCenter(door, dimensions);
    for (const { box } of boxes) {
      const nearestX = Math.max(box.minX, Math.min(dc.x, box.maxX));
      const nearestY = Math.max(box.minY, Math.min(dc.y, box.maxY));
      const dist = Math.hypot(dc.x - nearestX, dc.y - nearestY);
      if (dist < DOOR_CLEARANCE_M) {
        movement -= 10;
      }
    }
  }

  // 3. Light score
  let light = 92;
  const windows = openings.filter((o) => o.kind === 'window');
  for (const win of windows) {
    const winStart = win.offsetM;
    const winEnd = win.offsetM + win.widthM;
    const winCenter = (winStart + winEnd) / 2;
    const halfEffective = (win.widthM * WINDOW_SPAN_FACTOR) / 2;
    const spanMin = winCenter - halfEffective;
    const spanMax = winCenter + halfEffective;

    for (const { item, box } of boxes) {
      const isTall = item.category === 'Storage' || item.shape === 'shelf' || item.shape === 'wardrobe';
      let nearWall = false;
      let overlapsSpan = false;

      if (win.wall === 'left') {
        nearWall = box.minX < WINDOW_PROXIMITY_M;
        overlapsSpan = box.maxY > spanMin && box.minY < spanMax;
      } else if (win.wall === 'right') {
        nearWall = dimensions.widthM - box.maxX < WINDOW_PROXIMITY_M;
        overlapsSpan = box.maxY > spanMin && box.minY < spanMax;
      } else if (win.wall === 'top') {
        nearWall = box.minY < WINDOW_PROXIMITY_M;
        overlapsSpan = box.maxX > spanMin && box.minX < spanMax;
      } else {
        nearWall = dimensions.lengthM - box.maxY < WINDOW_PROXIMITY_M;
        overlapsSpan = box.maxX > spanMin && box.minX < spanMax;
      }

      if (nearWall && overlapsSpan) {
        light -= isTall ? 14 : 4;
      }
    }
  }

  const finalMovement = clampScore(movement + (movementBias?.movement ?? 0));
  const finalLight = clampScore(light + (movementBias?.light ?? 0));
  const finalSpace = clampScore(space + (movementBias?.space ?? 0));
  const total = Math.round((finalMovement + finalLight + finalSpace) / 3);
  const badge: LayoutMetrics['badge'] =
    total >= 88 ? 'Optimal' : total >= 75 ? 'Balanced' : 'Needs space';

  return {
    movement: finalMovement,
    light: finalLight,
    space: finalSpace,
    total,
    badge,
  };
}

export function generateAISuggestions(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement?: DesignMovement
): AISuggestion[] {
  const suggestions: AISuggestion[] = [];
  if (movement) {
    const styleSug = generateStyleSpecificSuggestion(items, dimensions, openings, movement);
    if (styleSug) suggestions.push(styleSug);
  }
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');

  // Check door swing clearance
  for (const door of doors) {
    const dc = getOpeningCenter(door, dimensions);
    for (const item of items) {
      const box = getBoundingBox(item);
      const nx = Math.max(box.minX, Math.min(dc.x, box.maxX));
      const ny = Math.max(box.minY, Math.min(dc.y, box.maxY));
      const dist = Math.hypot(dc.x - nx, dc.y - ny);
      if (dist < DOOR_SWING_RADIUS_M + 0.15) {
        const pushY = door.wall === 'bottom' ? Math.max(0.6, item.y - 0.55) : Math.min(dimensions.lengthM - 0.6, item.y + 0.55);
        suggestions.push({
          id: `sug-door-${item.id}`,
          title: `Clear ${item.name} from door swing`,
          description: `Move ${item.name} beyond the 85 cm entry swing arc to improve circulation.`,
          targetItemId: item.id,
          proposedX: Number(item.x.toFixed(2)),
          proposedY: Number(pushY.toFixed(2)),
          proposedRotation: item.rotation,
          impactLabel: '+8 Movement',
          category: 'movement',
        });
        break;
      }
    }
  }

  // Check tall storage near windows
  for (const win of windows) {
    for (const item of items) {
      if (item.category !== 'Storage' && item.shape !== 'shelf') continue;
      const box = getBoundingBox(item);
      const nearLeft = win.wall === 'left' && box.minX < WINDOW_PROXIMITY_M;
      const nearTop = win.wall === 'top' && box.minY < WINDOW_PROXIMITY_M;
      if (nearLeft || nearTop) {
        suggestions.push({
          id: `sug-light-${item.id}`,
          title: `Shift ${item.name} away from glazing`,
          description: `Relocating tall storage off the ${win.label ?? 'window'} wall restores natural daylight.`,
          targetItemId: item.id,
          proposedX: Number(Math.min(dimensions.widthM - 0.5, item.x + 0.75).toFixed(2)),
          proposedY: Number(Math.min(dimensions.lengthM - 0.5, item.y + 0.45).toFixed(2)),
          proposedRotation: item.rotation,
          impactLabel: '+10 Light',
          category: 'light',
        });
      }
    }
  }

  // Check chair angle for conversation
  const chair = items.find((i) => i.shape === 'chair' && i.rotation % 15 === 0 && i.rotation === 0);
  if (chair) {
    suggestions.push({
      id: `sug-angle-${chair.id}`,
      title: `Angle ${chair.name} 30° inward`,
      description: 'Angling accent seating creates a warmer conversational triangle.',
      targetItemId: chair.id,
      proposedX: chair.x,
      proposedY: chair.y,
      proposedRotation: 30,
      impactLabel: '+3 Flow',
      category: 'space',
    });
  }

  // Check wall margin hugging
  for (const item of items) {
    const box = getBoundingBox(item);
    if (
      box.minX < WALL_MARGIN_M ||
      box.minY < WALL_MARGIN_M ||
      dimensions.widthM - box.maxX < WALL_MARGIN_M ||
      dimensions.lengthM - box.maxY < WALL_MARGIN_M
    ) {
      const nx = Math.max(box.effW / 2 + 0.14, Math.min(dimensions.widthM - box.effW / 2 - 0.14, item.x));
      const ny = Math.max(box.effD / 2 + 0.14, Math.min(dimensions.lengthM - box.effD / 2 - 0.14, item.y));
      suggestions.push({
        id: `sug-margin-${item.id}`,
        title: `Give ${item.name} wall breathing room`,
        description: 'Pull piece at least 14 cm off the wall perimeter to avoid shadow pinching.',
        targetItemId: item.id,
        proposedX: Number(nx.toFixed(2)),
        proposedY: Number(ny.toFixed(2)),
        proposedRotation: item.rotation,
        impactLabel: '+6 Space',
        category: 'space',
      });
      break;
    }
  }

  return suggestions.slice(0, 4);
}

export function reoptimizeItems(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement?: DesignMovement
): PlacedFurnitureItem[] {
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  const styledSource = movement
    ? adaptItemsToStyleGrammar(items, dimensions, openings, movement)
    : items;

  const adjusted: PlacedFurnitureItem[] = [];

  for (const item of styledSource) {
    const snappedRot = Math.round(item.rotation / 15) * 15;
    const next = { ...item, rotation: ((snappedRot % 360) + 360) % 360 };
    const box = getBoundingBox(next);

    const wallPad = movement?.spatialProfile.wallMarginM ?? 0.18;
    const minX = Math.min(dimensions.widthM * 0.5, box.effW / 2 + wallPad);
    const maxX = Math.max(minX, dimensions.widthM - box.effW / 2 - wallPad);
    const minY = Math.min(dimensions.lengthM * 0.5, box.effD / 2 + wallPad);
    const maxY = Math.max(minY, dimensions.lengthM - box.effD / 2 - wallPad);
    next.x = Math.min(maxX, Math.max(minX, next.x));
    next.y = Math.min(maxY, Math.max(minY, next.y));

    for (const door of doors) {
      const dc = getOpeningCenter(door, dimensions);
      const dist = Math.hypot(next.x - dc.x, next.y - dc.y);
      if (dist < DOOR_CLEARANCE_M + 0.25) {
        const dx = next.x - dc.x || 0.2;
        const dy = next.y - dc.y || -0.5;
        const len = Math.hypot(dx, dy) || 1;
        next.x = Math.min(maxX, Math.max(minX, dc.x + (dx / len) * (DOOR_CLEARANCE_M + 0.35)));
        next.y = Math.min(maxY, Math.max(minY, dc.y + (dy / len) * (DOOR_CLEARANCE_M + 0.35)));
      }
    }

    if (next.category === 'Storage' || next.shape === 'shelf' || next.shape === 'wardrobe') {
      for (const win of windows) {
        if (win.wall === 'left' && next.x - box.effW / 2 < WINDOW_PROXIMITY_M + 0.1) {
          next.x = Math.min(maxX, WINDOW_PROXIMITY_M + box.effW / 2 + 0.2);
        }
        if (win.wall === 'top' && next.y - box.effD / 2 < WINDOW_PROXIMITY_M + 0.1) {
          next.y = Math.min(maxY, WINDOW_PROXIMITY_M + box.effD / 2 + 0.2);
        }
      }
    }

    // Separate overlapping furniture pieces gently
    let attempts = 0;
    while (
      attempts < 18 &&
      adjusted.some(
        (other) =>
          Math.abs(next.x - other.x) < (next.widthM + other.widthM) / 2 + 0.14 &&
          Math.abs(next.y - other.y) < (next.depthM + other.depthM) / 2 + 0.14
      )
    ) {
      attempts++;
      const theta = attempts * 0.9;
      next.x = Math.min(maxX, Math.max(minX, next.x + Math.cos(theta) * (0.32 + attempts * 0.12)));
      next.y = Math.min(maxY, Math.max(minY, next.y + Math.sin(theta) * (0.32 + attempts * 0.12)));
    }

    adjusted.push({
      ...next,
      x: Number(next.x.toFixed(2)),
      y: Number(next.y.toFixed(2)),
    });
  }

  return adjusted;
}

// ============================================================================
// Ergonomic Overlay Helpers (Section 8 — shared thresholds from constants.ts)
// ============================================================================

export interface WalkPath {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  widthM: number;
  blocked: boolean;
  label: string;
}

function segmentIntersectsBox(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  box: BoundingBox,
  pad: number
): boolean {
  const steps = 12;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = p1.x + (p2.x - p1.x) * t;
    const y = p1.y + (p2.y - p1.y) * t;
    if (
      x >= box.minX - pad &&
      x <= box.maxX + pad &&
      y >= box.minY - pad &&
      y <= box.maxY + pad
    ) {
      return true;
    }
  }
  return false;
}

export function getWalkPaths(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[]
): WalkPath[] {
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  if (doors.length === 0) return [];

  const primaryDoor = getOpeningCenter(doors[0], dimensions);
  const boxes = items.map((item) => ({ item, box: getBoundingBox(item) }));
  const paths: WalkPath[] = [];

  for (const win of windows) {
    const wc = getOpeningCenter(win, dimensions);
    const blocked = boxes.some(({ box }) =>
      segmentIntersectsBox(primaryDoor, wc, box, WALKWAY_WIDTH_M * 0.25)
    );
    paths.push({
      id: `walk-win-${win.id}`,
      from: primaryDoor,
      to: wc,
      widthM: WALKWAY_WIDTH_M,
      blocked,
      label: `Door → ${win.label ?? 'Window'}`,
    });
  }

  for (const item of items) {
    if (item.category !== 'Seating' && item.category !== 'Beds') continue;
    const target = { x: item.x, y: item.y };
    const blocked = boxes.some(
      (other) =>
        other.item.id !== item.id &&
        segmentIntersectsBox(primaryDoor, target, other.box, WALKWAY_WIDTH_M * 0.2)
    );
    paths.push({
      id: `walk-item-${item.id}`,
      from: primaryDoor,
      to: target,
      widthM: WALKWAY_WIDTH_M,
      blocked,
      label: `Door → ${item.name}`,
    });
  }

  return paths;
}

export interface DoorSwingArc {
  id: string;
  hinge: { x: number; y: number };
  radiusM: number;
  startAngleDeg: number;
  endAngleDeg: number;
  blocked: boolean;
}

export function getDoorSwingArcs(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[]
): DoorSwingArc[] {
  const doors = openings.filter((o) => o.kind === 'door');
  const boxes = items.map((i) => getBoundingBox(i));

  return doors.map((door) => {
    let hinge = { x: door.offsetM, y: dimensions.lengthM };
    let startAngleDeg = -90;
    let endAngleDeg = 0;

    if (door.wall === 'bottom') {
      hinge = { x: door.offsetM, y: dimensions.lengthM };
      startAngleDeg = -90;
      endAngleDeg = 0;
    } else if (door.wall === 'top') {
      hinge = { x: door.offsetM, y: 0 };
      startAngleDeg = 0;
      endAngleDeg = 90;
    } else if (door.wall === 'left') {
      hinge = { x: 0, y: door.offsetM };
      startAngleDeg = 0;
      endAngleDeg = 90;
    } else {
      hinge = { x: dimensions.widthM, y: door.offsetM };
      startAngleDeg = 90;
      endAngleDeg = 180;
    }

    const dc = getOpeningCenter(door, dimensions);
    const blocked = boxes.some((box) => {
      const nx = Math.max(box.minX, Math.min(dc.x, box.maxX));
      const ny = Math.max(box.minY, Math.min(dc.y, box.maxY));
      return Math.hypot(dc.x - nx, dc.y - ny) < DOOR_SWING_RADIUS_M;
    });

    return {
      id: `swing-${door.id}`,
      hinge,
      radiusM: DOOR_SWING_RADIUS_M,
      startAngleDeg,
      endAngleDeg,
      blocked,
    };
  });
}

export interface ClearanceZone {
  itemId: string;
  box: BoundingBox;
  wallViolation: boolean;
  proximityViolation: boolean;
}

export function getClearanceZones(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions
): ClearanceZone[] {
  const boxes = items.map((item) => ({ item, box: getBoundingBox(item) }));
  return boxes.map(({ item, box }, idx) => {
    const wallViolation =
      box.minX < WALL_MARGIN_M ||
      box.minY < WALL_MARGIN_M ||
      dimensions.widthM - box.maxX < WALL_MARGIN_M ||
      dimensions.lengthM - box.maxY < WALL_MARGIN_M;

    let proximityViolation = false;
    for (let j = 0; j < boxes.length; j++) {
      if (j === idx) continue;
      const gap = boxesGap(box, boxes[j].box);
      if (gap < ITEM_PROXIMITY_GAP_M) {
        proximityViolation = true;
        break;
      }
    }

    return {
      itemId: item.id,
      box,
      wallViolation,
      proximityViolation,
    };
  });
}

export interface DaylightBeam {
  id: string;
  polygon: Array<{ x: number; y: number }>;
  blockedByTallItem: boolean;
}

export function getDaylightBeams(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[]
): DaylightBeam[] {
  const windows = openings.filter((o) => o.kind === 'window');
  const boxes = items.map((item) => ({ item, box: getBoundingBox(item) }));

  return windows.map((win) => {
    const wStart = win.offsetM;
    const wEnd = win.offsetM + win.widthM;
    const winCenter = (wStart + wEnd) / 2;
    const halfEffective = (win.widthM * WINDOW_SPAN_FACTOR) / 2;
    const spanMin = winCenter - halfEffective;
    const spanMax = winCenter + halfEffective;

    let polygon: Array<{ x: number; y: number }> = [];
    if (win.wall === 'left') {
      polygon = [
        { x: 0, y: wStart },
        { x: 0, y: wEnd },
        { x: Math.min(dimensions.widthM, 2.8), y: Math.min(dimensions.lengthM, wEnd + 0.6) },
        { x: Math.min(dimensions.widthM, 2.8), y: Math.max(0, wStart - 0.3) },
      ];
    } else if (win.wall === 'top') {
      polygon = [
        { x: wStart, y: 0 },
        { x: wEnd, y: 0 },
        { x: Math.min(dimensions.widthM, wEnd + 0.5), y: Math.min(dimensions.lengthM, 2.6) },
        { x: Math.max(0, wStart - 0.3), y: Math.min(dimensions.lengthM, 2.6) },
      ];
    } else if (win.wall === 'right') {
      polygon = [
        { x: dimensions.widthM, y: wStart },
        { x: dimensions.widthM, y: wEnd },
        { x: Math.max(0, dimensions.widthM - 2.6), y: Math.min(dimensions.lengthM, wEnd + 0.5) },
        { x: Math.max(0, dimensions.widthM - 2.6), y: Math.max(0, wStart - 0.3) },
      ];
    } else {
      polygon = [
        { x: wStart, y: dimensions.lengthM },
        { x: wEnd, y: dimensions.lengthM },
        { x: Math.min(dimensions.widthM, wEnd + 0.5), y: Math.max(0, dimensions.lengthM - 2.6) },
        { x: Math.max(0, wStart - 0.3), y: Math.max(0, dimensions.lengthM - 2.6) },
      ];
    }

    const blockedByTallItem = boxes.some(({ item, box }) => {
      const isTall = item.category === 'Storage' || item.shape === 'shelf' || item.shape === 'wardrobe';
      if (!isTall) return false;
      if (win.wall === 'left') return box.minX < WINDOW_PROXIMITY_M && box.maxY > spanMin && box.minY < spanMax;
      if (win.wall === 'top') return box.minY < WINDOW_PROXIMITY_M && box.maxX > spanMin && box.minX < spanMax;
      if (win.wall === 'right') return dimensions.widthM - box.maxX < WINDOW_PROXIMITY_M && box.maxY > spanMin && box.minY < spanMax;
      return dimensions.lengthM - box.maxY < WINDOW_PROXIMITY_M && box.maxX > spanMin && box.minX < spanMax;
    });

    return {
      id: `beam-${win.id}`,
      polygon,
      blockedByTallItem,
    };
  });
}
