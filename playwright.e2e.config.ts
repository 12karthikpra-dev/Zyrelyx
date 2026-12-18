export interface E2EProjectConfig {
  name: 'desktop-chromium' | 'mobile-chromium';
  viewport: { width: number; height: number };
  isMobile: boolean;
  hasTouch: boolean;
}

export interface E2EConfig {
  baseUrl: string;
  apiUrl: string;
  apiKey: string;
  distDir: string;
  repoRoot: string;
  projects: Record<'desktop' | 'mobile', E2EProjectConfig>;
  launchArgs: string[];
  timeouts: {
    testMs: number;
    actionMs: number;
    navigationMs: number;
    apiMs: number;
  };
  thresholds: {
    tier1Min: number;
    tier2Min: number;
    tier3Min: number;
    tier4Min: number;
    totalMin: number;
    minPerFeatureTier1: number;
    minPerFeatureTier2: number;
  };
}

const stripTrailingSlash = (url: string): string => url.replace(/\/+$/, '');

export const E2E_CONFIG: E2EConfig = {
  baseUrl: stripTrailingSlash(process.env.E2E_BASE_URL || 'http://localhost:4173'),
  apiUrl: stripTrailingSlash(
    process.env.E2E_API_URL || 'https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api'
  ),
  apiKey:
    process.env.E2E_API_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    'sb_publishable__x2eaKaTaWy-tFTvjEd97g_HWRo1BSc',
  distDir: process.env.E2E_DIST_DIR || 'dist',
  repoRoot: process.cwd(),
  projects: {
    desktop: {
      name: 'desktop-chromium',
      viewport: { width: 1440, height: 900 },
      isMobile: false,
      hasTouch: false,
    },
    mobile: {
      name: 'mobile-chromium',
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    },
  },
  launchArgs: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
    '--disable-dev-shm-usage',
  ],
  timeouts: {
    testMs: 45_000,
    actionMs: 10_000,
    navigationMs: 20_000,
    apiMs: 20_000,
  },
  thresholds: {
    tier1Min: 85,
    tier2Min: 85,
    tier3Min: 17,
    tier4Min: 9,
    totalMin: 196,
    minPerFeatureTier1: 5,
    minPerFeatureTier2: 5,
  },
};

export default E2E_CONFIG;
