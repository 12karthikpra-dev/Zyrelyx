import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getMovementById } from '../data/movements';
import { buildPresetLayouts, getCatalogItem, SAMPLE_PRESETS } from '../data/presets';
import type {
  AISuggestion,
  DesignMovement,
  DetectedItem,
  FurnitureCategory,
  LayoutMetrics,
  LayoutOption,
  OverlaySettings,
  PlacedFurnitureItem,
  ProjectState,
  RoomDimensions,
  RoomOpening,
  ThemeIntensity,
} from '../types/roomfit';
import { DEFAULT_OVERLAYS, STORAGE_KEY } from '../utils/constants';
import {
  computeLayoutMetrics,
  generateAISuggestions,
  reoptimizeItems,
} from '../utils/scoring';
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
  selectedMovement: DesignMovement;
  liveMetrics: LayoutMetrics;
  aiSuggestions: AISuggestion[];
  canUndo: boolean;
  canRedo: boolean;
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
    },
  ) => void;
  updateDimensions: (dims: Partial<RoomDimensions>) => void;
  toggleDetectedItem: (id: string) => void;
  addCustomDetectedItem: (item: {
    name: string;
    category: FurnitureCategory;
    widthM: number;
    depthM: number;
    heightM: number;
  }) => void;
  generateLayouts: () => void;
  selectLayout: (layoutId: string) => void;
  selectMovement: (movementId: string) => void;
  applyDesignRequirement: (requirement: string) => RequirementMatchResult;
  setThemeIntensity: (intensity: ThemeIntensity | undefined) => void;
  toggleOverlay: (key: keyof OverlaySettings) => void;
  addFurnitureToEditor: (catalogId: string, x?: number, y?: number) => void;
  updateEditorItems: (items: PlacedFurnitureItem[], commitHistory?: boolean) => void;
  rotateEditorItem: (id: string, deltaDeg: number) => void;
  deleteEditorItem: (id: string) => void;
  applyAISuggestion: (suggestionId: string) => void;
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

