import { apiClient } from '../api/client';
import type { AIParameterPatch, RedesignProposal } from '../api/types';
import { getDefaultReferenceFor, getReferenceById } from '../data/furnitureReferences';
import { getMovementById } from '../data/movements';
import { getCatalogItem } from '../data/presets';
import type {
  DesignMovement,
  FloorFinish,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
  RoomType,
} from '../types/roomfit';
import { evaluateRoomAesthetics, rethemeItemsToMovement, suggestWallColorFromSofa } from './aestheticMatcher';
import { generateArchitecturalLayouts, solveAutoArrangeLayout } from './layoutSolver';
import { computeLayoutMetrics, validateLayoutGeometry } from './scoring';
import { interpretStyleRequirement } from './styleIntelligence';

const KNOWN_FLOORS = new Set<FloorFinish>([
  'oak-planks',
  'concrete',
  'terrazzo',
  'parquet',
  'marble',
  'white-plane',
  'stone-tatami',
  'terracotta',
  'distressed-wood',
]);

/**
 * Validates and clamps any AIParameterPatch against canonical IDs and actual room dimensions.
 */
export function sanitizeAIPatch(
  rawPatch: AIParameterPatch,
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
): AIParameterPatch {
  const lockedIds = new Set<string>([
    ...items.filter((i) => i.locked).map((i) => i.id),
    ...(rawPatch.lockedItemIds ?? []).filter((id) => items.some((i) => i.id === id)),
  ]);

  const floorFinish =
    rawPatch.floorFinish && KNOWN_FLOORS.has(rawPatch.floorFinish as FloorFinish)
      ? (rawPatch.floorFinish as FloorFinish)
      : undefined;

  const itemUpdates = (rawPatch.itemUpdates ?? [])
    .filter((u) => items.some((it) => it.id === u.id) && !lockedIds.has(u.id))
    .map((u) => {
      const base = items.find((it) => it.id === u.id)!;
      const hw = base.widthM / 2 + 0.1;
      const hd = base.depthM / 2 + 0.1;
      return {
        ...u,
        x:
          u.x !== undefined
            ? Number(Math.max(hw, Math.min(dimensions.widthM - hw, u.x)).toFixed(2))
            : undefined,
        y:
          u.y !== undefined
            ? Number(Math.max(hd, Math.min(dimensions.lengthM - hd, u.y)).toFixed(2))
            : undefined,
        rotation: u.rotation !== undefined ? ((Math.round(u.rotation / 15) * 15) % 360 + 360) % 360 : undefined,
        referenceId: u.referenceId && getReferenceById(u.referenceId) ? u.referenceId : undefined,
      };
    });

  const addItems = (rawPatch.addItems ?? []).map((a) => {
    const cat = getCatalogItem(a.catalogId);
    const hw = cat.widthM / 2 + 0.12;
    const hd = cat.depthM / 2 + 0.12;
    return {
      ...a,
      catalogId: cat.id,
      x:
        a.x !== undefined
          ? Number(Math.max(hw, Math.min(dimensions.widthM - hw, a.x)).toFixed(2))
          : undefined,
      y:
        a.y !== undefined
          ? Number(Math.max(hd, Math.min(dimensions.lengthM - hd, a.y)).toFixed(2))
          : undefined,
    };
  });

  return {
    ...rawPatch,
    movementId: rawPatch.movementId ? getMovementById(rawPatch.movementId).id : undefined,
    floorFinish,
    lightingHours:
      rawPatch.lightingHours !== undefined
        ? Math.max(6, Math.min(22, rawPatch.lightingHours))
        : undefined,
    lockedItemIds: Array.from(lockedIds),
    itemUpdates,
    addItems,
    removeItemIds: (rawPatch.removeItemIds ?? []).filter(
      (id) => items.some((i) => i.id === id) && !lockedIds.has(id),
    ),
  };
}

