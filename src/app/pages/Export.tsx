import React, { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { HouseStructurePlanner } from '../../components/HouseStructurePlanner';
import { RoomCanvas } from '../../components/RoomCanvas';
import { RoomSwitcherBar } from '../../components/RoomSwitcherBar';
import { Slab } from '../../components/Slab';
import { useProject } from '../../context/ProjectContext';
import { useStudioSession } from '../StudioSessionContext';
import { Pill } from '../components/Pill';
import { PixelGuide } from '../components/PixelGuide';
import { Segmented } from '../components/Segmented';
import { useToast } from '../components/Toast';
import { useStageReveals } from '../motion/reveals';
import { spawnPixelSparkles } from '../motion/sparkles';
import { useTransition } from '../motion/TransitionProvider';
import { Magnetic } from '../stage/Magnetic';

const ROWS_PER_PAGE = 5;

export const Export: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pngBtnRef = useRef<HTMLDivElement | null>(null);
  const { id } = useParams<{ id: string }>();
  const { state, selectedMovement, liveMetrics } = useProject();
  const { projectId } = useStudioSession();
  const { go } = useTransition();
  const { pushToast } = useToast();

  const activeId = id || projectId;
  const [sheetView, setSheetView] = useState<'2d' | '3d' | 'house' | 'board'>('2d');
  const [exportedDone, setExportedDone] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);

  useStageReveals(stageRef, `export-${activeId}`);

  const totalPages = Math.max(1, Math.ceil(state.editorItems.length / ROWS_PER_PAGE));
  const clampedPage = Math.min(pageIdx, totalPages - 1);
  const visibleItems = state.editorItems.slice(
    clampedPage * ROWS_PER_PAGE,
    clampedPage * ROWS_PER_PAGE + ROWS_PER_PAGE,
  );

  const handleDownloadPng = () => {
    const svg = document.getElementById('export-blueprint-svg') as SVGSVGElement | null;
    if (!svg) {
      pushToast({ title: 'Switch to 2D or 3D sheet to export PNG', tone: 'info' });
      return;
    }

    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(svg);
    const blob = new Blob([rawSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1520;
      canvas.height = 1040;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const css = getComputedStyle(document.documentElement);
      const token = (name: string) => css.getPropertyValue(name).trim() || name;

      ctx.fillStyle = token('--rf-white');
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = token('--rf-ink');
      ctx.lineWidth = 4;
      ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      const drawW = 1360;
      const drawH = 820;
      ctx.drawImage(img, (canvas.width - drawW) / 2, 48, drawW, drawH);

      ctx.fillStyle = token('--rf-cream');
      ctx.fillRect(26, canvas.height - 130, canvas.width - 52, 104);
      ctx.strokeStyle = token('--rf-ink');
      ctx.lineWidth = 2;
      ctx.strokeRect(26, canvas.height - 130, canvas.width - 52, 104);

      ctx.fillStyle = token('--rf-ink');
      ctx.font = 'bold 28px monospace';
      ctx.fillText(`RF-01 · ${state.projectName}`, 52, canvas.height - 84);
      ctx.font = '18px monospace';
      ctx.fillText(
        `Scale 1:50  |  ${state.dimensions.widthM.toFixed(1)}m × ${state.dimensions.lengthM.toFixed(
          1,
        )}m × ${state.dimensions.heightM.toFixed(1)}m  |  Style: ${selectedMovement.name}  |  Score: ${
          liveMetrics.total
        }/100 (${liveMetrics.badge})`,
        52,
        canvas.height - 48,
      );

      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(pngBlob);
        a.download = `${state.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-blueprint.png`;
        a.click();
        setExportedDone(true);
        spawnPixelSparkles(pngBtnRef.current, 18);
        pushToast({ title: 'Downloaded 1520×1040 blueprint PNG', tone: 'good' });
      }, 'image/png');
    };
    img.src = url;
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      pushToast({ title: 'Copied project link', tone: 'good' });
    } catch {
      pushToast({ title: 'Copy unavailable in this context', tone: 'warn' });
    }
  };

  const swatchEntries = [
    { label: 'Primary', color: selectedMovement.palette.primary },
    { label: 'Secondary', color: selectedMovement.palette.secondary },
    { label: 'Accent', color: selectedMovement.palette.accent },
    { label: 'Wall', color: selectedMovement.palette.wall },
    { label: 'Floor', color: selectedMovement.palette.floor },
    { label: 'Wood', color: selectedMovement.palette.wood },
  ];

  return (
    <div ref={stageRef} className="h-full flex flex-col justify-between gap-2.5 overflow-hidden">
      {/* Header Strip directly on Teal Desk */}
      <div className="print:hidden flex flex-wrap items-end justify-between gap-3 px-1 shrink-0">
        <div>
          <p className="font-slab text-[10px] uppercase tracking-[0.08em] text-app-line opacity-80">
            Step 5 of 5 · Drawing Sheet
          </p>
          <div className="overflow-hidden">
            <h1 data-reveal="line" className="rf-v2-title">
              EXPORT SHEET.
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented<'2d' | '3d' | 'house' | 'board'>
            ariaLabel="Sheet view mode"
            size="sm"
            value={sheetView}
            onChange={setSheetView}
            options={[
              { value: '2d', label: '2D Plan' },
              { value: '3d', label: '3D Iso' },
              { value: 'house', label: 'Whole House' },
              { value: 'board', label: 'Board' },
            ]}
          />
          <Slab variant="secondary" size="sm" onClick={handleCopyLink}>
            Copy link
          </Slab>
          <Slab variant="secondary" size="sm" onClick={() => window.print()}>
            Print / PDF
          </Slab>
          <Magnetic>
            <div ref={pngBtnRef}>
              <Slab variant="primary" size="sm" onClick={handleDownloadPng}>
                Download PNG
              </Slab>
            </div>
          </Magnetic>
        </div>
      </div>

      {/* Multi-Room Switcher on Export */}
      <div className="print:hidden shrink-0">
        <RoomSwitcherBar compact />
      </div>

      {/* Centered Crisp White RF-01 Drawing Sheet */}
      <article
        data-reveal="clip"
        className="flex-1 min-h-0 rf-app-sheet-white p-4 sm:p-5 flex flex-col justify-between gap-3 print:border-2 print:shadow-none max-w-[1160px] w-full mx-auto"
      >
        {/* Title Block */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-rf-ink pb-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2 py-0.5 rounded-[4px] border-[1.5px] border-rf-ink bg-rf-sun font-slab text-[11px] font-bold text-rf-ink">
              LAYR-01
            </span>
            <span className="font-mono text-[11px] text-app-muted">SCALE 1:50</span>
            <h2 className="font-display text-[20px] font-bold text-app-line">
              {state.projectName}
            </h2>
            <Pill variant={liveMetrics.total >= 88 ? 'good' : liveMetrics.total >= 75 ? 'sun' : 'bad'}>
              {liveMetrics.total}/100 · {liveMetrics.badge}
            </Pill>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] border border-rf-ink rounded-[5px] bg-rf-panel px-2.5 py-1">
            <span>
              {state.dimensions.widthM.toFixed(1)}×{state.dimensions.lengthM.toFixed(1)}m
            </span>
            <span>·</span>
            <span>{selectedMovement.name}</span>
          </div>
        </div>

        {/* Center Canvas or Design Board */}
        <div className="flex-1 min-h-0 flex items-center justify-center rounded-[6px] border-[1.5px] border-rf-ink overflow-hidden bg-rf-canvas">
          {sheetView === 'house' ? (
            <div className="p-4 w-full h-full overflow-y-auto rf-panel-scroll bg-rf-panel">
              <HouseStructurePlanner compact />
            </div>
          ) : sheetView === 'board' ? (
            <div className="p-5 w-full h-full flex flex-col justify-between gap-3 bg-rf-panel overflow-y-auto rf-panel-scroll">
              <div>
                <p className="font-slab text-[10px] uppercase tracking-[0.06em] text-app-muted">
                  Movement · {selectedMovement.period}
                </p>
                <h3 className="font-display text-[20px] font-bold text-app-line">
                  {selectedMovement.name}
                </h3>
                <p className="font-body text-[13px] text-app-muted mt-0.5">
                  {selectedMovement.summary}
                </p>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {swatchEntries.map((sw) => (
                  <div
                    key={sw.label}
                    className="rounded-[5px] border-[1.5px] border-rf-ink overflow-hidden bg-rf-white"
                  >
                    <div className="h-9 border-b border-rf-ink" style={{ backgroundColor: sw.color }} />
                    <div className="px-2 py-1 font-mono text-[10px]">
                      <span className="block font-bold text-app-line">{sw.label}</span>
                      <span className="text-app-muted uppercase">{sw.color}</span>
                    </div>
                  </div>
                ))}
              </div>

              {state.editorItems.some((it) => it.referenceImageUrl) && (
                <div className="flex flex-col gap-1.5">
                  <span className="font-slab text-[10px] uppercase tracking-[0.06em] text-app-muted">
                    Selected Furniture References · Sourced from Third-Party Websites (For Reference Only)
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {state.editorItems
                      .filter((it) => it.referenceImageUrl)
                      .slice(0, 8)
                      .map((it) => (
                        <div
                          key={it.id}
                          className="rounded-[5px] border border-rf-ink bg-rf-white overflow-hidden flex items-center gap-2 p-1.5"
                        >
                          <img
                            src={it.referenceImageUrl}
                            alt={it.name}
                            className="w-11 h-11 rounded-[4px] object-cover border border-rf-ink/40 shrink-0"
                          />
                          <div className="min-w-0 font-mono text-[10px]">
                            <p className="font-bold text-app-line truncate">{it.name}</p>
                            <p className="text-app-muted">
                              {it.widthM.toFixed(1)}×{it.depthM.toFixed(1)}m
                            </p>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <RoomCanvas
              svgId="export-blueprint-svg"
              dimensions={state.dimensions}
              openings={state.openings}
              items={state.editorItems}
              movement={selectedMovement}
              viewMode={sheetView}
              interactive={false}
              overlays={state.overlays}
              className="w-full h-full max-h-full"
            />
          )}
        </div>

        {/* Bottom Swatch Strip + Paged Schedule (5 rows/page) */}
        <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4 items-center pt-2 border-t border-rf-sage shrink-0">
          <div className="flex flex-col gap-1.5">
            <div className="flex rounded-[4px] overflow-hidden border-[1.5px] border-rf-ink h-6">
              {swatchEntries.map((sw) => (
                <div
                  key={sw.label}
                  title={`${sw.label}: ${sw.color}`}
                  className="flex-1 h-full"
                  style={{ backgroundColor: sw.color }}
                />
              ))}
            </div>
            <p className="font-mono text-[10px] text-app-muted">
              Move {liveMetrics.movement} · Light {liveMetrics.light} · Space {liveMetrics.space}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 overflow-hidden">
            <table className="w-full text-left border-collapse font-mono text-[11px]">
              <thead>
                <tr className="border-b border-rf-ink text-[9px] uppercase text-app-muted">
                  <th className="py-1 pr-2">Item</th>
                  <th className="py-1 pr-2">Size (W×D)</th>
                  <th className="py-1">Coords</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rf-sage">
                {visibleItems.map((it) => (
                  <tr key={it.id}>
                    <td className="py-0.5 pr-2 font-semibold text-app-line truncate max-w-[165px]">
                      <span className="inline-flex items-center gap-1.5 align-middle">
                        {it.referenceImageUrl && (
                          <img
                            src={it.referenceImageUrl}
                            alt={it.name}
                            className="w-5 h-5 rounded-[3px] object-cover border border-rf-ink/50 shrink-0"
                          />
                        )}
                        <span className="truncate">{it.name}</span>
                      </span>
                    </td>
                    <td className="py-0.5 pr-2 tabular-nums">
                      {it.widthM.toFixed(2)}×{it.depthM.toFixed(2)} m
                    </td>
                    <td className="py-0.5 tabular-nums text-app-muted">
                      ({it.x.toFixed(2)}, {it.y.toFixed(2)}) · {it.rotation}°
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {totalPages > 1 && (
              <div className="flex flex-col gap-1 shrink-0 print:hidden">
                <Slab
                  variant="secondary"
                  size="sm"
                  disabled={clampedPage === 0}
                  onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                >
                  ▲
                </Slab>
                <Slab
                  variant="secondary"
                  size="sm"
                  disabled={clampedPage >= totalPages - 1}
                  onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                >
                  ▼
                </Slab>
              </div>
            )}
          </div>
        </div>
      </article>

      {/* Happy PixelGuide Footer */}
      <div className="print:hidden flex items-center justify-between gap-3 px-1 shrink-0">
        <PixelGuide
          pose="happy"
          size={44}
          caption={
            exportedDone
              ? '✓ Drawing exported! Ready for handoff.'
              : 'Drafting sheet ready — export PNG or print to PDF.'
          }
        />
        <Slab variant="secondary" size="sm" onClick={() => go(`/app/${activeId}/editor`, 'overlay')}>
          ← Back to Editor
        </Slab>
      </div>
    </div>
  );
};
