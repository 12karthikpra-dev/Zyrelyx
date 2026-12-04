import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  apiClient,
  BackendHealth,
  DatasetPrepareResponse,
  DriveInspectResponse,
  EpochMetric,
  TrainingRun,
} from '../api/client';

const DEFAULT_DRIVE_URL =
  'https://drive.google.com/drive/folders/1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q';

const MetricChart: React.FC<{ history: EpochMetric[] }> = ({ history }) => {
  const points = useMemo(() => {
    if (history.length === 0) return { loss: '', map: '' };
    const w = 420;
    const h = 130;
    const maxEpoch = Math.max(2, history[history.length - 1].epoch);
    const maxLoss = Math.max(2.0, ...history.map((d) => d.box_loss + d.cls_loss));
    const toX = (ep: number) => 16 + ((ep - 1) / Math.max(1, maxEpoch - 1)) * (w - 32);
    const lossPts = history
      .map((d) => {
        const y = h - 14 - (Math.min(maxLoss, d.box_loss + d.cls_loss) / maxLoss) * (h - 28);
        return `${toX(d.epoch).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const mapPts = history
      .map((d) => {
        const y = h - 14 - Math.min(1, d.map50) * (h - 28);
        return `${toX(d.epoch).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return { loss: lossPts, map: mapPts };
  }, [history]);

  return (
    <div className="rounded-sm bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between text-label-sm font-label text-light-on-surface-variant">
        <span>Loss &amp; mAP50 progression</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-warning inline-block" /> Total Loss
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-light-primary inline-block" /> mAP@50
          </span>
        </div>
      </div>
      <svg viewBox="0 0 420 130" className="w-full h-32">
        <line x1="16" y1="116" x2="404" y2="116" stroke="#D5CEC3" strokeWidth="1" />
        <line x1="16" y1="14" x2="16" y2="116" stroke="#D5CEC3" strokeWidth="1" />
        {points.loss && <polyline fill="none" stroke="#A65E0A" strokeWidth="2.2" points={points.loss} />}
        {points.map && <polyline fill="none" stroke="#004440" strokeWidth="2.2" points={points.map} />}
      </svg>
    </div>
  );
};

export const TrainPage: React.FC = () => {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);

  const [driveInput, setDriveInput] = useState(DEFAULT_DRIVE_URL);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveInfo, setDriveInfo] = useState<DriveInspectResponse | null>(null);
  const [downloadResult, setDownloadResult] = useState<string | null>(null);

  const [augment, setAugment] = useState(true);
  const [augmentCopies, setAugmentCopies] = useState(1);
  const [prepBusy, setPrepBusy] = useState(false);
  const [prepReport, setPrepReport] = useState<DatasetPrepareResponse | null>(null);
  const [prepError, setPrepError] = useState<string | null>(null);

  const [baseModel, setBaseModel] = useState('yolov8n.pt');
  const [epochs, setEpochs] = useState(50);
  const [imgsz, setImgsz] = useState(640);
  const [batchSize, setBatchSize] = useState(16);
  const [activeRun, setActiveRun] = useState<TrainingRun | null>(null);
  const [trainError, setTrainError] = useState<string | null>(null);

  const labelUploadRef = useRef<HTMLInputElement | null>(null);
  const weightsUploadRef = useRef<HTMLInputElement | null>(null);

  const refreshHealthAndRuns = async () => {
    try {
      const h = await apiClient.health();
      setHealth(h);
      setBackendOffline(false);
      const { runs } = await apiClient.listTrainingRuns();
      if (runs.length > 0 && !activeRun) {
        setActiveRun(runs[0]);
      }
    } catch {
      setBackendOffline(true);
    }
  };

  useEffect(() => {
    refreshHealthAndRuns();
  }, []);

  // Poll active running job every 2s
  useEffect(() => {
    if (!activeRun || activeRun.status !== 'running') return;
    const id = window.setInterval(async () => {
      try {
        const updated = await apiClient.getTrainingRun(activeRun.id);
        setActiveRun(updated);
        if (updated.status !== 'running') {
          refreshHealthAndRuns();
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [activeRun?.id, activeRun?.status]);

  const handleOAuthConnect = async () => {
    setDriveError(null);
    try {
      const { auth_url } = await apiClient.getOAuthUrl();
      window.location.href = auth_url;
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInspectDrive = async () => {
    setDriveError(null);
    setDownloadResult(null);
    setDriveBusy(true);
    try {
      const res = await apiClient.inspectDrive(driveInput);
      setDriveInfo(res);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : String(err));
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDownloadDrive = async () => {
    setDriveError(null);
    setDownloadResult(null);
    setDriveBusy(true);
    try {
      const res = await apiClient.downloadDrive(driveInput);
      setDownloadResult(
        `Downloaded ${res.downloaded_files} file(s) to ${res.local_path}.`
      );
      if (!driveInfo) {
        await handleInspectDrive();
      }
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : String(err));
    } finally {
      setDriveBusy(false);
    }
  };

  const handlePrepareDataset = async () => {
    if (!driveInfo?.folder_id) return;
    setPrepError(null);
    setPrepBusy(true);
    try {
      const res = await apiClient.prepareDataset(driveInfo.folder_id, augment, augmentCopies);
      setPrepReport(res);
      if (res.error) setPrepError(res.error);
    } catch (err) {
      setPrepError(err instanceof Error ? err.message : String(err));
    } finally {
      setPrepBusy(false);
    }
  };

  const handleUploadLabels = async (file: File) => {
    if (!driveInfo?.folder_id) return;
    setPrepError(null);
    setPrepBusy(true);
    try {
      const res = await apiClient.uploadLabels(driveInfo.folder_id, file);
      setDownloadResult(res.message);
      await handlePrepareDataset();
    } catch (err) {
      setPrepError(err instanceof Error ? err.message : String(err));
    } finally {
      setPrepBusy(false);
    }
  };

  const handleStartTraining = async () => {
    const datasetId = prepReport?.dataset_id || driveInfo?.folder_id;
    if (!datasetId) {
      setTrainError('Connect and prepare a Google Drive dataset first.');
      return;
    }
    setTrainError(null);
    try {
      const started = await apiClient.startTraining({
        dataset_id: datasetId,
        epochs,
        imgsz,
        batch_size: batchSize,
        base_model: baseModel,
      });
      const detail = await apiClient.getTrainingRun(started.run_id);
      setActiveRun(detail);
    } catch (err) {
      setTrainError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUploadWeights = async (file: File) => {
    setTrainError(null);
    try {
      const res = await apiClient.uploadWeights(file);
      setDownloadResult(res.message);
      await refreshHealthAndRuns();
    } catch (err) {
      setTrainError(err instanceof Error ? err.message : String(err));
    }
  };

  const latestMetric = activeRun?.metrics_history?.[activeRun.metrics_history.length - 1];

  return (
    <main className="flex-1 w-full max-w-[1280px] mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Dataset &amp; YOLOv8 model training
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Connect your Google Drive dataset, validate and augment images, and train YOLOv8 on your backend or Google Colab GPU.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm flex-wrap">
          <span
            className={`px-3 py-1 rounded-full font-label text-label-md border ${
              backendOffline
                ? 'bg-light-error-container text-light-on-error-container border-light-error/30'
                : 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant'
            }`}
          >
            {backendOffline
              ? 'Backend offline (start FastAPI on :8000)'
              : `Backend online · ${health?.device?.toUpperCase() || 'CPU'}`}
          </span>
          {health?.trained_weights_ready && (
            <span className="px-3 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-md">
              Active model: {health.active_weights}
            </span>
          )}
        </div>
      </div>

      {/* 1. Google Drive Integration */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              1. Google Drive dataset connection
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Paste your Drive folder URL or folder ID. Auth mode:{' '}
              <span className="font-mono text-mono-sm text-light-on-surface">
                {health?.drive_auth?.mode ?? 'public_fallback'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleOAuthConnect}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary font-label text-label-md transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              account_circle
            </span>
            <span>
              {health?.drive_auth?.oauth_connected ? 'Reconnect Google OAuth' : 'Connect Google Drive (OAuth)'}
            </span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-gutter-sm">
          <input
            type="text"
            value={driveInput}
            onChange={(e) => setDriveInput(e.target.value)}
            placeholder="https://drive.google.com/drive/folders/..."
            className="flex-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant px-3 py-2 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
          />
          <button
            type="button"
            disabled={driveBusy}
            onClick={handleInspectDrive}
            className="px-4 py-2 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg disabled:opacity-50 transition-colors duration-state-change"
          >
            {driveBusy ? 'Checking...' : 'Inspect folder'}
          </button>
          <button
            type="button"
            disabled={driveBusy}
            onClick={handleDownloadDrive}
            className="px-4 py-2 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg disabled:opacity-50 transition-colors duration-state-change"
          >
            Download to backend
          </button>
        </div>

        {driveError && (
          <div role="alert" className="p-3 rounded-sm bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {driveError}
          </div>
        )}
        {downloadResult && (
          <div className="p-3 rounded-sm bg-light-secondary-container text-light-on-secondary-container font-body text-body-sm">
            {downloadResult}
          </div>
        )}

        {driveInfo && (
          <div className="flex flex-col gap-gutter-md pt-2 border-t border-light-outline-variant">
            <div className="flex flex-wrap items-center gap-gutter-md">
              <span className="font-label text-label-md text-light-on-surface tabular-nums">
                Images found: <strong>{driveInfo.image_count}</strong>
              </span>
              <span className="font-label text-label-md text-light-on-surface tabular-nums">
                Labels found: <strong>{driveInfo.label_count}</strong> ({driveInfo.label_format})
              </span>
            </div>

            {driveInfo.warning && (
              <div className="p-gutter-md rounded-sm bg-light-tertiary-container text-light-on-tertiary-container flex flex-col gap-2">
                <p className="font-title text-title-md">{driveInfo.warning}</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {driveInfo.annotation_tools.map((tool) => (
                    <a
                      key={tool.name}
                      href={tool.url}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-on-surface flex flex-col gap-1"
                    >
                      <span className="font-title text-title-md text-light-primary">{tool.name}</span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">{tool.note}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Image Preview Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2">
              {driveInfo.preview_images.slice(0, 16).map((img) => (
                <div
                  key={img.id}
                  className="aspect-square rounded-sm overflow-hidden bg-light-surface-container-low border border-light-outline-variant flex flex-col"
                  title={img.name}
                >
                  <img
                    src={`${apiClient.baseUrl}${img.thumbnail_url}`}
                    alt={img.name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Dataset Preparation Pipeline */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              2. Dataset validation, 80/10/10 split &amp; augmentation
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Detects corrupt, tiny (&lt;128px), and duplicate images; parses YOLO/COCO/VOC labels; splits 80/10/10 and augments training data.
            </p>
          </div>

          <div className="flex items-center gap-gutter-sm flex-wrap">
            <input
              ref={labelUploadRef}
              type="file"
              accept=".zip,.json,.xml,.txt,.yaml"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadLabels(f);
              }}
            />
            <button
              type="button"
              disabled={!driveInfo?.folder_id || prepBusy}
              onClick={() => labelUploadRef.current?.click()}
              className="px-3 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary font-label text-label-md disabled:opacity-50"
            >
              Upload labels (.zip / .json)
            </button>

            <label className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface">
              <input
                type="checkbox"
                checked={augment}
                onChange={(e) => setAugment(e.target.checked)}
                className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
              />
              Augment ({augmentCopies}x)
            </label>
            <input
              type="number"
              min="0"
              max="5"
              value={augmentCopies}
              onChange={(e) => setAugmentCopies(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
              className="w-14 rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2 py-1 font-mono text-mono-sm"
            />
            <button
              type="button"
              disabled={!driveInfo?.folder_id || prepBusy}
              onClick={handlePrepareDataset}
              className="px-4 py-2 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg disabled:opacity-50"
            >
              {prepBusy ? 'Preparing...' : 'Prepare dataset'}
            </button>
          </div>
        </div>

        {prepError && (
          <div role="alert" className="p-3 rounded-sm bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {prepError}
          </div>
        )}

        {prepReport && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-gutter-sm">
            {[
              ['Valid images', prepReport.validation_report.valid_count],
              ['Corrupt', prepReport.validation_report.corrupt_count],
              ['Duplicates', prepReport.validation_report.duplicate_count],
              ['Tiny (<128px)', prepReport.validation_report.tiny_count],
              ['Train (80%)', prepReport.split_counts.train],
              ['Val (10%)', prepReport.split_counts.val],
              ['Test (10%)', prepReport.split_counts.test],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                className="p-3 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-center"
              >
                <div className="font-label text-label-sm text-light-on-surface-variant">{label}</div>
                <div className="font-headline text-title-lg text-light-on-surface tabular-nums">{val}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Train YOLOv8 Model */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              3. Train YOLOv8 detection model
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Runs transfer learning on your backend GPU/CPU or import weights trained with{' '}
              <code className="font-mono text-mono-sm">ml/colab_train_roomfit.ipynb</code>.
            </p>
          </div>

          <div className="flex items-center gap-gutter-sm">
            <input
              ref={weightsUploadRef}
              type="file"
              accept=".pt"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadWeights(f);
              }}
            />
            <button
              type="button"
              onClick={() => weightsUploadRef.current?.click()}
              className="px-3 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary font-label text-label-md"
            >
              Upload Colab best.pt
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-gutter-sm items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Base weights</span>
            <select
              value={baseModel}
              onChange={(e) => setBaseModel(e.target.value)}
              className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm"
            >
              <option value="yolov8n.pt">yolov8n.pt (Fast)</option>
              <option value="yolov8s.pt">yolov8s.pt (Balanced)</option>
              <option value="yolov8m.pt">yolov8m.pt (High accuracy)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Epochs</span>
            <input
              type="number"
              min="1"
              max="300"
              value={epochs}
              onChange={(e) => setEpochs(Math.max(1, Number(e.target.value) || 50))}
              className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Image size</span>
            <select
              value={imgsz}
              onChange={(e) => setImgsz(Number(e.target.value))}
              className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm"
            >
              <option value={416}>416</option>
              <option value={640}>640</option>
              <option value={800}>800</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Batch size</span>
            <input
              type="number"
              min="1"
              max="128"
              value={batchSize}
              onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 16))}
              className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm"
            />
          </label>
          <button
            type="button"
            disabled={activeRun?.status === 'running'}
            onClick={handleStartTraining}
            className="h-[38px] px-4 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg disabled:opacity-50 transition-colors duration-state-change"
          >
            {activeRun?.status === 'running' ? 'Training...' : 'Start training'}
          </button>
        </div>

        {trainError && (
          <div role="alert" className="p-3 rounded-sm bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {trainError}
          </div>
        )}

        {activeRun && (
          <div className="flex flex-col gap-gutter-md pt-2 border-t border-light-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="font-mono text-mono-sm text-light-on-surface">
                  Run #{activeRun.id} · Epoch {activeRun.current_epoch} / {activeRun.epochs}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
                  {activeRun.status}
                </span>
              </div>
              {activeRun.status === 'completed' && activeRun.weights_path && (
                <a
                  href={`${apiClient.baseUrl}/api/train/runs/${activeRun.id}/weights`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    download
                  </span>
                  Download best.pt
                </a>
              )}
            </div>

            {activeRun.error_message && (
              <div className="p-3 rounded-sm bg-light-error-container text-light-on-error-container font-body text-body-sm">
                {activeRun.error_message}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-gutter-md">
              <MetricChart history={activeRun.metrics_history} />
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['mAP@50', activeRun.best_metrics?.map50 ?? latestMetric?.map50 ?? 0],
                  ['mAP@50-95', activeRun.best_metrics?.map50_95 ?? latestMetric?.map50_95 ?? 0],
                  ['Precision', activeRun.best_metrics?.precision ?? latestMetric?.precision ?? 0],
                  ['Recall', activeRun.best_metrics?.recall ?? latestMetric?.recall ?? 0],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="p-3 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex flex-col justify-center"
                  >
                    <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
                    <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                      {(Number(val) * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
};
