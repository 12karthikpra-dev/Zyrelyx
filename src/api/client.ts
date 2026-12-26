import { mockApi } from './mock';
import type {
  BackendLayoutResponseItem,
  BackendProjectRecord,
  DatasetInfo,
  DriveAuthStatus,
  DriveDownloadResponse,
  DriveInspectResponse,
  HealthResponse,
  InferResponse,
  KaggleModelsResponse,
  PrepareDatasetResponse,
  PromptEditResponse,
  RedesignProposal,
  TrainingRun,
  VisualEvaluationResult,
} from './types';

const ENV = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {});
const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');

export const API_BASE_URL =
  ENV.VITE_API_URL?.replace(/\/$/, '') ||
  (isLocalHost
    ? 'http://127.0.0.1:8000'
    : ENV.VITE_SUPABASE_URL
      ? `${ENV.VITE_SUPABASE_URL.replace(/\/$/, '')}/functions/v1/roomfit-api`
      : 'https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api');

export const SUPABASE_PUBLISHABLE_KEY =
  ENV.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable__x2eaKaTaWy-tFTvjEd97g_HWRo1BSc';

export const USE_MOCK = ENV.VITE_USE_MOCK === 'true';

export class ApiError extends Error {
  status: number;
  detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; retries?: number } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetries = options.retries ?? 0;
  const headers = new Headers(init.headers || {});
  if (SUPABASE_PUBLISHABLE_KEY && !headers.has('apikey')) {
    headers.set('apikey', SUPABASE_PUBLISHABLE_KEY);
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const parentSignal = init.signal;
    const onParentAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) {
        window.clearTimeout(timer);
        throw new DOMException('Aborted', 'AbortError');
      }
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
    try {
      const res = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });
      if (!res.ok) {
        let detail = `Request failed (${res.status})`;
        try {
          const data = (await res.json()) as { detail?: string };
          if (data?.detail) detail = data.detail;
        } catch {
          // ignore non-json error bodies
        }
        const err = new ApiError(res.status, detail);
        if (res.status >= 500 && attempt < maxRetries) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
          continue;
        }
        throw err;
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (parentSignal?.aborted) throw err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
  throw lastError;
}

