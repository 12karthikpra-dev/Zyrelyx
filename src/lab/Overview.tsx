import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import type { DriveAuthStatus, HealthResponse, KaggleModelsResponse, TrainingRun } from '../api/types';
import { ModelBadge } from '../app/components/ModelBadge';
import { Pill } from '../app/components/Pill';
import { Slab } from '../components/Slab';

export const LabOverview: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [driveAuth, setDriveAuth] = useState<DriveAuthStatus | null>(null);
  const [latestRun, setLatestRun] = useState<TrainingRun | null>(null);
  const [kaggleModels, setKaggleModels] = useState<KaggleModelsResponse | null>(null);
  const [integrations, setIntegrations] = useState<Awaited<ReturnType<typeof apiClient.getIntegrationsStatus>> | null>(null);
  const [datasetCatalog, setDatasetCatalog] = useState<Awaited<ReturnType<typeof apiClient.getDatasetsCatalog>> | null>(null);
  const [intHealth, setIntHealth] = useState<Awaited<ReturnType<typeof apiClient.getIntegrationsHealth>> | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      apiClient.getHealth(),
      apiClient.getDriveAuthStatus(),
      apiClient.listTrainingRuns(),
      apiClient.getKaggleModels(),
      apiClient.getIntegrationsStatus(),
      apiClient.getDatasetsCatalog(),
      apiClient.getIntegrationsHealth(),
    ]).then(([h, d, r, k, intg, cat, ih]) => {
      if (!active) return;
      if (h.status === 'fulfilled') setHealth(h.value);
      else setOffline(true);
      if (d.status === 'fulfilled') setDriveAuth(d.value);
      if (r.status === 'fulfilled' && r.value.runs?.length) {
        setLatestRun(r.value.runs[0]);
      }
      if (k.status === 'fulfilled') setKaggleModels(k.value);
      if (intg.status === 'fulfilled') setIntegrations(intg.value);
      if (cat.status === 'fulfilled') setDatasetCatalog(cat.value);
      if (ih.status === 'fulfilled') setIntHealth(ih.value);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lab-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-lab-muted">
            Model Console
          </p>
          <h1 className="font-display text-[26px] font-bold text-lab-text">
            Overview &amp; System Readiness
          </h1>
        </div>
        <ModelBadge
          tone="lab"
          status={offline ? 'offline' : health ? 'online' : 'checking'}
          health={health}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: Inference Weights */}
        <section className="rf-lab-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-lab-muted">Active Weights</span>
            <Pill tone="lab" variant={health?.trained_weights_ready ? 'good' : 'warn'}>
              {health?.trained_weights_ready ? 'Ready' : 'Not loaded'}
            </Pill>
          </div>
          <p className="font-mono text-[18px] font-bold text-lab-text truncate">
            {health?.active_weights || 'None'}
          </p>
          <p className="font-body text-[13px] text-lab-muted">
            Torch device: <code>{health?.device || 'unavailable'}</code>
          </p>
          <div className="pt-2">
            <Link to="/lab/weights">
              <Slab variant="secondary" size="sm">Manage weights →</Slab>
            </Link>
          </div>
        </section>

        {/* Card 2: Google Drive Link */}
        <section className="rf-lab-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-lab-muted">Drive Sync</span>
            <Pill tone="lab" variant={driveAuth?.oauth_connected ? 'good' : 'info'}>
              {driveAuth?.mode || 'disconnected'}
            </Pill>
          </div>
          <p className="font-mono text-[14px] font-bold text-lab-text truncate">
            Default folder: {health?.default_drive_folder_id || '—'}
          </p>
          <p className="font-body text-[13px] text-lab-muted">
            OAuth: {driveAuth?.oauth_connected ? 'Connected' : 'Not connected'}
          </p>
          <div className="pt-2">
            <Link to="/lab/drive">
              <Slab variant="secondary" size="sm">Inspect datasets →</Slab>
            </Link>
          </div>
        </section>

        {/* Card 3: Latest Training Run */}
        <section className="rf-lab-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-lab-muted">Latest Run</span>
            <Pill
              tone="lab"
              variant={
                latestRun?.status === 'completed'
                  ? 'good'
                  : latestRun?.status === 'running'
                  ? 'sun'
                  : 'neutral'
              }
            >
              {latestRun?.status || 'No runs'}
            </Pill>
          </div>
          <p className="font-mono text-[15px] font-bold text-lab-text truncate">
            {latestRun ? `${latestRun.base_model} · ${latestRun.current_epoch}/${latestRun.epochs} ep` : 'None yet'}
          </p>
          <p className="font-body text-[13px] text-lab-muted">
            {latestRun?.best_metrics?.map50
              ? `${latestRun.base_model.includes('yolo') ? 'Best mAP@50' : 'Top-3 Accuracy'}: ${latestRun.best_metrics.map50.toFixed(3)}`
              : kaggleModels?.datasets?.length
              ? `${kaggleModels.datasets.length} Kaggle datasets synced`
              : 'Launch a YOLO training job from Prepare or Train.'}
          </p>
          <div className="pt-2 flex gap-2">
            <Link to="/lab/train">
              <Slab variant="primary" size="sm">Start train →</Slab>
            </Link>
          </div>
        </section>
      </div>

      {kaggleModels && kaggleModels.datasets.length > 0 && (
        <section className="rf-lab-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase text-lab-muted">
              Trained Datasets &amp; ControlNet Backbones ({kaggleModels.datasets.length})
            </span>
            <Pill tone="lab" variant="good">Synced to Supabase</Pill>
          </div>
          {kaggleModels.models?.controlnet_models && (
            <p className="font-mono text-[11px] text-lab-muted">
              Active ControlNets: {kaggleModels.models.controlnet_models.join(' · ')}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {kaggleModels.datasets.map((d) => (
              <div key={d.id} className="p-3 rounded-[6px] border border-lab-line bg-rf-white/5">
                <p className="font-mono text-[12px] font-bold text-lab-text truncate">{d.id}</p>
                <p className="font-mono text-[11px] text-lab-muted mt-0.5">
                  {(d.image_count ?? 0).toLocaleString()} samples · {d.label_format}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {integrations && (
        <section className="rf-lab-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase text-lab-muted">
              Backend AI Providers &amp; API Key Status
            </span>
            <Pill tone="lab" variant="info">Provider: {integrations.design_provider}</Pill>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {integrations.providers.map((p) => (
              <div key={p.id} className="p-3 rounded-[6px] border border-lab-line bg-rf-white/5 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="font-mono text-[12px] text-lab-text">{p.name}</strong>
                  <Pill tone="lab" variant={p.configured ? 'good' : 'warn'}>
                    {p.configured ? 'Configured' : p.public_datasets_available || p.public_fallback ? 'Public Mode' : 'Unset'}
                  </Pill>
                </div>
                <p className="font-mono text-[10px] text-lab-muted">
                  <code>{p.env_var}</code> {p.masked_key ? `· ${p.masked_key}` : ''}
                </p>
                {p.role && <p className="font-body text-[11.5px] text-lab-muted leading-snug">{p.role}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {intHealth && (
        <section className="rf-lab-card p-5 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase text-lab-muted">
              Integration Telemetry &amp; 3D Asset Manifest ({intHealth.activeModelVersion})
            </span>
            <Pill tone="lab" variant="good">
              {intHealth.furnitureModelsCount} 3D Models · {intHealth.telemetry?.avgLatencyMs ?? 0}ms avg
            </Pill>
          </div>
          <p className="font-mono text-[11px] text-lab-muted">
            Requests: {intHealth.telemetry?.requests ?? 0} · Failures: {intHealth.telemetry?.failures ?? 0} ·{' '}
            Missing keys:{' '}
            {intHealth.missingCredentials.length > 0
              ? intHealth.missingCredentials.map((m) => m.env_var).join(', ')
              : 'All primary keys set'}
          </p>
        </section>
      )}

      {datasetCatalog && datasetCatalog.datasets.length > 0 && (
        <section className="rf-lab-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase text-lab-muted">
              Full Research &amp; Production Dataset Catalog ({datasetCatalog.count})
            </span>
            <Pill tone="lab" variant="good">Backend Connected</Pill>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {datasetCatalog.datasets.map((ds) => (
              <div key={ds.id} className="p-3 rounded-[6px] border border-lab-line bg-rf-white/5 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11.5px] font-bold text-lab-text truncate">{ds.slug}</span>
                  <span className="font-mono text-[9.5px] uppercase text-lab-muted">{ds.status}</span>
                </div>
                <p className="font-mono text-[10px] text-lab-muted">
                  {ds.source} · {ds.api_env} ({ds.api_configured ? 'OK' : 'Unset'})
                </p>
                <p className="font-body text-[11px] text-lab-muted leading-snug">{ds.role}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
