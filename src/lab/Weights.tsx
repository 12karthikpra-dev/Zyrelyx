import React, { useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import type { HealthResponse } from '../api/types';
import { ModelBadge } from '../app/components/ModelBadge';
import { Modal } from '../app/components/Modal';
import { Slab } from '../components/Slab';

export const WeightsManager: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [offline, setOffline] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = () => {
    apiClient
      .getHealth()
      .then((h) => {
        setHealth(h);
        setOffline(false);
      })
      .catch(() => setOffline(true));
  };

  useEffect(() => {
    load();
  }, []);

  const confirmUpload = async () => {
    if (!pendingFile) return;
    setUploading(true);
    try {
      const res = await apiClient.uploadWeights(pendingFile);
      setMessage(`${res.message} (${res.weights_path})`);
      setPendingFile(null);
      load();
    } catch (e) {
      setMessage((e as Error).message || 'Upload failed');
      setPendingFile(null);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-[760px]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lab-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-lab-muted">
            Checkpoint Activation
          </p>
          <h1 className="font-display text-[26px] font-bold text-lab-text">
            YOLO Weights Manager
          </h1>
        </div>
        <ModelBadge
          tone="lab"
          status={offline ? 'offline' : health ? 'online' : 'checking'}
          health={health}
        />
      </div>

      {message && (
        <div role="status" className="rf-lab-card p-3.5 font-mono text-[12px] text-rf-sun">
          {message}
        </div>
      )}

      <section className="rf-lab-card p-6 flex flex-col gap-4">
        <div>
          <span className="font-mono text-[11px] uppercase text-lab-muted block">
            Current Inference Checkpoint
          </span>
          <p className="font-mono text-[18px] font-bold text-lab-text mt-1">
            {health?.active_weights || 'None loaded'}
          </p>
        </div>

        <div className="pt-3 border-t border-lab-line flex flex-wrap items-center justify-between gap-3">
          <p className="font-body text-[13px] text-lab-muted">
            Promote a trained PyTorch checkpoint (<code>.pt</code>) as the active server model for Studio detection.
          </p>
          <label className="cursor-pointer">
            <span className="inline-flex items-center px-4 py-2 rounded-[4px] border-2 border-rf-ink bg-rf-sun font-slab text-[12px] font-bold uppercase text-rf-ink">
              Upload .pt checkpoint
            </span>
            <input
              type="file"
              accept=".pt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPendingFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </section>

      <Modal
        tone="lab"
        open={Boolean(pendingFile)}
        onClose={() => setPendingFile(null)}
        title="Replace active model weights?"
        subtitle="Studio floor-plan uploads will immediately route through this checkpoint."
        footer={
          <>
            <Slab variant="secondary" size="sm" onClick={() => setPendingFile(null)}>
              Cancel
            </Slab>
            <Slab variant="primary" size="sm" disabled={uploading} onClick={confirmUpload}>
              {uploading ? 'Uploading…' : 'Activate checkpoint'}
            </Slab>
          </>
        }
      >
        <p className="font-mono text-[13px] text-lab-text">
          Selected file: <strong>{pendingFile?.name}</strong> (
          {pendingFile ? (pendingFile.size / 1024 / 1024).toFixed(2) : '0'} MB)
        </p>
      </Modal>
    </div>
  );
};
