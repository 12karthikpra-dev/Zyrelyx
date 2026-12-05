import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../api/client';
import { getMovementById } from '../data/movements';
import { buildPlacedFromDetected, LAYOUT_PREVIEW_IMAGES, SAMPLE_PRESETS } from '../data/presets';
import {
  AISuggestion,
  DesignMovement,
  DetectedFurnitureItem,
  FurnitureCategory,
  LayoutAlternative,
  LayoutMetrics,
  MeasurementUnit,
  PlacedFurnitureItem,
  RoomArchitecturalAnalysis,
  RoomDimensions,
  RoomOpening,
  RoomType,
} from '../types/roomfit';
import { computeLayoutMetrics, generateAISuggestions, reoptimizeItems } from '../utils/scoring';

const STORAGE_KEY = 'roomfit_ai_project_v1';

interface ProjectState {
  projectName: string;
  sourceKind: 'sample' | 'upload';
  sampleId: 'nordic-living' | 'primary-bedroom' | 'compact-studio' | null;
  planImageUrl: string;
  additionalImages: string[];
  measurementUnit: MeasurementUnit;
  roomType: RoomType;
  requirements: string;
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  analysis: RoomArchitecturalAnalysis;
  detectedItems: DetectedFurnitureItem[];
  layouts: LayoutAlternative[];
  selectedLayoutId: string;
  selectedMovementId: string;
  editorItems: PlacedFurnitureItem[];
  appliedSuggestions: string[];
  maxStepIndex: number; // 0: Upload, 1: Review, 2: Style, 3: Layouts, 4: Edit, 5: Export
  savedAt: string | null;
}

interface EditorHistory {
  past: PlacedFurnitureItem[][];
  future: PlacedFurnitureItem[][];
}

interface ProjectContextValue extends ProjectState {
  liveMetrics: LayoutMetrics;
  aiSuggestions: AISuggestion[];
  selectedLayout: LayoutAlternative;
  selectedMovement: DesignMovement;
  canUndo: boolean;
  canRedo: boolean;
  toastMessage: string | null;
  clearToast: () => void;
  setSelectedMovement: (movementId: string) => void;
  setMeasurementUnit: (unit: MeasurementUnit) => void;
  setRoomType: (roomType: RoomType) => void;
  setRequirements: (requirements: string) => void;
  addAdditionalImage: (imageUrl: string) => void;
  removeAdditionalImage: (index: number) => void;
  updateAnalysis: (patch: Partial<RoomArchitecturalAnalysis>) => void;
  confirmAnalysis: () => void;
  addOpening: (opening: Omit<RoomOpening, 'id'>) => void;
  removeOpening: (id: string) => void;
  selectSample: (sampleId: 'nordic-living' | 'primary-bedroom' | 'compact-studio') => void;
  uploadCustomPlan: (
    fileName: string,
    imageUrl: string,
    inferred?: {
      dimensions?: RoomDimensions;
      openings?: RoomOpening[];
      detectedItems?: DetectedFurnitureItem[];
      analysis?: RoomArchitecturalAnalysis;
      additionalImages?: string[];
      measurementUnit?: MeasurementUnit;
      roomType?: RoomType;
      requirements?: string;
      modelSource?: string;
      recommendedMovementId?: string;
      recommendedLayoutId?: string;
    }
  ) => void;
  updateDimensions: (patch: Partial<RoomDimensions>) => void;
  toggleDetectedItem: (id: string) => void;
  addDetectedItem: (item: { name: string; category: FurnitureCategory; widthCm: number; depthCm: number }) => void;
  generateLayouts: () => void;
  selectLayoutForEditor: (layoutId: string) => void;
  updateEditorItems: (items: PlacedFurnitureItem[], recordHistory?: boolean) => void;
  commitHistorySnapshot: (previousItems: PlacedFurnitureItem[]) => void;
  undoEditor: () => void;
  redoEditor: () => void;
  applyAISuggestion: (suggestion: AISuggestion) => void;
  runReoptimize: () => void;
  saveProject: () => void;
  resetProject: () => void;
  markStepReached: (stepIndex: number) => void;
}

