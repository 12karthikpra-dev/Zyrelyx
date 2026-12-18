export const CANONICAL_MOVEMENT_IDS = [
  'renaissance',
  'baroque',
  'rococo',
  'neoclassicism',
  'victorian',
  'arts-and-crafts',
  'art-nouveau',
  'art-deco',
  'bauhaus',
  'de-stijl',
  'modernism',
  'international-style',
  'scandinavian-modern',
  'mid-century-modern',
  'brutalism',
  'pop-art',
  'minimalism',
  'postmodernism',
  'memphis-design',
  'contemporary',
] as const;

export const LEGACY_MOVEMENT_ALIASES: Record<string, string> = {
  minimalist: 'minimalism',
  scandinavian: 'scandinavian-modern',
  japandi: 'minimalism',
  modern: 'modernism',
  industrial: 'brutalism',
  bohemian: 'eclectic',
  traditional: 'neoclassicism',
  eclectic: 'postmodernism',
  transitional: 'neoclassicism',
  'rustic-farmhouse': 'arts-and-crafts',
  mediterranean: 'renaissance',
  cottagecore: 'art-nouveau',
  'shabby-chic': 'rococo',
  'dark-academia': 'victorian',
  coastal: 'scandinavian-modern',
};

export const LEGACY_MOVEMENT_IDS_15 = Object.keys(LEGACY_MOVEMENT_ALIASES);

export const EXPECTED_SCORE_WEIGHTS: Record<string, number> = {
  placement: 0.2,
  ergonomics: 0.15,
  colorHarmony: 0.15,
  movementAccuracy: 0.15,
  spaceUtilization: 0.1,
  naturalLighting: 0.1,
  materialCompatibility: 0.1,
  visualBalance: 0.05,
};

export const GEOMETRIC_CRITERIA = ['placement', 'ergonomics', 'spaceUtilization'] as const;
export const ESTIMATED_CRITERIA = [
  'colorHarmony',
  'movementAccuracy',
  'naturalLighting',
  'materialCompatibility',
  'visualBalance',
] as const;

export const FURNITURE_REF_IDS_BY_GROUP: Record<string, string[]> = {
  Sofa: [
    'sofa-08-loft-arched-sectional',
    'sofa-09-mediterranean-curved',
    'sofa-11-scandi-oak-linen',
    'sofa-12-transitional-hearth-pair',
    'sofa-13-traditional-leather',
    'sofa-44-midcentury-terracotta-velvet',
    'sofa-45-boho-olive-sectional',
    'sofa-46-contemporary-cloud-boucle',
    'sofa-47-modern-moss-boucle-curved',
    'sofa-82-artdeco-cognac-gondola',
  ],
  'Bed Furniture': [
    'bed-01-farmhouse-beam',
    'bed-02-traditional-walnut',
    'bed-03-japandi-rattan-panel',
    'bed-06-upholstered-tufted-bench',
    'bed-36-boho-arched-cane',
    'bed-37-coastal-white-niche',
    'bed-38-boho-mandala-carved',
    'bed-41-midcentury-spindle-teak',
    'nightstand-04-coastal-striped',
    'nightstand-05-shabby-floral-chest',
    'nightstand-07-farmhouse-two-drawer',
    'nightstand-10-rustic-pine-chest',
    'nightstand-39-scandi-ash-fluted',
    'nightstand-40-modern-white-arch',
    'nightstand-42-boho-flower-rattan',
    'nightstand-43-curved-cane-two-drawer',
    'nightstand-78-artdeco-burled-walnut',
    'nightstand-79-artdeco-obsidian-brass',
    'nightstand-80-artdeco-stepped-waterfall',
    'nightstand-81-midcentury-curved-ash',
  ],
  'Coffee Table': [
    'coffee-14-walnut-fluted-oval',
    'coffee-15-wabi-sabi-sculpted',
    'coffee-16-midcentury-surfboard',
    'coffee-48-nested-walnut-ottoman',
    'coffee-49-japandi-rattan-aframe',
    'coffee-55-coastal-drum-rattan',
    'coffee-56-midcentury-cane-oval',
  ],
  'Dining Table': [
    'dining-17-midcentury-teak',
    'dining-18-traditional-espresso',
    'dining-19-mediterranean-oak-trestle',
    'dining-20-rustic-farmhouse-beam',
    'dining-22-travertine-pedestal-oval',
    'dining-57-raw-timber-trestle',
    'dining-59-industrial-black-metal',
    'dining-60-diagonal-brace-teak',
    'dining-62-round-marble-fluted-drum',
  ],
  'Study Table': [
    'study-21-minimal-floating-teal',
    'study-23-modern-walnut-executive',
    'study-26-built-in-corner-shelf',
    'study-61-cottage-white-locker',
    'study-63-industrial-hairpin-desk',
    'study-64-scandi-ash-trestle',
    'study-65-traditional-carved-rosewood',
  ],
  Vanity: [
    'vanity-24-walnut-wide-mirror',
    'vanity-25-contemporary-cream-extendable',
    'vanity-27-brass-halo-ring',
    'vanity-28-rattan-wardrobe-nook',
    'vanity-29-bay-black-iron-boucle',
    'vanity-66-boho-fairy-arch-mirror',
    'vanity-67-midcentury-walnut-strap',
    'vanity-68-minimal-white-gold-oval',
    'vanity-69-cane-rattan-emerald-pouf',
  ],
  Wardrobe: [
    'wardrobe-30-rustic-oak-armoire',
    'wardrobe-33-dark-carved-victorian',
    'wardrobe-70-teak-open-closet-chest',
    'wardrobe-71-eclectic-stained-mosaic',
    'wardrobe-72-boho-carved-mango',
    'wardrobe-76-minimal-pill-cane',
  ],
  Kitchen: [
    'kitchen-31-farmhouse-taupe-island',
    'kitchen-32-mediterranean-terracotta-arch',
    'kitchen-34-walnut-rustic-island',
    'kitchen-35-sage-brick-skylight',
    'kitchen-74-boho-sage-butcher-island',
    'kitchen-75-terracotta-charcoal-galley',
    'kitchen-77-coastal-aqua-shaker',
  ],
};

