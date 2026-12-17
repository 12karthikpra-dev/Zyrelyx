import type { Cc0AssetRecord } from '../api/types';
import { getDefaultReferenceFor, getReferenceById } from '../data/furnitureReferences';
import type {
  DesignMovement,
  FloorFinish,
  FurnitureCustomColors,
  MaterialFamily,
  PlacedFurnitureItem,
  RugPattern,
} from '../types/roomfit';

export interface HSLColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export function hexToHsl(hex: string): HSLColor {
  const clean = (hex || '#888888').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '8').slice(0, 6);
  const num = parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function colorUndertone(hex: string): 'warm' | 'cool' | 'neutral' {
  const { h, s } = hexToHsl(hex);
  if (s < 14) return 'neutral';
  if ((h >= 0 && h <= 65) || h >= 310) return 'warm';
  return 'cool';
}

export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Evaluates colour pair compatibility via classical colour theory:
 * neutral bridging, monochromatic, analogous (<=45 deg), complementary (155..205 deg), or triadic (~120 deg).
 */
export function scoreColorPairHarmony(hexA: string, hexB: string): number {
  const a = hexToHsl(hexA);
  const b = hexToHsl(hexB);
  if (a.s < 16 || b.s < 16) {
    // Neutral surfaces bridge almost any saturated hue cleanly if lightness contrast is reasonable
    const lDiff = Math.abs(a.l - b.l);
    return lDiff >= 12 ? 92 : 78;
  }
  const dh = hueDistance(a.h, b.h);
  if (dh <= 18) return 91; // monochromatic
  if (dh <= 48) return 88; // analogous
  if (dh >= 150 && dh <= 200) return 86; // complementary
  if (Math.abs(dh - 120) <= 18) return 82; // triadic
  if (dh >= 70 && dh <= 105) return 60; // awkward near-clash
  return 70;
}

const MATERIAL_CLASH_PAIRS: Array<[MaterialFamily, MaterialFamily, number, string]> = [
  ['wood-light', 'wood-dark', 68, 'Strong timber contrast (light ash vs dark mahogany/walnut) needs a neutral rug bridge'],
  ['metal-brass', 'metal-chrome', 62, 'Mixed cool chrome and warm brass metals reduce finish cohesion'],
  ['concrete', 'wood-dark', 74, 'Raw concrete with heavy traditional dark wood benefits from warm linen softening'],
  ['terracotta-clay', 'metal-chrome', 64, 'Earthy terracotta clashes with high-gloss chrome hardware'],
  ['velvet', 'concrete', 78, 'Plush velvet against raw concrete works best when softened by woven textiles'],
];

const MATERIAL_HARMONY_BONUSES: Array<[MaterialFamily, MaterialFamily, number]> = [
  ['linen-weave', 'wood-light', 95],
  ['boucle', 'wood-light', 94],
  ['linen-weave', 'cane-rattan', 94],
  ['velvet', 'metal-brass', 95],
  ['velvet', 'marble-stone', 93],
  ['leather', 'wood-medium', 94],
  ['leather', 'wood-dark', 93],
  ['marble-stone', 'metal-brass', 95],
  ['concrete', 'metal-black', 92],
  ['wood-medium', 'cane-rattan', 93],
  ['terracotta-clay', 'linen-weave', 93],
  ['lacquer', 'metal-chrome', 91],
];

export function scoreMaterialPair(a: MaterialFamily, b: MaterialFamily): { score: number; note?: string } {
  if (a === b) return { score: 90 };
  for (const [m1, m2, sc, note] of MATERIAL_CLASH_PAIRS) {
    if ((a === m1 && b === m2) || (a === m2 && b === m1)) {
      return { score: sc, note };
    }
  }
  for (const [m1, m2, sc] of MATERIAL_HARMONY_BONUSES) {
    if ((a === m1 && b === m2) || (a === m2 && b === m1)) {
      return { score: sc };
    }
  }
  return { score: 83 };
}

export function inferFloorMaterial(floorFinish: FloorFinish): MaterialFamily {
  switch (floorFinish) {
    case 'concrete':
      return 'concrete';
    case 'marble':
    case 'terrazzo':
    case 'stone-tatami':
      return 'marble-stone';
    case 'terracotta':
      return 'terracotta-clay';
    case 'parquet':
      return 'wood-dark';
    case 'distressed-wood':
      return 'wood-medium';
    case 'white-plane':
      return 'lacquer';
    case 'oak-planks':
    default:
      return 'wood-light';
  }
}

