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

function isBoxInsideRoom(
  box: BoundingBox,
  dimensions: RoomDimensions,
  wallPad = WALL_MARGIN_M
): boolean {
  return (
    box.minX >= wallPad &&
    box.minY >= wallPad &&
    box.maxX <= dimensions.widthM - wallPad &&
    box.maxY <= dimensions.lengthM - wallPad
  );
}

function isCandidateCollisionFree(
  candidate: PlacedFurnitureItem,
  others: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  minGap = 0.06,
  wallPad = WALL_MARGIN_M
): boolean {
  const box = getBoundingBox(candidate);
  if (!isBoxInsideRoom(box, dimensions, wallPad)) return false;
  return others.every((other) => boxesGap(box, getBoundingBox(other)) >= minGap);
}

function minDistanceToDoors(
  box: BoundingBox,
  doors: RoomOpening[],
  dimensions: RoomDimensions
): number {
  let minDist = Infinity;
  for (const door of doors) {
    const dc = getOpeningCenter(door, dimensions);
    const nx = Math.max(box.minX, Math.min(dc.x, box.maxX));
    const ny = Math.max(box.minY, Math.min(dc.y, box.maxY));
    minDist = Math.min(minDist, Math.hypot(dc.x - nx, dc.y - ny));
  }
  return minDist;
}

function isTallBlockingWindow(
  item: PlacedFurnitureItem,
  box: BoundingBox,
  windows: RoomOpening[],
  dimensions: RoomDimensions
): RoomOpening | null {
  const isTall =
    item.category === 'Storage' || item.shape === 'shelf' || item.shape === 'wardrobe';
  if (!isTall) return null;
  for (const win of windows) {
    const winCenter = win.offsetM + win.widthM / 2;
    const halfEffective = (win.widthM * WINDOW_SPAN_FACTOR) / 2;
    const spanMin = winCenter - halfEffective;
    const spanMax = winCenter + halfEffective;

    const nearWall =
      (win.wall === 'left' && box.minX < WINDOW_PROXIMITY_M) ||
      (win.wall === 'right' && dimensions.widthM - box.maxX < WINDOW_PROXIMITY_M) ||
      (win.wall === 'top' && box.minY < WINDOW_PROXIMITY_M) ||
      (win.wall === 'bottom' && dimensions.lengthM - box.maxY < WINDOW_PROXIMITY_M);
    const overlapsSpan =
      win.wall === 'left' || win.wall === 'right'
        ? box.maxY > spanMin && box.minY < spanMax
        : box.maxX > spanMin && box.minX < spanMax;
    if (nearWall && overlapsSpan) return win;
  }
  return null;
}

function formatImpactLabel(
  before: LayoutMetrics,
  after: LayoutMetrics,
  preferredCategory: AISuggestion['category'],
  fallbackLabel?: string
): string | null {
  const dMove = after.movement - before.movement;
  const dLight = after.light - before.light;
  const dSpace = after.space - before.space;
  const dTotal = after.total - before.total;

  if (preferredCategory === 'movement' && dMove > 0) return `+${dMove} Movement`;
  if (preferredCategory === 'light' && dLight > 0) return `+${dLight} Light`;
  if (preferredCategory === 'space' && dSpace > 0) return `+${dSpace} Space`;

  const best = [
    { delta: dMove, label: `+${dMove} Movement` },
    { delta: dLight, label: `+${dLight} Light` },
    { delta: dSpace, label: `+${dSpace} Space` },
    { delta: dTotal, label: `+${dTotal} Score` },
  ].sort((a, b) => b.delta - a.delta)[0];

  if (best.delta > 0) return best.label;
  return fallbackLabel ?? null;
}

