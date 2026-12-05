import { getMovementById } from '../data/movements';
import { getDefaultReferenceFor, inferReferenceGroupStrict } from '../data/furnitureReferences';
import { SAMPLE_PRESETS, buildPresetLayouts, getCatalogItem } from '../data/presets';
import type {
  DesignMovement,
  DetectedItem,
  FurnitureCustomColors,
  FurnitureReferenceGroup,
  FurnitureShape,
  LayoutOption,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
  RoomType,
  RoomZone,
} from '../types/roomfit';
import { inferRoomTypeFromDetections } from '../utils/houseBuilder';
import { computeLayoutMetrics } from '../utils/scoring';
import { adaptItemsToStyleGrammar } from '../utils/styleIntelligence';
import type {
  BackendLayoutResponseItem,
  BackendProjectRecord,
  ExtractedRoomRegion,
  InferDetectionBox,
  InferResponse,
  RoomfitClass,
} from './types';

const CLASS_TO_CATALOG: Record<RoomfitClass, string> = {
  wall: 'bookshelf',
  door: 'side-table',
  window: 'side-table',
  bed: 'queen-bed',
  sofa: 'sofa-3',
  table: 'coffee-table',
  chair: 'lounge-chair',
  wardrobe: 'wardrobe',
  desk: 'oak-desk',
};

export function toBackendDimensions(d: RoomDimensions) {
  return { width: d.widthM, length: d.lengthM, height: d.heightM };
}

export function toBackendOpenings(openings: RoomOpening[], dims: RoomDimensions) {
  return openings.map((o) => {
    const wallSpan = o.wall === 'top' || o.wall === 'bottom' ? dims.widthM : dims.lengthM;
    return {
      id: o.id,
      type: o.kind,
      wall: o.wall,
      offsetRatio: wallSpan > 0 ? Number((o.offsetM / wallSpan).toFixed(3)) : 0.2,
      widthM: o.widthM,
    };
  });
}

export function toBackendItems(items: Array<PlacedFurnitureItem | DetectedItem>) {
  return items.map((it) => ({
    id: it.id,
    name: it.name,
    category: it.category,
    widthCm: Math.round(it.widthM * 100),
    depthCm: Math.round(it.depthM * 100),
    x: it.x,
    y: it.y,
    rotation: it.rotation,
    included: 'included' in it ? it.included : true,
    variant: 'shape' in it ? it.shape : getCatalogItem(it.catalogId).shape,
    referenceId: it.referenceId,
    referenceImageUrl: it.referenceImageUrl,
    referenceGroup: it.referenceGroup,
    variantTag: it.variantTag,
    customColors: it.customColors,
  }));
}