/**
 * Converts natural language user prompts (e.g. "Make my room more luxurious",
 * "Change the wall colour to match my sofa", "Keep my existing bed and redesign everything else")
 * into a schema-validated AIParameterPatch locally.
 */
export function interpretNLUInstructionLocally(
  rawPrompt: string,
  items: PlacedFurnitureItem[],
  currentMovement: DesignMovement,
  dimensions: RoomDimensions,
): { patch: AIParameterPatch; summary: string } {
  const q = rawPrompt.trim().toLowerCase();
  const patch: AIParameterPatch = {};
  const notes: string[] = [];

  // Lock directives: "Keep my existing bed and redesign everything else"
  const keepMatch = q.match(
    /\b(?:keep|lock|pin|preserve|fix)\s+(?:(?:my|the|existing|current)\s+)*([a-z\s-]+?)(?:\s+(?:and|fixed|in place|while|$))/,
  );
  if (keepMatch) {
    const kw = keepMatch[1].trim();
    const matched = items.filter((it) => it.name.toLowerCase().includes(kw) || it.shape.includes(kw));
    if (matched.length > 0) {
      patch.lockedItemIds = matched.map((m) => m.id);
      notes.push(`Pinned ${matched.map((m) => m.name).join(', ')} in place`);
    }
  }

  // Movement & atmosphere shifts
  if (/\b(luxur\w*|glam\w*|velvet|brass|gold\w*|opulent|rich)\b/.test(q)) {
    patch.movementId = 'art-deco';
    patch.lightingHours = 17;
    notes.push('Shifted toward Art Deco rich velvet & brass accents');
  } else if (/\b(spacious|minimalistic|minimalist|minimal|airy|uncluttered|calm)\b/.test(q)) {
    patch.movementId = 'minimalism';
    patch.lightingHours = 13;
    notes.push('Applied Minimalism for open circulation & uncluttered contrast');
  } else if (/\b(warmer|warm|cozy|comfortable|hygge|inviting)\b/.test(q)) {
    patch.movementId = 'scandinavian-modern';
    patch.lightingHours = 17;
    notes.push('Shifted to warm Scandinavian Modern & golden-hour lighting');
  } else if (/\b(renaissance|baroque|rococo|neoclassicism|victorian|arts and crafts|art nouveau|art deco|bauhaus|de stijl|modernism|international|scandinavian|mid[- ]century|brutalism|pop art|postmodernism|memphis|contemporary)\b/.test(q)) {
    const match = interpretStyleRequirement(rawPrompt);
    patch.movementId = match.movement.id;
    notes.push(`Matched ${match.movement.name}`);
  }

  const targetMovement = getMovementById(patch.movementId ?? currentMovement.id);

  // Wall colour matching sofa / item
  if (/\b(wall colou?r|paint.*wall|walls.*match|match.*sofa)\b/.test(q)) {
    const sofa = items.find((i) => i.shape === 'sofa' || /sofa/i.test(i.name));
    if (sofa?.customColors?.primary) {
      patch.wallColor = suggestWallColorFromSofa(sofa.customColors.primary, targetMovement);
      notes.push(`Matched wall tint to ${sofa.name} undertone`);
    } else {
      patch.wallColor = targetMovement.palette.wall;
      notes.push(`Updated wall finish to ${targetMovement.palette.wall}`);
    }
  }

  // Lighting directives
  if (/\b(natural light|brighter|sunlight|daylight|more light|improve.*light)\b/.test(q)) {
    patch.lightingHours = 13;
    notes.push('Set daylight simulation to 1 PM zenith & cleared window paths');
  } else if (/\b(night|10\s*pm|late evening)\b/.test(q)) {
    patch.lightingHours = 22;
    notes.push('Switched lighting to 10 PM with warm interior lamps');
  }

  // Replace sofa directive
  if (/\b(replace|swap|upgrade)\b.*\b(sofa|couch)\b/.test(q)) {
    const existingSofa = items.find((i) => i.shape === 'sofa');
    const altRef = getDefaultReferenceFor('sofa-3', targetMovement.id);
    if (existingSofa && altRef) {
      patch.itemUpdates = [
        ...(patch.itemUpdates ?? []),
        {
          id: existingSofa.id,
          catalogId: altRef.catalogId,
          referenceId: altRef.id,
          customColors: altRef.finishColors,
        },
      ];
      notes.push(`Swapped sofa to ${altRef.name}`);
    }
  }

  return {
    patch: sanitizeAIPatch(patch, items, dimensions),
    summary: notes.length > 0 ? notes.join(' · ') : `Adjusted parameters for ${targetMovement.name}`,
  };
}