function findBestPlacementCandidate(
  item: PlacedFurnitureItem,
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement: DesignMovement | undefined,
  options: {
    anchorPoints?: Array<{ x: number; y: number; rotation?: number }>;
    candidateRotations?: number[];
    requireDoorClearance?: boolean;
    requireWindowClear?: boolean;
    minScoreDelta?: number;
    preferCategory: AISuggestion['category'];
  }
): {
  x: number;
  y: number;
  rotation: number;
  after: LayoutMetrics;
  before: LayoutMetrics;
} | null {
  const others = items.filter((it) => it.id !== item.id);
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  const before = computeLayoutMetrics(items, dimensions, openings, movement?.metricBias);

  const rotations = Array.from(
    new Set(
      options.candidateRotations ?? [
        item.rotation,
        (item.rotation + 90) % 360,
        (item.rotation + 270) % 360,
        0,
        90,
      ]
    )
  ).map((r) => ((r % 360) + 360) % 360);

  const pts: Array<{ x: number; y: number; rotation?: number }> = [...(options.anchorPoints ?? [])];
  // Structured coarse room grid + radial ring around current placement
  const radii = [0.45, 0.75, 1.05, 1.4, 1.8];
  for (const r of radii) {
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      pts.push({ x: item.x + Math.cos(ang) * r, y: item.y + Math.sin(ang) * r });
    }
  }
  const cols = [0.16, 0.34, 0.5, 0.66, 0.84];
  const rows = [0.16, 0.35, 0.55, 0.78, 0.86];
  for (const cx of cols) {
    for (const cy of rows) {
      pts.push({ x: dimensions.widthM * cx, y: dimensions.lengthM * cy });
    }
  }

  let best: {
    x: number;
    y: number;
    rotation: number;
    after: LayoutMetrics;
    scoreObj: number;
  } | null = null;

  for (const pt of pts) {
    const ptRots = pt.rotation !== undefined ? [pt.rotation, ...rotations] : rotations;
    for (const rot of ptRots) {
      const probe: PlacedFurnitureItem = {
        ...item,
        x: Number(pt.x.toFixed(2)),
        y: Number(pt.y.toFixed(2)),
        rotation: rot,
      };
      const box = getBoundingBox(probe);
      if (!isCandidateCollisionFree(probe, others, dimensions, 0.08, WALL_MARGIN_M + 0.02)) {
        continue;
      }
      if (
        options.requireDoorClearance &&
        doors.length > 0 &&
        minDistanceToDoors(box, doors, dimensions) < DOOR_CLEARANCE_M + 0.05
      ) {
        continue;
      }
      if (options.requireWindowClear && isTallBlockingWindow(probe, box, windows, dimensions)) {
        continue;
      }

      const nextItems = items.map((it) => (it.id === item.id ? probe : it));
      const after = computeLayoutMetrics(nextItems, dimensions, openings, movement?.metricBias);
      if (after.movement < before.movement && options.preferCategory === 'movement') continue;
      if (after.light < before.light && options.preferCategory === 'light') continue;

      const dTotal = after.total - before.total;
      const moveDist = Math.hypot(probe.x - item.x, probe.y - item.y);
      const minDelta = options.minScoreDelta ?? 1;
      if (dTotal < minDelta) continue;

      // Prefer maximum overall score improvement, breaking ties by smaller move distance
      const objective =
        after.total * 10 +
        (options.preferCategory === 'movement'
          ? after.movement * 2
          : options.preferCategory === 'light'
          ? after.light * 2
          : after.space * 2) -
        moveDist * 1.4 -
        (rot !== item.rotation ? 0.5 : 0);

      if (!best || objective > best.scoreObj) {
        best = { x: probe.x, y: probe.y, rotation: rot, after, scoreObj: objective };
      }
    }
  }

  return best ? { x: best.x, y: best.y, rotation: best.rotation, after: best.after, before } : null;
}

function validateProposedSuggestion(
  sug: AISuggestion,
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement: DesignMovement | undefined,
  options?: { allowZeroDelta?: boolean; fallbackLabel?: string }
): AISuggestion | null {
  const target = items.find((it) => it.id === sug.targetItemId);
  if (!target) return null;
  const others = items.filter((it) => it.id !== target.id);
  const probe: PlacedFurnitureItem = {
    ...target,
    x: Number(sug.proposedX.toFixed(2)),
    y: Number(sug.proposedY.toFixed(2)),
    rotation: ((sug.proposedRotation % 360) + 360) % 360,
  };
  if (!isCandidateCollisionFree(probe, others, dimensions, 0.04, WALL_MARGIN_M)) return null;

  const before = computeLayoutMetrics(items, dimensions, openings, movement?.metricBias);
  const after = computeLayoutMetrics(
    items.map((it) => (it.id === target.id ? probe : it)),
    dimensions,
    openings,
    movement?.metricBias
  );

  // Reject any suggestion that regresses the room's score or introduces crowding near doors
  if (after.total < before.total || after.movement < before.movement - 1) return null;
  if (!options?.allowZeroDelta && after.total <= before.total) return null;

  const impactLabel = formatImpactLabel(before, after, sug.category, options?.fallbackLabel);
  if (!impactLabel) return null;
  return { ...sug, proposedX: probe.x, proposedY: probe.y, proposedRotation: probe.rotation, impactLabel };
}

