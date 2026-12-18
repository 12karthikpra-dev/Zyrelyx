import fs from 'node:fs';
import path from 'node:path';
import { E2E_CONFIG } from '../../playwright.e2e.config.ts';

export interface HttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  text: string;
  json: T | null;
  durationMs: number;
}

export const SECRET_TOKEN_REGEXES: Array<{ name: string; regex: RegExp }> = [
  { name: 'huggingface_token', regex: /\bhf_[A-Za-z0-9]{20,}\b/g },
  { name: 'openai_key', regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: 'google_api_key', regex: /\bAIzaSy[A-Za-z0-9_-]{30,}\b/g },
  { name: 'supabase_secret', regex: /\bsb_secret_[A-Za-z0-9_-]+\b/g },
  { name: 'jwt_secret', regex: /\beyJhbGciOi[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g },
];

export const SERVER_SECRET_ENV_NAMES = [
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'HF_TOKEN',
  'MESHY_API_KEY',
  'TRIPO_API_KEY',
  'AMBIENTCG_API_KEY',
  'GOOGLE_DRIVE_API_KEY',
  'KAGGLE_API_TOKEN',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEYS',
  'GOOGLE_OAUTH_CLIENT_SECRETS',
] as const;

export function findSecretLeaks(content: string): string[] {
  const hits: string[] = [];
  for (const { name, regex } of SECRET_TOKEN_REGEXES) {
    regex.lastIndex = 0;
    const match = content.match(regex);
    if (match && match.length > 0) {
      hits.push(`${name}:${match[0].slice(0, 12)}...`);
    }
  }
  for (const envName of SERVER_SECRET_ENV_NAMES) {
    const envRegex = new RegExp(`\\b${envName}\\b`);
    if (envRegex.test(content)) {
      hits.push(`env_name:${envName}`);
    }
  }
  return hits;
}

export function buildApiUrl(routePath: string): string {
  const clean = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${E2E_CONFIG.apiUrl}${clean}`;
}

export function buildAppUrl(routePath: string): string {
  const clean = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${E2E_CONFIG.baseUrl}${clean}`;
}

export function defaultApiHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: E2E_CONFIG.apiKey,
    ...(extra || {}),
  };
}

function normalizeHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((v, k) => {
    out[k.toLowerCase()] = v;
  });
  return out;
}

export async function apiFetch<T = unknown>(
  routePath: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
    includeApiKey?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<HttpResponse<T>> {
  const url = routePath.startsWith('http') ? routePath : buildApiUrl(routePath);
  const controller = new AbortController();
  const timeoutMs = init.timeoutMs ?? E2E_CONFIG.timeouts.apiMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  const headers: Record<string, string> = {
    ...(init.includeApiKey === false ? {} : { apikey: E2E_CONFIG.apiKey }),
    ...(init.headers || {}),
  };

  let bodyPayload: BodyInit | undefined;
  if (init.body !== undefined) {
    if (typeof FormData !== 'undefined' && init.body instanceof FormData) {
      bodyPayload = init.body;
    } else if (typeof init.body === 'string' || init.body instanceof Uint8Array) {
      bodyPayload = init.body as BodyInit;
    } else {
      headers['content-type'] = headers['content-type'] || 'application/json';
      bodyPayload = JSON.stringify(init.body);
    }
  }

  try {
    const res = await fetch(url, {
      method: init.method || (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: bodyPayload,
      signal: controller.signal,
    });
    const text = await res.text();
    let json: T | null = null;
    try {
      json = JSON.parse(text) as T;
    } catch {
      json = null;
    }
    return {
      status: res.status,
      ok: res.ok,
      headers: normalizeHeaders(res.headers),
      text,
      json,
      durationMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function appFetch(
  routePath: string,
  init: { method?: string; headers?: Record<string, string>; timeoutMs?: number } = {}
): Promise<HttpResponse<string>> {
  const url = routePath.startsWith('http') ? routePath : buildAppUrl(routePath);
  const controller = new AbortController();
  const timeoutMs = init.timeoutMs ?? E2E_CONFIG.timeouts.navigationMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: init.method || 'GET',
      headers: init.headers,
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      status: res.status,
      ok: res.ok,
      headers: normalizeHeaders(res.headers),
      text,
      json: null,
      durationMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function resolveRepoPath(...segments: string[]): string {
  return path.resolve(E2E_CONFIG.repoRoot, ...segments);
}

export function readRepoText(...segments: string[]): string {
  const full = resolveRepoPath(...segments);
  return fs.readFileSync(full, 'utf8');
}

export function listDistJsFiles(): string[] {
  const assetsDir = resolveRepoPath(E2E_CONFIG.distDir, 'assets');
  if (!fs.existsSync(assetsDir)) return [];
  return fs
    .readdirSync(assetsDir)
    .filter((name: string) => name.endsWith('.js'))
    .map((name: string) => path.join(assetsDir, name));
}

export function parseEnvLines(content: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    map[key] = val;
  }
  return map;
}
