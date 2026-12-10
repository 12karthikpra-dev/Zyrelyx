import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import { Field, SelectInput, TextInput } from '../app/components/Field';
import { Slab } from '../components/Slab';

export const TrainLaunch: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [datasetId, setDatasetId] = useState(searchParams.get('dataset') || 'default');
  const [baseModel, setBaseModel] = useState('yolo11s.pt');
  const [epochs, setEpochs] = useState(40);
  const [imgsz, setImgsz] = useState(640);
  const [batchSize, setBatchSize] = useState(8);
  const [launching, setLaunching] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLaunching(true);
    setErr(null);
    try {
      const res = await apiClient.startTraining({
        dataset_id: datasetId,
        epochs,
        imgsz,
        batch_size: batchSize,
        base_model: baseModel,
      });
      navigate(`/lab/runs/${res.run_id}`);
    } catch (error) {
      setErr((error as Error).message || 'Could not launch training job');
      setLaunching(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-[720px]">
      <div className="border-b border-lab-line pb-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-lab-muted">
          Ultralytics Training Job
        </p>
        <h1 className="font-display text-[26px] font-bold text-lab-text">
          Configure &amp; Launch Run
        </h1>
      </div>

      {err && (
        <div role="alert" className="rf-lab-card p-3.5 font-mono text-[12px]" style={{ borderColor: 'var(--rf-brick)' }}>
          {err}
        </div>
      )}

      <form onSubmit={handleSubmit} className="rf-lab-card p-6 flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field tone="lab" label="Dataset ID" htmlFor="tr-ds">
            <TextInput
              id="tr-ds"
              tone="lab"
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
            />
          </Field>

          <Field tone="lab" label="Base checkpoint" htmlFor="tr-base">
            <SelectInput
              id="tr-base"
              tone="lab"
              value={baseModel}
              onChange={(e) => setBaseModel(e.target.value)}
            >
              <option value="BertChristiaens/controlnet-seg-room">BertChristiaens/controlnet-seg-room (Seg Room ControlNet)</option>
              <option value="kujiale-ai/controlnet-layout">kujiale-ai/controlnet-layout (7-ch Layout ControlNet)</option>
              <option value="yolo11n.pt">yolo11n.pt (nano)</option>
              <option value="yolo11s.pt">yolo11s.pt (small)</option>
              <option value="yolo11m.pt">yolo11m.pt (medium)</option>
              <option value="yolov8s.pt">yolov8s.pt (v8 small)</option>
            </SelectInput>
          </Field>

          <Field tone="lab" label="Epochs" htmlFor="tr-epochs">
            <TextInput
              id="tr-epochs"
              tone="lab"
              type="number"
              min={5}
              max={300}
              value={epochs}
              onChange={(e) => setEpochs(Number(e.target.value) || 40)}
            />
          </Field>

          <Field tone="lab" label="Image size (px)" htmlFor="tr-imgsz">
            <SelectInput
              id="tr-imgsz"
              tone="lab"
              value={imgsz}
              onChange={(e) => setImgsz(Number(e.target.value))}
            >
              <option value={512}>512 × 512</option>
              <option value={640}>640 × 640</option>
              <option value={768}>768 × 768</option>
            </SelectInput>
          </Field>

          <Field tone="lab" label="Batch size" htmlFor="tr-batch">
            <TextInput
              id="tr-batch"
              tone="lab"
              type="number"
              min={1}
              max={64}
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value) || 8)}
            />
          </Field>
        </div>

        <div className="pt-2 flex justify-end">
          <Slab variant="primary" size="md" type="submit" disabled={launching}>
            {launching ? 'Starting…' : 'Launch Training Run'}
          </Slab>
        </div>
      </form>
    </div>
  );
};