export function inferItemMaterials(item: PlacedFurnitureItem): MaterialFamily[] {
  const mats: MaterialFamily[] = [];
  if (item.finishSlots) {
    mats.push(item.finishSlots.primary.material);
    if (item.finishSlots.wood) mats.push(item.finishSlots.wood.material);
    if (item.finishSlots.accent) mats.push(item.finishSlots.accent.material);
    return mats;
  }
  if (item.referenceId) {
    const ref = getReferenceById(item.referenceId);
    if (ref?.finishSlots) {
      mats.push(ref.finishSlots.primary.material);
      if (ref.finishSlots.wood) mats.push(ref.finishSlots.wood.material);
      return mats;
    }
  }
  if (item.shape === 'kitchen') return ['marble-stone', 'wood-medium'];
  if (item.shape === 'dining-table' || item.shape === 'coffee-table' || item.shape === 'desk') return ['wood-medium'];
  if (item.shape === 'plant') return ['foliage', 'terracotta-clay'];
  if (item.shape === 'lamp') return ['metal-brass', 'linen-weave'];
  return ['linen-weave', 'wood-medium'];
}

export interface AestheticEvaluation {
  colourHarmonyScore: number; // 0..100
  materialCompatibilityScore: number; // 0..100
  movementAccuracyScore: number; // 0..100
  sixtyThirtyTenSummary: string;
  issues: string[];
  recommendations: string[];
}

export function evaluateRoomAesthetics(
  items: PlacedFurnitureItem[],
  movement: DesignMovement,
  overrides?: {
    wallColorOverride?: string;
    floorFinishOverride?: FloorFinish;
    wallFinish?: string;
    ceilingFinish?: string;
    curtainStyle?: string;
  },
): AestheticEvaluation {
  const wallHex = overrides?.wallColorOverride || movement.palette.wall;
  const floorFinish = overrides?.floorFinishOverride || movement.floorFinish;
  const floorHex = movement.palette.floor;
  const targetDominant = movement.aesthetics?.colorRule.dominant60 || movement.palette.wall;
  const targetSecondary = movement.aesthetics?.colorRule.secondary30 || movement.palette.primary;
  const targetAccent = movement.aesthetics?.colorRule.accent10 || movement.palette.accent;

  const issues: string[] = [];
  const recommendations: string[] = [];

  // 1. Colour Harmony: 60% wall/floor envelope, 30% major furniture, 10% accent & rug
  const pairScores: number[] = [
    scoreColorPairHarmony(wallHex, floorHex),
    scoreColorPairHarmony(wallHex, targetDominant),
  ];

  const saturationViolations: string[] = [];
  const wallUndertone = colorUndertone(wallHex);

  for (const it of items) {
    const pHex = it.customColors?.primary || movement.palette.primary;
    const wHex = it.customColors?.wood || movement.palette.wood;
    const harmonyWithWall = scoreColorPairHarmony(wallHex, pHex);
    const harmonyWithFloor = scoreColorPairHarmony(floorHex, wHex);
    const harmonyWithSecondary = scoreColorPairHarmony(pHex, targetSecondary);
    pairScores.push(harmonyWithWall, harmonyWithFloor, harmonyWithSecondary);

    const hsl = hexToHsl(pHex);
    const itemUndertone = colorUndertone(pHex);
    if (
      wallUndertone !== 'neutral' &&
      itemUndertone !== 'neutral' &&
      wallUndertone !== itemUndertone &&
      harmonyWithWall < 74
    ) {
      saturationViolations.push(`${it.name} (${pHex}) clashes in undertone against wall (${wallHex})`);
    }
    if (hsl.s > 72 && movement.id === 'minimalism') {
      issues.push(`${it.name} has high saturation (${hsl.s}%) incompatible with Minimalism's calm neutral palette`);
    }
  }

  if (saturationViolations.length > 0) {
    issues.push(saturationViolations[0]);
    recommendations.push(
      `Shift wall finish toward ${targetDominant} or swap upholstery to ${targetSecondary} to align 60-30-10 tonal balance.`,
    );
  }

  const avgColour = pairScores.reduce((s, v) => s + v, 0) / Math.max(1, pairScores.length);
  const colourHarmonyScore = Math.max(40, Math.min(98, Math.round(avgColour - saturationViolations.length * 4)));

  // 2. Material Compatibility across floor + all furniture material families
  const floorMat = inferFloorMaterial(floorFinish);
  const matScores: number[] = [];
  const itemMatsList = items.map((it) => ({ item: it, mats: inferItemMaterials(it) }));
  for (const { item, mats } of itemMatsList) {
    for (const m of mats) {
      const res = scoreMaterialPair(floorMat, m);
      matScores.push(res.score);
      if (res.note && issues.length < 4 && !issues.includes(res.note)) {
        issues.push(`${item.name}: ${res.note}`);
      }
    }
  }
  for (let i = 0; i < itemMatsList.length; i++) {
    for (let j = i + 1; j < itemMatsList.length; j++) {
      const mA = itemMatsList[i].mats[0];
      const mB = itemMatsList[j].mats[0];
      if (mA && mB) {
        matScores.push(scoreMaterialPair(mA, mB).score);
      }
    }
  }
  const materialCompatibilityScore =
    matScores.length > 0
      ? Math.max(45, Math.min(98, Math.round(matScores.reduce((a, b) => a + b, 0) / matScores.length)))
      : 88;

  // 3. Movement Accuracy: checks reference tags, finish matching, and wall/floor alignment with selected movement
  let matchCount = 0;
  for (const it of items) {
    const ref = it.referenceId ? getReferenceById(it.referenceId) : undefined;
    if (!ref || ref.styleIds.includes(movement.id)) {
      matchCount += 1;
    } else if (
      it.customColors &&
      scoreColorPairHarmony(it.customColors.primary, movement.palette.primary) >= 82
    ) {
      matchCount += 0.7;
    } else {
      matchCount += 0.35;
    }
  }
  const refRatio = items.length > 0 ? matchCount / items.length : 1;
  const finishMatch =
    (!overrides?.floorFinishOverride || overrides.floorFinishOverride === movement.floorFinish ? 10 : 4) +
    (!overrides?.wallColorOverride || scoreColorPairHarmony(overrides.wallColorOverride, targetDominant) >= 86 ? 10 : 4);
  const movementAccuracyScore = Math.max(
    45,
    Math.min(99, Math.round(60 + refRatio * 20 + finishMatch)),
  );

  if (recommendations.length === 0) {
    recommendations.push(
      `60-30-10 rule: keep ${targetDominant} envelope walls, ${targetSecondary} primary upholstery/timber, and ${targetAccent} accents.`,
    );
  }

  return {
    colourHarmonyScore,
    materialCompatibilityScore,
    movementAccuracyScore,
    sixtyThirtyTenSummary: `60% ${targetDominant} · 30% ${targetSecondary} · 10% ${targetAccent} (${movement.name})`,
    issues,
    recommendations,
  };
}