/**
 * Generates an explainable redesign proposal synchronously (used offline or as fallback).
 */
export function buildDeterministicRedesignProposal(params: {
  items: PlacedFurnitureItem[];
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  movement: DesignMovement;
  roomType?: RoomType;
  wallColorOverride?: string;
  floorFinishOverride?: FloorFinish;
  instruction?: string;
  fallbackReason?: string;
}): RedesignProposal {
  const { items, dimensions, openings, movement, roomType, wallColorOverride, floorFinishOverride, instruction } = params;
  const nlu = instruction
    ? interpretNLUInstructionLocally(instruction, items, movement, dimensions)
    : { patch: {} as AIParameterPatch, summary: '' };

  const targetMovement = getMovementById(nlu.patch.movementId ?? movement.id);
  const currentMetrics = computeLayoutMetrics(items, dimensions, openings, movement.metricBias, movement, {
    wallColorOverride,
    floorFinishOverride,
    roomType,
  });
  const validation = validateLayoutGeometry(items, dimensions, openings, { roomType });
  const aesthetic = evaluateRoomAesthetics(items, targetMovement, {
    wallColorOverride: nlu.patch.wallColor ?? wallColorOverride,
    floorFinishOverride: (nlu.patch.floorFinish as FloorFinish | undefined) ?? floorFinishOverride,
  });

  const issuesDetected: string[] = [
    ...validation.violations.map((v) => v.message),
    ...aesthetic.issues,
  ];
  if ((currentMetrics.explainable?.breakdown.ergonomics.score ?? currentMetrics.movement) < 88) {
    issuesDetected.push('Circulation or doorway clearance can be improved for 0.90m primary routes.');
  }
  if ((currentMetrics.explainable?.breakdown.naturalLighting.score ?? currentMetrics.light) < 88) {
    issuesDetected.push('Window daylight access is partially shaded by current piece placement.');
  }
  if (issuesDetected.length === 0) {
    issuesDetected.push('Upholstery, timber, and wall tones can be tightened to match 60-30-10 balance.');
  }

  // Solve re-arranged valid items respecting locked items (including NLU lockedItemIds)
  const lockedSet = new Set(nlu.patch.lockedItemIds ?? []);
  const workingItems = items.map((it) => (lockedSet.has(it.id) ? { ...it, locked: true } : it));
  const rethemedWorking = rethemeItemsToMovement(workingItems, targetMovement, { preserveLocked: true });
  const bestLayouts = generateArchitecturalLayouts(
    rethemedWorking,
    dimensions,
    openings,
    targetMovement.metricBias,
    targetMovement,
    { roomType },
  );
  const validCandidates = bestLayouts.filter((l) => l.valid !== false);
  const best = validCandidates[0] ?? bestLayouts[0];
  const keepCurrentCoords =
    validation.valid &&
    (!best ||
      best.valid === false ||
      (best.metrics.total < currentMetrics.total &&
        validateLayoutGeometry(rethemedWorking, dimensions, openings, { roomType }).valid));
  const candidateItems = keepCurrentCoords ? rethemedWorking : best ? best.items : rethemedWorking;
  const candidateScore = computeLayoutMetrics(candidateItems, dimensions, openings, targetMovement.metricBias, targetMovement, {
    wallColorOverride: nlu.patch.wallColor ?? targetMovement.palette.wall,
    floorFinishOverride: targetMovement.floorFinish,
    roomType,
  });

  const itemUpdates = candidateItems.map((ci) => ({
    id: ci.id,
    x: ci.x,
    y: ci.y,
    rotation: ci.rotation,
    referenceId: ci.referenceId,
    customColors: ci.customColors,
  }));

  const patch = sanitizeAIPatch(
    {
      ...nlu.patch,
      movementId: targetMovement.id,
      wallColor: nlu.patch.wallColor ?? targetMovement.palette.wall,
      floorFinish: nlu.patch.floorFinish ?? targetMovement.floorFinish,
      wallFinish: targetMovement.wallFinish,
      ceilingFinish: targetMovement.ceilingFinish,
      curtainStyle: targetMovement.curtainStyle,
      artworkStyle: targetMovement.artworkStyle,
      lightingHours: nlu.patch.lightingHours ?? 13,
      itemUpdates,
    },
    workingItems,
    dimensions,
  );

  const delta = Math.round(candidateScore.total - currentMetrics.total);
  const rationale: string[] = [
    ...(candidateScore.explainable?.explanations ?? []),
    ...aesthetic.recommendations,
  ].slice(0, 5);

  return {
    id: `redesign-${targetMovement.id}-${Date.now()}`,
    title: `AI Redesign · ${targetMovement.name}`,
    summary:
      nlu.summary ||
      `Rebalances clearances, clears daylight paths, and harmonizes walls & finishes to ${targetMovement.name}.`,
    issuesDetected: issuesDetected.slice(0, 5),
    rationale,
    patch,
    projectedScoreDelta: delta,
    provider: 'deterministic-fallback',
    fallbackUsed: true,
    fallbackReason: params.fallbackReason || 'Local deterministic spatial & aesthetic analyzer',
  };
}

