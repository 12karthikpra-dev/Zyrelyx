import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getMovementById } from '../data/movements';
import { buildPlacedFromDetected, LAYOUT_PREVIEW_IMAGES, SAMPLE_PRESETS } from '../data/presets';
import {
  AISuggestion,
  DesignMovement,
  DetectedFurnitureItem,
  FurnitureCategory,
  LayoutAlternative,
  LayoutMetrics,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
} from '../types/roomfit';
import { computeLayoutMetrics, generateAISuggestions, reoptimizeItems } from '../utils/scoring';

const STORAGE_KEY = 'roomfit_ai_project_v1';

interface ProjectState {
  projectName: string;
  sourceKind: 'sample' | 'upload';
  sampleId: 'nordic-living' | 'primary-bedroom' | 'compact-studio' | null;
  planImageUrl: string;
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  detectedItems: DetectedFurnitureItem[];
  layouts: LayoutAlternative[];
  selectedLayoutId: string;
  selectedMovementId: string;
  editorItems: PlacedFurnitureItem[];
  appliedSuggestions: string[];
  maxStepIndex: number; // 0: Upload, 1: Review, 2: Layouts, 3: Edit, 4: Export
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
  selectSample: (sampleId: 'nordic-living' | 'primary-bedroom' | 'compact-studio') => void;
  uploadCustomPlan: (fileName: string, imageUrl: string) => void;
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
    dimensions: { ...preset.dimensions },
    openings: preset.openings.map((o) => ({ ...o })),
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
    const parsed = JSON.parse(raw) as ProjectState;
    if (!parsed || !parsed.dimensions || !Array.isArray(parsed.layouts)) {
      return createInitialState();
    }
    return {
      ...parsed,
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
      dimensions: { ...preset.dimensions },
      openings: preset.openings.map((o) => ({ ...o })),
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

  const uploadCustomPlan = (fileName: string, imageUrl: string) => {
    const baseName = fileName.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Custom Floor Plan';
    const preset = SAMPLE_PRESETS[0];
    setState((prev) => ({
      projectName: baseName,
      sourceKind: 'upload',
      sampleId: null,
      planImageUrl: imageUrl,
      dimensions: { ...preset.dimensions },
      openings: preset.openings.map((o) => ({ ...o })),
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
    showToast(`Detected 5 furniture items in "${baseName}"`);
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
    showToast(`Applied ${movement.name} (${movement.period})`);
  };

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
    setState((prev) => {
      const basePreset = SAMPLE_PRESETS.find((s) => s.id === prev.sampleId) ?? SAMPLE_PRESETS[0];
      const bias = getMovementById(prev.selectedMovementId).metricBias;
      const nextLayouts: LayoutAlternative[] = basePreset.layouts.map((layout, idx) => {
        const items = buildPlacedFromDetected(prev.detectedItems, prev.dimensions, layout.items);
        const computed = computeLayoutMetrics(items, prev.dimensions, prev.openings, bias);
        // Keep distinct profile character per alternative while reflecting actual items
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
        maxStepIndex: Math.max(prev.maxStepIndex, 2),
      };
    });
    setHistory({ past: [], future: [] });
  };

  const selectLayoutForEditor = (layoutId: string) => {
    setState((prev) => {
      const found = prev.layouts.find((l) => l.id === layoutId) ?? prev.layouts[0];
      return {
        ...prev,
        selectedLayoutId: found.id,
        editorItems: found.items.map((i) => ({ ...i })),
        appliedSuggestions: [],
        maxStepIndex: Math.max(prev.maxStepIndex, 3),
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
      setState((prev) => ({
        ...prev,
        editorItems: previous,
      }));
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
      setState((prev) => ({
        ...prev,
        editorItems: next,
      }));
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
    setState((prev) => ({ ...prev, savedAt }));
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
