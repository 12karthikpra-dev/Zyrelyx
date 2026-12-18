import { E2E_CONFIG } from '../../playwright.e2e.config.ts';

export type TierNumber = 1 | 2 | 3 | 4;
export type TestKind = 'api' | 'ui' | 'hybrid';
export type FeatureId =
  | 'F1'
  | 'F2'
  | 'F3'
  | 'F4'
  | 'F5'
  | 'F6'
  | 'F7'
  | 'F8'
  | 'F9'
  | 'F10'
  | 'F11'
  | 'F12'
  | 'F13'
  | 'F14'
  | 'F15'
  | 'F16'
  | 'F17';

export interface TestMeta {
  id: string;
  tier: TierNumber;
  feature: FeatureId | string;
  features?: FeatureId[];
  kind: TestKind;
  timeoutMs?: number;
}

export interface SuiteDefaults {
  tier?: TierNumber;
  feature?: FeatureId | string;
  kind?: TestKind;
}

export interface RegisteredTest {
  suiteName: string;
  title: string;
  meta: TestMeta;
  fn: () => Promise<void> | void;
  suiteId: number;
}

export interface RegisteredSuite {
  id: number;
  name: string;
  defaults: SuiteDefaults;
  beforeAllHooks: Array<() => Promise<void> | void>;
  afterAllHooks: Array<() => Promise<void> | void>;
  beforeEachHooks: Array<() => Promise<void> | void>;
  afterEachHooks: Array<() => Promise<void> | void>;
  tests: RegisteredTest[];
}

export interface TestResultRecord {
  id: string;
  suite: string;
  title: string;
  tier: TierNumber;
  feature: string;
  kind: TestKind;
  status: 'passed' | 'failed';
  assertions: number;
  durationMs: number;
  error?: string;
}

export interface RunSummary {
  total: number;
  passed: number;
  failed: number;
  durationMs: number;
  byTier: Record<number, { total: number; passed: number; failed: number }>;
  results: TestResultRecord[];
}

const suites: RegisteredSuite[] = [];
let currentSuite: RegisteredSuite | null = null;
let suiteCounter = 0;
let activeAssertionCount = 0;

export function resetRegistry(): void {
  suites.length = 0;
  currentSuite = null;
  suiteCounter = 0;
}

export function getRegisteredSuites(): RegisteredSuite[] {
  return suites;
}

export function getAllRegisteredTests(): RegisteredTest[] {
  return suites.flatMap((s) => s.tests);
}

export function describe(
  name: string,
  defaultsOrFn: SuiteDefaults | (() => void),
  maybeFn?: () => void
): void {
  const defaults: SuiteDefaults = typeof defaultsOrFn === 'function' ? {} : defaultsOrFn;
  const fn = typeof defaultsOrFn === 'function' ? defaultsOrFn : maybeFn;
  if (!fn) {
    throw new Error(`describe("${name}") missing callback`);
  }
  const suite: RegisteredSuite = {
    id: ++suiteCounter,
    name,
    defaults,
    beforeAllHooks: [],
    afterAllHooks: [],
    beforeEachHooks: [],
    afterEachHooks: [],
    tests: [],
  };
  suites.push(suite);
  const prev = currentSuite;
  currentSuite = suite;
  try {
    fn();
  } finally {
    currentSuite = prev;
  }
}

export function beforeAll(fn: () => Promise<void> | void): void {
  if (!currentSuite) throw new Error('beforeAll must be called inside describe()');
  currentSuite.beforeAllHooks.push(fn);
}

export function afterAll(fn: () => Promise<void> | void): void {
  if (!currentSuite) throw new Error('afterAll must be called inside describe()');
  currentSuite.afterAllHooks.push(fn);
}

export function beforeEach(fn: () => Promise<void> | void): void {
  if (!currentSuite) throw new Error('beforeEach must be called inside describe()');
  currentSuite.beforeEachHooks.push(fn);
}

export function afterEach(fn: () => Promise<void> | void): void {
  if (!currentSuite) throw new Error('afterEach must be called inside describe()');
  currentSuite.afterEachHooks.push(fn);
}

