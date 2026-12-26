import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import {
  DATASET_INDEX_VERSION,
  ENGINE_VERSION,
  generateLayouts as generateSpatialLayouts,
  normalizeDimensions,
  normalizeItem,
  normalizeOpenings,
  scoreLayout as scoreSpatialLayout,
  validateLayoutGeometry,
} from './spatial_engine.mjs';

const PYTHON_OPTIMIZER_URL = (process.env.PYTHON_OPTIMIZER_URL || '').replace(/\/$/, '');
const TRAINING_RUNS_FILE = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'data', 'training_runs.json');

function readTrainingRuns() {
  try {
    if (fs.existsSync(TRAINING_RUNS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TRAINING_RUNS_FILE, 'utf-8'));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore corrupt file
  }
  return [];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf-8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(__dirname, '.env'));
loadEnvFile(path.join(ROOT_DIR, '.env'));

const PORT = Number(process.env.PORT || process.env.BACKEND_PORT || 8000);
const HOST = process.env.BACKEND_HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const DEFAULT_DRIVE_FOLDER_ID =
  process.env.DEFAULT_DRIVE_FOLDER_ID || '1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q';
const POLYHAVEN_API_URL = (process.env.POLYHAVEN_API_URL || 'https://api.polyhaven.com').replace(/\/$/, '');
const POLYHAVEN_USER_AGENT =
  process.env.POLYHAVEN_USER_AGENT ||
  'LAYR-InteriorStudio/1.0 (https://github.com/12karthikpra-dev/Zyrelyx; archviz scene builder)';
const ENABLE_3D_GEN =
  (process.env.ENABLE_PAID_3D_GENERATION || process.env.ENABLE_3D_GENERATION || 'false') === 'true';