export const ALL_75_FURNITURE_REF_IDS: string[] = Object.values(FURNITURE_REF_IDS_BY_GROUP).flat();

export const BASE_CATALOG_SPECS: Array<{
  id: string;
  name: string;
  category: string;
  widthM: number;
  depthM: number;
  heightM: number;
}> = [
  { id: 'sofa-3', name: '3-Seat Sofa', category: 'Seating', widthM: 2.1, depthM: 0.9, heightM: 0.82 },
  { id: 'lounge-chair', name: 'Lounge Chair', category: 'Seating', widthM: 0.82, depthM: 0.82, heightM: 0.78 },
  { id: 'dining-chair', name: 'Dining Chair', category: 'Seating', widthM: 0.52, depthM: 0.54, heightM: 0.82 },
  { id: 'coffee-table', name: 'Coffee Table', category: 'Tables', widthM: 1.24, depthM: 0.66, heightM: 0.4 },
  { id: 'dining-table', name: 'Dining Table Set', category: 'Tables', widthM: 1.85, depthM: 0.95, heightM: 0.76 },
  { id: 'oak-desk', name: 'Study Table / Desk', category: 'Tables', widthM: 1.4, depthM: 0.68, heightM: 0.75 },
  { id: 'vanity-table', name: 'Vanity & Mirror', category: 'Tables', widthM: 1.25, depthM: 0.5, heightM: 0.76 },
  { id: 'side-table', name: 'Bedside Nightstand', category: 'Beds', widthM: 0.5, depthM: 0.44, heightM: 0.58 },
  { id: 'queen-bed', name: 'Queen Bed', category: 'Beds', widthM: 1.65, depthM: 2.08, heightM: 1.0 },
  { id: 'single-daybed', name: 'Single Daybed', category: 'Beds', widthM: 1.0, depthM: 1.95, heightM: 0.75 },
  { id: 'wardrobe', name: 'Wardrobe', category: 'Storage', widthM: 1.25, depthM: 0.6, heightM: 2.05 },
  { id: 'kitchen-island', name: 'Kitchen Counter / Island', category: 'Storage', widthM: 2.55, depthM: 0.95, heightM: 0.92 },
  { id: 'bookshelf', name: 'Bookshelf', category: 'Storage', widthM: 1.1, depthM: 0.36, heightM: 1.85 },
  { id: 'tv-console', name: 'TV & Media Console', category: 'Storage', widthM: 1.65, depthM: 0.42, heightM: 1.25 },
  { id: 'floor-plant', name: 'Floor Plant', category: 'Decor', widthM: 0.45, depthM: 0.45, heightM: 1.35 },
  { id: 'floor-lamp', name: 'Floor Lamp', category: 'Decor', widthM: 0.38, depthM: 0.38, heightM: 1.65 },
];

