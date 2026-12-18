import type { PlacedFurnitureItem, RoomDimensions, RoomOpening, RoomShapePreset } from '../types/roomfit';

export const ROOM_SHAPE_PRESETS: Array<{ id: RoomShapePreset; label: string; description: string }> = [
  { id: 'rectangle', label: 'Rectangle', description: 'Balanced 4-wall layout' },
  { id: 'l-left', label: 'L-Shape Left', description: 'Notched upper-right bay' },
  { id: 'l-right', label: 'L-Shape Right', description: 'Notched upper-left bay' },
  { id: 'bay-studio', label: 'Bay Studio', description: 'Chamfered sunlit bay wall' },
  { id: 't-alcove', label: 'T-Alcove', description: 'Recessed entry & dining wing' },
];

/**
 * Generates clockwise room polygon vertices in meters inside [0..widthM] x [0..lengthM].
 * Returns undefined for standard rectangles so rectangular rooms use the fast 4-wall solver.
 */
export function buildRoomPolygon(
  widthM: number,
  lengthM: number,
  preset: RoomShapePreset,
): Array<{ x: number; y: number }> | undefined {
  const w = Number(widthM.toFixed(2));
  const l = Number(lengthM.toFixed(2));
  const r = (n: number) => Number(n.toFixed(2));

  switch (preset) {
    case 'l-left':
      return [
        { x: 0, y: 0 },
        { x: r(w * 0.58), y: 0 },
        { x: r(w * 0.58), y: r(l * 0.42) },
        { x: w, y: r(l * 0.42) },
        { x: w, y: l },
        { x: 0, y: l },
      ];
    case 'l-right':
      return [
        { x: r(w * 0.42), y: 0 },
        { x: w, y: 0 },
        { x: w, y: l },
        { x: 0, y: l },
        { x: 0, y: r(l * 0.42) },
        { x: r(w * 0.42), y: r(l * 0.42) },
      ];
    case 'bay-studio':
      return [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: r(l * 0.72) },
        { x: r(w * 0.76), y: l },
        { x: r(w * 0.24), y: l },
        { x: 0, y: r(l * 0.72) },
      ];
    case 't-alcove':
      return [
        { x: r(w * 0.18), y: 0 },
        { x: r(w * 0.82), y: 0 },
        { x: r(w * 0.82), y: r(l * 0.34) },
        { x: w, y: r(l * 0.34) },
        { x: w, y: l },
        { x: 0, y: l },
        { x: 0, y: r(l * 0.34) },
        { x: r(w * 0.18), y: r(l * 0.34) },
      ];
    default:
      return undefined;
  }
}

export function pointInRoomPolygon(
  x: number,
  y: number,
  poly?: Array<{ x: number; y: number }>,
): boolean {
  if (!poly || poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function clampOpeningsToDimensions(
  openings: RoomOpening[],
  dims: RoomDimensions,
): RoomOpening[] {
  return openings.map((op) => {
    const span = op.wall === 'top' || op.wall === 'bottom' ? dims.widthM : dims.lengthM;
    const maxStart = Math.max(0.1, span - op.widthM - 0.1);
    return {
      ...op,
      offsetM: Number(Math.max(0.1, Math.min(maxStart, op.offsetM)).toFixed(2)),
    };
  });
}

export function clampItemsToReshapedRoom(
  items: PlacedFurnitureItem[],
  dims: RoomDimensions,
): PlacedFurnitureItem[] {
  const poly = dims.polygon;
  const safeAnchor = {
    x: poly && poly.length >= 3 ? dims.widthM * 0.5 : dims.widthM * 0.5,
    y: poly && poly.length >= 3 ? dims.lengthM * 0.68 : dims.lengthM * 0.5,
  };
  return items.map((it) => {
    const hw = Math.min(dims.widthM * 0.45, it.widthM / 2 + 0.12);
    const hd = Math.min(dims.lengthM * 0.45, it.depthM / 2 + 0.12);
    let nx = Math.max(hw, Math.min(dims.widthM - hw, it.x));
    let ny = Math.max(hd, Math.min(dims.lengthM - hd, it.y));
    if (poly && poly.length >= 3 && !pointInRoomPolygon(nx, ny, poly)) {
      // Slide inward toward the guaranteed lower-central floor bay
      for (let t = 0.15; t <= 1.0; t += 0.15) {
        const px = nx + (safeAnchor.x - nx) * t;
        const py = ny + (safeAnchor.y - ny) * t;
        if (pointInRoomPolygon(px, py, poly)) {
          nx = px;
          ny = py;
          break;
        }
      }
    }
    return {
      ...it,
      x: Number(nx.toFixed(2)),
      y: Number(ny.toFixed(2)),
    };
  });
}
