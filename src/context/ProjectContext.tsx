import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { buildRoomZoneFromData, extractedRegionsToRoomZones } from '../api/adapters';
import { apiClient } from '../api/client';
import type { ExtractedRoomRegion, GenerationMetadata, RedesignProposal } from '../api/types';
import {
  getDefaultReferenceFor,
  inferReferenceGroupStrict,
} from '../data/furnitureReferences';
import { getMovementById } from '../data/movements';
import {
  buildPresetLayouts,
  createMultiRoomSampleZones,
  getCatalogItem,
  SAMPLE_PRESETS,
} from '../data/presets';
import type {
  AISuggestion,
  DesignMovement,
  DetectedItem,
  FloorFinish,
  FurnitureCategory,
  FurnitureCustomColors,
  FurnitureReferenceGroup,
  FurnitureReferenceOption,
  LayoutMetrics,
  LayoutOption,
  OverlaySettings,
  PlacedFurnitureItem,
  ProjectState,
  RoomDimensions,
  RoomOpening,
  RoomType,
  RoomZone,
  ThemeIntensity,
} from '../types/roomfit';
import { rethemeItemsToMovement } from '../utils/aestheticMatcher';
import { applyRedesignPatchToItems, requestHybridRedesignProposal } from '../utils/aiRedesign';
import {
  buildRoomPolygon,
  clampItemsToReshapedRoom,
  clampOpeningsToDimensions,
} from '../utils/roomShape';
import { DEFAULT_OVERLAYS, STORAGE_KEY } from '../utils/constants';
import { inferRoomTypeFromDetections } from '../utils/houseBuilder';
import {
  computeLayoutMetrics,
  generateAISuggestions,
} from '../utils/scoring';
import { generateArchitecturalLayouts, solveAutoArrangeLayout } from '../utils/layoutSolver';
import {
  interpretStyleRequirement,
  type RequirementMatchResult,
} from '../utils/styleIntelligence';

interface EditorHistory {
  past: PlacedFurnitureItem[][];
  future: PlacedFurnitureItem[][];
}

