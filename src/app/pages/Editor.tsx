import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { projectToBackendRecord } from '../../api/adapters';
import { RoomCanvas } from '../../components/RoomCanvas';
import { Slab } from '../../components/Slab';
import { useProject } from '../../context/ProjectContext';
import { FURNITURE_CATALOG } from '../../data/presets';
import type {
  AISuggestion,
  FurnitureCategory,
  OverlaySettings,
  PlacedFurnitureItem,
  ThemeIntensity,
} from '../../types/roomfit';
import {
  DEFAULT_OVERLAYS,
  DOOR_SWING_RADIUS_M,
  WALKWAY_WIDTH_M,
} from '../../utils/constants';
import { pingProjectSave, useStudioSession } from '../StudioSessionContext';
import { Pill } from '../components/Pill';
import { PixelGuide } from '../components/PixelGuide';
import { Segmented } from '../components/Segmented';
import { useToast } from '../components/Toast';
import { useStageReveals } from '../motion/reveals';
import { useTransition } from '../motion/TransitionProvider';
import { useMotionMode } from '../stage/MotionMode';

type CatalogFilter = 'All' | FurnitureCategory;

const CATEGORIES: CatalogFilter[] = ['All', 'Seating', 'Tables', 'Beds', 'Storage', 'Decor'];

const OVERLAY_CHIPS: Array<{
  key: keyof OverlaySettings;
  label: string;
  swatchVar: string;
}> = [
  { key: 'walkways', label: `Walkway (${WALKWAY_WIDTH_M}m)`, swatchVar: 'var(--rf-sea)' },
  { key: 'doorSwing', label: `Door (${DOOR_SWING_RADIUS_M}m)`, swatchVar: 'var(--rf-orange)' },
  { key: 'clearance', label: 'Clearance', swatchVar: 'var(--rf-forest)' },
  { key: 'daylight', label: 'Daylight', swatchVar: 'var(--rf-sun)' },
  { key: 'dimensions', label: 'Dims', swatchVar: 'var(--rf-ink)' },
];