export const SOFA_SWAP_MATH = {
  initialId: 'sofa-08-loft-arched-sectional',
  initialWidthM: 2.55,
  initialDepthM: 1.55,
  initialAreaM2: 3.9525,
  targetId: 'sofa-11-scandi-oak-linen',
  targetWidthM: 2.1,
  targetDepthM: 0.9,
  targetAreaM2: 1.89,
  expectedDeltaM2: 2.0625,
  alt3Id: 'sofa-46-contemporary-cloud-boucle',
  alt3WidthM: 2.25,
  alt3DepthM: 1.0,
};

export interface FixtureOpening {
  id: string;
  kind: 'door' | 'window';
  wall: 'top' | 'right' | 'bottom' | 'left';
  offsetM: number;
  widthM: number;
  label?: string;
}

export interface FixtureItem {
  id: string;
  catalogId: string;
  name: string;
  category: 'Seating' | 'Tables' | 'Beds' | 'Storage' | 'Decor';
  widthM: number;
  depthM: number;
  heightM: number;
  shape: string;
  colorRole: 'primary' | 'secondary' | 'accent' | 'wood';
  x: number;
  y: number;
  rotation: number;
  locked?: boolean;
  elevationM?: number;
  referenceId?: string;
  referenceImageUrl?: string;
  referenceGroup?: string;
  variantTag?: string;
  roomType?: string;
}

export const FIXTURE_LIVING_48_39 = {
  roomType: 'living' as const,
  dimensions: { widthM: 4.8, lengthM: 3.9, heightM: 2.75 },
  wallThicknessM: 0.15,
  openings: [
    { id: 'door-main', kind: 'door' as const, wall: 'bottom' as const, offsetM: 0.5, widthM: 0.9, label: 'Entry Door' },
    { id: 'win-main', kind: 'window' as const, wall: 'top' as const, offsetM: 1.35, widthM: 2.1, label: 'North Window' },
  ],
  items: [
    {
      id: 'sofa-primary',
      catalogId: 'sofa-3',
      name: 'Loft Arched Sectional Sofa',
      category: 'Seating',
      widthM: 2.55,
      depthM: 1.55,
      heightM: 0.82,
      shape: 'sofa',
      colorRole: 'primary',
      x: 2.5,
      y: 2.55,
      rotation: 0,
      locked: false,
      referenceId: 'sofa-08-loft-arched-sectional',
      referenceImageUrl: '/furniture-refs/sofa-08-loft-arched-sectional.jpg',
      referenceGroup: 'Sofa',
      variantTag: 'sectional',
      roomType: 'living',
    },
    {
      id: 'coffee-table-1',
      catalogId: 'coffee-table',
      name: 'Walnut Fluted Oval Coffee Table',
      category: 'Tables',
      widthM: 1.25,
      depthM: 0.68,
      heightM: 0.38,
      shape: 'coffee-table',
      colorRole: 'wood',
      x: 2.45,
      y: 1.2,
      rotation: 0,
      locked: true,
      referenceId: 'coffee-14-walnut-fluted-oval',
      referenceImageUrl: '/furniture-refs/coffee-14-walnut-fluted-oval.jpg',
      referenceGroup: 'Coffee Table',
      variantTag: 'oval',
      roomType: 'living',
    },
    {
      id: 'tv-console-1',
      catalogId: 'tv-console',
      name: 'TV & Media Console',
      category: 'Storage',
      widthM: 1.65,
      depthM: 0.42,
      heightM: 1.25,
      shape: 'shelf',
      colorRole: 'wood',
      x: 2.45,
      y: 0.38,
      rotation: 0,
      locked: false,
      variantTag: 'tv-console',
      roomType: 'living',
    },
    {
      id: 'lamp-1',
      catalogId: 'floor-lamp',
      name: 'Floor Lamp',
      category: 'Decor',
      widthM: 0.38,
      depthM: 0.38,
      heightM: 1.65,
      shape: 'lamp',
      colorRole: 'accent',
      x: 4.35,
      y: 0.45,
      rotation: 0,
      locked: false,
      roomType: 'living',
    },
    {
      id: 'plant-1',
      catalogId: 'floor-plant',
      name: 'Floor Plant 1',
      category: 'Decor',
      widthM: 0.45,
      depthM: 0.45,
      heightM: 1.35,
      shape: 'plant',
      colorRole: 'accent',
      x: 0.45,
      y: 0.45,
      rotation: 0,
      locked: false,
      roomType: 'living',
    },
    {
      id: 'plant-2',
      catalogId: 'floor-plant',
      name: 'Floor Plant 2',
      category: 'Decor',
      widthM: 0.45,
      depthM: 0.45,
      heightM: 1.35,
      shape: 'plant',
      colorRole: 'accent',
      x: 4.3,
      y: 3.35,
      rotation: 0,
      locked: false,
      roomType: 'living',
    },
  ] satisfies FixtureItem[],
};

