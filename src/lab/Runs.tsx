import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import type { TrainingRun } from '../api/types';
import { Pill } from '../app/components/Pill';
import { Slab } from '../components/Slab';

export const RunsList: React.FC = () => {
  const [runs, setRuns] = useState<TrainingRun[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient
      .listTrainingRuns()
      .then((res) => setRuns(res.runs ?? []))
      .catch(() => setRuns([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4 border-b border-lab-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-lab-muted">
            Training History
          </p>
          <h1 className="font-display text-[26px] font-bold text-lab-text">
            Experiment Runs
          </h1>
        </div>
        <Link to="/lab/train">
          <Slab variant="primary" size="sm">+ New run</Slab>
        </Link>
      </div>

      {loading ? (
        <div className="rf-lab-card p-6 font-mono text-[12px] text-lab-muted">
          Fetching runs…
        </div>
      ) : runs.length === 0 ? (
        <div className="rf-lab-card p-6 flex items-center justify-between gap-4">
          <p className="font-body text-[14px] text-lab-muted">
            No training runs recorded yet.
          </p>
          <Link to="/lab/train">
            <Slab variant="primary" size="sm">Launch first run →</Slab>
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {runs.map((r) => (
            <Link
              key={r.id}
              to={`/lab/runs/${r.id}`}
              className="rf-lab-card p-4 flex flex-wrap items-center justify-between gap-4 hover:border-rf-sun transition-colors"
            >
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[14px] font-bold text-lab-text">
                    {r.id}
                  </span>
                  <Pill
                    tone="lab"
                    variant={
                      r.status === 'completed'
                        ? 'good'
                        : r.status === 'running'
                        ? 'sun'
                        : 'bad'
                    }
                  >
                    {r.status}
                  </Pill>
                </div>
                <p className="font-mono text-[12px] text-lab-muted mt-1">
                  {r.base_model} · {r.current_epoch}/{r.epochs} epochs · imgsz {r.imgsz} · {r.device}
                </p>
              </div>

              <div className="font-mono text-[12px] text-rf-sea-light">
                {r.best_metrics?.map50
                  ? `mAP@50 ${r.best_metrics.map50.toFixed(3)}`
                  : 'View live chart →'}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
