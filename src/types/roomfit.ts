export type RoomShapePreset = 'rectangle' | 'l-left' | 'l-right' | 'bay-studio' | 't-alcove';

export interface ArchitecturalColumn {
  id: string;
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  label?: string;
}

export interface UtilityPoint {
  id: string;
  x: number;
  y: number;
  wall?: WallSide;
  kind: 'power' | 'plumbing' | 'tv' | 'ac';
}

export type RoomDimensions = {
  widthM: number;
  lengthM: number;
  heightM: number;
  shapePreset?: RoomShapePreset;
  polygon?: Array<{ x: number; y: number }>;
  columns?: ArchitecturalColumn[];
  electricalPoints?: UtilityPoint[];
  uncalibratedSource?: boolean;
  dimensionsConfirmed?: boolean;
  occupants?: number;
  budgetInr?: number;
  orientation?: 'N' | 'S' | 'E' | 'W';
};

export type OpeningKind = 'door' | 'window';
export type WallSide = 'top' | 'right' | 'bottom' | 'left';

export interface RoomOpening {
  id: string;
  kind: OpeningKind;
  wall: WallSide;
  offsetM: number;
  widthM: number;
  swingDirection?: 'inward' | 'outward' | 'sliding';
  label?: string;
}

export type FurnitureCategory = 'Seating' | 'Tables' | 'Beds' | 'Storage' | 'Decor';

export type FurnitureReferenceGroup =
  | 'Sofa'
  | 'Bed Furniture'
  | 'Coffee Table'
  | 'Dining Table'
  | 'Study Table'
  | 'Vanity'
  | 'Wardrobe'
  | 'Kitchen';

export type BedFurnitureSubGroup = 'Bed' | 'Nightstand';
export type FurniturePickerGroup = FurnitureReferenceGroup | BedFurnitureSubGroup | 'All';

export type FurnitureShape =
  | 'sofa'
  | 'chair'
  | 'table'
  | 'dining-table'
  | 'coffee-table'
  | 'vanity'
  | 'bed'
  | 'nightstand'
  | 'shelf'
  | 'wardrobe'
  | 'plant'
  | 'lamp'
  | 'desk'
  | 'kitchen';

export interface FurnitureCustomColors {
  primary: string;
  secondary: string;
  accent: string;
  wood: string;
}

export type MaterialFamily =
  | 'wood-light'
  | 'wood-medium'
  | 'wood-dark'
  | 'wood-painted'
  | 'linen-weave'
  | 'boucle'
  | 'velvet'
  | 'leather'
  | 'cane-rattan'
  | 'marble-stone'
  | 'concrete'
  | 'metal-brass'
  | 'metal-black'
  | 'metal-chrome'
  | 'lacquer'
  | 'glass'
  | 'terracotta-clay'
  | 'foliage';

export type FinishSlot =
  | 'upholstery'
  | 'timber'
  | 'metal'
  | 'stone'
  | 'lacquer'
  | 'woven-cane'
  | 'glass'
  | 'ceramic';

export interface FinishSlotBinding {
  slotName: string;
  material: MaterialFamily;
  rethemable: boolean;
  compatibleMaterials?: MaterialFamily[];
}

export interface FurnitureFinishSlots {
  primary: FinishSlotBinding;
  secondary?: FinishSlotBinding;
  wood?: FinishSlotBinding;
  accent?: FinishSlotBinding;
}

export interface FurnitureReferenceOption {
  id: string;
  group: FurnitureReferenceGroup;
  subGroup?: BedFurnitureSubGroup;
  catalogId: string;
  category: FurnitureCategory;
  name: string;
  imageUrl: string;
  widthM: number;
  depthM: number;
  heightM: number;
  shape: FurnitureShape;
  variantTag: string;
  colorRole: 'primary' | 'secondary' | 'accent' | 'wood';
  finishColors: FurnitureCustomColors;
  styleIds: string[];
  materialNote: string;
  modelUrl?: string;
  finishSlots?: FurnitureFinishSlots;
  compatibleMaterials?: MaterialFamily[];
}

export interface FurnitureCatalogItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  widthM: number;
  depthM: number;
  heightM: number;
  shape: FurnitureShape;
  colorRole: 'primary' | 'secondary' | 'accent' | 'wood';
  referenceGroup?: FurnitureReferenceGroup;
  defaultReferenceId?: string;
  referenceImageUrl?: string;
  variantTag?: string;
  modelUrl?: string;
  finishSlots?: FurnitureFinishSlots;
  compatibleMaterials?: MaterialFamily[];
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
  locked?: boolean;
  referenceId?: string;
  referenceImageUrl?: string;
  referenceGroup?: FurnitureReferenceGroup;
  variantTag?: string;
  customColors?: FurnitureCustomColors;
  modelUrl?: string;
  finishSlot?: string;
  finishSlots?: FurnitureFinishSlots;
  roomType?: RoomType;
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
  locked?: boolean;
  referenceId?: string;
  referenceImageUrl?: string;
  referenceGroup?: FurnitureReferenceGroup;
  variantTag?: string;
  customColors?: FurnitureCustomColors;
  modelUrl?: string;
  finishSlot?: string;
  finishSlots?: FurnitureFinishSlots;
  elevationM?: number;
  roomType?: RoomType;
}