/**
 * Calls server-side hybrid AI endpoint (`/api/ai/redesign`) and merges verified layout solving,
 * falling back cleanly to deterministic analysis when API keys or network are absent.
 */
export async function requestHybridRedesignProposal(params: {
  items: PlacedFurnitureItem[];
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  movement: DesignMovement;
  roomType?: RoomType;
  wallColorOverride?: string;
  floorFinishOverride?: FloorFinish;
  instruction?: string;
}): Promise<RedesignProposal> {
  const localProposal = buildDeterministicRedesignProposal(params);
  try {
    const remote = await apiClient.aiRedesignRoom({
      items: params.items.map((it) => ({
        ...it,
        widthCm: Math.round(it.widthM * 100),
        depthCm: Math.round(it.depthM * 100),
      })),
      dimensions: {
        width: params.dimensions.widthM,
        length: params.dimensions.lengthM,
        height: params.dimensions.heightM,
      },
      openings: params.openings.map((o) => ({
        id: o.id,
        type: o.kind,
        kind: o.kind,
        wall: o.wall,
        offsetM: o.offsetM,
        widthM: o.widthM,
      })),
      movement_id: params.movement.id,
      instruction: params.instruction,
    });

    const mergedPatch = sanitizeAIPatch(
      {
        ...localProposal.patch,
        ...remote.patch,
        // Keep solved coordinates from local spatial optimizer unless remote gave explicit non-empty itemUpdates
        itemUpdates:
          remote.patch?.itemUpdates && remote.patch.itemUpdates.length > 0
            ? remote.patch.itemUpdates
            : localProposal.patch.itemUpdates,
      },
      params.items,
      params.dimensions,
    );

    return {
      ...localProposal,
      title: remote.title || localProposal.title,
      summary: remote.summary || localProposal.summary,
      issuesDetected: remote.issuesDetected?.length ? remote.issuesDetected : localProposal.issuesDetected,
      rationale: remote.rationale?.length ? remote.rationale : localProposal.rationale,
      patch: mergedPatch,
      provider: remote.provider,
      fallbackUsed: remote.fallbackUsed,
      fallbackReason: remote.fallbackReason,
    };
  } catch (err) {
    return {
      ...localProposal,
      fallbackReason:
        err instanceof Error ? `Offline fallback (${err.message})` : localProposal.fallbackReason,
    };
  }
}