export function fromBackendLayout(
  raw: BackendLayoutResponseItem,
  dims: RoomDimensions,
  openings: RoomOpening[],
  movementBias?: { movement?: number; light?: number; space?: number },
  movement?: DesignMovement,
  detectedById?: Record<string, DetectedItem>,
): LayoutOption {
  const rawItems: PlacedFurnitureItem[] = raw.items.map((it, idx) => {
    const id = String(it.id ?? `item-${idx}`);
    const prevDet = detectedById?.[id];
    const variant = String(prevDet?.catalogId ?? it.variant ?? 'chair');
    const cat = getCatalogItem(
      variant === 'sofa' || variant === 'sofa-3'
        ? 'sofa-3'
        : variant === 'bed' || variant === 'queen-bed'
        ? 'queen-bed'
        : variant === 'desk' || variant === 'oak-desk'
        ? 'oak-desk'
        : variant === 'dining-table'
        ? 'dining-table'
        : variant === 'coffee-table' || variant === 'table'
        ? 'coffee-table'
        : variant === 'vanity' || variant === 'vanity-table'
        ? 'vanity-table'
        : variant === 'kitchen' || variant === 'kitchen-island'
        ? 'kitchen-island'
        : variant === 'nightstand' || variant === 'side-table'
        ? 'side-table'
        : variant === 'wardrobe'
        ? 'wardrobe'
        : variant === 'shelf' || variant === 'bookshelf'
        ? 'bookshelf'
        : variant === 'plant' || variant === 'floor-plant'
        ? 'floor-plant'
        : variant === 'lamp' || variant === 'floor-lamp'
        ? 'floor-lamp'
        : 'lounge-chair',
    );

    const shape: FurnitureShape =
      (prevDet ? getCatalogItem(prevDet.catalogId).shape : undefined) ??
      (it.variant === 'kitchen' ||
      it.variant === 'vanity' ||
      it.variant === 'dining-table' ||
      it.variant === 'coffee-table' ||
      it.variant === 'nightstand'
        ? (it.variant as FurnitureShape)
        : cat.shape);
    const name = String(prevDet?.name ?? it.name ?? cat.name);
    const refGroup =
      prevDet?.referenceGroup ??
      (it.referenceGroup as FurnitureReferenceGroup | undefined) ??
      cat.referenceGroup ??
      inferReferenceGroupStrict({ shape, catalogId: cat.id, name }) ??
      undefined;
    const defRef = getDefaultReferenceFor(prevDet?.catalogId ?? cat.id, movement?.id);

    return {
      id,
      catalogId: prevDet?.catalogId ?? cat.id,
      name,
      category: prevDet?.category ?? ((it.category as PlacedFurnitureItem['category']) ?? cat.category),
      widthM: prevDet?.widthM ?? Number(((Number(it.widthCm) || cat.widthM * 100) / 100).toFixed(2)),
      depthM: prevDet?.depthM ?? Number(((Number(it.depthCm) || cat.depthM * 100) / 100).toFixed(2)),
      heightM: prevDet?.heightM ?? cat.heightM,
      shape,
      colorRole: cat.colorRole,
      x: Number(it.x ?? dims.widthM * 0.5),
      y: Number(it.y ?? dims.lengthM * 0.5),
      rotation: Number(it.rotation ?? 0),
      referenceId: prevDet?.referenceId ?? (it.referenceId as string | undefined) ?? defRef?.id,
      referenceImageUrl:
        prevDet?.referenceImageUrl ?? (it.referenceImageUrl as string | undefined) ?? defRef?.imageUrl,
      referenceGroup: refGroup,
      variantTag: prevDet?.variantTag ?? (it.variantTag as string | undefined) ?? defRef?.variantTag,
      customColors:
        prevDet?.customColors ??
        (it.customColors as FurnitureCustomColors | undefined) ??
        defRef?.finishColors,
    };
  });

  const items = movement ? adaptItemsToStyleGrammar(rawItems, dims, openings, movement) : rawItems;

  // Compute local metrics so status badge and thresholds remain consistent
  const metrics = computeLayoutMetrics(items, dims, openings, movementBias ?? movement?.metricBias);
  return {
    id: raw.id,
    name: raw.name,
    strategy: raw.name,
    description: raw.description,
    items,
    metrics,
  };
}

export function detectionsToRoomGeometry(
  detections: InferDetectionBox[],
  dims: RoomDimensions,
  movementId = 'scandinavian',
  idPrefix = ''
): { openings: RoomOpening[]; detectedItems: DetectedItem[] } {
  const openings: RoomOpening[] = [];
  const detectedItems: DetectedItem[] = [];

  detections.forEach((box, idx) => {
    const [nx, ny, nw, nh] = box.bbox_norm;
    if (box.class_name === 'wall') return;
    if (box.class_name === 'door' || box.class_name === 'window') {
      const wall =
        ny < 0.15 ? 'top' : ny > 0.85 ? 'bottom' : nx < 0.15 ? 'left' : 'right';
      openings.push({
        id: `${idPrefix}${box.id || `op-${idx}`}`,
        kind: box.class_name,
        wall,
        offsetM: Number(
          (
            (wall === 'top' || wall === 'bottom' ? nx : ny) *
            (wall === 'top' || wall === 'bottom' ? dims.widthM : dims.lengthM)
          ).toFixed(2)
        ),
        widthM: Number(
          Math.max(0.7, (wall === 'top' || wall === 'bottom' ? nw : nh) * dims.widthM).toFixed(2)
        ),
      });
      return;
    }

    const cat = getCatalogItem(CLASS_TO_CATALOG[box.class_name] ?? 'lounge-chair');
    const defRef = getDefaultReferenceFor(cat.id, movementId);
    detectedItems.push({
      id: `${idPrefix}${box.id || `det-${idx}`}`,
      catalogId: cat.id,
      name: cat.name,
      category: cat.category,
      widthM: Number(Math.max(0.38, Math.min(dims.widthM * 0.72, nw * dims.widthM)).toFixed(2)),
      depthM: Number(Math.max(0.38, Math.min(dims.lengthM * 0.72, nh * dims.lengthM)).toFixed(2)),
      heightM: cat.heightM,
      x: Number(Math.max(0.35, Math.min(dims.widthM - 0.35, (nx + nw / 2) * dims.widthM)).toFixed(2)),
      y: Number(Math.max(0.35, Math.min(dims.lengthM - 0.35, (ny + nh / 2) * dims.lengthM)).toFixed(2)),
      rotation: 0,
      included: true,
      confidence: box.confidence,
      referenceId: defRef?.id ?? cat.defaultReferenceId,
      referenceImageUrl: defRef?.imageUrl ?? cat.referenceImageUrl,
      referenceGroup: defRef?.group ?? cat.referenceGroup,
      variantTag: defRef?.variantTag ?? cat.variantTag,
      customColors: defRef?.finishColors,
    });
  });

  const resolvedOpenings: RoomOpening[] =
    openings.length > 0
      ? openings
      : [
          {
            id: `${idPrefix}op-door-1`,
            kind: 'door',
            wall: 'bottom',
            offsetM: Number((dims.widthM * 0.14).toFixed(2)),
            widthM: 0.9,
          },
          {
            id: `${idPrefix}op-win-1`,
            kind: 'window',
            wall: 'top',
            offsetM: Number((dims.widthM * 0.35).toFixed(2)),
            widthM: 1.5,
          },
        ];

  return { openings: resolvedOpenings, detectedItems };
}