interface ProjectContextValue {
  state: ProjectState;
  activeRoom: RoomZone | null;
  selectedMovement: DesignMovement;
  liveMetrics: LayoutMetrics;
  aiSuggestions: AISuggestion[];
  canUndo: boolean;
  canRedo: boolean;
  isGeneratingLayouts: boolean;
  generationError: string | null;
  lastGenerationMeta: GenerationMetadata | null;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  loadSamplePreset: (sampleId: string) => void;
  uploadCustomPlan: (
    fileName: string,
    dataUrl: string,
    extracted?: {
      dimensions?: RoomDimensions;
      openings?: RoomOpening[];
      detectedItems?: DetectedItem[];
      recommendedMovementId?: string;
      rooms?: ExtractedRoomRegion[];
      dynamicsNote?: string;
    },
  ) => void;
  appendUploadedRoomToHouse: (params: {
    fileName: string;
    dataUrl: string;
    dimensions?: RoomDimensions;
    openings?: RoomOpening[];
    detectedItems?: DetectedItem[];
    recommendedMovementId?: string;
    rooms?: ExtractedRoomRegion[];
    roomName?: string;
    roomType?: RoomType;
    dynamicsNote?: string;
  }) => void;
  selectActiveRoom: (roomId: string) => void;
  addRoomZone: (params: {
    name: string;
    roomType: RoomType;
    widthM?: number;
    lengthM?: number;
    movementId?: string;
  }) => void;
  renameRoomZone: (roomId: string, name: string, roomType?: RoomType) => void;
  deleteRoomZone: (roomId: string) => void;
  splitActiveRoomIntoSubRooms: (count?: 2 | 3) => void;
  updateDimensions: (dims: Partial<RoomDimensions>) => void;
  reshapeActiveRoom: (next: {
    widthM?: number;
    lengthM?: number;
    heightM?: number;
    shapePreset?: RoomDimensions['shapePreset'];
  }) => void;
  toggleDetectedItem: (id: string) => void;
  addCustomDetectedItem: (item: {
    name: string;
    category: FurnitureCategory;
    widthM: number;
    depthM: number;
    heightM: number;
    catalogId?: string;
    referenceId?: string;
    referenceImageUrl?: string;
    referenceGroup?: FurnitureReferenceGroup;
    variantTag?: string;
    customColors?: FurnitureCustomColors;
  }) => void;
  updateDetectedItemReference: (id: string, refOpt: FurnitureReferenceOption) => void;
  generateLayouts: () => void;
  selectLayout: (layoutId: string) => void;
  selectMovement: (movementId: string) => void;
  applyDesignRequirement: (requirement: string) => RequirementMatchResult;
  setThemeIntensity: (intensity: ThemeIntensity | undefined) => void;
  toggleOverlay: (key: keyof OverlaySettings) => void;
  addFurnitureToEditor: (
    catalogId: string,
    x?: number,
    y?: number,
    refOpt?: FurnitureReferenceOption,
  ) => string;
  swapEditorItemReference: (itemId: string, refOpt: FurnitureReferenceOption) => void;
  replaceGroupReferenceAcrossLayouts: (
    group: FurnitureReferenceGroup,
    refOpt: FurnitureReferenceOption,
  ) => void;
  updateEditorItems: (items: PlacedFurnitureItem[], commitHistory?: boolean) => void;
  rotateEditorItem: (id: string, deltaDeg: number) => void;
  toggleLockEditorItem: (id: string) => void;
  setTimeOfDayHours: (hours: number) => void;
  setWallColorOverride: (hex?: string) => void;
  setFloorFinishOverride: (finish?: FloorFinish) => void;
  setRoomFinishMeta: (patch: {
    wallFinish?: string;
    ceilingFinish?: string;
    curtainStyle?: string;
    artworkStyle?: string;
    carpetStyle?: string;
  }) => void;
  requestRedesignProposal: (instruction?: string) => Promise<RedesignProposal>;
  applyRedesignProposal: (proposal: RedesignProposal) => void;
  deleteEditorItem: (id: string) => void;
  applyAISuggestion: (suggestionId: string) => void;
  dismissAISuggestion: (suggestionId: string) => void;
  reoptimizeEditor: () => void;
  undo: () => void;
  redo: () => void;
  unlockStep: (stepIndex: number) => void;
  resetProject: () => void;
  renameProject: (name: string) => void;
  setReviewGeometry: (patch: {
    dimensions?: RoomDimensions;
    openings?: RoomOpening[];
    detectedItems?: DetectedItem[];
    planImageUrl?: string;
    sourceKind?: 'sample' | 'upload';
    projectName?: string;
  }) => void;
  setGeneratedLayouts: (layouts: LayoutOption[]) => void;
  hydrateProjectState: (patch: Partial<ProjectState>) => void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

function detectedToPlaced(det: DetectedItem[], styleId?: string): PlacedFurnitureItem[] {
  return det
    .filter((d) => d.included)
    .map((d) => {
      const cat = getCatalogItem(d.catalogId);
      const defRef = d.referenceId ? undefined : getDefaultReferenceFor(d.catalogId || d.name, styleId);
      return {
        id: d.id,
        catalogId: d.catalogId,
        name: d.name,
        category: d.category,
        widthM: d.widthM,
        depthM: d.depthM,
        heightM: d.heightM,
        shape: defRef?.shape ?? cat.shape,
        colorRole: cat.colorRole,
        x: d.x,
        y: d.y,
        rotation: d.rotation,
        referenceId: d.referenceId ?? defRef?.id ?? cat.defaultReferenceId,
        referenceImageUrl: d.referenceImageUrl ?? defRef?.imageUrl ?? cat.referenceImageUrl,
        referenceGroup:
          d.referenceGroup ??
          defRef?.group ??
          cat.referenceGroup ??
          inferReferenceGroupStrict({ shape: cat.shape, catalogId: d.catalogId, name: d.name }) ??
          undefined,
        variantTag: d.variantTag ?? defRef?.variantTag ?? cat.variantTag,
        customColors: d.customColors ?? defRef?.finishColors,
      };
    });
}

export function createBlueprintPlaceholderSvg(label: string, dims: RoomDimensions): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420" width="600" height="420">
    <rect width="600" height="420" fill="#FAF7F2"/>
    <g stroke="#E9E3D6" stroke-width="1">
      <path d="M0 60H600M0 120H600M0 180H600M0 240H600M0 300H600M0 360H600"/>
      <path d="M60 0V420M120 0V420M180 0V420M240 0V420M300 0V420M360 0V420M420 0V420M480 0V420M540 0V420"/>
    </g>
    <rect x="90" y="70" width="420" height="280" fill="#FFFFFF" stroke="#1E2422" stroke-width="4"/>
    <text x="300" y="205" text-anchor="middle" font-family="monospace" font-size="16" fill="#1E2422">${label.replace(/[<>&]/g, '')}</text>
    <text x="300" y="232" text-anchor="middle" font-family="monospace" font-size="13" fill="#5E6763">${dims.widthM.toFixed(1)}m × ${dims.lengthM.toFixed(1)}m</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function createInitialState(sampleId = 'nordic-living'): ProjectState {
  const multiZones = createMultiRoomSampleZones(sampleId, getMovementById);
  const preset = SAMPLE_PRESETS.find((p) => p.id === sampleId) ?? SAMPLE_PRESETS[0];

  if (multiZones && multiZones.length > 0) {
    const first = multiZones[0];
    return {
      projectName: preset.name,
      sourceKind: 'sample',
      sampleId: preset.id,
      planImageUrl: createBlueprintPlaceholderSvg(preset.name, first.dimensions),
      dimensions: { ...first.dimensions },
      openings: first.openings.map((o) => ({ ...o })),
      detectedItems: first.detectedItems,
      layouts: first.layouts,
      selectedLayoutId: first.selectedLayoutId,
      selectedMovementId: first.selectedMovementId,
      editorItems: first.editorItems.map((i) => ({ ...i })),
      appliedSuggestions: [],
      rooms: multiZones,
      activeRoomId: first.id,
      maxStepIndex: 1,
      savedAt: new Date().toISOString(),
      overlays: { ...DEFAULT_OVERLAYS },
    };
  }

  const movement = getMovementById(preset.defaultMovementId);
  const placed = detectedToPlaced(preset.detectedItems, movement.id);
  const layouts = buildPresetLayouts(placed, preset.dimensions, preset.openings, movement.metricBias, movement);
  const firstLayout = layouts[0];
  const hydratedDetected = preset.detectedItems.map((d) => {
    const defRef = getDefaultReferenceFor(d.catalogId || d.name, movement.id);
    return {
      ...d,
      referenceId: d.referenceId ?? defRef?.id,
      referenceImageUrl: d.referenceImageUrl ?? defRef?.imageUrl,
      referenceGroup: d.referenceGroup ?? defRef?.group,
      variantTag: d.variantTag ?? defRef?.variantTag,
      customColors: d.customColors ?? defRef?.finishColors,
    };
  });
  const inferred = inferRoomTypeFromDetections(hydratedDetected, preset.name);
  const initialZone: RoomZone = {
    id: `room-${preset.id}-1`,
    name: inferred.defaultName,
    roomType: inferred.roomType,
    boundsNorm: [0.05, 0.05, 0.9, 0.9],
    dimensions: { ...preset.dimensions },
    openings: preset.openings.map((o) => ({ ...o })),
    detectedItems: hydratedDetected,
    layouts,
    selectedLayoutId: firstLayout.id,
    selectedMovementId: preset.defaultMovementId,
    editorItems: firstLayout.items.map((i) => ({ ...i })),
    appliedSuggestions: [],
  };

  return {
    projectName: preset.name,
    sourceKind: 'sample',
    sampleId: preset.id,
    planImageUrl: createBlueprintPlaceholderSvg(preset.name, preset.dimensions),
    dimensions: { ...preset.dimensions },
    openings: preset.openings.map((o) => ({ ...o })),
    detectedItems: hydratedDetected,
    layouts,
    selectedLayoutId: firstLayout.id,
    selectedMovementId: preset.defaultMovementId,
    editorItems: firstLayout.items.map((i) => ({ ...i })),
    appliedSuggestions: [],
    rooms: [initialZone],
    activeRoomId: initialZone.id,
    maxStepIndex: 1,
    savedAt: new Date().toISOString(),
    overlays: { ...DEFAULT_OVERLAYS },
  };
}

function loadSavedState(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<ProjectState>;
    if (!parsed || !parsed.dimensions || !Array.isArray(parsed.editorItems)) {
      return createInitialState();
    }
    const base = createInitialState(parsed.sampleId || 'nordic-living');
    const styleId = parsed.selectedMovementId || base.selectedMovementId;
    const hydrateItemRef = <T extends { catalogId: string; name: string; referenceId?: string; referenceImageUrl?: string; referenceGroup?: FurnitureReferenceGroup; variantTag?: string; customColors?: FurnitureCustomColors }>(it: T, roomStyle = styleId): T => {
      if (it.referenceImageUrl) return it;
      const defRef = getDefaultReferenceFor(it.catalogId || it.name, roomStyle);
      if (!defRef) return it;
      return {
        ...it,
        referenceId: it.referenceId ?? defRef.id,
        referenceImageUrl: defRef.imageUrl,
        referenceGroup: it.referenceGroup ?? defRef.group,
        variantTag: it.variantTag ?? defRef.variantTag,
        customColors: it.customColors ?? defRef.finishColors,
      };
    };

    const detected = (parsed.detectedItems ?? base.detectedItems).map((d) => hydrateItemRef(d));
    const editor = (parsed.editorItems ?? base.editorItems).map((d) => hydrateItemRef(d));
    const mv = getMovementById(styleId);
    const hasStaleLayouts = (list?: LayoutOption[]) =>
      !list ||
      list.length === 0 ||
      list.some((l) => l.estimatedBudgetInr === undefined || ['open-flow', 'cozy-corner', 'daylight-first', 'social-hub'].includes(l.id));
    const layouts = hasStaleLayouts(parsed.layouts)
      ? generateArchitecturalLayouts(editor, parsed.dimensions, parsed.openings ?? base.openings, mv.metricBias, mv, {
          roomType: parsed.roomType,
          wallColorOverride: parsed.wallColorOverride,
          floorFinishOverride: parsed.floorFinishOverride,
        })
      : (parsed.layouts ?? base.layouts).map((l) => ({
          ...l,
          items: l.items.map((d) => hydrateItemRef(d)),
        }));

    let rooms: RoomZone[];
    let activeRoomId: string;
    if (Array.isArray(parsed.rooms) && parsed.rooms.length > 0) {
      rooms = parsed.rooms.map((r) => {
        const rMv = getMovementById(r.selectedMovementId || styleId);
        const rEditor = (r.editorItems ?? []).map((d) => hydrateItemRef(d, r.selectedMovementId));
        return {
          ...r,
          detectedItems: (r.detectedItems ?? []).map((d) => hydrateItemRef(d, r.selectedMovementId)),
          editorItems: rEditor,
          layouts: hasStaleLayouts(r.layouts)
            ? generateArchitecturalLayouts(rEditor, r.dimensions, r.openings, rMv.metricBias, rMv, {
                roomType: r.roomType,
                wallColorOverride: r.wallColorOverride,
                floorFinishOverride: r.floorFinishOverride,
              })
            : (r.layouts ?? []).map((l) => ({
                ...l,
                items: l.items.map((d) => hydrateItemRef(d, r.selectedMovementId)),
              })),
        };
      });
      activeRoomId = rooms.some((r) => r.id === parsed.activeRoomId)
        ? (parsed.activeRoomId as string)
        : rooms[0].id;
    } else {
      const inferred = inferRoomTypeFromDetections(detected, parsed.projectName || base.projectName);
      activeRoomId = `room-migrated-1`;
      rooms = [
        {
          id: activeRoomId,
          name: inferred.defaultName,
          roomType: inferred.roomType,
          boundsNorm: [0.05, 0.05, 0.9, 0.9],
          dimensions: parsed.dimensions,
          openings: parsed.openings ?? base.openings,
          detectedItems: detected,
          layouts,
          selectedLayoutId: parsed.selectedLayoutId ?? layouts[0]?.id ?? 'daylight-first',
          selectedMovementId: styleId,
          editorItems: editor,
          appliedSuggestions: parsed.appliedSuggestions ?? [],
        },
      ];
    }

    return {
      ...base,
      ...parsed,
      detectedItems: detected,
      editorItems: editor,
      layouts,
      rooms,
      activeRoomId,
      overlays: {
        ...DEFAULT_OVERLAYS,
        ...(parsed.overlays ?? {}),
      },
    };
  } catch {
    return createInitialState();
  }
}

function syncActiveRoomSnapshot(prev: ProjectState, next: ProjectState): ProjectState {
  if (!next.rooms || next.rooms.length === 0) return next;
  if (next.rooms !== prev.rooms || next.activeRoomId !== prev.activeRoomId) {
    return next;
  }
  const activeId = next.activeRoomId || next.rooms[0].id;
  return {
    ...next,
    activeRoomId: activeId,
    rooms: next.rooms.map((r) =>
      r.id === activeId
        ? {
            ...r,
            dimensions: next.dimensions,
            openings: next.openings,
            detectedItems: next.detectedItems,
            layouts: next.layouts,
            selectedLayoutId: next.selectedLayoutId,
            selectedMovementId: next.selectedMovementId,
            editorItems: next.editorItems,
            appliedSuggestions: next.appliedSuggestions,
            wallFinish: next.wallFinish,
            ceilingFinish: next.ceilingFinish,
            curtainStyle: next.curtainStyle,
            artworkStyle: next.artworkStyle,
            carpetStyle: next.carpetStyle,
            wallColorOverride: next.wallColorOverride,
            floorFinishOverride: next.floorFinishOverride,
          }
        : r
    ),
  };
}

