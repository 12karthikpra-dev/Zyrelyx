import React, { useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ROOMFIT_CLASSES, type RoomfitClass } from '../../api/types';
import { apiClient } from '../../api/client';
import {
  projectToBackendRecord,
  toBackendItems,
  toBackendOpenings,
} from '../../api/adapters';
import { FurnitureOptionPicker } from '../../components/FurnitureOptionPicker';
import { RoomSwitcherBar } from '../../components/RoomSwitcherBar';
import { Slab } from '../../components/Slab';
import { useProject } from '../../context/ProjectContext';
import {
  getDefaultReferenceFor,
  getReferenceById,
  getReferenceOptionsForItem,
  inferReferenceGroupFromItem,
} from '../../data/furnitureReferences';
import { getCatalogItem } from '../../data/presets';
import type {
  DetectedItem,
  FurnitureCategory,
  FurnitureReferenceGroup,
  FurnitureReferenceOption,
  PlacedFurnitureItem,
} from '../../types/roomfit';
import { useStudioSession } from '../StudioSessionContext';
import { CLASS_META } from '../classMeta';
import { SelectInput, TextInput } from '../components/Field';
import { Pill } from '../components/Pill';
import { Segmented } from '../components/Segmented';
import { Slider } from '../components/Slider';
import { useToast } from '../components/Toast';
import { useStageReveals } from '../motion/reveals';
import { analyzeRoom } from '../../utils/roomAnalyzer';
import { useTransition } from '../motion/TransitionProvider';
import { Magnetic } from '../stage/Magnetic';

type FixTool = 'select' | 'add-box' | 'delete' | 'reclass' | 'scale';

function mapDetectedToClass(it: DetectedItem): RoomfitClass {
  const id = it.catalogId.toLowerCase();
  if (id.includes('bed') || id.includes('daybed')) return 'bed';
  if (id.includes('sofa')) return 'sofa';
  if (id.includes('desk')) return 'desk';
  if (id.includes('table')) return 'table';
  if (id.includes('wardrobe') || id.includes('shelf')) return 'wardrobe';
  return 'chair';
}

function classToCatalog(cls: RoomfitClass): { catalogId: string; category: FurnitureCategory; name: string } {
  switch (cls) {
    case 'bed':
      return { catalogId: 'queen-bed', category: 'Beds', name: 'Bed' };
    case 'sofa':
      return { catalogId: 'sofa-3', category: 'Seating', name: 'Sofa' };
    case 'desk':
      return { catalogId: 'oak-desk', category: 'Tables', name: 'Desk' };
    case 'table':
      return { catalogId: 'coffee-table', category: 'Tables', name: 'Table' };
    case 'wardrobe':
      return { catalogId: 'wardrobe', category: 'Storage', name: 'Wardrobe' };
    default:
      return { catalogId: 'lounge-chair', category: 'Seating', name: 'Chair' };
  }
}

const ROWS_PER_PAGE = 8;

