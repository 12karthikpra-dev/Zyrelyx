import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import type { DriveAuthStatus, DriveDownloadResponse, DriveInspectResponse, KaggleModelsResponse } from '../api/types';
import { Field, TextInput } from '../app/components/Field';
import { Pill } from '../app/components/Pill';
import { Slab } from '../components/Slab';

export const DriveDatasets: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const justConnected = searchParams.get('drive_connected') === '1';

  const [auth, setAuth] = useState<DriveAuthStatus | null>(null);
  const [folderInput, setFolderInput] = useState('');
  const [inspectRes, setInspectRes] = useState<DriveInspectResponse | null>(null);
  const [downloadRes, setDownloadRes] = useState<DriveDownloadResponse | null>(null);
  const [busy, setBusy] = useState<'inspect' | 'download' | 'oauth' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [kaggleData, setKaggleData] = useState<KaggleModelsResponse | null>(null);

  useEffect(() => {
    apiClient.getDriveAuthStatus().then(setAuth).catch(() => {});
    apiClient.getKaggleModels().then(setKaggleData).catch(() => {});
  }, []);

  const handleOAuthConnect = async () => {
    setBusy('oauth');
    setErr(null);
    try {
      const { auth_url } = await apiClient.getDriveOAuthUrl();
      window.location.href = auth_url;
    } catch (e) {
      setErr((e as Error).message || 'Could not start Drive OAuth flow');
      setBusy(null);
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderInput.trim()) return;
    setBusy('inspect');
    setErr(null);
    setDownloadRes(null);
    try {
      const res = await apiClient.inspectDriveFolder(folderInput.trim());
      setInspectRes(res);
    } catch (error) {
      setErr((error as Error).message || 'Failed to inspect Drive folder');
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async () => {
    const target = inspectRes?.folder_id || folderInput.trim();
    if (!target) return;
    setBusy('download');
    setErr(null);
    try {
      const res = await apiClient.downloadDriveFolder(target);
      setDownloadRes(res);
    } catch (error) {
      setErr((error as Error).message || 'Download failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lab-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-lab-muted">
            Dataset Ingestion
          </p>
          <h1 className="font-display text-[26px] font-bold text-lab-text">
            Google Drive &amp; Source Folders
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <Pill tone="lab" variant={auth?.oauth_connected ? 'good' : 'info'}>
            Drive auth: {auth?.mode || 'checking'}
          </Pill>
          <Slab
            variant="secondary"
            size="sm"
            disabled={busy === 'oauth'}
            onClick={handleOAuthConnect}
          >
            {auth?.oauth_connected ? 'Reconnect OAuth' : 'Connect Google Drive'}
          </Slab>
        </div>
      </div>

      {justConnected && (
        <div
          role="status"
          className="rf-lab-card p-3.5 flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--rf-leaf)' }}
        >
          <span className="font-mono text-[12px] text-rf-sea-light">
            ✓ Google Drive OAuth connected cleanly.
          </span>
        </div>
      )}

      {err && (
        <div
          role="alert"
          className="rf-lab-card p-3.5 font-mono text-[12px]"
          style={{ borderColor: 'var(--rf-brick)', color: 'var(--rf-lab-text)' }}
        >
          {err}
        </div>
      )}

      {/* Folder Inspector Form */}
      <form onSubmit={handleInspect} className="rf-lab-card p-5 flex flex-col sm:flex-row gap-3 items-end">
        <div className="flex-1 w-full">
          <Field
            tone="lab"
            label="Drive folder URL or ID"
            hint="Leave default folder ID or paste any shared folder URL."
            htmlFor="lab-drive-id"
          >
            <TextInput
              id="lab-drive-id"
              tone="lab"
              placeholder="e.g. 1A2b3C_folder_id or https://drive.google.com/..."
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
            />
          </Field>
        </div>
        <Slab variant="primary" size="md" type="submit" disabled={busy === 'inspect'}>
          {busy === 'inspect' ? 'Inspecting…' : 'Inspect Folder'}
        </Slab>
      </form>

      {/* Inspect Result */}
      {inspectRes && (
        <section className="rf-lab-card p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] font-bold text-lab-text">
                Folder {inspectRes.folder_id}
              </h2>
              <p className="font-mono text-[12px] text-lab-muted">
                {inspectRes.total_files} files · {inspectRes.image_count} images ·{' '}
                {inspectRes.label_count} labels ({inspectRes.label_format})
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Pill tone="lab" variant={inspectRes.has_labels ? 'good' : 'warn'}>
                {inspectRes.has_labels ? 'Labels detected' : 'No labels found'}
              </Pill>
              <Slab
                variant="primary"
                size="sm"
                disabled={busy === 'download'}
                onClick={handleDownload}
              >
                {busy === 'download' ? 'Downloading…' : 'Download to Lab'}
              </Slab>
            </div>
          </div>

          {inspectRes.warning && (
            <p className="font-body text-[13px] text-rf-sun">{inspectRes.warning}</p>
          )}
        </section>
      )}

      {downloadRes && (
        <section
          className="rf-lab-card p-5 flex flex-wrap items-center justify-between gap-4"
          style={{ borderColor: 'var(--rf-sea)' }}
        >
          <div>
            <p className="font-mono text-[13px] font-bold text-rf-sea-light">
              Downloaded {downloadRes.downloaded_files} files ({downloadRes.image_count} images)
            </p>
            <p className="font-mono text-[11px] text-lab-muted mt-0.5">
              Saved to: <code>{downloadRes.local_path}</code>
            </p>
          </div>
          <Slab
            variant="primary"
            size="sm"
            onClick={() => navigate(`/lab/prepare?dataset=${encodeURIComponent(downloadRes.folder_id)}`)}
          >
            Prepare Dataset →
          </Slab>
        </section>
      )}

      {kaggleData && kaggleData.datasets.length > 0 && (
        <section className="rf-lab-card p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[17px] font-bold text-lab-text">
                Kaggle Training Datasets in Supabase ({kaggleData.datasets.length})
              </h2>
              <p className="font-mono text-[11px] text-lab-muted">
                Empirical floorplan priors + 17-style visual feature classifier synced across Kaggle collections.
              </p>
            </div>
            <Pill tone="lab" variant="good">Models Active</Pill>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {kaggleData.datasets.map((ds) => (
              <div key={ds.id} className="p-3 rounded-[6px] border border-lab-line flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-[13px] font-bold text-lab-text truncate">{ds.id}</p>
                  <p className="font-mono text-[11px] text-lab-muted">
                    {ds.image_count.toLocaleString()} files · {ds.has_labels ? ds.label_format : 'reference visuals'}
                  </p>
                </div>
                <Pill tone="lab" variant={ds.has_labels ? 'good' : 'info'}>
                  {ds.has_labels ? 'Labeled' : 'Reference'}
                </Pill>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