function createInitialState(): ProjectState {
  const preset = SAMPLE_PRESETS[0];
  return {
    projectName: preset.name,
    sourceKind: 'sample',
    sampleId: preset.id,
    planImageUrl: preset.reviewImageUrl,
    additionalImages: [],
    measurementUnit: 'm',
    roomType: preset.roomType,
    requirements: 'Maximize natural daylight and keep a clear walkway to the window.',
    dimensions: { ...preset.dimensions },
    openings: preset.openings.map((o) => ({ ...o })),
    analysis: {
      ...preset.analysis,
      structuralObstacles: [...preset.analysis.structuralObstacles],
      placementZones: [...preset.analysis.placementZones],
    },
    detectedItems: preset.detectedItems.map((d) => ({ ...d, overlayBox: { ...d.overlayBox } })),
    layouts: preset.layouts.map((l) => ({
      ...l,
      items: l.items.map((i) => ({ ...i })),
      metrics: { ...l.metrics },
    })),
    selectedLayoutId: preset.layouts[0].id,
    selectedMovementId: 'scandinavian-modern',
    editorItems: preset.layouts[0].items.map((i) => ({ ...i })),
    appliedSuggestions: [],
    maxStepIndex: 0,
    savedAt: null,
  };
}

function loadPersistedState(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<ProjectState>;
    if (!parsed || !parsed.dimensions || !Array.isArray(parsed.layouts)) {
      return createInitialState();
    }
    const matchedPreset = SAMPLE_PRESETS.find((s) => s.id === parsed.sampleId) ?? SAMPLE_PRESETS[0];
    const planImageUrl =
      parsed.planImageUrl && !parsed.planImageUrl.includes('lh3.googleusercontent.com')
        ? parsed.planImageUrl
        : matchedPreset.reviewImageUrl;
    const layoutPreviewById: Record<string, string> = {
      'open-flow': LAYOUT_PREVIEW_IMAGES.openFlow,
      'cozy-corner': LAYOUT_PREVIEW_IMAGES.cozyCorner,
      'daylight-first': LAYOUT_PREVIEW_IMAGES.daylightFirst,
      'social-hub': LAYOUT_PREVIEW_IMAGES.socialHub,
    };
    const base = createInitialState();
    return {
      ...base,
      ...parsed,
      planImageUrl,
      additionalImages: Array.isArray(parsed.additionalImages) ? parsed.additionalImages : [],
      measurementUnit: parsed.measurementUnit || 'm',
      roomType: parsed.roomType || matchedPreset.roomType,
      requirements: parsed.requirements ?? base.requirements,
      analysis: parsed.analysis ?? matchedPreset.analysis,
      layouts: parsed.layouts.map((l) => ({
        ...l,
        previewImageUrl:
          l.previewImageUrl && l.previewImageUrl.startsWith('/layouts/')
            ? l.previewImageUrl
            : layoutPreviewById[l.id] || LAYOUT_PREVIEW_IMAGES.openFlow,
      })),
      selectedMovementId: parsed.selectedMovementId || 'scandinavian-modern',
    };
  } catch {
    return createInitialState();
  }
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ProjectState>(() => loadPersistedState());
  const [history, setHistory] = useState<EditorHistory>({ past: [], future: [] });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors for large custom images
    }
  }, [state]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => setToastMessage(msg);

  const selectSample = (sampleId: 'nordic-living' | 'primary-bedroom' | 'compact-studio') => {
    const preset = SAMPLE_PRESETS.find((s) => s.id === sampleId) ?? SAMPLE_PRESETS[0];
    setState((prev) => ({
      projectName: preset.name,
      sourceKind: 'sample',
      sampleId: preset.id,
      planImageUrl: preset.reviewImageUrl,
      additionalImages: [],
      measurementUnit: prev.measurementUnit || 'm',
      roomType: preset.roomType,
      requirements: prev.requirements,
      dimensions: { ...preset.dimensions },
      openings: preset.openings.map((o) => ({ ...o })),
      analysis: {
        ...preset.analysis,
        structuralObstacles: [...preset.analysis.structuralObstacles],
        placementZones: [...preset.analysis.placementZones],
      },
      detectedItems: preset.detectedItems.map((d) => ({ ...d, overlayBox: { ...d.overlayBox } })),
      layouts: preset.layouts.map((l) => ({
        ...l,
        items: l.items.map((i) => ({ ...i })),
        metrics: { ...l.metrics },
      })),
      selectedLayoutId: preset.layouts[0].id,
      selectedMovementId: prev.selectedMovementId || 'scandinavian-modern',
      editorItems: preset.layouts[0].items.map((i) => ({ ...i })),
      appliedSuggestions: [],
      maxStepIndex: 1,
      savedAt: null,
    }));
    setHistory({ past: [], future: [] });
  };

  const uploadCustomPlan = (
    fileName: string,
    imageUrl: string,
    inferred?: {
      dimensions?: RoomDimensions;
      openings?: RoomOpening[];
      detectedItems?: DetectedFurnitureItem[];
      analysis?: RoomArchitecturalAnalysis;
      additionalImages?: string[];
      measurementUnit?: MeasurementUnit;
      roomType?: RoomType;
      requirements?: string;
      modelSource?: string;
      recommendedMovementId?: string;
      recommendedLayoutId?: string;
    }
  ) => {
    const baseName = fileName.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Custom Room Plan';
    const preset = SAMPLE_PRESETS[0];

    setState((prev) => {
      const nextDims = inferred?.dimensions ? { ...inferred.dimensions } : { ...prev.dimensions };
      const nextOpenings = inferred?.openings?.length
        ? inferred.openings.map((o) => ({ ...o }))
        : preset.openings.map((o) => ({ ...o }));
      const nextItems = inferred?.detectedItems?.length
        ? inferred.detectedItems.map((d) => ({ ...d, overlayBox: { ...d.overlayBox } }))
        : preset.detectedItems.map((d) => ({ ...d, overlayBox: { ...d.overlayBox } }));
      const nextLayoutId =
        preset.layouts.find((l) => l.id === inferred?.recommendedLayoutId)?.id ?? preset.layouts[0].id;
      const nextLayout = preset.layouts.find((l) => l.id === nextLayoutId) ?? preset.layouts[0];
      const nextAnalysis: RoomArchitecturalAnalysis = inferred?.analysis
        ? { ...inferred.analysis }
        : {
            geometry: `Rectangular ${(inferred?.roomType || prev.roomType).toLowerCase()} · 4 walls · 4 corners`,
            cornersCount: 4,
            flooring: 'Natural timber planks',
            ceiling: `Flat ceiling · ${nextDims.height.toFixed(2)} m clear height`,
            naturalLighting: 'Window daylight wash from primary opening',
            structuralObstacles: nextOpenings.filter((o) => o.type === 'door').map((o) => o.label),
            placementZones: ['Central seating zone', 'Window daylight zone', 'Perimeter wall storage'],
            confirmed: false,
          };

      return {
        projectName: baseName,
        sourceKind: 'upload',
        sampleId: null,
        planImageUrl: imageUrl,
        additionalImages: inferred?.additionalImages ?? prev.additionalImages,
        measurementUnit: inferred?.measurementUnit ?? prev.measurementUnit,
        roomType: inferred?.roomType ?? prev.roomType,
        requirements: inferred?.requirements ?? prev.requirements,
        dimensions: nextDims,
        openings: nextOpenings,
        analysis: nextAnalysis,
        detectedItems: nextItems,
        layouts: preset.layouts.map((l) => ({
          ...l,
          items: buildPlacedFromDetected(nextItems, nextDims, l.items),
          metrics: { ...l.metrics },
        })),
        selectedLayoutId: nextLayoutId,
        selectedMovementId:
          inferred?.recommendedMovementId || prev.selectedMovementId || 'scandinavian-modern',
        editorItems: buildPlacedFromDetected(nextItems, nextDims, nextLayout.items),
        appliedSuggestions: [],
        maxStepIndex: 1,
        savedAt: null,
      };
    });
    setHistory({ past: [], future: [] });
    const srcLabel = inferred?.modelSource ? ` via ${inferred.modelSource}` : '';
    showToast(`Analyzed "${baseName}"${srcLabel}`);
  };

  const setSelectedMovement = (movementId: string) => {
    const movement = getMovementById(movementId);
    setState((prev) => ({
      ...prev,
      selectedMovementId: movement.id,
      layouts: prev.layouts.map((l) => ({
        ...l,
        metrics: computeLayoutMetrics(l.items, prev.dimensions, prev.openings, movement.metricBias),
      })),
    }));
    showToast(`Selected ${movement.name} (${movement.period})`);
  };

  const setMeasurementUnit = (measurementUnit: MeasurementUnit) =>
    setState((prev) => ({ ...prev, measurementUnit }));

  const setRoomType = (roomType: RoomType) =>
    setState((prev) => ({ ...prev, roomType }));

  const setRequirements = (requirements: string) =>
    setState((prev) => ({ ...prev, requirements }));

  const addAdditionalImage = (imageUrl: string) =>
    setState((prev) => ({ ...prev, additionalImages: [...prev.additionalImages, imageUrl] }));

  const removeAdditionalImage = (index: number) =>
    setState((prev) => ({
      ...prev,
      additionalImages: prev.additionalImages.filter((_, i) => i !== index),
    }));

  const updateAnalysis = (patch: Partial<RoomArchitecturalAnalysis>) =>
    setState((prev) => ({ ...prev, analysis: { ...prev.analysis, ...patch } }));

  const confirmAnalysis = () =>
    setState((prev) => ({
      ...prev,
      analysis: { ...prev.analysis, confirmed: true },
      maxStepIndex: Math.max(prev.maxStepIndex, 2),
    }));

  const addOpening = (opening: Omit<RoomOpening, 'id'>) =>
    setState((prev) => ({
      ...prev,
      openings: [...prev.openings, { ...opening, id: `${opening.type}-${Date.now()}` }],
    }));

  const removeOpening = (id: string) =>
    setState((prev) => ({
      ...prev,
      openings: prev.openings.filter((o) => o.id !== id),
    }));

  const updateDimensions = (patch: Partial<RoomDimensions>) => {
    setState((prev) => ({
      ...prev,
      dimensions: { ...prev.dimensions, ...patch },
    }));
  };

  const toggleDetectedItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      detectedItems: prev.detectedItems.map((item) =>
        item.id === id ? { ...item, included: !item.included } : item
      ),
    }));
  };

  const addDetectedItem = (item: {
    name: string;
    category: FurnitureCategory;
    widthCm: number;
    depthCm: number;
  }) => {
    const id = `custom-${Date.now()}`;
    const iconByCat: Record<FurnitureCategory, string> = {
      Seating: 'chair',
      Tables: 'table_restaurant',
      Beds: 'bed',
      Storage: 'shelves',
      Decor: 'potted_plant',
    };
    setState((prev) => ({
      ...prev,
      detectedItems: [
        ...prev.detectedItems,
        {
          id,
          name: item.name,
          category: item.category,
          widthCm: item.widthCm,
          depthCm: item.depthCm,
          included: true,
          icon: iconByCat[item.category],
          overlayBox: {
            topPct: 40 + ((prev.detectedItems.length * 7) % 25),
            leftPct: 35 + ((prev.detectedItems.length * 9) % 25),
            widthPct: 16,
            heightPct: 14,
          },
        },
      ],
    }));
    showToast(`Added "${item.name}" to room`);
  };

  const generateLayouts = () => {
    const snapshotDetected = state.detectedItems;
    const snapshotDims = state.dimensions;
    const snapshotOpenings = state.openings;
    const snapshotBias = getMovementById(state.selectedMovementId).metricBias;

    setState((prev) => {
      const basePreset = SAMPLE_PRESETS.find((s) => s.id === prev.sampleId) ?? SAMPLE_PRESETS[0];
      const bias = getMovementById(prev.selectedMovementId).metricBias;
      const nextLayouts: LayoutAlternative[] = basePreset.layouts.map((layout, idx) => {
        const items = buildPlacedFromDetected(prev.detectedItems, prev.dimensions, layout.items);
        const computed = computeLayoutMetrics(items, prev.dimensions, prev.openings, bias);
        const previewFallback = Object.values(LAYOUT_PREVIEW_IMAGES)[idx] ?? layout.previewImageUrl;
        return {
          ...layout,
          previewImageUrl: layout.previewImageUrl || previewFallback,
          items,
          metrics: {
            movement: Math.min(99, Math.max(60, Math.round((computed.movement + layout.metrics.movement) / 2))),
            light: Math.min(99, Math.max(60, Math.round((computed.light + layout.metrics.light) / 2))),
            space: Math.min(99, Math.max(60, Math.round((computed.space + layout.metrics.space) / 2))),
            total: Math.min(99, Math.max(60, Math.round((computed.total + layout.metrics.total) / 2))),
          },
        };
      });

      const firstLayout = nextLayouts[0];
      return {
        ...prev,
        layouts: nextLayouts,
        selectedLayoutId: firstLayout.id,
        editorItems: firstLayout.items.map((i) => ({ ...i })),
        appliedSuggestions: [],
        maxStepIndex: Math.max(prev.maxStepIndex, 3),
      };
    });
    setHistory({ past: [], future: [] });

    apiClient
      .generateLayouts({
        detected_items: snapshotDetected,
        dimensions: snapshotDims,
        openings: snapshotOpenings,
        movement_bias: snapshotBias,
      })
      .then((res) => {
        if (!res?.layouts?.length) return;
        const previewById: Record<string, string> = {
          'open-flow': LAYOUT_PREVIEW_IMAGES.openFlow,
          'cozy-corner': LAYOUT_PREVIEW_IMAGES.cozyCorner,
          'daylight-first': LAYOUT_PREVIEW_IMAGES.daylightFirst,
          'social-hub': LAYOUT_PREVIEW_IMAGES.socialHub,
        };
        setState((prev) => {
          const merged = res.layouts.map((l) => ({
            id: l.id,
            name: l.name,
            description: l.description,
            previewImageUrl: previewById[l.id] || LAYOUT_PREVIEW_IMAGES.openFlow,
            items: l.items as PlacedFurnitureItem[],
            metrics: l.metrics,
          }));
          return {
            ...prev,
            layouts: merged,
            selectedLayoutId: merged[0].id,
            editorItems: merged[0].items.map((i) => ({ ...i })),
          };
        });
      })
      .catch(() => {
        // Local scoring fallback active
      });
  };

  const selectLayoutForEditor = (layoutId: string) => {
    setState((prev) => {
      const found = prev.layouts.find((l) => l.id === layoutId) ?? prev.layouts[0];
      return {
        ...prev,
        selectedLayoutId: found.id,
        editorItems: found.items.map((i) => ({ ...i })),
        appliedSuggestions: [],
        maxStepIndex: Math.max(prev.maxStepIndex, 4),
      };
    });
    setHistory({ past: [], future: [] });
  };

  const updateEditorItems = (items: PlacedFurnitureItem[], recordHistory = true) => {
    if (recordHistory) {
      setHistory((h) => ({
        past: [...h.past.slice(-24), state.editorItems.map((i) => ({ ...i }))],
        future: [],
      }));
    }
    setState((prev) => {
      const bias = getMovementById(prev.selectedMovementId).metricBias;
      return {
        ...prev,
        editorItems: items,
        layouts: prev.layouts.map((l) =>
          l.id === prev.selectedLayoutId
            ? {
                ...l,
                items,
                metrics: computeLayoutMetrics(items, prev.dimensions, prev.openings, bias),
              }
            : l
        ),
      };
    });
  };

  const commitHistorySnapshot = (previousItems: PlacedFurnitureItem[]) => {
    setHistory((h) => ({
      past: [...h.past.slice(-24), previousItems.map((i) => ({ ...i }))],
      future: [],
    }));
  };

  const undoEditor = () => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      const nextPast = h.past.slice(0, -1);
      setState((prev) => ({ ...prev, editorItems: previous }));
      return {
        past: nextPast,
        future: [state.editorItems.map((i) => ({ ...i })), ...h.future],
      };
    });
  };

  const redoEditor = () => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      const nextFuture = h.future.slice(1);
      setState((prev) => ({ ...prev, editorItems: next }));
      return {
        past: [...h.past, state.editorItems.map((i) => ({ ...i }))],
        future: nextFuture,
      };
    });
  };

  const applyAISuggestion = (suggestion: AISuggestion) => {
    if (suggestion.verifiedOnly || !suggestion.targetItemId || !suggestion.applyMove) return;
    const { dx, dy, dRot } = suggestion.applyMove;
    const nextItems = state.editorItems.map((item) => {
      if (item.id !== suggestion.targetItemId) return item;
      return {
        ...item,
        x: Number(Math.min(Math.max(item.x + dx, 0.45), state.dimensions.width - 0.45).toFixed(2)),
        y: Number(Math.min(Math.max(item.y + dy, 0.45), state.dimensions.length - 0.45).toFixed(2)),
        rotation: (((item.rotation + dRot) % 360) + 360) % 360,
      };
    });
    setHistory((h) => ({
      past: [...h.past.slice(-24), state.editorItems.map((i) => ({ ...i }))],
      future: [],
    }));
    setState((prev) => ({
      ...prev,
      editorItems: nextItems,
      appliedSuggestions: [...prev.appliedSuggestions, suggestion.id],
    }));
    showToast(`Applied: ${suggestion.deltaLabel}`);
  };

  const runReoptimize = () => {
    const nextItems = reoptimizeItems(state.editorItems, state.dimensions);
    updateEditorItems(nextItems, true);
    showToast('Layout re-optimized for clearances & daylight');
  };

  const saveProject = () => {
    const savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setState((prev) => {
      apiClient
        .saveProject({
          id: prev.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'roomfit-project',
          name: prev.projectName,
          source_kind: prev.sourceKind,
          dimensions: prev.dimensions,
          openings: prev.openings,
          detected_items: prev.detectedItems,
          selected_layout_id: prev.selectedLayoutId,
          selected_movement_id: prev.selectedMovementId,
          editor_items: prev.editorItems,
        })
        .catch(() => {});
      return { ...prev, savedAt };
    });
    showToast(`Project "${state.projectName}" saved at ${savedAt}`);
  };

  const resetProject = () => {
    const fresh = createInitialState();
    setState(fresh);
    setHistory({ past: [], future: [] });
    localStorage.removeItem(STORAGE_KEY);
  };

  const markStepReached = (stepIndex: number) => {
    setState((prev) =>
      stepIndex > prev.maxStepIndex ? { ...prev, maxStepIndex: stepIndex } : prev
    );
  };

  const selectedMovement = useMemo(
    () => getMovementById(state.selectedMovementId),
    [state.selectedMovementId]
  );

  const selectedLayout = useMemo(
    () => state.layouts.find((l) => l.id === state.selectedLayoutId) ?? state.layouts[0],
    [state.layouts, state.selectedLayoutId]
  );

  const liveMetrics = useMemo(
    () => computeLayoutMetrics(state.editorItems, state.dimensions, state.openings, selectedMovement.metricBias),
    [state.editorItems, state.dimensions, state.openings, selectedMovement.metricBias]
  );

  const aiSuggestions = useMemo(
    () => generateAISuggestions(state.editorItems, state.dimensions, state.appliedSuggestions),
    [state.editorItems, state.dimensions, state.appliedSuggestions]
  );

  return (
    <ProjectContext.Provider
      value={{
        ...state,
        liveMetrics,
        aiSuggestions,
        selectedLayout,
        selectedMovement,
        canUndo: history.past.length > 0,
        canRedo: history.future.length > 0,
        toastMessage,
        clearToast: () => setToastMessage(null),
        setSelectedMovement,
        setMeasurementUnit,
        setRoomType,
        setRequirements,
        addAdditionalImage,
        removeAdditionalImage,
        updateAnalysis,
        confirmAnalysis,
        addOpening,
        removeOpening,
        selectSample,
        uploadCustomPlan,
        updateDimensions,
        toggleDetectedItem,
        addDetectedItem,
        generateLayouts,
        selectLayoutForEditor,
        updateEditorItems,
        commitHistorySnapshot,
        undoEditor,
        redoEditor,
        applyAISuggestion,
        runReoptimize,
        saveProject,
        resetProject,
        markStepReached,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
};

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject must be used inside ProjectProvider');
  return ctx;
}
