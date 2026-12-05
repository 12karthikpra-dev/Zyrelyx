import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import type { DatasetInfo, PrepareDatasetResponse } from '../api/types';
import { Field, TextInput } from '../app/components/Field';
import { Pill } from '../app/components/Pill';
import { Toggle } from '../app/components/Toggle';
import { Slab } from '../components/Slab';

export const PrepareDataset: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [datasetId, setDatasetId] = useState(searchParams.get('dataset') || 'default');
  const [augment, setAugment] = useState(true);
  const [augmentCopies, setAugmentCopies] = useState(2);
  const [info, setInfo] = useState<DatasetInfo | null>(null);
  const [prepRes, setPrepRes] = useState<PrepareDatasetResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    apiClient.getDataset(datasetId).then(setInfo).catch(() => setInfo(null));
  }, [datasetId]);

  const handlePrepare = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiClient.prepareDataset(datasetId, augment, augmentCopies);
      setPrepRes(res);
      setStatusMsg(`Prepared split: train ${res.split_counts.train} / val ${res.split_counts.val} / test ${res.split_counts.test}`);
    } catch (e) {
      setStatusMsg((e as Error).message || 'Prepare failed');
    } finally {
      setBusy(false);
    }
  };

  const handleLabelUpload = async (file: File) => {
    setBusy(true);
    try {
      const res = await apiClient.uploadDatasetLabels(datasetId, file);
      setStatusMsg(res.message);
      const updated = await apiClient.getDataset(datasetId).catch(() => null);
      if (updated) setInfo(updated);
    } catch (e) {
      setStatusMsg((e as Error).message || 'Label upload failed');
    } finally {
      setBusy(false);
    }
  };

  const activeSplits = prepRes?.split_counts ?? info?.split_counts;
  const activeClasses = prepRes?.classes ?? info?.classes ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lab-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-lab-muted">
            Dataset Validation &amp; Split
          </p>
          <h1 className="font-display text-[26px] font-bold text-lab-text">
            Prepare YOLO Dataset
          </h1>
        </div>

        <Slab
          variant="primary"
          size="md"
          disabled={!activeSplits}
          onClick={() => navigate(`/lab/train?dataset=${encodeURIComponent(datasetId)}`)}
        >
          Continue to Train →
        </Slab>
      </div>

      {statusMsg && (
        <div role="status" className="rf-lab-card p-3.5 font-mono text-[12px] text-rf-sun">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rf-lab-card p-5 flex flex-col gap-4">
          <h2 className="font-display text-[17px] font-bold text-lab-text">
            Split &amp; Augmentation Config
          </h2>

          <Field tone="lab" label="Dataset ID" htmlFor="prep-ds-id">
            <TextInput
              id="prep-ds-id"
              tone="lab"
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
            />
          </Field>

          <Toggle
            tone="lab"
            checked={augment}
            onChange={setAugment}
            label="Geometric floor-plan augmentations"
            description="90° rotations, horizontal/vertical flips"
          />

          {augment && (
            <Field tone="lab" label="Augmentation copies per image" htmlFor="prep-aug-n">
              <TextInput
                id="prep-aug-n"
                tone="lab"
                type="number"
                min={1}
                max={5}
                value={augmentCopies}
                onChange={(e) => setAugmentCopies(Number(e.target.value) || 1)}
              />
            </Field>
          )}

          <div className="pt-2 flex flex-wrap gap-3">
            <Slab variant="primary" size="md" disabled={busy} onClick={handlePrepare}>
              {busy ? 'Preparing…' : 'Validate & Split Dataset'}
            </Slab>
            <label className="inline-flex items-center px-3 py-2 rounded-[4px] border border-lab-line bg-lab-bg font-mono text-[11px] font-semibold cursor-pointer hover:border-rf-sun">
              Upload Roboflow ZIP/YAML
              <input
                type="file"
                accept=".zip,.yaml,.yml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLabelUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </section>

        <section className="rf-lab-card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[17px] font-bold text-lab-text">
              Class &amp; Split Summary
            </h2>
            <Pill tone="lab" variant={info?.has_labels || prepRes?.has_labels ? 'good' : 'warn'}>
              {info?.label_format || prepRes?.label_format || 'unknown'}
            </Pill>
          </div>

          {activeSplits ? (
            <div className="grid grid-cols-3 gap-2 font-mono text-[12px]">
              <div className="p-3 rounded-[5px] border border-lab-line bg-lab-bg">
                <span className="block text-[10px] text-lab-muted">TRAIN</span>
                <strong className="text-[18px] text-rf-sea">{activeSplits.train}</strong>
              </div>
              <div className="p-3 rounded-[5px] border border-lab-line bg-lab-bg">
                <span className="block text-[10px] text-lab-muted">VAL</span>
                <strong className="text-[18px] text-rf-sun">{activeSplits.val}</strong>
              </div>
              <div className="p-3 rounded-[5px] border border-lab-line bg-lab-bg">
                <span className="block text-[10px] text-lab-muted">TEST</span>
                <strong className="text-[18px] text-lab-text">{activeSplits.test}</strong>
              </div>
            </div>
          ) : (
            <p className="font-body text-[13px] text-lab-muted">
              No prepared split yet. Run validation to inspect class coverage.
            </p>
          )}

          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-lab-line">
            {activeClasses.map((cls) => (
              <Pill key={cls} tone="lab" variant="neutral">
                {cls}
              </Pill>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