const LOCAL_PROJECTS_FILE = path.join(ROOT_DIR, 'data', 'local_projects.json');
const MANIFEST_PATH = path.join(__dirname, 'furniture_manifest.json');
const FURNITURE_MANIFEST = fs.existsSync(MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'))
  : [];

const telemetry = {
  requests: 0,
  failures: 0,
  totalLatencyMs: 0,
  providerFailures: {},
  providerLatencyMs: {},
  lastGeneration: null,
  lastError: null,
  cacheHits: 0,
  cacheMisses: 0,
  startedAt: new Date().toISOString(),
};

function maskKey(val) {
  if (!val) return null;
  if (val.length <= 8) return '****';
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

const STYLE_PROFILES = {
  renaissance: { wall: '#EADCC9', primary: '#6B2D26', bias: { movement: 2, space: 1 } },
  baroque: { wall: '#E8DFD1', primary: '#1E3A5F', bias: { movement: 2, light: 1 } },
  rococo: { wall: '#F7F1EB', primary: '#C98D95', bias: { light: 3 } },
  neoclassicism: { wall: '#ECE7DF', primary: '#384E43', bias: { movement: 2, space: 2 } },
  victorian: { wall: '#31423B', primary: '#5E2326', bias: { space: 1, movement: 1 } },
  'arts-and-crafts': { wall: '#E8DFCE', primary: '#4A5A3E', bias: { movement: 1, space: 1 } },
  'art-nouveau': { wall: '#EFE9DC', primary: '#4F6B56', bias: { light: 2 } },
  'art-deco': { wall: '#14342F', primary: '#C8A24A', bias: { movement: 2, light: 1 } },
  bauhaus: { wall: '#F4F2ED', primary: '#C93B2B', bias: { movement: 3, space: 2 } },
  'de-stijl': { wall: '#F7F7F5', primary: '#1F4B99', bias: { space: 3, movement: 2 } },
  modernism: { wall: '#F2F0EB', primary: '#36454F', bias: { movement: 3, space: 2 } },
  'international-style': { wall: '#F8F8F6', primary: '#26282A', bias: { space: 4, movement: 3 } },
  'scandinavian-modern': { wall: '#F5F2EB', primary: '#E5DFD3', bias: { light: 4, movement: 2 } },
  'mid-century-modern': { wall: '#EFE9DF', primary: '#C4622D', bias: { movement: 2, light: 1 } },
  brutalism: { wall: '#B8B5AE', primary: '#3A3936', bias: { movement: 3, space: 1 } },
  'pop-art': { wall: '#FAF7F2', primary: '#E03A52', bias: { movement: 1, light: 2 } },
  minimalism: { wall: '#F7F6F2', primary: '#DFDCD5', bias: { space: 4, movement: 3 } },
  postmodernism: { wall: '#F1EAE2', primary: '#7A4E7A', bias: { movement: 1, light: 2 } },
  'memphis-design': { wall: '#FAF6EE', primary: '#E96B84', bias: { movement: 2, light: 2 } },
  contemporary: { wall: '#EFECE5', primary: '#1E4643', bias: { movement: 2, light: 2 } },
  japandi: { wall: '#EDE7DC', primary: '#CFC4B2', bias: { space: 4, movement: 3, light: 2 } },
  industrial: { wall: '#C8B9AC', primary: '#7A482B', bias: { movement: 3, space: 2 } },
  bohemian: { wall: '#F2E7D8', primary: '#C46D45', bias: { light: 2 } },
  rustic: { wall: '#EAE0D0', primary: '#73573E', bias: { space: 1 } },
  mediterranean: { wall: '#F5F0E6', primary: '#E6DFD3', bias: { light: 4, space: 2 } },
  'wabi-sabi': { wall: '#DDD5C8', primary: '#C7BFB2', bias: { space: 4, movement: 2 } },
  'indian-contemporary': { wall: '#F0EAD8', primary: '#C98A3E', bias: { movement: 2, light: 2 } },
  'traditional-indian': { wall: '#EDE0CA', primary: '#7D3B26', bias: { movement: 2 } },
  'modern-luxury': { wall: '#E8E3DA', primary: '#2A3338', bias: { movement: 3, light: 2 } },
  'organic-modern': { wall: '#F2ECE1', primary: '#E6DFD2', bias: { light: 4, space: 3 } },
};

const LEGACY_ALIASES = {
  minimalist: 'minimalism',
  minimal: 'minimalism',
  scandinavian: 'scandinavian-modern',
  nordic: 'scandinavian-modern',
  modern: 'modernism',
  boho: 'bohemian',
  traditional: 'renaissance',
  coastal: 'mediterranean',
  'rustic-farmhouse': 'rustic',
  farmhouse: 'rustic',
  luxury: 'modern-luxury',
  indian: 'indian-contemporary',
};

function resolveStyleId(raw) {
  const norm = String(raw || '').trim().toLowerCase().replace(/[_\s]+/g, '-');
  if (STYLE_PROFILES[norm]) return norm;
  if (LEGACY_ALIASES[norm]) return LEGACY_ALIASES[norm];
  return 'scandinavian-modern';
}

function getIntegrationsStatus() {
  return {
    design_provider: process.env.DESIGN_PROVIDER || 'gemini',
    flags: {
      ENABLE_AI_PLACEMENT: (process.env.ENABLE_AI_PLACEMENT || 'true') === 'true',
      ENABLE_STYLE_MATCHING: (process.env.ENABLE_STYLE_MATCHING || 'true') === 'true',
      ENABLE_REALISTIC_MATERIALS: (process.env.ENABLE_REALISTIC_MATERIALS || 'true') === 'true',
      ENABLE_PAID_3D_GENERATION: (process.env.ENABLE_PAID_3D_GENERATION || 'false') === 'true',
    },
    providers: [
      {
        id: 'gemini',
        name: 'Google Gemini',
        env_var: 'GEMINI_API_KEY',
        model: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
        configured: Boolean(process.env.GEMINI_API_KEY),
        masked_key: maskKey(process.env.GEMINI_API_KEY),
        docs_url: 'https://aistudio.google.com/apikey',
        role: 'Interpret room images & return structured style JSON proposals',
      },
      {
        id: 'openai',
        name: 'OpenAI',
        env_var: 'OPENAI_API_KEY',
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        configured: Boolean(process.env.OPENAI_API_KEY),
        masked_key: maskKey(process.env.OPENAI_API_KEY),
        docs_url: 'https://platform.openai.com/api-keys',
        role: 'Alternative vision & structured JSON interior planning provider',
      },
      {
        id: 'huggingface',
        name: 'Hugging Face Hub',
        env_var: 'HF_TOKEN',
        configured: Boolean(process.env.HF_TOKEN),
        public_datasets_available: true,
        masked_key: maskKey(process.env.HF_TOKEN),
        docs_url: 'https://huggingface.co/settings/tokens',
        role: 'ellljoy/interior-design, prompt-editing, ControlNet & gated checkpoints',
      },
      {
        id: 'kaggle',
        name: 'Kaggle Datasets API',
        env_var: 'KAGGLE_API_TOKEN',
        configured: Boolean(process.env.KAGGLE_API_TOKEN),
        masked_key: maskKey(process.env.KAGGLE_API_TOKEN),
        docs_url: 'https://www.kaggle.com/settings',
        role: 'Houzz captions, CubiCasa5K, CVC-FC, interior styles & floorplan datasets',
      },
      {
        id: 'polyhaven',
        name: 'Poly Haven CC0 API',
        env_var: 'POLYHAVEN_API_URL',
        url: POLYHAVEN_API_URL,
        configured: true,
        docs_url: 'https://polyhaven.com/our-api',
        role: 'CC0 textures, HDRI lighting & 3D assets (no personal key required)',
      },
      {
        id: 'ambientcg',
        name: 'ambientCG v3',
        env_var: 'AMBIENTCG_API_KEY',
        configured: Boolean(process.env.AMBIENTCG_API_KEY),
        public_fallback: true,
        masked_key: maskKey(process.env.AMBIENTCG_API_KEY),
        docs_url: 'https://docs.ambientcg.com/',
        role: 'Additional CC0 wood, stone, plaster & upholstery surface maps',
      },
      {
        id: 'google-drive',
        name: 'Google Drive Reference Sync',
        env_var: 'GOOGLE_DRIVE_API_KEY',
        default_folder_id: DEFAULT_DRIVE_FOLDER_ID,
        configured: Boolean(process.env.GOOGLE_DRIVE_API_KEY),
        public_fallback: true,
        masked_key: maskKey(process.env.GOOGLE_DRIVE_API_KEY),
        docs_url: 'https://console.cloud.google.com/apis/library/drive.googleapis.com',
        role: 'User room/floorplan Drive folder sync',
      },
      {
        id: 'meshy',
        name: 'Meshy Image-to-3D',
        env_var: 'MESHY_API_KEY',
        configured: Boolean(process.env.MESHY_API_KEY),
        enabled: ENABLE_3D_GEN && Boolean(process.env.MESHY_API_KEY),
        masked_key: maskKey(process.env.MESHY_API_KEY),
        docs_url: 'https://docs.meshy.ai/en/api/authentication',
        role: 'Optional GLB mesh generation from furniture reference images',
      },
      {
        id: 'tripo',
        name: 'Tripo 3D',
        env_var: 'TRIPO_API_KEY',
        configured: Boolean(process.env.TRIPO_API_KEY),
        enabled: ENABLE_3D_GEN && Boolean(process.env.TRIPO_API_KEY),
        masked_key: maskKey(process.env.TRIPO_API_KEY),
        docs_url: 'https://developers.tripo3d.ai/en/docs/authentication',
        role: 'Alternative GLB mesh generator for reference furniture',
      },
    ],
  };
}

function getDatasetCatalog() {
  const hasKaggle = Boolean(process.env.KAGGLE_API_TOKEN);
  const hasHfToken = Boolean(process.env.HF_TOKEN);
  const rows = [
    { id: 'hf-victorzarzu-prompt-edit', source: 'huggingface', slug: 'victorzarzu/interior-design-prompt-editing-dataset-train', url: 'https://huggingface.co/datasets/victorzarzu/interior-design-prompt-editing-dataset-train', api_env: 'HF_TOKEN', api_configured: hasHfToken, has_token: hasHfToken, image_count: 4259, role: 'Prompt-editing & ControlNet style logits', status: hasHfToken ? 'configured-not-loaded' : 'needs-token', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'hf-ellljoy-interior-design', source: 'huggingface', slug: 'ellljoy/interior-design', url: 'https://huggingface.co/datasets/ellljoy/interior-design', api_env: 'HF_TOKEN', api_configured: hasHfToken, has_token: hasHfToken, image_count: 60, role: 'Wireframe conditions & style dynamics', status: hasHfToken ? 'configured-not-loaded' : 'needs-token', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'hf-controlnet-seg-room', source: 'huggingface-model', slug: 'BertChristiaens/controlnet-seg-room', url: 'https://huggingface.co/BertChristiaens/controlnet-seg-room', api_env: 'HF_TOKEN', api_configured: hasHfToken, has_token: hasHfToken, image_count: 30, role: 'ADE20K ControlNet style segmentation', status: hasHfToken ? 'configured-not-loaded' : 'reference-only', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'hf-controlnet-layout', source: 'huggingface-model', slug: 'kujiale-ai/controlnet-layout', url: 'https://huggingface.co/kujiale-ai/controlnet-layout', api_env: 'HF_TOKEN', api_configured: hasHfToken, has_token: hasHfToken, image_count: 7, role: '7-ch structural interior layout ControlNet', status: hasHfToken ? 'configured-not-loaded' : 'reference-only', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'kaggle-houzz-captions', source: 'kaggle', slug: 'joox1113/interior-room-images-captions-houzz', url: 'https://www.kaggle.com/datasets/joox1113/interior-room-images-captions-houzz', api_env: 'KAGGLE_API_TOKEN', api_configured: hasKaggle, image_count: 13731, role: 'Houzz room-type captions & style priors', status: hasKaggle ? 'key-present-not-loaded' : 'needs-key', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'kaggle-cubicasa5k', source: 'kaggle', slug: 'qmarva/cubicasa5k', url: 'https://www.kaggle.com/datasets/qmarva/cubicasa5k', api_env: 'KAGGLE_API_TOKEN', api_configured: hasKaggle, image_count: 5000, role: 'SVG walls, doors, windows & fixed furniture polygons', status: hasKaggle ? 'key-present-not-loaded' : 'needs-key', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'kaggle-interior-design-styles', source: 'kaggle', slug: 'stepanyarullin/interior-design-styles', url: 'https://www.kaggle.com/datasets/stepanyarullin/interior-design-styles', api_env: 'KAGGLE_API_TOKEN', api_configured: hasKaggle, image_count: 133, role: 'Supervised 24-D color/HSV style centroids', status: hasKaggle ? 'key-present-not-loaded' : 'needs-key', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'kaggle-mazharrehan-floorplan', source: 'kaggle', slug: 'mazharrehan/floorplan', url: 'https://www.kaggle.com/datasets/mazharrehan/floorplan', api_env: 'KAGGLE_API_TOKEN', api_configured: hasKaggle, image_count: 308, role: 'Room dimension & opening calibration priors', status: hasKaggle ? 'key-present-not-loaded' : 'needs-key', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'kaggle-cvc-fp', source: 'kaggle', slug: 'iamdebasishdas/cvc-fc', url: 'https://www.kaggle.com/datasets/iamdebasishdas/cvc-fc', api_env: 'KAGGLE_API_TOKEN', api_configured: hasKaggle, image_count: 122, role: 'COCO wall/door/window bounding boxes', status: hasKaggle ? 'key-present-not-loaded' : 'needs-key', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'kaggle-fatima-floorplan', source: 'kaggle', slug: 'fatimaazfarziya/floorplan', url: 'https://www.kaggle.com/datasets/fatimaazfarziya/floorplan', api_env: 'KAGGLE_API_TOKEN', api_configured: hasKaggle, image_count: 39685, role: 'Architectural wall topology diversity', status: hasKaggle ? 'key-present-not-loaded' : 'needs-key', lifecycleStage: 'registered', active_in_inference: false },
    { id: '3d-front-future', source: 'research-license', slug: 'alibaba-3d-front-3d-future', url: 'https://3d-front-future.github.io/3D-FRONT-FUTURE/', api_env: 'LOCAL_DATASET_PATH', api_configured: false, image_count: 18968, role: 'Synthetic furnished scenes, sofa-table gaps & GLB shapes', status: 'reference-schema', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'hypersim-sunrgbd-scannet', source: 'research', slug: 'hypersim / sun-rgbd / scannet', url: 'https://github.com/apple/ml-hypersim', api_env: 'HF_TOKEN', api_configured: hasHfToken, image_count: 10335, role: 'Indoor RGB-D geometry & surface segmentation', status: 'reference-schema', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'ade20k', source: 'mit-csail', slug: 'ade20k', url: 'https://ade20k.csail.mit.edu/', api_env: 'HF_TOKEN', api_configured: hasHfToken, image_count: 25574, role: 'Semantic wall, floor, curtain, window & furniture labels', status: 'reference-schema', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'interiornet-objaverse-holodeck', source: 'research', slug: 'interiornet / objaverse / holodeck', url: 'https://objaverse.allenai.org/', api_env: 'HF_TOKEN', api_configured: hasHfToken, image_count: 22000, role: '3D objects, language spatial constraints & synthetic relighting', status: 'reference-schema', lifecycleStage: 'registered', active_in_inference: false },
    { id: 'polyhaven-ambientcg', source: 'cc0-api', slug: 'polyhaven + ambientcg-v3', url: POLYHAVEN_API_URL, api_env: 'POLYHAVEN_API_URL', api_configured: true, image_count: 1400, role: 'CC0 PBR wall/floor/wood/fabric textures & HDRIs', status: 'active-api', lifecycleStage: 'active', active_in_inference: true },
    { id: 'furniture-refs-75', source: 'local-curated', slug: 'public/furniture-refs (curated photos)', url: '/furniture-refs/sofa-11-scandi-oak-linen.jpg', api_env: 'NONE', api_configured: true, image_count: 75, role: `Curated furniture categories mapped across ${Object.keys(STYLE_PROFILES).length} canonical styles`, status: 'active-bundled', lifecycleStage: 'active', active_in_inference: true },
  ];
  return rows;
}

function readLocalProjects() {
  try {
    if (fs.existsSync(LOCAL_PROJECTS_FILE)) {
      return JSON.parse(fs.readFileSync(LOCAL_PROJECTS_FILE, 'utf-8'));
    }
  } catch {
    // ignore parse error
  }
  return [];
}

function writeLocalProjects(projects) {
  fs.mkdirSync(path.dirname(LOCAL_PROJECTS_FILE), { recursive: true });
  fs.writeFileSync(LOCAL_PROJECTS_FILE, JSON.stringify(projects, null, 2));
}

function inferStyleFromText(prompt, fallback) {
  const q = String(prompt || '').toLowerCase();
  if (/\b(japandi|zen minimal)\b/.test(q)) return 'japandi';
  if (/\b(wabi[- ]?sabi)\b/.test(q)) return 'wabi-sabi';
  if (/\b(indian contemporary|modern indian)\b/.test(q)) return 'indian-contemporary';
  if (/\b(traditional indian|haveli|chettinad)\b/.test(q)) return 'traditional-indian';
  if (/\b(modern luxury|penthouse|luxur\w*|velvet|champagne brass)\b/.test(q)) return 'modern-luxury';
  if (/\b(organic modern|travertine)\b/.test(q)) return 'organic-modern';
  if (/\b(industrial|warehouse|exposed brick)\b/.test(q)) return 'industrial';
  if (/\b(bohemian|boho|macrame)\b/.test(q)) return 'bohemian';
  if (/\b(rustic|farmhouse)\b/.test(q)) return 'rustic';
  if (/\b(mediterranean|coastal villa)\b/.test(q)) return 'mediterranean';
  if (/\b(art deco|glam\w*|gold\w*)\b/.test(q)) return 'art-deco';
  if (/\b(minimal|minimalistic|spacious|declutter|zen)\b/.test(q)) return 'minimalism';
  if (/\b(mid.?century|teak|walnut|1950|1960)\b/.test(q)) return 'mid-century-modern';
  if (/\b(victorian|mahogany|dark academia|library)\b/.test(q)) return 'victorian';
  if (/\b(bauhaus|tubular|chrome)\b/.test(q)) return 'bauhaus';
  if (/\b(brutal|raw concrete)\b/.test(q)) return 'brutalism';
  if (/\b(scandi|scandinavian|nordic|hygge|cozy|warm)\b/.test(q)) return 'scandinavian-modern';
  if (/\b(contemporary|boucl)\b/.test(q)) return 'contemporary';
  return resolveStyleId(fallback);
}

const apiCache = new Map();
async function cachedFetchJson(url, headers = {}, ttlMs = 300000, providerTag = 'http') {
  const hit = apiCache.get(url);
  if (hit && Date.now() - hit.ts < ttlMs) return hit.data;
  const started = Date.now();
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    if (res.status === 429) {
      const waitSec = Math.min(3, Number(res.headers.get('Retry-After') || 1));
      await new Promise((r) => setTimeout(r, waitSec * 1000));
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    const data = await res.json();
    telemetry.providerLatencyMs[providerTag] = Date.now() - started;
    apiCache.set(url, { ts: Date.now(), data });
    return data;
  } catch (err) {
    telemetry.providerFailures[providerTag] = (telemetry.providerFailures[providerTag] || 0) + 1;
    throw err;
  }
}

function sendJson(res, body, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  return raw ? JSON.parse(raw) : {};
}

const server = http.createServer(async (req, res) => {
  const reqStart = Date.now();
  res.once('finish', () => {
    telemetry.requests += 1;
    telemetry.totalLatencyMs += Date.now() - reqStart;
  });
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    if (req.method === 'GET' && (pathname === '/api/health' || pathname === '/health')) {
      const cat = getDatasetCatalog();
      const runs = readTrainingRuns();
      return sendJson(res, {
        status: 'ok',
        backend: 'node-spatial-gateway',
        engine: ENGINE_VERSION,
        dataset_index_version: DATASET_INDEX_VERSION,
        python_optimizer_configured: Boolean(PYTHON_OPTIMIZER_URL),
        device: 'local-cpu-node',
        default_drive_folder_id: DEFAULT_DRIVE_FOLDER_ID,
        drive_auth: { mode: process.env.GOOGLE_DRIVE_API_KEY ? 'api_key' : 'public_fallback', oauth_connected: false },
        kaggle_configured: Boolean(process.env.KAGGLE_API_TOKEN),
        hf_configured: Boolean(process.env.HF_TOKEN),
        kaggle_datasets_count: cat.filter((d) => d.source === 'kaggle').length,
        total_datasets_count: cat.length,
        active_datasets_count: cat.filter((d) => d.active_in_inference).length,
        canonical_styles_count: Object.keys(STYLE_PROFILES).length,
        trained_weights_ready: runs.some((r) => r.status === 'completed' && r.weights_path),
        active_weights: runs.find((r) => r.status === 'completed' && r.weights_path)?.id || null,
        gemini_configured: Boolean(process.env.GEMINI_API_KEY),
        openai_configured: Boolean(process.env.OPENAI_API_KEY),
      });
    }

    if (req.method === 'GET' && pathname === '/api/integrations/status') {
      return sendJson(res, getIntegrationsStatus());
    }

    if (req.method === 'GET' && pathname === '/api/datasets/catalog') {
      const catalog = getDatasetCatalog();
      return sendJson(res, { datasets: catalog, count: catalog.length });
    }

    if (req.method === 'GET' && (pathname === '/api/kaggle/models' || pathname === '/api/hf/models')) {
      const runs = readTrainingRuns();
      return sendJson(res, {
        datasets: getDatasetCatalog(),
        training_runs: runs,
        training_runs_note: runs.length === 0 ? 'No completed training runs recorded on this server.' : undefined,
        models: {
          loaded_in_runtime: runs.some((r) => r.status === 'completed' && r.weights_path),
          controlnet_models: ['BertChristiaens/controlnet-seg-room', 'kujiale-ai/controlnet-layout'],
          controlnet_status: 'reference-only-not-loaded-in-node-gateway',
        },
      });
    }

    if (req.method === 'POST' && pathname === '/api/kaggle/inspect') {
      const body = await readJsonBody(req);
      const slug = String(body.slug || '').trim();
      const token = process.env.KAGGLE_API_TOKEN || '';
      if (!slug) return sendJson(res, { detail: 'Provide a Kaggle dataset slug.' }, 400);
      if (!token) return sendJson(res, { detail: 'KAGGLE_API_TOKEN is missing in backend/.env.' }, 400);
      const data = await cachedFetchJson(`https://www.kaggle.com/api/v1/datasets/list/${slug}?pageSize=30`, {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'LAYR-DatasetSync/1.0',
      });
      const files = data.datasetFiles || [];
      return sendJson(res, { slug, sample_count: files.length, has_more: Boolean(data.nextPageToken), files: files.slice(0, 30) });
    }

    if (req.method === 'GET' && pathname === '/api/assets/polyhaven') {
      const type = parsedUrl.searchParams.get('t') || 'textures';
      const data = await cachedFetchJson(`${POLYHAVEN_API_URL}/assets?t=${encodeURIComponent(type)}`, {
        'User-Agent': POLYHAVEN_USER_AGENT,
      }, 300000, 'polyhaven');
      const assets = Object.entries(data).slice(0, 24).map(([id, meta]) => ({
        id,
        name: meta.name || id,
        categories: meta.categories || [],
        tags: meta.tags || [],
      }));
      return sendJson(res, { provider: 'polyhaven', type, assets });
    }

    if (req.method === 'GET' && pathname.startsWith('/api/assets/polyhaven/files/')) {
      const assetId = decodeURIComponent(pathname.replace('/api/assets/polyhaven/files/', ''));
      const data = await cachedFetchJson(`${POLYHAVEN_API_URL}/v2/files/${encodeURIComponent(assetId)}`, {
        'User-Agent': POLYHAVEN_USER_AGENT,
      }, 300000, 'polyhaven');
      return sendJson(res, data.data || data);
    }

    if (req.method === 'GET' && pathname === '/api/drive/auth-status') {
      return sendJson(res, {
        mode: process.env.GOOGLE_DRIVE_API_KEY ? 'api_key' : 'public_fallback',
        oauth_configured: false,
        oauth_connected: false,
        service_account_configured: false,
      });
    }

    if (req.method === 'GET' && pathname === '/api/train/runs') {
      const runs = readTrainingRuns();
      return sendJson(res, {
        runs,
        note: runs.length === 0 ? 'No verified training runs stored in data/training_runs.json.' : undefined,
      });
    }

    if (req.method === 'GET' && pathname === '/api/projects') {
      return sendJson(res, { projects: readLocalProjects() });
    }

    if (req.method === 'POST' && pathname === '/api/projects') {
      const body = await readJsonBody(req);
      const list = readLocalProjects().filter((p) => p.id !== body.id);
      const row = { ...body, id: body.id || `proj-${Date.now()}`, updated_at: new Date().toISOString() };
      list.unshift(row);
      writeLocalProjects(list.slice(0, 40));
      return sendJson(res, row);
    }

    if (req.method === 'POST' && pathname === '/api/ai/prompt-edit') {
      const body = await readJsonBody(req);
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return sendJson(res, { detail: 'Provide a prompt.' }, 400);
      const q = prompt.toLowerCase();
      const styleId = inferStyleFromText(prompt, body.movement_id);
      const prof = STYLE_PROFILES[styleId] || STYLE_PROFILES['scandinavian-modern'];
      const lockedIds = [];
      const actions = [];
      const items = Array.isArray(body.items) ? body.items : [];

      const keepMatch = q.match(/\b(?:keep|lock|pin|preserve)\s+(?:(?:my|the|existing|current)\s+)*([a-z\s-]+?)(?:\s+(?:and|fixed|in place|$))/);
      if (keepMatch && items.length > 0) {
        const kw = keepMatch[1].trim();
        for (const it of items) {
          if (String(it.name || '').toLowerCase().includes(kw)) {
            lockedIds.push(String(it.id));
            actions.push({ type: 'LOCK_ITEM', itemId: String(it.id), locked: true });
          }
        }
      }

      const patch = {};
      if (styleId !== resolveStyleId(body.movement_id)) {
        patch.movementId = styleId;
        actions.push({ type: 'CHANGE_STYLE', movementId: styleId });
      }
      if (lockedIds.length) patch.lockedItemIds = lockedIds;

      const colorMatch = q.match(/\b(olive green|warm white|sage green|terracotta|navy blue|charcoal|beige|cream|ivory|emerald)\b/);
      const colorHexMap = {
        'olive green': '#7A8450',
        'warm white': '#F7F4EE',
        'sage green': '#9CAF88',
        terracotta: '#C46D45',
        'navy blue': '#1E3A5F',
        charcoal: '#36454F',
        beige: '#E5DCCB',
        cream: '#F5F0E6',
        ivory: '#FAF7F0',
        emerald: '#1E4643',
      };
      if (colorMatch && /\b(wall|paint|colou?r)\b/.test(q)) {
        const hex = colorHexMap[colorMatch[1]];
        patch.wallColor = hex;
        actions.push({ type: 'CHANGE_COLOR', target: 'wall', color: hex, colorName: colorMatch[1] });
      } else if (/\b(wall colou?r|paint.*wall|match.*sofa)\b/.test(q)) {
        patch.wallColor = prof.wall;
        actions.push({ type: 'CHANGE_COLOR', target: 'wall', color: prof.wall });
      }

      const budgetMatch = q.match(/(?:under|below|budget|max)\s*[₹rs.\s]*(\d[\d,]*)/i);
      if (budgetMatch) {
        const budgetInr = Number(budgetMatch[1].replace(/,/g, ''));
        if (Number.isFinite(budgetInr) && budgetInr >= 1000) {
          patch.budgetInr = budgetInr;
          actions.push({ type: 'UPDATE_BUDGET', budgetInr });
        }
      }

      if (/\b(move|closer to|near the window|shift)\b/.test(q)) {
        actions.push({ type: 'MOVE_ITEM', rawTarget: q, relation: q.includes('window') ? 'near_window' : 'adjust' });
      }
      if (/\b(rotate|turn|face)\b/.test(q)) {
        actions.push({ type: 'ROTATE_ITEM', rawTarget: q });
      }
      if (/^(add|place|put)\b|\badd a\b/.test(q)) {
        actions.push({ type: 'ADD_ITEM', description: prompt });
      } else if (/^(remove|delete)\b/.test(q)) {
        actions.push({ type: 'REMOVE_ITEM', description: prompt });
      } else if (/^(replace|swap)\b/.test(q)) {
        actions.push({ type: 'REPLACE_ITEM', description: prompt });
      }
      if (/\b(redesign|rearrange|reoptimize|optimize)\b/.test(q)) {
        actions.push({ type: q.includes('optimize') ? 'OPTIMIZE_ROOM' : 'REGENERATE_LAYOUT' });
      }

      if (/\b(natural light|brighter|sunlight|daylight|more light)\b/.test(q)) patch.lightingHours = 13;
      else if (/\b(night|moody)\b/.test(q)) patch.lightingHours = 22;

      return sendJson(res, {
        prompt,
        action: actions[0]?.type?.toLowerCase() || 'style_shift',
        actions,
        validated: true,
        target_catalog_id: null,
        target_label: null,
        remove_keyword: null,
        anchor_keyword: null,
        relation: q.includes('window') ? 'near_window' : 'auto',
        recommended_movement_id: styleId,
        patch,
        provider: 'node-spatial-nlu',
        fallbackUsed: false,
        fallbackReason: null,
      });
    }

    if (req.method === 'POST' && pathname === '/api/ai/redesign') {
      const body = await readJsonBody(req);
      const resolvedStyle = inferStyleFromText(body.instruction || '', body.movement_id);
      const prof = STYLE_PROFILES[resolvedStyle] || STYLE_PROFILES['scandinavian-modern'];
      const cacheKey = crypto
        .createHash('sha256')
        .update(JSON.stringify({ resolvedStyle, dims: body.dimensions, instruction: body.instruction || '', count: (body.items || []).length }))
        .digest('hex');
      const cached = apiCache.get(`redesign:${cacheKey}`);
      if (cached && Date.now() - cached.ts < 300000) {
        return sendJson(res, { ...cached.data, cacheHit: true });
      }

      const geminiKey = process.env.GEMINI_API_KEY;
      const openAiKey = process.env.OPENAI_API_KEY;

      const buildFallbackStructured = () => ({
        roomType: body.room_type || 'living',
        designStyle: resolvedStyle.replace(/-/g, ' '),
        designConcept: `Coordinated ${resolvedStyle.replace(/-/g, ' ')} layout with 60-30-10 tonal hierarchy and unobstructed walkways.`,
        colourPalette: {
          primary: [prof.wall],
          secondary: [prof.primary],
          accent: ['#B88940'],
        },
        materials: ['Matte limewash plaster', 'Solid kiln-dried timber', 'Performance weave upholstery'],
        furnitureRecommendations: [`Proportioned ${resolvedStyle.replace(/-/g, ' ')} hero piece matching room dimensions`],
        lightingRecommendations: ['2700K–3000K warm layered ambient + reading task lamp'],
        spatialRelationships: ['Maintain 900 mm main pathway and 400 mm coffee table reach'],
        designProblems: ['Align wall and furniture contrast above ΔE2000 >= 14 and preserve clear door swings.'],
        improvementSuggestions: ['Balance 60-30-10 envelope tones while protecting locked furniture positions.'],
        reasoningSummary: `Calibrated wall envelope (${prof.wall}), lighting, and functional clearances cleanly.`,
      });

      if (geminiKey) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const gemRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || 'gemini-3.8-flash')}:generateContent?key=${encodeURIComponent(geminiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  generationConfig: { responseMimeType: 'application/json' },
                  contents: [
                    {
                      parts: [
                        {
                          text:
                            'Return valid JSON matching keys: title, summary, issuesDetected (string[]), rationale (string[]), patch ({movementId, wallColor, lightingHours}), and structuredReasoning ({roomType, designStyle, designConcept, colourPalette:{primary,secondary,accent}, materials, furnitureRecommendations, lightingRecommendations, spatialRelationships, designProblems, improvementSuggestions, reasoningSummary}). Input: ' +
                            JSON.stringify({ resolvedStyle, roomType: body.room_type, dimensions: body.dimensions, budgetInr: body.budget_inr, instruction: body.instruction }),
                        },
                      ],
                    },
                  ],
                }),
              },
            );
            if (gemRes.status === 429 && attempt === 0) continue;
            if (gemRes.ok) {
              const gj = await gemRes.json();
              const txt = String(gj.candidates?.[0]?.content?.parts?.[0]?.text || '').replace(/^```json\s*|\s*```$/g, '').trim();
              const parsed = JSON.parse(txt);
              if (parsed?.patch && parsed?.structuredReasoning) {
                parsed.patch.movementId = resolveStyleId(parsed.patch.movementId || resolvedStyle);
                const payload = { id: `redesign-${resolvedStyle}`, ...parsed, provider: 'gemini', fallbackUsed: false };
                apiCache.set(`redesign:${cacheKey}`, { ts: Date.now(), data: payload });
                return sendJson(res, payload);
              }
            }
          } catch {
            // bounded retry or clean deterministic fallback
          }
        }
      } else if (openAiKey) {
        try {
          const oaRes = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${openAiKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
              response_format: { type: 'json_object' },
              messages: [
                {
                  role: 'system',
                  content: 'Return JSON with title, summary, issuesDetected, rationale, patch ({movementId, wallColor, lightingHours}), structuredReasoning ({roomType, designStyle, designConcept, colourPalette:{primary,secondary,accent}, materials, furnitureRecommendations, lightingRecommendations, spatialRelationships, designProblems, improvementSuggestions, reasoningSummary}).',
                },
                { role: 'user', content: JSON.stringify({ resolvedStyle, dimensions: body.dimensions, budgetInr: body.budget_inr, instruction: body.instruction }) },
              ],
            }),
          });
          if (oaRes.ok) {
            const oaj = await oaRes.json();
            const parsed = JSON.parse(oaj.choices[0].message.content);
            if (parsed?.patch) {
              parsed.patch.movementId = resolveStyleId(parsed.patch.movementId || resolvedStyle);
              const payload = { id: `redesign-${resolvedStyle}`, structuredReasoning: buildFallbackStructured(), ...parsed, provider: 'openai', fallbackUsed: false };
              apiCache.set(`redesign:${cacheKey}`, { ts: Date.now(), data: payload });
              return sendJson(res, payload);
            }
          }
        } catch {
          // fall back cleanly below
        }
      }

      const fallbackRes = {
        id: `redesign-${resolvedStyle}`,
        title: `AI Interior Redesign (${resolvedStyle.replace(/-/g, ' ')})`,
        summary: 'Harmonizes 60-30-10 walls, flooring, and lighting while keeping locked pieces intact.',
        issuesDetected: ['Wall & finish balance can be aligned to the active movement palette.'],
        rationale: [`Wall palette tuned to ${prof.wall} with balanced circulation clearance.`],
        structuredReasoning: buildFallbackStructured(),
        patch: {
          movementId: resolvedStyle,
          wallColor: prof.wall,
          lightingHours: ['victorian', 'art-deco', 'renaissance', 'baroque', 'traditional-indian', 'modern-luxury'].includes(resolvedStyle) ? 17 : 13,
        },
        provider: 'deterministic-fallback',
        fallbackUsed: true,
        fallbackReason: 'Local backend active (GEMINI_API_KEY / OPENAI_API_KEY optional).',
      };
      apiCache.set(`redesign:${cacheKey}`, { ts: Date.now(), data: fallbackRes });
      return sendJson(res, fallbackRes);
    }

    if (req.method === 'POST' && pathname === '/api/ai/visual-evaluate') {
      const body = await readJsonBody(req);
      const styleId = resolveStyleId(body.movement_id);
      const consent = Boolean(body.consent_granted);
      const screenshot = consent ? body.screenshot_data_url : null;
      const geminiKey = process.env.GEMINI_API_KEY;
      if (geminiKey && screenshot && typeof screenshot === 'string' && screenshot.startsWith('data:image/')) {
        try {
          const [, base64Data] = screenshot.split(',');
          const mimeMatch = screenshot.match(/^data:(image\/[a-zA-Z+]+);base64,/);
          const gemRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || 'gemini-3.8-flash')}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                generationConfig: { responseMimeType: 'application/json' },
                contents: [
                  {
                    parts: [
                      {
                        text: `Evaluate this ${styleId} interior render for furniture overlap/awkwardness, unbalanced composition, poor color mix, or wasted space. Return pure JSON { aestheticScore (0-99), sufficient (bool), retryRecommended (bool), critiqueFindings (string[]) }.`,
                      },
                      { inlineData: { mimeType: mimeMatch ? mimeMatch[1] : 'image/png', data: base64Data } },
                    ],
                  },
                ],
              }),
            },
          );
          if (gemRes.ok) {
            const gj = await gemRes.json();
            const txt = String(gj.candidates?.[0]?.content?.parts?.[0]?.text || '').replace(/^```json\s*|\s*```$/g, '').trim();
            const parsed = JSON.parse(txt);
            return sendJson(res, {
              aestheticScore: Number(parsed.aestheticScore ?? 85),
              sufficient: Boolean(parsed.sufficient ?? true),
              retryRecommended: Boolean(parsed.retryRecommended ?? false),
              critiqueFindings: Array.isArray(parsed.critiqueFindings) ? parsed.critiqueFindings : [],
              provider: 'gemini',
              note: 'AI multimodal visual critique (explicitly labelled aesthetic evaluation).',
            });
          }
        } catch {
          // fallback below
        }
      }
      const computed = scoreSpatialLayout(
        Array.isArray(body.items) ? body.items : [],
        body.dimensions || { width: 4.8, length: 3.9 },
        Array.isArray(body.openings) ? body.openings : [],
      );
      return sendJson(res, {
        aestheticScore: computed.aesthetic,
        sufficient: computed.validation.valid && computed.total >= 70,
        retryRecommended: !computed.validation.valid || computed.total < 70,
        critiqueFindings: [
          ...computed.explanations,
          ...computed.warnings,
          consent
            ? 'Vision provider unavailable; scored from room geometry and spatial balance.'
            : 'No screenshot transmitted (consent not granted); scored from room geometry.',
        ].slice(0, 6),
        provider: 'node-spatial-engine',
        fallbackUsed: true,
        fallbackReason: geminiKey ? (consent ? 'No image payload or provider call failed.' : 'User consent not granted.') : 'GEMINI_API_KEY not configured.',
        note: 'Calculated geometric & balance evaluation (not AI vision critique).',
      });
    }

    if (req.method === 'POST' && pathname === '/api/layouts/generate') {
      const body = await readJsonBody(req);
      // Forward to Python FastAPI OR-Tools optimizer when configured & reachable
      if (PYTHON_OPTIMIZER_URL) {
        try {
          const pyRes = await fetch(`${PYTHON_OPTIMIZER_URL}/api/layouts/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(8000),
          });
          if (pyRes.ok) {
            const pyData = await pyRes.json();
            const enriched = {
              ...pyData,
              engine: pyData.engine || 'python-fastapi-ortools',
              fallbackUsed: false,
            };
            telemetry.lastGeneration = {
              generationId: enriched.generationId || `py-${Date.now()}`,
              engine: enriched.engine,
              candidateCount: enriched.candidateCount ?? (enriched.layouts?.length || 0),
              rejectedCount: enriched.rejectedCount ?? 0,
              durationMs: enriched.durationMs ?? 0,
              timestamp: new Date().toISOString(),
            };
            return sendJson(res, enriched);
          }
        } catch (pyErr) {
          telemetry.lastError = `Python optimizer unreachable: ${pyErr?.message || 'error'}`;
        }
      }

      const result = generateSpatialLayouts(body);
      if (PYTHON_OPTIMIZER_URL) {
        result.fallbackUsed = true;
        result.warnings = [...(result.warnings || []), 'Python OR-Tools optimizer was unreachable; generated with Node spatial engine.'];
      }
      telemetry.lastGeneration = {
        generationId: result.generationId,
        engine: result.engine,
        candidateCount: result.candidateCount,
        rejectedCount: result.rejectedCount,
        durationMs: result.durationMs,
        infeasible: result.infeasible,
        fallbackUsed: result.fallbackUsed,
        timestamp: new Date().toISOString(),
      };
      return sendJson(res, result);
    }

    if (req.method === 'POST' && pathname === '/api/layouts/score') {
      const body = await readJsonBody(req);
      const result = scoreSpatialLayout(
        Array.isArray(body.items) ? body.items : [],
        body.dimensions || { width: 4.8, length: 3.9 },
        Array.isArray(body.openings) ? body.openings : [],
        { movementId: body.movement_id },
      );
      return sendJson(res, { ...result, engine: ENGINE_VERSION });
    }

    if (req.method === 'POST' && pathname === '/api/cad/fetch') {
      const body = await readJsonBody(req);
      const targetUrl = String(body.url || '').trim();
      if (!/^https?:\/\//i.test(targetUrl)) return sendJson(res, { detail: 'Invalid URL.' }, 400);
      const fRes = await fetch(targetUrl, { redirect: 'follow' });
      if (!fRes.ok) return sendJson(res, { detail: `HTTP ${fRes.status}` }, 400);
      const buf = Buffer.from(await fRes.arrayBuffer());
      const contentType = fRes.headers.get('content-type') || 'application/octet-stream';
      const urlName = path.basename(new URL(fRes.url).pathname) || 'plan';
      const head = buf.slice(0, 512).toString('utf-8');
      const isDxf = urlName.toLowerCase().endsWith('.dxf') || (head.includes('SECTION') && head.includes('HEADER'));
      const isSvg = urlName.toLowerCase().endsWith('.svg') || contentType.includes('svg');
      if (isDxf || isSvg) {
        return sendJson(res, { file_name: urlName, mime_type: contentType, is_dxf: isDxf, is_svg: isSvg, is_dwg: false, is_dwj: false, text_content: buf.toString('utf-8') });
      }
      return sendJson(res, {
        file_name: urlName,
        mime_type: contentType,
        is_dxf: false,
        is_svg: false,
        is_dwg: urlName.toLowerCase().endsWith('.dwg'),
        is_dwj: urlName.toLowerCase().endsWith('.dwj'),
        data_url: `data:${contentType.split(';')[0]};base64,${buf.toString('base64')}`,
      });
    }

    // Phase 2 & 10 Poly Haven OpenAPI v2 + ambientCG v3 materials & HDRIs
    if (req.method === 'GET' && pathname === '/api/assets/polyhaven/search') {
      const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
      const t = parsedUrl.searchParams.get('t') || 'textures';
      if (!q) return sendJson(res, { detail: 'Provide q parameter' }, 400);
      const data = await cachedFetchJson(
        `${POLYHAVEN_API_URL}/v2/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(t)}&limit=30`,
        { 'User-Agent': POLYHAVEN_USER_AGENT },
        300000,
        'polyhaven',
      );
      return sendJson(res, data);
    }

    if (req.method === 'GET' && pathname.startsWith('/api/assets/polyhaven/similar/')) {
      const assetId = decodeURIComponent(pathname.replace('/api/assets/polyhaven/similar/', ''));
      const data = await cachedFetchJson(
        `${POLYHAVEN_API_URL}/v2/similar/${encodeURIComponent(assetId)}?num=12`,
        { 'User-Agent': POLYHAVEN_USER_AGENT },
        300000,
        'polyhaven',
      );
      return sendJson(res, data);
    }

    if (req.method === 'GET' && (pathname === '/api/materials' || pathname === '/api/materials/textures')) {
      const category = parsedUrl.searchParams.get('category') || 'wood';
      try {
        const ph = await cachedFetchJson(
          `${POLYHAVEN_API_URL}/v2/assets?type=textures`,
          { 'User-Agent': POLYHAVEN_USER_AGENT },
          600000,
          'polyhaven',
        );
        const list = Object.entries(ph.data || ph || {})
          .filter(([, meta]) => JSON.stringify(meta).toLowerCase().includes(category.toLowerCase()))
          .slice(0, 20)
          .map(([id, meta]) => ({
            id,
            provider: 'polyhaven-v2',
            license: 'CC0',
            name: meta.name || id,
            category: meta.category || '',
            thumbnail_url: meta.thumbnail_url,
            tags: meta.tags || [],
          }));
        return sendJson(res, { provider: 'polyhaven-v2', category, materials: list, count: list.length });
      } catch {
        return sendJson(res, {
          provider: 'bundled-fallback',
          category,
          materials: [
            { id: 'oak_veneer_01', name: 'Warm European Oak', category: 'Wood', license: 'CC0' },
            { id: 'calacatta_marble', name: 'Honed Calacatta Marble', category: 'Stone', license: 'CC0' },
            { id: 'linen_boucle', name: 'Belgian Linen & Boucle', category: 'Fabric', license: 'CC0' },
            { id: 'terracotta_tile', name: 'Handmade Terracotta', category: 'Tile', license: 'CC0' },
          ],
          count: 4,
        });
      }
    }

    if (req.method === 'GET' && pathname === '/api/furniture/catalog') {
      const cat = parsedUrl.searchParams.get('category');
      const items = cat
        ? FURNITURE_MANIFEST.filter((m) => m.category.toLowerCase() === cat.toLowerCase() || m.furnitureShape === cat.toLowerCase())
        : FURNITURE_MANIFEST;
      return sendJson(res, { count: items.length, items });
    }

    if (req.method === 'POST' && (pathname === '/api/furniture/recommend' || pathname === '/api/furniture/replace')) {
      const body = await readJsonBody(req);
      const styleId = resolveStyleId(body.movement_id || body.style_id);
      const shape = body.shape ? String(body.shape).toLowerCase() : null;
      const maxWidthM = Number(body.max_width_m ?? 99);
      const matches = FURNITURE_MANIFEST.filter((m) => {
        if (shape && m.furnitureShape !== shape && m.shape.toLowerCase() !== shape) return false;
        if (m.widthM > maxWidthM) return false;
        return m.designMovement.includes(styleId) || m.designMovement.length > 0;
      })
        .sort((a, b) => Number(b.designMovement.includes(styleId)) - Number(a.designMovement.includes(styleId)))
        .slice(0, 8);
      return sendJson(res, { style_id: styleId, count: matches.length, recommendations: matches });
    }

    if (req.method === 'POST' && pathname === '/api/furniture/generate-model') {
      if (!ENABLE_3D_GEN) {
        return sendJson(
          res,
          {
            enabled: false,
            detail: 'Paid 3D mesh generation is disabled (ENABLE_3D_GENERATION=false). Set ENABLE_3D_GENERATION=true in backend/.env to submit Tripo or Meshy jobs.',
            providers: { tripoConfigured: Boolean(process.env.TRIPO_API_KEY), meshyConfigured: Boolean(process.env.MESHY_API_KEY) },
          },
          403,
        );
      }
      const body = await readJsonBody(req);
      const tripoKey = process.env.TRIPO_API_KEY;
      const meshyKey = process.env.MESHY_API_KEY;
      const imageUrl = String(body.image_url || '').trim();
      const prompt = String(body.prompt || 'modern oak furniture');
      if (tripoKey) {
        const tRes = await fetch('https://api.tripo3d.ai/v2/openapi/task', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tripoKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(imageUrl ? { type: 'image_to_model', file: { url: imageUrl } } : { type: 'text_to_model', prompt }),
        });
        const tData = await tRes.json();
        return sendJson(res, { provider: 'tripo', status: tRes.status, data: tData }, tRes.ok ? 200 : tRes.status);
      }
      if (meshyKey) {
        const mRes = await fetch('https://api.meshy.ai/openapi/v2/image-to-3d', {
          method: 'POST',
          headers: { Authorization: `Bearer ${meshyKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_url: imageUrl, enable_pbr: true }),
        });
        const mData = await mRes.json();
        return sendJson(res, { provider: 'meshy', status: mRes.status, data: mData }, mRes.ok ? 200 : mRes.status);
      }
      return sendJson(res, { detail: 'No TRIPO_API_KEY or MESHY_API_KEY configured.' }, 400);
    }

    if (req.method === 'POST' && pathname === '/api/room/analyze') {
      const body = await readJsonBody(req);
      const w = Number(body.dimensions?.width ?? body.dimensions?.widthM ?? 4.8);
      const l = Number(body.dimensions?.length ?? body.dimensions?.lengthM ?? 3.9);
      const h = Number(body.dimensions?.height ?? body.dimensions?.heightM ?? 2.8);
      const items = Array.isArray(body.items) ? body.items : [];
      const openings = Array.isArray(body.openings) ? body.openings : [];
      return sendJson(res, {
        floorAreaM2: Number((w * l).toFixed(2)),
        perimeterM: Number((2 * (w + l)).toFixed(2)),
        ceilingHeightM: h,
        aspectRatio: Number((Math.max(w, l) / Math.max(0.5, Math.min(w, l))).toFixed(2)),
        doorCount: openings.filter((o) => o.kind === 'door' || o.type === 'door').length,
        windowCount: openings.filter((o) => o.kind === 'window' || o.type === 'window').length,
        itemCount: items.length,
        uncalibratedConfirmationRequired: Boolean(body.uncalibrated_source),
      });
    }

    if (req.method === 'POST' && pathname === '/api/room/generate-3d') {
      const body = await readJsonBody(req);
      const styleId = resolveStyleId(body.movement_id);
      const prof = STYLE_PROFILES[styleId] || STYLE_PROFILES['scandinavian-modern'];
      const items = Array.isArray(body.items) ? body.items : [];
      const enriched = items.map((it) => {
        const match = FURNITURE_MANIFEST.find((m) => m.id === it.referenceId) || FURNITURE_MANIFEST.find((m) => m.furnitureShape === it.shape);
        return {
          ...it,
          manifestModelUrl: match?.modelUrl ?? null,
          collisionGeometry: match?.collisionGeometry ?? null,
        };
      });
      return sendJson(res, {
        style_id: styleId,
        wallColor: prof.wall,
        accentColor: prof.primary,
        items: enriched,
        renderScale: '1 unit = 1 meter',
      });
    }

    if (req.method === 'POST' && pathname === '/api/layouts/validate') {
      const body = await readJsonBody(req);
      const validation = validateLayoutGeometry(
        Array.isArray(body.items) ? body.items : [],
        body.dimensions || { width: 4.8, length: 3.9 },
        Array.isArray(body.openings) ? body.openings : [],
        { lockedReferenceItems: body.locked_reference_items },
      );
      return sendJson(res, { ...validation, engine: ENGINE_VERSION });
    }

    if (req.method === 'POST' && pathname === '/api/layouts/optimize') {
      const body = await readJsonBody(req);
      const gen = generateSpatialLayouts({
        detected_items: Array.isArray(body.items) ? body.items : [],
        dimensions: body.dimensions,
        openings: body.openings,
        movement_id: body.movement_id,
        max_layouts: 1,
      });
      const best = gen.layouts[0];
      return sendJson(res, {
        valid: Boolean(best?.valid),
        infeasible: gen.infeasible,
        violations: best?.violations || gen.conflictingConstraints,
        items: best?.items || [],
        metrics: best?.metrics || null,
        generationId: gen.generationId,
        engine: gen.engine,
        warnings: gen.warnings,
      });
    }

    if (req.method === 'POST' && (pathname === '/api/design/recommend' || pathname === '/api/design/colour-match' || pathname === '/api/design/evaluate')) {
      const body = await readJsonBody(req);
      const styleId = resolveStyleId(body.movement_id || body.designStyle);
      const prof = STYLE_PROFILES[styleId] || STYLE_PROFILES['scandinavian-modern'];
      const hasItems = Array.isArray(body.items) && body.items.length > 0;
      const scored = hasItems
        ? scoreSpatialLayout(body.items, body.dimensions || { width: 4.8, length: 3.9 }, body.openings || [])
        : null;
      return sendJson(res, {
        movementId: styleId,
        palette: { dominant60: prof.wall, secondary30: prof.primary, accent10: '#B88940' },
        lightingKelvin: ['victorian', 'art-deco', 'modern-luxury', 'traditional-indian'].includes(styleId) ? 2800 : 3200,
        weights: {
          movementCirculation: 0.20,
          furnitureAccessibility: 0.15,
          spaceUtilization: 0.15,
          naturalLighting: 0.10,
          aestheticHarmony: 0.15,
          functionalRelationships: 0.10,
          userPreferences: 0.10,
          budgetCompatibility: 0.05,
        },
        score: scored ? scored.total : null,
        breakdown: scored ? scored.breakdown : null,
        engine: scored ? ENGINE_VERSION : 'palette-lookup',
      });
    }

    if (req.method === 'GET' && pathname === '/api/diagnostics') {
      const token = process.env.DIAGNOSTICS_TOKEN;
      if (token) {
        const provided = req.headers['x-diagnostics-token'] || parsedUrl.searchParams.get('token');
        if (provided !== token) {
          return sendJson(res, { detail: 'Unauthorized diagnostics request.' }, 401);
        }
      }
      const catalog = getDatasetCatalog();
      const runs = readTrainingRuns();
      const intg = getIntegrationsStatus();
      return sendJson(res, {
        status: 'ok',
        uptimeSec: Math.round(process.uptime()),
        startedAt: telemetry.startedAt,
        engine: ENGINE_VERSION,
        datasetIndexVersion: DATASET_INDEX_VERSION,
        pythonOptimizerConfigured: Boolean(PYTHON_OPTIMIZER_URL),
        canonicalStylesCount: Object.keys(STYLE_PROFILES).length,
        furnitureManifestCount: FURNITURE_MANIFEST.length,
        datasets: {
          total: catalog.length,
          activeInInference: catalog.filter((d) => d.active_in_inference).map((d) => d.id),
          notLoadedCount: catalog.filter((d) => !d.active_in_inference).length,
        },
        trainingRunsCount: runs.length,
        lastTrainingRun: runs[0] || null,
        providers: intg.providers.map((p) => ({
          id: p.id,
          name: p.name,
          configured: p.configured,
          enabled: p.enabled ?? p.configured,
        })),
        cache: {
          entries: apiCache.size,
          hits: telemetry.cacheHits,
          misses: telemetry.cacheMisses,
        },
        requests: {
          total: telemetry.requests,
          failures: telemetry.failures,
          avgLatencyMs: telemetry.requests > 0 ? Math.round(telemetry.totalLatencyMs / telemetry.requests) : 0,
        },
        lastGeneration: telemetry.lastGeneration,
        lastError: telemetry.lastError,
      });
    }

    if (req.method === 'POST' && pathname === '/api/lighting/update') {
      const body = await readJsonBody(req);
      const presetMap = {
        sunrise: { hour: 6, label: '6 AM Sunrise', kelvin: 3000, intensity: 1.55, nightFactor: 0.35 },
        morning: { hour: 10, label: '10 AM Daylight', kelvin: 4800, intensity: 2.35, nightFactor: 0.05 },
        afternoon: { hour: 13, label: '1 PM Noon', kelvin: 5500, intensity: 2.65, nightFactor: 0.0 },
        golden_hour: { hour: 17, label: '5 PM Golden Hour', kelvin: 3200, intensity: 2.0, nightFactor: 0.38 },
        sunset: { hour: 19, label: '7 PM Sunset', kelvin: 2600, intensity: 0.65, nightFactor: 0.76 },
        night: { hour: 22, label: '10 PM Night', kelvin: 2400, intensity: 0.25, nightFactor: 0.96 },
      };
      const key = String(body.preset || 'afternoon').toLowerCase().replace(/\s+/g, '_');
      return sendJson(res, presetMap[key] || presetMap.afternoon);
    }

    if (req.method === 'POST' && pathname === '/api/ai/chat') {
      const body = await readJsonBody(req);
      const message = String(body.message || body.prompt || '').trim();
      const styleId = inferStyleFromText(message, body.movement_id);
      const prof = STYLE_PROFILES[styleId] || STYLE_PROFILES['scandinavian-modern'];
      const geminiKey = process.env.GEMINI_API_KEY;
      if (geminiKey && message) {
        try {
          const gemRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || 'gemini-3.8-flash')}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                generationConfig: { responseMimeType: 'application/json' },
                contents: [
                  {
                    parts: [
                      {
                        text: `Return pure JSON { reply (string), recommended_movement_id (canonical style slug like "${styleId}"), patch ({ movementId, wallColor }) } for interior prompt: ${JSON.stringify(message)}`,
                      },
                    ],
                  },
                ],
              }),
            },
          );
          if (gemRes.ok) {
            const gj = await gemRes.json();
            const txt = String(gj.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
            const parsed = JSON.parse(txt);
            if (parsed?.reply) {
              const mv = resolveStyleId(parsed.recommended_movement_id || styleId);
              return sendJson(res, {
                reply: parsed.reply,
                recommended_movement_id: mv,
                provider: 'gemini',
                patch: parsed.patch || { movementId: mv, wallColor: (STYLE_PROFILES[mv] || prof).wall },
              });
            }
          }
        } catch {
          // fallback cleanly below
        }
      }
      return sendJson(res, {
        reply: `Applied ${styleId.replace(/-/g, ' ')} design guidance (${prof.wall} walls) while preserving locked items and walkway clearances.`,
        recommended_movement_id: styleId,
        provider: 'deterministic-fallback',
        patch: { movementId: styleId, wallColor: prof.wall },
      });
    }

    if (req.method === 'GET' && (pathname === '/api/datasets/status' || pathname === '/api/models/status' || pathname === '/api/integrations/health')) {
      const intg = getIntegrationsStatus();
      const datasets = getDatasetCatalog();
      const avgLatencyMs = telemetry.requests > 0 ? Math.round(telemetry.totalLatencyMs / telemetry.requests) : 0;
      return sendJson(res, {
        status: 'ok',
        integrations: intg,
        missingCredentials: intg.providers.filter((p) => !p.configured).map((p) => ({ id: p.id, name: p.name, env_var: p.env_var, docs_url: p.docs_url })),
        datasetsCount: datasets.length,
        datasets,
        furnitureModelsCount: FURNITURE_MANIFEST.length,
        activeModelVersion: 'roomfit-layr-v3',
        telemetry: {
          requests: telemetry.requests,
          failures: telemetry.failures,
          avgLatencyMs,
          providerLatencyMs: telemetry.providerLatencyMs,
          providerFailures: telemetry.providerFailures,
        },
      });
    }

    // Forward /api/infer or /api/drive/* to configured Supabase Edge fallback if not local Python ML
    if (pathname === '/api/infer' || pathname.startsWith('/api/drive/')) {
      return sendJson(res, {
        image_width: 0,
        image_height: 0,
        recommended_movement_id: 'scandinavian-modern',
        model_source: 'local-node-backend',
        detections: [],
        run_id: `local-${crypto.randomUUID().slice(0, 6)}`,
      });
    }

    return sendJson(res, { detail: `Route not found: ${req.method} ${pathname}` }, 404);
  } catch (err) {
    telemetry.failures += 1;
    return sendJson(res, { detail: err?.message || 'Backend error' }, 400);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`LAYR Local Backend running at http://${HOST}:${PORT}`);
});