/**
 * Generates movement-harmonized colors & finishes for every unlocked piece of furniture
 * while keeping all locked items untouched.
 */
export function rethemeItemsToMovement(
  items: PlacedFurnitureItem[],
  movement: DesignMovement,
  options: { preserveLocked?: boolean; matchWallColor?: string } = {},
): PlacedFurnitureItem[] {
  const preserveLocked = options.preserveLocked ?? true;
  const pal = movement.palette;

  return items.map((it) => {
    if (preserveLocked && it.locked) return it;
    const ref = getDefaultReferenceFor(it.catalogId || it.name, movement.id);
    const customColors: FurnitureCustomColors = {
      primary:
        it.colorRole === 'secondary'
          ? pal.secondary
          : it.colorRole === 'accent'
          ? pal.accent
          : it.colorRole === 'wood'
          ? pal.wood
          : pal.primary,
      secondary: pal.secondary,
      accent: pal.accent,
      wood: pal.wood,
    };

    if (options.matchWallColor && it.shape === 'sofa') {
      // Slightly lighter or complementary tonal shift when wall follows sofa or vice-versa
      customColors.secondary = options.matchWallColor;
    }

    return {
      ...it,
      referenceId: ref?.id ?? it.referenceId,
      referenceImageUrl: ref?.imageUrl ?? it.referenceImageUrl,
      variantTag: ref?.variantTag ?? it.variantTag,
      finishSlots: ref?.finishSlots ?? it.finishSlots,
      customColors,
    };
  });
}

const CC0_CACHE_KEY = 'layr_cc0_asset_cache_v1';

export function getBundledFallbackAssets(movement: DesignMovement): Cc0AssetRecord[] {
  const floorLabel = movement.aesthetics?.flooringMaterial || movement.floorFinish;
  const wallLabel = movement.aesthetics?.wallFinish || movement.wallTreatment;
  return [
    {
      id: `bundled-floor-${movement.floorFinish}`,
      name: `${floorLabel} (Procedural PBR)`,
      provider: 'bundled-fallback',
      assetType: 'texture',
      license: 'CC0',
      attribution: 'LAYR Procedural Canvas PBR Map (CC0 Equivalent)',
      tags: [movement.id, movement.floorFinish],
    },
    {
      id: `bundled-wall-${movement.wallTreatment}`,
      name: `${wallLabel} (Procedural PBR)`,
      provider: 'bundled-fallback',
      assetType: 'texture',
      license: 'CC0',
      attribution: 'LAYR Procedural Canvas PBR Map (CC0 Equivalent)',
      tags: [movement.id, movement.wallTreatment],
    },
  ];
}

