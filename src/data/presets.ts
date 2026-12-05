import { getDefaultReferenceFor } from './furnitureReferences';
import type {
  DesignMovement,
  DetectedItem,
  FurnitureCatalogItem,
  LayoutOption,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
  RoomType,
  RoomZone,
  SamplePreset,
} from '../types/roomfit';
import { computeLayoutMetrics } from '../utils/scoring';
import { adaptItemsToStyleGrammar } from '../utils/styleIntelligence';

export const FURNITURE_CATALOG: FurnitureCatalogItem[] = [
  {
    id: 'sofa-3',
    name: '3-Seat Sofa',
    category: 'Seating',
    widthM: 2.1,
    depthM: 0.9,
    heightM: 0.82,
    shape: 'sofa',
    colorRole: 'primary',
    referenceGroup: 'Sofa',
    defaultReferenceId: 'sofa-11-scandi-oak-linen',
    referenceImageUrl: '/furniture-refs/sofa-11-scandi-oak-linen.jpg',
    variantTag: 'scandi',
  },
  {
    id: 'lounge-chair',
    name: 'Lounge Chair',
    category: 'Seating',
    widthM: 0.82,
    depthM: 0.82,
    heightM: 0.78,
    shape: 'chair',
    colorRole: 'secondary',
  },
  {
    id: 'dining-chair',
    name: 'Dining Chair',
    category: 'Seating',
    widthM: 0.52,
    depthM: 0.54,
    heightM: 0.82,
    shape: 'chair',
    colorRole: 'accent',
  },
  {
    id: 'coffee-table',
    name: 'Coffee Table',
    category: 'Tables',
    widthM: 1.24,
    depthM: 0.66,
    heightM: 0.4,
    shape: 'coffee-table',
    colorRole: 'wood',
    referenceGroup: 'Coffee Table',
    defaultReferenceId: 'coffee-14-walnut-fluted-oval',
    referenceImageUrl: '/furniture-refs/coffee-14-walnut-fluted-oval.jpg',
    variantTag: 'oval',
  },
  {
    id: 'dining-table',
    name: 'Dining Table Set',
    category: 'Tables',
    widthM: 1.85,
    depthM: 0.95,
    heightM: 0.76,
    shape: 'dining-table',
    colorRole: 'wood',
    referenceGroup: 'Dining Table',
    defaultReferenceId: 'dining-17-midcentury-teak',
    referenceImageUrl: '/furniture-refs/dining-17-midcentury-teak.jpg',
    variantTag: 'rectangular',
  },
  {
    id: 'oak-desk',
    name: 'Study Table / Desk',
    category: 'Tables',
    widthM: 1.4,
    depthM: 0.68,
    heightM: 0.75,
    shape: 'desk',
    colorRole: 'wood',
    referenceGroup: 'Study Table',
    defaultReferenceId: 'study-64-scandi-ash-trestle',
    referenceImageUrl: '/furniture-refs/study-64-scandi-ash-trestle.jpg',
    variantTag: 'minimal',
  },
  {
    id: 'vanity-table',
    name: 'Vanity & Mirror',
    category: 'Tables',
    widthM: 1.25,
    depthM: 0.5,
    heightM: 0.76,
    shape: 'vanity',
    colorRole: 'wood',
    referenceGroup: 'Vanity',
    defaultReferenceId: 'vanity-27-brass-halo-ring',
    referenceImageUrl: '/furniture-refs/vanity-27-brass-halo-ring.jpg',
    variantTag: 'ring-mirror',
  },
  {
    id: 'side-table',
    name: 'Bedside Nightstand',
    category: 'Beds',
    widthM: 0.5,
    depthM: 0.44,
    heightM: 0.58,
    shape: 'nightstand',
    colorRole: 'wood',
    referenceGroup: 'Bed Furniture',
    defaultReferenceId: 'nightstand-39-scandi-ash-fluted',
    referenceImageUrl: '/furniture-refs/nightstand-39-scandi-ash-fluted.jpg',
    variantTag: 'tapered',
  },
  {
    id: 'queen-bed',
    name: 'Queen Bed',
    category: 'Beds',
    widthM: 1.65,
    depthM: 2.08,
    heightM: 1.0,
    shape: 'bed',
    colorRole: 'primary',
    referenceGroup: 'Bed Furniture',
    defaultReferenceId: 'bed-03-japandi-rattan-panel',
    referenceImageUrl: '/furniture-refs/bed-03-japandi-rattan-panel.jpg',
    variantTag: 'cane-arch',
  },
  {
    id: 'single-daybed',
    name: 'Single Daybed',
    category: 'Beds',
    widthM: 1.0,
    depthM: 1.95,
    heightM: 0.75,
    shape: 'bed',
    colorRole: 'secondary',
    referenceGroup: 'Bed Furniture',
    defaultReferenceId: 'bed-37-coastal-white-niche',
    referenceImageUrl: '/furniture-refs/bed-37-coastal-white-niche.jpg',
    variantTag: 'classic',
  },
  {
    id: 'wardrobe',
    name: 'Wardrobe',
    category: 'Storage',
    widthM: 1.25,
    depthM: 0.6,
    heightM: 2.05,
    shape: 'wardrobe',
    colorRole: 'wood',
    referenceGroup: 'Wardrobe',
    defaultReferenceId: 'wardrobe-76-minimal-pill-cane',
    referenceImageUrl: '/furniture-refs/wardrobe-76-minimal-pill-cane.jpg',
    variantTag: 'cane',
  },
  {
    id: 'kitchen-island',
    name: 'Kitchen Counter / Island',
    category: 'Storage',
    widthM: 2.55,
    depthM: 0.95,
    heightM: 0.92,
    shape: 'kitchen',
    colorRole: 'wood',
    referenceGroup: 'Kitchen',
    defaultReferenceId: 'kitchen-74-boho-sage-butcher-island',
    referenceImageUrl: '/furniture-refs/kitchen-74-boho-sage-butcher-island.jpg',
    variantTag: 'island',
  },
  {
    id: 'bookshelf',
    name: 'Bookshelf',
    category: 'Storage',
    widthM: 1.1,
    depthM: 0.36,
    heightM: 1.85,
    shape: 'shelf',
    colorRole: 'wood',
  },
  {
    id: 'floor-plant',
    name: 'Floor Plant',
    category: 'Decor',
    widthM: 0.45,
    depthM: 0.45,
    heightM: 1.35,
    shape: 'plant',
    colorRole: 'secondary',
  },
  {
    id: 'floor-lamp',
    name: 'Floor Lamp',
    category: 'Decor',
    widthM: 0.38,
    depthM: 0.38,
    heightM: 1.65,
    shape: 'lamp',
    colorRole: 'accent',
  },
];

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'nordic-living',
    name: 'Nordic Living Room',
    subtitle: 'Bright living space with corner glazing',
    dimensions: { widthM: 4.8, lengthM: 3.9, heightM: 2.8 },
    openings: [
      { id: 'door-main', kind: 'door', wall: 'bottom', offsetM: 0.55, widthM: 0.9, label: 'Entry' },
      { id: 'win-1', kind: 'window', wall: 'left', offsetM: 0.9, widthM: 1.8, label: 'West Window' },
      { id: 'win-2', kind: 'window', wall: 'top', offsetM: 1.5, widthM: 1.6, label: 'North Window' },
    ],
    defaultMovementId: 'scandinavian-modern',
    detectedItems: [
      {
        id: 'det-1',
        catalogId: 'sofa-3',
        name: '3-Seat Sofa',
        category: 'Seating',
        widthM: 2.1,
        depthM: 0.9,
        heightM: 0.82,
        x: 2.85,
        y: 1.85,
        rotation: 0,
        included: true,
        confidence: 0.96,
      },
      {
        id: 'det-2',
        catalogId: 'coffee-table',
        name: 'Coffee Table',
        category: 'Tables',
        widthM: 1.2,
        depthM: 0.65,
        heightM: 0.42,
        x: 2.85,
        y: 2.75,
        rotation: 0,
        included: true,
        confidence: 0.93,
      },
      {
        id: 'det-3',
        catalogId: 'lounge-chair',
        name: 'Lounge Chair',
        category: 'Seating',
        widthM: 0.82,
        depthM: 0.82,
        heightM: 0.78,
        x: 1.3,
        y: 2.15,
        rotation: 30,
        included: true,
        confidence: 0.91,
      },
      {
        id: 'det-4',
        catalogId: 'bookshelf',
        name: 'Bookshelf',
        category: 'Storage',
        widthM: 1.1,
        depthM: 0.36,
        heightM: 1.85,
        x: 4.1,
        y: 0.55,
        rotation: 0,
        included: true,
        confidence: 0.89,
      },
      {
        id: 'det-5',
        catalogId: 'floor-plant',
        name: 'Floor Plant',
        category: 'Decor',
        widthM: 0.45,
        depthM: 0.45,
        heightM: 1.35,
        x: 0.75,
        y: 0.75,
        rotation: 0,
        included: true,
        confidence: 0.87,
      },
    ],
  },
  {
    id: 'primary-bedroom',
    name: 'Primary Bedroom',
    subtitle: 'Calm sleeping suite with morning light',
    dimensions: { widthM: 4.2, lengthM: 3.8, heightM: 2.7 },
    openings: [
      { id: 'door-bed', kind: 'door', wall: 'bottom', offsetM: 0.5, widthM: 0.85, label: 'Entry' },
      { id: 'win-bed', kind: 'window', wall: 'left', offsetM: 1.0, widthM: 1.6, label: 'Garden Window' },
    ],
    defaultMovementId: 'contemporary',
    detectedItems: [
      {
        id: 'bed-1',
        catalogId: 'queen-bed',
        name: 'Queen Bed',
        category: 'Beds',
        widthM: 1.6,
        depthM: 2.05,
        heightM: 0.95,
        x: 2.3,
        y: 1.35,
        rotation: 0,
        included: true,
        confidence: 0.97,
      },
      {
        id: 'bed-2',
        catalogId: 'side-table',
        name: 'Side Table',
        category: 'Tables',
        widthM: 0.5,
        depthM: 0.5,
        heightM: 0.55,
        x: 1.15,
        y: 0.7,
        rotation: 0,
        included: true,
        confidence: 0.9,
      },
      {
        id: 'bed-3',
        catalogId: 'wardrobe',
        name: 'Wardrobe',
        category: 'Storage',
        widthM: 1.2,
        depthM: 0.6,
        heightM: 2.05,
        x: 3.55,
        y: 2.75,
        rotation: 90,
        included: true,
        confidence: 0.92,
      },
      {
        id: 'bed-4',
        catalogId: 'floor-lamp',
        name: 'Floor Lamp',
        category: 'Decor',
        widthM: 0.38,
        depthM: 0.38,
        heightM: 1.65,
        x: 0.75,
        y: 2.9,
        rotation: 0,
        included: true,
        confidence: 0.86,
      },
    ],
  },
  {
    id: 'compact-studio',
    name: 'Compact Studio',
    subtitle: 'Multi-zone live/work apartment',
    dimensions: { widthM: 6.2, lengthM: 4.6, heightM: 2.9 },
    openings: [
      { id: 'door-studio', kind: 'door', wall: 'bottom', offsetM: 0.65, widthM: 0.9, label: 'Entry' },
      { id: 'win-studio-1', kind: 'window', wall: 'left', offsetM: 1.1, widthM: 2.0, label: 'Street Window' },
      { id: 'win-studio-2', kind: 'window', wall: 'top', offsetM: 2.2, widthM: 1.8, label: 'Courtyard Window' },
    ],
    defaultMovementId: 'mid-century-modern',
    detectedItems: [
      {
        id: 'stu-1',
        catalogId: 'sofa-3',
        name: '3-Seat Sofa',
        category: 'Seating',
        widthM: 2.1,
        depthM: 0.9,
        heightM: 0.82,
        x: 2.1,
        y: 2.4,
        rotation: 0,
        included: true,
        confidence: 0.95,
      },
      {
        id: 'stu-2',
        catalogId: 'coffee-table',
        name: 'Coffee Table',
        category: 'Tables',
        widthM: 1.2,
        depthM: 0.65,
        heightM: 0.42,
        x: 2.1,
        y: 3.35,
        rotation: 0,
        included: true,
        confidence: 0.92,
      },
      {
        id: 'stu-3',
        catalogId: 'single-daybed',
        name: 'Single Daybed',
        category: 'Beds',
        widthM: 1.0,
        depthM: 1.95,
        heightM: 0.75,
        x: 5.15,
        y: 1.45,
        rotation: 0,
        included: true,
        confidence: 0.91,
      },
      {
        id: 'stu-4',
        catalogId: 'oak-desk',
        name: 'Oak Desk',
        category: 'Tables',
        widthM: 1.4,
        depthM: 0.7,
        heightM: 0.75,
        x: 1.25,
        y: 0.85,
        rotation: 0,
        included: true,
        confidence: 0.94,
      },
      {
        id: 'stu-5',
        catalogId: 'bookshelf',
        name: 'Bookshelf',
        category: 'Storage',
        widthM: 1.1,
        depthM: 0.36,
        heightM: 1.85,
        x: 3.85,
        y: 0.55,
        rotation: 0,
        included: true,
        confidence: 0.88,
      },
      {
        id: 'stu-6',
        catalogId: 'floor-plant',
        name: 'Floor Plant',
        category: 'Decor',
        widthM: 0.45,
        depthM: 0.45,
        heightM: 1.35,
        x: 0.65,
        y: 3.85,
        rotation: 0,
        included: true,
        confidence: 0.85,
      },
    ],
  },
  {
    id: '3-room-apartment',
    name: '3-Room Residence',
    subtitle: 'Living + Bedroom + Kitchen (Edit separately or assemble house)',
    dimensions: { widthM: 5.4, lengthM: 4.4, heightM: 2.85 },
    defaultMovementId: 'scandinavian',
    openings: [
      { id: 'apt-door-1', kind: 'door', wall: 'bottom', offsetM: 0.9, widthM: 0.95 },
      { id: 'apt-win-1', kind: 'window', wall: 'top', offsetM: 1.4, widthM: 2.2 },
    ],
    detectedItems: [
      {
        id: 'apt-liv-1',
        catalogId: 'sofa-3',
        name: '3-Seat Sofa',
        category: 'Seating',
        widthM: 2.1,
        depthM: 0.9,
        heightM: 0.82,
        x: 2.6,
        y: 1.45,
        rotation: 0,
        included: true,
        confidence: 0.96,
      },
      {
        id: 'apt-liv-2',
        catalogId: 'coffee-table',
        name: 'Coffee Table',
        category: 'Tables',
        widthM: 1.24,
        depthM: 0.66,
        heightM: 0.4,
        x: 2.6,
        y: 2.45,
        rotation: 0,
        included: true,
        confidence: 0.94,
      },
      {
        id: 'apt-liv-3',
        catalogId: 'lounge-chair',
        name: 'Lounge Chair',
        category: 'Seating',
        widthM: 0.82,
        depthM: 0.82,
        heightM: 0.78,
        x: 4.35,
        y: 2.1,
        rotation: -35,
        included: true,
        confidence: 0.91,
      },
      {
        id: 'apt-liv-4',
        catalogId: 'oak-desk',
        name: 'Study Table / Desk',
        category: 'Tables',
        widthM: 1.4,
        depthM: 0.68,
        heightM: 0.75,
        x: 1.1,
        y: 3.55,
        rotation: 0,
        included: true,
        confidence: 0.88,
      },
      {
        id: 'apt-liv-5',
        catalogId: 'floor-plant',
        name: 'Floor Plant',
        category: 'Decor',
        widthM: 0.45,
        depthM: 0.45,
        heightM: 1.35,
        x: 4.75,
        y: 0.75,
        rotation: 0,
        included: true,
        confidence: 0.86,
      },
    ],
  },
];

