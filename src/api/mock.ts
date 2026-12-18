import { SAMPLE_PRESETS, buildPresetLayouts } from '../data/presets';
import { toBackendItems, toBackendOpenings } from './adapters';
import type {
  BackendLayoutResponseItem,
  BackendProjectRecord,
  DatasetInfo,
  DriveAuthStatus,
  DriveDownloadResponse,
  DriveInspectResponse,
  HealthResponse,
  InferResponse,
  PrepareDatasetResponse,
  TrainingRun,
} from './types';

let mockProjects: BackendProjectRecord[] = [
  {
    id: 'proj-nordic-01',
    name: SAMPLE_PRESETS[0].name,
    source_kind: 'sample',
    image_path: null,
    dimensions: { width: 4.8, length: 3.9, height: 2.8 },
    openings: toBackendOpenings(SAMPLE_PRESETS[0].openings, SAMPLE_PRESETS[0].dimensions),
    detected_items: toBackendItems(SAMPLE_PRESETS[0].detectedItems),
    selected_layout_id: 'space-optimised',
    selected_movement_id: 'scandinavian-modern',
    editor_items: toBackendItems(SAMPLE_PRESETS[0].detectedItems),
    updated_at: new Date(Date.now() - 3600 * 1000 * 4).toISOString(),
  },
];

