import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../api/client';
import { projectToBackendRecord } from '../../api/adapters';
import type { BackendProjectRecord } from '../../api/types';
import { Slab } from '../../components/Slab';
import { useProject } from '../../context/ProjectContext';
import { getMovementById } from '../../data/movements';
import { buildPresetLayouts, getCatalogItem } from '../../data/presets';
import type { DetectedItem, PlacedFurnitureItem, RoomOpening } from '../../types/roomfit';
import { useStudioSession } from '../StudioSessionContext';
import { Pill } from '../components/Pill';
import { PixelGuide } from '../components/PixelGuide';
import { RoomMiniPreview } from '../components/RoomMiniPreview';
import { Segmented } from '../components/Segmented';
import { SheetSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { MovementTicker } from '../desk/MovementTicker';
import { useStageReveals } from '../motion/reveals';
import { useTransition } from '../motion/TransitionProvider';
import { Magnetic } from '../stage/Magnetic';

function recordToDimensions(rec: BackendProjectRecord) {
  return {
    widthM: Number(rec.dimensions?.width ?? 4.8),
    lengthM: Number(rec.dimensions?.length ?? 3.9),
    heightM: Number(rec.dimensions?.height ?? 2.8),
  };
}

function recordToOpenings(rec: BackendProjectRecord): RoomOpening[] {
  const dims = recordToDimensions(rec);
  return (rec.openings ?? []).map((o, idx) => {
    const wall = (o.wall as RoomOpening['wall']) || 'bottom';
    const wallLen = wall === 'top' || wall === 'bottom' ? dims.widthM : dims.lengthM;
    const offsetRatio = typeof o.offsetRatio === 'number' ? o.offsetRatio : 0.25;
    return {
      id: String(o.id ?? `op-${idx}`),
      kind: (o.type === 'window' || o.kind === 'window' ? 'window' : 'door') as RoomOpening['kind'],
      wall,
      offsetM: typeof o.offsetM === 'number' ? o.offsetM : Number((offsetRatio * wallLen).toFixed(2)),
      widthM: Number(o.widthM ?? 0.9),
    };
  });
}

function recordToItems(rec: BackendProjectRecord): PlacedFurnitureItem[] {
  const src = rec.editor_items?.length ? rec.editor_items : rec.detected_items ?? [];
  return src.map((it, idx) => {
    const variant = String(it.variant ?? 'chair');
    const cat = getCatalogItem(
      variant === 'sofa'
        ? 'sofa-3'
        : variant === 'bed'
        ? 'queen-bed'
        : variant === 'desk'
        ? 'oak-desk'
        : variant === 'table'
        ? 'coffee-table'
        : variant === 'shelf'
        ? 'bookshelf'
        : variant === 'wardrobe'
        ? 'wardrobe'
        : 'lounge-chair',
    );
    return {
      id: String(it.id ?? `item-${idx}`),
      catalogId: cat.id,
      name: String(it.name ?? cat.name),
      category: (it.category as PlacedFurnitureItem['category']) ?? cat.category,
      widthM: Number(
        typeof it.widthM === 'number'
          ? it.widthM
          : (Number(it.widthCm) || cat.widthM * 100) / 100,
      ),
      depthM: Number(
        typeof it.depthM === 'number'
          ? it.depthM
          : (Number(it.depthCm) || cat.depthM * 100) / 100,
      ),
      heightM: cat.heightM,
      shape: cat.shape,
      colorRole: cat.colorRole,
      x: Number(it.x ?? 1.5),
      y: Number(it.y ?? 1.5),
      rotation: Number(it.rotation ?? 0),
    };
  });
}

const ARC_OFFSETS_Y = [10, -14, -22, -12, 12];

export const ProjectsHome: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const { state, hydrateProjectState, loadSamplePreset } = useProject();
  const { setProjectId, healthStatus } = useStudioSession();
  const { go } = useTransition();
  const { pushToast } = useToast();

  const [projects, setProjects] = useState<BackendProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'islands' | 'list'>('islands');
  const [pageIdx, setPageIdx] = useState(0);
  const [hoveredRow, setHoveredRow] = useState<BackendProjectRecord | null>(null);
  const [hoverY, setHoverY] = useState(200);
  const dragStartX = useRef<number | null>(null);

  useStageReveals(stageRef, `${viewMode}-${pageIdx}-${loading}`);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listProjects();
      setProjects(res.projects ?? []);
    } catch {
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const handleOpenBackendProject = (rec: BackendProjectRecord) => {
    const dims = recordToDimensions(rec);
    const openings = recordToOpenings(rec);
    const editorItems = recordToItems(rec);
    const detectedItems: DetectedItem[] = editorItems.map((it) => ({
      id: it.id,
      catalogId: it.catalogId,
      name: it.name,
      category: it.category,
      widthM: it.widthM,
      depthM: it.depthM,
      heightM: it.heightM,
      x: it.x,
      y: it.y,
      rotation: it.rotation,
      included: true,
    }));
    const movement = getMovementById(rec.selected_movement_id || 'contemporary');
    const layouts = buildPresetLayouts(editorItems, dims, openings, movement.metricBias);

    hydrateProjectState({
      projectName: rec.name,
      sourceKind: rec.source_kind === 'upload' ? 'upload' : 'sample',
      planImageUrl: rec.image_path ?? '',
      dimensions: dims,
      openings,
      detectedItems,
      layouts,
      selectedLayoutId: rec.selected_layout_id || layouts[0]?.id || 'balanced',
      selectedMovementId: movement.id,
      editorItems,
      maxStepIndex: 4,
    });
    setProjectId(rec.id);
    go(`/app/${rec.id}/editor`, 'open-project');
  };

  const handleDuplicate = async (rec: BackendProjectRecord) => {
    const newId = `copy-${Date.now()}`;
    const copy: BackendProjectRecord = { ...rec, id: newId, name: `${rec.name} (Copy)` };
    try {
      const saved = await apiClient.saveProject(copy);
      setProjects((prev) => [saved, ...prev]);
      pushToast({ title: 'Duplicated project', detail: copy.name, tone: 'good' });
    } catch {
      setProjects((prev) => [copy, ...prev]);
      pushToast({ title: 'Duplicated locally', detail: 'Backend offline.', tone: 'warn' });
    }
  };

  const handleSaveCurrentDraftToServer = async () => {
    const payload = projectToBackendRecord(
      `proj-${Date.now()}`,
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
    try {
      const saved = await apiClient.saveProject(payload);
      setProjects((prev) => [saved, ...prev]);
      pushToast({ title: 'Saved draft to server', detail: saved.name, tone: 'good' });
    } catch {
      pushToast({ title: 'Backend unreachable', detail: 'Kept locally.', tone: 'warn' });
    }
  };

  // Combine New-Project slot + saved projects cleanly into paged groups of 5
  type IslandSlot =
    | { kind: 'new'; id: 'new-slot' }
    | { kind: 'project'; id: string; rec: BackendProjectRecord };

  const islandSlots: IslandSlot[] = useMemo(() => {
    const items: IslandSlot[] = [{ kind: 'new', id: 'new-slot' }];
    for (const r of projects) {
      items.push({ kind: 'project', id: r.id, rec: r });
    }
    return items;
  }, [projects]);

  const pageSize = viewMode === 'islands' ? 5 : 6;
  const totalPages = Math.max(
    1,
    Math.ceil((viewMode === 'islands' ? islandSlots.length : projects.length) / pageSize),
  );
  const clampedPage = Math.min(pageIdx, totalPages - 1);

  const visibleIslands = islandSlots.slice(clampedPage * 5, clampedPage * 5 + 5);
  const visibleRows = projects.slice(clampedPage * 6, clampedPage * 6 + 6);

  // Keyboard arrow paging on desktop
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') setPageIdx((p) => Math.min(totalPages - 1, p + 1));
      if (e.key === 'ArrowLeft') setPageIdx((p) => Math.max(0, p - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [totalPages]);

  return (
    <div ref={stageRef} className="h-full flex flex-col justify-between gap-2 overflow-hidden">
      {/* Header Strip (Ink directly on Teal Desk + Line-Mask Reveal) */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <div className="flex items-center gap-3">
            <div className="overflow-hidden">
              <h1 data-reveal="line" className="rf-v2-title">
                YOUR ROOMS.
              </h1>
            </div>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-[4px] border-[1.5px] border-rf-ink bg-rf-cream text-app-line">
              {projects.length} {projects.length === 1 ? 'PROJECT' : 'PROJECTS'}
            </span>
          </div>
          <div
            data-reveal="hairline"
            className="h-[1.5px] w-full bg-rf-ink mt-1.5"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented<'islands' | 'list'>
            ariaLabel="Project layout view"
            size="sm"
            value={viewMode}
            onChange={(m) => {
              setViewMode(m);
              setPageIdx(0);
            }}
            options={[
              { value: 'islands', label: 'Islands' },
              { value: 'list', label: 'List' },
            ]}
          />

          <Magnetic>
            <Slab
              variant="secondary"
              size="sm"
              data-cursor="OPEN"
              onClick={() => {
                setProjectId('draft-1');
                go('/app/draft-1/editor', 'open-project');
              }}
            >
              Resume draft ({state.projectName})
            </Slab>
          </Magnetic>
        </div>
      </div>

      {/* Main Content Stage (Paged, Zero Page Scroll) */}
      <div
        className="flex-1 min-h-0 flex flex-col justify-center"
        onPointerDown={(e) => {
          dragStartX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (dragStartX.current === null) return;
          const dx = e.clientX - dragStartX.current;
          dragStartX.current = null;
          if (dx < -60) setPageIdx((p) => Math.min(totalPages - 1, p + 1));
          if (dx > 60) setPageIdx((p) => Math.max(0, p - 1));
        }}
      >
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <SheetSkeleton label="Reading projects…" />
            <SheetSkeleton />
            <SheetSkeleton />
          </div>
        ) : viewMode === 'islands' ? (
          /* Arc of Bobbing Mini-Planet Islands */
          <div className="flex flex-col items-center justify-center gap-4">
            <div className="flex flex-wrap items-center justify-center gap-5 sm:gap-7 py-4">
              {visibleIslands.map((slot, idx) => {
                const offsetY = ARC_OFFSETS_Y[idx % ARC_OFFSETS_Y.length];

                if (slot.kind === 'new') {
                  return (
                    <div
                      key={slot.id}
                      data-reveal="row"
                      style={{ marginTop: `${offsetY}px` }}
                      className="flex flex-col items-center gap-2 relative"
                    >
                      <span className="rf-v2-note text-[18px] text-app-line -rotate-3 font-semibold">
                        start here
                      </span>
                      <button
                        type="button"
                        data-cursor="NEW"
                        onClick={() => go('/app/new', 'forward')}
                        className="rf-island-bob group w-[176px] h-[176px] sm:w-[196px] sm:h-[196px] rounded-full border-2 border-rf-ink flex flex-col items-center justify-center gap-1 cursor-pointer transition-all duration-200 hover:rotate-[8deg] hover:scale-[1.03]"
                        style={{
                          backgroundColor: 'var(--rf-sun)',
                          boxShadow: 'var(--rf-shadow-hard)',
                          animationDelay: `${idx * 0.45}s`,
                        }}
                      >
                        <span className="font-display text-[44px] font-bold text-rf-ink leading-none">
                          +
                        </span>
                        <span className="font-slab text-[11px] uppercase tracking-[0.08em] text-rf-ink">
                          New Project
                        </span>
                      </button>
                      <span className="font-slab text-[11px] uppercase tracking-[0.06em] px-2.5 py-0.5 rounded-[4px] border-[1.5px] border-rf-ink bg-rf-cream text-app-line">
                        Upload or Sample
                      </span>
                    </div>
                  );
                }

                const rec = slot.rec;
                const dims = recordToDimensions(rec);
                const openings = recordToOpenings(rec);
                const items = recordToItems(rec);
                const movement = getMovementById(rec.selected_movement_id || 'contemporary');

                return (
                  <div
                    key={rec.id}
                    data-reveal="row"
                    style={{ marginTop: `${offsetY}px` }}
                    className="flex flex-col items-center gap-2 group"
                  >
                    <button
                      type="button"
                      data-cursor="OPEN"
                      onClick={() => handleOpenBackendProject(rec)}
                      className="rf-island-bob relative w-[176px] h-[176px] sm:w-[196px] sm:h-[196px] rounded-full border-2 border-rf-ink p-3 overflow-hidden cursor-pointer transition-all duration-200 group-hover:rotate-[8deg] group-hover:border-[3px]"
                      style={{
                        backgroundColor: 'var(--rf-cream)',
                        boxShadow: 'var(--rf-shadow-hard)',
                        animationDelay: `${idx * 0.55}s`,
                      }}
                    >
                      <div className="w-full h-full rounded-full border-[1.5px] border-rf-ink overflow-hidden bg-rf-white">
                        <RoomMiniPreview
                          dimensions={dims}
                          openings={openings}
                          items={items}
                          accentColor={movement.palette.accent}
                        />
                      </div>
                    </button>

                    <div className="flex flex-col items-center text-center">
                      <span className="font-slab text-[11px] uppercase tracking-[0.06em] px-2.5 py-0.5 rounded-[4px] border-[1.5px] border-rf-ink bg-rf-panel text-app-line max-w-[180px] truncate">
                        {rec.name}
                      </span>
                      <span className="font-mono text-[10px] text-app-line mt-0.5 opacity-80">
                        {dims.widthM.toFixed(1)}×{dims.lengthM.toFixed(1)}m · {movement.name}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Empty helper note right next to New Project island when 0 server projects */}
              {projects.length === 0 && (
                <div
                  data-reveal="clip"
                  className="rf-app-card p-5 max-w-[360px] flex flex-col gap-3"
                >
                  <div className="flex items-start gap-3">
                    <PixelGuide pose="wave" size={50} />
                    <div>
                      <p className="font-display text-[17px] font-bold text-app-line">
                        {healthStatus === 'online' ? 'No saved projects yet' : 'Sample rooms ready'}
                      </p>
                      <p className="font-body text-[13px] text-app-muted mt-0.5">
                        Upload a floor plan or launch a calibrated sample room to begin arranging.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Slab
                      variant="primary"
                      size="sm"
                      data-cursor="OPEN"
                      onClick={() => {
                        loadSamplePreset('nordic-living');
                        go('/app/sample-nordic-living/review', 'forward');
                      }}
                    >
                      Try Nordic sample →
                    </Slab>
                    <Slab variant="secondary" size="sm" onClick={handleSaveCurrentDraftToServer}>
                      Save draft
                    </Slab>
                  </div>
                </div>
              )}
            </div>

            {/* Island Paging Bar */}
            {totalPages > 1 && (
              <div className="flex items-center gap-3">
                <Slab
                  variant="secondary"
                  size="sm"
                  disabled={clampedPage === 0}
                  onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                >
                  ← Prev
                </Slab>
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: totalPages }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Page ${i + 1}`}
                      onClick={() => setPageIdx(i)}
                      className="w-3 h-3 rounded-full border-[1.5px] border-rf-ink cursor-pointer"
                      style={{
                        backgroundColor: i === clampedPage ? 'var(--rf-sun)' : 'var(--rf-cream)',
                      }}
                    />
                  ))}
                </div>
                <Slab
                  variant="secondary"
                  size="sm"
                  disabled={clampedPage >= totalPages - 1}
                  onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                >
                  Next →
                </Slab>
              </div>
            )}
          </div>
        ) : (
          /* Noomo-Style Hairline List View + Floating Pointer-Following Hover Thumbnail */
          <div className="relative rf-app-card p-5 max-w-[980px] w-full mx-auto flex flex-col gap-3">
            {visibleRows.length === 0 ? (
              <div className="py-8 flex items-center justify-between gap-4">
                <PixelGuide pose="wave" caption="No saved server rows yet." />
                <Slab variant="primary" size="sm" onClick={() => go('/app/new', 'forward')}>
                  + New floor plan
                </Slab>
              </div>
            ) : (
              <ul
                className="divide-y divide-rf-sage"
                onMouseLeave={() => setHoveredRow(null)}
              >
                {visibleRows.map((rec) => {
                  const dims = recordToDimensions(rec);
                  const movement = getMovementById(rec.selected_movement_id || 'contemporary');
                  const dimmed = hoveredRow && hoveredRow.id !== rec.id;

                  return (
                    <li
                      key={rec.id}
                      data-reveal="row"
                      onMouseEnter={(e) => {
                        setHoveredRow(rec);
                        setHoverY(e.clientY);
                      }}
                      onMouseMove={(e) => setHoverY(e.clientY)}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3 transition-opacity duration-150"
                      style={{ opacity: dimmed ? 0.55 : 1 }}
                    >
                      <button
                        type="button"
                        data-cursor="OPEN"
                        onClick={() => handleOpenBackendProject(rec)}
                        className="text-left flex items-center gap-3 min-w-0 cursor-pointer"
                      >
                        <span className="font-display text-[17px] font-bold text-app-line hover:underline truncate">
                          {rec.name}
                        </span>
                        <Pill variant="neutral">
                          {dims.widthM.toFixed(1)}×{dims.lengthM.toFixed(1)}m
                        </Pill>
                      </button>

                      <div className="flex items-center gap-2 font-mono text-[11px] text-app-muted">
                        <span>{movement.name}</span>
                        <Slab variant="secondary" size="sm" onClick={() => handleDuplicate(rec)}>
                          Duplicate
                        </Slab>
                        <button
                          type="button"
                          disabled
                          title="DELETE /api/projects/{id} needs backend"
                          className="px-2 py-1 rounded-[4px] border border-dashed border-rf-sage opacity-60 cursor-not-allowed"
                        >
                          Delete · needs backend
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-rf-sage font-mono text-[11px]">
                <span>
                  Page {clampedPage + 1} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Slab
                    variant="secondary"
                    size="sm"
                    disabled={clampedPage === 0}
                    onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                  >
                    ← Prev
                  </Slab>
                  <Slab
                    variant="secondary"
                    size="sm"
                    disabled={clampedPage >= totalPages - 1}
                    onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                  >
                    Next →
                  </Slab>
                </div>
              </div>
            )}

            {/* Floating Hover Thumbnail following pointer Y (0.15s lag feel) */}
            {hoveredRow && (
              <div
                aria-hidden="true"
                className="pointer-events-none hidden lg:block fixed right-16 z-40 w-[190px] h-[140px] rf-app-sheet-white p-2 transition-[top] duration-150 ease-out"
                style={{ top: `${Math.max(96, Math.min(window.innerHeight - 190, hoverY - 70))}px` }}
              >
                <RoomMiniPreview
                  dimensions={recordToDimensions(hoveredRow)}
                  openings={recordToOpenings(hoveredRow)}
                  items={recordToItems(hoveredRow)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Ticker */}
      <div className="shrink-0">
        <MovementTicker />
      </div>
    </div>
  );
};