export type GeometryViolationCode =
  | 'OUT_OF_BOUNDS'
  | 'WALL_INTERSECTION'
  | 'SOLID_OVERLAP'
  | 'FLOATING_ITEM'
  | 'DOOR_SWING_BLOCKED'
  | 'WINDOW_OBSTRUCTED'
  | 'CIRCULATION_BLOCKED'
  | 'WARDROBE_SWING_BLOCKED'
  | 'COLUMN_OBSTRUCTED'
  | 'LOCKED_ITEM_MODIFIED'
  | 'ROOM_RULE_VIOLATION';

export interface GeometryViolation {
  code: GeometryViolationCode;
  itemIds: string[];
  message: string;
  severity?: 'blocking' | 'warning';
}

export interface BlockingConstraint {
  code: GeometryViolationCode | 'ROOM_TOO_SMALL' | 'INSUFFICIENT_CLEARANCE';
  itemIds: string[];
  message: string;
  requiredM?: number;
  availableM?: number;
}

export interface FitConflictAlternative {
  itemId: string;
  itemName: string;
  reason: string;
  requiredM?: number;
  availableM?: number;
  suggestedAlternative?: {
    catalogId: string;
    name: string;
    widthM: number;
    depthM: number;
  };
}

export type ScoreCriterion =
  | 'spatialFunctionality'
  | 'circulationAccessibility'
  | 'furnitureCompatibility'
  | 'colourHarmony'
  | 'styleConsistency'
  | 'lightingUtilisation'
  | 'userPreferenceMatching';

export const DEFAULT_SCORE_WEIGHTS: Record<ScoreCriterion, number> = {
  spatialFunctionality: 0.25,
  circulationAccessibility: 0.20,
  furnitureCompatibility: 0.15,
  colourHarmony: 0.15,
  styleConsistency: 0.10,
  lightingUtilisation: 0.10,
  userPreferenceMatching: 0.05,
};

export const EXPLAINABLE_SCORE_WEIGHTS = DEFAULT_SCORE_WEIGHTS;

export interface ScoreCriterionDetail {
  score: number;
  weight: number;
  weighted: number;
  kind: 'geometric' | 'estimated';
  summary: string;
}

export interface ScoreSwapDiff {
  areaDeltaM2: number;
  previousAreaM2: number;
  nextAreaM2: number;
  scoreDelta: number;
  summary: string;
}

export interface ExplainableScore {
  total: number;
  breakdown: Record<ScoreCriterion, ScoreCriterionDetail>;
  explanations: string[];
  swapDiff?: ScoreSwapDiff;
}

export interface LayoutMetrics {
  movement: number;
  light: number;
  space: number;
  total: number;
  badge: 'Optimal' | 'Balanced' | 'Needs space';
  explainable?: ExplainableScore;
}

export interface LayoutOption {
  id: string;
  name: string;
  strategy: string;
  description: string;
  items: PlacedFurnitureItem[];
  metrics: LayoutMetrics;
  explainable?: ExplainableScore;
  violations?: GeometryViolation[];
  valid?: boolean;
  designConcept?: string;
  colourPalette?: {
    primary: string[];
    secondary: string[];
    accent: string[];
  };
  materialSelection?: string[];
  lightingRecommendations?: string[];
  spaceUtilisationPct?: number;
  estimatedBudgetInr?: number;
  advantages?: string[];
  tradeOffs?: string[];
  fitConflicts?: FitConflictAlternative[];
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
  'japandi',
  'industrial',
  'bohemian',
  'rustic',
  'mediterranean',
  'wabi-sabi',
  'indian-contemporary',
  'traditional-indian',
  'modern-luxury',
  'organic-modern',
] as const;

export type MovementId = (typeof CANONICAL_MOVEMENT_IDS)[number];

export type LegacyMovementId =
  | 'minimalist'
  | 'scandinavian'
  | 'modern'
  | 'traditional'
  | 'eclectic'
  | 'transitional'
  | 'rustic-farmhouse'
  | 'cottagecore'
  | 'shabby-chic'
  | 'dark-academia'
  | 'coastal';

export type AnyMovementId = MovementId | LegacyMovementId;

export type FloorFinish =
  | 'oak-planks'
  | 'concrete'
  | 'terrazzo'
  | 'parquet'
  | 'marble'
  | 'white-plane'
  | 'stone-tatami'
  | 'terracotta'
  | 'distressed-wood';

export type WallTreatment =
  | 'paneling'
  | 'slats'
  | 'concrete-seams'
  | 'color-block'
  | 'memphis'
  | 'clean-gallery'
  | 'exposed-brick'
  | 'plaster'
  | 'wainscot-floral'
  | 'library-panel';

export type RugPattern =
  | 'woven'
  | 'kilim'
  | 'mondrian'
  | 'terrazzo'
  | 'deco-geo'
  | 'minimal'
  | 'floral-quilt'
  | 'boho-layered';

