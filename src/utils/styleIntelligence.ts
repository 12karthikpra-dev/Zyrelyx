import { DESIGN_MOVEMENTS, STYLE_FAMILIES } from '../data/movements';
import type {
  AISuggestion,
  DesignMovement,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
} from '../types/roomfit';

export interface RequirementMatchResult {
  movement: DesignMovement;
  score: number;
  matchedSignals: string[];
  reasoning: string;
}

/**
 * Interprets free-form user requirements (style names, materials, atmosphere, layout preferences)
 * against all 20 design movements and explains why that movement was chosen.
 */
export function interpretStyleRequirement(rawRequirement: string): RequirementMatchResult {
  const query = rawRequirement.trim().toLowerCase();
  const scandiDefault = DESIGN_MOVEMENTS.find((m) => m.id === 'scandinavian-modern') ?? DESIGN_MOVEMENTS[0];
  if (!query) {
    return {
      movement: scandiDefault,
      score: 1,
      matchedSignals: [],
      reasoning: 'Defaulted to Scandinavian Modern bright, practical layout.',
    };
  }

  let bestMovement = scandiDefault;
  let bestScore = -1;
  let bestSignals: string[] = [];

  for (const m of DESIGN_MOVEMENTS) {
    let score = 0;
    const signals: string[] = [];

    // Direct name or family match gets strong weight
    if (query.includes(m.name.toLowerCase())) {
      score += 12;
      signals.push(m.name);
    }
    if (query.includes(m.id.replace(/-/g, ' ')) || query.includes(m.id)) {
      score += 10;
      if (!signals.includes(m.name)) signals.push(m.name);
    }
    if (query.includes(m.family.toLowerCase())) {
      score += 5;
      signals.push(m.family);
    }

    // Semantic keyword matching from style meanings
    for (const kw of m.keywords) {
      if (query.includes(kw)) {
        score += kw.includes(' ') ? 5.5 : 3.5;
        if (signals.length < 5 && !signals.includes(kw)) signals.push(kw);
      }
    }

    // Word overlap against summary & AI directives
    const tokens = query.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    const haystack = `${m.summary} ${m.aiDirectives}`.toLowerCase();
    for (const tok of tokens) {
      if (haystack.includes(tok)) {
        score += 1.2;
        if (signals.length < 5 && !signals.includes(tok)) signals.push(tok);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMovement = m;
      bestSignals = signals;
    }
  }

  const reasoning =
    bestSignals.length > 0
      ? `Matched ${bestMovement.name} (${bestMovement.family}) from requirements: ${bestSignals.slice(0, 4).join(', ')}. ${bestMovement.aiDirectives}`
      : `Applied ${bestMovement.name} (${bestMovement.family}): ${bestMovement.summary}`;

  return {
    movement: bestMovement,
    score: Number(bestScore.toFixed(1)),
    matchedSignals: bestSignals,
    reasoning,
  };
}

/**
 * Applies a design movement's spatial grammar (symmetry, open loft perimeter,
 * conversational angling, window greenery affinity, minimal decluttering)
 * while maintaining collision-free clearances.
 */
export function adaptItemsToStyleGrammar(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement: DesignMovement,
): PlacedFurnitureItem[] {
  const { widthM: w, lengthM: l } = dimensions;
  const profile = movement.spatialProfile;
  const margin = profile.wallMarginM;
  const primaryWin = openings.find((o) => o.kind === 'window');

  const clampX = (x: number, halfW: number) =>
    Number(Math.min(Math.max(margin + halfW, w - margin - halfW), Math.max(margin + halfW, x)).toFixed(2));
  const clampY = (y: number, halfD: number) =>
    Number(Math.min(Math.max(margin + halfD, l - margin - halfD), Math.max(margin + halfD, y)).toFixed(2));

  let chairCount = 0;

  return items.map((it, idx) => {
    const hw = it.widthM / 2;
    const hd = it.depthM / 2;
    let x = it.x;
    let y = it.y;
    let rotation = it.rotation;

    if (profile.symmetryMode === 'strict') {
      // Traditional / Art Deco / Transitional: crisp axial alignment
      rotation = Math.round(rotation / 90) * 90;
      if (it.shape === 'sofa' || it.shape === 'bed') {
        x = w * 0.5;
        rotation = 0;
      } else if (it.shape === 'table' || it.shape === 'coffee-table' || it.shape === 'dining-table') {
        x = w * 0.5;
        rotation = 0;
      } else if (it.shape === 'chair') {
        const side = chairCount % 2 === 0 ? -1 : 1;
        chairCount++;
        x = w * 0.5 + side * Math.min(w * 0.3, 1.35);
        rotation = side < 0 ? 45 : 315;
      }
    } else if (profile.organicAngleDeg > 0) {
      // Mid-Century, Art Nouveau, Postmodernism: conversational or organic angling
      if (it.shape === 'chair') {
        const sign = chairCount % 2 === 0 ? 1 : -1;
        chairCount++;
        rotation = ((sign * profile.organicAngleDeg) % 360 + 360) % 360;
      } else if (movement.id === 'art-nouveau' || movement.id === 'postmodernism' || movement.id === 'memphis-design') {
        if (it.shape === 'table' && idx % 2 === 1) rotation = 15;
      }
    } else {
      // Minimalism, International Style, Modernism, Bauhaus, Brutalism: clean orthogonal lines
      rotation = Math.round(rotation / 90) * 90;
    }

    // Brutalism / International loft: push heavy storage cleanly toward perimeter walls for an open center
    if (profile.loftOpenCenter && (it.category === 'Storage' || it.shape === 'desk')) {
      x = idx % 2 === 0 ? w - margin - hw : margin + hw;
      rotation = 90;
    }

    // Minimalism / De Stijl: keep extra center breathing room on peripheral tables & seating
    if (profile.declutterBias && it.category === 'Storage') {
      x = x < w / 2 ? margin + hw : w - margin - hw;
    }

    // Victorian / Renaissance library study: keep bookshelves & desks in an accessible study zone
    if ((movement.id === 'victorian' || movement.id === 'arts-and-crafts') && (it.shape === 'shelf' || it.shape === 'desk')) {
      x = clampX(w * 0.8, hw);
      y = clampY(it.shape === 'shelf' ? l * 0.28 : l * 0.62, hd);
      rotation = it.shape === 'shelf' ? 0 : 90;
    }

    // Mediterranean / Boho / Cottagecore / Scandinavian: gravitate plants toward window sunlight
    if (profile.plantWindowAffinity && it.shape === 'plant' && primaryWin) {
      if (primaryWin.wall === 'left') {
        x = 0.52;
        y = clampY(primaryWin.offsetM + primaryWin.widthM * 0.5, hd);
      } else if (primaryWin.wall === 'top') {
        x = clampX(primaryWin.offsetM + primaryWin.widthM * 0.5, hw);
        y = 0.52;
      } else if (primaryWin.wall === 'right') {
        x = w - 0.52;
        y = clampY(primaryWin.offsetM + primaryWin.widthM * 0.5, hd);
      } else {
        x = clampX(primaryWin.offsetM + primaryWin.widthM * 0.5, hw);
        y = l - 0.52;
      }
    }

    return {
      ...it,
      x: clampX(x, hw),
      y: clampY(y, hd),
      rotation: ((rotation % 360) + 360) % 360,
    };
  });
}

/**
 * Generates style-specific AI design recommendation for the active DesignMovement.
 */
export function generateStyleSpecificSuggestion(
  items: PlacedFurnitureItem[],
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement: DesignMovement,
): AISuggestion | null {
  const { widthM: w, lengthM: l } = dimensions;
  const profile = movement.spatialProfile;

  // Traditional / Art Deco symmetry check
  if (profile.symmetryMode === 'strict') {
    const anchor = items.find((i) => i.shape === 'sofa' || i.shape === 'bed');
    if (anchor && Math.abs(anchor.x - w * 0.5) > 0.35) {
      return {
        id: `sug-style-sym-${movement.id}-${anchor.id}`,
        title: `Center ${anchor.name} for ${movement.name} symmetry`,
        description: `${movement.name} favors axial balance — centering your ${anchor.name.toLowerCase()} anchors the room.`,
        targetItemId: anchor.id,
        proposedX: Number((w * 0.5).toFixed(2)),
        proposedY: anchor.y,
        proposedRotation: 0,
        impactLabel: `+4 ${movement.name}`,
        category: 'space',
      };
    }
  }

  // Mediterranean / Boho / Cottagecore / Scandinavian daylight plant suggestion
  if (profile.plantWindowAffinity) {
    const plant = items.find((i) => i.shape === 'plant');
    const win = openings.find((o) => o.kind === 'window');
    if (plant && win) {
      const targetX = win.wall === 'left' ? 0.55 : win.wall === 'right' ? w - 0.55 : Number((win.offsetM + win.widthM / 2).toFixed(2));
      const targetY = win.wall === 'top' ? 0.55 : win.wall === 'bottom' ? l - 0.55 : Number((win.offsetM + win.widthM / 2).toFixed(2));
      if (Math.hypot(plant.x - targetX, plant.y - targetY) > 0.85) {
        return {
          id: `sug-style-plant-${movement.id}-${plant.id}`,
          title: `Move ${plant.name} into ${movement.name} light`,
          description: `${movement.name} thrives on sun-warmed greenery near glazing without blocking walkways.`,
          targetItemId: plant.id,
          proposedX: targetX,
          proposedY: targetY,
          proposedRotation: 0,
          impactLabel: '+5 Light',
          category: 'light',
        };
      }
    }
  }

  // Victorian / Arts & Crafts reading & study corner
  if (movement.id === 'victorian' || movement.id === 'arts-and-crafts') {
    const deskOrChair = items.find((i) => i.shape === 'desk' || i.shape === 'chair');
    if (deskOrChair && deskOrChair.rotation === 0 && deskOrChair.shape === 'chair') {
      return {
        id: `sug-style-acad-${deskOrChair.id}`,
        title: `Turn reading chair toward ${movement.name} bookshelf alcove`,
        description: `${movement.name} pairs warm timber bookcases with an angled scholarly reading nook.`,
        targetItemId: deskOrChair.id,
        proposedX: deskOrChair.x,
        proposedY: deskOrChair.y,
        proposedRotation: 30,
        impactLabel: '+4 Focus',
        category: 'space',
      };
    }
  }

  // Minimalist / Japandi crisp orthogonal alignment
  if (profile.declutterBias) {
    const skewed = items.find((i) => i.rotation % 90 !== 0);
    if (skewed) {
      return {
        id: `sug-style-ortho-${movement.id}-${skewed.id}`,
        title: `Square ${skewed.name} for ${movement.name} calm`,
        description: `Aligning silhouettes orthogonally strips visual noise and reinforces open space.`,
        targetItemId: skewed.id,
        proposedX: skewed.x,
        proposedY: skewed.y,
        proposedRotation: (Math.round(skewed.rotation / 90) * 90) % 360,
        impactLabel: '+5 Calm',
        category: 'space',
      };
    }
  }

  // Industrial open loft span
  if (profile.loftOpenCenter) {
    const centralStorage = items.find(
      (i) => (i.category === 'Storage' || i.shape === 'shelf') && i.x > w * 0.25 && i.x < w * 0.75,
    );
    if (centralStorage) {
      return {
        id: `sug-style-loft-${centralStorage.id}`,
        title: 'Push storage to loft perimeter wall',
        description: 'Industrial open layouts anchor heavy steel & timber storage against perimeter brick walls.',
        targetItemId: centralStorage.id,
        proposedX: Number((w - centralStorage.widthM / 2 - 0.18).toFixed(2)),
        proposedY: centralStorage.y,
        proposedRotation: 90,
        impactLabel: '+6 Flow',
        category: 'movement',
      };
    }
  }

  return null;
}

export { STYLE_FAMILIES };