export function applyRedesignPatchToItems(
  items: PlacedFurnitureItem[],
  patch: AIParameterPatch,
  dimensions: RoomDimensions,
): PlacedFurnitureItem[] {
  const lockedIds = new Set(patch.lockedItemIds ?? []);
  const targetMovement = patch.movementId ? getMovementById(patch.movementId) : undefined;
  let next = items.map((it) => (lockedIds.has(it.id) ? { ...it, locked: true } : { ...it }));

  if (patch.removeItemIds && patch.removeItemIds.length > 0) {
    const rem = new Set(patch.removeItemIds);
    next = next.filter((it) => it.locked || !rem.has(it.id));
  }

  if (targetMovement) {
    next = rethemeItemsToMovement(next, targetMovement, { preserveLocked: true });
  }

  if (patch.itemUpdates && patch.itemUpdates.length > 0) {
    const byId = new Map(patch.itemUpdates.map((u) => [u.id, u]));
    next = next.map((it) => {
      if (it.locked) return it;
      const upd = byId.get(it.id);
      if (!upd) return it;
      const refOpt = upd.referenceId ? getReferenceById(upd.referenceId) : undefined;
      const resizeFromRef = Boolean(upd.catalogId && refOpt);
      return {
        ...it,
        x: upd.x ?? it.x,
        y: upd.y ?? it.y,
        rotation: upd.rotation ?? it.rotation,
        referenceId: refOpt?.id ?? it.referenceId,
        referenceImageUrl: refOpt?.imageUrl ?? it.referenceImageUrl,
        variantTag: refOpt?.variantTag ?? it.variantTag,
        customColors: upd.customColors ?? refOpt?.finishColors ?? it.customColors,
        widthM: resizeFromRef && refOpt ? refOpt.widthM : it.widthM,
        depthM: resizeFromRef && refOpt ? refOpt.depthM : it.depthM,
        heightM: resizeFromRef && refOpt ? refOpt.heightM : it.heightM,
      };
    });
  }

  if (patch.addItems && patch.addItems.length > 0) {
    for (const a of patch.addItems) {
      const cat = getCatalogItem(a.catalogId);
      const ref = a.referenceId ? getReferenceById(a.referenceId) : getDefaultReferenceFor(cat.id, targetMovement?.id);
      next.push({
        id: `ai-add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        catalogId: cat.id,
        name: ref?.name ?? cat.name,
        category: cat.category,
        widthM: ref?.widthM ?? cat.widthM,
        depthM: ref?.depthM ?? cat.depthM,
        heightM: ref?.heightM ?? cat.heightM,
        shape: cat.shape,
        colorRole: cat.colorRole,
        x: a.x ?? Number((dimensions.widthM * 0.5).toFixed(2)),
        y: a.y ?? Number((dimensions.lengthM * 0.5).toFixed(2)),
        rotation: a.rotation ?? 0,
        referenceId: ref?.id,
        referenceImageUrl: ref?.imageUrl,
        referenceGroup: cat.referenceGroup,
        variantTag: ref?.variantTag ?? cat.variantTag,
        customColors: ref?.finishColors,
        finishSlots: ref?.finishSlots,
      });
    }
  }

  // Final safety pass against overlaps if movement changed geometry
  if (targetMovement && (!patch.itemUpdates || patch.itemUpdates.length === 0)) {
    next = solveAutoArrangeLayout(next, dimensions, [], targetMovement);
  }
  return next;
}