export function getCatalogItem(catalogId: string): FurnitureCatalogItem {
  if (catalogId === 'nightstand') {
    return FURNITURE_CATALOG.find((c) => c.id === 'side-table') ?? FURNITURE_CATALOG[0];
  }
  return FURNITURE_CATALOG.find((c) => c.id === catalogId) ?? FURNITURE_CATALOG[0];
}

function clampPos(val: number, halfSpan: number, roomSpan: number): number {
  const min = Math.min(roomSpan * 0.5, halfSpan + 0.16);
  const max = Math.max(min, roomSpan - halfSpan - 0.16);
  return Math.min(max, Math.max(min, Number(val.toFixed(2))));
}

export function buildPresetLayouts(
  baseItems: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movementBias?: { movement?: number; light?: number; space?: number },
  movement?: DesignMovement
): LayoutOption[] {
  const w = dimensions.widthM;
  const l = dimensions.lengthM;

  const strategies: Array<{
    id: string;
    name: string;
    strategy: string;
    description: string;
    transform: (item: PlacedFurnitureItem, idx: number) => PlacedFurnitureItem;
  }> = [
    {
      id: 'open-flow',
      name: 'Open flow',
      strategy: 'Unobstructed circulation',
      description: 'Keeps the central walkway wide from entry door to daylight windows.',
      transform: (item) => {
        if (item.shape === 'sofa' || item.shape === 'bed') {
          return {
            ...item,
            x: clampPos(w * 0.64, item.widthM / 2, w),
            y: clampPos(l * 0.42, item.depthM / 2, l),
            rotation: 0,
          };
        }
        if ((item.shape === 'table' || item.shape === 'coffee-table' || item.shape === 'dining-table') && item.widthM > 0.9) {
          return {
            ...item,
            x: clampPos(w * 0.64, item.widthM / 2, w),
            y: clampPos(l * 0.66, item.depthM / 2, l),
            rotation: 0,
          };
        }
        if (item.shape === 'chair') {
          return {
            ...item,
            x: clampPos(w * 0.34, item.widthM / 2, w),
            y: clampPos(l * 0.54, item.depthM / 2, l),
            rotation: 30,
          };
        }
        if (item.category === 'Storage') {
          return {
            ...item,
            x: clampPos(w * 0.82, item.widthM / 2, w),
            y: clampPos(0.45, item.depthM / 2, l),
            rotation: 0,
          };
        }
        return {
          ...item,
          x: clampPos(item.x, item.widthM / 2, w),
          y: clampPos(item.y, item.depthM / 2, l),
        };
      },
    },
    {
      id: 'cozy-corner',
      name: 'Zoned nook',
      strategy: 'Intimate conversation',
      description: 'Anchors seating into a sheltered corner while leaving perimeter breathing room.',
      transform: (item) => {
        if (item.shape === 'sofa' || item.shape === 'bed') {
          return {
            ...item,
            x: clampPos(w * 0.36, item.widthM / 2, w),
            y: clampPos(l * 0.34, item.depthM / 2, l),
            rotation: 0,
          };
        }
        if ((item.shape === 'table' || item.shape === 'coffee-table' || item.shape === 'dining-table') && item.widthM > 0.9) {
          return {
            ...item,
            x: clampPos(w * 0.36, item.widthM / 2, w),
            y: clampPos(l * 0.58, item.depthM / 2, l),
            rotation: 0,
          };
        }
        if (item.shape === 'chair') {
          return {
            ...item,
            x: clampPos(w * 0.68, item.widthM / 2, w),
            y: clampPos(l * 0.45, item.depthM / 2, l),
            rotation: -30,
          };
        }
        if (item.category === 'Storage') {
          return {
            ...item,
            x: clampPos(w * 0.84, item.widthM / 2, w),
            y: clampPos(l * 0.72, item.depthM / 2, l),
            rotation: 90,
          };
        }
        return {
          ...item,
          x: clampPos(w * 0.16, item.widthM / 2, w),
          y: clampPos(l * 0.2, item.depthM / 2, l),
        };
      },
    },
    {
      id: 'daylight-first',
      name: 'Daylight first',
      strategy: 'Window-aligned orientation',
      description: 'Pulls tall storage off the glazing wall and faces primary seating toward natural light.',
      transform: (item) => {
        if (item.shape === 'sofa' || item.shape === 'bed') {
          return {
            ...item,
            x: clampPos(w * 0.68, item.widthM / 2, w),
            y: clampPos(l * 0.5, item.depthM / 2, l),
            rotation: 90,
          };
        }
        if ((item.shape === 'table' || item.shape === 'coffee-table' || item.shape === 'dining-table') && item.widthM > 0.9) {
          return {
            ...item,
            x: clampPos(w * 0.44, item.widthM / 2, w),
            y: clampPos(l * 0.5, item.depthM / 2, l),
            rotation: 90,
          };
        }
        if (item.shape === 'chair') {
          return {
            ...item,
            x: clampPos(w * 0.26, item.widthM / 2, w),
            y: clampPos(l * 0.36, item.depthM / 2, l),
            rotation: 45,
          };
        }
        if (item.category === 'Storage') {
          return {
            ...item,
            x: clampPos(w * 0.85, item.widthM / 2, w),
            y: clampPos(l * 0.8, item.depthM / 2, l),
            rotation: 0,
          };
        }
        return {
          ...item,
          x: clampPos(w * 0.22, item.widthM / 2, w),
          y: clampPos(l * 0.75, item.depthM / 2, l),
        };
      },
    },
    {
      id: 'social-hub',
      name: 'Social hub',
      strategy: 'Balanced gathering',
      description: 'Balances seating angles and table reach for hosting without crowding the entry.',
      transform: (item, idx) => {
        if (item.shape === 'sofa' || item.shape === 'bed') {
          return {
            ...item,
            x: clampPos(w * 0.5, item.widthM / 2, w),
            y: clampPos(l * 0.32, item.depthM / 2, l),
            rotation: 0,
          };
        }
        if ((item.shape === 'table' || item.shape === 'coffee-table' || item.shape === 'dining-table') && item.widthM > 0.9) {
          return {
            ...item,
            x: clampPos(w * 0.5, item.widthM / 2, w),
            y: clampPos(l * 0.56, item.depthM / 2, l),
            rotation: 0,
          };
        }
        if (item.shape === 'chair') {
          return {
            ...item,
            x: clampPos(w * 0.24, item.widthM / 2, w),
            y: clampPos(l * 0.62, item.depthM / 2, l),
            rotation: 45,
          };
        }
        if (item.category === 'Storage') {
          return {
            ...item,
            x: clampPos(w * 0.82, item.widthM / 2, w),
            y: clampPos(l * 0.24, item.depthM / 2, l),
            rotation: 0,
          };
        }
        return {
          ...item,
          x: clampPos(w * (0.18 + (idx % 3) * 0.25), item.widthM / 2, w),
          y: clampPos(l * 0.22, item.depthM / 2, l),
        };
      },
    },
  ];

  return strategies.map((strat) => {
    const rawTransformed = baseItems.map((it, idx) => strat.transform({ ...it }, idx));
    const styleAdjusted = movement
      ? adaptItemsToStyleGrammar(rawTransformed, dimensions, openings, movement)
      : rawTransformed;

    const placed: PlacedFurnitureItem[] = [];
    const seenShapeCount: Record<string, number> = {};

    styleAdjusted.forEach((candidateRaw) => {
      const candidate = { ...candidateRaw };
      const shapeKey = candidate.shape;
      const shapeIdx = seenShapeCount[shapeKey] ?? 0;
      seenShapeCount[shapeKey] = shapeIdx + 1;

      // Offset duplicate categories/shapes so all 6+ furniture pieces stay distinct instead of overlapping
      if (shapeIdx > 0) {
        const offsetDir = shapeIdx % 2 === 1 ? 1 : -1;
        const step = Math.ceil(shapeIdx / 2) * 0.95;
        candidate.x = clampPos(candidate.x + offsetDir * step, candidate.widthM / 2, w);
        candidate.y = clampPos(candidate.y + (shapeIdx % 3 === 0 ? -0.75 : 0.65), candidate.depthM / 2, l);
      }

      // Collision avoidance nudge against already placed items
      let attempts = 0;
      while (
        attempts < 20 &&
        placed.some(
          (o) =>
            Math.abs(candidate.x - o.x) < (candidate.widthM + o.widthM) / 2 + 0.14 &&
            Math.abs(candidate.y - o.y) < (candidate.depthM + o.depthM) / 2 + 0.14
        )
      ) {
        attempts++;
        const theta = attempts * 0.9;
        candidate.x = clampPos(candidate.x + Math.cos(theta) * (0.35 + attempts * 0.12), candidate.widthM / 2, w);
        candidate.y = clampPos(candidate.y + Math.sin(theta) * (0.35 + attempts * 0.12), candidate.depthM / 2, l);
      }
      placed.push(candidate);
    });

    const metrics = computeLayoutMetrics(placed, dimensions, openings, movementBias ?? movement?.metricBias);
    return {
      id: strat.id,
      name: strat.name,
      strategy: strat.strategy,
      description: strat.description,
      items: placed,
      metrics,
    };
  });
}