/**
 * Fetches curated public CC0 textures / HDRI metadata from Poly Haven and ambientCG APIs,
 * caching responses locally and falling back cleanly to bundled PBR textures when offline.
 */
export async function fetchCc0AssetsForMovement(movement: DesignMovement): Promise<Cc0AssetRecord[]> {
  try {
    const rawCache = localStorage.getItem(CC0_CACHE_KEY);
    if (rawCache) {
      const parsed = JSON.parse(rawCache) as Record<string, { ts: number; items: Cc0AssetRecord[] }>;
      const cached = parsed[movement.id];
      if (cached && Date.now() - cached.ts < 1000 * 60 * 60 * 12 && cached.items.length > 0) {
        return cached.items;
      }
    }
  } catch {
    // ignore storage read issues
  }

  const results: Cc0AssetRecord[] = [];
  const queryTag =
    movement.floorFinish === 'marble'
      ? 'marble'
      : movement.floorFinish === 'concrete'
      ? 'concrete'
      : movement.floorFinish === 'terracotta'
      ? 'terracotta'
      : 'wood';

  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3500);
    const [phRes, acgRes] = await Promise.allSettled([
      fetch(`https://api.polyhaven.com/assets?t=textures&c=${encodeURIComponent(queryTag)}`, { signal: ctrl.signal }),
      fetch(`https://ambientcg.com/api/v2/full_json?q=${encodeURIComponent(queryTag)}&limit=3&type=Material`, {
        signal: ctrl.signal,
      }),
    ]);
    window.clearTimeout(timer);

    if (phRes.status === 'fulfilled' && phRes.value.ok) {
      const data = (await phRes.value.json()) as Record<string, { name?: string; tags?: string[] }>;
      Object.entries(data)
        .slice(0, 3)
        .forEach(([id, meta]) => {
          results.push({
            id: `polyhaven-${id}`,
            name: meta?.name || id,
            provider: 'polyhaven',
            assetType: 'texture',
            license: 'CC0',
            attribution: `Poly Haven CC0 (${id})`,
            previewUrl: `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=256`,
            tags: meta?.tags ?? [queryTag],
          });
        });
    }

    if (acgRes.status === 'fulfilled' && acgRes.value.ok) {
      const data = (await acgRes.value.json()) as {
        foundAssets?: Array<{ assetId: string; displayCategory?: string; previewImage?: Record<string, string> }>;
      };
      (data.foundAssets ?? []).slice(0, 3).forEach((asset) => {
        results.push({
          id: `ambientcg-${asset.assetId}`,
          name: asset.assetId,
          provider: 'ambientcg',
          assetType: 'texture',
          license: 'CC0',
          attribution: `ambientCG CC0 (${asset.assetId})`,
          previewUrl: asset.previewImage?.['256-PNG'] || asset.previewImage?.['256-JPG'],
          tags: [asset.displayCategory || queryTag],
        });
      });
    }
  } catch {
    // Graceful network fallback below
  }

  const finalItems = results.length > 0 ? results : getBundledFallbackAssets(movement);
  try {
    const rawCache = localStorage.getItem(CC0_CACHE_KEY);
    const cache = rawCache ? (JSON.parse(rawCache) as Record<string, unknown>) : {};
    cache[movement.id] = { ts: Date.now(), items: finalItems };
    localStorage.setItem(CC0_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }

  return finalItems;
}

export function suggestWallColorFromSofa(sofaHex: string, movement: DesignMovement): string {
  const hsl = hexToHsl(sofaHex);
  const targetL = hsl.l < 45 ? 90 : hsl.l > 78 ? 84 : 91;
  const mutedS = Math.min(18, Math.round(hsl.s * 0.35));
  if (movement.id === 'victorian' || movement.id === 'baroque' || movement.id === 'brutalism') {
    return movement.palette.wall;
  }
  return `hsl(${hsl.h} ${mutedS}% ${targetL}%)`;
}

export function recommendRugPatternForMovement(movement: DesignMovement): RugPattern {
  return movement.rugPattern;
}
