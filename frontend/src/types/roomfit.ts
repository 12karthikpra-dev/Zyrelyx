export type FurnitureCategory = 'Seating' | 'Tables' | 'Beds' | 'Storage' | 'Decor';
export type MeasurementUnit = 'm' | 'ft' | 'cm';
export type RoomType =
  | 'Living Room'
  | 'Bedroom'
  | 'Study Room'
  | 'Dining Room'
  | 'Home Office'
  | 'Compact Studio'
  | 'Guest Suite';

export interface RoomDimensions {
  width: number;  // canonical meters
  length: number; // canonical meters
  height: number; // canonical meters
}

export interface RoomArchitecturalAnalysis {
  geometry: string;
  cornersCount: number;
  flooring: string;
  ceiling: string;
  naturalLighting: string;
  structuralObstacles: string[];
  placementZones: string[];
  confirmed: boolean;
}

export interface RoomOpening {
  id: string;
  type: 'door' | 'window';
  label: string;
  wall: 'top' | 'bottom' | 'left' | 'right';
  offsetRatio: number; // 0..1 along wall
  widthM: number;
}

export interface DetectedFurnitureItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  widthCm: number;
  depthCm: number;
  included: boolean;
  icon: string;
  overlayBox: {
    topPct: number;
    leftPct: number;
    widthPct: number;
    heightPct: number;
  };
}

export interface PlacedFurnitureItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  widthCm: number;
  depthCm: number;
  /** Center X in meters relative to room top-left (0 .. room.width) */
  x: number;
  /** Center Y in meters relative to room top-left (0 .. room.length) */
  y: number;
  /** Rotation in degrees (0..360) */
  rotation: number;
  icon: string;
  variant?: 'sofa' | 'table' | 'chair' | 'shelf' | 'bed' | 'plant' | 'lamp' | 'desk';
}

export interface LayoutMetrics {
  movement: number;
  light: number;
  space: number;
  total: number;
}

export type FloorFinish = 'oak-planks' | 'concrete' | 'terrazzo' | 'parquet' | 'marble' | 'white-plane';
export type WallTreatment = 'paneling' | 'slats' | 'concrete-seams' | 'color-block' | 'memphis' | 'clean-gallery';
export type RugPattern = 'woven' | 'kilim' | 'mondrian' | 'terrazzo' | 'deco-geo' | 'minimal';

export interface MovementPalette {
  wallLeft: string;
  wallRight: string;
  floor: string;
  grid: string;
  rug: string;
  rugStroke: string;
  rugAccent: string;
  sofaFill: string;
  sofaBack: string;
  cushionAccent: string;
  woodFill: string;
  woodStroke: string;
  shelfFill: string;
  accentFill: string;
  accentStroke: string;
  windowTint: string;
  featureWallAccent: string;
  floorFinish: FloorFinish;
  wallTreatment: WallTreatment;
  rugPattern: RugPattern;
}

export interface DesignMovement {
  id: string;
  number: number;
  name: string;
  period: string;
  era?: 'Historical' | '20th Century' | 'Contemporary & Global';
  summary: string;
  palette: MovementPalette;
  metricBias: {
    movement: number;
    light: number;
    space: number;
  };
}

export type PriorityMode = 'movement' | 'light' | 'space';

export interface LayoutAlternative {
  id: string;
  name: string;
  description: string;
  previewImageUrl: string;
  items: PlacedFurnitureItem[];
  metrics: LayoutMetrics;
}

export interface CatalogItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  widthCm: number;
  depthCm: number;
  icon: string;
  variant: PlacedFurnitureItem['variant'];
}

export interface AISuggestion {
  id: string;
  text: string;
  deltaLabel: string;
  verifiedOnly?: boolean;
  targetItemId?: string;
  applyMove?: { dx: number; dy: number; dRot: number };
}

export interface SamplePreset {
  id: 'nordic-living' | 'primary-bedroom' | 'compact-studio';
  name: string;
  roomType: RoomType;
  subtitle: string;
  thumbnailUrl: string;
  reviewImageUrl: string;
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  analysis: RoomArchitecturalAnalysis;
  detectedItems: DetectedFurnitureItem[];
  layouts: LayoutAlternative[];
}