function hydrateZoneDetectedItem(
  raw: Omit<DetectedItem, 'name' | 'category' | 'heightM'> & { name?: string },
  movementId: string
): DetectedItem {
  const cat = getCatalogItem(raw.catalogId);
  const defRef = getDefaultReferenceFor(cat.id, movementId);
  return {
    id: raw.id,
    catalogId: cat.id,
    name: raw.name ?? cat.name,
    category: cat.category,
    widthM: raw.widthM,
    depthM: raw.depthM,
    heightM: cat.heightM,
    x: raw.x,
    y: raw.y,
    rotation: raw.rotation,
    included: raw.included,
    confidence: raw.confidence,
    referenceId: defRef?.id ?? cat.defaultReferenceId,
    referenceImageUrl: defRef?.imageUrl ?? cat.referenceImageUrl,
    referenceGroup: defRef?.group ?? cat.referenceGroup,
    variantTag: defRef?.variantTag ?? cat.variantTag,
    customColors: defRef?.finishColors,
  };
}

function buildPresetRoomZone(
  config: {
    id: string;
    name: string;
    roomType: RoomType;
    boundsNorm: [number, number, number, number];
    dimensions: RoomDimensions;
    openings: RoomOpening[];
    movementId: string;
    items: Array<Omit<DetectedItem, 'name' | 'category' | 'heightM'> & { name?: string }>;
    dynamicsNote: string;
  },
  resolveMovement?: (id: string) => DesignMovement
): RoomZone {
  const movement = resolveMovement?.(config.movementId);
  const detectedItems = config.items.map((item) => hydrateZoneDetectedItem(item, config.movementId));
  const placedInput: PlacedFurnitureItem[] = detectedItems
    .filter((i) => i.included)
    .map((d) => {
      const cat = getCatalogItem(d.catalogId);
      return {
        id: d.id,
        catalogId: d.catalogId,
        name: d.name,
        category: d.category,
        widthM: d.widthM,
        depthM: d.depthM,
        heightM: d.heightM,
        shape: cat.shape,
        colorRole: cat.colorRole,
        x: d.x,
        y: d.y,
        rotation: d.rotation,
        referenceId: d.referenceId,
        referenceImageUrl: d.referenceImageUrl,
        referenceGroup: d.referenceGroup,
        variantTag: d.variantTag,
        customColors: d.customColors,
      };
    });
  const layouts = buildPresetLayouts(placedInput, config.dimensions, config.openings, movement?.metricBias, movement);
  const bestLayout = layouts[0];
  return {
    id: config.id,
    name: config.name,
    roomType: config.roomType,
    boundsNorm: config.boundsNorm,
    dimensions: config.dimensions,
    openings: config.openings,
    detectedItems,
    layouts,
    selectedLayoutId: bestLayout?.id ?? 'daylight-first',
    selectedMovementId: config.movementId,
    editorItems: bestLayout ? bestLayout.items.map((it) => ({ ...it })) : placedInput,
    appliedSuggestions: [],
    dynamicsNote: config.dynamicsNote,
  };
}