export const FIXTURE_ROOMS_5 = {
  living: FIXTURE_LIVING_48_39,
  bedroom: {
    roomType: 'bedroom' as const,
    dimensions: { widthM: 4.2, lengthM: 3.8, heightM: 2.7 },
    openings: [
      { id: 'bed-door', kind: 'door' as const, wall: 'bottom' as const, offsetM: 0.45, widthM: 0.85 },
      { id: 'bed-win', kind: 'window' as const, wall: 'left' as const, offsetM: 1.0, widthM: 1.6 },
    ],
    items: [
      {
        id: 'queen-bed-1',
        catalogId: 'queen-bed',
        name: 'Queen Bed',
        category: 'Beds' as const,
        widthM: 1.65,
        depthM: 2.08,
        heightM: 1.0,
        shape: 'bed',
        colorRole: 'primary' as const,
        x: 2.2,
        y: 1.25,
        rotation: 0,
        locked: true,
        referenceId: 'bed-03-japandi-rattan-panel',
        roomType: 'bedroom',
      },
      {
        id: 'nightstand-l',
        catalogId: 'side-table',
        name: 'Nightstand Left',
        category: 'Beds' as const,
        widthM: 0.5,
        depthM: 0.44,
        heightM: 0.58,
        shape: 'nightstand',
        colorRole: 'wood' as const,
        x: 1.05,
        y: 0.45,
        rotation: 0,
        roomType: 'bedroom',
      },
      {
        id: 'nightstand-r',
        catalogId: 'side-table',
        name: 'Nightstand Right',
        category: 'Beds' as const,
        widthM: 0.5,
        depthM: 0.44,
        heightM: 0.58,
        shape: 'nightstand',
        colorRole: 'wood' as const,
        x: 3.35,
        y: 0.45,
        rotation: 0,
        roomType: 'bedroom',
      },
      {
        id: 'wardrobe-1',
        catalogId: 'wardrobe',
        name: 'Wardrobe',
        category: 'Storage' as const,
        widthM: 1.25,
        depthM: 0.6,
        heightM: 2.05,
        shape: 'wardrobe',
        colorRole: 'wood' as const,
        x: 3.7,
        y: 2.5,
        rotation: 90,
        referenceId: 'wardrobe-76-minimal-pill-cane',
        roomType: 'bedroom',
      },
      {
        id: 'bed-lamp-1',
        catalogId: 'floor-lamp',
        name: 'Floor Lamp',
        category: 'Decor' as const,
        widthM: 0.38,
        depthM: 0.38,
        heightM: 1.65,
        shape: 'lamp',
        colorRole: 'accent' as const,
        x: 0.45,
        y: 3.3,
        rotation: 0,
        roomType: 'bedroom',
      },
    ],
  },
  study: {
    roomType: 'study' as const,
    dimensions: { widthM: 3.6, lengthM: 3.2, heightM: 2.7 },
    openings: [
      { id: 'study-door', kind: 'door' as const, wall: 'bottom' as const, offsetM: 0.4, widthM: 0.85 },
      { id: 'study-win', kind: 'window' as const, wall: 'top' as const, offsetM: 1.0, widthM: 1.5 },
    ],
    items: [
      {
        id: 'desk-1',
        catalogId: 'oak-desk',
        name: 'Study Table / Desk',
        category: 'Tables' as const,
        widthM: 1.4,
        depthM: 0.68,
        heightM: 0.75,
        shape: 'desk',
        colorRole: 'wood' as const,
        x: 1.2,
        y: 1.1,
        rotation: 90,
        referenceId: 'study-64-scandi-ash-trestle',
        roomType: 'study',
      },
      {
        id: 'chair-study-1',
        catalogId: 'lounge-chair',
        name: 'Study Chair',
        category: 'Seating' as const,
        widthM: 0.82,
        depthM: 0.82,
        heightM: 0.78,
        shape: 'chair',
        colorRole: 'secondary' as const,
        x: 2.1,
        y: 1.1,
        rotation: 270,
        roomType: 'study',
      },
      {
        id: 'shelf-study-1',
        catalogId: 'bookshelf',
        name: 'Bookshelf',
        category: 'Storage' as const,
        widthM: 1.1,
        depthM: 0.36,
        heightM: 1.85,
        shape: 'shelf',
        colorRole: 'wood' as const,
        x: 2.95,
        y: 2.2,
        rotation: 90,
        roomType: 'study',
      },
      {
        id: 'lamp-study-1',
        catalogId: 'floor-lamp',
        name: 'Floor Lamp',
        category: 'Decor' as const,
        widthM: 0.38,
        depthM: 0.38,
        heightM: 1.65,
        shape: 'lamp',
        colorRole: 'accent' as const,
        x: 0.45,
        y: 0.45,
        rotation: 0,
        roomType: 'study',
      },
    ],
  },
  kitchen: {
    roomType: 'kitchen' as const,
    dimensions: { widthM: 4.8, lengthM: 3.8, heightM: 2.8 },
    openings: [
      { id: 'kit-door', kind: 'door' as const, wall: 'top' as const, offsetM: 0.5, widthM: 0.9 },
      { id: 'kit-win', kind: 'window' as const, wall: 'right' as const, offsetM: 1.1, widthM: 1.5 },
    ],
    items: [
      {
        id: 'island-1',
        catalogId: 'kitchen-island',
        name: 'Kitchen Counter / Island',
        category: 'Storage' as const,
        widthM: 2.55,
        depthM: 0.95,
        heightM: 0.92,
        shape: 'kitchen',
        colorRole: 'wood' as const,
        x: 2.2,
        y: 2.0,
        rotation: 0,
        referenceId: 'kitchen-74-boho-sage-butcher-island',
        roomType: 'kitchen',
      },
      {
        id: 'pantry-1',
        catalogId: 'bookshelf',
        name: 'Pantry Shelf',
        category: 'Storage' as const,
        widthM: 1.1,
        depthM: 0.36,
        heightM: 1.85,
        shape: 'shelf',
        colorRole: 'wood' as const,
        x: 0.45,
        y: 2.8,
        rotation: 90,
        roomType: 'kitchen',
      },
    ],
  },
  dining: {
    roomType: 'dining' as const,
    dimensions: { widthM: 4.5, lengthM: 3.8, heightM: 2.75 },
    openings: [
      { id: 'din-door', kind: 'door' as const, wall: 'bottom' as const, offsetM: 0.45, widthM: 0.9 },
      { id: 'din-win', kind: 'window' as const, wall: 'left' as const, offsetM: 1.0, widthM: 1.8 },
    ],
    items: [
      {
        id: 'dining-table-1',
        catalogId: 'dining-table',
        name: 'Dining Table Set',
        category: 'Tables' as const,
        widthM: 1.85,
        depthM: 0.95,
        heightM: 0.76,
        shape: 'dining-table',
        colorRole: 'wood' as const,
        x: 2.25,
        y: 1.9,
        rotation: 0,
        referenceId: 'dining-17-midcentury-teak',
        roomType: 'dining',
      },
      {
        id: 'dining-chair-1',
        catalogId: 'dining-chair',
        name: 'Dining Chair 1',
        category: 'Seating' as const,
        widthM: 0.52,
        depthM: 0.54,
        heightM: 0.82,
        shape: 'chair',
        colorRole: 'secondary' as const,
        x: 1.75,
        y: 1.15,
        rotation: 180,
        roomType: 'dining',
      },
      {
        id: 'dining-chair-2',
        catalogId: 'dining-chair',
        name: 'Dining Chair 2',
        category: 'Seating' as const,
        widthM: 0.52,
        depthM: 0.54,
        heightM: 0.82,
        shape: 'chair',
        colorRole: 'secondary' as const,
        x: 2.75,
        y: 1.15,
        rotation: 180,
        roomType: 'dining',
      },
      {
        id: 'sideboard-1',
        catalogId: 'bookshelf',
        name: 'Sideboard',
        category: 'Storage' as const,
        widthM: 1.1,
        depthM: 0.36,
        heightM: 1.85,
        shape: 'shelf',
        colorRole: 'wood' as const,
        x: 4.1,
        y: 1.9,
        rotation: 90,
        roomType: 'dining',
      },
    ],
  },
};