export const Review: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const { id } = useParams<{ id: string }>();
  const {
    state,
    activeRoom,
    selectActiveRoom,
    selectedMovement,
    updateDimensions,
    toggleDetectedItem,
    addCustomDetectedItem,
    updateDetectedItemReference,
    setReviewGeometry,
    setGeneratedLayouts,
    generateLayouts,
  } = useProject();
  const { projectId, setSaveStatus } = useStudioSession();
  const { go } = useTransition();
  const { pushToast } = useToast();

  const activeId = id || projectId;

  const [tool, setTool] = useState<FixTool>('select');
  const [roomViewMode, setRoomViewMode] = useState<'focused' | 'full-plan'>('focused');
  const [activeClass, setActiveClass] = useState<RoomfitClass>('sofa');
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(
    state.detectedItems[0]?.id ?? null,
  );
  const [generating, setGenerating] = useState(false);
  const [schedulePage, setSchedulePage] = useState(0);

  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<FurnitureCategory>('Seating');
  const [customW, setCustomW] = useState(0.9);
  const [customD, setCustomD] = useState(0.8);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'swap' | 'add';
    group: FurnitureReferenceGroup | 'All';
    targetItemId?: string;
    currentReferenceId?: string;
    targetLabel?: string;
  } | null>(null);

  useStageReveals(stageRef, `review-${activeId}`);

  const dims = state.dimensions;
  const pad = 0.45;
  const svgW = Math.max(2, dims.widthM);
  const svgH = Math.max(2, dims.lengthM);

  const selectedItem = useMemo(
    () => state.detectedItems.find((d) => d.id === selectedBoxId) ?? null,
    [state.detectedItems, selectedBoxId],
  );

  const totalSchedulePages = Math.max(1, Math.ceil(state.detectedItems.length / ROWS_PER_PAGE));
  const clampedPage = Math.min(schedulePage, totalSchedulePages - 1);
  const pageItems = state.detectedItems.slice(
    clampedPage * ROWS_PER_PAGE,
    clampedPage * ROWS_PER_PAGE + ROWS_PER_PAGE,
  );

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool !== 'add-box') return;
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / rect.width;
    const normY = (e.clientY - rect.top) / rect.height;
    const rx = Number(Math.max(0.4, Math.min(dims.widthM - 0.4, normX * (svgW + pad * 2) - pad)).toFixed(2));
    const ry = Number(Math.max(0.4, Math.min(dims.lengthM - 0.4, normY * (svgH + pad * 2) - pad)).toFixed(2));

    if (activeClass === 'door' || activeClass === 'window') {
      const wall =
        ry < dims.lengthM * 0.2
          ? 'top'
          : ry > dims.lengthM * 0.8
          ? 'bottom'
          : rx < dims.widthM * 0.2
          ? 'left'
          : 'right';
      const offsetM = Number(
        Math.max(0.2, (wall === 'top' || wall === 'bottom' ? rx : ry) - 0.45).toFixed(2),
      );
      setReviewGeometry({
        openings: [
          ...state.openings,
          {
            id: `${activeClass}-${Date.now()}`,
            kind: activeClass,
            wall,
            offsetM,
            widthM: activeClass === 'door' ? 0.9 : 1.4,
          },
        ],
      });
      pushToast({ title: `Added ${activeClass} on ${wall} wall`, tone: 'good' });
      return;
    }

    const mapped = classToCatalog(activeClass);
    const defRef = getDefaultReferenceFor(mapped.catalogId, selectedMovement.id);
    const nextItem: DetectedItem = {
      id: `box-${Date.now()}`,
      catalogId: mapped.catalogId,
      name: mapped.name,
      category: mapped.category,
      widthM: defRef?.widthM ?? (activeClass === 'bed' ? 1.6 : activeClass === 'sofa' ? 2.0 : 0.9),
      depthM: defRef?.depthM ?? (activeClass === 'bed' ? 2.0 : 0.85),
      heightM: defRef?.heightM ?? 0.85,
      x: rx,
      y: ry,
      rotation: 0,
      included: true,
      confidence: 1,
      referenceId: defRef?.id,
      referenceImageUrl: defRef?.imageUrl,
      referenceGroup: defRef?.group,
      variantTag: defRef?.variantTag,
      customColors: defRef?.finishColors,
    };
    setReviewGeometry({ detectedItems: [...state.detectedItems, nextItem] });
    setSelectedBoxId(nextItem.id);
    pushToast({ title: `Placed ${mapped.name}`, tone: 'good' });
  };

  const handleBoxClick = (e: React.MouseEvent, item: DetectedItem) => {
    e.stopPropagation();
    if (tool === 'delete') {
      setReviewGeometry({
        detectedItems: state.detectedItems.filter((d) => d.id !== item.id),
      });
      if (selectedBoxId === item.id) setSelectedBoxId(null);
      pushToast({ title: `Removed ${item.name}`, tone: 'info' });
      return;
    }

    if (tool === 'reclass') {
      const mapped = classToCatalog(activeClass);
      setReviewGeometry({
        detectedItems: state.detectedItems.map((d) =>
          d.id === item.id
            ? { ...d, catalogId: mapped.catalogId, category: mapped.category, name: mapped.name }
            : d,
        ),
      });
      pushToast({ title: `Reclassified as ${CLASS_META[activeClass].label}`, tone: 'good' });
    }

    setSelectedBoxId(item.id);
  };

  const handleContinueToLayouts = async () => {
    setGenerating(true);
    setSaveStatus('saving');

    const projectPayload = projectToBackendRecord(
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
    apiClient
      .saveProject(projectPayload)
      .then(() => setSaveStatus('saved'))
      .catch(() => setSaveStatus('offline'));

    try {
      const included = state.detectedItems.filter((d) => d.included);
      const genRes = await apiClient.generateLayouts({
        detected_items: toBackendItems(included),
        dimensions: { width: dims.widthM, length: dims.lengthM, height: dims.heightM },
        openings: toBackendOpenings(state.openings, dims),
        movement_bias: selectedMovement.metricBias as Record<string, number> | undefined,
      });

      if (genRes.layouts?.length) {
        const mapped = genRes.layouts.map((l) => ({
          id: l.id,
          name: l.name,
          strategy: l.name,
          description: l.description,
          items: included.map((det, idx) => {
            const match = l.items.find((bi) => bi.id === det.id) ?? l.items[idx];
            const baseCat = classToCatalog(mapDetectedToClass(det));
            const cat = getCatalogItem(det.catalogId || baseCat.catalogId);
            const refOpt = getReferenceById(det.referenceId) ?? getDefaultReferenceFor(cat.id, selectedMovement.id);
            return {
              id: det.id,
              catalogId: det.catalogId || baseCat.catalogId,
              name: det.name,
              category: det.category,
              widthM: det.widthM,
              depthM: det.depthM,
              heightM: det.heightM,
              shape:
                refOpt?.shape ??
                cat.shape ??
                ((match?.variant as PlacedFurnitureItem['shape']) || 'chair'),
              colorRole: (refOpt?.colorRole ?? cat.colorRole) as PlacedFurnitureItem['colorRole'],
              x: match ? Number(match.x) : det.x,
              y: match ? Number(match.y) : det.y,
              rotation: match ? Number(match.rotation) : det.rotation,
              referenceId: det.referenceId ?? refOpt?.id,
              referenceImageUrl: det.referenceImageUrl ?? refOpt?.imageUrl,
              referenceGroup: det.referenceGroup ?? refOpt?.group ?? cat.referenceGroup,
              variantTag: det.variantTag ?? refOpt?.variantTag,
              customColors: det.customColors ?? refOpt?.finishColors,
            };
          }),
          metrics: {
            movement: l.metrics.movement,
            light: l.metrics.light,
            space: l.metrics.space,
            total: l.metrics.total,
            badge: (l.metrics.total >= 88 ? 'Optimal' : l.metrics.total >= 75 ? 'Balanced' : 'Needs space') as 'Optimal' | 'Balanced' | 'Needs space',
          },
        }));
        setGeneratedLayouts(mapped);
      } else {
        generateLayouts();
      }
    } catch {
      generateLayouts();
    } finally {
      setGenerating(false);
      go(`/app/${activeId}/layouts`, 'forward');
    }
  };

  return (
    <div ref={stageRef} className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Header Row on Teal Desk */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1 shrink-0">
        <div>
          <p className="font-slab text-[10px] uppercase tracking-[0.08em] text-app-line opacity-80">
            Step 2 of 5 · Confirm Your Room
          </p>
          <div className="overflow-hidden">
            <h1 data-reveal="line" className="rf-v2-title">
              REVIEW PLAN.
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeRoom && (
            <Pill variant="good" dot>
              Editing: {activeRoom.name} ({dims.widthM.toFixed(1)}×{dims.lengthM.toFixed(1)}m)
            </Pill>
          )}
          <Magnetic>
            <Slab
              variant="primary"
              size="md"
              disabled={generating}
              onClick={handleContinueToLayouts}
            >
              {generating ? 'Preparing…' : 'Generate layouts →'}
            </Slab>
          </Magnetic>
        </div>
      </div>

      {/* Multi-Room Separate Vision & House Builder Switcher */}
      <RoomSwitcherBar compact />

      {/* Two-Sheet Split (65% Plan + 35% Paged Schedule/Dimensions, Zero Scroll) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.85fr_1fr] gap-4">
        {/* Left 65% Blueprint Sheet */}
        <section
          data-reveal="clip"
          className="rf-app-sheet-card p-3.5 flex flex-col gap-2.5 min-h-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-rf-sage shrink-0">
            <Segmented<FixTool>
              ariaLabel="Review canvas tool"
              size="sm"
              value={tool}
              onChange={setTool}
              options={[
                { value: 'select', label: 'Select' },
                { value: 'add-box', label: 'Draw box' },
                { value: 'delete', label: 'Delete' },
                { value: 'reclass', label: 'Change Furniture Type' },
                { value: 'scale', label: 'Set scale' },
              ]}
            />

            {(tool === 'add-box' || tool === 'reclass') && (
              <SelectInput
                aria-label="Active detection class"
                value={activeClass}
                onChange={(e) => setActiveClass(e.target.value as RoomfitClass)}
                className="!min-h-[30px] !py-0.5 !text-[12px] w-[140px]"
              >
                {ROOMFIT_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    [{CLASS_META[c].tag}] {CLASS_META[c].label}
                  </option>
                ))}
              </SelectInput>
            )}

            {state.rooms && state.rooms.length > 1 && (
              <Segmented<'focused' | 'full-plan'>
                ariaLabel="Room Vision Scope"
                size="sm"
                value={roomViewMode}
                onChange={setRoomViewMode}
                options={[
                  { value: 'focused', label: `Focused (${activeRoom?.name ?? 'Room'})` },
                  { value: 'full-plan', label: `Full Plan Map (${state.rooms.length})` },
                ]}
              />
            )}
          </div>

          {activeRoom?.dynamicsNote && (
            <p className="font-mono text-[10.5px] text-rf-forest bg-rf-accent-soft/40 border border-rf-sage px-2 py-1 rounded-[3px] shrink-0">
              {activeRoom.dynamicsNote}
            </p>
          )}

          {tool === 'scale' && (
            <div className="p-2 rounded-[5px] border border-rf-ink bg-rf-cream flex items-center justify-between gap-2 shrink-0">
              <p className="font-mono text-[11px] text-app-line">
                Calibrate using known wall lengths ({dims.widthM.toFixed(1)}×{dims.lengthM.toFixed(1)}m) on the right sheet.
              </p>
              <Slab variant="secondary" size="sm" onClick={() => setTool('select')}>
                Done
              </Slab>
            </div>
          )}

          {/* Graph-paper SVG stage */}
          <div className="flex-1 min-h-0 rounded-[6px] border-[1.5px] border-rf-ink overflow-hidden rf-app-graph-paper flex items-center justify-center p-2">
            {roomViewMode === 'full-plan' && state.rooms && state.rooms.length > 1 ? (
              <svg
                viewBox="0 0 100 72"
                className="w-full h-full max-h-full select-none"
                data-testid="review-full-plan-map"
              >
                {state.planImageUrl && (
                  <image
                    href={state.planImageUrl}
                    x={0}
                    y={0}
                    width={100}
                    height={72}
                    preserveAspectRatio="none"
                    opacity={0.28}
                  />
                )}
                {state.rooms.map((rm, idx) => {
                  const [bx, by, bw, bh] = rm.boundsNorm ?? [
                    (idx % 2) * 0.48 + 0.02,
                    Math.floor(idx / 2) * 0.48 + 0.02,
                    0.46,
                    0.46,
                  ];
                  const isSel = activeRoom?.id === rm.id;
                  const rx = bx * 100;
                  const ry = by * 72;
                  const rw = bw * 100;
                  const rh = bh * 72;
                  return (
                    <g
                      key={rm.id}
                      onClick={() => {
                        selectActiveRoom(rm.id);
                        setRoomViewMode('focused');
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        rx={1}
                        fill={isSel ? 'rgba(22, 101, 52, 0.16)' : 'rgba(255,255,255,0.68)'}
                        stroke={isSel ? '#166534' : '#1E2422'}
                        strokeWidth={isSel ? 1.1 : 0.65}
                      />
                      <text
                        x={rx + rw / 2}
                        y={ry + rh / 2 - 1}
                        textAnchor="middle"
                        fontSize={3.4}
                        fontWeight="bold"
                        fill="#1E2422"
                      >
                        {idx + 1}. {rm.name}
                      </text>
                      <text
                        x={rx + rw / 2}
                        y={ry + rh / 2 + 4.5}
                        textAnchor="middle"
                        fontSize={2.4}
                        fontFamily="monospace"
                        fill="#5E6763"
                      >
                        {rm.dimensions.widthM.toFixed(1)}×{rm.dimensions.lengthM.toFixed(1)}m · Click to isolate
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <svg
                viewBox={`${-pad} ${-pad} ${svgW + pad * 2} ${svgH + pad * 2}`}
                onClick={handleCanvasClick}
                className="w-full h-full max-h-full select-none cursor-crosshair"
              >
                {state.planImageUrl && (() => {
                  const bounds = activeRoom?.boundsNorm;
                  const isCrop =
                    bounds &&
                    (bounds[2] < 0.85 || bounds[3] < 0.85) &&
                    !state.planImageUrl.startsWith('data:image/svg+xml');
                  if (!isCrop || !bounds) {
                    return (
                      <image
                        href={state.planImageUrl}
                        x={0}
                        y={0}
                        width={svgW}
                        height={svgH}
                        preserveAspectRatio="none"
                        opacity={0.28}
                      />
                    );
                  }
                  const [bx, by, bw, bh] = bounds;
                  const safeBw = Math.max(0.15, bw);
                  const safeBh = Math.max(0.15, bh);
                  return (
                    <g>
                      <defs>
                        <clipPath id={`room-crop-${activeRoom.id}`}>
                          <rect x={0} y={0} width={svgW} height={svgH} />
                        </clipPath>
                      </defs>
                      <image
                        href={state.planImageUrl}
                        x={(-bx / safeBw) * svgW}
                        y={(-by / safeBh) * svgH}
                        width={svgW / safeBw}
                        height={svgH / safeBh}
                        preserveAspectRatio="none"
                        opacity={0.32}
                        clipPath={`url(#room-crop-${activeRoom.id})`}
                      />
                    </g>
                  );
                })()}

              <rect
                x={0}
                y={0}
                width={svgW}
                height={svgH}
                fill="color-mix(in srgb, var(--rf-white) 72%, transparent)"
                stroke={CLASS_META.wall.colorVar}
                strokeWidth={0.14}
              />

              <text
                x={svgW / 2}
                y={-0.16}
                textAnchor="middle"
                fontSize={0.22}
                fontFamily="var(--rf-font-mono)"
                fill="var(--rf-ink)"
              >
                {svgW.toFixed(2)} m
              </text>
              <text
                x={-0.18}
                y={svgH / 2}
                textAnchor="middle"
                fontSize={0.22}
                fontFamily="var(--rf-font-mono)"
                fill="var(--rf-ink)"
                transform={`rotate(-90, -0.18, ${svgH / 2})`}
              >
                {svgH.toFixed(2)} m
              </text>

              {state.openings.map((op) => {
                const isHorizontal = op.wall === 'top' || op.wall === 'bottom';
                const x = isHorizontal ? op.offsetM : op.wall === 'left' ? 0 : svgW;
                const y = !isHorizontal ? op.offsetM : op.wall === 'top' ? 0 : svgH;
                const meta = CLASS_META[op.kind];

                return (
                  <g key={op.id}>
                    <rect
                      x={isHorizontal ? x : x - 0.08}
                      y={isHorizontal ? y - 0.08 : y}
                      width={isHorizontal ? op.widthM : 0.16}
                      height={isHorizontal ? 0.16 : op.widthM}
                      fill={meta.colorVar}
                      stroke="var(--rf-ink)"
                      strokeWidth={0.04}
                    />
                    {op.kind === 'window' && (
                      <line
                        x1={x}
                        y1={y}
                        x2={isHorizontal ? x + op.widthM : x}
                        y2={isHorizontal ? y : y + op.widthM}
                        stroke="var(--rf-white)"
                        strokeWidth={0.04}
                      />
                    )}
                  </g>
                );
              })}

              {state.detectedItems.map((it) => {
                const cls = mapDetectedToClass(it);
                const meta = CLASS_META[cls];
                const isSelected = it.id === selectedBoxId;
                const vtag = (it.variantTag ?? '').toLowerCase();
                const isRound = vtag === 'round' || vtag === 'round-marble' || vtag === 'pedestal';
                const isOval = vtag === 'oval' || vtag === 'pedestal-oval' || vtag === 'nested';
                const fillHex = it.customColors?.primary ?? meta.colorVar;
                const accentHex = it.customColors?.accent ?? meta.colorVar;
                const woodHex = it.customColors?.wood ?? 'var(--rf-ink)';
                const hw = it.widthM / 2;
                const hd = it.depthM / 2;

                return (
                  <g
                    key={it.id}
                    transform={`translate(${it.x}, ${it.y}) rotate(${it.rotation})`}
                    onClick={(e) => handleBoxClick(e, it)}
                    className="cursor-pointer"
                    opacity={it.included ? 1 : 0.35}
                  >
                    {isRound || isOval ? (
                      <ellipse
                        cx={0}
                        cy={0}
                        rx={hw}
                        ry={hd}
                        fill={fillHex}
                        fillOpacity={it.customColors ? 0.88 : 0.36}
                        stroke={isSelected ? 'var(--rf-sun-edge)' : woodHex}
                        strokeWidth={isSelected ? 0.09 : 0.055}
                      />
                    ) : (
                      <rect
                        x={-hw}
                        y={-hd}
                        width={it.widthM}
                        height={it.depthM}
                        rx={cls === 'sofa' && vtag === 'curved' ? hd * 0.55 : 0.05}
                        fill={fillHex}
                        fillOpacity={it.customColors ? 0.86 : 0.34}
                        stroke={isSelected ? 'var(--rf-sun-edge)' : woodHex}
                        strokeWidth={isSelected ? 0.09 : 0.055}
                        strokeDasharray={meta.lineStyle === 'dashed' ? '0.14 0.08' : undefined}
                      />
                    )}

                    {/* Architectural silhouette inner cues matching real piece */}
                    {cls === 'sofa' && (
                      <>
                        <rect x={-hw * 0.94} y={-hd * 0.9} width={it.widthM * 0.94} height={it.depthM * 0.24} rx={0.03} fill={accentHex} fillOpacity={0.35} />
                        <rect x={-hw * 0.96} y={-hd * 0.65} width={it.widthM * 0.13} height={it.depthM * 0.78} rx={0.02} fill={woodHex} fillOpacity={0.28} />
                        <rect x={hw * 0.7} y={-hd * 0.65} width={it.widthM * 0.13} height={it.depthM * 0.78} rx={0.02} fill={woodHex} fillOpacity={0.28} />
                      </>
                    )}
                    {cls === 'bed' && (
                      <>
                        <rect x={-hw * 0.95} y={-hd * 0.94} width={it.widthM * 0.95} height={it.depthM * 0.1} fill={woodHex} fillOpacity={0.78} />
                        <rect x={-hw * 0.78} y={-hd * 0.76} width={it.widthM * 0.34} height={it.depthM * 0.18} rx={0.03} fill="#FFFFFF" fillOpacity={0.92} stroke={woodHex} strokeWidth={0.02} />
                        <rect x={hw * 0.1} y={-hd * 0.76} width={it.widthM * 0.34} height={it.depthM * 0.18} rx={0.03} fill="#FFFFFF" fillOpacity={0.92} stroke={woodHex} strokeWidth={0.02} />
                      </>
                    )}
                    {it.catalogId === 'kitchen-island' && (
                      <>
                        <rect x={-hw * 0.65} y={-hd * 0.55} width={it.widthM * 0.25} height={it.depthM * 0.5} rx={0.02} fill="#FFFFFF" fillOpacity={0.75} stroke={woodHex} strokeWidth={0.02} />
                        <rect x={hw * 0.15} y={-hd * 0.55} width={it.widthM * 0.28} height={it.depthM * 0.55} rx={0.02} fill="#1E2422" fillOpacity={0.75} />
                      </>
                    )}

                    {/* High-contrast pill label */}
                    {(() => {
                      const label = it.widthM >= 1.2 ? it.name.slice(0, 13) : meta.tag;
                      const pillW = Math.max(0.46, Math.min(Math.max(it.widthM * 0.92, 1.05), label.length * 0.088 + 0.16));
                      return (
                        <>
                          <rect
                            x={-pillW / 2}
                            y={-0.11}
                            width={pillW}
                            height={0.22}
                            rx={0.04}
                            fill="#FFFFFF"
                            fillOpacity={0.92}
                            stroke="var(--rf-ink)"
                            strokeWidth={0.02}
                          />
                          <text
                            x={0}
                            y={0.04}
                            textAnchor="middle"
                            fontSize={it.widthM < 1.1 ? 0.105 : 0.12}
                            fontWeight="700"
                            fontFamily="var(--rf-font-mono)"
                            fill="var(--rf-ink)"
                          >
                            {label}
                          </text>
                        </>
                      );
                    })()}
                  </g>
                );
              })}
            </svg>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 shrink-0">
            {ROOMFIT_CLASSES.map((c) => (
              <Pill key={c} classTag={c}>
                {CLASS_META[c].label}
              </Pill>
            ))}
          </div>
        </section>

        {/* Right 35% Dimensions + Paged Schedule Sheet (8 rows/page) */}
        <aside
          data-reveal="clip"
          className="rf-app-card p-3.5 flex flex-col justify-between gap-2.5 min-h-0"
        >
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-[15px] font-bold text-app-line">
              Dimensions &amp; Schedule
            </h2>
            <Slider
              id="rev-w"
              label="Width"
              value={dims.widthM}
              min={2.2}
              max={10.5}
              step={0.1}
              unit=" m"
              onChange={(widthM) => updateDimensions({ widthM })}
            />
            <Slider
              id="rev-l"
              label="Length"
              value={dims.lengthM}
              min={2.2}
              max={10.5}
              step={0.1}
              unit=" m"
              onChange={(lengthM) => updateDimensions({ lengthM })}
            />
            {(() => {
              const roomReport = analyzeRoom({
                dimensions: dims,
                openings: state.openings,
                items: state.detectedItems as unknown as PlacedFurnitureItem[],
                roomType: state.roomType,
                sourceKind: state.sourceKind,
              });
              return (
                <div className="rounded-[5px] border border-rf-ink/25 bg-rf-cream/65 px-2.5 py-2 flex flex-col gap-1 text-[10px] font-mono">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-app-line">
                      {roomReport.floorAreaM2} m² ({roomReport.floorAreaSqFt} sq ft) · {roomReport.roomType}
                    </span>
                    <div className="flex items-center gap-1">
                      <label htmlFor="rev-budget" className="text-app-muted">Budget ₹</label>
                      <input
                        id="rev-budget"
                        type="number"
                        min={5000}
                        step={5000}
                        value={dims.budgetInr ?? ''}
                        placeholder="Any"
                        onChange={(e) =>
                          updateDimensions({
                            budgetInr: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        className="w-20 px-1.5 py-0.5 rounded-[4px] border border-rf-ink/35 bg-rf-white text-[10px] font-mono"
                      />
                    </div>
                  </div>
                  {roomReport.requiresDimensionConfirmation && (
                    <div className="flex items-center justify-between gap-2 text-amber-900 bg-amber-100/80 border border-amber-500/40 rounded px-2 py-1">
                      <span className="leading-tight">
                        Confirm measured length/width above before generating final layouts.
                      </span>
                      <button
                        type="button"
                        onClick={() => updateDimensions({ dimensionsConfirmed: true, uncalibratedSource: false })}
                        className="px-1.5 py-0.5 rounded bg-rf-ink text-rf-cream font-bold shrink-0 cursor-pointer"
                      >
                        Confirm
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
            {selectedItem && (
              <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-rf-sage">
                <span className="truncate font-bold">{selectedItem.name}</span>
                <button
                  type="button"
                  onClick={() => toggleDetectedItem(selectedItem.id)}
                  className="underline cursor-pointer"
                >
                  {selectedItem.included ? 'Exclude' : 'Include'}
                </button>
              </div>
            )}
          </div>

          {/* Paged 8-Row Item Table */}
          <div className="flex-1 min-h-0 flex flex-col gap-1.5">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase text-app-muted">
              <span>
                Detected ({state.detectedItems.filter((i) => i.included).length}/{state.detectedItems.length})
              </span>
              {totalSchedulePages > 1 && (
                <span>
                  Pg {clampedPage + 1}/{totalSchedulePages}
                </span>
              )}
            </div>

            <div className="divide-y divide-rf-sage border-[1.5px] border-rf-ink rounded-[5px] bg-rf-white">
              {pageItems.map((it) => {
                const cls = mapDetectedToClass(it);
                const optsCount = getReferenceOptionsForItem({
                  referenceGroup: it.referenceGroup,
                  catalogId: it.catalogId,
                  name: it.name,
                }).length;
                return (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-1.5 px-2 py-1.5 hover:bg-rf-cream"
                  >
                    <label className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={it.included}
                        onChange={() => toggleDetectedItem(it.id)}
                        className="accent-rf-forest cursor-pointer shrink-0"
                      />
                      {it.referenceImageUrl ? (
                        <img
                          src={it.referenceImageUrl}
                          alt={it.name}
                          className="w-6 h-6 rounded-[3px] object-cover border border-rf-ink/50 shrink-0"
                        />
                      ) : (
                        <span
                          className="px-1 rounded-[2px] font-mono text-[9px] font-bold text-rf-white shrink-0"
                          style={{ backgroundColor: CLASS_META[cls].colorVar }}
                        >
                          {CLASS_META[cls].tag}
                        </span>
                      )}
                      <span className="font-body text-[11.5px] text-app-line truncate">
                        {it.name}
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {optsCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPickerState({
                              open: true,
                              mode: 'swap',
                              group: inferReferenceGroupFromItem({
                                referenceGroup: it.referenceGroup,
                                catalogId: it.catalogId,
                                name: it.name,
                              }),
                              targetItemId: it.id,
                              currentReferenceId: it.referenceId,
                              targetLabel: it.name,
                            })
                          }
                          className="px-1.5 py-0.5 rounded-[3px] border border-rf-ink bg-rf-sun/80 hover:bg-rf-sun font-mono text-[9px] font-bold text-rf-ink cursor-pointer"
                        >
                          {optsCount} looks ▾
                        </button>
                      )}
                      <span className="font-mono text-[9.5px] text-app-muted tabular-nums">
                        {it.widthM.toFixed(1)}×{it.depthM.toFixed(1)}m
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalSchedulePages > 1 && (
              <div className="flex justify-end gap-1.5">
                <Slab
                  variant="secondary"
                  size="sm"
                  disabled={clampedPage === 0}
                  onClick={() => setSchedulePage((p) => Math.max(0, p - 1))}
                >
                  ←
                </Slab>
                <Slab
                  variant="secondary"
                  size="sm"
                  disabled={clampedPage >= totalPagesSafe(totalSchedulePages)}
                  onClick={() => setSchedulePage((p) => Math.min(totalSchedulePages - 1, p + 1))}
                >
                  →
                </Slab>
              </div>
            )}
          </div>

          {/* Inline Add Missing Item */}
          <form
            className="pt-2 border-t border-rf-sage flex flex-col gap-1.5 shrink-0"
            onSubmit={(e) => {
              e.preventDefault();
              if (!customName.trim()) return;
              addCustomDetectedItem({
                name: customName.trim(),
                category: customCategory,
                widthM: customW,
                depthM: customD,
                heightM: 0.8,
              });
              setCustomName('');
            }}
          >
            <div className="grid grid-cols-[1fr_92px] gap-1.5">
              <TextInput
                placeholder="Missing item…"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                aria-label="Custom item name"
                className="!min-h-[32px] !text-[12px]"
              />
              <SelectInput
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value as FurnitureCategory)}
                aria-label="Custom item category"
                className="!min-h-[32px] !text-[12px]"
              >
                <option value="Seating">Seating</option>
                <option value="Tables">Tables</option>
                <option value="Beds">Beds</option>
                <option value="Storage">Storage</option>
                <option value="Decor">Decor</option>
              </SelectInput>
            </div>
            <div className="grid grid-cols-3 gap-1.5 items-center">
              <TextInput
                type="number"
                step={0.1}
                min={0.3}
                max={4}
                value={customW}
                onChange={(e) => setCustomW(parseFloat(e.target.value) || 0.8)}
                aria-label="Width in meters"
                className="!min-h-[32px] !text-[12px]"
              />
              <TextInput
                type="number"
                step={0.1}
                min={0.3}
                max={4}
                value={customD}
                onChange={(e) => setCustomD(parseFloat(e.target.value) || 0.8)}
                aria-label="Depth in meters"
                className="!min-h-[32px] !text-[12px]"
              />
              <Slab variant="secondary" size="sm" type="submit">
                + Add
              </Slab>
            </div>
            <button
              type="button"
              onClick={() =>
                setPickerState({
                  open: true,
                  mode: 'add',
                  group: 'All',
                })
              }
              className="w-full py-1 rounded-[4px] border border-rf-ink bg-rf-sun/85 hover:bg-rf-sun font-mono text-[10px] font-bold text-rf-ink cursor-pointer"
            >
              + Add from 75 Photo References (Sofa, Vanity, Kitchen, Bed…)
            </button>
          </form>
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
            updateDetectedItemReference(pickerState.targetItemId, opt);
          } else {
            addCustomDetectedItem({
              name: opt.name,
              category: opt.category,
              widthM: opt.widthM,
              depthM: opt.depthM,
              heightM: opt.heightM,
              catalogId: opt.catalogId,
              referenceId: opt.id,
              referenceImageUrl: opt.imageUrl,
              referenceGroup: opt.group,
              variantTag: opt.variantTag,
              customColors: opt.finishColors,
            });
          }
        }}
      />
    </div>
  );
};

function totalPagesSafe(total: number) {
  return total - 1;
}
