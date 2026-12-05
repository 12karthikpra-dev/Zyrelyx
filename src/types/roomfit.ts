export type RoomDimensions = {
  widthM: number;
  lengthM: number;
  heightM: number;
};

export type OpeningKind = 'door' | 'window';
export type WallSide = 'top' | 'right' | 'bottom' | 'left';

export interface RoomOpening {
  id: string;
  kind: OpeningKind;
  wall: WallSide;
  offsetM: number;
  widthM: number;
  label?: string;
}

export type FurnitureCategory = 'Seating' | 'Tables' | 'Beds' | 'Storage' | 'Decor';

export type FurnitureShape =
  | 'sofa'
  | 'chair'
  | 'table'
  | 'bed'
  | 'shelf'
  | 'wardrobe'
  | 'plant'
  | 'lamp'
  | 'desk';

export interface FurnitureCatalogItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  widthM: number;
  depthM: number;
  heightM: number;
  shape: FurnitureShape;
  colorRole: 'primary' | 'secondary' | 'accent' | 'wood';
}

export interface DetectedItem {
  id: string;
  catalogId: string;
  name: string;
  category: FurnitureCategory;
  widthM: number;
  depthM: number;
  heightM: number;
  x: number;
  y: number;
  rotation: number;
  included: boolean;
  confidence?: number;
}

export interface PlacedFurnitureItem {
  id: string;
  catalogId: string;
  name: string;
  category: FurnitureCategory;
  widthM: number;
  depthM: number;
  heightM: number;
  shape: FurnitureShape;
  colorRole: 'primary' | 'secondary' | 'accent' | 'wood';
  x: number;
  y: number;
  rotation: number;
}

export interface LayoutMetrics {
  movement: number;
  light: number;
  space: number;
  total: number;
  badge: 'Optimal' | 'Balanced' | 'Needs space';
}

export interface LayoutOption {
  id: string;
  name: string;
  strategy: string;
  description: string;
  items: PlacedFurnitureItem[];
  metrics: LayoutMetrics;
}

export interface AISuggestion {
  id: string;
  title: string;
  description: string;
  targetItemId: string;
  proposedX: number;
  proposedY: number;
  proposedRotation: number;
  impactLabel: string;
  category: 'movement' | 'light' | 'space';
}

export type FloorFinish =
  | 'oak-planks'
  | 'concrete'
  | 'terrazzo'
  | 'parquet'
  | 'marble'
  | 'white-plane';

export type WallTreatment =
  | 'paneling'
  | 'slats'
  | 'concrete-seams'
  | 'color-block'
  | 'memphis'
  | 'clean-gallery';

export type RugPattern =
  | 'woven'
  | 'kilim'
  | 'mondrian'
  | 'terrazzo'
  | 'deco-geo'
  | 'minimal';

export interface MovementPalette {
  bg: string;
  surface: string;
  wall: string;
  wallShade: string;
  floor: string;
  accent: string;
  accentSoft: string;
  primary: string;
  secondary: string;
  wood: string;
  ink: string;
  rug: string;
  rugAccent: string;
}

export interface DesignMovement {
  id: string;
  name: string;
  period: string;
  summary: string;
  floorFinish: FloorFinish;
  wallTreatment: WallTreatment;
  rugPattern: RugPattern;
  metricBias?: {
    movement?: number;
    light?: number;
    space?: number;
  };
  palette: MovementPalette;
}

export interface OverlaySettings {
  walkways: boolean;
  doorSwing: boolean;
  clearance: boolean;
  daylight: boolean;
  dimensions: boolean;
}

export type ThemeIntensity = 'off' | 'subtle' | 'full';

export interface ProjectState {
  projectName: string;
  sourceKind: 'sample' | 'upload';
  sampleId: string;
  planImageUrl: string;
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  detectedItems: DetectedItem[];
  layouts: LayoutOption[];
  selectedLayoutId: string;
  selectedMovementId: string;
  editorItems: PlacedFurnitureItem[];
  appliedSuggestions: string[];
  maxStepIndex: number;
  savedAt: string;
  themeIntensity?: ThemeIntensity;
  overlays?: OverlaySettings;
}

export interface SamplePreset {
  id: string;
  name: string;
  subtitle: string;
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  detectedItems: DetectedItem[];
  defaultMovementId: string;
}
