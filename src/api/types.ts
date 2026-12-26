export const ROOMFIT_CLASSES = [
  'wall',
  'door',
  'window',
  'bed',
  'sofa',
  'table',
  'chair',
  'wardrobe',
  'desk',
] as const;

export type RoomfitClass = (typeof ROOMFIT_CLASSES)[number];

export interface DriveAuthStatus {
  mode: 'oauth' | 'service_account' | 'api_key' | 'public_fallback';
  oauth_configured: boolean;
  oauth_connected: boolean;
  service_account_configured: boolean;
  api_key_configured: boolean;
}

export interface HealthResponse {
  status: string;
  device: string;
  default_drive_folder_id: string;
  drive_auth: DriveAuthStatus;
  kaggle_configured?: boolean;
  kaggle_datasets_count?: number;
  trained_weights_ready: boolean;
  active_weights: string | null;
  reference_images_count?: number;
}

// TODO: Confirm exact shape with ml/infer_yolo.py when available
export interface InferDetectionBox {
  id: string;
  class_name: RoomfitClass;
  bbox_norm: [number, number, number, number]; // [x, y, w, h] 0..1
  confidence?: number;
}

export interface ExtractedRoomRegion {
  id: string;
  name: string;
  room_type: string;
  bounds_norm: [number, number, number, number];
  dimensions_m: { widthM: number; lengthM: number; heightM?: number };
  detections: InferDetectionBox[];
  recommended_movement_id?: string;
  dynamics_note?: string;
}

export interface InferResponse {
  image_width?: number;
  image_height?: number;
  scale_px_per_m?: number;
  dimensions_m?: { widthM: number; lengthM: number; heightM?: number };
  detections?: InferDetectionBox[];
  rooms?: ExtractedRoomRegion[];
  // Optional pre-hydrated shapes if returned by ml/infer_yolo.py
  dimensions?: { width: number; length: number; height?: number };
  openings?: Array<Record<string, unknown>>;
  detected_items?: Array<Record<string, unknown>>;
  saved_image_path?: string;
  recommended_movement_id?: string;
  model_source?: string;
}

export interface BackendProjectRecord {
  id: string;
  name: string;
  source_kind: string;
  image_path: string | null;
  dimensions: { width: number; length: number; height?: number };
  openings: Array<Record<string, unknown>>;
  detected_items: Array<Record<string, unknown>>;
  selected_layout_id: string | null;
  selected_movement_id: string;
  editor_items: Array<Record<string, unknown>>;
  created_at?: string;
  updated_at?: string;
  rooms?: Array<Record<string, unknown>>;
  active_room_id?: string | null;
  wall_finish?: string | null;
  ceiling_finish?: string | null;
  curtain_style?: string | null;
  artwork_style?: string | null;
  time_of_day_hours?: number | null;
  theme_intensity?: string | null;
  schema_version?: number;
}

export interface GenerationMetadata {
  generationId: string;
  engine: string;
  modelVersion?: string;
  datasetIndexVersion?: string;
  providersUsed?: string[];
  fallbackUsed: boolean;
  fallbackReason?: string | null;
  infeasible?: boolean;
  conflictingConstraints?: Array<{ code: string; occurrences?: number; message?: string }>;
  candidateCount?: number;
  rejectedCount?: number;
  durationMs?: number;
  warnings?: string[];
  timestamp?: string;
}

export interface BackendLayoutResponseItem {
  id: string;
  name: string;
  strategy?: string;
  description: string;
  items: Array<Record<string, unknown>>;
  metrics: {
    movement: number;
    light: number;
    space: number;
    total: number;
    accessibility?: number;
    aesthetic?: number;
    functional?: number;
    preferences?: number;
    budget?: number | null;
    explanations?: string[];
    warnings?: string[];
    badge?: string;
  };
  valid?: boolean;
  violations?: Array<Record<string, unknown>>;
  explainable?: Record<string, unknown>;
}

export interface DriveInspectResponse {
  folder_id: string;
  auth_mode: string;
  total_files: number;
  image_count: number;
  label_count: number;
  has_labels: boolean;
  label_format: string;
  warning: string | null;
  annotation_tools: Array<{ name: string; url: string; note: string }>;
  preview_images: Array<{
    id: string;
    name: string;
    rel_path: string;
    size: number | null;
    thumbnail_url: string;
  }>;
}

export interface DriveDownloadResponse {
  folder_id: string;
  local_path: string;
  downloaded_files: number;
  image_count: number;
  has_labels: boolean;
  label_format: string;
  warning: string | null;
  errors: string[];
}

export interface DatasetInfo {
  id: string;
  drive_folder_id: string;
  image_count: number;
  has_labels: boolean;
  label_format: string;
  validation_report: {
    total_images: number;
    valid_labels?: number;
    corrupt_images?: number;
  } | null;
  split_counts: { train: number; val: number; test: number } | null;
  classes: string[];
  local_path: string;
  updated_at: string;
}

