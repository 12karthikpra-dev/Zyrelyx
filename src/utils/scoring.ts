import { AISuggestion, DesignMovement, LayoutMetrics, PlacedFurnitureItem, RoomDimensions, RoomOpening } from '../types/roomfit';

function getBoundingBox(item: PlacedFurnitureItem) {
  const rad = (item.rotation * Math.PI) / 180;
  const w = item.widthCm / 100;
  const d = item.depthCm / 100;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const effW = w * cos + d * sin;
  const effD = w * sin + d * cos;
  return {
    minX: item.x - effW / 2,
    maxX: item.x + effW / 2,
    minY: item.y - effD / 2,
    maxY: item.y + effD / 2,
    area: w * d,
  };
}

export function computeLayoutMetrics(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movementBias?: DesignMovement['metricBias']
): LayoutMetrics {
  if (items.length === 0) {
    return { movement: 98, light: 98, space: 98, total: 98 };
  }

  const roomArea = Math.max(1, dimensions.width * dimensions.length);
  const boxes = items.map(getBoundingBox);

  // 1. Space score: furniture footprint density + out-of-bounds penalty
  const usedArea = boxes.reduce((acc, b) => acc + b.area, 0);
  const ratio = usedArea / roomArea;
  // Optimal furniture coverage is around 24%-38%
  let space = 95 - Math.abs(ratio - 0.3) * 85;
  for (const b of boxes) {
    if (b.minX < 0.08 || b.maxX > dimensions.width - 0.08 || b.minY < 0.08 || b.maxY > dimensions.length - 0.08) {
      space -= 9;
    }
  }

  // 2. Movement score: overlap checks + entry door clearance + central walkway
  let movement = 94;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const overlapY = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
      if (overlapX > -0.15 && overlapY > -0.15) {
        movement -= overlapX > 0 && overlapY > 0 ? 14 : 4;
      }
    }
  }

  const door = openings.find((o) => o.type === 'door');
  if (door) {
    const doorX = door.offsetRatio * dimensions.width;
    const doorY = door.wall === 'bottom' ? dimensions.length - 0.45 : 0.45;
    for (const b of boxes) {
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const dist = Math.hypot(cx - doorX, cy - doorY);
      if (dist < 1.0) {
        movement -= 10;
      }
    }
  }

  // 3. Light score: proximity & blockage near top window wall
  let light = 92;
  const win = openings.find((o) => o.type === 'window');
  if (win) {
    const winX = win.offsetRatio * dimensions.width;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const b = boxes[i];
      const isTall = item.category === 'Storage' || item.variant === 'shelf';
      if (b.minY < 0.65 && Math.abs(item.x - winX) < win.widthM * 0.6) {
        light -= isTall ? 14 : 4;
      }
    }
  }

  const clamp = (v: number) => Math.max(45, Math.min(99, Math.round(v)));
  const m = clamp(movement + (movementBias?.movement ?? 0));
  const l = clamp(light + (movementBias?.light ?? 0));
  const s = clamp(space + (movementBias?.space ?? 0));
  const total = Math.round((m + l + s) / 3);

  return { movement: m, light: l, space: s, total };
}

export function generateAISuggestions(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  appliedIds: string[]
): AISuggestion[] {
  const suggestions: AISuggestion[] = [];

  const sofa = items.find((i) => i.variant === 'sofa' || i.variant === 'bed');
  if (sofa && !appliedIds.includes('sug-window-gap') && sofa.y < 1.35) {
    suggestions.push({
      id: 'sug-window-gap',
      text: `Move ${sofa.name.toLowerCase()} 30 cm from the window to improve light.`,
      deltaLabel: '+5 Light score',
      targetItemId: sofa.id,
      applyMove: { dx: 0, dy: 0.3, dRot: 0 },
    });
  } else if (sofa && !appliedIds.includes('sug-window-gap')) {
    suggestions.push({
      id: 'sug-window-gap',
      text: `Center ${sofa.name.toLowerCase()} along the main axis for balanced sightlines.`,
      deltaLabel: '+4 Space score',
      targetItemId: sofa.id,
      applyMove: { dx: Number(((dimensions.width * 0.45 - sofa.x) * 0.5).toFixed(2)), dy: 0, dRot: 0 },
    });
  }

  const chair = items.find((i) => i.variant === 'chair');
  if (chair && !appliedIds.includes('sug-chair-angle')) {
    suggestions.push({
      id: 'sug-chair-angle',
      text: `Rotate ${chair.name.toLowerCase()} 15° toward the coffee table for better flow.`,
      deltaLabel: '+3 Movement score',
      targetItemId: chair.id,
      applyMove: { dx: -0.1, dy: 0, dRot: 15 },
    });
  }

  const shelf = items.find((i) => i.variant === 'shelf');
  if (shelf && !appliedIds.includes('sug-wall-tuck')) {
    suggestions.push({
      id: 'sug-wall-tuck',
      text: `Align ${shelf.name.toLowerCase()} closer to the perimeter wall to widen the walkway.`,
      deltaLabel: '+3 Space score',
      targetItemId: shelf.id,
      applyMove: {
        dx: shelf.x < dimensions.width / 2 ? -0.15 : 0.15,
        dy: 0,
        dRot: 0,
      },
    });
  }

  suggestions.push({
    id: 'sug-door-clearance',
    text: 'Keep 85 cm clearance along the entry door swing.',
    deltaLabel: 'Verified clearance',
    verifiedOnly: true,
  });

  return suggestions;
}

export function reoptimizeItems(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions
): PlacedFurnitureItem[] {
  return items.map((item) => {
    const margin = 0.55;
    let nextX = Math.min(Math.max(item.x, margin), dimensions.width - margin);
    let nextY = Math.min(Math.max(item.y, margin), dimensions.length - margin);
    // Keep tall shelves away from top window center
    if (item.variant === 'shelf' && nextY < 1.0 && Math.abs(nextX - dimensions.width / 2) < 1.1) {
      nextX = dimensions.width - 0.5;
      nextY = Math.min(dimensions.length - 0.7, 1.4);
    }
    // Snap rotation to nearest 15°
    const snappedRot = Math.round(item.rotation / 15) * 15;
    return {
      ...item,
      x: Number(nextX.toFixed(2)),
      y: Number(nextY.toFixed(2)),
      rotation: ((snappedRot % 360) + 360) % 360,
    };
  });
}