export const FIXTURE_INVALID_AND_CORNER = {
  INV_OUT_OF_BOUNDS: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: FIXTURE_LIVING_48_39.openings,
    items: [
      { id: 'oob-sofa', catalogId: 'sofa-3', name: 'Sofa', category: 'Seating', widthCm: 210, depthCm: 90, heightCm: 82, x: 4.5, y: 2.0, rotation: 0 },
    ],
  },
  INV_WALL_INTERSECTION: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: FIXTURE_LIVING_48_39.openings,
    items: [
      { id: 'wall-shelf', catalogId: 'bookshelf', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 36, heightCm: 185, x: 0.1, y: 1.9, rotation: 90 },
    ],
  },
  INV_SOLID_OVERLAP: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: FIXTURE_LIVING_48_39.openings,
    items: [
      { id: 'ov-sofa', catalogId: 'sofa-3', name: 'Sofa', category: 'Seating', widthCm: 210, depthCm: 90, heightCm: 82, x: 2.4, y: 2.0, rotation: 0 },
      { id: 'ov-table', catalogId: 'coffee-table', name: 'Coffee Table', category: 'Tables', widthCm: 124, depthCm: 66, heightCm: 40, x: 2.4, y: 2.0, rotation: 0 },
    ],
  },
  VALID_RUG_UNDER_TABLE: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: FIXTURE_LIVING_48_39.openings,
    items: [
      { id: 'rug-1', catalogId: 'rug', name: 'Area Rug', category: 'Decor', widthCm: 260, depthCm: 180, heightCm: 2, x: 2.4, y: 2.0, rotation: 0, shape: 'rug' },
      { id: 'ct-1', catalogId: 'coffee-table', name: 'Coffee Table', category: 'Tables', widthCm: 124, depthCm: 66, heightCm: 40, x: 2.4, y: 2.0, rotation: 0, shape: 'coffee-table' },
    ],
  },
  INV_FLOATING_ITEM: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: FIXTURE_LIVING_48_39.openings,
    items: [
      { id: 'float-chair', catalogId: 'lounge-chair', name: 'Lounge Chair', category: 'Seating', widthCm: 82, depthCm: 82, heightCm: 78, x: 2.4, y: 2.0, rotation: 0, elevationM: 0.45 },
    ],
  },
  INV_DOOR_SWING_BLOCKED: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: [{ id: 'door-main', kind: 'door', wall: 'bottom', offsetM: 0.5, widthM: 0.9 }],
    items: [
      { id: 'door-blocker', catalogId: 'lounge-chair', name: 'Chair', category: 'Seating', widthCm: 82, depthCm: 82, heightCm: 78, x: 0.95, y: 3.45, rotation: 0 },
    ],
  },
  INV_WINDOW_OBSTRUCTED: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: [{ id: 'win-main', kind: 'window', wall: 'top', offsetM: 1.35, widthM: 2.1 }],
    items: [
      { id: 'win-blocker', catalogId: 'wardrobe', name: 'Wardrobe', category: 'Storage', widthCm: 125, depthCm: 60, heightCm: 205, x: 2.4, y: 0.45, rotation: 0 },
    ],
  },
  INV_WARDROBE_SWING_BLOCKED: {
    dimensions: { width: 4.2, length: 3.8, height: 2.7 },
    openings: FIXTURE_ROOMS_5.bedroom.openings,
    items: [
      { id: 'wardrobe-a', catalogId: 'wardrobe', name: 'Wardrobe', category: 'Storage', widthCm: 125, depthCm: 60, heightCm: 205, x: 2.1, y: 0.5, rotation: 0 },
      { id: 'bed-blocking', catalogId: 'queen-bed', name: 'Queen Bed', category: 'Beds', widthCm: 165, depthCm: 208, heightCm: 100, x: 2.1, y: 2.05, rotation: 0 },
    ],
  },
  INV_LOCKED_MODIFIED: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: FIXTURE_LIVING_48_39.openings,
    lockedSnapshot: [{ id: 'coffee-table-1', x: 2.45, y: 1.2, rotation: 0 }],
    items: [
      { id: 'coffee-table-1', catalogId: 'coffee-table', name: 'Coffee Table', category: 'Tables', widthCm: 125, depthCm: 68, heightCm: 38, x: 2.95, y: 1.65, rotation: 45, locked: true },
    ],
  },
  CORNER_4WALL_OPENINGS: {
    dimensions: { width: 5.0, length: 4.2, height: 2.75 },
    openings: [
      { id: 'op-top', kind: 'window', wall: 'top', offsetM: 1.6, widthM: 1.8 },
      { id: 'op-right', kind: 'window', wall: 'right', offsetM: 1.2, widthM: 1.6 },
      { id: 'op-bottom', kind: 'door', wall: 'bottom', offsetM: 0.6, widthM: 0.9 },
      { id: 'op-left', kind: 'door', wall: 'left', offsetM: 0.6, widthM: 0.9 },
    ],
  },
  CORNER_ROTATED_ITEMS: {
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: FIXTURE_LIVING_48_39.openings,
    angles: [15, 30, 45, 90],
  },
  CORNER_L_SHAPED_POLYGON: {
    dimensions: { width: 5.0, length: 4.2, height: 2.75 },
    polygon: [
      { x: 0, y: 0 },
      { x: 5.0, y: 0 },
      { x: 5.0, y: 2.4 },
      { x: 2.6, y: 2.4 },
      { x: 2.6, y: 4.2 },
      { x: 0, y: 4.2 },
    ],
    notchTestItem: {
      id: 'notch-chair',
      catalogId: 'lounge-chair',
      name: 'Chair in Notch',
      category: 'Seating',
      widthCm: 82,
      depthCm: 82,
      heightCm: 78,
      x: 3.8,
      y: 3.3,
      rotation: 0,
    },
  },
  INFEASIBLE_OVERSIZED_WARDROBE: {
    dimensions: { width: 3.0, length: 2.5, height: 2.6 },
    openings: [
      { id: 'tiny-door', kind: 'door', wall: 'bottom', offsetM: 0.35, widthM: 0.9 },
      { id: 'tiny-win', kind: 'window', wall: 'top', offsetM: 0.8, widthM: 1.2 },
    ],
    detected_items: [
      { id: 'huge-wardrobe', catalogId: 'wardrobe', name: 'Oversized Wardrobe', category: 'Storage', widthCm: 350, depthCm: 120, heightCm: 220, x: 1.5, y: 1.0, rotation: 0 },
      { id: 'bed-tight', catalogId: 'queen-bed', name: 'Queen Bed', category: 'Beds', widthCm: 165, depthCm: 208, heightCm: 100, x: 1.5, y: 1.4, rotation: 0 },
    ],
  },
};