export function inferResponseToReviewData(res: InferResponse): {
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  detectedItems: DetectedItem[];
  boxes: InferDetectionBox[];
} {
  const fallback = SAMPLE_PRESETS[0];
  const dims: RoomDimensions = res.dimensions_m
    ? {
        widthM: res.dimensions_m.widthM,
        lengthM: res.dimensions_m.lengthM,
        heightM: res.dimensions_m.heightM ?? 2.8,
      }
    : res.dimensions
    ? {
        widthM: res.dimensions.width,
        lengthM: res.dimensions.length,
        heightM: res.dimensions.height ?? 2.8,
      }
    : { ...fallback.dimensions };

  if (res.detections && res.detections.length > 0) {
    const { openings, detectedItems } = detectionsToRoomGeometry(
      res.detections,
      dims,
      res.recommended_movement_id ?? 'scandinavian'
    );
    return {
      dimensions: dims,
      openings,
      detectedItems,
      boxes: res.detections,
    };
  }

  // Fallback boxes synthesized from preset items when infer only returns dimensions
  const boxes: InferDetectionBox[] = fallback.detectedItems.map((it) => ({
    id: it.id,
    class_name:
      it.catalogId === 'sofa-3'
        ? 'sofa'
        : it.catalogId === 'coffee-table'
        ? 'table'
        : it.catalogId === 'bookshelf'
        ? 'wardrobe'
        : 'chair',
    bbox_norm: [
      (it.x - it.widthM / 2) / dims.widthM,
      (it.y - it.depthM / 2) / dims.lengthM,
      it.widthM / dims.widthM,
      it.depthM / dims.lengthM,
    ],
  }));

  return {
    dimensions: dims,
    openings: fallback.openings,
    detectedItems: fallback.detectedItems,
    boxes,
  };
}

function normalizeRoomType(rawType: string, detectedItems: DetectedItem[], name?: string): RoomType {
  const valid: RoomType[] = ['living', 'bedroom', 'kitchen', 'dining', 'study', 'vanity-dressing', 'studio'];
  if (valid.includes(rawType as RoomType)) return rawType as RoomType;
  return inferRoomTypeFromDetections(detectedItems, name).roomType;
}