export interface PrepareDatasetResponse {
  dataset_id: string;
  has_labels: boolean;
  label_format: string;
  validation_report: { total_images: number };
  split_counts: { train: number; val: number; test: number };
  classes: string[];
}

export interface KaggleModelsResponse {
  datasets: Array<{
    id: string;
    image_count: number;
    has_labels: boolean;
    label_format: string;
    learned_summary: Record<string, unknown> | null;
    updated_at: string;
  }>;
  training_runs: TrainingRun[];
  models: {
    floorplan_priors_url: string;
    style_classifier_url: string;
    hf_dynamics_url?: string;
    prompt_editing_controlnet_url?: string;
    houzz_priors_url?: string;
    controlnet_models?: string[];
  };
}

export interface PromptEditResponse {
  prompt: string;
  action: 'add' | 'replace' | 'remove' | 'move' | 'style_shift';
  target_catalog_id: string | null;
  target_label: string | null;
  remove_keyword: string | null;
  anchor_keyword: string | null;
  relation: 'next_to' | 'in_front_of' | 'corner' | 'near_window' | 'auto';
  recommended_movement_id: string;
  patch?: AIParameterPatch;
  provider?: 'gemini' | 'openai' | 'huggingface' | 'deterministic-fallback';
  fallbackUsed?: boolean;
  fallbackReason?: string;
  controlnet_conditioning?: {
    seg_model: string;
    layout_model: string;
    prompt_dataset: string;
    caption_dataset: string;
    preserve_walls: boolean;
    preserve_floors: boolean;
  };
}

export interface TrainingRun {
  id: string;
  dataset_id: string;
  status: 'running' | 'completed' | 'failed';
  epochs: number;
  current_epoch: number;
  imgsz: number;
  batch_size: number;
  base_model: string;
  device: string;
  metrics_history: Array<{
    epoch: number;
    box_loss?: number;
    cls_loss?: number;
    map50?: number;
    map50_95?: number;
  }>;
  best_metrics: Record<string, number> | null;
  weights_path: string | null;
  error_message: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface AIParameterPatch {
  movementId?: string;
  wallColor?: string;
  wallFinish?: string;
  ceilingFinish?: string;
  floorFinish?: string;
  curtainStyle?: string;
  rugPattern?: string;
  artworkStyle?: string;
  lightingHours?: number;
  budgetInr?: number;
  lockedItemIds?: string[];
  lockWallMode?: boolean;
  lockFurnitureMode?: boolean;
  itemUpdates?: Array<{
    id: string;
    x?: number;
    y?: number;
    rotation?: number;
    catalogId?: string;
    referenceId?: string;
    customColors?: { primary: string; secondary: string; accent: string; wood: string };
    finishSlot?: string;
  }>;
  addItems?: Array<{
    catalogId: string;
    referenceId?: string;
    x?: number;
    y?: number;
    rotation?: number;
  }>;
  removeItemIds?: string[];
}

export interface GeminiDesignReasoning {
  roomType: string;
  designStyle: string;
  designConcept: string;
  colourPalette: {
    primary: string[];
    secondary: string[];
    accent: string[];
  };
  materials: string[];
  furnitureRecommendations: string[];
  lightingRecommendations: string[];
  spatialRelationships: string[];
  designProblems: string[];
  improvementSuggestions: string[];
  reasoningSummary: string;
}

export interface RedesignProposal {
  id: string;
  title: string;
  summary: string;
  issuesDetected: string[];
  rationale: string[];
  patch: AIParameterPatch;
  structuredReasoning?: GeminiDesignReasoning;
  projectedScoreDelta?: number;
  provider: 'gemini' | 'openai' | 'huggingface' | 'deterministic-fallback';
  fallbackUsed: boolean;
  fallbackReason?: string;
  consentNotice?: string;
}

export interface VisualEvaluationResult {
  aestheticScore: number;
  sufficient: boolean;
  retryRecommended: boolean;
  critiqueFindings: string[];
  suggestedPatch?: AIParameterPatch;
  provider: 'gemini' | 'openai' | 'deterministic-fallback';
  note: string;
}

export interface Cc0AssetRecord {
  id: string;
  name: string;
  provider: 'polyhaven' | 'ambientcg' | 'bundled-fallback';
  assetType: 'texture' | 'hdri' | 'model';
  license: 'CC0';
  attribution: string;
  previewUrl?: string;
  maps?: {
    map?: string;
    normalMap?: string;
    roughnessMap?: string;
    aoMap?: string;
  };
  hdriUrl?: string;
  modelUrl?: string;
  tags?: string[];
}