export function toBackendGeneratePayload(
  fixture: typeof FIXTURE_LIVING_48_39 | typeof FIXTURE_ROOMS_5.bedroom | typeof FIXTURE_ROOMS_5.study | typeof FIXTURE_ROOMS_5.kitchen | typeof FIXTURE_ROOMS_5.dining,
  movementId = 'scandinavian-modern',
  requirementPrompt?: string
) {
  return {
    room_type: fixture.roomType,
    dimensions: {
      width: fixture.dimensions.widthM,
      length: fixture.dimensions.lengthM,
      height: fixture.dimensions.heightM,
    },
    openings: fixture.openings.map((o) => ({
      id: o.id,
      type: o.kind,
      wall: o.wall,
      offsetM: o.offsetM,
      widthM: o.widthM,
      offsetRatio: Number(
        (
          o.offsetM /
          (o.wall === 'top' || o.wall === 'bottom' ? fixture.dimensions.widthM : fixture.dimensions.lengthM)
        ).toFixed(3)
      ),
    })),
    detected_items: fixture.items.map((it) => ({
      id: it.id,
      catalogId: it.catalogId,
      name: it.name,
      category: it.category,
      widthCm: Math.round(it.widthM * 100),
      depthCm: Math.round(it.depthM * 100),
      heightCm: Math.round(it.heightM * 100),
      x: it.x,
      y: it.y,
      rotation: it.rotation,
      locked: Boolean(it.locked),
      referenceId: it.referenceId,
      variant: it.shape,
      roomType: it.roomType || fixture.roomType,
    })),
    movement_id: movementId,
    ...(requirementPrompt ? { requirement_prompt: requirementPrompt } : {}),
  };
}