let mockRuns: TrainingRun[] = [
  {
    id: 'run-demo-01',
    dataset_id: '1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q',
    status: 'completed',
    epochs: 50,
    current_epoch: 50,
    imgsz: 640,
    batch_size: 16,
    base_model: 'yolov8n.pt',
    device: 'cpu',
    metrics_history: [
      { epoch: 1, box_loss: 1.8, cls_loss: 2.1, map50: 0.22 },
      { epoch: 15, box_loss: 1.2, cls_loss: 1.3, map50: 0.51 },
      { epoch: 30, box_loss: 0.9, cls_loss: 0.95, map50: 0.68 },
      { epoch: 50, box_loss: 0.72, cls_loss: 0.78, map50: 0.76 },
    ],
    best_metrics: { map50: 0.76, map50_95: 0.52 },
    weights_path: 'data/models/roomfit_best.pt',
    error_message: null,
    created_at: new Date(Date.now() - 86400 * 1000).toISOString(),
    finished_at: new Date(Date.now() - 84000 * 1000).toISOString(),
  },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const mockApi = {
  async getHealth(): Promise<HealthResponse> {
    return {
      status: 'ok',
      device: 'cpu (mock)',
      default_drive_folder_id: '1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q',
      drive_auth: {
        mode: 'public_fallback',
        oauth_configured: false,
        oauth_connected: false,
        service_account_configured: false,
        api_key_configured: false,
      },
      trained_weights_ready: true,
      active_weights: 'roomfit_best.pt (mock)',
    };
  },

  async listProjects(): Promise<{ projects: BackendProjectRecord[] }> {
    await sleep(220);
    return { projects: [...mockProjects] };
  },

  async saveProject(payload: BackendProjectRecord): Promise<BackendProjectRecord> {
    await sleep(160);
    const updated = { ...payload, updated_at: new Date().toISOString() };
    mockProjects = [updated, ...mockProjects.filter((p) => p.id !== payload.id)].slice(0, 25);
    return updated;
  },

  async inferFloorplan(_file: File): Promise<InferResponse> {
    await sleep(900);
    return {
      image_width: 1000,
      image_height: 812,
      dimensions_m: { widthM: 4.8, lengthM: 3.9, heightM: 2.8 },
      detections: [
        { id: 'd1', class_name: 'door', bbox_norm: [0.11, 0.95, 0.19, 0.05] },
        { id: 'w1', class_name: 'window', bbox_norm: [0.0, 0.23, 0.05, 0.46] },
        { id: 's1', class_name: 'sofa', bbox_norm: [0.38, 0.36, 0.44, 0.23] },
        { id: 't1', class_name: 'table', bbox_norm: [0.47, 0.62, 0.25, 0.17] },
        { id: 'c1', class_name: 'chair', bbox_norm: [0.18, 0.45, 0.17, 0.21] },
        { id: 'wd1', class_name: 'wardrobe', bbox_norm: [0.74, 0.1, 0.23, 0.09] },
      ],
    };
  },

  async generateLayouts(payload: {
    detected_items: Array<Record<string, unknown>>;
    dimensions: { width: number; length: number; height?: number };
    openings: Array<Record<string, unknown>>;
    movement_bias?: Record<string, number>;
  }): Promise<{ layouts: BackendLayoutResponseItem[] }> {
    await sleep(500);
    const preset = SAMPLE_PRESETS[0];
    const dims = {
      widthM: payload.dimensions.width || 4.8,
      lengthM: payload.dimensions.length || 3.9,
      heightM: payload.dimensions.height || 2.8,
    };
    const layouts = buildPresetLayouts(
      preset.detectedItems.map((d) => ({
        id: d.id,
        catalogId: d.catalogId,
        name: d.name,
        category: d.category,
        widthM: d.widthM,
        depthM: d.depthM,
        heightM: d.heightM,
        shape: 'sofa',
        colorRole: 'primary',
        x: d.x,
        y: d.y,
        rotation: d.rotation,
      })),
      dims,
      preset.openings,
      payload.movement_bias
    );
    return {
      layouts: layouts.map((l) => ({
        id: l.id,
        name: l.name,
        description: l.description,
        items: toBackendItems(l.items),
        metrics: {
          movement: l.metrics.movement,
          light: l.metrics.light,
          space: l.metrics.space,
          total: l.metrics.total,
        },
      })),
    };
  },

  async getDriveAuthStatus(): Promise<DriveAuthStatus> {
    return (await mockApi.getHealth()).drive_auth;
  },

  async getDriveOAuthUrl(): Promise<{ auth_url: string; state: string }> {
    return { auth_url: '/lab/drive?drive_connected=1', state: 'mock' };
  },

  async inspectDriveFolder(id: string): Promise<DriveInspectResponse> {
    await sleep(300);
    return {
      folder_id: id,
      auth_mode: 'public_fallback',
      total_files: 64,
      image_count: 32,
      label_count: 32,
      has_labels: true,
      label_format: 'yolo',
      warning: null,
      annotation_tools: [],
      preview_images: [],
    };
  },

  async downloadDriveFolder(id: string): Promise<DriveDownloadResponse> {
    await sleep(500);
    return {
      folder_id: id,
      local_path: `data/raw/${id}`,
      downloaded_files: 64,
      image_count: 32,
      has_labels: true,
      label_format: 'yolo',
      warning: null,
      errors: [],
    };
  },

  async prepareDataset(id: string): Promise<PrepareDatasetResponse> {
    await sleep(400);
    return {
      dataset_id: id,
      has_labels: true,
      label_format: 'yolo',
      validation_report: { total_images: 32 },
      split_counts: { train: 22, val: 6, test: 4 },
      classes: ['wall', 'door', 'window', 'bed', 'sofa', 'table', 'chair', 'wardrobe', 'desk'],
    };
  },

  async getDataset(id: string): Promise<DatasetInfo> {
    return {
      id,
      drive_folder_id: id,
      image_count: 32,
      has_labels: true,
      label_format: 'yolo',
      validation_report: { total_images: 32 },
      split_counts: { train: 22, val: 6, test: 4 },
      classes: ['wall', 'door', 'window', 'bed', 'sofa', 'table', 'chair', 'wardrobe', 'desk'],
      local_path: `data/raw/${id}`,
      updated_at: new Date().toISOString(),
    };
  },

  async startTraining(payload: {
    dataset_id: string;
    epochs: number;
    imgsz: number;
    batch_size: number;
    base_model: string;
  }): Promise<{ run_id: string; status: string }> {
    const id = `run-${Date.now()}`;
    mockRuns = [
      {
        id,
        dataset_id: payload.dataset_id,
        status: 'running',
        epochs: payload.epochs,
        current_epoch: 1,
        imgsz: payload.imgsz,
        batch_size: payload.batch_size,
        base_model: payload.base_model,
        device: 'cpu',
        metrics_history: [{ epoch: 1, box_loss: 1.7, cls_loss: 2.0, map50: 0.2 }],
        best_metrics: null,
        weights_path: null,
        error_message: null,
        created_at: new Date().toISOString(),
        finished_at: null,
      },
      ...mockRuns,
    ];
    return { run_id: id, status: 'running' };
  },

  async listTrainingRuns(): Promise<{ runs: TrainingRun[] }> {
    return { runs: mockRuns };
  },

  async getTrainingRun(runId: string): Promise<TrainingRun> {
    const found = mockRuns.find((r) => r.id === runId) ?? mockRuns[0];
    if (found.status === 'running' && found.current_epoch < found.epochs) {
      found.current_epoch = Math.min(found.epochs, found.current_epoch + 5);
      found.metrics_history.push({
        epoch: found.current_epoch,
        box_loss: Number(Math.max(0.5, 1.8 - found.current_epoch * 0.025).toFixed(2)),
        cls_loss: Number(Math.max(0.6, 2.0 - found.current_epoch * 0.025).toFixed(2)),
        map50: Number(Math.min(0.85, 0.2 + found.current_epoch * 0.012).toFixed(2)),
      });
      if (found.current_epoch >= found.epochs) {
        found.status = 'completed';
        found.finished_at = new Date().toISOString();
      }
    }
    return { ...found };
  },
};