export function generateAISuggestions(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement?: DesignMovement
): AISuggestion[] {
  if (items.length === 0) return [];
  const suggestions: AISuggestion[] = [];
  const suggestedItemIds = new Set<string>();
  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  const baseMetrics = computeLayoutMetrics(items, dimensions, openings, movement?.metricBias);

  // 1. Resolve true item-to-item overlaps or severe crowding
  const boxes = items.map((item) => ({ item, box: getBoundingBox(item) }));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const gap = boxesGap(a.box, b.box);
      const isNightstandAndBed =
        (a.item.name.toLowerCase().includes('nightstand') && b.item.shape === 'bed') ||
        (b.item.name.toLowerCase().includes('nightstand') && a.item.shape === 'bed');
      if (gap >= (isNightstandAndBed ? 0 : 0.06)) continue;

      // Move the smaller/lighter piece rather than displacing the primary bed/sofa when overlapping
      const aArea = a.item.widthM * a.item.depthM;
      const bArea = b.item.widthM * b.item.depthM;
      const mover = aArea <= bArea ? a.item : b.item;
      const anchor = mover.id === a.item.id ? b.item : a.item;
      if (suggestedItemIds.has(mover.id)) continue;

      const best = findBestPlacementCandidate(mover, items, dimensions, openings, movement, {
        requireDoorClearance: true,
        minScoreDelta: 1,
        preferCategory: 'movement',
      });
      if (best) {
        const label = formatImpactLabel(best.before, best.after, 'movement', '+6 Movement')!;
        suggestions.push({
          id: `sug-overlap-${mover.id}`,
          title: `Separate ${mover.name} from ${anchor.name}`,
          description: `Eliminate overlap around ${anchor.name} to open a clean walkthrough clearance.`,
          targetItemId: mover.id,
          proposedX: best.x,
          proposedY: best.y,
          proposedRotation: best.rotation,
          impactLabel: label,
          category: 'movement',
        });
        suggestedItemIds.add(mover.id);
      }
    }
  }

  // 2. Door swing clearance across all 4 walls (only when a verified collision-free better spot exists)
  if (doors.length > 0) {
    for (const item of items) {
      if (suggestedItemIds.has(item.id)) continue;
      const box = getBoundingBox(item);
      const dist = minDistanceToDoors(box, doors, dimensions);
      if (dist < DOOR_SWING_RADIUS_M + 0.08) {
        const anchorPoints: Array<{ x: number; y: number }> = [];
        for (const door of doors) {
          const dc = getOpeningCenter(door, dimensions);
          const inset = DOOR_CLEARANCE_M + 0.35;
          if (door.wall === 'bottom') {
            anchorPoints.push({ x: item.x, y: dc.y - inset - box.effD / 2 });
            anchorPoints.push({ x: dc.x < dimensions.widthM / 2 ? dc.x + 1.2 + box.effW / 2 : dc.x - 1.2 - box.effW / 2, y: item.y });
          } else if (door.wall === 'top') {
            anchorPoints.push({ x: item.x, y: inset + box.effD / 2 });
            anchorPoints.push({ x: dc.x < dimensions.widthM / 2 ? dc.x + 1.2 + box.effW / 2 : dc.x - 1.2 - box.effW / 2, y: item.y });
          } else if (door.wall === 'left') {
            anchorPoints.push({ x: inset + box.effW / 2, y: item.y });
            anchorPoints.push({ x: item.x, y: dc.y < dimensions.lengthM / 2 ? dc.y + 1.2 + box.effD / 2 : dc.y - 1.2 - box.effD / 2 });
          } else {
            anchorPoints.push({ x: dimensions.widthM - inset - box.effW / 2, y: item.y });
            anchorPoints.push({ x: item.x, y: dc.y < dimensions.lengthM / 2 ? dc.y + 1.2 + box.effD / 2 : dc.y - 1.2 - box.effD / 2 });
          }
        }
        const best = findBestPlacementCandidate(item, items, dimensions, openings, movement, {
          anchorPoints,
          requireDoorClearance: true,
          minScoreDelta: 1,
          preferCategory: 'movement',
        });
        if (best) {
          const label = formatImpactLabel(best.before, best.after, 'movement', '+5 Movement')!;
          suggestions.push({
            id: `sug-door-${item.id}`,
            title: `Clear ${item.name} from entry arc`,
            description: `Reposition ${item.name} outside the 85 cm doorway swing while keeping neighboring pieces clear.`,
            targetItemId: item.id,
            proposedX: best.x,
            proposedY: best.y,
            proposedRotation: best.rotation,
            impactLabel: label,
            category: 'movement',
          });
          suggestedItemIds.add(item.id);
          break;
        }
      }
    }
  }

  // 3. Tall storage glazing blockage across all 4 walls
  for (const item of items) {
    if (suggestedItemIds.has(item.id)) continue;
    const blockingWin = isTallBlockingWindow(item, getBoundingBox(item), windows, dimensions);
    if (!blockingWin) continue;
    const best = findBestPlacementCandidate(item, items, dimensions, openings, movement, {
      requireDoorClearance: true,
      requireWindowClear: true,
      minScoreDelta: 1,
      preferCategory: 'light',
    });
    if (best) {
      const label = formatImpactLabel(best.before, best.after, 'light', '+6 Light')!;
      suggestions.push({
        id: `sug-light-${item.id}`,
        title: `Shift ${item.name} off ${blockingWin.label ?? 'window'} wall`,
        description: `Moving tall storage clear of glazing maximizes natural daylight across the room.`,
        targetItemId: item.id,
        proposedX: best.x,
        proposedY: best.y,
        proposedRotation: best.rotation,
        impactLabel: label,
        category: 'light',
      });
      suggestedItemIds.add(item.id);
    }
  }

  // 4. Functional Interior Pairing: center Coffee Table cleanly in front of Sofa
  const sofa = items.find((i) => i.shape === 'sofa');
  const coffee = items.find((i) => i.shape === 'coffee-table');
  if (sofa && coffee && !suggestedItemIds.has(coffee.id)) {
    const sofaBox = getBoundingBox(sofa);
    const rad = (sofa.rotation * Math.PI) / 180;
    const forwardDist = sofaBox.effD / 2 + coffee.depthM / 2 + 0.42;
    const targetX = sofa.x - Math.sin(rad) * forwardDist;
    const targetY = sofa.y + Math.cos(rad) * forwardDist;
    const distOff = Math.hypot(coffee.x - targetX, coffee.y - targetY);
    if (distOff > 0.55) {
      const pairSug = validateProposedSuggestion(
        {
          id: `sug-pair-coffee-${coffee.id}`,
          title: `Align ${coffee.name} with ${sofa.name}`,
          description: `Center the coffee table 42 cm in front of the sofa for natural reach and cleaner flow.`,
          targetItemId: coffee.id,
          proposedX: targetX,
          proposedY: targetY,
          proposedRotation: sofa.rotation % 180,
          impactLabel: '+3 Flow',
          category: 'space',
        },
        items,
        dimensions,
        openings,
        movement,
        { allowZeroDelta: true, fallbackLabel: '+Align' }
      );
      if (pairSug) {
        suggestions.push(pairSug);
        suggestedItemIds.add(coffee.id);
      }
    }
  }

  // 5. Verified Style-Specific Suggestion (symmetry / daylight plant / loft / calm alignment)
  if (movement) {
    const rawStyleSug = generateStyleSpecificSuggestion(items, dimensions, openings, movement);
    if (rawStyleSug && !suggestedItemIds.has(rawStyleSug.targetItemId)) {
      const verifiedStyle = validateProposedSuggestion(
        rawStyleSug,
        items,
        dimensions,
        openings,
        movement,
        { allowZeroDelta: true, fallbackLabel: rawStyleSug.impactLabel }
      );
      if (verifiedStyle) {
        suggestions.push(verifiedStyle);
        suggestedItemIds.add(verifiedStyle.targetItemId);
      }
    }
  }

  // 6. Perimeter wall margin check (only if score genuinely improves)
  for (const item of items) {
    if (suggestedItemIds.has(item.id)) continue;
    const box = getBoundingBox(item);
    if (!isBoxInsideRoom(box, dimensions, WALL_MARGIN_M)) {
      const nx = Math.max(box.effW / 2 + 0.14, Math.min(dimensions.widthM - box.effW / 2 - 0.14, item.x));
      const ny = Math.max(box.effD / 2 + 0.14, Math.min(dimensions.lengthM - box.effD / 2 - 0.14, item.y));
      const marginSug = validateProposedSuggestion(
        {
          id: `sug-margin-${item.id}`,
          title: `Give ${item.name} perimeter clearance`,
          description: `Pull ${item.name} slightly inside walls so trim and doors operate freely.`,
          targetItemId: item.id,
          proposedX: nx,
          proposedY: ny,
          proposedRotation: item.rotation,
          impactLabel: '+4 Space',
          category: 'space',
        },
        items,
        dimensions,
        openings,
        movement,
        { allowZeroDelta: false }
      );
      if (marginSug) {
        suggestions.push(marginSug);
        suggestedItemIds.add(item.id);
        break;
      }
    }
  }

  // If organic style has a stiff 0° accent chair (only when score doesn't drop and organicAngleDeg > 0)
  if (
    suggestions.length < 2 &&
    (movement?.spatialProfile.organicAngleDeg ?? 0) > 0 &&
    baseMetrics.total < 96
  ) {
    const chair = items.find(
      (i) => i.shape === 'chair' && i.rotation === 0 && !suggestedItemIds.has(i.id)
    );
    if (chair) {
      const targetAngle = movement!.spatialProfile.organicAngleDeg;
      const chairSug = validateProposedSuggestion(
        {
          id: `sug-angle-${chair.id}`,
          title: `Angle ${chair.name} ${targetAngle}° inward`,
          description: `Opening the accent chair toward the center softens circulation for ${movement!.name}.`,
          targetItemId: chair.id,
          proposedX: chair.x,
          proposedY: chair.y,
          proposedRotation: targetAngle,
          impactLabel: `+${Math.max(1, targetAngle >= 15 ? 2 : 1)} Flow`,
          category: 'space',
        },
        items,
        dimensions,
        openings,
        movement,
        { allowZeroDelta: true, fallbackLabel: `+${movement!.name}` }
      );
      if (chairSug) suggestions.push(chairSug);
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
        } else if (win.wall === 'right' && dimensions.widthM - (next.x + box.effW / 2) < WINDOW_PROXIMITY_M + 0.1) {
          next.x = Math.max(minX, dimensions.widthM - WINDOW_PROXIMITY_M - box.effW / 2 - 0.2);
        } else if (win.wall === 'top' && next.y - box.effD / 2 < WINDOW_PROXIMITY_M + 0.1) {
          next.y = Math.min(maxY, WINDOW_PROXIMITY_M + box.effD / 2 + 0.2);
        } else if (win.wall === 'bottom' && dimensions.lengthM - (next.y + box.effD / 2) < WINDOW_PROXIMITY_M + 0.1) {
          next.y = Math.max(minY, dimensions.lengthM - WINDOW_PROXIMITY_M - box.effD / 2 - 0.2);
        }
      }
    }

    // Separate overlapping furniture pieces gently using rotated effective bounds
    let attempts = 0;
    while (
      attempts < 24 &&
      adjusted.some((other) => {
        const otherBox = getBoundingBox(other);
        const nextBox = getBoundingBox(next);
        return boxesGap(nextBox, otherBox) < 0.12;
      })
    ) {
      attempts++;
      const theta = attempts * 0.9;
      next.x = Math.min(maxX, Math.max(minX, next.x + Math.cos(theta) * (0.3 + attempts * 0.12)));
      next.y = Math.min(maxY, Math.max(minY, next.y + Math.sin(theta) * (0.3 + attempts * 0.12)));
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