export function createProjectStatePayload(options: {
  projectName?: string;
  movementId?: string;
  items?: FixtureItem[];
  dimensions?: { widthM: number; lengthM: number; heightM: number };
  openings?: FixtureOpening[];
  roomType?: string;
  legacyV1?: boolean;
} = {}) {
  const dims = options.dimensions || FIXTURE_LIVING_48_39.dimensions;
  const openings = options.openings || FIXTURE_LIVING_48_39.openings;
  const items = options.items || FIXTURE_LIVING_48_39.items;
  const movementId = options.movementId || 'scandinavian-modern';
  const layoutId = 'layout-e2e-1';

  const base = {
    projectName: options.projectName || 'E2E Living Room 4.8x3.9m',
    sourceKind: 'sample' as const,
    sampleId: 'nordic-living',
    planImageUrl: '',
    dimensions: dims,
    openings,
    detectedItems: items.map((it) => ({
      id: it.id,
      catalogId: it.catalogId,
      name: it.name,
      category: it.category,
      widthM: it.widthM,
      depthM: it.depthM,
      heightM: it.heightM,
      x: it.x,
      y: it.y,
      rotation: it.rotation,
      included: true,
      locked: Boolean(it.locked),
      referenceId: it.referenceId,
      referenceImageUrl: it.referenceImageUrl,
      referenceGroup: it.referenceGroup,
      variantTag: it.variantTag,
      roomType: it.roomType || options.roomType || 'living',
    })),
    layouts: [
      {
        id: layoutId,
        name: 'Open flow',
        strategy: 'open-flow',
        description: 'Clear entry-to-window axis with balanced living conversation group.',
        items,
        metrics: {
          movement: 86,
          light: 88,
          space: 84,
          total: 86,
          badge: 'Optimal',
        },
      },
    ],
    selectedLayoutId: layoutId,
    selectedMovementId: movementId,
    editorItems: items,
    appliedSuggestions: [],
    maxStepIndex: 4,
    savedAt: new Date().toISOString(),
    themeIntensity: 'full',
    timeOfDayHours: 14,
    overlays: {
      walkways: true,
      doorSwing: true,
      clearance: true,
      daylight: false,
      dimensions: true,
    },
  };

  if (options.legacyV1) {
    return base;
  }

  return {
    ...base,
    roomType: options.roomType || 'living',
    activeRoomId: 'room-e2e-1',
    rooms: [
      {
        id: 'room-e2e-1',
        name: 'Living Room',
        roomType: options.roomType || 'living',
        dimensions: dims,
        openings,
        detectedItems: base.detectedItems,
        layouts: base.layouts,
        selectedLayoutId: layoutId,
        selectedMovementId: movementId,
        editorItems: items,
        appliedSuggestions: [],
      },
    ],
  };
}

