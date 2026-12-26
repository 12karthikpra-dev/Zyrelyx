import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { projectToBackendRecord } from '../../api/adapters';
import { apiClient } from '../../api/client';
import type { RedesignProposal } from '../../api/types';
import { FurnitureOptionPicker } from '../../components/FurnitureOptionPicker';
import { RoomCanvas } from '../../components/RoomCanvas';
import { RoomSwitcherBar } from '../../components/RoomSwitcherBar';
import { Slab } from '../../components/Slab';
import { interpretNLUInstructionLocally, runBoundedVisualImprovementCheck } from '../../utils/aiRedesign';
import { regenerateEnvelopeForLockedFurniture, regenerateFurnitureForLockedWalls } from '../../utils/colorEngine';
import { assembleHouseLayouts } from '../../utils/houseBuilder';

const LazyRoomScene = lazy(() => import('../../components/3d/RoomScene'));
import { useProject } from '../../context/ProjectContext';
import {
  getDefaultReferenceFor,
  getReferenceOptionsByGroup,
  getReferenceOptionsForItem,
  inferReferenceGroupFromItem,
} from '../../data/furnitureReferences';
import { FURNITURE_CATALOG } from '../../data/presets';
import { getMovementById } from '../../data/movements';
import type {
  AISuggestion,
  FurnitureReferenceGroup,
  FurnitureReferenceOption,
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

type CatalogFilter = 'All' | FurnitureReferenceGroup | 'Decor';

const CATEGORIES: CatalogFilter[] = [
  'All',
  'Sofa',
  'Bed Furniture',
  'Coffee Table',
  'Dining Table',
  'Study Table',
  'Vanity',
  'Wardrobe',
  'Kitchen',
  'Decor',
];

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
    swapEditorItemReference,
    updateEditorItems,
    rotateEditorItem,
    toggleLockEditorItem,
    setTimeOfDayHours,
    setWallColorOverride,
    setFloorFinishOverride,
    requestRedesignProposal,
    applyRedesignProposal,
    deleteEditorItem,
    selectActiveRoom,
    addRoomZone,
    reshapeActiveRoom,
    selectMovement,
    applyAISuggestion,
    dismissAISuggestion,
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
  const [viewMode, setViewMode] = useState<'2d' | '3d' | 'realistic' | 'walkthrough'>('3d');
  const [lineStyle, setLineStyle] = useState<'clean' | 'sketch'>('clean');
  const [house3DMode, setHouse3DMode] = useState(false);
  const snapshotCaptureRef = useRef<(() => string | null) | null>(null);
  const [catFilter, setCatFilter] = useState<CatalogFilter>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightedOverlay, setHighlightedOverlay] = useState<
    'movement' | 'light' | 'space' | null
  >(null);
  const [ghostSuggestion, setGhostSuggestion] = useState<AISuggestion | null>(null);
  const [sketchSeed, setSketchSeed] = useState(0);
  const [editorStylePrompt, setEditorStylePrompt] = useState('');
  const [beforeSnapshotItems, setBeforeSnapshotItems] = useState<PlacedFurnitureItem[] | undefined>(undefined);
  const [redesignProposal, setRedesignProposal] = useState<RedesignProposal | null>(null);
  const [redesignLoading, setRedesignLoading] = useState(false);
  const [scoreDetailsOpen, setScoreDetailsOpen] = useState(false);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'swap' | 'add';
    group: FurnitureReferenceGroup | 'All';
    targetItemId?: string;
    currentReferenceId?: string;
    targetLabel?: string;
  } | null>(null);

  useStageReveals(stageRef, `editor-${activeId}`);

  const overlays = state.overlays ?? DEFAULT_OVERLAYS;

  const selectedItem = useMemo(
    () => state.editorItems.find((i) => i.id === selectedId) ?? null,
    [selectedId, state.editorItems],
  );

  const selectedItemOptions = useMemo(
    () => (selectedItem ? getReferenceOptionsForItem(selectedItem) : []),
    [selectedItem],
  );

  const filteredCatalog = useMemo(() => {
    if (catFilter === 'All') return FURNITURE_CATALOG;
    if (catFilter === 'Decor') {
      return FURNITURE_CATALOG.filter((c) => c.category === 'Decor' || c.id === 'bookshelf' || c.id.includes('chair'));
    }
    return FURNITURE_CATALOG.filter((c) => c.referenceGroup === catFilter);
  }, [catFilter]);

  const directReferenceMatches = useMemo(() => {
    if (catFilter === 'All' || catFilter === 'Decor') return [];
    return getReferenceOptionsByGroup(catFilter);
  }, [catFilter]);

  const housePlacements = useMemo(() => {
    if (!house3DMode || !state.rooms || state.rooms.length < 2) return undefined;
    return assembleHouseLayouts(state.rooms, selectedMovement)[0]?.placements;
  }, [house3DMode, selectedMovement, state.rooms]);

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
    setBeforeSnapshotItems(state.editorItems.map((it) => ({ ...it })));
    beginInteracting();
    reoptimizeEditor();
    window.setTimeout(() => endInteracting(), 450);
  };

  const handleAIRedesignClick = async (instructionOverride?: string) => {
    setRedesignLoading(true);
    try {
      const proposal = await requestRedesignProposal(
        (typeof instructionOverride === 'string' ? instructionOverride : editorStylePrompt).trim() || undefined,
      );
      setRedesignProposal(proposal);
    } finally {
      setRedesignLoading(false);
    }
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

      {/* Multi-Room Precision Switcher */}
      <div className="hidden min-[900px]:block px-3 pb-2 shrink-0">
        <RoomSwitcherBar compact onRoomChange={() => setSelectedId(null)} />
      </div>

      {/* Desktop 3-Pane Sheet Layout inside 14px Teal Desk Gutter */}
      <div className="hidden min-[900px]:flex flex-1 min-h-0 gap-3.5 overflow-hidden">
        {/* Left Collapsible Furniture Catalog Sheet (304px) */}
        <aside
          data-reveal="clip"
          aria-label="Furniture library"
          className="rf-app-card shrink-0 h-full flex flex-col overflow-hidden transition-[width] duration-200"
          style={{ width: leftOpen ? '304px' : '44px' }}
        >
          <div className="flex items-center justify-between gap-2 p-2.5 border-b border-rf-ink shrink-0">
            {leftOpen && (
              <span className="font-slab text-[11px] uppercase tracking-[0.06em] font-bold text-app-line">
                Library ({directReferenceMatches.length || filteredCatalog.length})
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
                    className="px-1.5 py-0.5 rounded-[4px] border font-mono text-[9.5px] font-semibold uppercase cursor-pointer"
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

              <button
                type="button"
                onClick={() =>
                  setPickerState({
                    open: true,
                    mode: 'add',
                    group: catFilter === 'All' || catFilter === 'Decor' ? 'All' : catFilter,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-sun hover:brightness-95 font-mono text-[10px] font-bold uppercase text-rf-ink cursor-pointer shrink-0 flex items-center justify-between"
              >
                <span>
                  {catFilter !== 'All' && catFilter !== 'Decor'
                    ? `Browse ${catFilter} Photos`
                    : 'Browse All 75 Photo Options'}
                </span>
                <span>↗</span>
              </button>

              <div className="flex-1 overflow-y-auto rf-panel-scroll flex flex-col gap-1.5 pr-1">
                {directReferenceMatches.length > 0
                  ? directReferenceMatches.map((refOpt) => (
                      <button
                        key={refOpt.id}
                        type="button"
                        data-cursor="ADD"
                        onClick={() => {
                          const newId = addFurnitureToEditor(refOpt.catalogId, undefined, undefined, refOpt);
                          setSelectedId(newId);
                        }}
                        className="w-full p-1.5 rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white hover:bg-rf-cream text-left flex items-center justify-between gap-2 cursor-pointer transition-transform active:translate-y-0.5"
                      >
                        <img
                          src={refOpt.imageUrl}
                          alt={refOpt.name}
                          loading="lazy"
                          className="w-11 h-11 rounded-[4px] object-cover border border-rf-ink/40 shrink-0 bg-rf-cream"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-body text-[11.5px] font-bold text-app-line truncate">
                            {refOpt.name}
                          </p>
                          <p className="font-mono text-[9.5px] text-app-muted truncate">
                            {refOpt.widthM.toFixed(2)}×{refOpt.depthM.toFixed(2)}m · {refOpt.group}
                          </p>
                        </div>
                        <span className="font-slab text-[13px] font-bold text-rf-forest shrink-0 px-1">
                          +
                        </span>
                      </button>
                    ))
                  : filteredCatalog.map((item) => {
                      const optsCount = item.referenceGroup
                        ? getReferenceOptionsByGroup(item.referenceGroup).length
                        : 0;
                      return (
                        <div
                          key={item.id}
                          className="w-full p-1.5 rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white hover:bg-rf-cream flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (item.referenceGroup) {
                                setPickerState({
                                  open: true,
                                  mode: 'add',
                                  group: item.referenceGroup,
                                  currentReferenceId: item.defaultReferenceId,
                                  targetLabel: item.name,
                                });
                              } else {
                                addFurnitureToEditor(item.id);
                              }
                            }}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            {item.referenceImageUrl ? (
                              <img
                                src={item.referenceImageUrl}
                                alt={item.name}
                                loading="lazy"
                                className="w-11 h-11 rounded-[4px] object-cover border border-rf-ink/40 shrink-0 bg-rf-cream"
                              />
                            ) : (
                              <span className="w-11 h-11 rounded-[4px] border border-rf-ink/40 bg-rf-cream shrink-0 flex items-center justify-center font-mono text-[10px] font-bold text-app-muted">
                                {item.shape.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="font-body text-[12px] font-bold text-app-line truncate">
                                {item.name}
                              </p>
                              <p className="font-mono text-[9.5px] text-app-muted">
                                {item.widthM.toFixed(2)}×{item.depthM.toFixed(2)} m
                                {optsCount > 0 ? ` · ${optsCount} photos ▾` : ''}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            data-cursor="ADD"
                            aria-label={`Quick add ${item.name}`}
                            onClick={() => {
                              const newId = addFurnitureToEditor(item.id);
                              setSelectedId(newId);
                            }}
                            className="w-7 h-7 rounded-[4px] border border-rf-ink bg-rf-cream hover:bg-rf-sun font-slab text-[14px] font-bold text-rf-forest shrink-0 cursor-pointer flex items-center justify-center"
                          >
                            +
                          </button>
                        </div>
                      );
                    })}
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
              <Segmented<'2d' | '3d' | 'realistic' | 'walkthrough'>
                ariaLabel="Canvas perspective"
                size="sm"
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { value: '2d', label: '2D Plan' },
                  { value: '3d', label: '3D Overview' },
                  { value: 'realistic', label: 'Realistic View' },
                  { value: 'walkthrough', label: 'Walk' },
                ]}
              />

              {viewMode === '2d' || viewMode === '3d' ? (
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
              ) : (
                <>
                  {(state.rooms?.length ?? 0) > 1 && (
                    <button
                      type="button"
                      onClick={() => setHouse3DMode((h) => !h)}
                      className={`px-2 py-1 rounded-[5px] border-[1.5px] border-rf-ink font-mono text-[10px] font-bold cursor-pointer min-h-[30px] ${
                        house3DMode ? 'bg-rf-sun text-rf-ink' : 'bg-rf-white text-app-line hover:bg-rf-cream'
                      }`}
                    >
                      {house3DMode ? 'All Rooms 3D' : 'Single Room'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const png = snapshotCaptureRef.current?.();
                      if (!png) return;
                      const a = document.createElement('a');
                      a.href = png;
                      a.download = `${state.projectName.replace(/\s+/g, '-').toLowerCase()}-3d-render.png`;
                      a.click();
                      pushToast({ title: 'Saved 3D architectural render PNG', tone: 'good' });
                    }}
                    className="px-2 py-1 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-white hover:bg-rf-cream font-mono text-[10px] font-bold text-app-line cursor-pointer min-h-[30px]"
                    title="Capture high-res WebGL render still"
                  >
                    Snap Still
                  </button>
                </>
              )}

              <button
                type="button"
                data-testid="ai-redesign-btn"
                onClick={() => handleAIRedesignClick()}
                disabled={redesignLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-forest text-white hover:opacity-95 font-mono text-[10px] font-bold cursor-pointer min-h-[30px]"
                title="Analyze placement, colours, lighting, and circulation and propose a harmonized interior redesign"
              >
                <span>{redesignLoading ? 'Analyzing…' : 'AI Redesign My Room'}</span>
              </button>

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
              {viewMode === 'realistic' || viewMode === 'walkthrough' ? (
                <Suspense
                  fallback={
                    <div className="w-full h-full flex items-center justify-center font-mono text-xs text-app-muted bg-rf-cream rounded-[6px]">
                      Initializing Realistic 3D PBR Engine…
                    </div>
                  }
                >
                  <LazyRoomScene
                    dimensions={state.dimensions}
                    openings={state.openings}
                    items={state.editorItems}
                    beforeItems={beforeSnapshotItems}
                    movement={selectedMovement}
                    wallColorOverride={state.wallColorOverride}
                    floorFinishOverride={state.floorFinishOverride}
                    onChangeWallColor={setWallColorOverride}
                    onChangeFloorFinish={setFloorFinishOverride}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onChangeItems={(items, commit) => updateEditorItems(items, commit)}
                    overlays={overlays}
                    mode={viewMode}
                    onModeChange={(m) => setViewMode(m)}
                    timeOfDayHours={state.timeOfDayHours ?? 13}
                    onTimeOfDayChange={setTimeOfDayHours}
                    housePlacements={housePlacements}
                    activeRoomId={state.activeRoomId}
                    rooms={state.rooms}
                    onSelectRoom={(rmId) => {
                      selectActiveRoom(rmId);
                      pushToast({ title: 'Entered room', tone: 'info' });
                    }}
                    onReshapeRoom={reshapeActiveRoom}
                    onQuickAddRoom={(rt, label) => addRoomZone({ roomType: rt, name: label })}
                    onSelectMovementId={(mvId) => selectMovement(mvId)}
                    onTriggerRedesign={(prompt) => handleAIRedesignClick(prompt)}
                    onAutoArrange={handleReoptimize}
                    reducedMotion={reducedMotion}
                    onRenderSnapshotReady={(fn) => {
                      snapshotCaptureRef.current = fn;
                    }}
                  />
                </Suspense>
              ) : (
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
              )}
            </div>
          </div>

          {/* Solid Floating Selection Action Pill */}
          <div className="shrink-0 z-20 flex items-center justify-center min-h-[40px]">
            {selectedItem ? (
              <div className="rf-app-card px-3 py-1.5 flex flex-wrap items-center gap-2">
                {selectedItem.referenceImageUrl && (
                  <img
                    src={selectedItem.referenceImageUrl}
                    alt={selectedItem.name}
                    className="w-7 h-7 rounded-[4px] object-cover border border-rf-ink shrink-0"
                  />
                )}
                <span className="font-mono text-[12px] font-bold text-app-line truncate max-w-[160px]">
                  {selectedItem.name}
                </span>
                <Pill variant="neutral">
                  {selectedItem.widthM.toFixed(2)}×{selectedItem.depthM.toFixed(2)}m ·{' '}
                  {selectedItem.rotation}°
                </Pill>
                {selectedItemOptions.length > 0 && (
                  <Slab
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      setPickerState({
                        open: true,
                        mode: 'swap',
                        group: inferReferenceGroupFromItem(selectedItem),
                        targetItemId: selectedItem.id,
                        currentReferenceId: selectedItem.referenceId,
                        targetLabel: selectedItem.name,
                      })
                    }
                  >
                    Change Look ({selectedItemOptions.length})
                  </Slab>
                )}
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
                  variant={selectedItem.locked ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => toggleLockEditorItem(selectedItem.id)}
                  title="Pin item so AI redesign keeps it fixed"
                >
                  {selectedItem.locked ? 'Pinned' : 'Pin'}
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
                Click any piece to swap photo designs · Drag to move · <kbd>R</kbd> rotate · <kbd>Arrows</kbd> nudge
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
              {/* Selected Piece Real Photo Preview + One-Click Alternate Swapper */}
              {selectedItem && (selectedItem.referenceImageUrl || selectedItemOptions.length > 0) && (
                <div
                  aria-label="Selected furniture design options"
                  className="p-2.5 rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-slab text-[9.5px] uppercase text-app-muted">
                      Selected Design
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPickerState({
                          open: true,
                          mode: 'swap',
                          group: inferReferenceGroupFromItem(selectedItem),
                          targetItemId: selectedItem.id,
                          currentReferenceId: selectedItem.referenceId,
                          targetLabel: selectedItem.name,
                        })
                      }
                      className="font-mono text-[10px] font-bold underline text-rf-forest cursor-pointer"
                    >
                      All {selectedItemOptions.length} options ↗
                    </button>
                  </div>

                  {selectedItem.referenceImageUrl && (
                    <div className="space-y-1">
                      <div className="relative h-24 rounded-[5px] overflow-hidden border border-rf-ink/40 bg-rf-cream">
                        <img
                          src={selectedItem.referenceImageUrl}
                          alt={selectedItem.name}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded-[3px] bg-rf-ink/85 font-mono text-[8.5px] font-semibold text-white">
                          3rd-Party Ref
                        </span>
                        <span className="absolute bottom-1 left-1 max-w-[calc(100%-8px)] truncate px-1.5 py-0.5 rounded-[3px] border border-rf-ink bg-rf-white/95 font-mono text-[9px] font-bold text-app-line">
                          {selectedItem.name}
                        </span>
                      </div>
                      <p className="font-mono text-[9px] text-app-muted">
                        Image taken from third-party website for visual reference.
                      </p>
                    </div>
                  )}

                  {selectedItemOptions.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto rf-panel-scroll pb-0.5">
                      {selectedItemOptions.map((alt) => {
                        const activeAlt = alt.id === selectedItem.referenceId;
                        return (
                          <button
                            key={alt.id}
                            type="button"
                            title={alt.name}
                            onClick={() => swapEditorItemReference(selectedItem.id, alt)}
                            className="w-11 h-11 rounded-[4px] overflow-hidden border-[1.5px] shrink-0 cursor-pointer transition-transform hover:scale-105"
                            style={{
                              borderColor: activeAlt ? 'var(--rf-forest)' : 'var(--rf-ink)',
                              boxShadow: activeAlt ? '0 0 0 2px var(--rf-sun)' : 'none',
                            }}
                          >
                            <img
                              src={alt.imageUrl}
                              alt={alt.name}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 56px Light Space Grotesk Tabular Score + 8-Criterion Breakdown */}
              <div className="p-3 rounded-[6px] border-[1.5px] border-rf-ink bg-rf-white flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-slab text-[9px] uppercase text-app-muted block">
                      Live Design Score (8-Factor)
                    </span>
                    <div className="flex items-baseline gap-1 mt-0.5">
                      <span className="rf-v2-score text-app-line">{liveMetrics.total}</span>
                      <span className="font-mono text-[12px] text-app-muted">/100</span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Pill variant={metricBadgeVariant} dot>
                      {liveMetrics.badge}
                    </Pill>
                    {liveMetrics.explainable && (
                      <button
                        type="button"
                        onClick={() => setScoreDetailsOpen((v) => !v)}
                        className="font-mono text-[9.5px] underline text-rf-forest cursor-pointer"
                      >
                        {scoreDetailsOpen ? 'Hide weights ▲' : '8-factor weights ▼'}
                      </button>
                    )}
                  </div>
                </div>

                {scoreDetailsOpen && liveMetrics.explainable && (
                  <div className="pt-2 border-t border-rf-sage flex flex-col gap-1 font-mono text-[9.5px]">
                    {(
                      [
                        ['spatialFunctionality', 'Spatial Function (25%)'],
                        ['circulationAccessibility', 'Circulation & Access (20%)'],
                        ['furnitureCompatibility', 'Furniture & Materials (15%)'],
                        ['colourHarmony', 'CIELAB Colour (15%)'],
                        ['styleConsistency', 'Style Consistency (10%)'],
                        ['lightingUtilisation', 'Natural Lighting (10%)'],
                        ['userPreferenceMatching', 'User Preferences (5%)'],
                      ] as const
                    ).map(([k, lbl]) => {
                      const d = liveMetrics.explainable!.breakdown[k];
                      return (
                        <div key={k} className="flex items-center justify-between gap-1 text-app-line">
                          <span>
                            {lbl}{' '}
                            <span className="text-[8.5px] text-app-muted">({d.kind})</span>
                          </span>
                          <strong>{d.score}</strong>
                        </div>
                      );
                    })}
                    {liveMetrics.explainable.explanations.length > 0 && (
                      <p className="mt-1 pt-1 border-t border-rf-ink/15 text-[9.5px] text-app-muted leading-snug">
                        {liveMetrics.explainable.explanations[0]}
                      </p>
                    )}
                  </div>
                )}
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
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const rawPrompt = editorStylePrompt.trim();
                    if (!rawPrompt) return;
                    setEditorStylePrompt('');
                    const lower = rawPrompt.toLowerCase();

                    // Phase 4 & 6 voice/text lighting directives
                    if (/\b(night|10\s*pm|late evening)\b/.test(lower)) {
                      setTimeOfDayHours(22);
                      if (viewMode === '2d' || viewMode === '3d') setViewMode('realistic');
                      pushToast({ title: 'Lighting set to 10 PM Night (lamps active)', tone: 'good' });
                      return;
                    }
                    if (/\b(sunset|7\s*pm|dusk)\b/.test(lower)) {
                      setTimeOfDayHours(19);
                      if (viewMode === '2d' || viewMode === '3d') setViewMode('realistic');
                      pushToast({ title: 'Lighting set to 7 PM Sunset', tone: 'good' });
                      return;
                    }
                    if (/\b(golden hour|5\s*pm|warm afternoon)\b/.test(lower)) {
                      setTimeOfDayHours(17);
                      if (viewMode === '2d' || viewMode === '3d') setViewMode('realistic');
                      pushToast({ title: 'Lighting set to 5 PM Golden Hour', tone: 'good' });
                      return;
                    }
                    if (/\b(sunrise|6\s*am)\b/.test(lower)) {
                      setTimeOfDayHours(6);
                      if (viewMode === '2d' || viewMode === '3d') setViewMode('realistic');
                      pushToast({ title: 'Lighting set to 6 AM Sunrise', tone: 'good' });
                      return;
                    }

                    if (/\b(make|warmer|luxur|spacious|wall colou?r|match.*sofa|natural light|brighter|keep.*bed|redesign)\b/.test(lower)) {
                      const { patch, summary } = interpretNLUInstructionLocally(
                        rawPrompt,
                        state.editorItems,
                        selectedMovement,
                        state.dimensions,
                      );
                      if (patch.lockedItemIds?.length || patch.wallColor || patch.lightingHours || patch.movementId || patch.itemUpdates?.length) {
                        setBeforeSnapshotItems(state.editorItems.map((it) => ({ ...it })));
                        if (patch.wallColor) setWallColorOverride(patch.wallColor);
                        if (patch.lightingHours) setTimeOfDayHours(patch.lightingHours);
                        if (patch.lockedItemIds?.length) {
                          patch.lockedItemIds.forEach((lid) => {
                            const it = state.editorItems.find((x) => x.id === lid);
                            if (it && !it.locked) toggleLockEditorItem(lid);
                          });
                        }
                        if (patch.movementId) {
                          applyDesignRequirement(rawPrompt);
                        }
                        pushToast({ title: summary, tone: 'good' });
                        return;
                      }
                    }

                    // Phase 6: "keep / lock <item>" pin support before redesign
                    const keepMatch = lower.match(/\b(?:keep|lock|pin|fix)\s+(?:(?:my|the|existing|current)\s+)*([a-z\s-]+?)(?:\s+(?:fixed|in place|and|$))/);
                    if (keepMatch) {
                      const targetWord = keepMatch[1].trim();
                      const matchItem = state.editorItems.find((it) =>
                        it.name.toLowerCase().includes(targetWord),
                      );
                      if (matchItem && !matchItem.locked) {
                        toggleLockEditorItem(matchItem.id);
                      }
                    }

                    const parsed = await apiClient.interpretPromptEdit(rawPrompt).catch(() => null);
                    if (
                      parsed &&
                      (parsed.action === 'add' || parsed.action === 'replace') &&
                      parsed.target_catalog_id
                    ) {
                      const anchor = parsed.anchor_keyword
                        ? state.editorItems.find((it) =>
                            it.name.toLowerCase().includes(parsed.anchor_keyword!),
                          )
                        : undefined;
                      const tx = anchor
                        ? Number(
                            Math.min(
                              state.dimensions.widthM - 0.55,
                              Math.max(0.55, anchor.x + anchor.widthM / 2 + 0.45),
                            ).toFixed(2),
                          )
                        : undefined;
                      const ty = anchor
                        ? Number(
                            Math.min(
                              state.dimensions.lengthM - 0.55,
                              Math.max(
                                0.55,
                                parsed.relation === 'in_front_of'
                                  ? anchor.y + anchor.depthM / 2 + 0.55
                                  : anchor.y,
                              ),
                            ).toFixed(2),
                          )
                        : undefined;
                      if (parsed.action === 'replace' && parsed.remove_keyword) {
                        const prevMatch = state.editorItems.find((it) =>
                          it.name.toLowerCase().includes(parsed.remove_keyword!),
                        );
                        if (prevMatch) deleteEditorItem(prevMatch.id);
                      }
                      const addedId = addFurnitureToEditor(parsed.target_catalog_id, tx, ty);
                      if (addedId) setSelectedId(addedId);
                      pushToast({
                        title: `ControlNet Edit: Added ${parsed.target_label || parsed.target_catalog_id}`,
                        tone: 'good',
                      });
                      return;
                    }
                    if (parsed && parsed.action === 'remove' && parsed.remove_keyword) {
                      const target = state.editorItems.find((it) =>
                        it.name.toLowerCase().includes(parsed.remove_keyword!),
                      );
                      if (target) {
                        deleteEditorItem(target.id);
                        pushToast({ title: `ControlNet Edit: Removed ${target.name}`, tone: 'good' });
                        return;
                      }
                    }
                    const nlu = interpretNLUInstructionLocally(
                      rawPrompt,
                      state.editorItems,
                      selectedMovement,
                      state.dimensions,
                    );
                    if (
                      nlu.patch.movementId ||
                      nlu.patch.wallColor ||
                      nlu.patch.budgetInr ||
                      nlu.patch.lockWallMode ||
                      (nlu.patch.itemUpdates && nlu.patch.itemUpdates.length > 0)
                    ) {
                      if (nlu.patch.movementId) selectMovement(nlu.patch.movementId);
                      if (nlu.patch.wallColor) setWallColorOverride(nlu.patch.wallColor);
                      if (nlu.patch.lightingHours) setTimeOfDayHours(nlu.patch.lightingHours);
                      if (nlu.patch.itemUpdates && nlu.patch.itemUpdates.length > 0) {
                        updateEditorItems(
                          state.editorItems.map((it) => {
                            const upd = nlu.patch.itemUpdates?.find((u) => u.id === it.id);
                            return upd ? { ...it, customColors: upd.customColors ?? it.customColors } : it;
                          }),
                        );
                      }
                      pushToast({ title: nlu.summary, tone: 'good' });
                      return;
                    }
                    const match = applyDesignRequirement(rawPrompt);
                    pushToast({ title: `AI matched: ${match.movement.name}`, tone: 'good' });
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={editorStylePrompt}
                    onChange={(e) => setEditorStylePrompt(e.target.value)}
                    placeholder="Add lamp next to sofa or style…"
                    aria-label="Apply style or ControlNet prompt edit"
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
                <div className="grid grid-cols-2 gap-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const activeWall = state.wallColorOverride ?? selectedMovement.palette.wall;
                      const out = regenerateFurnitureForLockedWalls(
                        state.editorItems,
                        activeWall,
                        selectedMovement,
                        state.floorFinishOverride,
                      );
                      updateEditorItems(out.items);
                      pushToast({ title: `Furniture tuned to wall ${activeWall} (ΔE=${out.palette.wallContrastDeltaE})`, tone: 'good' });
                    }}
                    className="px-1.5 py-1 rounded-[4px] border border-rf-ink/40 bg-rf-white hover:bg-rf-cream font-mono text-[9.5px] font-bold text-app-line cursor-pointer truncate"
                    title="Keep current wall colour and adjust furniture upholstery & wood via CIELAB"
                  >
                    Lock Walls → Fit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const out = regenerateEnvelopeForLockedFurniture(state.editorItems, selectedMovement);
                      setWallColorOverride(out.wallColor);
                      setFloorFinishOverride(out.floorFinish);
                      pushToast({ title: `Walls set to ${out.wallColor} (ΔE=${out.palette.wallContrastDeltaE})`, tone: 'good' });
                    }}
                    className="px-1.5 py-1 rounded-[4px] border border-rf-ink/40 bg-rf-white hover:bg-rf-cream font-mono text-[9.5px] font-bold text-app-line cursor-pointer truncate"
                    title="Keep current furniture colours and regenerate compatible wall paint & floor"
                  >
                    Lock Sofa → Walls
                  </button>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const out = await runBoundedVisualImprovementCheck({
                      items: state.editorItems,
                      dimensions: state.dimensions,
                      openings: state.openings,
                      movement: selectedMovement,
                      roomType: state.roomType,
                      wallColor: state.wallColorOverride ?? selectedMovement.palette.wall,
                      consentGranted: false,
                    });
                    pushToast({
                      title: `Critique: ${out.evaluation.aestheticScore}/99 (${out.evaluation.sufficient ? 'Sufficient' : 'Needs refinement'})`,
                      tone: out.evaluation.sufficient ? 'good' : 'info',
                    });
                  }}
                  className="w-full px-2 py-1 rounded-[4px] border border-rf-ink/35 bg-rf-sun/45 hover:bg-rf-sun/75 font-mono text-[9.5px] font-bold text-rf-ink cursor-pointer"
                >
                  Run AI Visual Critique Check
                </button>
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
                        <div className="pt-1 flex items-center justify-between gap-2">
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
                          <button
                            type="button"
                            onClick={() => {
                              dismissAISuggestion(sug.id);
                              setGhostSuggestion(null);
                            }}
                            aria-label={`Dismiss ${sug.title}`}
                            className="font-mono text-[10px] text-app-muted hover:text-app-line underline cursor-pointer"
                          >
                            Dismiss
                          </button>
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

      <FurnitureOptionPicker
        open={Boolean(pickerState?.open)}
        onClose={() => setPickerState(null)}
        mode={pickerState?.mode ?? 'add'}
        initialGroup={pickerState?.group ?? 'All'}
        currentReferenceId={pickerState?.currentReferenceId}
        activeStyleId={selectedMovement.id}
        activeStyleName={selectedMovement.name}
        targetLabel={pickerState?.targetLabel}
        onSelect={(opt: FurnitureReferenceOption) => {
          if (pickerState?.mode === 'swap' && pickerState.targetItemId) {
            swapEditorItemReference(pickerState.targetItemId, opt);
          } else {
            const newId = addFurnitureToEditor(opt.catalogId, undefined, undefined, opt);
            setSelectedId(newId);
          }
        }}
      />

      {redesignProposal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="AI Redesign My Room"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="rf-app-card bg-rf-white border-2 border-rf-ink rounded-[8px] max-w-[540px] w-full p-5 flex flex-col gap-3 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-rf-forest font-bold">
                  AI Interior Designer Audit
                </p>
                <h2 className="font-display text-lg font-bold text-app-line">
                  {redesignProposal.title}
                </h2>
              </div>
              <Pill variant={redesignProposal.fallbackUsed ? 'sun' : 'good'}>
                {redesignProposal.fallbackUsed
                  ? 'Deterministic Analyzer'
                  : redesignProposal.provider === 'gemini'
                    ? 'Powered by Google Gemini (3.8 Flash)'
                    : redesignProposal.provider.toUpperCase()}
              </Pill>
            </div>

            {(() => {
              const targetMov = redesignProposal.patch.movementId
                ? getMovementById(redesignProposal.patch.movementId)
                : selectedMovement;
              return (
                <div className="flex items-center gap-3 p-2 rounded-[6px] border border-rf-ink/30 bg-rf-cream/65">
                  {(() => {
                    const heroImg = getDefaultReferenceFor('sofa-3', targetMov.id)?.imageUrl || targetMov.backdropUrl;
                    return heroImg ? (
                      <img
                        src={heroImg}
                        alt={targetMov.name}
                        className="w-24 h-16 rounded-[4px] border border-rf-ink object-cover shrink-0"
                      />
                    ) : null;
                  })()}
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10px] font-bold text-app-line truncate">
                      Style Vision: {targetMov.name}
                    </p>
                    <p className="font-body text-[11px] text-app-muted line-clamp-2">
                      {targetMov.summary}
                    </p>
                    <div className="flex items-center gap-1 mt-1">
                      {[
                        redesignProposal.patch.wallColor ?? targetMov.palette.wall,
                        targetMov.palette.floor,
                        targetMov.palette.primary,
                        targetMov.palette.accent,
                      ].map((hex, i) => (
                        <span
                          key={i}
                          className="w-3.5 h-3.5 rounded-full border border-rf-ink/50"
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            <p className="font-body text-xs text-app-muted leading-relaxed">
              {redesignProposal.summary}
            </p>

            <div className="p-2.5 rounded-[5px] border border-rf-ink/30 bg-rf-cream space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase text-app-line">
                Issues Detected
              </p>
              <ul className="list-disc pl-4 font-body text-[11px] text-app-line space-y-0.5">
                {redesignProposal.issuesDetected.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>

            <div className="p-2.5 rounded-[5px] border border-rf-ink/30 bg-rf-white space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase text-rf-forest">
                Recommended Improvements
                {typeof redesignProposal.projectedScoreDelta === 'number' &&
                  redesignProposal.projectedScoreDelta !== 0 &&
                  ` (${redesignProposal.projectedScoreDelta > 0 ? `+${redesignProposal.projectedScoreDelta}` : redesignProposal.projectedScoreDelta} score)`}
              </p>
              <ul className="list-disc pl-4 font-body text-[11px] text-app-line space-y-0.5">
                {redesignProposal.rationale.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </div>

            {redesignProposal.fallbackUsed && redesignProposal.fallbackReason && (
              <p className="font-mono text-[9.5px] text-app-muted">
                Note: {redesignProposal.fallbackReason}
              </p>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <Slab variant="secondary" size="sm" onClick={() => setRedesignProposal(null)}>
                Cancel
              </Slab>
              <Slab
                variant="primary"
                size="sm"
                onClick={() => {
                  setBeforeSnapshotItems(state.editorItems.map((it) => ({ ...it })));
                  applyRedesignProposal(redesignProposal);
                  setRedesignProposal(null);
                  if (viewMode === '2d' || viewMode === '3d') {
                    setViewMode('realistic');
                  }
                }}
              >
                Apply Redesign
              </Slab>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