export function buildRoomZoneFromData(params: {
  id: string;
  name: string;
  roomType: RoomType;
  boundsNorm?: [number, number, number, number];
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  detectedItems: DetectedItem[];
  movementId: string;
  dynamicsNote?: string;
}): RoomZone {
  const movement = getMovementById(params.movementId);
  const placedInput: PlacedFurnitureItem[] = params.detectedItems
    .filter((i) => i.included)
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
        referenceId: d.referenceId,
        referenceImageUrl: d.referenceImageUrl,
        referenceGroup: d.referenceGroup,
        variantTag: d.variantTag,
        customColors: d.customColors,
      };
    });
  const layouts = buildPresetLayouts(
    placedInput,
    params.dimensions,
    params.openings,
    movement.metricBias,
    movement
  );
  const best = layouts[0];
  return {
    id: params.id,
    name: params.name,
    roomType: params.roomType,
    boundsNorm: params.boundsNorm,
    dimensions: params.dimensions,
    openings: params.openings,
    detectedItems: params.detectedItems,
    layouts,
    selectedLayoutId: best?.id ?? 'daylight-first',
    selectedMovementId: movement.id,
    editorItems: best ? best.items.map((it) => ({ ...it })) : placedInput,
    appliedSuggestions: [],
    dynamicsNote: params.dynamicsNote,
  };
}

export function extractedRegionsToRoomZones(
  res: InferResponse,
  fallbackMovementId = 'scandinavian',
  fileName?: string
): RoomZone[] {
  const regions: ExtractedRoomRegion[] = res.rooms ?? [];
  if (regions.length > 0) {
    return regions.map((region, idx) => {
      const dims: RoomDimensions = {
        widthM: region.dimensions_m?.widthM ?? 4.8,
        lengthM: region.dimensions_m?.lengthM ?? 4.0,
        heightM: region.dimensions_m?.heightM ?? 2.8,
      };
      const moveId = region.recommended_movement_id ?? res.recommended_movement_id ?? fallbackMovementId;
      const { openings, detectedItems } = detectionsToRoomGeometry(
        region.detections ?? [],
        dims,
        moveId,
        `r${idx + 1}-`
      );
      const roomType = normalizeRoomType(region.room_type, detectedItems, region.name || fileName);
      const safeItems =
        detectedItems.length > 0
          ? detectedItems
          : SAMPLE_PRESETS[0].detectedItems.slice(0, 3).map((d, k) => ({
              ...d,
              id: `r${idx + 1}-seed-${k + 1}`,
              x: Number(Math.min(dims.widthM - 0.6, d.x * (dims.widthM / 5.5)).toFixed(2)),
              y: Number(Math.min(dims.lengthM - 0.6, d.y * (dims.lengthM / 4.2)).toFixed(2)),
            }));
      return buildRoomZoneFromData({
        id: region.id || `room-${idx + 1}`,
        name: region.name || `Room ${idx + 1}`,
        roomType,
        boundsNorm: region.bounds_norm,
        dimensions: dims,
        openings,
        detectedItems: safeItems,
        movementId: moveId,
        dynamicsNote: region.dynamics_note,
      });
    });
  }

  const single = inferResponseToReviewData(res);
  const inferred = inferRoomTypeFromDetections(single.detectedItems, fileName);
  return [
    buildRoomZoneFromData({
      id: `room-${Date.now()}`,
      name: inferred.defaultName,
      roomType: inferred.roomType,
      boundsNorm: [0.04, 0.04, 0.92, 0.92],
      dimensions: single.dimensions,
      openings: single.openings,
      detectedItems: single.detectedItems,
      movementId: res.recommended_movement_id ?? fallbackMovementId,
    }),
  ];
}

export function projectToBackendRecord(
  id: string,
  name: string,
  sourceKind: string,
  imagePath: string | null,
  dims: RoomDimensions,
  openings: RoomOpening[],
  detected: DetectedItem[],
  selectedLayoutId: string,
  selectedMovementId: string,
  editorItems: PlacedFurnitureItem[]
): BackendProjectRecord {
  return {
    id,
    name,
    source_kind: sourceKind,
    image_path: imagePath,
    dimensions: toBackendDimensions(dims),
    openings: toBackendOpenings(openings, dims),
    detected_items: toBackendItems(detected),
    selected_layout_id: selectedLayoutId,
    selected_movement_id: selectedMovementId,
    editor_items: toBackendItems(editorItems),
  };
}

export function buildLocalFallbackLayouts(
  items: PlacedFurnitureItem[],
  dims: RoomDimensions,
  openings: RoomOpening[],
  bias?: { movement?: number; light?: number; space?: number },
  movement?: DesignMovement
): LayoutOption[] {
  return buildPresetLayouts(items, dims, openings, bias, movement);
}