export function createMultiRoomSampleZones(
  sampleId: string,
  resolveMovement?: (id: string) => DesignMovement
): RoomZone[] | null {
  if (sampleId !== '3-room-apartment') return null;

  const apartmentPreset = SAMPLE_PRESETS.find((s) => s.id === '3-room-apartment');
  if (!apartmentPreset) return null;

  return [
    buildPresetRoomZone(
      {
        id: 'room-living-1',
        name: 'Living Lounge',
        roomType: 'living',
        boundsNorm: [0.02, 0.04, 0.48, 0.56],
        dimensions: { ...apartmentPreset.dimensions },
        openings: apartmentPreset.openings.map((o) => ({ ...o })),
        movementId: apartmentPreset.defaultMovementId,
        items: apartmentPreset.detectedItems,
        dynamicsNote: 'Main sunlit lounge anchored by window wall and open social circulation.',
      },
      resolveMovement
    ),
    buildPresetRoomZone(
      {
        id: 'room-bedroom-2',
        name: 'Primary Bedroom',
        roomType: 'bedroom',
        boundsNorm: [0.52, 0.04, 0.45, 0.52],
        dimensions: { widthM: 4.4, lengthM: 4.0, heightM: 2.8 },
        openings: [
          { id: 'apt-bed-door', kind: 'door', wall: 'left', offsetM: 1.4, widthM: 0.9 },
          { id: 'apt-bed-win', kind: 'window', wall: 'top', offsetM: 1.3, widthM: 1.8 },
        ],
        movementId: 'japandi',
        items: [
          { id: 'apt-bed-1', catalogId: 'queen-bed', widthM: 1.65, depthM: 2.08, x: 2.2, y: 1.65, rotation: 0, included: true, confidence: 0.96 },
          { id: 'apt-bed-2', catalogId: 'side-table', widthM: 0.5, depthM: 0.44, x: 3.35, y: 0.95, rotation: 0, included: true, confidence: 0.91 },
          { id: 'apt-bed-3', catalogId: 'wardrobe', widthM: 1.25, depthM: 0.6, x: 1.0, y: 3.45, rotation: 0, included: true, confidence: 0.93 },
          { id: 'apt-bed-4', catalogId: 'vanity-table', widthM: 1.25, depthM: 0.5, x: 3.25, y: 3.55, rotation: 0, included: true, confidence: 0.89 },
        ],
        dynamicsNote: 'Restful sleeping bay with wardrobe wall buffer and bedside clearance >= 0.7m.',
      },
      resolveMovement
    ),
    buildPresetRoomZone(
      {
        id: 'room-kitchen-3',
        name: 'Kitchen & Dining',
        roomType: 'kitchen',
        boundsNorm: [0.06, 0.6, 0.88, 0.36],
        dimensions: { widthM: 4.8, lengthM: 3.8, heightM: 2.8 },
        openings: [
          { id: 'apt-kit-door', kind: 'door', wall: 'top', offsetM: 0.85, widthM: 0.9 },
          { id: 'apt-kit-win', kind: 'window', wall: 'right', offsetM: 1.1, widthM: 1.5 },
        ],
        movementId: 'modern',
        items: [
          { id: 'apt-kit-1', catalogId: 'kitchen-island', widthM: 2.55, depthM: 0.95, x: 1.8, y: 1.15, rotation: 0, included: true, confidence: 0.95 },
          { id: 'apt-kit-2', catalogId: 'dining-table', widthM: 1.85, depthM: 0.95, x: 3.15, y: 2.7, rotation: 0, included: true, confidence: 0.94 },
          { id: 'apt-kit-3', catalogId: 'dining-chair', widthM: 0.52, depthM: 0.54, x: 2.35, y: 2.7, rotation: 90, included: true, confidence: 0.88 },
          { id: 'apt-kit-4', catalogId: 'bookshelf', name: 'Pantry Shelf', widthM: 1.1, depthM: 0.36, x: 0.85, y: 2.9, rotation: 90, included: true, confidence: 0.84 },
        ],
        dynamicsNote: 'Work-triangle kitchen counter aligned cleanly with 6-seat dining circulation.',
      },
      resolveMovement
    ),
  ];
}