export function createLegacyV1ProjectPayload() {
  const legacyItems: FixtureItem[] = [
    {
      id: 'leg-sofa',
      catalogId: 'sofa-3',
      name: 'Legacy Sofa',
      category: 'Seating',
      widthM: 2.1,
      depthM: 0.9,
      heightM: 0.82,
      shape: 'sofa',
      colorRole: 'primary',
      x: 2.4,
      y: 2.6,
      rotation: 0,
      locked: true,
    },
    {
      id: 'leg-nightstand',
      catalogId: 'nightstand',
      name: 'Legacy Nightstand',
      category: 'Beds',
      widthM: 0.5,
      depthM: 0.44,
      heightM: 0.58,
      shape: 'nightstand',
      colorRole: 'wood',
      x: 0.8,
      y: 0.8,
      rotation: 0,
    },
  ];
  return createProjectStatePayload({
    projectName: 'Legacy v1 Minimalist Project',
    movementId: 'minimalist',
    items: legacyItems,
    legacyV1: true,
  });
}

// Valid 1x1 PNG binary (67 bytes) for upload /api/infer tests
export function createTinyPngBytes(): Uint8Array {
  const base64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8bQAAAAASUVORK5CYII=';
  return Uint8Array.from(Buffer.from(base64, 'base64'));
}