export const apiClient = {
  getHealth: (signal?: AbortSignal): Promise<HealthResponse> =>
    USE_MOCK ? mockApi.getHealth() : requestJson('/api/health', { signal }),

  listProjects: (signal?: AbortSignal): Promise<{ projects: BackendProjectRecord[] }> =>
    USE_MOCK ? mockApi.listProjects() : requestJson('/api/projects', { signal }),

  saveProject: (
    payload: BackendProjectRecord,
    signal?: AbortSignal
  ): Promise<BackendProjectRecord> =>
    USE_MOCK
      ? mockApi.saveProject(payload)
      : requestJson('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal,
        }),

  inferFloorplan: (file: File, signal?: AbortSignal): Promise<InferResponse> => {
    if (USE_MOCK) return mockApi.inferFloorplan(file);
    const fd = new FormData();
    fd.append('file', file);
    return requestJson('/api/infer', { method: 'POST', body: fd, signal });
  },

  fetchCadFromUrl: (
    url: string,
    signal?: AbortSignal
  ): Promise<{
    file_name: string;
    mime_type: string;
    is_dxf: boolean;
    is_svg: boolean;
    is_dwg: boolean;
    is_dwj?: boolean;
    text_content?: string;
    data_url?: string;
  }> =>
    requestJson('/api/cad/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    }),

  generateLayouts: (
    payload: {
      detected_items: Array<Record<string, unknown>>;
      dimensions: { width: number; length: number; height?: number; polygon?: Array<{ x: number; y: number }>; columns?: Array<Record<string, unknown>>; budgetInr?: number };
      openings: Array<Record<string, unknown>>;
      movement_bias?: Record<string, number>;
      movement_id?: string;
      requirement_prompt?: string;
      room_type?: string;
    },
    signal?: AbortSignal
  ): Promise<{
    layouts: BackendLayoutResponseItem[];
    generationId?: string;
    engine?: string;
    modelVersion?: string;
    datasetIndexVersion?: string;
    providersUsed?: string[];
    fallbackUsed?: boolean;
    infeasible?: boolean;
    conflictingConstraints?: Array<{ code: string; occurrences?: number; message?: string }>;
    candidateCount?: number;
    rejectedCount?: number;
    durationMs?: number;
    warnings?: string[];
  }> =>
    USE_MOCK
      ? mockApi.generateLayouts(payload)
      : requestJson(
          '/api/layouts/generate',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal,
          },
          { timeoutMs: 9000, retries: 1 },
        ),

  scoreLayout: (
    payload: {
      items: Array<Record<string, unknown>>;
      dimensions: { width: number; length: number; height?: number };
      openings: Array<Record<string, unknown>>;
      movement_id?: string;
    },
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> =>
    requestJson('/api/layouts/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    }),

  validateLayout: (
    payload: {
      items: Array<Record<string, unknown>>;
      dimensions: { width: number; length: number; height?: number };
      openings: Array<Record<string, unknown>>;
    },
    signal?: AbortSignal,
  ): Promise<{ valid: boolean; violations: Array<Record<string, unknown>>; blockingConstraints: Array<Record<string, unknown>> }> =>
    requestJson('/api/layouts/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    }),

  getDiagnostics: (token?: string, signal?: AbortSignal): Promise<Record<string, unknown>> =>
    requestJson('/api/diagnostics', {
      headers: token ? { 'x-diagnostics-token': token } : undefined,
      signal,
    }),

  // Lab endpoints
  getDriveAuthStatus: (): Promise<DriveAuthStatus> =>
    USE_MOCK ? mockApi.getDriveAuthStatus() : requestJson('/api/drive/auth-status'),

  getDriveOAuthUrl: (): Promise<{ auth_url: string; state: string }> =>
    USE_MOCK ? mockApi.getDriveOAuthUrl() : requestJson('/api/drive/oauth/url'),

  inspectDriveFolder: (folder_link_or_id: string): Promise<DriveInspectResponse> =>
    USE_MOCK
      ? mockApi.inspectDriveFolder(folder_link_or_id)
      : requestJson('/api/drive/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folder_link_or_id }),
        }),

  downloadDriveFolder: (
    folder_link_or_id: string,
    max_files?: number
  ): Promise<DriveDownloadResponse> =>
    USE_MOCK
      ? mockApi.downloadDriveFolder(folder_link_or_id)
      : requestJson('/api/drive/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folder_link_or_id, max_files }),
        }),

  prepareDataset: (
    dataset_id: string,
    augment: boolean,
    augment_copies: number
  ): Promise<PrepareDatasetResponse> =>
    USE_MOCK
      ? mockApi.prepareDataset(dataset_id)
      : requestJson('/api/dataset/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataset_id, augment, augment_copies }),
        }),

  uploadDatasetLabels: (
    dataset_id: string,
    file: File
  ): Promise<{ dataset_id: string; message: string }> => {
    if (USE_MOCK) return Promise.resolve({ dataset_id, message: `Mock saved ${file.name}` });
    const fd = new FormData();
    fd.append('file', file);
    return requestJson(`/api/dataset/${encodeURIComponent(dataset_id)}/upload-labels`, {
      method: 'POST',
      body: fd,
    });
  },

  getDataset: (dataset_id: string): Promise<DatasetInfo> =>
    USE_MOCK
      ? mockApi.getDataset(dataset_id)
      : requestJson(`/api/dataset/${encodeURIComponent(dataset_id)}`),

  startTraining: (payload: {
    dataset_id: string;
    epochs: number;
    imgsz: number;
    batch_size: number;
    base_model: string;
  }): Promise<{ run_id: string; status: string }> =>
    USE_MOCK
      ? mockApi.startTraining(payload)
      : requestJson('/api/train/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),

  listTrainingRuns: (): Promise<{ runs: TrainingRun[] }> =>
    USE_MOCK ? mockApi.listTrainingRuns() : requestJson('/api/train/runs'),

  getTrainingRun: (runId: string): Promise<TrainingRun> =>
    USE_MOCK
      ? mockApi.getTrainingRun(runId)
      : requestJson(`/api/train/runs/${encodeURIComponent(runId)}`),

  uploadWeights: (file: File): Promise<{ message: string; weights_path: string }> => {
    if (USE_MOCK) {
      return Promise.resolve({
        message: `Mock loaded ${file.name}`,
        weights_path: `data/models/${file.name}`,
      });
    }
    const fd = new FormData();
    fd.append('file', file);
    return requestJson('/api/train/upload-weights', { method: 'POST', body: fd });
  },

  getKaggleModels: (): Promise<KaggleModelsResponse> =>
    requestJson('/api/kaggle/models'),

  getIntegrationsStatus: (): Promise<{
    design_provider: string;
    flags: Record<string, boolean>;
    providers: Array<{
      id: string;
      name: string;
      env_var: string;
      model?: string;
      configured: boolean;
      masked_key?: string | null;
      docs_url?: string;
      role?: string;
      public_datasets_available?: boolean;
      public_fallback?: boolean;
    }>;
  }> => requestJson('/api/integrations/status'),

  getDatasetsCatalog: (): Promise<{
    datasets: Array<{
      id: string;
      source: string;
      slug: string;
      url: string;
      api_env: string;
      api_configured: boolean;
      image_count?: number;
      role: string;
      status: string;
    }>;
    count: number;
  }> => requestJson('/api/datasets/catalog'),

  getPolyHavenAssets: (type: 'textures' | 'hdris' | 'models' = 'textures'): Promise<{
    provider: string;
    type: string;
    assets: Array<{ id: string; name: string; categories?: string[]; tags?: string[] }>;
  }> => requestJson(`/api/assets/polyhaven?t=${encodeURIComponent(type)}`),

  inspectKaggleDataset: (slug: string): Promise<{
    slug: string;
    sample_count: number;
    has_more: boolean;
    files: Array<{ name: string; totalBytes?: number }>;
  }> =>
    requestJson('/api/kaggle/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    }),

  classifyImageStyle: (
    feature_vector: number[],
    signal?: AbortSignal
  ): Promise<{
    top_match?: { style_id: string; style_name: string; similarity: number };
    top_3?: Array<{ style_id: string; style_name: string; similarity: number }>;
    hf_calibrated?: boolean;
    controlnet_calibrated?: boolean;
    controlnet_backbones?: string[];
    dynamics?: {
      prompts?: string[];
      furniture?: Record<string, number>;
      condition_stats?: { edge_mean?: number; open_center_mean?: number; sym_mean?: number };
    } | null;
  }> =>
    requestJson('/api/kaggle/classify-style', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ feature_vector }),
      signal,
    }),

  interpretPromptEdit: (
    prompt: string,
    signal?: AbortSignal,
    context?: { items?: Array<Record<string, unknown>>; movement_id?: string }
  ): Promise<PromptEditResponse> =>
    requestJson('/api/ai/prompt-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, items: context?.items ?? [], movement_id: context?.movement_id }),
      signal,
    }),

  aiRedesignRoom: (
    payload: {
      items: Array<Record<string, unknown>>;
      dimensions: { width: number; length: number; height?: number };
      openings: Array<Record<string, unknown>>;
      movement_id?: string;
      room_type?: string;
      budget_inr?: number;
      instruction?: string;
      consent_granted?: boolean;
    },
    signal?: AbortSignal
  ): Promise<RedesignProposal> =>
    requestJson('/api/ai/redesign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    }),

  visualEvaluateRoom: (
    payload: {
      screenshot_data_url?: string;
      consent_granted?: boolean;
      movement_id: string;
      room_type?: string;
      dimensions: { width: number; length: number; height?: number };
      items: Array<Record<string, unknown>>;
      wall_color?: string;
    },
    signal?: AbortSignal
  ): Promise<VisualEvaluationResult> =>
    requestJson('/api/ai/visual-evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    }),

  getIntegrationsHealth: (): Promise<{
    status: string;
    activeModelVersion: string;
    furnitureModelsCount: number;
    datasetsCount: number;
    integrations?: {
      design_provider: string;
      providers: Array<{ id: string; name: string; configured: boolean; enabled?: boolean; model?: string }>;
    };
    missingCredentials: Array<{ id: string; name: string; env_var: string; docs_url?: string }>;
    telemetry?: {
      requests: number;
      failures: number;
      avgLatencyMs: number;
    };
  }> => requestJson('/api/integrations/health'),

  getMaterials: (category = 'wood'): Promise<{
    provider: string;
    category: string;
    count: number;
    materials: Array<{ id: string; name: string; provider?: string; thumbnail_url?: string; category?: string }>;
  }> => requestJson(`/api/materials?category=${encodeURIComponent(category)}`),

  getFurnitureCatalog: (category?: string): Promise<{ count: number; items: Array<Record<string, unknown>> }> =>
    requestJson(category ? `/api/furniture/catalog?category=${encodeURIComponent(category)}` : '/api/furniture/catalog'),

  generateFurniture3DModel: (payload: { prompt?: string; image_url?: string }): Promise<{ provider: string; data?: unknown; detail?: string }> =>
    requestJson('/api/furniture/generate-model', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  aiChat: (payload: { message: string; movement_id?: string }): Promise<{ reply: string; recommended_movement_id: string; provider?: string; patch?: Record<string, unknown> }> =>
    requestJson('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
};
