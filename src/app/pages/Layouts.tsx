import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiClient } from '../../api/client';
import {
  buildLocalFallbackLayouts,
  fromBackendLayout,
  toBackendItems,
  toBackendOpenings,
} from '../../api/adapters';
import { FurnitureOptionPicker } from '../../components/FurnitureOptionPicker';
import { usePrefersReducedMotion } from '../../components/HandDrawn';
import { HouseStructurePlanner } from '../../components/HouseStructurePlanner';
import { RoomCanvas } from '../../components/RoomCanvas';
import { RoomSwitcherBar } from '../../components/RoomSwitcherBar';
import { Slab } from '../../components/Slab';
import { useProject } from '../../context/ProjectContext';
import { DESIGN_MOVEMENTS, STYLE_FAMILIES } from '../../data/movements';
import { getDefaultReferenceFor, getReferenceById } from '../../data/furnitureReferences';
import { getCatalogItem } from '../../data/presets';
import type {
  DetectedItem,
  FurnitureReferenceOption,
  LayoutOption,
  StyleFamily,
} from '../../types/roomfit';
import { useStudioSession } from '../StudioSessionContext';
import { Modal } from '../components/Modal';
import { Pill } from '../components/Pill';
import { PixelGuide } from '../components/PixelGuide';
import { Segmented } from '../components/Segmented';
import { SheetSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { useStageReveals } from '../motion/reveals';
import { useTransition } from '../motion/TransitionProvider';
import { Magnetic } from '../stage/Magnetic';

type SortKey = 'total' | 'movement' | 'light' | 'space';

const CountUp: React.FC<{ target: number; durationMs?: number }> = ({
  target,
  durationMs = 600,
}) => {
  const reduced = usePrefersReducedMotion();
  const [val, setVal] = useState(reduced ? target : 0);

  useEffect(() => {
    if (reduced) {
      setVal(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(Math.round(target * eased));
      if (t < 1) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [durationMs, reduced, target]);

  return <span className="tabular-nums">{val}</span>;
};

export const Layouts: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const { id } = useParams<{ id: string }>();
  const {
    state,
    selectedMovement,
    selectMovement,
    applyDesignRequirement,
    setGeneratedLayouts,
    selectLayout,
    replaceGroupReferenceAcrossLayouts,
  } = useProject();
  const { projectId, healthStatus, setMovementModalOpen } = useStudioSession();
  const { go } = useTransition();
  const { pushToast } = useToast();

  const activeId = id || projectId;
  const abortRef = useRef<AbortController | null>(null);

  const [sortBy, setSortBy] = useState<SortKey>('total');
  const [viewMode, setViewMode] = useState<'2d' | '3d' | 'house'>('3d');
  const [loading, setLoading] = useState(false);
  const [solverSource, setSolverSource] = useState<'backend' | 'local'>(
    healthStatus === 'online' ? 'backend' : 'local',
  );
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [familyFilter, setFamilyFilter] = useState<'All' | StyleFamily>('All');
  const [requirementInput, setRequirementInput] = useState('');
  const [aiRationale, setAiRationale] = useState<string | null>(null);
  const [furniturePickerOpen, setFurniturePickerOpen] = useState(false);

  useStageReveals(stageRef, `layouts-${loading}`);

  const visibleStyles = useMemo(() => {
    if (familyFilter === 'All') return DESIGN_MOVEMENTS;
    return DESIGN_MOVEMENTS.filter((m) => m.family === familyFilter);
  }, [familyFilter]);

  const handleRequirementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!requirementInput.trim()) return;
    const match = applyDesignRequirement(requirementInput);
    setFamilyFilter(match.movement.family);
    setAiRationale(match.reasoning);
  };

  const runGenerate = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);

    const included = state.detectedItems.filter((d) => d.included);
    const detectedById: Record<string, DetectedItem> = {};
    included.forEach((d) => {
      detectedById[d.id] = d;
    });
    try {
      const [res, modelMeta] = await Promise.all([
        apiClient.generateLayouts(
          {
            detected_items: toBackendItems(included),
            dimensions: {
              width: state.dimensions.widthM,
              length: state.dimensions.lengthM,
              height: state.dimensions.heightM,
            },
            openings: toBackendOpenings(state.openings, state.dimensions),
            movement_bias: selectedMovement.metricBias as Record<string, number> | undefined,
            movement_id: selectedMovement.id,
            requirement_prompt: requirementInput.trim() || undefined,
          },
          ctrl.signal,
        ),
        apiClient.getKaggleModels().catch(() => null),
      ]);
      if (res.layouts?.length) {
        const mapped = res.layouts.map((l) =>
          fromBackendLayout(
            l,
            state.dimensions,
            state.openings,
            selectedMovement.metricBias,
            selectedMovement,
            detectedById,
          ),
        );
        const datasetSuffix = modelMeta?.datasets?.length
          ? ` (${modelMeta.datasets.length} trained datasets + ControlNet priors)`
          : '';
        if (mapped.length >= 4) {
          const enriched = buildLocalFallbackLayouts(
            included.map((d) => {
              const cat = getCatalogItem(d.catalogId);
              const refOpt = getReferenceById(d.referenceId) ?? getDefaultReferenceFor(cat.id, selectedMovement.id);
              return {
                id: d.id,
                catalogId: d.catalogId,
                name: d.name,
                category: d.category,
                widthM: d.widthM,
                depthM: d.depthM,
                heightM: d.heightM,
                shape: refOpt?.shape ?? cat.shape,
                colorRole: refOpt?.colorRole ?? cat.colorRole,
                x: d.x,
                y: d.y,
                rotation: d.rotation,
                referenceId: d.referenceId ?? refOpt?.id,
                referenceImageUrl: d.referenceImageUrl ?? refOpt?.imageUrl,
                referenceGroup: d.referenceGroup ?? refOpt?.group ?? cat.referenceGroup,
                variantTag: d.variantTag ?? refOpt?.variantTag,
                customColors: d.customColors ?? refOpt?.finishColors,
              };
            }),
            state.dimensions,
            state.openings,
            selectedMovement.metricBias,
            selectedMovement,
          );
          // Blend distinct backend candidates with full 5-strategy local solver so all 5 options stay unique & dataset-informed
          const seenIds = new Set(mapped.map((m) => m.id));
          const combined = [...mapped, ...enriched.filter((e) => !seenIds.has(e.id))].slice(0, 5);
          setGeneratedLayouts(combined);
          setSolverSource('backend');
          if (!aiRationale && datasetSuffix) {
            setAiRationale(`Ranked via backend CP-SAT + geometry solver${datasetSuffix}.`);
          }
          pushToast({ title: `Generated ${combined.length} ${selectedMovement.name} options`, tone: 'good' });
        } else {
          setGeneratedLayouts(mapped);
          setSolverSource('backend');
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const fallback = buildLocalFallbackLayouts(
          included.map((d) => {
            const cat = getCatalogItem(d.catalogId);
            const refOpt = getReferenceById(d.referenceId) ?? getDefaultReferenceFor(cat.id, selectedMovement.id);
            return {
              id: d.id,
              catalogId: d.catalogId,
              name: d.name,
              category: d.category,
              widthM: d.widthM,
              depthM: d.depthM,
              heightM: d.heightM,
              shape: refOpt?.shape ?? cat.shape,
              colorRole: refOpt?.colorRole ?? cat.colorRole,
              x: d.x,
              y: d.y,
              rotation: d.rotation,
              referenceId: d.referenceId ?? refOpt?.id,
              referenceImageUrl: d.referenceImageUrl ?? refOpt?.imageUrl,
              referenceGroup: d.referenceGroup ?? refOpt?.group ?? cat.referenceGroup,
              variantTag: d.variantTag ?? refOpt?.variantTag,
              customColors: d.customColors ?? refOpt?.finishColors,
            };
          }),
          state.dimensions,
          state.openings,
          selectedMovement.metricBias,
          selectedMovement,
        );
        setGeneratedLayouts(fallback);
        setSolverSource('local');
      }
    } finally {
      setLoading(false);
    }
  }, [
    pushToast,
    requirementInput,
    selectedMovement,
    setGeneratedLayouts,
    state.detectedItems,
    state.dimensions,
    state.openings,
  ]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  // Automatically upgrade any stale cached 4-option layouts lacking Section 10 budget/concept fields
  useEffect(() => {
    if (
      state.layouts.length > 0 &&
      state.layouts.every((l) => l.estimatedBudgetInr !== undefined) &&
      !state.layouts.some((l) => ['open-flow', 'cozy-corner', 'daylight-first', 'social-hub'].includes(l.id))
    ) {
      return;
    }
    const included = state.detectedItems.filter((d) => d.included);
    if (included.length === 0) return;
    const upgraded = buildLocalFallbackLayouts(
      included.map((d) => {
        const cat = getCatalogItem(d.catalogId);
        const refOpt = getReferenceById(d.referenceId) ?? getDefaultReferenceFor(cat.id, selectedMovement.id);
        return {
          id: d.id,
          catalogId: d.catalogId,
          name: d.name,
          category: d.category,
          widthM: d.widthM,
          depthM: d.depthM,
          heightM: d.heightM,
          shape: refOpt?.shape ?? cat.shape,
          colorRole: refOpt?.colorRole ?? cat.colorRole,
          x: d.x,
          y: d.y,
          rotation: d.rotation,
          referenceId: d.referenceId ?? refOpt?.id,
          referenceImageUrl: d.referenceImageUrl ?? refOpt?.imageUrl,
          referenceGroup: d.referenceGroup ?? refOpt?.group ?? cat.referenceGroup,
          variantTag: d.variantTag ?? refOpt?.variantTag,
          customColors: d.customColors ?? refOpt?.finishColors,
        };
      }),
      state.dimensions,
      state.openings,
      selectedMovement.metricBias,
      selectedMovement,
    );
    if (upgraded.length > 0) {
      setGeneratedLayouts(upgraded);
    }
  }, [selectedMovement, setGeneratedLayouts, state.detectedItems, state.dimensions, state.layouts, state.openings]);

  const sortedLayouts = useMemo(() => {
    return [...state.layouts].sort((a, b) => b.metrics[sortBy] - a.metrics[sortBy]);
  }, [sortBy, state.layouts]);

  const toggleCompare = (layoutId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(layoutId)) return prev.filter((x) => x !== layoutId);
      if (prev.length >= 3) {
        pushToast({ title: 'Compare supports up to 3 layouts', tone: 'info' });
        return prev;
      }
      return [...prev, layoutId];
    });
  };

  const comparedLayouts: LayoutOption[] = useMemo(
    () => state.layouts.filter((l) => compareIds.includes(l.id)),
    [compareIds, state.layouts],
  );

  const chooseLayout = (layoutId: string) => {
    selectLayout(layoutId);
    go(`/app/${activeId}/editor`, 'forward');
  };

  return (
    <div ref={stageRef} className="h-full flex flex-col justify-between gap-3 overflow-hidden relative">
      {/* Header Row on Teal Desk */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1 shrink-0">
        <div>
          <p className="font-slab text-[10px] uppercase tracking-[0.08em] text-app-line opacity-80">
            Step 3 of 5 · Your Layouts
          </p>
          <div className="overflow-hidden">
            <h1 data-reveal="line" className="rf-v2-title">
              LAYOUT OPTIONS.
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Pill variant={solverSource === 'backend' ? 'good' : 'info'} dot>
            {solverSource === 'backend' ? 'Smart layout engine' : 'Offline preview'}
          </Pill>

          <button
            type="button"
            onClick={() => setFurniturePickerOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-sun/85 hover:bg-rf-sun font-mono text-[11px] font-bold text-rf-ink cursor-pointer"
          >
            <span>Furniture Looks (75)</span>
          </button>

          <button
            type="button"
            onClick={() => setMovementModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-white hover:bg-rf-cream font-mono text-[11px] font-semibold text-app-line cursor-pointer"
          >
            <span
              className="w-2.5 h-2.5 rounded-full border border-rf-ink shrink-0"
              style={{ backgroundColor: selectedMovement.palette.accent }}
            />
            <span>Style: {selectedMovement.name}</span>
          </button>

          <Segmented<'2d' | '3d' | 'house'>
            ariaLabel="Layout preview view mode"
            size="sm"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: '2d', label: '2D' },
              { value: '3d', label: '3D Overview' },
              { value: 'house', label: 'Whole House' },
            ]}
          />

          <Segmented<SortKey>
            ariaLabel="Sort layouts by metric"
            size="sm"
            value={sortBy}
            onChange={setSortBy}
            options={[
              { value: 'total', label: 'Overall' },
              { value: 'movement', label: 'Movement' },
              { value: 'light', label: 'Light' },
              { value: 'space', label: 'Space' },
            ]}
          />

          <Slab variant="secondary" size="sm" onClick={runGenerate} disabled={loading}>
            {loading ? 'Solving…' : '↻ Regenerate'}
          </Slab>
        </div>
      </div>

      {/* Multi-Room Separate Vision & House Builder Switcher */}
      <RoomSwitcherBar compact />

      {/* Direct Floor Plan Design Selector & AI Requirement Bar */}
      <section
        aria-label="Floor plan design style selector"
        className="rf-app-card px-3 py-2 flex flex-col gap-1.5 shrink-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <span className="font-slab text-[10px] uppercase text-app-muted mr-1">
              Floor Plan Design:
            </span>
            {(['All', ...STYLE_FAMILIES] as const).map((fam) => {
              const active = familyFilter === fam;
              return (
                <button
                  key={fam}
                  type="button"
                  onClick={() => setFamilyFilter(fam)}
                  className={`px-2 py-0.5 rounded-[4px] border font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-rf-ink text-rf-cream border-rf-ink'
                      : 'bg-rf-white text-app-line border-rf-ink/35 hover:bg-rf-cream'
                  }`}
                >
                  {fam}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleRequirementSubmit} className="flex items-center gap-1.5 min-w-[260px] sm:min-w-[330px]">
            <input
              type="text"
              value={requirementInput}
              onChange={(e) => setRequirementInput(e.target.value)}
              placeholder="Describe style or vibe (e.g. moody books, terracotta)…"
              aria-label="Describe design style or requirements"
              className="flex-1 min-w-0 px-2.5 py-1 rounded-[5px] border-[1.5px] border-rf-ink bg-rf-white font-mono text-[11px] text-app-line placeholder:text-app-muted/75 outline-none"
            />
            <Slab variant="primary" size="sm" type="submit">
              Find My Style
            </Slab>
          </form>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto rf-panel-scroll pb-0.5">
          {visibleStyles.map((m) => {
            const active = m.id === selectedMovement.id;
            return (
              <button
                key={m.id}
                type="button"
                title={`${m.name} — ${m.summary}`}
                onClick={() => {
                  selectMovement(m.id);
                  setAiRationale(`${m.name} (${m.family}): ${m.aiDirectives}`);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] border font-mono text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-rf-sun text-rf-ink border-rf-ink shadow-[2px_2px_0_rgba(31,36,32,0.2)]'
                    : 'bg-rf-white text-app-line border-rf-ink/35 hover:bg-rf-cream'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-rf-ink shrink-0"
                  style={{ backgroundColor: m.palette.accent }}
                />
                <span>{m.name}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 pt-0.5">
          {(() => {
            const heroPhoto = getDefaultReferenceFor('sofa-3', selectedMovement.id)?.imageUrl || selectedMovement.backdropUrl;
            return heroPhoto ? (
              <img
                src={heroPhoto}
                alt={`${selectedMovement.name} AI style preview`}
                className="w-16 h-11 rounded-[4px] border border-rf-ink object-cover shrink-0"
              />
            ) : null;
          })()}
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] text-app-muted truncate">
              <strong className="text-app-line">{selectedMovement.name}</strong> ({selectedMovement.family}) ·{' '}
              {aiRationale || selectedMovement.aiDirectives}
            </p>
            <p className="font-mono text-[9.5px] text-app-muted truncate mt-0.5">
              Envelope: {selectedMovement.aesthetics?.wallFinish} · Floor: {selectedMovement.aesthetics?.flooringMaterial} ·{' '}
              Furniture: {selectedMovement.aesthetics?.upholsteryMaterial}
            </p>
          </div>
        </div>
      </section>

      {/* 4 Cream Sheets in ONE Row on Desktop, OR Whole-House Structure Blueprint */}
      <div className="flex-1 min-h-0 flex flex-col justify-center">
        {viewMode === 'house' ? (
          <div className="rf-app-sheet-card p-4 h-full overflow-y-auto rf-panel-scroll">
            <HouseStructurePlanner compact onSelectRoom={() => setViewMode('3d')} />
          </div>
        ) : loading ? (
          <div className="flex flex-col gap-4">
            <div className="rf-app-card p-3.5 flex items-center justify-between gap-4">
              <PixelGuide
                pose="think"
                size={48}
                caption="Solving clearances, door swings, and window daylight corridors…"
              />
              <Slab variant="secondary" size="sm" onClick={() => abortRef.current?.abort()}>
                Cancel
              </Slab>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              <SheetSkeleton />
              <SheetSkeleton />
              <SheetSkeleton />
              <SheetSkeleton />
              <SheetSkeleton />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 h-full max-h-[560px]">
            {sortedLayouts.map((layout, idx) => {
              const isSelected = layout.id === state.selectedLayoutId;
              const isCompared = compareIds.includes(layout.id);
              const badgeVariant =
                layout.metrics.total >= 88
                  ? 'good'
                  : layout.metrics.total >= 75
                  ? 'sun'
                  : 'bad';

              return (
                <article
                  key={layout.id}
                  data-reveal="clip"
                  className="rf-app-sheet-card relative p-3.5 flex flex-col justify-between gap-2.5 overflow-hidden transition-all duration-150 hover:-translate-y-1 hover:shadow-[8px_8px_0_rgba(31,36,32,0.26)]"
                >
                  {/* Sun Top Bar when selected */}
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-1.5"
                      style={{ backgroundColor: 'var(--rf-sun)' }}
                    />
                  )}

                  {/* Top metadata */}
                  <div className="flex items-start justify-between gap-2 pt-1">
                    <div className="min-w-0">
                      <span className="font-slab text-[10px] uppercase text-app-muted block">
                        Option 0{idx + 1}
                      </span>
                      <h2 className="font-display text-[17px] font-bold text-app-line truncate">
                        {layout.name}
                      </h2>
                    </div>

                    <div className="flex flex-col items-end shrink-0">
                      <span className="font-mono text-[18px] font-bold text-app-line leading-none">
                        <CountUp target={layout.metrics.total} />
                      </span>
                      <Pill variant={badgeVariant} className="mt-1">
                        {layout.metrics.badge}
                      </Pill>
                    </div>
                  </div>

                  {/* Plan Canvas */}
                  <button
                    type="button"
                    data-cursor="OPEN"
                    onClick={() => chooseLayout(layout.id)}
                    className="group relative flex-1 min-h-[150px] rounded-[6px] border-[1.5px] border-rf-ink overflow-hidden bg-rf-white cursor-pointer text-left"
                  >
                    <RoomCanvas
                      dimensions={state.dimensions}
                      openings={state.openings}
                      items={layout.items}
                      movement={selectedMovement}
                      viewMode={viewMode === '2d' ? '2d' : '3d'}
                      interactive={false}
                    />
                    {/* Hover blur + dark eye OPEN badge (Section 6.2) */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 font-slab text-[11px] uppercase text-rf-cream tracking-[0.08em]"
                      style={{ backgroundColor: 'color-mix(in srgb, var(--rf-ink) 55%, transparent)' }}
                    >
                      OPEN IN EDITOR →
                    </span>
                  </button>

                  {/* Curated / AI Reference Furniture Strip */}
                  {layout.items.some((i) => i.referenceImageUrl) && (
                    <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                      {layout.items
                        .filter((i) => i.referenceImageUrl)
                        .slice(0, 5)
                        .map((item) => (
                          <img
                            key={item.id}
                            src={item.referenceImageUrl}
                            alt={item.name}
                            title={item.name}
                            loading="lazy"
                            className="w-7 h-7 rounded-[4px] border border-rf-ink/40 object-cover shrink-0 bg-rf-cream"
                          />
                        ))}
                    </div>
                  )}

                  {/* Concept, Space % & Budget Metadata */}
                  <div className="flex flex-col gap-0.5 font-mono text-[9.5px] text-app-muted leading-tight">
                    <div className="flex items-center justify-between gap-1 text-app-line">
                      <span>{layout.spaceUtilisationPct ?? 26}% footprint</span>
                      {layout.estimatedBudgetInr !== undefined && (
                        <strong>~₹{layout.estimatedBudgetInr.toLocaleString('en-IN')}</strong>
                      )}
                    </div>
                    {layout.advantages?.[0] && (
                      <p className="truncate" title={layout.advantages[0]}>
                        + {layout.advantages[0]}
                      </p>
                    )}
                    {layout.fitConflicts?.[0] && (
                      <p className="text-red-700 truncate" title={layout.fitConflicts[0].reason}>
                        ! {layout.fitConflicts[0].suggestedAlternative ? `Try compact ${layout.fitConflicts[0].suggestedAlternative.name}` : layout.fitConflicts[0].reason}
                      </p>
                    )}
                  </div>

                  {/* Metrics Row */}
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                    <div className="p-1.5 rounded-[4px] border border-rf-ink bg-rf-white flex flex-col items-center">
                      <span className="text-app-muted">MOVE</span>
                      <strong className="text-[12px] text-app-line">
                        <CountUp target={layout.metrics.movement} />
                      </strong>
                    </div>
                    <div className="p-1.5 rounded-[4px] border border-rf-ink bg-rf-white flex flex-col items-center">
                      <span className="text-app-muted">LIGHT</span>
                      <strong className="text-[12px] text-app-line">
                        <CountUp target={layout.metrics.light} />
                      </strong>
                    </div>
                    <div className="p-1.5 rounded-[4px] border border-rf-ink bg-rf-white flex flex-col items-center">
                      <span className="text-app-muted">SPACE</span>
                      <strong className="text-[12px] text-app-line">
                        <CountUp target={layout.metrics.space} />
                      </strong>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rf-sage">
                    <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-app-line cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isCompared}
                        onChange={() => toggleCompare(layout.id)}
                        className="w-3.5 h-3.5 accent-rf-forest cursor-pointer"
                      />
                      <span>Compare</span>
                    </label>

                    <Magnetic>
                      <Slab
                        variant={isSelected ? 'primary' : 'secondary'}
                        size="sm"
                        data-cursor="OPEN"
                        onClick={() => chooseLayout(layout.id)}
                      >
                        Edit →
                      </Slab>
                    </Magnetic>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Bar / Solid Slide-Up Compare Tray */}
      <div className="h-[44px] shrink-0 flex items-center justify-between px-1">
        {compareIds.length > 0 ? (
          <div className="rf-app-sheet-white px-4 py-1.5 flex items-center gap-3 mx-auto">
            <span className="font-mono text-[11px] font-bold text-app-line">
              {compareIds.length} selected for comparison
            </span>
            <Slab variant="secondary" size="sm" onClick={() => setCompareIds([])}>
              Clear
            </Slab>
            <Slab
              variant="primary"
              size="sm"
              disabled={compareIds.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              Compare side-by-side
            </Slab>
          </div>
        ) : (
          <p className="font-mono text-[11px] text-app-line opacity-80">
            Select any two options to compare movement, daylight, and coverage side by side.
          </p>
        )}
      </div>

      {/* Side-by-Side Comparison Modal */}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Compare Layouts"
        subtitle="Ergonomic deltas relative to your first selected option"
        maxWidthClass="max-w-[900px]"
      >
        {comparedLayouts.length >= 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {comparedLayouts.map((layout, idx) => {
              const base = comparedLayouts[0].metrics;
              const delta = (key: SortKey) => {
                if (idx === 0) return null;
                const diff = layout.metrics[key] - base[key];
                if (diff === 0) return <span className="text-app-muted">0</span>;
                return (
                  <span style={{ color: diff > 0 ? 'var(--rf-forest)' : 'var(--rf-brick)' }}>
                    {diff > 0 ? `▲ +${diff}` : `▼ ${diff}`}
                  </span>
                );
              };

              return (
                <div
                  key={layout.id}
                  className="p-3 rounded-[6px] border-2 border-rf-ink bg-rf-panel flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-[15px] font-bold text-app-line">
                      {layout.name}
                    </h3>
                    <Pill variant="sun">{layout.metrics.total}/100</Pill>
                  </div>
                  <div className="h-[145px] rounded-[4px] border border-rf-ink overflow-hidden bg-rf-white">
                    <RoomCanvas
                      dimensions={state.dimensions}
                      openings={state.openings}
                      items={layout.items}
                      movement={selectedMovement}
                      viewMode={viewMode === '2d' ? '2d' : '3d'}
                      interactive={false}
                    />
                  </div>
                  <div className="font-mono text-[11px] flex flex-col gap-1">
                    {(['movement', 'light', 'space'] as const).map((k) => (
                      <div key={k} className="flex items-center justify-between">
                        <span className="capitalize text-app-muted">{k}</span>
                        <span className="font-bold text-app-line flex items-center gap-1.5">
                          {layout.metrics[k]} {delta(k)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <Slab
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setCompareOpen(false);
                      chooseLayout(layout.id);
                    }}
                  >
                    Use this layout →
                  </Slab>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <FurnitureOptionPicker
        open={furniturePickerOpen}
        onClose={() => setFurniturePickerOpen(false)}
        mode="swap"
        initialGroup="Sofa"
        activeStyleId={selectedMovement.id}
        activeStyleName={selectedMovement.name}
        targetLabel="Apply Across Layout Options"
        onSelect={(opt: FurnitureReferenceOption) => {
          replaceGroupReferenceAcrossLayouts(opt.group, opt);
        }}
      />
    </div>
  );
};
