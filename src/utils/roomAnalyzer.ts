import type {
  ArchitecturalColumn,
  PlacedFurnitureItem,
  RoomAnalysisReport,
  RoomDimensions,
  RoomOpening,
  RoomType,
  UtilityPoint,
  WallSide,
} from '../types/roomfit';

function wallToAzimuth(wall: WallSide, orientation: 'N' | 'S' | 'E' | 'W'): number {
  const base: Record<WallSide, number> = { top: 0, right: 90, bottom: 180, left: 270 };
  const orientShift: Record<'N' | 'S' | 'E' | 'W', number> = { N: 0, E: 90, S: 180, W: 270 };
  return (base[wall] + orientShift[orientation]) % 360;
}

export function computePolygonAreaM2(poly?: Array<{ x: number; y: number }>, fallbackW = 4, fallbackL = 4): number {
  if (!poly || poly.length < 3) {
    return Number((fallbackW * fallbackL).toFixed(2));
  }
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Number(Math.abs(sum * 0.5).toFixed(2));
}

export function computePolygonPerimeterM(poly?: Array<{ x: number; y: number }>, fallbackW = 4, fallbackL = 4): number {
  if (!poly || poly.length < 3) {
    return Number((2 * (fallbackW + fallbackL)).toFixed(2));
  }
  let p = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    p += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return Number(p.toFixed(2));
}

export function inferRoomTypeFromState(
  items: Pick<PlacedFurnitureItem, 'shape' | 'name' | 'roomType'>[],
  dimensions: RoomDimensions,
  explicit?: RoomType,
): RoomType {
  if (explicit) return explicit;
  const typed = items.find((i) => i.roomType)?.roomType;
  if (typed) return typed;

  const hasBed = items.some((i) => i.shape === 'bed');
  const hasSofa = items.some((i) => i.shape === 'sofa');
  const hasKitchen = items.some((i) => i.shape === 'kitchen');
  const hasDining = items.some((i) => i.shape === 'dining-table');
  const hasDesk = items.some((i) => i.shape === 'desk');
  const hasVanity = items.some((i) => i.shape === 'vanity');

  if (hasBed && hasSofa) return 'studio';
  if (hasBed && hasKitchen) return 'studio';
  if (hasBed) return 'bedroom';
  if (hasKitchen && !hasSofa) return 'kitchen';
  if (hasDining && !hasSofa && !hasBed) return 'dining';
  if (hasDesk && !hasSofa && !hasBed) return 'study';
  if (hasVanity && !hasSofa && !hasBed) return 'vanity-dressing';
  if (hasSofa) return 'living';
  const area = dimensions.widthM * dimensions.lengthM;
  return area >= 18 ? 'living' : 'bedroom';
}

export function computeDoorClearZone(
  op: RoomOpening,
  dims: RoomDimensions,
): { id: string; x1: number; y1: number; x2: number; y2: number; swingDirection: string } {
  const swing = op.swingDirection ?? 'inward';
  const depth = swing === 'sliding' ? 0.35 : swing === 'outward' ? 0.55 : Math.max(0.85, op.widthM * 0.95);
  const w = op.widthM;
  if (op.wall === 'top') {
    return { id: op.id, x1: op.offsetM, y1: 0, x2: op.offsetM + w, y2: depth, swingDirection: swing };
  }
  if (op.wall === 'bottom') {
    return {
      id: op.id,
      x1: op.offsetM,
      y1: Math.max(0, dims.lengthM - depth),
      x2: op.offsetM + w,
      y2: dims.lengthM,
      swingDirection: swing,
    };
  }
  if (op.wall === 'left') {
    return { id: op.id, x1: 0, y1: op.offsetM, x2: depth, y2: op.offsetM + w, swingDirection: swing };
  }
  return {
    id: op.id,
    x1: Math.max(0, dims.widthM - depth),
    y1: op.offsetM,
    x2: dims.widthM,
    y2: op.offsetM + w,
    swingDirection: swing,
  };
}

/**
 * Structured digital room model builder (Section 2).
 * Uses measured/polygon dimensions as source of truth and explicitly flags
 * uncalibrated photo uploads requiring user dimension confirmation.
 */
