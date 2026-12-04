const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL || 'http://localhost:8000';

export interface BackendHealth {
  status: string;
  device: string;
  default_drive_folder_id: string;
  drive_auth: {
    mode: string;
    oauth_configured: boolean;
    oauth_connected: boolean;
    service_account_configured: boolean;
    api_key_configured: boolean;
  };
  trained_weights_ready: boolean;
  active_weights: string | null;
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

export interface DatasetPrepareResponse {
  dataset_id: string;
  ready_for_training: boolean;
  has_labels: boolean;
  label_format: string;
  validation_report: {
    total_images: number;
    valid_count: number;
    corrupt_count: number;
    tiny_count: number;
    duplicate_count: number;
    corrupt_files: Array<{ file: string; reason: string }>;
    tiny_files: Array<{ file: string; width: number; height: number }>;
    duplicate_files: Array<{ file: string; duplicate_of: string; type: string }>;
  };
  split_counts: { train: number; val: number; test: number };
  classes: string[];
  error?: string;
  annotation_tools?: Array<{ name: string; url: string; note: string }>;
}

export interface EpochMetric {
  epoch: number;
  box_loss: number;
  cls_loss: number;
  dfl_loss: number;
  precision: number;
  recall: number;
  map50: number;
  map50_95: number;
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
  metrics_history: EpochMetric[];
  best_metrics: {
    precision: number;
    recall: number;
    map50: number;
    map50_95: number;
  } | null;
  weights_path: string | null;
  error_message: string | null;
  created_at: string;
  finished_at: string | null;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore non-json errors
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const apiClient = {
  baseUrl: API_BASE,

  health: () => apiRequest<BackendHealth>('/api/health'),

  getOAuthUrl: () => apiRequest<{ auth_url: string; state: string }>('/api/drive/oauth/url'),

  inspectDrive: (folderLinkOrId: string) =>
    apiRequest<DriveInspectResponse>('/api/drive/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder_link_or_id: folderLinkOrId }),
    }),

  downloadDrive: (folderLinkOrId: string, maxFiles?: number) =>
    apiRequest<{
      folder_id: string;
      local_path: string;
      downloaded_files: number;
      image_count: number;
      has_labels: boolean;
      label_format: string;
      warning: string | null;
      annotation_tools: Array<{ name: string; url: string; note: string }>;
      errors: string[];
    }>('/api/drive/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder_link_or_id: folderLinkOrId, max_files: maxFiles || null }),
    }),

  prepareDataset: (datasetId: string, augment: boolean, augmentCopies: number) =>
    apiRequest<DatasetPrepareResponse>('/api/dataset/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset_id: datasetId, augment, augment_copies: augmentCopies }),
    }),

  uploadLabels: (datasetId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiRequest<{ dataset_id: string; message: string }>(`/api/dataset/${datasetId}/upload-labels`, {
      method: 'POST',
      body: form,
    });
  },

  startTraining: (params: {
    dataset_id: string;
    epochs: number;
    imgsz: number;
    batch_size: number;
    base_model: string;
  }) =>
    apiRequest<{ run_id: string; status: string }>('/api/train/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }),

  listTrainingRuns: () => apiRequest<{ runs: TrainingRun[] }>('/api/train/runs'),

  getTrainingRun: (runId: string) => apiRequest<TrainingRun>(`/api/train/runs/${runId}`),

  uploadWeights: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiRequest<{ message: string; weights_path: string }>('/api/train/upload-weights', {
      method: 'POST',
      body: form,
    });
  },

  inferFloorPlan: (
    file: File,
    opts?: {
      widthM?: number;
      lengthM?: number;
      heightM?: number;
      roomType?: string;
    }
  ) => {
    const form = new FormData();
    form.append('file', file);
    if (opts?.widthM) form.append('room_width_m', String(opts.widthM));
    if (opts?.lengthM) form.append('room_length_m', String(opts.lengthM));
    if (opts?.heightM) form.append('room_height_m', String(opts.heightM));
    if (opts?.roomType) form.append('room_type', opts.roomType);
    return apiRequest<{
      model_source: string;
      notice: string | null;
      dimensions: { width: number; length: number; height: number };
      openings: Array<{
        id: string;
        type: 'door' | 'window';
        label: string;
        wall: 'top' | 'bottom' | 'left' | 'right';
        offsetRatio: number;
        widthM: number;
      }>;
      analysis?: {
        geometry: string;
        cornersCount: number;
        flooring: string;
        ceiling: string;
        naturalLighting: string;
        structuralObstacles: string[];
        placementZones: string[];
        confirmed: boolean;
      };
      detected_items: Array<{
        id: string;
        name: string;
        category: 'Seating' | 'Tables' | 'Beds' | 'Storage' | 'Decor';
        widthCm: number;
        depthCm: number;
        included: boolean;
        icon: string;
        overlayBox: { topPct: number; leftPct: number; widthPct: number; heightPct: number };
      }>;
      design_pattern?: {
        source: string;
        learned_count: number;
        recommended_movement_id: string;
        recommended_layout_id: string;
        similarity: number;
      } | null;
    }>('/api/infer', {
      method: 'POST',
      body: form,
    });
  },

  generateLayouts: (payload: {
    detected_items: unknown[];
    dimensions: { width: number; length: number; height: number };
    openings: unknown[];
    movement_bias?: { movement: number; light: number; space: number };
  }) =>
    apiRequest<{
      layouts: Array<{
        id: string;
        name: string;
        description: string;
        items: unknown[];
        metrics: { movement: number; light: number; space: number; total: number };
      }>;
    }>('/api/layouts/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  saveProject: (payload: unknown) =>
    apiRequest('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
};