function detectedToPlaced(det: DetectedItem[]): PlacedFurnitureItem[] {
  return det
    .filter((d) => d.included)
    .map((d) => {
      const cat = getCatalogItem(d.catalogId);
      return {
        id: d.id,
        catalogId: d.catalogId,
        name: d.name,
        category: d.category,
        widthM: d.widthM,
        depthM: d.depthM,
        heightM: d.heightM,
        shape: cat.shape,
        colorRole: cat.colorRole,
        x: d.x,
        y: d.y,
        rotation: d.rotation,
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
  const preset = SAMPLE_PRESETS.find((p) => p.id === sampleId) ?? SAMPLE_PRESETS[0];
  const movement = getMovementById(preset.defaultMovementId);
  const placed = detectedToPlaced(preset.detectedItems);
  const layouts = buildPresetLayouts(placed, preset.dimensions, preset.openings, movement.metricBias, movement);
  const firstLayout = layouts[0];

  return {
    projectName: preset.name,
    sourceKind: 'sample',
    sampleId: preset.id,
    planImageUrl: createBlueprintPlaceholderSvg(preset.name, preset.dimensions),
    dimensions: { ...preset.dimensions },
    openings: preset.openings.map((o) => ({ ...o })),
    detectedItems: preset.detectedItems.map((d) => ({ ...d })),
    layouts,
    selectedLayoutId: firstLayout.id,
    selectedMovementId: preset.defaultMovementId,
    editorItems: firstLayout.items.map((i) => ({ ...i })),
    appliedSuggestions: [],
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
    return {
      ...base,
      ...parsed,
      overlays: {
        ...DEFAULT_OVERLAYS,
        ...(parsed.overlays ?? {}),
      },
    };
  } catch {
    return createInitialState();
  }
}

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ProjectState>(() => loadSavedState());
  const [history, setHistory] = useState<EditorHistory>({ past: [], future: [] });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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
        selectedMovement.metricBias
      ),
    [state.editorItems, state.dimensions, state.openings, selectedMovement.metricBias]
  );

  const aiSuggestions = useMemo(
    () =>
      generateAISuggestions(
        state.editorItems,
        state.dimensions,
        state.openings,
        selectedMovement
      ),
    [selectedMovement, state.editorItems, state.dimensions, state.openings]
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
      },
    ) => {
      const fallback = SAMPLE_PRESETS[0];
      const nextDims = extracted?.dimensions ?? { ...fallback.dimensions };
      const nextOpenings = extracted?.openings ?? fallback.openings.map((o) => ({ ...o }));
      const nextDetected = extracted?.detectedItems ?? [];
      const movement = getMovementById(extracted?.recommendedMovementId || state.selectedMovementId);
      const placed = detectedToPlaced(nextDetected);
      const layouts = buildPresetLayouts(placed, nextDims, nextOpenings, movement.metricBias, movement);
      setState((prev) => ({
        ...prev,
        projectName: fileName.replace(/\.[^/.]+$/, '') || 'Custom Floor Plan',
        sourceKind: 'upload',
        sampleId: '',
        planImageUrl: dataUrl,
        dimensions: nextDims,
        openings: nextOpenings,
        detectedItems: nextDetected,
        selectedMovementId: movement.id,
        layouts,
        selectedLayoutId: layouts[0].id,
        editorItems: layouts[0].items.map((i) => ({ ...i })),
        appliedSuggestions: [],
        maxStepIndex: Math.max(prev.maxStepIndex, 2),
        savedAt: new Date().toISOString(),
      }));
      setHistory({ past: [], future: [] });
      showToast(`Imported ${fileName} (${nextDetected.length} items)`);
    },
    [showToast, state.selectedMovementId]
  );

  const updateDimensions = useCallback((dims: Partial<RoomDimensions>) => {
    setState((prev) => ({
      ...prev,
      dimensions: {
        widthM: Math.min(20, Math.max(1.5, dims.widthM ?? prev.dimensions.widthM)),
        lengthM: Math.min(20, Math.max(1.5, dims.lengthM ?? prev.dimensions.lengthM)),
        heightM: Math.min(6, Math.max(2.0, dims.heightM ?? prev.dimensions.heightM)),
      },
      savedAt: new Date().toISOString(),
    }));
  }, []);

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
    }) => {
      const catDefault =
        item.category === 'Beds'
          ? 'queen-bed'
          : item.category === 'Tables'
          ? 'coffee-table'
          : item.category === 'Storage'
          ? 'bookshelf'
          : item.category === 'Decor'
          ? 'floor-plant'
          : 'lounge-chair';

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
          },
        ],
        savedAt: new Date().toISOString(),
      }));
      showToast(`Added ${item.name}`);
    },
    [showToast]
  );

  const generateLayouts = useCallback(() => {
    setState((prev) => {
      const movement = getMovementById(prev.selectedMovementId);
      const placed = detectedToPlaced(prev.detectedItems);
      const layouts = buildPresetLayouts(
        placed,
        prev.dimensions,
        prev.openings,
        movement.metricBias,
        movement
      );
      return {
        ...prev,
        layouts,
        selectedLayoutId: layouts[0].id,
        editorItems: layouts[0].items.map((i) => ({ ...i })),
        maxStepIndex: Math.max(prev.maxStepIndex, 4),
        savedAt: new Date().toISOString(),
      };
    });
  }, []);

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
        const adaptedLayouts = prev.layouts.map((l) => {
          const styledItems = reoptimizeItems(l.items, prev.dimensions, prev.openings, movement);
          return {
            ...l,
            items: styledItems,
            metrics: computeLayoutMetrics(
              styledItems,
              prev.dimensions,
              prev.openings,
              movement.metricBias
            ),
          };
        });
        const adaptedEditor = reoptimizeItems(prev.editorItems, prev.dimensions, prev.openings, movement);
        return {
          ...prev,
          selectedMovementId: movement.id,
          layouts: adaptedLayouts,
          editorItems: adaptedEditor,
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Applied ${movement.name} (${movement.family})`);
    },
    [showToast]
  );

  const applyDesignRequirement = useCallback(
    (requirement: string): RequirementMatchResult => {
      const match = interpretStyleRequirement(requirement);
      const movement = match.movement;
      setState((prev) => {
        const placed = detectedToPlaced(prev.detectedItems);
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
    (catalogId: string, x?: number, y?: number) => {
      const cat = getCatalogItem(catalogId);
      setState((prev) => {
        pushHistory(prev.editorItems);
        const newItem: PlacedFurnitureItem = {
          id: `${cat.id}-${Date.now()}`,
          catalogId: cat.id,
          name: cat.name,
          category: cat.category,
          widthM: cat.widthM,
          depthM: cat.depthM,
          heightM: cat.heightM,
          shape: cat.shape,
          colorRole: cat.colorRole,
          x: x ?? Number((prev.dimensions.widthM * 0.5).toFixed(2)),
          y: y ?? Number((prev.dimensions.lengthM * 0.5).toFixed(2)),
          rotation: 0,
        };
        return {
          ...prev,
          editorItems: [...prev.editorItems, newItem],
          savedAt: new Date().toISOString(),
        };
      });
      showToast(`Added ${cat.name}`);
    },
    [pushHistory, showToast]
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

  const reoptimizeEditor = useCallback(() => {
    setState((prev) => {
      pushHistory(prev.editorItems);
      const movement = getMovementById(prev.selectedMovementId);
      const nextItems = reoptimizeItems(prev.editorItems, prev.dimensions, prev.openings, movement);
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
    selectedMovement,
    liveMetrics,
    aiSuggestions,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    toastMessage,
    showToast,
    loadSamplePreset,
    uploadCustomPlan,
    updateDimensions,
    toggleDetectedItem,
    addCustomDetectedItem,
    generateLayouts,
    selectLayout,
    selectMovement,
    applyDesignRequirement,
    setThemeIntensity,
    toggleOverlay,
    addFurnitureToEditor,
    updateEditorItems,
    rotateEditorItem,
    deleteEditorItem,
    applyAISuggestion,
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