export function test(
  title: string,
  metaOrFn: Partial<TestMeta> | (() => Promise<void> | void),
  maybeFn?: () => Promise<void> | void
): void {
  if (!currentSuite) {
    throw new Error(`test("${title}") must be called inside describe()`);
  }
  const partial: Partial<TestMeta> = typeof metaOrFn === 'function' ? {} : metaOrFn;
  const fn = typeof metaOrFn === 'function' ? metaOrFn : maybeFn;
  if (!fn) {
    throw new Error(`test("${title}") missing test body`);
  }

  const idMatch = title.match(/^([A-Z0-9-]+)\s*[:\-]/);
  const extractedId = partial.id || (idMatch ? idMatch[1] : title.slice(0, 40));
  const tier = partial.tier ?? currentSuite.defaults.tier ?? inferTierFromId(extractedId);
  const feature = partial.feature ?? currentSuite.defaults.feature ?? inferFeatureFromId(extractedId);
  const kind = partial.kind ?? currentSuite.defaults.kind ?? 'api';

  currentSuite.tests.push({
    suiteName: currentSuite.name,
    title,
    suiteId: currentSuite.id,
    meta: {
      id: extractedId,
      tier,
      feature,
      features: partial.features,
      kind,
      timeoutMs: partial.timeoutMs,
    },
    fn,
  });
}

function inferTierFromId(id: string): TierNumber {
  if (id.startsWith('T1-')) return 1;
  if (id.startsWith('T2-')) return 2;
  if (id.startsWith('T3-')) return 3;
  if (id.startsWith('T4-')) return 4;
  return 1;
}

function inferFeatureFromId(id: string): string {
  const m = id.match(/-(F\d{1,2})-/);
  return m ? m[1] : 'GENERAL';
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) return false;
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a as Record<string, unknown>);
    const kb = Object.keys(b as Record<string, unknown>);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
    }
    return true;
  }
  return false;
}

function formatVal(val: unknown): string {
  try {
    const s = JSON.stringify(val);
    return s && s.length > 240 ? `${s.slice(0, 240)}...` : String(s);
  } catch {
    return String(val);
  }
}

export interface ExpectChain<T> {
  not: ExpectChain<T>;
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toStrictEqual(expected: unknown): void;
  toBeDefined(): void;
  toBeUndefined(): void;
  toBeNull(): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toContain(expected: unknown): void;
  toMatch(expected: RegExp | string): void;
  toBeGreaterThan(expected: number): void;
  toBeGreaterThanOrEqual(expected: number): void;
  toBeLessThan(expected: number): void;
  toBeLessThanOrEqual(expected: number): void;
  toBeCloseTo(expected: number, precision?: number): void;
  toHaveLength(expected: number): void;
  toHaveProperty(key: string, value?: unknown): void;
  toBeNaN(): void;
  toBeFinite(): void;
  toThrow(expected?: string | RegExp): void;
}

