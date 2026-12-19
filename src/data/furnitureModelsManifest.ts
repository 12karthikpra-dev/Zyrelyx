import { FURNITURE_REFERENCES } from './furnitureReferences';
import type { FurnitureShape } from '../types/roomfit';

export interface FurnitureModelManifestEntry {
  id: string;
  name: string;
  referenceImage: string;
  category: string;
  modelUrl: string;
  proceduralFallback: boolean;
  shape: string;
  furnitureShape: FurnitureShape;
  widthM: number;
  depthM: number;
  heightM: number;
  material: string;
  color: string;
  orientation: 'front-open' | 'wall-back' | 'centered';
  designMovement: string[];
  collisionGeometry: {
    type: 'box' | 'l-shape' | 'cylinder';
    widthM: number;
    depthM: number;
    heightM: number;
    clearanceFrontM: number;
  };
  placementRule: string;
}

function classifyShapeLabel(shape: FurnitureShape, variantTag: string, name: string): string {
  const v = `${variantTag} ${name}`.toLowerCase();
  if (shape === 'sofa') {
    if (v.includes('sectional') || v.includes('l-shape')) return 'L-shaped';
    if (v.includes('curved') || v.includes('boucle')) return 'curved';
    return '3-seat-linear';
  }
  if (shape === 'coffee-table' || shape === 'dining-table' || shape === 'table') {
    if (v.includes('round') || v.includes('drum')) return 'round';
    if (v.includes('oval') || v.includes('surfboard')) return 'oval';
    if (v.includes('nested')) return 'nested';
    return 'rectangular';
  }
  if (shape === 'bed') {
    if (v.includes('four-poster')) return 'four-poster';
    if (v.includes('arch')) return 'arched-headboard';
    return 'platform-bed';
  }
  return variantTag || shape;
}

function getPlacementRule(shape: FurnitureShape): {
  orientation: 'front-open' | 'wall-back' | 'centered';
  clearanceFrontM: number;
  rule: string;
} {
  switch (shape) {
    case 'sofa':
      return { orientation: 'front-open', clearanceFrontM: 0.45, rule: 'Face TV or focal table; maintain >= 0.90m main walkway.' };
    case 'bed':
      return { orientation: 'wall-back', clearanceFrontM: 0.75, rule: 'Anchor headboard flush to solid wall; preserve >= 0.60m side access.' };
    case 'wardrobe':
      return { orientation: 'wall-back', clearanceFrontM: 0.90, rule: 'Anchor against solid wall away from windows; reserve >= 0.90m door swing.' };
    case 'desk':
    case 'vanity':
      return { orientation: 'wall-back', clearanceFrontM: 0.80, rule: 'Orient perpendicular to window to cut screen glare with >= 0.75m chair space.' };
    case 'dining-table':
      return { orientation: 'centered', clearanceFrontM: 0.85, rule: 'Maintain >= 0.80m chair pull-back clearance on seating sides.' };
    case 'coffee-table':
      return { orientation: 'centered', clearanceFrontM: 0.35, rule: 'Position 0.35-0.45m in front of primary sofa cushion.' };
    case 'kitchen':
      return { orientation: 'wall-back', clearanceFrontM: 1.00, rule: 'Reserve >= 1.0m work aisle across sink, cooktop, and fridge triangle.' };
    case 'shelf':
      return { orientation: 'wall-back', clearanceFrontM: 0.60, rule: 'Keep tall shelving on solid walls clear of daylight glazing.' };
    default:
      return { orientation: 'centered', clearanceFrontM: 0.50, rule: 'Preserve clear perimeter walking paths.' };
  }
}

export const FURNITURE_MODELS_MANIFEST: FurnitureModelManifestEntry[] = FURNITURE_REFERENCES.map((ref) => {
  const rule = getPlacementRule(ref.shape);
  const shapeLabel = classifyShapeLabel(ref.shape, ref.variantTag, ref.name);
  const folder =
    ref.shape === 'sofa'
      ? 'sofas'
      : ref.shape === 'bed' || ref.shape === 'nightstand'
        ? 'beds'
        : ref.shape === 'wardrobe'
          ? 'wardrobes'
          : ref.shape === 'kitchen'
            ? 'kitchens'
            : 'tables';

  return {
    id: ref.id,
    name: ref.name,
    referenceImage: ref.imageUrl,
    category: ref.category,
    modelUrl: ref.modelUrl ?? `/models/${folder}/${ref.id}.glb`,
    proceduralFallback: !ref.modelUrl,
    shape: shapeLabel,
    furnitureShape: ref.shape,
    widthM: ref.widthM,
    depthM: ref.depthM,
    heightM: ref.heightM,
    material: ref.finishSlots?.primary.material ?? ref.materialNote,
    color: ref.finishColors.primary,
    orientation: rule.orientation,
    designMovement: ref.styleIds,
    collisionGeometry: {
      type:
        shapeLabel === 'L-shaped'
          ? 'l-shape'
          : shapeLabel === 'round'
            ? 'cylinder'
            : 'box',
      widthM: ref.widthM,
      depthM: ref.depthM,
      heightM: ref.heightM,
      clearanceFrontM: rule.clearanceFrontM,
    },
    placementRule: rule.rule,
  };
});

export function getManifestEntryById(id?: string): FurnitureModelManifestEntry | undefined {
  if (!id) return undefined;
  return FURNITURE_MODELS_MANIFEST.find((m) => m.id === id);
}