export type StyleFamilyId =
  | 'classical-ornate'
  | 'craft-organic'
  | 'modernist-functional'
  | 'mid-century-minimal'
  | 'expressive-contemporary';

export type StyleFamily =
  | 'Classical & Ornate'
  | 'Craft & Organic'
  | 'Modernist & Functional'
  | 'Mid-Century & Minimal'
  | 'Expressive & Contemporary';

export interface StyleSpatialProfile {
  targetCoverage: number;
  wallMarginM: number;
  symmetryMode: 'strict' | 'balanced' | 'organic';
  organicAngleDeg: number;
  daylightPriority: number;
  loftOpenCenter?: boolean;
  cozyGrouping?: boolean;
  declutterBias?: boolean;
  plantWindowAffinity?: boolean;
}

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

export interface MovementLightingConfig {
  kelvin: number;
  intensity: number;
  ambientTint: string;
  fixtureCues: string[];
}

export interface MovementSixtyThirtyTen {
  dominant60: string;
  secondary30: string;
  accent10: string;
  undertone: 'warm' | 'cool' | 'neutral';
}

export interface MovementAestheticSpec {
  wallFinish: string;
  wallTexture: string;
  ceilingFinish: string;
  flooringMaterial: string;
  upholsteryMaterial: string;
  curtainStyle: string;
  carpetStyle: string;
  artworkStyle: string;
  decorativeElements: string[];
  indoorPlants: string[];
  textureCombinations: string[];
  architecturalCharacteristics: string[];
  materialLibrary: string[];
  furnitureRecommendations: string[];
  placementPreferences: string[];
  lighting: MovementLightingConfig;
  colorRule: MovementSixtyThirtyTen;
  recommendedWoodFinishes?: string[];
  furnitureSilhouettes?: string[];
  furnitureProportions?: string;
  metalFinishes?: string[];
  incompatibleElements?: string[];
}

export interface RoomAnalysisReport {
  roomType: RoomType;
  floorAreaM2: number;
  floorAreaSqFt: number;
  perimeterM: number;
  aspectRatio: number;
  ceilingHeightM: number;
  shapePreset: RoomShapePreset;
  doorCount: number;
  windowCount: number;
  daylightVectors: Array<{ wall: WallSide; azimuthDeg: number; spanM: number }>;
  doorClearZones: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; swingDirection: string }>;
  columns: ArchitecturalColumn[];
  electricalPoints: UtilityPoint[];
  existingItemCount: number;
  lockedItemIds: string[];
  occupants: number;
  budgetInr?: number;
  orientation: 'N' | 'S' | 'E' | 'W';
  requiresDimensionConfirmation: boolean;
  missingCriticalFields: string[];
  advisoryNotes: string[];
}

export interface DesignMovement {
  id: MovementId;
  familyId?: StyleFamilyId;
  backdropUrl?: string;
  name: string;
  family: StyleFamily;
  period: string;
  summary: string;
  aiDirectives: string;
  keywords: string[];
  floorFinish: FloorFinish;
  wallTreatment: WallTreatment;
  rugPattern: RugPattern;
  spatialProfile: StyleSpatialProfile;
  metricBias?: {
    movement?: number;
    light?: number;
    space?: number;
  };
  palette: MovementPalette;
  aesthetics?: MovementAestheticSpec;
  wallFinish?: string;
  ceilingFinish?: string;
  curtainStyle?: string;
  artworkStyle?: string;
}

export interface OverlaySettings {
  walkways: boolean;
  doorSwing: boolean;
  clearance: boolean;
  daylight: boolean;
  dimensions: boolean;
}

export type ThemeIntensity = 'off' | 'subtle' | 'full';

export type RoomType =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'dining'
  | 'study'
  | 'vanity-dressing'
  | 'studio';

export interface RoomZone {
  id: string;
  name: string;
  roomType: RoomType;
  boundsNorm?: [number, number, number, number];
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  detectedItems: DetectedItem[];
  layouts: LayoutOption[];
  selectedLayoutId: string;
  selectedMovementId: string;
  editorItems: PlacedFurnitureItem[];
  appliedSuggestions: string[];
  dynamicsNote?: string;
  wallFinish?: string;
  ceilingFinish?: string;
  curtainStyle?: string;
  artworkStyle?: string;
  carpetStyle?: string;
  wallColorOverride?: string;
  floorFinishOverride?: FloorFinish;
  polygon?: Array<{ x: number; y: number }>;
}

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
  rooms?: RoomZone[];
  activeRoomId?: string;
  maxStepIndex: number;
  savedAt: string;
  themeIntensity?: ThemeIntensity;
  overlays?: OverlaySettings;
  timeOfDayHours?: number;
  roomType?: RoomType;
  wallFinish?: string;
  ceilingFinish?: string;
  curtainStyle?: string;
  artworkStyle?: string;
  carpetStyle?: string;
  wallColorOverride?: string;
  floorFinishOverride?: FloorFinish;
  polygon?: Array<{ x: number; y: number }>;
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