function buildExpectChain<T>(actual: T, negate: boolean, message?: string): ExpectChain<T> {
  const prefix = message ? `${message}: ` : '';
  const assertCond = (cond: boolean, detail: string) => {
    activeAssertionCount += 1;
    const ok = negate ? !cond : cond;
    if (!ok) {
      throw new Error(`${prefix}${negate ? 'NOT ' : ''}${detail}`);
    }
  };

  return {
    get not() {
      return buildExpectChain(actual, !negate, message);
    },
    toBe(expected: unknown) {
      assertCond(Object.is(actual, expected), `Expected ${formatVal(actual)} to be ${formatVal(expected)}`);
    },
    toEqual(expected: unknown) {
      assertCond(deepEqual(actual, expected), `Expected ${formatVal(actual)} to equal ${formatVal(expected)}`);
    },
    toStrictEqual(expected: unknown) {
      assertCond(deepEqual(actual, expected), `Expected ${formatVal(actual)} to strictly equal ${formatVal(expected)}`);
    },
    toBeDefined() {
      assertCond(actual !== undefined, `Expected ${formatVal(actual)} to be defined`);
    },
    toBeUndefined() {
      assertCond(actual === undefined, `Expected ${formatVal(actual)} to be undefined`);
    },
    toBeNull() {
      assertCond(actual === null, `Expected ${formatVal(actual)} to be null`);
    },
    toBeTruthy() {
      assertCond(Boolean(actual), `Expected ${formatVal(actual)} to be truthy`);
    },
    toBeFalsy() {
      assertCond(!actual, `Expected ${formatVal(actual)} to be falsy`);
    },
    toContain(expected: unknown) {
      let matched = false;
      if (typeof actual === 'string') {
        matched = actual.includes(String(expected));
      } else if (Array.isArray(actual)) {
        matched = actual.some((item) => deepEqual(item, expected));
      } else if (actual instanceof Set) {
        matched = actual.has(expected);
      }
      assertCond(matched, `Expected ${formatVal(actual)} to contain ${formatVal(expected)}`);
    },
    toMatch(expected: RegExp | string) {
      const str = String(actual);
      const regex = typeof expected === 'string' ? new RegExp(expected) : expected;
      assertCond(regex.test(str), `Expected "${str.slice(0, 200)}" to match ${String(expected)}`);
    },
    toBeGreaterThan(expected: number) {
      assertCond(typeof actual === 'number' && !Number.isNaN(actual) && actual > expected, `Expected ${formatVal(actual)} > ${expected}`);
    },
    toBeGreaterThanOrEqual(expected: number) {
      assertCond(typeof actual === 'number' && !Number.isNaN(actual) && actual >= expected, `Expected ${formatVal(actual)} >= ${expected}`);
    },
    toBeLessThan(expected: number) {
      assertCond(typeof actual === 'number' && !Number.isNaN(actual) && actual < expected, `Expected ${formatVal(actual)} < ${expected}`);
    },
    toBeLessThanOrEqual(expected: number) {
      assertCond(typeof actual === 'number' && !Number.isNaN(actual) && actual <= expected, `Expected ${formatVal(actual)} <= ${expected}`);
    },
    toBeCloseTo(expected: number, precision = 2) {
      const diff = typeof actual === 'number' ? Math.abs(actual - expected) : Infinity;
      const tol = Math.pow(10, -precision) / 2;
      assertCond(typeof actual === 'number' && Number.isFinite(actual) && diff <= tol, `Expected ${formatVal(actual)} to be close to ${expected} (tol ${tol})`);
    },
    toHaveLength(expected: number) {
      const len = (actual as { length?: number })?.length;
      assertCond(len === expected, `Expected length ${len} to be ${expected}`);
    },
    toHaveProperty(key: string, value?: unknown) {
      const obj = actual as Record<string, unknown> | null | undefined;
      const has = Boolean(obj && typeof obj === 'object' && key in obj);
      if (arguments.length >= 2) {
        assertCond(has && deepEqual(obj![key], value), `Expected property "${key}" to equal ${formatVal(value)}`);
      } else {
        assertCond(has, `Expected object to have property "${key}"`);
      }
    },
    toBeNaN() {
      assertCond(typeof actual === 'number' && Number.isNaN(actual), `Expected ${formatVal(actual)} to be NaN`);
    },
    toBeFinite() {
      assertCond(typeof actual === 'number' && Number.isFinite(actual), `Expected ${formatVal(actual)} to be finite`);
    },
    toThrow(expected?: string | RegExp) {
      if (typeof actual !== 'function') {
        assertCond(false, `Expected a function for toThrow`);
        return;
      }
      let threw = false;
      let errMsg = '';
      try {
        (actual as () => unknown)();
      } catch (err) {
        threw = true;
        errMsg = err instanceof Error ? err.message : String(err);
      }
      if (!threw) {
        assertCond(false, 'Expected function to throw');
      } else if (expected !== undefined) {
        const match = typeof expected === 'string' ? errMsg.includes(expected) : expected.test(errMsg);
        assertCond(match, `Expected thrown error "${errMsg}" to match ${String(expected)}`);
      } else {
        assertCond(true, 'Threw as expected');
      }
    },
  };
}

export function expect<T>(actual: T, message?: string): ExpectChain<T> {
  return buildExpectChain(actual, false, message);
}

export interface RunFilterOptions {
  tier?: TierNumber | 'all';
  kind?: 'all' | 'api' | 'ui';
  grep?: string;
}

