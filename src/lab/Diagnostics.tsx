import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { useProject } from '../context/ProjectContext';

interface DiagnosticsPayload {
  status?: string;
  uptimeSec?: number;
  engine?: string;
  datasetIndexVersion?: string;
  pythonOptimizerConfigured?: boolean;
  canonicalStylesCount?: number;
  furnitureManifestCount?: number;
  datasets?: { total: number; activeInInference: string[]; notLoadedCount: number };
  trainingRunsCount?: number;
  providers?: Array<{ id: string; name: string; configured: boolean; enabled: boolean }>;
  cache?: { entries: number; hits: number; misses: number };
  requests?: { total: number; failures: number; avgLatencyMs: number };
  lastGeneration?: Record<string, unknown> | null;
  lastError?: string | null;
}

export function Diagnostics() {
  const { lastGenerationMeta, generationError } = useProject();
  const [data, setData] = useState<DiagnosticsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getDiagnostics();
      setData(res as DiagnosticsPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach diagnostics endpoint');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4 font-mono text-xs text-rf-ink">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-slab text-lg uppercase">Developer Diagnostics</h2>
          <p className="text-[11px] text-app-muted">
            Live runtime telemetry (no credentials, API keys, or customer images exposed).
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="px-3 py-1.5 rounded border-[1.5px] border-rf-ink bg-rf-white hover:bg-rf-cream cursor-pointer"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded border border-rose-500 bg-rose-50 text-rose-800">
          Diagnostics unavailable: {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded border-[1.5px] border-rf-ink bg-rf-white space-y-1">
            <div className="font-bold uppercase text-[10px] text-app-muted">Engine</div>
            <div>{data.engine}</div>
            <div className="text-[10px] text-app-muted">Index: {data.datasetIndexVersion}</div>
            <div className="text-[10px]">
              Python OR-Tools: {data.pythonOptimizerConfigured ? 'Configured' : 'Not configured'}
            </div>
            <div className="text-[10px]">Canonical styles: {data.canonicalStylesCount}</div>
          </div>

          <div className="p-3 rounded border-[1.5px] border-rf-ink bg-rf-white space-y-1">
            <div className="font-bold uppercase text-[10px] text-app-muted">Datasets & Training</div>
            <div>Active in inference: {data.datasets?.activeInInference.length ?? 0} / {data.datasets?.total ?? 0}</div>
            <div className="text-[10px] text-app-muted">Not loaded: {data.datasets?.notLoadedCount ?? 0}</div>
            <div className="text-[10px]">Verified training runs: {data.trainingRunsCount ?? 0}</div>
            <div className="text-[10px]">3D manifest items: {data.furnitureManifestCount ?? 0}</div>
          </div>

          <div className="p-3 rounded border-[1.5px] border-rf-ink bg-rf-white space-y-1">
            <div className="font-bold uppercase text-[10px] text-app-muted">Runtime & Cache</div>
            <div>Requests: {data.requests?.total ?? 0} (failures: {data.requests?.failures ?? 0})</div>
            <div className="text-[10px]">Avg latency: {data.requests?.avgLatencyMs ?? 0} ms</div>
            <div className="text-[10px]">Cache entries: {data.cache?.entries ?? 0}</div>
            <div className="text-[10px]">Uptime: {data.uptimeSec ?? 0}s</div>
          </div>
        </div>
      )}

      {data?.providers && (
        <div className="p-3 rounded border-[1.5px] border-rf-ink bg-rf-white">
          <div className="font-bold uppercase text-[10px] text-app-muted mb-2">Providers (server-side status only)</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {data.providers.map((p) => (
              <div key={p.id} className="px-2 py-1 rounded border border-rf-ink/25 flex items-center justify-between gap-2">
                <span className="truncate">{p.name}</span>
                <span className={p.configured ? 'text-emerald-700 font-bold' : 'text-app-muted'}>
                  {p.configured ? 'ON' : 'OFF'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="p-3 rounded border-[1.5px] border-rf-ink bg-rf-white space-y-1">
        <div className="font-bold uppercase text-[10px] text-app-muted">Last Client Generation Trace</div>
        {lastGenerationMeta ? (
          <pre className="text-[10px] overflow-x-auto whitespace-pre-wrap">
            {JSON.stringify(lastGenerationMeta, null, 2)}
          </pre>
        ) : (
          <div className="text-[11px] text-app-muted">No layout generation triggered in this session yet.</div>
        )}
        {generationError && <div className="text-rose-700 text-[11px]">Last error: {generationError}</div>}
      </div>
    </div>
  );
}