export function analyzeRoom(params: {
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  items: PlacedFurnitureItem[];
  roomType?: RoomType;
  occupants?: number;
  budgetInr?: number;
  sourceKind?: 'sample' | 'upload';
}): RoomAnalysisReport {
  const { dimensions, openings, items, sourceKind } = params;
  const poly = dimensions.polygon;
  const floorAreaM2 = computePolygonAreaM2(poly, dimensions.widthM, dimensions.lengthM);
  const floorAreaSqFt = Number((floorAreaM2 * 10.7639).toFixed(1));
  const perimeterM = computePolygonPerimeterM(poly, dimensions.widthM, dimensions.lengthM);
  const shortSide = Math.max(0.5, Math.min(dimensions.widthM, dimensions.lengthM));
  const longSide = Math.max(dimensions.widthM, dimensions.lengthM);
  const aspectRatio = Number((longSide / shortSide).toFixed(2));
  const ceilingHeightM = Number((dimensions.heightM || 2.85).toFixed(2));
  const orientation = dimensions.orientation ?? 'N';
  const roomType = inferRoomTypeFromState(items, dimensions, params.roomType);

  const doors = openings.filter((o) => o.kind === 'door');
  const windows = openings.filter((o) => o.kind === 'window');
  const daylightVectors = windows.map((w) => ({
    wall: w.wall,
    azimuthDeg: wallToAzimuth(w.wall, orientation),
    spanM: w.widthM,
  }));
  const doorClearZones = doors.map((d) => computeDoorClearZone(d, dimensions));
  const columns: ArchitecturalColumn[] = dimensions.columns ?? [];
  const electricalPoints: UtilityPoint[] = dimensions.electricalPoints ?? [];
  const lockedItemIds = items.filter((i) => i.locked).map((i) => i.id);

  const missingCriticalFields: string[] = [];
  if (dimensions.widthM <= 0 || dimensions.lengthM <= 0) {
    missingCriticalFields.push('Room length and width in meters/feet');
  }
  if (!dimensions.heightM || dimensions.heightM <= 0) {
    missingCriticalFields.push('Ceiling height');
  }
  if (doors.length === 0) {
    missingCriticalFields.push('At least one entry door location and swing direction');
  }

  const uncalibrated =
    Boolean(dimensions.uncalibratedSource) || (sourceKind === 'upload' && !dimensions.dimensionsConfirmed);
  if (uncalibrated) {
    missingCriticalFields.push('Verified metric calibration (single uncalibrated photo needs user confirmation)');
  }

  const advisoryNotes: string[] = [];
  if (floorAreaM2 < 8.5) {
    advisoryNotes.push(
      `Compact ${floorAreaM2} m² (${floorAreaSqFt} sq ft) room: prioritize space-saving furniture and clear ${doors.length > 0 ? 'door swing' : 'entry'} paths.`,
    );
  }
  if (aspectRatio >= 1.85) {
    advisoryNotes.push(`Elongated ${aspectRatio}:1 room proportions benefit from dual functional zones or centered runners.`);
  }
  if (doors.length > 1) {
    advisoryNotes.push(`${doors.length} doorways create a primary diagonal corridor; keep 900 mm clearance clear of solid mass.`);
  }
  if (windows.length === 0) {
    advisoryNotes.push('No natural window detected; rely on layered 2700K–3000K task and ambient lighting.');
  }
  if (columns.length > 0) {
    advisoryNotes.push(`${columns.length} structural column(s) treated as hard obstacle boundaries.`);
  }

  return {
    roomType,
    floorAreaM2,
    floorAreaSqFt,
    perimeterM,
    aspectRatio,
    ceilingHeightM,
    shapePreset: dimensions.shapePreset ?? 'rectangle',
    doorCount: doors.length,
    windowCount: windows.length,
    daylightVectors,
    doorClearZones,
    columns,
    electricalPoints,
    existingItemCount: items.length,
    lockedItemIds,
    occupants: params.occupants ?? dimensions.occupants ?? 2,
    budgetInr: params.budgetInr ?? dimensions.budgetInr,
    orientation,
    requiresDimensionConfirmation: uncalibrated || missingCriticalFields.length > 0,
    missingCriticalFields,
    advisoryNotes,
  };
}