export function filterTests(options: RunFilterOptions): RegisteredTest[] {
  const grepRegex = options.grep ? new RegExp(options.grep, 'i') : null;
  return getAllRegisteredTests().filter((t) => {
    if (options.tier && options.tier !== 'all' && t.meta.tier !== options.tier) {
      return false;
    }
    if (options.kind === 'api' && t.meta.kind !== 'api') {
      return false;
    }
    if (options.kind === 'ui' && t.meta.kind === 'api') {
      return false;
    }
    if (grepRegex && !grepRegex.test(t.title) && !grepRegex.test(t.meta.id) && !grepRegex.test(t.suiteName)) {
      return false;
    }
    return true;
  });
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: unknown;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms in ${label}`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer as number);
  }
}

export async function runRegisteredSuites(options: RunFilterOptions = {}): Promise<RunSummary> {
  const startedAt = Date.now();
  const selected = filterTests(options);
  const selectedBySuite = new Map<number, RegisteredTest[]>();
  for (const t of selected) {
    const arr = selectedBySuite.get(t.suiteId) || [];
    arr.push(t);
    selectedBySuite.set(t.suiteId, arr);
  }

  const results: TestResultRecord[] = [];
  const byTier: Record<number, { total: number; passed: number; failed: number }> = {
    1: { total: 0, passed: 0, failed: 0 },
    2: { total: 0, passed: 0, failed: 0 },
    3: { total: 0, passed: 0, failed: 0 },
    4: { total: 0, passed: 0, failed: 0 },
  };

  for (const suite of suites) {
    const suiteTests = selectedBySuite.get(suite.id);
    if (!suiteTests || suiteTests.length === 0) continue;

    console.log(`\n=== ${suite.name} (${suiteTests.length} tests) ===`);
    let suiteSetupError: string | null = null;
    try {
      for (const hook of suite.beforeAllHooks) {
        await runWithTimeout(Promise.resolve(hook()), E2E_CONFIG.timeouts.testMs, `${suite.name} beforeAll`);
      }
    } catch (err) {
      suiteSetupError = err instanceof Error ? err.message : String(err);
    }

    for (const t of suiteTests) {
      const tStart = Date.now();
      activeAssertionCount = 0;
      let status: 'passed' | 'failed' = 'passed';
      let errorMsg: string | undefined;

      if (suiteSetupError) {
        status = 'failed';
        errorMsg = `Suite beforeAll failed: ${suiteSetupError}`;
      } else {
        try {
          for (const hook of suite.beforeEachHooks) {
            await runWithTimeout(Promise.resolve(hook()), E2E_CONFIG.timeouts.testMs, `${t.meta.id} beforeEach`);
          }
          const timeoutMs = t.meta.timeoutMs ?? E2E_CONFIG.timeouts.testMs;
          await runWithTimeout(Promise.resolve(t.fn()), timeoutMs, t.meta.id);
          if (activeAssertionCount === 0) {
            throw new Error(`Zero-assertion test detected in ${t.meta.id}: every test must execute >= 1 expect() assertion`);
          }
        } catch (err) {
          status = 'failed';
          errorMsg = err instanceof Error ? err.message : String(err);
        } finally {
          for (const hook of suite.afterEachHooks) {
            try {
              await runWithTimeout(Promise.resolve(hook()), E2E_CONFIG.timeouts.testMs, `${t.meta.id} afterEach`);
            } catch (hookErr) {
              if (status === 'passed') {
                status = 'failed';
                errorMsg = hookErr instanceof Error ? hookErr.message : String(hookErr);
              }
            }
          }
        }
      }

      const durationMs = Date.now() - tStart;
      byTier[t.meta.tier].total += 1;
      if (status === 'passed') {
        byTier[t.meta.tier].passed += 1;
        console.log(`  PASS  ${t.title} (${activeAssertionCount} assertions, ${durationMs}ms)`);
      } else {
        byTier[t.meta.tier].failed += 1;
        console.error(`  FAIL  ${t.title} (${durationMs}ms)\n        -> ${errorMsg}`);
      }

      results.push({
        id: t.meta.id,
        suite: suite.name,
        title: t.title,
        tier: t.meta.tier,
        feature: t.meta.feature,
        kind: t.meta.kind,
        status,
        assertions: activeAssertionCount,
        durationMs,
        error: errorMsg,
      });
    }

    try {
      for (const hook of suite.afterAllHooks) {
        await runWithTimeout(Promise.resolve(hook()), E2E_CONFIG.timeouts.testMs, `${suite.name} afterAll`);
      }
    } catch (err) {
      console.error(`  WARN  ${suite.name} afterAll error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const passed = results.filter((r) => r.status === 'passed').length;
  const failed = results.length - passed;
  return {
    total: results.length,
    passed,
    failed,
    durationMs: Date.now() - startedAt,
    byTier,
    results,
  };
}
