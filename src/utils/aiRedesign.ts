import { apiClient } from '../api/client';
import type { AIParameterPatch, GeminiDesignReasoning, RedesignProposal, VisualEvaluationResult } from '../api/types';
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
import { buildCoordinatedPalette, regenerateFurnitureForLockedWalls } from './colorEngine';
import { generateArchitecturalLayouts, solveAutoArrangeLayout } from './layoutSolver';
import { retrieveMatchingReferences } from './referenceRetriever';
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

  // Budget directive: "Redesign this room under ₹50,000" / "budget 40000"
  const budgetMatch = q.match(/(?:under|below|within|budget(?:\s+of)?)\s*(?:₹|rs\.?|inr)?\s*([\d,]{4,7})/i);
  if (budgetMatch) {
    const amt = parseInt(budgetMatch[1].replace(/,/g, ''), 10);
    if (!Number.isNaN(amt) && amt >= 5000) {
      patch.budgetInr = amt;
      notes.push(`Targeting furniture budget under ₹${amt.toLocaleString('en-IN')}`);
    }
  }

  // Movement & atmosphere shifts (all 30 standalone styles supported)
  if (/\b(japandi|zen minimalist)\b/.test(q)) {
    patch.movementId = 'japandi';
    patch.lightingHours = 13;
    notes.push('Converted room style to Japandi (oak slats, linen, calm space)');
  } else if (/\b(wabi[- ]?sabi)\b/.test(q)) {
    patch.movementId = 'wabi-sabi';
    patch.lightingHours = 17;
    notes.push('Applied Wabi-Sabi earthy clay plaster & weathered timber');
  } else if (/\b(indian contemporary|modern indian)\b/.test(q)) {
    patch.movementId = 'indian-contemporary';
    notes.push('Applied Indian Contemporary teak, cane & handloom palette');
  } else if (/\b(traditional indian|haveli|chettinad)\b/.test(q)) {
    patch.movementId = 'traditional-indian';
    notes.push('Applied Traditional Indian carved timber & antique brass profile');
  } else if (/\b(modern luxury|penthouse|hotel luxury)\b/.test(q)) {
    patch.movementId = 'modern-luxury';
    patch.lightingHours = 17;
    notes.push('Applied Modern Luxury Calacatta marble & champagne brass palette');
  } else if (/\b(organic modern|travertine)\b/.test(q)) {
    patch.movementId = 'organic-modern';
    patch.lightingHours = 13;
    notes.push('Applied Organic Modern curved bouclé & travertine stone palette');
  } else if (/\b(industrial|loft brick)\b/.test(q)) {
    patch.movementId = 'industrial';
    notes.push('Applied Industrial blackened steel & saddle leather');
  } else if (/\b(bohemian|boho)\b/.test(q)) {
    patch.movementId = 'bohemian';
    notes.push('Applied Bohemian rattan, kilim & botanical layering');
  } else if (/\b(rustic|farmhouse)\b/.test(q)) {
    patch.movementId = 'rustic';
    notes.push('Applied Rustic reclaimed timber & hearth finishes');
  } else if (/\b(mediterranean|coastal villa)\b/.test(q)) {
    patch.movementId = 'mediterranean';
    patch.lightingHours = 13;
    notes.push('Applied Mediterranean white stucco & terracotta warmth');
  } else if (/\b(luxur\w*|glam\w*|velvet|brass|gold\w*|opulent|rich)\b/.test(q)) {
    patch.movementId = 'modern-luxury';
    patch.lightingHours = 17;
    notes.push('Shifted toward Modern Luxury veined stone & brushed brass accents');
  } else if (/\b(spacious|minimalistic|minimalist|minimal|airy|uncluttered|calm|bigger)\b/.test(q)) {
    patch.movementId = 'minimalism';
    patch.lightingHours = 13;
    notes.push('Applied Minimalism for open circulation & uncluttered contrast');
  } else if (/\b(warmer|warm|cozy|comfortable|hygge|inviting|lighter wood)\b/.test(q)) {
    patch.movementId = 'scandinavian-modern';
    patch.lightingHours = 17;
    notes.push('Shifted to warm Scandinavian Modern timber & golden-hour lighting');
  } else if (
    /\b(renaissance|baroque|rococo|neoclassicism|victorian|arts and crafts|art nouveau|art deco|bauhaus|de stijl|modernism|international|scandinavian|mid[- ]century|brutalism|pop art|postmodernism|memphis|contemporary)\b/.test(
      q,
    )
  ) {
    const match = interpretStyleRequirement(rawPrompt);
    patch.movementId = match.movement.id;
    notes.push(`Matched ${match.movement.name}`);
  }

  const targetMovement = getMovementById(patch.movementId ?? currentMovement.id);

  // Explicit "Make the furniture match my green walls" / lock wall palette
  const explicitWallColor = q.match(/\b(green|sage|olive|emerald|navy|blue|terracotta|beige|cream|white|grey|gray)\s+walls?\b/);
  if (explicitWallColor || /\b(furniture.*match.*wall|match.*my.*wall)\b/.test(q)) {
    const colorMap: Record<string, string> = {
      green: '#4D6B57',
      sage: '#8FA391',
      olive: '#6F7B58',
      emerald: '#1A4B42',
      navy: '#1E3148',
      blue: '#4D6A88',
      terracotta: '#B96B52',
      beige: '#E8DEC9',
      cream: '#F4EFE4',
      white: '#F5F4F0',
      grey: '#C7C5C0',
      gray: '#C7C5C0',
    };
    const lockHex = explicitWallColor ? colorMap[explicitWallColor[1]] ?? targetMovement.palette.wall : targetMovement.palette.wall;
    patch.wallColor = lockHex;
    patch.lockWallMode = true;
    const recal = regenerateFurnitureForLockedWalls(items, lockHex, targetMovement);
    patch.itemUpdates = recal.items
      .filter((it) => !it.locked)
      .map((it) => ({ id: it.id, customColors: it.customColors }));
    notes.push(recal.explanation);
  } else if (/\b(wall colou?r|paint.*wall|walls.*match|match.*sofa)\b/.test(q)) {
    const sofa = items.find((i) => i.shape === 'sofa' || /sofa/i.test(i.name));
    if (sofa?.customColors?.primary) {
      patch.wallColor = suggestWallColorFromSofa(sofa.customColors.primary, targetMovement);
      notes.push(`Matched wall tint to ${sofa.name} undertone`);
    } else {
      patch.wallColor = targetMovement.palette.wall;
      notes.push(`Updated wall finish to ${targetMovement.palette.wall}`);
    }
  }

  // Budget swap recommendations via CIELAB + price retriever
  if (patch.budgetInr) {
    const perItemCap = patch.budgetInr / Math.max(1, items.length);
    const budgetUpdates = items
      .filter((i) => !i.locked && ['sofa', 'bed', 'dining-table', 'desk', 'wardrobe'].includes(i.shape))
      .flatMap((it) => {
        const bestRef = retrieveMatchingReferences({
          shape: it.shape,
          styleId: targetMovement.id,
          dimensions,
          targetWallHex: patch.wallColor ?? targetMovement.palette.wall,
          budgetInr: Math.round(perItemCap * 2),
          limit: 1,
        })[0];
        if (!bestRef) return [];
        return [
          {
            id: it.id,
            catalogId: bestRef.reference.catalogId,
            referenceId: bestRef.reference.id,
            customColors: bestRef.reference.finishColors,
          },
        ];
      });
    if (budgetUpdates.length > 0) {
      patch.itemUpdates = [...(patch.itemUpdates ?? []), ...budgetUpdates];
      notes.push(`Selected ${budgetUpdates.length} budget-aligned reference item(s)`);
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
  if ((currentMetrics.explainable?.breakdown.circulationAccessibility.score ?? currentMetrics.movement) < 88) {
    issuesDetected.push('Circulation or doorway clearance can be improved for 0.90m primary routes.');
  }
  if ((currentMetrics.explainable?.breakdown.lightingUtilisation.score ?? currentMetrics.light) < 88) {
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

  const coordPalette = buildCoordinatedPalette(
    candidateItems,
    targetMovement,
    nlu.patch.wallColor ?? wallColorOverride,
    (nlu.patch.floorFinish as FloorFinish | undefined) ?? floorFinishOverride,
  );
  const retrievedRefs = retrieveMatchingReferences({
    styleId: targetMovement.id,
    dimensions,
    roomType,
    targetWallHex: coordPalette.wallHex,
    budgetInr: nlu.patch.budgetInr ?? dimensions.budgetInr,
    limit: 4,
  });

  const structuredReasoning: GeminiDesignReasoning = {
    roomType: roomType ?? 'living',
    designStyle: targetMovement.name,
    designConcept: `${targetMovement.name} architectural composition balancing 60-30-10 surface harmony (CIELAB ΔE2000=${coordPalette.wallContrastDeltaE}) and valid 900 mm pathways.`,
    colourPalette: {
      primary: [coordPalette.dominant60.hex],
      secondary: [coordPalette.secondary30.hex],
      accent: [coordPalette.accent10.hex],
    },
    materials: targetMovement.aesthetics?.materialLibrary ?? [coordPalette.dominant60.material, coordPalette.secondary30.material],
    furnitureRecommendations: retrievedRefs.map((r) => `${r.reference.name} (~₹${r.estimatedPriceInr.toLocaleString('en-IN')})`),
    lightingRecommendations: targetMovement.aesthetics?.lighting.fixtureCues ?? [`${coordPalette.lightingKelvin}K layered lighting`],
    spatialRelationships: rationale,
    designProblems: issuesDetected.slice(0, 5),
    improvementSuggestions: rationale.slice(0, 3),
    reasoningSummary: nlu.summary || `Aligned furniture coordinates, 60-30-10 wall contrast, and ${targetMovement.name} materials.`,
  };

  return {
    id: `redesign-${targetMovement.id}-${Date.now()}`,
    title: `AI Redesign · ${targetMovement.name}`,
    summary:
      nlu.summary ||
      `Rebalances clearances, clears daylight paths, and harmonizes walls & finishes to ${targetMovement.name}.`,
    issuesDetected: issuesDetected.slice(0, 5),
    rationale,
    patch,
    structuredReasoning,
    projectedScoreDelta: delta,
    provider: 'deterministic-fallback',
    fallbackUsed: true,
    fallbackReason: params.fallbackReason || 'Local deterministic spatial & aesthetic analyzer',
    consentNotice: 'Local spatial engine runs in-browser; external AI image evaluation only sends captures with consent.',
  };
}

/**
 * Bounded visual evaluation & improvement check (Section 11 flowchart).
 * Applies critique-suggested tweaks only if they pass deterministic geometry validation.
 */
export async function runBoundedVisualImprovementCheck(params: {
  items: PlacedFurnitureItem[];
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  movement: DesignMovement;
  roomType?: RoomType;
  wallColor?: string;
  screenshotDataUrl?: string;
  consentGranted?: boolean;
}): Promise<{ evaluation: VisualEvaluationResult; validatedItems: PlacedFurnitureItem[] }> {
  try {
    const evalRes = await apiClient.visualEvaluateRoom({
      screenshot_data_url: params.consentGranted ? params.screenshotDataUrl : undefined,
      consent_granted: Boolean(params.consentGranted),
      movement_id: params.movement.id,
      room_type: params.roomType,
      dimensions: {
        width: params.dimensions.widthM,
        length: params.dimensions.lengthM,
        height: params.dimensions.heightM,
      },
      items: params.items.map((it) => ({
        id: it.id,
        name: it.name,
        shape: it.shape,
        x: it.x,
        y: it.y,
        widthM: it.widthM,
        depthM: it.depthM,
        rotation: it.rotation,
      })),
      wall_color: params.wallColor ?? params.movement.palette.wall,
    });
    const geomValid = validateLayoutGeometry(params.items, params.dimensions, params.openings, {
      roomType: params.roomType,
    }).valid;
    const finalItems = geomValid
      ? params.items
      : solveAutoArrangeLayout(params.items, params.dimensions, params.openings, params.movement);
    return { evaluation: evalRes, validatedItems: finalItems };
  } catch {
    const score = computeLayoutMetrics(params.items, params.dimensions, params.openings, params.movement.metricBias, params.movement, {
      wallColorOverride: params.wallColor,
      roomType: params.roomType,
    });
    return {
      evaluation: {
        aestheticScore: score.total,
        sufficient: score.total >= 80,
        retryRecommended: score.total < 80,
        critiqueFindings: score.explainable?.explanations ?? [],
        provider: 'deterministic-fallback',
        note: 'Evaluated locally against geometry and CIELAB rules.',
      },
      validatedItems: params.items,
    };
  }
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
  openings: RoomOpening[] = [],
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

  // Final safety pass against overlaps & door/window clearances if movement changed geometry
  if (targetMovement && (!patch.itemUpdates || patch.itemUpdates.length === 0)) {
    next = solveAutoArrangeLayout(next, dimensions, openings, targetMovement);
  }
  return next;
}
