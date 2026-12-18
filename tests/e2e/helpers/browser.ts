import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { E2E_CONFIG, type E2EProjectConfig } from '../../playwright.e2e.config.ts';
import { buildAppUrl } from './env.ts';

export interface ManagedBrowser {
  browser: Browser;
  channelUsed: string;
  close(): Promise<void>;
}

export interface ManagedPage {
  context: BrowserContext;
  page: Page;
  consoleErrors: string[];
  pageErrors: string[];
  assertNoErrors(options?: { allowNetworkErrors?: boolean }): void;
  close(): Promise<void>;
}

export async function launchE2EBrowser(): Promise<ManagedBrowser> {
  const attempts: Array<{ label: string; opts: Parameters<typeof chromium.launch>[0] }> = [
    { label: 'chromium-bundled', opts: { headless: true, args: E2E_CONFIG.launchArgs } },
    { label: 'msedge', opts: { channel: 'msedge', headless: true, args: E2E_CONFIG.launchArgs } },
    { label: 'chrome', opts: { channel: 'chrome', headless: true, args: E2E_CONFIG.launchArgs } },
  ];

  const errors: string[] = [];
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch(attempt.opts);
      return {
        browser,
        channelUsed: attempt.label,
        close: async () => {
          await browser.close();
        },
      };
    } catch (err) {
      errors.push(`${attempt.label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    `FATAL: Could not launch Playwright browser (tried bundled chromium, msedge, chrome). ` +
      `Errors:\n${errors.join('\n')}`
  );
}

export async function openManagedPage(
  managed: ManagedBrowser,
  options: {
    project?: 'desktop' | 'mobile';
    projectState?: unknown;
    projectId?: string;
    reducedMotion?: boolean;
    motionMode?: 'full' | 'calm' | 'off';
    skipInitSeed?: boolean;
  } = {}
): Promise<ManagedPage> {
  const profile: E2EProjectConfig =
    options.project === 'mobile' ? E2E_CONFIG.projects.mobile : E2E_CONFIG.projects.desktop;

  const context = await managed.browser.newContext({
    viewport: profile.viewport,
    isMobile: profile.isMobile,
    hasTouch: profile.hasTouch,
    reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference',
  });

  if (!options.skipInitSeed) {
    await context.addInitScript(
      ({ state, projectId, motionMode }) => {
        window.sessionStorage.setItem('rf_entered_v2', '1');
        window.sessionStorage.setItem('rf_preloaded', '1');
        window.localStorage.setItem('roomfit_motion_mode_v2', motionMode);
        if (projectId) {
          window.localStorage.setItem('roomfit_active_project_id_v1', projectId);
        }
        if (state !== undefined) {
          window.localStorage.setItem('roomfit_ai_project_v1', JSON.stringify(state));
        }
      },
      {
        state: options.projectState,
        projectId: options.projectId || 'draft-1',
        motionMode: options.motionMode || 'off',
      }
    );
  }

  const page = await context.newPage();
  page.setDefaultTimeout(E2E_CONFIG.timeouts.actionMs);
  page.setDefaultNavigationTimeout(E2E_CONFIG.timeouts.navigationMs);

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err instanceof Error ? err.message : String(err));
  });

  return {
    context,
    page,
    consoleErrors,
    pageErrors,
    assertNoErrors(opts = {}) {
      if (pageErrors.length > 0) {
        throw new Error(`Uncaught pageerror(s): ${pageErrors.join(' | ')}`);
      }
      const filteredConsole = opts.allowNetworkErrors
        ? consoleErrors.filter((m) => !/Failed to load resource|ERR_FAILED|status of (4\d\d|5\d\d)|net::ERR/i.test(m))
        : consoleErrors;
      if (filteredConsole.length > 0) {
        throw new Error(`Console error(s): ${filteredConsole.join(' | ')}`);
      }
    },
    close: async () => {
      await context.close();
    },
  };
}

export async function gotoRoute(page: Page, routePath: string): Promise<void> {
  const targetUrl = buildAppUrl(routePath);
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
}

export async function getStoredProjectState<T = Record<string, unknown>>(page: Page): Promise<T | null> {
  return page.evaluate(() => {
    const raw = window.localStorage.getItem('roomfit_ai_project_v1');
    if (!raw) return null;
    return JSON.parse(raw);
  });
}

export async function switchEditorPerspective(
  page: Page,
  mode: '2D Plan' | '3D Iso' | '3D Real' | 'Walk'
): Promise<void> {
  const group = page.getByRole('radiogroup', { name: /Canvas perspective/i });
  await group.waitFor({ state: 'visible', timeout: 10_000 });
  const radio = group.getByRole('radio', { name: new RegExp(mode, 'i') });
  await radio.click();
  await page.waitForTimeout(mode === '3D Real' || mode === 'Walk' ? 600 : 200);
}

export async function getSvgFurnitureItems(page: Page, svgSelector = '#editor-room-canvas') {
  return page.evaluate((sel) => {
    const svg = document.querySelector(sel);
    if (!svg) return [];
    const nodes = Array.from(svg.querySelectorAll('[data-furniture-id]'));
    return nodes.map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-furniture-id') || '',
        name: el.getAttribute('data-furniture-name') || '',
        transform: el.getAttribute('transform') || '',
        width: rect.width,
        height: rect.height,
        x: rect.x,
        y: rect.y,
      };
    });
  }, svgSelector);
}

export async function assertCanvasRendered(page: Page): Promise<{
  width: number;
  height: number;
  hasWebGL: boolean;
}> {
  const canvas = page.locator('[data-testid="room-scene-3d"] canvas, canvas').first();
  await canvas.waitFor({ state: 'visible', timeout: 12_000 });
  const box = await canvas.boundingBox();
  if (!box || box.width < 100 || box.height < 100) {
    throw new Error(`3D canvas bounding box invalid: ${JSON.stringify(box)}`);
  }
  const hasWebGL = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement;
    const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
    return Boolean(gl || c.width > 0);
  });
  return { width: box.width, height: box.height, hasWebGL };
}

export interface ImageStats {
  width: number;
  height: number;
  meanLuminance: number;
  stdDev: number;
  nonZeroRatio: number;
}

export async function measureScreenshotStats(page: Page, pngBytes: Uint8Array): Promise<ImageStats> {
  const base64 = Buffer.from(pngBytes).toString('base64');
  return page.evaluate(async (b64) => {
    const res = await fetch(`data:image/png;base64,${b64}`);
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    const sampleW = Math.min(bitmap.width, 320);
    const sampleH = Math.min(bitmap.height, 240);
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, sampleW, sampleH);
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
    let sum = 0;
    let sumSq = 0;
    let nonZero = 0;
    const count = sampleW * sampleH;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += lum;
      sumSq += lum * lum;
      if (data[i] + data[i + 1] + data[i + 2] > 10) nonZero += 1;
    }
    const mean = sum / count;
    const variance = Math.max(0, sumSq / count - mean * mean);
    return {
      width: bitmap.width,
      height: bitmap.height,
      meanLuminance: mean,
      stdDev: Math.sqrt(variance),
      nonZeroRatio: nonZero / count,
    };
  }, base64);
}

export async function comparePngScreenshots(
  page: Page,
  pngA: Uint8Array,
  pngB: Uint8Array
): Promise<{ meanAbsDiff: number; changedPixelRatio: number }> {
  const b64A = Buffer.from(pngA).toString('base64');
  const b64B = Buffer.from(pngB).toString('base64');
  return page.evaluate(
    async ({ a, b }) => {
      const load = async (s: string) => {
        const r = await fetch(`data:image/png;base64,${s}`);
        return createImageBitmap(await r.blob());
      };
      const [bmpA, bmpB] = await Promise.all([load(a), load(b)]);
      const w = 320;
      const h = 240;
      const getPixels = (bmp: ImageBitmap) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(bmp, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h).data;
      };
      const pxA = getPixels(bmpA);
      const pxB = getPixels(bmpB);
      let diffSum = 0;
      let changed = 0;
      const total = w * h;
      for (let i = 0; i < pxA.length; i += 4) {
        const d =
          (Math.abs(pxA[i] - pxB[i]) +
            Math.abs(pxA[i + 1] - pxB[i + 1]) +
            Math.abs(pxA[i + 2] - pxB[i + 2])) /
          3;
        diffSum += d;
        if (d > 6) changed += 1;
      }
      return {
        meanAbsDiff: diffSum / total,
        changedPixelRatio: changed / total,
      };
    },
    { a: b64A, b: b64B }
  );
}
