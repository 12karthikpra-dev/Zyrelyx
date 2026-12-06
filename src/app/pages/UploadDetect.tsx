import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError, apiClient } from '../../api/client';
import { inferResponseToReviewData, projectToBackendRecord } from '../../api/adapters';
import { Slab } from '../../components/Slab';
import { useProject } from '../../context/ProjectContext';
import { SAMPLE_PRESETS } from '../../data/presets';
import type { RoomType } from '../../types/roomfit';
import {
  parseBinaryCadFile,
  parseDxfContent,
  parseSvgCadContent,
} from '../../utils/autocadParser';
import { analyzeFloorplanImage, extractStyleFeatureVector } from '../../utils/floorplanVision';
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
  'Reading AutoCAD layers, walls & boundaries…',
  'Detecting doors, windows & opening swings…',
  'Extracting furniture dimensions & placements…',
];

export const UploadDetect: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [searchParams] = useSearchParams();
  const { loadSamplePreset, uploadCustomPlan, appendUploadedRoomToHouse, state } = useProject();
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

  const [appendMode, setAppendMode] = useState<boolean>(
    () => searchParams.get('mode') === 'add-room'
  );
  const [targetRoomType, setTargetRoomType] = useState<string>(
    () => searchParams.get('roomType') || ''
  );
  const [customRoomName, setCustomRoomName] = useState<string>('');
  const [dragOver, setDragOver] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [captionIndex, setCaptionIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cadUrl, setCadUrl] = useState('');
  const [knownWidthM, setKnownWidthM] = useState('');
  const [knownLengthM, setKnownLengthM] = useState('');

  useEffect(() => {
    const modeParam = searchParams.get('mode') === 'add-room';
    const typeParam = searchParams.get('roomType') || '';
    if (modeParam) setAppendMode(true);
    if (typeParam) setTargetRoomType(typeParam);
  }, [searchParams]);

  useStageReveals(stageRef, 'upload');

  useEffect(() => {
    setIsDetecting(scanning);
    if (!scanning) return;
    setCaptionIndex(0);
    const id = window.setInterval(() => {
      setCaptionIndex((i) => (i + 1) % SCAN_CAPTIONS.length);
    }, 2200);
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

  const applyExtractedPlan = async (
    fileName: string,
    previewUrl: string,
    inferRes: Awaited<ReturnType<typeof analyzeFloorplanImage>>,
    noticeSummary?: string,
    dynamicsNote?: string,
  ) => {
    // Allow explicit user-supplied width/length to scale all normalized detections
    const parsedW = parseFloat(knownWidthM);
    const parsedL = parseFloat(knownLengthM);
    const overriddenInfer = {
      ...inferRes,
      dimensions_m: {
        widthM: !Number.isNaN(parsedW) && parsedW >= 1.5 ? parsedW : inferRes.dimensions_m?.widthM ?? 5.4,
        lengthM: !Number.isNaN(parsedL) && parsedL >= 1.5 ? parsedL : inferRes.dimensions_m?.lengthM ?? 4.2,
        heightM: inferRes.dimensions_m?.heightM ?? 2.8,
      },
    };

    setLastInfer(overriddenInfer);
    const mapped = inferResponseToReviewData(overriddenInfer);
    const cleanName = fileName.replace(/\.[^/.]+$/, '') || 'Uploaded Floor Plan';
    const nextId = `upload-${Date.now()}`;

    if (appendMode) {
      appendUploadedRoomToHouse({
        fileName,
        dataUrl: previewUrl,
        dimensions: mapped.dimensions,
        openings: mapped.openings,
        detectedItems: mapped.detectedItems,
        recommendedMovementId: overriddenInfer.recommended_movement_id,
        rooms: undefined,
        roomName: customRoomName.trim() || undefined,
        roomType: (targetRoomType as RoomType) || undefined,
        dynamicsNote,
      });
    } else {
      uploadCustomPlan(fileName, previewUrl, {
        dimensions: mapped.dimensions,
        openings: mapped.openings,
        detectedItems: mapped.detectedItems,
        recommendedMovementId: overriddenInfer.recommended_movement_id,
        rooms: overriddenInfer.rooms,
        dynamicsNote,
      });
    }
    setProjectId(nextId);

    const payload = projectToBackendRecord(
      nextId,
      cleanName,
      'upload',
      overriddenInfer.saved_image_path ?? null,
      mapped.dimensions,
      mapped.openings,
      mapped.detectedItems,
      state.selectedLayoutId,
      overriddenInfer.recommended_movement_id || state.selectedMovementId,
      [],
    );
    apiClient.saveProject(payload).catch(() => {});

    pushToast({
      title: appendMode
        ? 'Room added to House Builder'
        : overriddenInfer.rooms && overriddenInfer.rooms.length > 1
        ? `Split into ${overriddenInfer.rooms.length} separate rooms`
        : 'Floor plan analyzed',
      detail:
        noticeSummary ||
        `${mapped.dimensions.widthM}×${mapped.dimensions.lengthM}m · ${mapped.detectedItems.length} furniture items & ${mapped.openings.length} openings.`,
      tone: 'good',
    });
    go(`/app/${nextId}/review`, 'forward');
  };

  const handleUploadFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    const isDxf = lower.endsWith('.dxf');
    const isSvg = lower.endsWith('.svg');
    const isDwg = lower.endsWith('.dwg');
    const isDwj = lower.endsWith('.dwj');
    const isImage = /\.(png|jpe?g|webp)$/i.test(lower);

    if (!isDxf && !isSvg && !isDwg && !isDwj && !isImage) {
      setErrorMsg('Upload a floor plan PNG, JPG, WebP, AutoCAD .DWJ, .DWG, .DXF, or .SVG file.');
      return;
    }

    setErrorMsg(null);
    setScanning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const parsedW = parseFloat(knownWidthM);
      const parsedL = parseFloat(knownLengthM);
      const dimOpts = {
        widthM: !Number.isNaN(parsedW) && parsedW >= 1.5 ? parsedW : undefined,
        lengthM: !Number.isNaN(parsedL) && parsedL >= 1.5 ? parsedL : undefined,
      };

      if (isDwg || isDwj) {
        const buf = new Uint8Array(await file.arrayBuffer());
        const cad = await parseBinaryCadFile(buf, file.name, dimOpts);
        apiClient.inferFloorplan(file, controller.signal).catch(() => null);
        await applyExtractedPlan(file.name, cad.previewDataUrl, cad.infer, cad.summary);
        return;
      }

      if (isDxf) {
        const text = await file.text();
        const cad = parseDxfContent(text, file.name);
        // Upload to Supabase storage in background if online
        apiClient.inferFloorplan(file, controller.signal).catch(() => null);
        await applyExtractedPlan(file.name, cad.previewDataUrl, cad.infer, cad.summary);
        return;
      }

      if (isSvg) {
        const text = await file.text();
        const cad = parseSvgCadContent(text, file.name);
        await applyExtractedPlan(file.name, cad.previewDataUrl, cad.infer, cad.summary);
        return;
      }

      // Image floor plan / AutoCAD plot export: run real CV image geometry + Kaggle style classifier + optional backend YOLO merge
      const dataUrl = await readFileDataUrl(file);
      const styleVec = await extractStyleFeatureVector(dataUrl).catch(() => []);

      const [clientVision, serverInfer, stylePred] = await Promise.all([
        analyzeFloorplanImage(dataUrl, dimOpts),
        apiClient.inferFloorplan(file, controller.signal).catch(() => null),
        styleVec.length >= 8
          ? apiClient.classifyImageStyle(styleVec, controller.signal).catch(() => null)
          : Promise.resolve(null),
      ]);

      const detectedStyleId =
        stylePred?.top_match?.style_id || serverInfer?.recommended_movement_id;

      // Use real server YOLO detections if trained YOLO returned non-empty detections, otherwise real client CV
      const finalInfer =
        serverInfer && serverInfer.detections && serverInfer.detections.length > 0
          ? {
              ...serverInfer,
              rooms:
                serverInfer.rooms && serverInfer.rooms.length > 1
                  ? serverInfer.rooms
                  : clientVision.rooms,
              recommended_movement_id: detectedStyleId,
              dimensions_m:
                serverInfer.dimensions_m ?? clientVision.dimensions_m,
            }
          : {
              ...clientVision,
              saved_image_path: serverInfer?.saved_image_path,
              recommended_movement_id: detectedStyleId,
            };

      const hfNote = stylePred?.hf_calibrated && stylePred?.dynamics?.condition_stats
        ? `HF ellljoy/interior-design (${stylePred.top_match?.style_name ?? 'calibrated'} · open center ${Math.round((stylePred.dynamics.condition_stats.open_center_mean ?? 0.5) * 100)}%, symmetry ${Math.round((stylePred.dynamics.condition_stats.sym_mean ?? 0.6) * 100)}%)`
        : stylePred?.top_match
        ? `AI style match: ${stylePred.top_match.style_name} (${Math.round(stylePred.top_match.similarity * 100)}%)`
        : undefined;

      const styleSummary = stylePred?.top_match
        ? `${finalInfer.dimensions_m?.widthM ?? 4.8}×${finalInfer.dimensions_m?.lengthM ?? 3.9}m · AI detected ${finalInfer.detections?.length ?? 0} objects${finalInfer.rooms && finalInfer.rooms.length > 1 ? ` across ${finalInfer.rooms.length} rooms` : ''} · ${stylePred.top_match.style_name} (${Math.round(stylePred.top_match.similarity * 100)}%)${stylePred.hf_calibrated ? ' [HF+Kaggle]' : ''}`
        : undefined;

      await applyExtractedPlan(file.name, dataUrl, finalInfer, styleSummary, hfNote);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        pushToast({ title: 'Scan cancelled', tone: 'info' });
      } else if (err instanceof ApiError) {
        setErrorMsg(`Server returned ${err.status}: ${err.detail}`);
      } else {
        setErrorMsg((err as Error).message || 'Could not analyze uploaded floor plan.');
      }
    } finally {
      setScanning(false);
      abortRef.current = null;
    }
  };

  const handleFetchCadUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = cadUrl.trim();
    if (!target) {
      setErrorMsg('Paste an AutoCAD .dxf, .svg, Google Drive file link, or floor plan URL.');
      return;
    }
    setErrorMsg(null);
    setScanning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const fetched = await apiClient.fetchCadFromUrl(target, controller.signal);
      const isBinaryCadUrl =
        fetched.is_dwg ||
        fetched.is_dwj ||
        /\.(dwg|dwj)(\?|$)/i.test(fetched.file_name) ||
        /\.(dwg|dwj)(\?|$)/i.test(target);
      if (isBinaryCadUrl && (fetched.data_url || fetched.text_content)) {
        let bytes: Uint8Array;
        if (fetched.data_url) {
          const base64 = fetched.data_url.split(',')[1] || '';
          const binStr = atob(base64);
          bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        } else {
          bytes = new TextEncoder().encode(fetched.text_content || '');
        }
        const parsedW = parseFloat(knownWidthM);
        const parsedL = parseFloat(knownLengthM);
        const resolvedName = /\.(dwg|dwj)$/i.test(fetched.file_name)
          ? fetched.file_name
          : `${fetched.file_name || 'autocad-plan'}.${fetched.is_dwj || /\.dwj/i.test(target) ? 'dwj' : 'dwg'}`;
        const cad = await parseBinaryCadFile(bytes, resolvedName, {
          widthM: !Number.isNaN(parsedW) && parsedW >= 1.5 ? parsedW : undefined,
          lengthM: !Number.isNaN(parsedL) && parsedL >= 1.5 ? parsedL : undefined,
        });
        await applyExtractedPlan(resolvedName, cad.previewDataUrl, cad.infer, cad.summary);
        return;
      }
      if (fetched.is_dxf && fetched.text_content) {
        const cad = parseDxfContent(fetched.text_content, fetched.file_name);
        await applyExtractedPlan(fetched.file_name, cad.previewDataUrl, cad.infer, cad.summary);
        return;
      }
      if (fetched.is_svg && fetched.text_content) {
        const cad = parseSvgCadContent(fetched.text_content, fetched.file_name);
        await applyExtractedPlan(fetched.file_name, cad.previewDataUrl, cad.infer, cad.summary);
        return;
      }
      if (fetched.data_url) {
        const parsedW = parseFloat(knownWidthM);
        const parsedL = parseFloat(knownLengthM);
        const vision = await analyzeFloorplanImage(fetched.data_url, {
          widthM: !Number.isNaN(parsedW) && parsedW >= 1.5 ? parsedW : undefined,
          lengthM: !Number.isNaN(parsedL) && parsedL >= 1.5 ? parsedL : undefined,
        });
        await applyExtractedPlan(fetched.file_name, fetched.data_url, vision);
        return;
      }
      setErrorMsg('Fetched file did not contain a readable CAD drawing or image.');
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg(
          err instanceof ApiError
            ? err.detail
            : 'Could not fetch CAD URL. Ensure the link is publicly shared.',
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
    <div ref={stageRef} className="h-full flex flex-col justify-between gap-2.5 overflow-y-auto md:overflow-hidden">
      {/* Header Row on Teal Desk */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1 shrink-0">
        <div>
          <p className="font-slab text-[10px] uppercase tracking-[0.08em] text-app-line opacity-80">
            Step 1 of 5 · Import Floor Plan or AutoCAD
          </p>
          <div className="overflow-hidden">
            <h1 data-reveal="line" className="rf-v2-title">
              UPLOAD PLAN.
            </h1>
          </div>
        </div>
        <ModelBadge status={healthStatus} health={health} />
      </div>

      {/* Main Centered Tracing-Paper Cream Sheet + Fetch AutoCAD + Samples */}
      <div className="flex-1 min-h-0 flex flex-col justify-center gap-3 max-w-[1040px] w-full mx-auto">
        <section
          data-reveal="clip"
          className="rf-app-sheet-card relative p-4 sm:p-5 flex flex-col gap-3"
        >
          <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 font-mono text-[11px] text-app-muted">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 font-mono text-[11px] text-app-muted">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 font-mono text-[11px] text-app-muted">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 font-mono text-[11px] text-app-muted">+</span>

          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.dxf,.svg,.dwg,.dwj,image/png,image/jpeg,image/webp,image/svg+xml,application/json,application/zip,application/acad,application/octet-stream"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadFile(f);
              e.target.value = '';
            }}
          />

          {/* Progressive Multi-Room House Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-rf-line">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="upload-mode-new"
                onClick={() => setAppendMode(false)}
                className={`px-2.5 py-1 rounded-[3px] border text-[11px] font-semibold transition-colors ${
                  !appendMode
                    ? 'bg-rf-ink text-white border-rf-ink'
                    : 'bg-white text-rf-ink border-rf-line hover:border-rf-ink/50'
                }`}
              >
                New Project / Multi-Room Plan
              </button>
              <button
                type="button"
                data-testid="upload-mode-append"
                onClick={() => setAppendMode(true)}
                className={`px-2.5 py-1 rounded-[3px] border text-[11px] font-semibold transition-colors ${
                  appendMode
                    ? 'bg-rf-forest text-white border-rf-forest'
                    : 'bg-white text-rf-ink border-rf-line hover:border-rf-ink/50'
                }`}
              >
                + Add as Room #{(state.rooms?.length ?? 1) + 1} to House (Progressive Build)
              </button>
            </div>
            {appendMode && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customRoomName}
                  onChange={(e) => setCustomRoomName(e.target.value)}
                  placeholder="Optional room label (e.g. Bedroom)"
                  aria-label="Room label when appending to house"
                  className="px-2.5 py-1 text-[11px] rounded-[3px] border border-rf-ink bg-white text-app-line w-52"
                />
                <Pill variant="good">
                  Current House: {state.rooms?.length ?? 1} Room{(state.rooms?.length ?? 1) === 1 ? '' : 's'}
                </Pill>
              </div>
            )}
          </div>

          {scanning ? (
            <div className="py-6 px-4 rounded-[6px] border-2 border-dashed border-rf-ink bg-rf-cream flex flex-col items-center justify-center gap-3 text-center">
              <PixelGuide pose="scan" size={58} />
              <div>
                <p className="font-mono text-[13px] font-bold text-app-line">
                  {SCAN_CAPTIONS[captionIndex]}
                </p>
                <p className="font-body text-[12px] text-app-muted mt-0.5">
                  Parsing CAD entities, wall bounds &amp; furniture blocks…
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
              aria-label="Drop an AutoCAD DXF/SVG or floor plan image here"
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
              className="py-4 px-5 rounded-[10px] border-[1.5px] border-dashed flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer transition-colors"
              style={{
                borderColor: 'color-mix(in srgb, var(--rf-ink) 55%, transparent)',
                backgroundColor: dragOver
                  ? 'color-mix(in srgb, var(--rf-sea-light) 55%, transparent)'
                  : 'color-mix(in srgb, var(--rf-white) 45%, transparent)',
              }}
            >
              <div className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="w-11 h-11 rounded-[10px] border-[1.5px] flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--rf-sea-light) 52%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--rf-ink) 55%, transparent)',
                    color: 'var(--rf-ink)',
                  }}
                >
                  <DashboardIcon name="floorplan" size={22} />
                </span>
                <div>
                  <p className="font-display text-[17px] font-bold text-app-line">
                    Drop AutoCAD (.DWJ / .DWG / .DXF / .SVG) or PNG, JPG floor plan here
                  </p>
                  <p className="font-body text-[12px] text-app-muted mt-0.5">
                    Reads actual CAD units, walls, openings &amp; furniture blocks instead of sample defaults.
                  </p>
                </div>
              </div>
              <Magnetic>
                <Slab variant="primary" size="md" type="button">
                  Choose CAD / Image
                </Slab>
              </Magnetic>
            </div>
          )}

          {/* Optional Room Scale Calibration + Fetch from AutoCAD URL */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-2.5 pt-1 border-t border-rf-sage/70">
            <form onSubmit={handleFetchCadUrl} className="flex items-center gap-2">
              <input
                type="url"
                value={cadUrl}
                onChange={(e) => setCadUrl(e.target.value)}
                placeholder="Fetch from AutoCAD / URL (.dwj, .dwg, .dxf, .svg, or Drive link)..."
                aria-label="Fetch floor plan from AutoCAD or image URL"
                className="flex-1 min-w-0 px-3 py-1.5 text-[12px] font-mono rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white text-app-line focus:outline-none"
              />
              <Slab variant="secondary" size="sm" type="submit" disabled={scanning}>
                Fetch AutoCAD
              </Slab>
            </form>

            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase text-app-muted shrink-0">
                Scale (opt):
              </span>
              <input
                type="number"
                step="0.1"
                min="1.5"
                max="20"
                value={knownWidthM}
                onChange={(e) => setKnownWidthM(e.target.value)}
                placeholder="W (m)"
                aria-label="Optional room width in metres"
                className="w-20 px-2 py-1.5 text-[12px] font-mono rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white text-app-line"
              />
              <span className="font-mono text-[11px] text-app-muted">×</span>
              <input
                type="number"
                step="0.1"
                min="1.5"
                max="20"
                value={knownLengthM}
                onChange={(e) => setKnownLengthM(e.target.value)}
                placeholder="L (m)"
                aria-label="Optional room length in metres"
                className="w-20 px-2 py-1.5 text-[12px] font-mono rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white text-app-line"
              />
            </div>
          </div>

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
            <Pill variant="neutral">AutoCAD DXF · CV Image · Supabase</Pill>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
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
                  className="rf-island-bob w-[72px] h-[72px] rounded-full border-2 border-rf-ink overflow-hidden bg-rf-white shrink-0"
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