function createStarterDetectedForRoomType(roomType: RoomType, movementId: string): DetectedItem[] {
  const templates: Record<RoomType, Array<{ catalogId: string; x: number; y: number }>> = {
    living: [
      { catalogId: 'sofa-3', x: 2.5, y: 1.3 },
      { catalogId: 'coffee-table', x: 2.5, y: 2.35 },
      { catalogId: 'lounge-chair', x: 4.1, y: 2.0 },
      { catalogId: 'floor-plant', x: 0.7, y: 0.8 },
    ],
    bedroom: [
      { catalogId: 'queen-bed', x: 2.2, y: 1.55 },
      { catalogId: 'side-table', x: 3.35, y: 0.9 },
      { catalogId: 'wardrobe', x: 0.95, y: 3.35 },
      { catalogId: 'vanity-table', x: 3.25, y: 3.35 },
    ],
    kitchen: [
      { catalogId: 'kitchen-island', x: 1.9, y: 1.2 },
      { catalogId: 'dining-table', x: 3.0, y: 2.85 },
      { catalogId: 'dining-chair', x: 2.1, y: 2.85 },
    ],
    dining: [
      { catalogId: 'dining-table', x: 2.5, y: 2.0 },
      { catalogId: 'dining-chair', x: 1.55, y: 2.0 },
      { catalogId: 'dining-chair', x: 3.45, y: 2.0 },
      { catalogId: 'bookshelf', x: 0.65, y: 0.75 },
    ],
    study: [
      { catalogId: 'oak-desk', x: 2.2, y: 1.25 },
      { catalogId: 'dining-chair', x: 2.2, y: 2.05 },
      { catalogId: 'bookshelf', x: 0.75, y: 3.1 },
      { catalogId: 'floor-lamp', x: 3.6, y: 0.85 },
    ],
    'vanity-dressing': [
      { catalogId: 'vanity-table', x: 2.1, y: 1.0 },
      { catalogId: 'wardrobe', x: 1.0, y: 2.95 },
      { catalogId: 'dining-chair', x: 2.1, y: 1.75 },
    ],
    studio: [
      { catalogId: 'single-daybed', x: 1.35, y: 1.4 },
      { catalogId: 'oak-desk', x: 3.6, y: 1.25 },
      { catalogId: 'coffee-table', x: 2.5, y: 2.75 },
    ],
  };

  return (templates[roomType] ?? templates.living).map((spec, idx) => {
    const cat = getCatalogItem(spec.catalogId);
    const defRef = getDefaultReferenceFor(cat.id, movementId);
    return {
      id: `room-item-${Date.now()}-${idx}`,
      catalogId: cat.id,
      name: cat.name,
      category: cat.category,
      widthM: cat.widthM,
      depthM: cat.depthM,
      heightM: cat.heightM,
      x: spec.x,
      y: spec.y,
      rotation: 0,
      included: true,
      confidence: 0.94,
      referenceId: defRef?.id ?? cat.defaultReferenceId,
      referenceImageUrl: defRef?.imageUrl ?? cat.referenceImageUrl,
      referenceGroup: defRef?.group ?? cat.referenceGroup,
      variantTag: defRef?.variantTag ?? cat.variantTag,
      customColors: defRef?.finishColors,
    };
  });
}

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const [state, rawSetState] = useState<ProjectState>(() => loadSavedState());
  const setState = useCallback((updater: React.SetStateAction<ProjectState>) => {
    rawSetState((prev) => {
      const nextRaw = typeof updater === 'function' ? updater(prev) : updater;
      return syncActiveRoomSnapshot(prev, nextRaw);
    });
  }, []);
  const [history, setHistory] = useState<EditorHistory>({ past: [], future: [] });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isGeneratingLayouts, setIsGeneratingLayouts] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [lastGenerationMeta, setLastGenerationMeta] = useState<GenerationMetadata | null>(null);
  const genRequestIdRef = useRef(0);
  const genAbortRef = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const activeRoom = useMemo(() => {
    if (!state.rooms || state.rooms.length === 0) return null;
    return state.rooms.find((r) => r.id === state.activeRoomId) ?? state.rooms[0];
  }, [state.rooms, state.activeRoomId]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors on large custom uploads
    }
  }, [state]);

  const selectedMovement = useMemo(
    () => getMovementById(state.selectedMovementId),
    [state.selectedMovementId]
  );

  const liveMetrics = useMemo(
    () =>
      computeLayoutMetrics(
        state.editorItems,
        state.dimensions,
        state.openings,
        selectedMovement.metricBias,
        selectedMovement,
        {
          wallColorOverride: state.wallColorOverride,
          floorFinishOverride: state.floorFinishOverride,
          roomType: activeRoom?.roomType ?? state.roomType,
        },
      ),
    [
      state.editorItems,
      state.dimensions,
      state.openings,
      selectedMovement,
      state.wallColorOverride,
      state.floorFinishOverride,
      activeRoom?.roomType,
      state.roomType,
    ]
  );

  const aiSuggestions = useMemo(
    () =>
      generateAISuggestions(
        state.editorItems,
        state.dimensions,
        state.openings,
        selectedMovement
      ).filter((s) => !state.appliedSuggestions.includes(`dismiss:${s.id}`)),
    [selectedMovement, state.editorItems, state.dimensions, state.openings, state.appliedSuggestions]
  );

  const pushHistory = useCallback((prevItems: PlacedFurnitureItem[]) => {
    setHistory((h) => ({
      past: [...h.past.slice(-24), prevItems.map((i) => ({ ...i }))],
      future: [],
    }));
  }, []);

  const loadSamplePreset = useCallback(
    (sampleId: string) => {
      const next = createInitialState(sampleId);
      next.maxStepIndex = 4;
      setState(next);
      setHistory({ past: [], future: [] });
      showToast(`Loaded ${next.projectName}`);
    },
    [showToast]
  );

  const uploadCustomPlan = useCallback(
    (
      fileName: string,
      dataUrl: string,
      extracted?: {
        dimensions?: RoomDimensions;
        openings?: RoomOpening[];
        detectedItems?: DetectedItem[];
        recommendedMovementId?: string;
        rooms?: ExtractedRoomRegion[];
        dynamicsNote?: string;
      },
    ) => {
      const movementId = extracted?.recommendedMovementId || state.selectedMovementId;
      if (extracted?.rooms && extracted.rooms.length > 0) {
        const zones = extractedRegionsToRoomZones(
          {
            rooms: extracted.rooms,
            recommended_movement_id: movementId,
          },
          movementId,
          fileName
        );
        const first = zones[0];
        setState((prev) => ({
          ...prev,
          projectName: fileName.replace(/\.[^/.]+$/, '') || 'Multi-Room Floor Plan',
          sourceKind: 'upload',
          sampleId: '',
          planImageUrl: dataUrl,
          dimensions: { ...first.dimensions },
          openings: first.openings.map((o) => ({ ...o })),
          detectedItems: first.detectedItems,
          selectedMovementId: first.selectedMovementId,
          layouts: first.layouts,
          selectedLayoutId: first.selectedLayoutId,
          editorItems: first.editorItems.map((i) => ({ ...i })),
          appliedSuggestions: [],
          rooms: zones,
          activeRoomId: first.id,
          maxStepIndex: Math.max(prev.maxStepIndex, 2),
          savedAt: new Date().toISOString(),
        }));
        setHistory({ past: [], future: [] });
        showToast(
          `Imported ${fileName} · split into ${zones.length} separate room${zones.length === 1 ? '' : 's'}`
        );
        return;
      }

      const fallback = SAMPLE_PRESETS[0];
      const nextDims = extracted?.dimensions ?? { ...fallback.dimensions };
      const nextOpenings = extracted?.openings ?? fallback.openings.map((o) => ({ ...o }));
      const nextDetected = extracted?.detectedItems ?? [];
      const movement = getMovementById(movementId);
      const hydratedDetected = nextDetected.map((d) => {
        const defRef = d.referenceId ? undefined : getDefaultReferenceFor(d.catalogId || d.name, movement.id);
        return {
          ...d,
          referenceId: d.referenceId ?? defRef?.id,
          referenceImageUrl: d.referenceImageUrl ?? defRef?.imageUrl,
          referenceGroup: d.referenceGroup ?? defRef?.group,
          variantTag: d.variantTag ?? defRef?.variantTag,
          customColors: d.customColors ?? defRef?.finishColors,
        };
      });
      const placed = detectedToPlaced(hydratedDetected, movement.id);
      const layouts = buildPresetLayouts(placed, nextDims, nextOpenings, movement.metricBias, movement);
      const inferred = inferRoomTypeFromDetections(hydratedDetected, fileName);
      const zone: RoomZone = {
        id: `room-upload-${Date.now()}`,
        name: inferred.defaultName,
        roomType: inferred.roomType,
        boundsNorm: [0.05, 0.05, 0.9, 0.9],
        dimensions: nextDims,
        openings: nextOpenings,
        detectedItems: hydratedDetected,
        layouts,
        selectedLayoutId: layouts[0].id,
        selectedMovementId: movement.id,
        editorItems: layouts[0].items.map((i) => ({ ...i })),
        appliedSuggestions: [],
        dynamicsNote: extracted?.dynamicsNote,
      };
      setState((prev) => ({
        ...prev,
        projectName: fileName.replace(/\.[^/.]+$/, '') || 'Custom Floor Plan',
        sourceKind: 'upload',
        sampleId: '',
        planImageUrl: dataUrl,
        dimensions: nextDims,
        openings: nextOpenings,
        detectedItems: hydratedDetected,
        selectedMovementId: movement.id,
        layouts,
        selectedLayoutId: layouts[0].id,
        editorItems: layouts[0].items.map((i) => ({ ...i })),
        appliedSuggestions: [],
        rooms: [zone],
        activeRoomId: zone.id,
        maxStepIndex: Math.max(prev.maxStepIndex, 2),
        savedAt: new Date().toISOString(),
      }));
      setHistory({ past: [], future: [] });
      showToast(`Imported ${fileName} (${nextDetected.length} items)`);
    },
    [setState, showToast, state.selectedMovementId]
  );

  const appendUploadedRoomToHouse = useCallback(
    (params: {
      fileName: string;
      dataUrl: string;
      dimensions?: RoomDimensions;
      openings?: RoomOpening[];
      detectedItems?: DetectedItem[];
      recommendedMovementId?: string;
      rooms?: ExtractedRoomRegion[];
      roomName?: string;
      roomType?: RoomType;
      dynamicsNote?: string;
    }) => {
      const movementId = params.recommendedMovementId || state.selectedMovementId;
      let incomingZones: RoomZone[];
      if (params.rooms && params.rooms.length > 0) {
        incomingZones = extractedRegionsToRoomZones(
          { rooms: params.rooms, recommended_movement_id: movementId },
          movementId,
          params.fileName
        );
      } else {
        const nextDims = params.dimensions ?? { widthM: 4.6, lengthM: 3.9, heightM: 2.8 };
        const nextOpenings = params.openings ?? [
          { id: `op-door-${Date.now()}`, kind: 'door', wall: 'bottom', offsetM: Number((nextDims.widthM * 0.2).toFixed(2)), widthM: 0.9 },
          { id: `op-win-${Date.now()}`, kind: 'window', wall: 'top', offsetM: Number((nextDims.widthM * 0.38).toFixed(2)), widthM: 1.5 },
        ];
        const rawDetected = params.detectedItems ?? [];
        const hydratedDetected = rawDetected.map((d) => {
          const defRef = d.referenceId ? undefined : getDefaultReferenceFor(d.catalogId || d.name, movementId);
          return {
            ...d,
            referenceId: d.referenceId ?? defRef?.id,
            referenceImageUrl: d.referenceImageUrl ?? defRef?.imageUrl,
            referenceGroup: d.referenceGroup ?? defRef?.group,
            variantTag: d.variantTag ?? defRef?.variantTag,
            customColors: d.customColors ?? defRef?.finishColors,
          };
        });
        const inferred = inferRoomTypeFromDetections(hydratedDetected, params.fileName);
        const resolvedType = params.roomType ?? inferred.roomType;
        const resolvedName =
          params.roomName?.trim() ||
          (params.fileName.replace(/\.[^/.]+$/, '').trim().length >= 3
            ? inferred.defaultName
            : `${inferred.defaultName}`);
        incomingZones = [
          buildRoomZoneFromData({
            id: `room-seq-${Date.now()}`,
            name: resolvedName,
            roomType: resolvedType,
            boundsNorm: [0.06, 0.06, 0.88, 0.88],
            dimensions: nextDims,
            openings: nextOpenings,
            detectedItems: hydratedDetected,
            movementId,
            dynamicsNote: params.dynamicsNote,
          }),
        ];
      }

      setState((prev) => {
        const existingRooms = prev.rooms && prev.rooms.length > 0 ? prev.rooms : [];
        const usedNames = new Set(existingRooms.map((r) => r.name));
        const normalizedIncoming = incomingZones.map((z, idx) => {
          let label = z.name;
          if (usedNames.has(label)) {
            label = `${z.name} ${existingRooms.length + idx + 1}`;
          }
          usedNames.add(label);
          return { ...z, id: `room-${Date.now()}-${existingRooms.length + idx}`, name: label };
        });
        const allRooms = [...existingRooms, ...normalizedIncoming];
        const focus = normalizedIncoming[0];
        return {
          ...prev,
          projectName:
            prev.sourceKind === 'sample'
              ? `Custom House (${allRooms.length} Rooms)`
              : prev.projectName,
          sourceKind: 'upload',
          planImageUrl: params.dataUrl || prev.planImageUrl,
          dimensions: { ...focus.dimensions },
          openings: focus.openings.map((o) => ({ ...o })),
          detectedItems: focus.detectedItems,
          selectedMovementId: focus.selectedMovementId,
          layouts: focus.layouts,
          selectedLayoutId: focus.selectedLayoutId,
          editorItems: focus.editorItems.map((i) => ({ ...i })),
          appliedSuggestions: [],
          rooms: allRooms,
          activeRoomId: focus.id,
          maxStepIndex: Math.max(prev.maxStepIndex, 2),
          savedAt: new Date().toISOString(),
        };
      });
      setHistory({ past: [], future: [] });
      showToast(`Added ${incomingZones.map((z) => z.name).join(', ')} to House Builder`);
    },
    [setState, showToast, state.selectedMovementId]
  );

  const selectActiveRoom = useCallback(
    (roomId: string) => {
      setState((prev) => {
        if (!prev.rooms || prev.rooms.length === 0) return prev;
        if (prev.activeRoomId === roomId) return prev;
        const target = prev.rooms.find((r) => r.id === roomId);
        if (!target) return prev;
        return {
          ...prev,
          activeRoomId: target.id,
          dimensions: { ...target.dimensions },
          openings: target.openings.map((o) => ({ ...o })),
          detectedItems: target.detectedItems,
          layouts: target.layouts,
          selectedLayoutId: target.selectedLayoutId,
          selectedMovementId: target.selectedMovementId,
          editorItems: target.editorItems.map((i) => ({ ...i })),
          appliedSuggestions: [...target.appliedSuggestions],
          savedAt: new Date().toISOString(),
        };
      });
      setHistory({ past: [], future: [] });
    },
    [setState]
  );

  const addRoomZone = useCallback(
    (params: { name: string; roomType: RoomType; widthM?: number; lengthM?: number; movementId?: string }) => {
      const moveId = params.movementId || state.selectedMovementId;
      const dims: RoomDimensions = {
        widthM: params.widthM ?? (params.roomType === 'living' ? 5.2 : params.roomType === 'study' ? 3.8 : 4.4),
        lengthM: params.lengthM ?? (params.roomType === 'living' ? 4.4 : params.roomType === 'study' ? 3.4 : 3.9),
        heightM: 2.8,
      };
      const items = createStarterDetectedForRoomType(params.roomType, moveId).map((it) => ({
        ...it,
        x: Number(Math.min(dims.widthM - 0.55, Math.max(0.55, it.x * (dims.widthM / 5.0))).toFixed(2)),
        y: Number(Math.min(dims.lengthM - 0.55, Math.max(0.55, it.y * (dims.lengthM / 4.2))).toFixed(2)),
      }));
      const zone = buildRoomZoneFromData({
        id: `room-manual-${Date.now()}`,
        name: params.name.trim() || 'New Room',
        roomType: params.roomType,
        boundsNorm: [0.08, 0.08, 0.84, 0.84],
        dimensions: dims,
        openings: [
          { id: `op-door-${Date.now()}`, kind: 'door', wall: 'bottom', offsetM: Number((dims.widthM * 0.2).toFixed(2)), widthM: 0.9 },
          { id: `op-win-${Date.now()}`, kind: 'window', wall: 'top', offsetM: Number((dims.widthM * 0.35).toFixed(2)), widthM: 1.5 },
        ],
        detectedItems: items,
        movementId: moveId,
      });

      setState((prev) => {
        const allRooms = [...(prev.rooms ?? []), zone];
        return {
          ...prev,
          rooms: allRooms,
          activeRoomId: zone.id,
          dimensions: { ...zone.dimensions },
          openings: zone.openings,
          detectedItems: zone.detectedItems,
          layouts: zone.layouts,
          selectedLayoutId: zone.selectedLayoutId,
          selectedMovementId: zone.selectedMovementId,
          editorItems: zone.editorItems.map((i) => ({ ...i })),
          appliedSuggestions: [],
          savedAt: new Date().toISOString(),
        };
      });
      setHistory({ past: [], future: [] });
      showToast(`Added ${zone.name} to house`);
    },
    [setState, showToast, state.selectedMovementId]
  );

  const renameRoomZone = useCallback(
    (roomId: string, name: string, roomType?: RoomType) => {
      const cleaned = name.trim();
      if (!cleaned) return;
      setState((prev) => {
        if (!prev.rooms) return prev;
        return {
          ...prev,
          rooms: prev.rooms.map((r) =>
            r.id === roomId ? { ...r, name: cleaned, roomType: roomType ?? r.roomType } : r
          ),
          savedAt: new Date().toISOString(),
        };
      });
    },
    [setState]
  );

  const deleteRoomZone = useCallback(
    (roomId: string) => {
      setState((prev) => {
        if (!prev.rooms || prev.rooms.length <= 1) return prev;
        const nextRooms = prev.rooms.filter((r) => r.id !== roomId);
        const nextActive =
          prev.activeRoomId === roomId
            ? nextRooms[0]
            : nextRooms.find((r) => r.id === prev.activeRoomId) ?? nextRooms[0];
        return {
          ...prev,
          rooms: nextRooms,
          activeRoomId: nextActive.id,
          dimensions: { ...nextActive.dimensions },
          openings: nextActive.openings.map((o) => ({ ...o })),
          detectedItems: nextActive.detectedItems,
          layouts: nextActive.layouts,
          selectedLayoutId: nextActive.selectedLayoutId,
          selectedMovementId: nextActive.selectedMovementId,
          editorItems: nextActive.editorItems.map((i) => ({ ...i })),
          appliedSuggestions: [...nextActive.appliedSuggestions],
          savedAt: new Date().toISOString(),
        };
      });
      showToast('Removed room from house');
    },
    [setState, showToast]
  );

  const splitActiveRoomIntoSubRooms = useCallback(
    (count: 2 | 3 = 2) => {
      setState((prev) => {
        const current = prev.rooms?.find((r) => r.id === prev.activeRoomId) ?? prev.rooms?.[0];
        const baseDims = current?.dimensions ?? prev.dimensions;
        const baseItems = current?.detectedItems ?? prev.detectedItems;
        const moveId = current?.selectedMovementId ?? prev.selectedMovementId;

        const slices: RoomZone[] = [];
        for (let i = 0; i < count; i++) {
          const xStart = i / count;
          const xEnd = (i + 1) / count;
          const sliceW = Number(Math.max(2.6, baseDims.widthM / count).toFixed(2));
          const sliceL = Number(Math.max(2.6, baseDims.lengthM).toFixed(2));
          const itemsInSlice = baseItems
            .filter((it) => {
              const nx = it.x / Math.max(1, baseDims.widthM);
              return nx >= xStart - 0.04 && (i === count - 1 ? nx <= 1.05 : nx < xEnd);
            })
            .map((it) => ({
              ...it,
              id: `${it.id}-split-${i}`,
              x: Number(
                Math.min(
                  sliceW - 0.45,
                  Math.max(0.45, it.x - xStart * baseDims.widthM)
                ).toFixed(2)
              ),
              y: Number(Math.min(sliceL - 0.45, Math.max(0.45, it.y)).toFixed(2)),
            }));
          const fallbackTypes: RoomType[] = ['living', 'bedroom', 'kitchen'];
          const inferred =
            itemsInSlice.length > 0
              ? inferRoomTypeFromDetections(itemsInSlice)
              : {
                  roomType: fallbackTypes[i % fallbackTypes.length],
                  defaultName:
                    i === 0 ? 'Living Room' : i === 1 ? 'Bedroom' : 'Kitchen & Study',
                };
          const resolvedItems =
            itemsInSlice.length > 0
              ? itemsInSlice
              : createStarterDetectedForRoomType(inferred.roomType, moveId);
          slices.push(
            buildRoomZoneFromData({
              id: `room-split-${Date.now()}-${i}`,
              name:
                slices.some((s) => s.name === inferred.defaultName)
                  ? `${inferred.defaultName} ${i + 1}`
                  : inferred.defaultName,
              roomType: inferred.roomType,
              boundsNorm: [Number(xStart.toFixed(2)), 0.05, Number((xEnd - xStart).toFixed(2)), 0.9],
              dimensions: { widthM: sliceW, lengthM: sliceL, heightM: baseDims.heightM },
              openings: [
                {
                  id: `op-split-door-${i}`,
                  kind: 'door',
                  wall: 'bottom',
                  offsetM: Number((sliceW * 0.25).toFixed(2)),
                  widthM: 0.9,
                },
                {
                  id: `op-split-win-${i}`,
                  kind: 'window',
                  wall: 'top',
                  offsetM: Number((sliceW * 0.35).toFixed(2)),
                  widthM: Number(Math.min(1.8, sliceW * 0.4).toFixed(2)),
                },
              ],
              detectedItems: resolvedItems,
              movementId: moveId,
              dynamicsNote: `Split segment ${i + 1} of ${count} for independent precision editing.`,
            })
          );
        }

        const otherRooms = (prev.rooms ?? []).filter((r) => r.id !== current?.id);
        const allRooms = [...otherRooms, ...slices];
        const first = slices[0];
        return {
          ...prev,
          rooms: allRooms,
          activeRoomId: first.id,
          dimensions: { ...first.dimensions },
          openings: first.openings,
          detectedItems: first.detectedItems,
          layouts: first.layouts,
          selectedLayoutId: first.selectedLayoutId,
          selectedMovementId: first.selectedMovementId,
          editorItems: first.editorItems.map((it) => ({ ...it })),
          appliedSuggestions: [],
          savedAt: new Date().toISOString(),
        };
      });
      setHistory({ past: [], future: [] });
      showToast(`Separated plan into ${count} editable rooms`);
    },
    [setState, showToast]
  );

  const updateDimensions = useCallback((dims: Partial<RoomDimensions>) => {
    setState((prev) => {
      const nextW = Number(Math.min(20, Math.max(1.8, dims.widthM ?? prev.dimensions.widthM)).toFixed(2));
      const nextL = Number(Math.min(20, Math.max(1.8, dims.lengthM ?? prev.dimensions.lengthM)).toFixed(2));
      const nextH = Number(Math.min(6, Math.max(2.0, dims.heightM ?? prev.dimensions.heightM)).toFixed(2));
      const nextPreset = dims.shapePreset ?? prev.dimensions.shapePreset ?? 'rectangle';
      const nextPoly = dims.polygon !== undefined ? dims.polygon : buildRoomPolygon(nextW, nextL, nextPreset);
      const nextDims: RoomDimensions = {
        widthM: nextW,
        lengthM: nextL,
        heightM: nextH,
        shapePreset: nextPreset,
        polygon: nextPoly,
      };
      return {
        ...prev,
        dimensions: nextDims,
        openings: clampOpeningsToDimensions(prev.openings, nextDims),
        savedAt: new Date().toISOString(),
      };
    });
  }, []);

  const reshapeActiveRoom = useCallback(
    (next: {
      widthM?: number;
      lengthM?: number;
      heightM?: number;
      shapePreset?: RoomDimensions['shapePreset'];
    }) => {
      setState((prev) => {
        const nextW = Number(Math.min(16, Math.max(2.4, next.widthM ?? prev.dimensions.widthM)).toFixed(2));
        const nextL = Number(Math.min(16, Math.max(2.4, next.lengthM ?? prev.dimensions.lengthM)).toFixed(2));
        const nextH = Number(Math.min(5.0, Math.max(2.1, next.heightM ?? prev.dimensions.heightM)).toFixed(2));
        const nextPreset = next.shapePreset ?? prev.dimensions.shapePreset ?? 'rectangle';
        const nextPoly = buildRoomPolygon(nextW, nextL, nextPreset);
        const nextDims: RoomDimensions = {
          widthM: nextW,
          lengthM: nextL,
          heightM: nextH,
          shapePreset: nextPreset,
          polygon: nextPoly,
        };
        const nextOpenings = clampOpeningsToDimensions(prev.openings, nextDims);
        const clampedItems = clampItemsToReshapedRoom(prev.editorItems, nextDims);
        const activeRt = (prev.rooms ?? []).find((r) => r.id === prev.activeRoomId)?.roomType;
        const mov = getMovementById(prev.selectedMovementId);
        const solvedLayouts = generateArchitecturalLayouts(
          clampedItems,
          nextDims,
          nextOpenings,
          mov.metricBias,
          mov,
          { roomType: activeRt, polygon: nextPoly },
        );
        const nextEditorItems = nextPoly ? solvedLayouts[0]?.items ?? clampedItems : clampedItems;
        const nextLayouts = solvedLayouts;
        const nextRooms = (prev.rooms ?? []).map((rm) =>
          rm.id === (prev.activeRoomId ?? rm.id)
            ? {
                ...rm,
                dimensions: nextDims,
                openings: nextOpenings,
                editorItems: nextEditorItems,
                layouts: nextLayouts,
              }
            : rm,
        );
        return {
          ...prev,
          dimensions: nextDims,
          openings: nextOpenings,
          editorItems: nextEditorItems,
          layouts: nextLayouts,
          rooms: nextRooms,
          savedAt: new Date().toISOString(),
        };
      });
      showToast('Reshaped room & updated architectural footprint');
    },
    [showToast],
  );

  const toggleDetectedItem = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      detectedItems: prev.detectedItems.map((d) =>
        d.id === id ? { ...d, included: !d.included } : d
      ),
      savedAt: new Date().toISOString(),
    }));
  }, []);

  const addCustomDetectedItem = useCallback(
    (item: {
      name: string;
      category: FurnitureCategory;
      widthM: number;
      depthM: number;
      heightM: number;
      catalogId?: string;
      referenceId?: string;
      referenceImageUrl?: string;
      referenceGroup?: FurnitureReferenceGroup;
      variantTag?: string;
      customColors?: FurnitureCustomColors;
    }) => {
      const catDefault =
        item.catalogId ??
        (/vanity/i.test(item.name)
          ? 'vanity-table'
          : /kitchen/i.test(item.name)
          ? 'kitchen-island'
          : /dining/i.test(item.name)
          ? 'dining-table'
          : /study|desk/i.test(item.name)
          ? 'oak-desk'
          : /sofa/i.test(item.name)
          ? 'sofa-3'
          : /wardrobe|closet/i.test(item.name)
          ? 'wardrobe'
          : item.category === 'Beds'
          ? 'queen-bed'
          : item.category === 'Tables'
          ? 'coffee-table'
          : item.category === 'Storage'
          ? 'bookshelf'
          : item.category === 'Decor'
          ? 'floor-plant'
          : 'lounge-chair');
      const defRef = getDefaultReferenceFor(catDefault, state.selectedMovementId);

      setState((prev) => ({
        ...prev,
        detectedItems: [
          ...prev.detectedItems,
          {
            id: `custom-${Date.now()}`,
            catalogId: catDefault,
            name: item.name,
            category: item.category,
            widthM: item.widthM,
            depthM: item.depthM,
            heightM: item.heightM,
            x: Number((prev.dimensions.widthM * 0.5).toFixed(2)),
            y: Number((prev.dimensions.lengthM * 0.5).toFixed(2)),
            rotation: 0,
            included: true,
            confidence: 1,
            referenceId: item.referenceId ?? defRef?.id,
            referenceImageUrl: item.referenceImageUrl ?? defRef?.imageUrl,
            referenceGroup: item.referenceGroup ?? defRef?.group,
            variantTag: item.variantTag ?? defRef?.variantTag,
            customColors: item.customColors ?? defRef?.finishColors,
          },
        ],
        savedAt: new Date().toISOString(),
      }));
      showToast(`Added ${item.name}`);
    },
    [showToast, state.selectedMovementId]
  );

  const updateDetectedItemReference = useCallback(
    (id: string, refOpt: FurnitureReferenceOption) => {
      setState((prev) => ({
        ...prev,
        detectedItems: prev.detectedItems.map((d) =>
          d.id === id
            ? {
                ...d,
                catalogId: refOpt.catalogId,
                name: refOpt.name,
                category: refOpt.category,
                widthM: refOpt.widthM,
                depthM: refOpt.depthM,
                heightM: refOpt.heightM,
                referenceId: refOpt.id,
                referenceImageUrl: refOpt.imageUrl,
                referenceGroup: refOpt.group,
                variantTag: refOpt.variantTag,
                customColors: refOpt.finishColors,
                modelUrl: refOpt.modelUrl,
              }
            : d,
        ),
        savedAt: new Date().toISOString(),
      }));
      showToast(`Selected ${refOpt.name}`);
    },
    [showToast],
  );

  const generateLayouts = useCallback(() => {
    const snapshot = stateRef.current;
    const movement = getMovementById(snapshot.selectedMovementId);
    const placed = detectedToPlaced(snapshot.detectedItems, movement.id);

    // Abort any previous in-flight generation request to prevent stale overwrites
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    const reqId = ++genRequestIdRef.current;

    setIsGeneratingLayouts(true);
    setGenerationError(null);

    apiClient
      .generateLayouts(
        {
          detected_items: placed.map((it) => ({ ...it })),
          dimensions: {
            width: snapshot.dimensions.widthM,
            length: snapshot.dimensions.lengthM,
            height: snapshot.dimensions.heightM,
            polygon: snapshot.dimensions.polygon,
            columns: snapshot.dimensions.columns?.map((c) => ({ ...c })),
            budgetInr: snapshot.dimensions.budgetInr,
          },
          openings: snapshot.openings.map((o) => ({ ...o })),
          movement_bias: movement.metricBias,
          movement_id: movement.id,
          room_type: snapshot.roomType,
        },
        controller.signal,
      )
      .then((res) => {
        if (reqId !== genRequestIdRef.current) return; // Stale response guard
        if (!res.layouts || res.layouts.length === 0) {
          throw new Error(res.warnings?.[0] || 'No valid layouts could be generated for this room.');
        }

        const itemMap = new Map(placed.map((it) => [it.id, it]));
        const mappedLayouts: LayoutOption[] = res.layouts.map((bl) => {
          const mergedItems: PlacedFurnitureItem[] = bl.items.map((raw) => {
            const id = String(raw.id);
            const orig = itemMap.get(id);
            return {
              ...(orig ?? {
                id,
                catalogId: String(raw.catalogId ?? 'chair'),
                name: String(raw.name ?? 'Item'),
                category: (raw.category as FurnitureCategory) ?? 'Seating',
                widthM: Number(raw.widthM ?? 0.8),
                depthM: Number(raw.depthM ?? 0.8),
                heightM: Number(raw.heightM ?? 0.85),
                shape: (raw.shape as PlacedFurnitureItem['shape']) ?? 'chair',
                colorRole: 'primary' as const,
                x: Number(raw.x ?? 1),
                y: Number(raw.y ?? 1),
                rotation: Number(raw.rotation ?? 0),
              }),
              x: Number(raw.x ?? orig?.x ?? 1),
              y: Number(raw.y ?? orig?.y ?? 1),
              rotation: Number(raw.rotation ?? orig?.rotation ?? 0),
            };
          });
          const live = computeLayoutMetrics(
            mergedItems,
            snapshot.dimensions,
            snapshot.openings,
            movement.metricBias,
            movement,
            {
              wallColorOverride: snapshot.wallColorOverride,
              floorFinishOverride: snapshot.floorFinishOverride,
              roomType: snapshot.roomType,
            },
          );
          return {
            id: bl.id,
            name: bl.name,
            strategy: bl.strategy || bl.name,
            description: bl.description,
            items: mergedItems,
            metrics: {
              ...live,
              movement: bl.metrics?.movement ?? live.movement,
              light: bl.metrics?.light ?? live.light,
              space: bl.metrics?.space ?? live.space,
              total: bl.metrics?.total ?? live.total,
            },
            valid: bl.valid !== false,
            violations: (bl.violations as LayoutOption['violations']) ?? [],
          };
        });

        setLastGenerationMeta({
          generationId: res.generationId || `backend-${reqId}`,
          engine: res.engine || 'backend-spatial-engine',
          modelVersion: res.modelVersion,
          datasetIndexVersion: res.datasetIndexVersion,
          providersUsed: res.providersUsed ?? ['backend-api'],
          fallbackUsed: Boolean(res.fallbackUsed),
          infeasible: Boolean(res.infeasible),
          conflictingConstraints: res.conflictingConstraints,
          candidateCount: res.candidateCount,
          rejectedCount: res.rejectedCount,
          durationMs: res.durationMs,
          warnings: res.warnings,
          timestamp: new Date().toISOString(),
        });

        setState((prev) => ({
          ...prev,
          layouts: mappedLayouts,
          selectedLayoutId: mappedLayouts[0].id,
          editorItems: mappedLayouts[0].items.map((i) => ({ ...i })),
          maxStepIndex: Math.max(prev.maxStepIndex, 4),
          savedAt: new Date().toISOString(),
        }));
        setIsGeneratingLayouts(false);
        showToast(
          res.fallbackUsed
            ? `Generated ${mappedLayouts.length} layouts (backup engine)`
            : `Generated ${mappedLayouts.length} optimized layouts`,
        );
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || reqId !== genRequestIdRef.current) return;
        const msg = err instanceof Error ? err.message : 'Backend unavailable';
        // Explicit, transparently labeled local offline fallback
        const startedLocal = performance.now();
        const fallbackLayouts = buildPresetLayouts(
          placed,
          snapshot.dimensions,
          snapshot.openings,
          movement.metricBias,
          movement,
        );
        const durationMs = Math.round(performance.now() - startedLocal);
        setGenerationError(msg);
        setLastGenerationMeta({
          generationId: `local-${Date.now()}`,
          engine: 'local-offline-fallback',
          providersUsed: ['local-browser-solver'],
          fallbackUsed: true,
          fallbackReason: msg,
          candidateCount: fallbackLayouts.length,
          rejectedCount: 0,
          durationMs,
          warnings: [`Offline fallback used because backend failed: ${msg}`],
          timestamp: new Date().toISOString(),
        });
        setState((prev) => ({
          ...prev,
          layouts: fallbackLayouts,
          selectedLayoutId: fallbackLayouts[0].id,
          editorItems: fallbackLayouts[0].items.map((i) => ({ ...i })),
          maxStepIndex: Math.max(prev.maxStepIndex, 4),
          savedAt: new Date().toISOString(),
        }));
        setIsGeneratingLayouts(false);
        showToast('Using offline layout engine (backend unreachable)');
      });
  }, [showToast]);

  const selectLayout = useCallback(
    (layoutId: string) => {
      setState((prev) => {
        const chosen = prev.layouts.find((l) => l.id === layoutId) ?? prev.layouts[0];
        return {
          ...prev,
          selectedLayoutId: chosen.id,
          editorItems: chosen.items.map((i) => ({ ...i })),
          maxStepIndex: Math.max(prev.maxStepIndex, 4),
          savedAt: new Date().toISOString(),
        };
      });
      setHistory({ past: [], future: [] });
      showToast('Layout loaded into studio');
    },
    [showToast]
  );

  const selectMovement = useCallback(
    (movementId: string) => {
      const movement = getMovementById(movementId);
      setState((prev) => {
        pushHistory(prev.editorItems);
        const adaptedLayouts = prev.layouts.map((l) => {
          const themed = rethemeItemsToMovement(l.items, movement, { preserveLocked: true });
          const styledItems = solveAutoArrangeLayout(themed, prev.dimensions, prev.openings, movement, l.id);
          return {
            ...l,
            items: styledItems,
            metrics: computeLayoutMetrics(
              styledItems,
              prev.dimensions,
              prev.openings,
              movement.metricBias,
              movement,
            ),
          };
        });
        const themedEditor = rethemeItemsToMovement(prev.editorItems, movement, { preserveLocked: true });
        const adaptedEditor = solveAutoArrangeLayout(
          themedEditor,
          prev.dimensions,
          prev.openings,
          movement,
          prev.selectedLayoutId
        );
        return {
          ...prev,
          selectedMovementId: movement.id,
          layouts: adaptedLayouts,
          editorItems: adaptedEditor,
          wallColorOverride: undefined,
          floorFinishOverride: undefined,
          wallFinish: movement.wallFinish,
          ceilingFinish: movement.ceilingFinish,
          curtainStyle: movement.curtainStyle,
          artworkStyle: movement.artworkStyle,
          carpetStyle: movement.aesthetics?.carpetStyle,
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Applied ${movement.name} (${movement.family}) — walls, floor & finishes updated`);
    },
    [pushHistory, showToast]
  );

  const applyDesignRequirement = useCallback(
    (requirement: string): RequirementMatchResult => {
      const match = interpretStyleRequirement(requirement);
      const movement = match.movement;
      setState((prev) => {
        const placed = detectedToPlaced(prev.detectedItems, movement.id);
        const layouts = buildPresetLayouts(
          placed,
          prev.dimensions,
          prev.openings,
          movement.metricBias,
          movement
        );
        const chosen = layouts.find((l) => l.id === prev.selectedLayoutId) ?? layouts[0];
        return {
          ...prev,
          selectedMovementId: movement.id,
          layouts,
          selectedLayoutId: chosen.id,
          editorItems: chosen.items.map((i) => ({ ...i })),
          appliedSuggestions: [],
          savedAt: new Date().toISOString(),
        };
      });
      setHistory({ past: [], future: [] });
      showToast(match.reasoning);
      return match;
    },
    [showToast]
  );

  const setThemeIntensity = useCallback((intensity: ThemeIntensity | undefined) => {
    setState((prev) => ({
      ...prev,
      themeIntensity: intensity,
      savedAt: new Date().toISOString(),
    }));
  }, []);

  const toggleOverlay = useCallback((key: keyof OverlaySettings) => {
    setState((prev) => {
      const current = prev.overlays ?? DEFAULT_OVERLAYS;
      return {
        ...prev,
        overlays: {
          ...current,
          [key]: !current[key],
        },
        savedAt: new Date().toISOString(),
      };
    });
  }, []);

  const addFurnitureToEditor = useCallback(
    (catalogId: string, x?: number, y?: number, refOpt?: FurnitureReferenceOption): string => {
      const cat = getCatalogItem(refOpt?.catalogId ?? catalogId);
      const newId = `${cat.id}-${Date.now()}`;
      setState((prev) => {
        pushHistory(prev.editorItems);
        const chosenRef = refOpt ?? getDefaultReferenceFor(cat.id, prev.selectedMovementId);
        const newItem: PlacedFurnitureItem = {
          id: newId,
          catalogId: cat.id,
          name: chosenRef?.name ?? cat.name,
          category: chosenRef?.category ?? cat.category,
          widthM: chosenRef?.widthM ?? cat.widthM,
          depthM: chosenRef?.depthM ?? cat.depthM,
          heightM: chosenRef?.heightM ?? cat.heightM,
          shape: chosenRef?.shape ?? cat.shape,
          colorRole: chosenRef?.colorRole ?? cat.colorRole,
          x: x ?? Number((prev.dimensions.widthM * 0.5).toFixed(2)),
          y: y ?? Number((prev.dimensions.lengthM * 0.5).toFixed(2)),
          rotation: 0,
          referenceId: chosenRef?.id,
          referenceImageUrl: chosenRef?.imageUrl ?? cat.referenceImageUrl,
          referenceGroup: chosenRef?.group ?? cat.referenceGroup,
          variantTag: chosenRef?.variantTag ?? cat.variantTag,
          customColors: chosenRef?.finishColors,
        };
        return {
          ...prev,
          editorItems: [...prev.editorItems, newItem],
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Added ${refOpt?.name ?? cat.name}`);
      return newId;
    },
    [pushHistory, showToast]
  );

  const swapEditorItemReference = useCallback(
    (itemId: string, refOpt: FurnitureReferenceOption) => {
      setState((prev) => {
        pushHistory(prev.editorItems);
        const nextEditorItems = prev.editorItems.map((it) =>
          it.id === itemId
            ? {
                ...it,
                catalogId: refOpt.catalogId,
                name: refOpt.name,
                category: refOpt.category,
                widthM: refOpt.widthM,
                depthM: refOpt.depthM,
                heightM: refOpt.heightM,
                shape: refOpt.shape,
                colorRole: refOpt.colorRole,
                referenceId: refOpt.id,
                referenceImageUrl: refOpt.imageUrl,
                referenceGroup: refOpt.group,
                variantTag: refOpt.variantTag,
                customColors: refOpt.finishColors,
                modelUrl: refOpt.modelUrl,
              }
            : it,
        );
        return {
          ...prev,
          editorItems: nextEditorItems,
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Updated to ${refOpt.name}`);
    },
    [pushHistory, showToast],
  );

  const replaceGroupReferenceAcrossLayouts = useCallback(
    (group: FurnitureReferenceGroup, refOpt: FurnitureReferenceOption) => {
      setState((prev) => {
        const matchesGroup = (it: {
          referenceGroup?: FurnitureReferenceGroup;
          shape?: PlacedFurnitureItem['shape'];
          catalogId?: string;
          name?: string;
        }) => inferReferenceGroupStrict(it) === group;

        const nextDetected = prev.detectedItems.map((d) =>
          matchesGroup(d)
            ? {
                ...d,
                catalogId: refOpt.catalogId,
                name: refOpt.name,
                category: refOpt.category,
                widthM: refOpt.widthM,
                depthM: refOpt.depthM,
                heightM: refOpt.heightM,
                referenceId: refOpt.id,
                referenceImageUrl: refOpt.imageUrl,
                referenceGroup: refOpt.group,
                variantTag: refOpt.variantTag,
                customColors: refOpt.finishColors,
                modelUrl: refOpt.modelUrl,
              }
            : d,
        );

        const movement = getMovementById(prev.selectedMovementId);
        const updatePlacedList = (items: PlacedFurnitureItem[]) =>
          items.map((it) =>
            matchesGroup(it)
              ? {
                  ...it,
                  catalogId: refOpt.catalogId,
                  name: refOpt.name,
                  category: refOpt.category,
                  widthM: refOpt.widthM,
                  depthM: refOpt.depthM,
                  heightM: refOpt.heightM,
                  shape: refOpt.shape,
                  colorRole: refOpt.colorRole,
                  referenceId: refOpt.id,
                  referenceImageUrl: refOpt.imageUrl,
                  referenceGroup: refOpt.group,
                  variantTag: refOpt.variantTag,
                  customColors: refOpt.finishColors,
                }
              : it,
          );

        const nextLayouts = prev.layouts.map((l) => {
          const updated = updatePlacedList(l.items);
          return {
            ...l,
            items: updated,
            metrics: computeLayoutMetrics(updated, prev.dimensions, prev.openings, movement.metricBias),
          };
        });

        const nextEditor = updatePlacedList(prev.editorItems);
        return {
          ...prev,
          detectedItems: nextDetected,
          layouts: nextLayouts,
          editorItems: nextEditor,
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Applied ${refOpt.name} across ${group}`);
    },
    [showToast],
  );

  const updateEditorItems = useCallback(
    (items: PlacedFurnitureItem[], commitHistory = true) => {
      if (commitHistory) {
        pushHistory(state.editorItems);
      }
      setState((prev) => ({
        ...prev,
        editorItems: items,
        savedAt: new Date().toISOString(),
      }));
    },
    [pushHistory, state.editorItems]
  );

  const rotateEditorItem = useCallback(
    (id: string, deltaDeg: number) => {
      setState((prev) => {
        pushHistory(prev.editorItems);
        return {
          ...prev,
          editorItems: prev.editorItems.map((it) =>
            it.id === id
              ? { ...it, rotation: (((it.rotation + deltaDeg) % 360) + 360) % 360 }
              : it
          ),
          savedAt: new Date().toISOString(),
        };
      });
    },
    [pushHistory]
  );

  const toggleLockEditorItem = useCallback(
    (id: string) => {
      let nextLocked = false;
      let targetName = 'Item';
      setState((prev) => ({
        ...prev,
        editorItems: prev.editorItems.map((it) => {
          if (it.id !== id) return it;
          nextLocked = !it.locked;
          targetName = it.name;
          return { ...it, locked: nextLocked };
        }),
        savedAt: new Date().toISOString(),
      }));
      showToast(nextLocked ? `Pinned ${targetName} in place` : `Unlocked ${targetName}`);
    },
    [showToast]
  );

  const setTimeOfDayHours = useCallback((hours: number) => {
    const clamped = Math.max(6, Math.min(22, Number(hours.toFixed(2))));
    setState((prev) => ({
      ...prev,
      timeOfDayHours: clamped,
    }));
  }, []);

  const setWallColorOverride = useCallback((hex?: string) => {
    setState((prev) => ({
      ...prev,
      wallColorOverride: hex || undefined,
      savedAt: new Date().toISOString(),
    }));
  }, []);

  const setFloorFinishOverride = useCallback((finish?: FloorFinish) => {
    setState((prev) => ({
      ...prev,
      floorFinishOverride: finish || undefined,
      savedAt: new Date().toISOString(),
    }));
  }, []);

  const setRoomFinishMeta = useCallback(
    (patch: {
      wallFinish?: string;
      ceilingFinish?: string;
      curtainStyle?: string;
      artworkStyle?: string;
      carpetStyle?: string;
    }) => {
      setState((prev) => ({
        ...prev,
        ...patch,
        savedAt: new Date().toISOString(),
      }));
    },
    [],
  );

  const requestRedesignProposal = useCallback(
    (instruction?: string) =>
      requestHybridRedesignProposal({
        items: state.editorItems,
        dimensions: state.dimensions,
        openings: state.openings,
        movement: selectedMovement,
        roomType: activeRoom?.roomType ?? state.roomType,
        wallColorOverride: state.wallColorOverride,
        floorFinishOverride: state.floorFinishOverride,
        instruction,
      }),
    [
      activeRoom?.roomType,
      selectedMovement,
      state.dimensions,
      state.editorItems,
      state.floorFinishOverride,
      state.openings,
      state.roomType,
      state.wallColorOverride,
    ],
  );

  const applyRedesignProposal = useCallback(
    (proposal: RedesignProposal) => {
      const p = proposal.patch;
      setState((prev) => {
        pushHistory(prev.editorItems);
        const targetMove = p.movementId ? getMovementById(p.movementId) : getMovementById(prev.selectedMovementId);
        const nextItems = applyRedesignPatchToItems(prev.editorItems, p, prev.dimensions, prev.openings);
        return {
          ...prev,
          selectedMovementId: targetMove.id,
          editorItems: nextItems,
          wallColorOverride: p.wallColor ?? prev.wallColorOverride,
          floorFinishOverride: (p.floorFinish as FloorFinish | undefined) ?? prev.floorFinishOverride,
          wallFinish: p.wallFinish ?? targetMove.wallFinish ?? prev.wallFinish,
          ceilingFinish: p.ceilingFinish ?? targetMove.ceilingFinish ?? prev.ceilingFinish,
          curtainStyle: p.curtainStyle ?? targetMove.curtainStyle ?? prev.curtainStyle,
          artworkStyle: p.artworkStyle ?? targetMove.artworkStyle ?? prev.artworkStyle,
          timeOfDayHours: p.lightingHours ?? prev.timeOfDayHours,
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Applied ${proposal.title}`);
    },
    [pushHistory, showToast],
  );

  const deleteEditorItem = useCallback(
    (id: string) => {
      setState((prev) => {
        pushHistory(prev.editorItems);
        return {
          ...prev,
          editorItems: prev.editorItems.filter((it) => it.id !== id),
          savedAt: new Date().toISOString(),
        };
      });
      showToast('Removed item');
    },
    [pushHistory, showToast]
  );

  const applyAISuggestion = useCallback(
    (suggestionId: string) => {
      const sug = aiSuggestions.find((s) => s.id === suggestionId);
      if (!sug) return;
      setState((prev) => {
        pushHistory(prev.editorItems);
        return {
          ...prev,
          editorItems: prev.editorItems.map((it) =>
            it.id === sug.targetItemId
              ? {
                  ...it,
                  x: sug.proposedX,
                  y: sug.proposedY,
                  rotation: sug.proposedRotation,
                }
              : it
          ),
          appliedSuggestions: [...prev.appliedSuggestions, sug.id],
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Applied: ${sug.title}`);
    },
    [aiSuggestions, pushHistory, showToast]
  );

  const dismissAISuggestion = useCallback((suggestionId: string) => {
    const marker = `dismiss:${suggestionId}`;
    setState((prev) =>
      prev.appliedSuggestions.includes(marker)
        ? prev
        : {
            ...prev,
            appliedSuggestions: [...prev.appliedSuggestions, marker],
          }
    );
  }, []);

  const reoptimizeEditor = useCallback(() => {
    setState((prev) => {
      pushHistory(prev.editorItems);
      const movement = getMovementById(prev.selectedMovementId);
      const nextItems = solveAutoArrangeLayout(
        prev.editorItems,
        prev.dimensions,
        prev.openings,
        movement,
        prev.selectedLayoutId
      );
      return {
        ...prev,
        editorItems: nextItems,
        savedAt: new Date().toISOString(),
      };
    });
    showToast('Room re-optimized for style');
  }, [pushHistory, showToast]);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      setState((prev) => ({
        ...prev,
        editorItems: previous,
        savedAt: new Date().toISOString(),
      }));
      return {
        past: h.past.slice(0, -1),
        future: [state.editorItems.map((i) => ({ ...i })), ...h.future],
      };
    });
  }, [state.editorItems]);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      setState((prev) => ({
        ...prev,
        editorItems: next,
        savedAt: new Date().toISOString(),
      }));
      return {
        past: [...h.past, state.editorItems.map((i) => ({ ...i }))],
        future: h.future.slice(1),
      };
    });
  }, [state.editorItems]);

  const unlockStep = useCallback((stepIndex: number) => {
    setState((prev) => {
      if (stepIndex <= prev.maxStepIndex) return prev;
      return { ...prev, maxStepIndex: stepIndex };
    });
  }, []);

  const resetProject = useCallback(() => {
    const fresh = createInitialState('nordic-living');
    setState(fresh);
    setHistory({ past: [], future: [] });
    showToast('Started new project');
  }, [showToast]);

  const renameProject = useCallback((name: string) => {
    const cleaned = name.trim();
    if (!cleaned) return;
    setState((prev) => ({
      ...prev,
      projectName: cleaned,
      savedAt: new Date().toISOString(),
    }));
  }, []);

  const setReviewGeometry = useCallback(
    (patch: {
      dimensions?: RoomDimensions;
      openings?: RoomOpening[];
      detectedItems?: DetectedItem[];
      planImageUrl?: string;
      sourceKind?: 'sample' | 'upload';
      projectName?: string;
    }) => {
      setState((prev) => ({
        ...prev,
        ...patch,
        maxStepIndex: Math.max(prev.maxStepIndex, 1),
        savedAt: new Date().toISOString(),
      }));
    },
    [],
  );

  const setGeneratedLayouts = useCallback((layouts: LayoutOption[]) => {
    if (layouts.length === 0) return;
    setState((prev) => ({
      ...prev,
      layouts,
      selectedLayoutId: layouts[0].id,
      editorItems: layouts[0].items.map((i) => ({ ...i })),
      appliedSuggestions: [],
      maxStepIndex: Math.max(prev.maxStepIndex, 3),
      savedAt: new Date().toISOString(),
    }));
    setHistory({ past: [], future: [] });
  }, []);

  const hydrateProjectState = useCallback((patch: Partial<ProjectState>) => {
    setState((prev) => ({
      ...prev,
      ...patch,
      savedAt: new Date().toISOString(),
    }));
    setHistory({ past: [], future: [] });
  }, []);

  const value: ProjectContextValue = {
    state,
    activeRoom,
    selectedMovement,
    liveMetrics,
    aiSuggestions,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    isGeneratingLayouts,
    generationError,
    lastGenerationMeta,
    toastMessage,
    showToast,
    loadSamplePreset,
    uploadCustomPlan,
    appendUploadedRoomToHouse,
    selectActiveRoom,
    addRoomZone,
    renameRoomZone,
    deleteRoomZone,
    splitActiveRoomIntoSubRooms,
    updateDimensions,
    reshapeActiveRoom,
    toggleDetectedItem,
    addCustomDetectedItem,
    updateDetectedItemReference,
    generateLayouts,
    selectLayout,
    selectMovement,
    applyDesignRequirement,
    setThemeIntensity,
    toggleOverlay,
    addFurnitureToEditor,
    swapEditorItemReference,
    replaceGroupReferenceAcrossLayouts,
    updateEditorItems,
    rotateEditorItem,
    toggleLockEditorItem,
    setTimeOfDayHours,
    setWallColorOverride,
    setFloorFinishOverride,
    setRoomFinishMeta,
    requestRedesignProposal,
    applyRedesignProposal,
    deleteEditorItem,
    applyAISuggestion,
    dismissAISuggestion,
    reoptimizeEditor,
    undo,
    redo,
    unlockStep,
    resetProject,
    renameProject,
    setReviewGeometry,
    setGeneratedLayouts,
    hydrateProjectState,
  };

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject() {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject must be used inside ProjectProvider');
  return ctx;
}