export const Editor: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const { id } = useParams<{ id: string }>();
  const {
    state,
    selectedMovement,
    liveMetrics,
    aiSuggestions,
    toggleOverlay,
    addFurnitureToEditor,
    updateEditorItems,
    rotateEditorItem,
    deleteEditorItem,
    applyAISuggestion,
    reoptimizeEditor,
    applyDesignRequirement,
    setThemeIntensity,
    undo,
    redo,
  } = useProject();
  const { projectId, setSaveStatus, setMovementModalOpen } = useStudioSession();
  const { go } = useTransition();
  const { beginInteracting, endInteracting, isInteracting, reducedMotion } = useMotionMode();
  const { pushToast } = useToast();

  const activeId = id || projectId;

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('3d');
  const [lineStyle, setLineStyle] = useState<'clean' | 'sketch'>('clean');
  const [catFilter, setCatFilter] = useState<CatalogFilter>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightedOverlay, setHighlightedOverlay] = useState<
    'movement' | 'light' | 'space' | null
  >(null);
  const [ghostSuggestion, setGhostSuggestion] = useState<AISuggestion | null>(null);
  const [sketchSeed, setSketchSeed] = useState(0);
  const [editorStylePrompt, setEditorStylePrompt] = useState('');

  useStageReveals(stageRef, `editor-${activeId}`);

  const overlays = state.overlays ?? DEFAULT_OVERLAYS;

  const selectedItem = useMemo(
    () => state.editorItems.find((i) => i.id === selectedId) ?? null,
    [selectedId, state.editorItems],
  );

  const filteredCatalog = useMemo(() => {
    if (catFilter === 'All') return FURNITURE_CATALOG;
    return FURNITURE_CATALOG.filter((c) => c.category === catFilter);
  }, [catFilter]);

  // 10 fps stepped line boil pauses automatically while interacting or reduced motion
  useEffect(() => {
    if (lineStyle !== 'sketch' || reducedMotion || isInteracting) return;
    const timer = window.setInterval(() => {
      setSketchSeed((s) => (s + 1) % 8);
    }, 100);
    return () => window.clearInterval(timer);
  }, [isInteracting, lineStyle, reducedMotion]);

  // 1.5s debounced autosave
  const firstMountRef = useRef(true);
  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const payload = projectToBackendRecord(
        activeId,
        state.projectName,
        state.sourceKind,
        state.planImageUrl || null,
        state.dimensions,
        state.openings,
        state.detectedItems,
        state.selectedLayoutId,
        state.selectedMovementId,
        state.editorItems,
      );
      pingProjectSave(activeId, payload, setSaveStatus);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    activeId,
    setSaveStatus,
    state.detectedItems,
    state.dimensions,
    state.editorItems,
    state.openings,
    state.planImageUrl,
    state.projectName,
    state.selectedLayoutId,
    state.selectedMovementId,
    state.sourceKind,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      if (!selectedId) return;
      if (e.key === 'Escape') {
        setSelectedId(null);
        return;
      }
      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        rotateEditorItem(selectedId, e.shiftKey ? 90 : 15);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteEditorItem(selectedId);
        setSelectedId(null);
        return;
      }

      const step = e.shiftKey ? 0.25 : 0.05;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      if (dx !== 0 || dy !== 0) {
        e.preventDefault();
        const next: PlacedFurnitureItem[] = state.editorItems.map((it) =>
          it.id === selectedId
            ? {
                ...it,
                x: Number(
                  Math.max(0.2, Math.min(state.dimensions.widthM - 0.2, it.x + dx)).toFixed(2),
                ),
                y: Number(
                  Math.max(0.2, Math.min(state.dimensions.lengthM - 0.2, it.y + dy)).toFixed(2),
                ),
              }
            : it,
        );
        updateEditorItems(next, true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deleteEditorItem,
    redo,
    rotateEditorItem,
    selectedId,
    state.dimensions.lengthM,
    state.dimensions.widthM,
    state.editorItems,
    undo,
    updateEditorItems,
  ]);

  const handleReoptimize = () => {
    beginInteracting();
    reoptimizeEditor();
    window.setTimeout(() => endInteracting(), 450);
  };

  const metricBadgeVariant =
    liveMetrics.total >= 88 ? 'good' : liveMetrics.total >= 75 ? 'sun' : 'bad';

  return (
    <div ref={stageRef} className="h-full flex flex-col">
      {/* Narrow viewport (< 900px) friendly notice */}
      <div className="min-[900px]:hidden p-4 max-w-[540px] mx-auto my-auto">
        <div className="rf-app-sheet-card p-6 flex flex-col gap-4 items-start">
          <PixelGuide pose="idle" size={56} caption="Best on a wider screen" />
          <p className="font-body text-[14px] text-app-muted leading-relaxed">
            The interactive drag-and-drop canvas requires at least 900 px width. View layouts or export your print blueprint below.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Slab variant="secondary" size="sm" onClick={() => go(`/app/${activeId}/layouts`, 'quick')}>
              ← Layout options
            </Slab>
            <Slab variant="primary" size="sm" onClick={() => go(`/app/${activeId}/export`, 'quick')}>
              Export blueprint →
            </Slab>
          </div>
        </div>
      </div>

      {/* Desktop 3-Pane Sheet Layout inside 14px Teal Desk Gutter */}
      <div className="hidden min-[900px]:flex flex-1 min-h-0 gap-3.5 overflow-hidden">
        {/* Left Collapsible Furniture Catalog Sheet (272px) */}
        <aside
          data-reveal="clip"
          aria-label="Furniture library"
          className="rf-app-card shrink-0 h-full flex flex-col overflow-hidden transition-[width] duration-200"
          style={{ width: leftOpen ? '272px' : '44px' }}
        >
          <div className="flex items-center justify-between gap-2 p-2.5 border-b border-rf-ink shrink-0">
            {leftOpen && (
              <span className="font-slab text-[11px] uppercase tracking-[0.06em] font-bold text-app-line">
                Library ({filteredCatalog.length})
              </span>
            )}
            <button
              type="button"
              onClick={() => setLeftOpen((o) => !o)}
              aria-label={leftOpen ? 'Collapse catalog' : 'Expand catalog'}
              className="w-6 h-6 rounded-[4px] border border-rf-ink bg-rf-cream font-mono text-[12px] font-bold flex items-center justify-center cursor-pointer shrink-0"
            >
              {leftOpen ? '‹' : '›'}
            </button>
          </div>

          {leftOpen && (
            <div className="flex-1 min-h-0 flex flex-col p-2.5 gap-2 overflow-hidden">
              <div className="flex flex-wrap gap-1 shrink-0">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCatFilter(c)}
                    className="px-2 py-0.5 rounded-[4px] border font-mono text-[10px] font-semibold uppercase cursor-pointer"
                    style={{
                      backgroundColor: catFilter === c ? 'var(--rf-sun)' : 'var(--rf-white)',
                      borderColor: 'var(--rf-ink)',
                      color: 'var(--rf-ink)',
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto rf-panel-scroll flex flex-col gap-1.5 pr-1">
                {filteredCatalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-cursor="ADD"
                    onClick={() => {
                      addFurnitureToEditor(item.id);
                      pushToast({ title: `Added ${item.name}`, tone: 'good' });
                    }}
                    className="w-full p-2 rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white hover:bg-rf-cream text-left flex items-center justify-between gap-2 cursor-pointer transition-transform active:translate-y-0.5"
                  >
                    <div className="min-w-0">
                      <p className="font-body text-[12px] font-semibold text-app-line truncate">
                        {item.name}
                      </p>
                      <p className="font-mono text-[10px] text-app-muted">
                        {item.widthM.toFixed(2)}×{item.depthM.toFixed(2)} m
                      </p>
                    </div>
                    <span className="font-slab text-[13px] font-bold text-rf-forest shrink-0">
                      +
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Center Sacred Canvas Sheet */}
        <section className="flex-1 min-w-0 h-full relative flex flex-col items-center justify-between gap-2.5 overflow-hidden">
          <svg width="0" height="0" className="absolute" aria-hidden="true">
            <defs>
              <filter id="rf-sketch-boil">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.018"
                  numOctaves="2"
                  seed={sketchSeed}
                  result="noise"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="noise"
                  scale={lineStyle === 'sketch' ? 2.1 : 0}
                />
              </filter>
            </defs>
          </svg>

          {/* Floating Solid Toolbar (zero frosted blur) */}
          <div className="z-20 rf-app-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 w-full shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<'2d' | '3d'>
                ariaLabel="Canvas perspective"
                size="sm"
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { value: '2d', label: '2D Plan' },
                  { value: '3d', label: '3D Iso' },
                ]}
              />

              <Segmented<'clean' | 'sketch'>
                ariaLabel="Contour style"
                size="sm"
                value={lineStyle}
                onChange={setLineStyle}
                options={[
                  { value: 'clean', label: 'Clean' },
                  { value: 'sketch', label: 'Sketch' },
                ]}
              />

              <button
                type="button"
                onClick={() => setMovementModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-white hover:bg-rf-cream font-mono text-[10px] font-semibold text-app-line cursor-pointer min-h-[30px]"
                title="Change interior design style"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-rf-ink shrink-0"
                  style={{ backgroundColor: selectedMovement.palette.accent }}
                />
                <span className="truncate max-w-[115px]">{selectedMovement.name}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {OVERLAY_CHIPS.map((ov) => {
                const active = overlays[ov.key];
                return (
                  <button
                    key={ov.key}
                    type="button"
                    onClick={() => toggleOverlay(ov.key)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] border font-mono text-[10px] font-semibold cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--rf-sun)' : 'var(--rf-white)',
                      borderColor: 'var(--rf-ink)',
                      color: 'var(--rf-ink)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-[2px]"
                      style={{ backgroundColor: ov.swatchVar }}
                    />
                    <span>{ov.label}</span>
                  </button>
                );
              })}
            </div>

            <Slab
              variant="primary"
              size="sm"
              onClick={() => go(`/app/${activeId}/export`, 'forward')}
            >
              Export →
            </Slab>
          </div>

          {/* Main RoomCanvas Sheet (freezes Desk while pointer is pressed) */}
          <div
            data-cursor="DRAG"
            className="flex-1 w-full min-h-0 rf-app-sheet-white p-2 flex items-center justify-center overflow-hidden"
            onPointerDownCapture={beginInteracting}
            onPointerUpCapture={endInteracting}
            onPointerCancelCapture={endInteracting}
            onPointerLeave={() => {
              if (isInteracting) endInteracting();
            }}
          >
            <div
              className="w-full h-full flex items-center justify-center"
              style={{
                filter:
                  lineStyle === 'sketch' && !reducedMotion && !isInteracting
                    ? 'url(#rf-sketch-boil)'
                    : undefined,
              }}
            >
              <RoomCanvas
                svgId="editor-room-canvas"
                dimensions={state.dimensions}
                openings={state.openings}
                items={state.editorItems}
                movement={selectedMovement}
                viewMode={viewMode}
                interactive
                selectedId={selectedId}
                onSelect={setSelectedId}
                onChangeItems={(items, commit) => updateEditorItems(items, commit)}
                overlays={overlays}
                highlightedOverlay={highlightedOverlay}
                ghostSuggestion={ghostSuggestion}
                className="w-full h-full max-h-full"
              />
            </div>
          </div>

          {/* Solid Floating Selection Action Pill */}
          <div className="shrink-0 z-20 flex items-center justify-center min-h-[40px]">
            {selectedItem ? (
              <div className="rf-app-card px-3 py-1.5 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-bold text-app-line">
                  {selectedItem.name}
                </span>
                <Pill variant="neutral">
                  {selectedItem.widthM.toFixed(2)}×{selectedItem.depthM.toFixed(2)}m ·{' '}
                  {selectedItem.rotation}°
                </Pill>
                <Slab
                  variant="secondary"
                  size="sm"
                  data-cursor="ROTATE"
                  onClick={() => rotateEditorItem(selectedItem.id, -15)}
                >
                  ↺ 15°
                </Slab>
                <Slab
                  variant="secondary"
                  size="sm"
                  data-cursor="ROTATE"
                  onClick={() => rotateEditorItem(selectedItem.id, 15)}
                >
                  ↻ 15°
                </Slab>
                <Slab
                  variant="secondary"
                  size="sm"
                  onClick={() => rotateEditorItem(selectedItem.id, 90)}
                >
                  ↻ 90°
                </Slab>
                <Slab
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    deleteEditorItem(selectedItem.id);
                    setSelectedId(null);
                  }}
                >
                  Delete
                </Slab>
              </div>
            ) : (
              <p className="font-mono text-[11px] text-app-line opacity-80">
                Click or drag furniture · <kbd>R</kbd> rotate · <kbd>Arrows</kbd> nudge · Desk freezes cleanly while dragging
              </p>
            )}
          </div>
        </section>

        {/* Right Collapsible Inspector Sheet (304px) */}
        <aside
          data-reveal="clip"
          aria-label="Score and inspector"
          className="rf-app-card shrink-0 h-full flex flex-col overflow-hidden transition-[width] duration-200"
          style={{ width: rightOpen ? '304px' : '44px' }}
        >
          <div className="flex items-center justify-between gap-2 p-2.5 border-b border-rf-ink shrink-0">
            <button
              type="button"
              onClick={() => setRightOpen((o) => !o)}
              aria-label={rightOpen ? 'Collapse inspector' : 'Expand inspector'}
              className="w-6 h-6 rounded-[4px] border border-rf-ink bg-rf-cream font-mono text-[12px] font-bold flex items-center justify-center cursor-pointer shrink-0"
            >
              {rightOpen ? '›' : '‹'}
            </button>
            {rightOpen && (
              <span className="font-slab text-[11px] uppercase tracking-[0.06em] font-bold text-app-line">
                Score &amp; AI
              </span>
            )}
          </div>

          {rightOpen && (
            <div className="flex-1 min-h-0 overflow-y-auto rf-panel-scroll p-3 flex flex-col gap-3">
              {/* 56px Light Space Grotesk Tabular Score */}
              <div className="p-3 rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white flex items-center justify-between gap-2">
                <div>
                  <span className="font-slab text-[9px] uppercase text-app-muted block">
                    Live Ergonomic Score
                  </span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="rf-v2-score text-app-line">{liveMetrics.total}</span>
                    <span className="font-mono text-[12px] text-app-muted">/100</span>
                  </div>
                </div>
                <Pill variant={metricBadgeVariant} dot>
                  {liveMetrics.badge}
                </Pill>
              </div>

              {/* Sub-metrics interactive hover highlights */}
              <div className="flex flex-col gap-1.5">
                {(
                  [
                    { key: 'movement', label: 'Movement flow', color: 'var(--rf-sea)' },
                    { key: 'light', label: 'Daylight access', color: 'var(--rf-sun)' },
                    { key: 'space', label: 'Space balance', color: 'var(--rf-forest)' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onMouseEnter={() => setHighlightedOverlay(m.key)}
                    onMouseLeave={() => setHighlightedOverlay(null)}
                    className="w-full p-2 rounded-[5px] border border-rf-ink bg-rf-white hover:bg-rf-cream text-left flex flex-col gap-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-app-line font-semibold">{m.label}</span>
                      <strong className="text-app-line">{liveMetrics[m.key]}</strong>
                    </div>
                    <div className="h-2 rounded-[2px] border border-rf-ink bg-rf-cream overflow-hidden">
                      <div
                        className="h-full transition-[width] duration-300"
                        style={{
                          width: `${liveMetrics[m.key]}%`,
                          backgroundColor: m.color,
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>

              {/* Style Switcher, AI Brief & Intensity */}
              <div className="pt-2 border-t border-rf-sage flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-slab text-[10px] uppercase text-app-muted">Style</span>
                  <button
                    type="button"
                    onClick={() => setMovementModalOpen(true)}
                    className="font-mono text-[11px] font-bold underline text-rf-forest cursor-pointer truncate max-w-[180px]"
                  >
                    {selectedMovement.name}
                  </button>
                </div>
                <p className="font-mono text-[9.5px] text-app-muted leading-snug">
                  {selectedMovement.aiDirectives}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editorStylePrompt.trim()) return;
                    const match = applyDesignRequirement(editorStylePrompt);
                    pushToast({ title: `AI matched: ${match.movement.name}`, tone: 'good' });
                    setEditorStylePrompt('');
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={editorStylePrompt}
                    onChange={(e) => setEditorStylePrompt(e.target.value)}
                    placeholder="Type vibe / materials…"
                    aria-label="Apply style from requirements"
                    className="flex-1 min-w-0 px-2 py-1 rounded-[4px] border border-rf-ink/45 bg-rf-white font-mono text-[10px] text-app-line outline-none"
                  />
                  <Slab variant="secondary" size="sm" type="submit">
                    AI
                  </Slab>
                </form>
                <Segmented<'off' | 'subtle' | 'full'>
                  ariaLabel="Movement intensity"
                  size="sm"
                  value={(state.themeIntensity ?? 'subtle') as 'off' | 'subtle' | 'full'}
                  onChange={(v: ThemeIntensity) => setThemeIntensity(v)}
                  options={[
                    { value: 'off', label: 'Neutral' },
                    { value: 'subtle', label: 'Subtle' },
                    { value: 'full', label: 'Full' },
                  ]}
                />
              </div>

              {/* Ergonomic Suggestions */}
              <div className="pt-2 border-t border-rf-sage flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-slab text-[10px] uppercase text-app-muted">
                    Suggestions ({aiSuggestions.length})
                  </span>
                  <Slab variant="secondary" size="sm" onClick={handleReoptimize}>
                    ↻ Auto-arrange
                  </Slab>
                </div>

                {aiSuggestions.length === 0 ? (
                  <div className="p-2.5 rounded-[5px] border border-rf-ink bg-rf-white">
                    <PixelGuide
                      pose="happy"
                      size={38}
                      caption="Clean clearances & daylight!"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {aiSuggestions.map((sug) => (
                      <div
                        key={sug.id}
                        onMouseEnter={() => setGhostSuggestion(sug)}
                        onMouseLeave={() => setGhostSuggestion(null)}
                        className="p-2.5 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-white flex flex-col gap-1"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="font-body text-[12px] font-bold text-app-line">
                            {sug.title}
                          </span>
                          <Pill variant="good">{sug.impactLabel}</Pill>
                        </div>
                        <p className="font-body text-[11px] text-app-muted leading-snug">
                          {sug.description}
                        </p>
                        <div className="pt-1">
                          <Slab
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              applyAISuggestion(sug.id);
                              setGhostSuggestion(null);
                            }}
                          >
                            Apply fix
                          </Slab>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
