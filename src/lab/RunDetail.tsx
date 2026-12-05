import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import type { TrainingRun } from '../api/types';
import { Pill } from '../app/components/Pill';
import { Slab } from '../components/Slab';
import { LineChart } from './components/LineChart';

export const RunDetail: React.FC = () => {
  const { runId } = useParams<{ runId: string }>();
  const [run, setRun] = useState<TrainingRun | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!runId) return;
    let alive = true;
    let timer: number | undefined;

    const poll = () => {
      apiClient
        .getTrainingRun(runId)
        .then((res) => {
          if (!alive) return;
          setRun(res);
          if (res.status === 'running') {
            timer = window.setTimeout(poll, 3000);
          }
        })
        .catch((e) => {
          if (alive) setErr((e as Error).message || 'Run not found');
        });
    };

    poll();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [runId]);

  if (err) {
    return (
      <div className="rf-lab-card p-6 flex flex-col gap-3">
        <p className="font-mono text-[13px] text-rf-brick">{err}</p>
        <Link to="/lab/runs">
          <Slab variant="secondary" size="sm">← All runs</Slab>
        </Link>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="rf-lab-card p-6 font-mono text-[12px] text-lab-muted">
        Loading run telemetry…
      </div>
    );
  }

  const latestPoint = run.metrics_history[run.metrics_history.length - 1];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lab-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-lab-muted">
            Run Telemetry · {run.status === 'running' ? 'Polling 3s' : 'Finalized'}
          </p>
          <div className="flex items-center gap-3 mt-0.5">
            <h1 className="font-display text-[24px] font-bold text-lab-text">{run.id}</h1>
            <Pill
              tone="lab"
              variant={
                run.status === 'completed'
                  ? 'good'
                  : run.status === 'running'
                  ? 'sun'
                  : 'bad'
              }
            >
              {run.status}
            </Pill>
          </div>
        </div>
        <Link to="/lab/runs">
          <Slab variant="secondary" size="sm">← All runs</Slab>
        </Link>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono">
        <div className="rf-lab-card p-4">
          <span className="text-[10px] uppercase text-lab-muted block">Epoch</span>
          <strong className="text-[20px] text-lab-text">
            {run.current_epoch} / {run.epochs}
          </strong>
        </div>
        <div className="rf-lab-card p-4">
          <span className="text-[10px] uppercase text-lab-muted block">mAP@50</span>
          <strong className="text-[20px] text-rf-sun">
            {latestPoint?.map50 !== undefined ? latestPoint.map50.toFixed(3) : '—'}
          </strong>
        </div>
        <div className="rf-lab-card p-4">
          <span className="text-[10px] uppercase text-lab-muted block">box_loss</span>
          <strong className="text-[20px] text-rf-sea">
            {latestPoint?.box_loss !== undefined ? latestPoint.box_loss.toFixed(3) : '—'}
          </strong>
        </div>
        <div className="rf-lab-card p-4">
          <span className="text-[10px] uppercase text-lab-muted block">Device</span>
          <strong className="text-[16px] text-lab-text">{run.device}</strong>
        </div>
      </div>

      {/* Live Loss & mAP Curve */}
      <section className="rf-lab-card p-5">
        <h2 className="font-display text-[17px] font-bold text-lab-text mb-3">
          Training Curve
        </h2>
        <LineChart data={run.metrics_history} />
      </section>

      {run.weights_path && (
        <div className="rf-lab-card p-4 font-mono text-[12px] text-rf-sea-light">
          Saved weights: <code>{run.weights_path}</code>
        </div>
      )}

      {run.error_message && (
        <div className="rf-lab-card p-4 font-mono text-[12px]" style={{ borderColor: 'var(--rf-brick)' }}>
          Error: {run.error_message}
        </div>
      )}
    </div>
  );
};
