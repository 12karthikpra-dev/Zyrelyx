import React, { useEffect, useRef, useState } from 'react';
import { ApiError, apiClient } from '../../api/client';
import { inferResponseToReviewData, projectToBackendRecord } from '../../api/adapters';
import { Slab } from '../../components/Slab';
import { useProject } from '../../context/ProjectContext';
import { SAMPLE_PRESETS } from '../../data/presets';
import { useStudioSession } from '../StudioSessionContext';
import { ModelBadge } from '../components/ModelBadge';
import { DashboardIcon } from '../components/DashboardIcon';
import { Pill } from '../components/Pill';
import { PixelGuide } from '../components/PixelGuide';
import { RoomMiniPreview } from '../components/RoomMiniPreview';
import { useToast } from '../components/Toast';
import { useStageReveals } from '../motion/reveals';
import { useTransition } from '../motion/TransitionProvider';
import { Magnetic } from '../stage/Magnetic';

const SCAN_CAPTIONS = [
  'Scanning walls and room boundaries…',
  'Detecting doors, windows, and swing zones…',
  'Mapping existing furniture footprints…',
];

export const UploadDetect: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const { loadSamplePreset, uploadCustomPlan, setReviewGeometry, state } = useProject();
  const {
    healthStatus,
    health,
    setProjectId,
    setLastInfer,
    setIsDetecting,
  } = useStudioSession();
  const { go } = useTransition();
  const { pushToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [captionIndex, setCaptionIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useStageReveals(stageRef, 'upload');

  useEffect(() => {
    setIsDetecting(scanning);
    if (!scanning) return;
    setCaptionIndex(0);
    const id = window.setInterval(() => {
      setCaptionIndex((i) => (i + 1) % SCAN_CAPTIONS.length);
    }, 2500);
    return () => {
      window.clearInterval(id);
      setIsDetecting(false);
    };
  }, [scanning, setIsDetecting]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      setIsDetecting(false);
    };
  }, [setIsDetecting]);

  const readFileDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });

  const handleUploadFile = async (file: File) => {
    const extOk = /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!extOk) {
      setErrorMsg('Please upload a PNG, JPG, or WebP floor plan image.');
      return;
    }

    setErrorMsg(null);
    setScanning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const dataUrl = await readFileDataUrl(file);
      const inferRes = await apiClient.inferFloorplan(file, controller.signal);
      setLastInfer(inferRes);

      const mapped = inferResponseToReviewData(inferRes);
      const cleanName = file.name.replace(/\.[^/.]+$/, '') || 'Uploaded Floor Plan';
      const nextId = `upload-${Date.now()}`;

      uploadCustomPlan(file.name, dataUrl);
      setReviewGeometry({
        projectName: cleanName,
        sourceKind: 'upload',
        planImageUrl: dataUrl,
        dimensions: mapped.dimensions,
        openings: mapped.openings,
        detectedItems: mapped.detectedItems,
      });
      setProjectId(nextId);

      const payload = projectToBackendRecord(
        nextId,
        cleanName,
        'upload',
        inferRes.saved_image_path ?? null,
        mapped.dimensions,
        mapped.openings,
        mapped.detectedItems,
        state.selectedLayoutId,
        state.selectedMovementId,
        state.editorItems,
      );
      apiClient.saveProject(payload).catch(() => {});

      pushToast({
        title: 'Floor plan analyzed',
        detail: `Detected ${mapped.detectedItems.length} furniture items and ${mapped.openings.length} openings.`,
        tone: 'good',
      });
      go(`/app/${nextId}/review`, 'forward');
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        pushToast({ title: 'Scan cancelled', tone: 'info' });
      } else if (err instanceof ApiError) {
        setErrorMsg(`Server returned ${err.status}: ${err.detail}`);
      } else {
        setErrorMsg(
          'Could not reach the detection server. Start FastAPI on port 8000, or open any sample planet below.',
        );
      }
    } finally {
      setScanning(false);
      abortRef.current = null;
    }
  };

  const handleOpenSample = (sampleId: string) => {
    const preset = SAMPLE_PRESETS.find((p) => p.id === sampleId);
    if (!preset) return;
    loadSamplePreset(sampleId);
    const nextId = `sample-${sampleId}`;
    setProjectId(nextId);

    const payload = projectToBackendRecord(
      nextId,
      preset.name,
      'sample',
      null,
      preset.dimensions,
      preset.openings,
      preset.detectedItems,
      'balanced',
      preset.defaultMovementId,
      [],
    );
    apiClient.saveProject(payload).catch(() => {});
    go(`/app/${nextId}/review`, 'forward');
  };

  return (
    <div ref={stageRef} className="h-full flex flex-col justify-between gap-3 overflow-hidden">
      {/* Header Row on Teal Desk */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1 shrink-0">
        <div>
          <p className="font-slab text-[10px] uppercase tracking-[0.08em] text-app-line opacity-80">
            Step 1 of 5 · Import Plan
          </p>
          <div className="overflow-hidden">
            <h1 data-reveal="line" className="rf-v2-title">
              UPLOAD PLAN.
            </h1>
          </div>
        </div>
        <ModelBadge status={healthStatus} health={health} />
      </div>

      {/* Main Centered Tracing-Paper Cream Sheet + 3 Mini-Planet Sample Presets */}
      <div className="flex-1 min-h-0 flex flex-col justify-center gap-4 max-w-[1040px] w-full mx-auto">
        <section
          data-reveal="clip"
          className="rf-app-sheet-card relative p-5 sm:p-6 flex flex-col gap-3"
        >
          {/* Corner registration crosshair ticks */}
          <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 font-mono text-[11px] text-app-muted">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 font-mono text-[11px] text-app-muted">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 font-mono text-[11px] text-app-muted">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 font-mono text-[11px] text-app-muted">+</span>

          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadFile(f);
              e.target.value = '';
            }}
          />

          {scanning ? (
            <div className="py-7 px-4 rounded-[6px] border-2 border-dashed border-rf-ink bg-rf-cream flex flex-col items-center justify-center gap-3 text-center">
              <PixelGuide pose="scan" size={64} />
              <div>
                <p className="font-mono text-[13px] font-bold text-app-line">
                  {SCAN_CAPTIONS[captionIndex]}
                </p>
                <p className="font-body text-[12px] text-app-muted mt-0.5">
                  Detecting geometry via <code>/api/infer</code>.
                </p>
              </div>
              <Slab variant="secondary" size="sm" onClick={() => abortRef.current?.abort()}>
                Cancel scan
              </Slab>
            </div>
          ) : (
            <div
              role="button"
              tabIndex={0}
              data-cursor="UPLOAD"
              aria-label="Drop a floor plan image or press Enter to browse files"
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleUploadFile(f);
              }}
              className="py-6 px-5 rounded-[10px] border-[1.5px] border-dashed flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer transition-colors"
              style={{
                borderColor: 'color-mix(in srgb, var(--rf-ink) 55%, transparent)',
                backgroundColor: dragOver
                  ? 'color-mix(in srgb, var(--rf-sea-light) 55%, transparent)'
                  : 'color-mix(in srgb, var(--rf-white) 38%, transparent)',
              }}
            >
              <div className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="w-12 h-12 rounded-[10px] border-[1.5px] flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--rf-sea-light) 52%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--rf-ink) 55%, transparent)',
                    color: 'var(--rf-ink)',
                  }}
                >
                  <DashboardIcon name="floorplan" size={24} />
                </span>
                <div>
                  <p className="font-display text-[18px] font-bold text-app-line">
                    Drop a floor plan PNG, JPG, or WebP here
                  </p>
                  <p className="font-body text-[13px] text-app-muted mt-0.5">
                    Your plan is sent to our server to detect walls, doors and furniture.
                  </p>
                </div>
              </div>
              <Magnetic>
                <Slab variant="primary" size="md" type="button">
                  Choose file
                </Slab>
              </Magnetic>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-[5px] border-[1.5px] border-rf-brick flex items-center justify-between gap-3"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--rf-brick) 12%, var(--rf-white))',
              }}
            >
              <p className="font-body text-[12px] text-app-line font-medium">{errorMsg}</p>
              <Slab variant="secondary" size="sm" onClick={() => setErrorMsg(null)}>
                Dismiss
              </Slab>
            </div>
          )}
        </section>

        {/* Three Calibrated Sample Planets */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <span className="font-slab text-[11px] uppercase tracking-[0.06em] text-app-line">
              Or launch a calibrated sample room
            </span>
            <Pill variant="neutral">Works offline &amp; with FastAPI</Pill>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {SAMPLE_PRESETS.map((sample, idx) => (
              <button
                key={sample.id}
                type="button"
                data-cursor="OPEN"
                data-reveal="row"
                onClick={() => handleOpenSample(sample.id)}
                className="rf-app-card p-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div
                  className="rf-island-bob w-[76px] h-[76px] rounded-full border-2 border-rf-ink overflow-hidden bg-rf-white shrink-0"
                  style={{ animationDelay: `${idx * 0.4}s` }}
                >
                  <RoomMiniPreview
                    dimensions={sample.dimensions}
                    openings={sample.openings}
                    items={sample.detectedItems}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h2 className="font-display text-[15px] font-bold text-app-line truncate">
                      {sample.name}
                    </h2>
                  </div>
                  <p className="font-mono text-[10px] text-app-muted mt-0.5">
                    {sample.dimensions.widthM}×{sample.dimensions.lengthM}m · {sample.detectedItems.length} items
                  </p>
                  <span className="inline-block font-slab text-[10px] uppercase tracking-[0.06em] text-rf-forest mt-1.5">
                    Open sample →
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
