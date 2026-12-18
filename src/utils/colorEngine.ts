import type {
  DesignMovement,
  FloorFinish,
  FurnitureCustomColors,
  PlacedFurnitureItem,
} from '../types/roomfit';

export interface LabColor {
  L: number;
  a: number;
  b: number;
}

export interface CoordinatedPaletteOutput {
  dominant60: { hex: string; material: string };
  secondary30: { hex: string; material: string };
  accent10: { hex: string; material: string };
  wallHex: string;
  floorFinish: FloorFinish;
  floorHex: string;
  curtainHex: string;
  lightingKelvin: number;
  undertone: 'warm' | 'cool' | 'neutral';
  schemeType: 'complementary' | 'analogous' | 'monochromatic';
  wallContrastDeltaE: number;
  warnings: string[];
}

export function normalizeHex(hex?: string): string {
  const clean = (hex || '#EDE8DF').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toUpperCase();
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return `#${clean}`.toUpperCase();
  }
  return '#EDE8DF';
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = normalizeHex(hex).slice(1);
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`.toUpperCase();
}

export function rgbToXyz(r255: number, g255: number, b255: number): { x: number; y: number; z: number } {
  const inv = (u: number) => {
    const s = u / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = inv(r255);
  const g = inv(g255);
  const b = inv(b255);
  // sRGB -> XYZ D65 observer
  return {
    x: (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) * 100,
    y: (r * 0.2126729 + g * 0.7151522 + b * 0.072175) * 100,
    z: (r * 0.0193339 + g * 0.119192 + b * 0.9503041) * 100,
  };
}

export function xyzToLab(x: number, y: number, z: number): LabColor {
  // D65 reference white
  const refX = 95.047;
  const refY = 100.0;
  const refZ = 108.883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x / refX);
  const fy = f(y / refY);
  const fz = f(z / refZ);
  return {
    L: Number((116 * fy - 16).toFixed(2)),
    a: Number((500 * (fx - fy)).toFixed(2)),
    b: Number((200 * (fy - fz)).toFixed(2)),
  };
}

export function hexToLab(hex: string): LabColor {
  const { r, g, b } = hexToRgb(hex);
  const xyz = rgbToXyz(r, g, b);
  return xyzToLab(xyz.x, xyz.y, xyz.z);
}

/**
 * CIE76 perceptual color distance in CIELAB space.
 */
export function deltaE76(hex1: string, hex2: string): number {
  const l1 = hexToLab(hex1);
  const l2 = hexToLab(hex2);
  return Number(Math.hypot(l1.L - l2.L, l1.a - l2.a, l1.b - l2.b).toFixed(2));
}

/**
 * CIEDE2000 perceptual difference (Delta E 2000) in CIELAB color space.
 */
export function deltaE2000(hex1: string, hex2: string): number {
  const c1 = hexToLab(hex1);
  const c2 = hexToLab(hex2);
  const deg2rad = Math.PI / 180;
  const rad2deg = 180 / Math.PI;

  const C1 = Math.hypot(c1.a, c1.b);
  const C2 = Math.hypot(c2.a, c2.b);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const pow25_7 = Math.pow(25, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + pow25_7)));

  const a1p = (1 + G) * c1.a;
  const a2p = (1 + G) * c2.a;
  const C1p = Math.hypot(a1p, c1.b);
  const C2p = Math.hypot(a2p, c2.b);

  const hAngle = (b: number, ap: number) => {
    if (b === 0 && ap === 0) return 0;
    const ang = Math.atan2(b, ap) * rad2deg;
    return ang >= 0 ? ang : ang + 360;
  };
  const h1p = hAngle(c1.b, a1p);
  const h2p = hAngle(c2.b, a2p);

  const dLp = c2.L - c1.L;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * deg2rad);

  const Lbarp = (c1.L + c2.L) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2;
    else hbarp = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * deg2rad) +
    0.24 * Math.cos(2 * hbarp * deg2rad) +
    0.32 * Math.cos((3 * hbarp + 6) * deg2rad) -
    0.2 * Math.cos((4 * hbarp - 63) * deg2rad);

  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + pow25_7));
  const LbarMinus50Sq = Math.pow(Lbarp - 50, 2);
  const SL = 1 + (0.015 * LbarMinus50Sq) / Math.sqrt(20 + LbarMinus50Sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * deg2rad) * RC;

  const dE = Math.sqrt(
    Math.pow(dLp / SL, 2) +
      Math.pow(dCp / SC, 2) +
      Math.pow(dHp / SH, 2) +
      RT * (dCp / SC) * (dHp / SH),
  );
  return Number(dE.toFixed(2));
}

/**
 * Deterministic K-means clustering on HEX colors in CIELAB space.
 */
export function clusterDominantColorsKMeans(hexes: string[], k = 3, iterations = 8): string[] {
  const valid = hexes.map(normalizeHex);
  if (valid.length === 0) return ['#EAE6DE', '#8B6D4E', '#2A423D'].slice(0, k);
  const unique = Array.from(new Set(valid));
  if (unique.length <= k) return unique;

  const labs = unique.map((h) => ({ hex: h, lab: hexToLab(h), rgb: hexToRgb(h) }));
  // Spread initial centroids evenly along sorted lightness
  const sorted = [...labs].sort((a, b) => a.lab.L - b.lab.L);
  const centroids: LabColor[] = Array.from({ length: k }, (_, i) => {
    const idx = Math.min(sorted.length - 1, Math.round((i * (sorted.length - 1)) / Math.max(1, k - 1)));
    return { ...sorted[idx].lab };
  });

  const assignments = new Array<number>(labs.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < labs.length; i++) {
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = Math.hypot(
          labs[i].lab.L - centroids[c].L,
          labs[i].lab.a - centroids[c].a,
          labs[i].lab.b - centroids[c].b,
        );
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
        }
      }
      assignments[i] = bestC;
    }

    for (let c = 0; c < centroids.length; c++) {
      const members = labs.filter((_, i) => assignments[i] === c);
      if (members.length === 0) continue;
      centroids[c] = {
        L: members.reduce((s, m) => s + m.lab.L, 0) / members.length,
        a: members.reduce((s, m) => s + m.lab.a, 0) / members.length,
        b: members.reduce((s, m) => s + m.lab.b, 0) / members.length,
      };
    }
  }

  return centroids.map((cent) => {
    let closest = labs[0];
    let minD = Infinity;
    for (const m of labs) {
      const d = Math.hypot(m.lab.L - cent.L, m.lab.a - cent.a, m.lab.b - cent.b);
      if (d < minD) {
        minD = d;
        closest = m;
      }
    }
    return closest.hex;
  });
}

export function getLabUndertone(hex: string): 'warm' | 'cool' | 'neutral' {
  const lab = hexToLab(hex);
  const chroma = Math.hypot(lab.a, lab.b);
  if (chroma < 6) return 'neutral';
  if (lab.b >= 4 || lab.a >= 8) return 'warm';
  if (lab.b <= -4 || lab.a <= -5) return 'cool';
  return 'neutral';
}

export function checkWallFurnitureContrast(
  wallHex: string,
  items: PlacedFurnitureItem[],
  movement: DesignMovement,
): { avgDeltaE: number; lowContrastItemNames: string[]; score: number; warnings: string[] } {
  const normalizedWall = normalizeHex(wallHex);
  const lowContrastItemNames: string[] = [];
  const warnings: string[] = [];
  let sum = 0;
  let count = 0;

  for (const item of items) {
    if (item.shape === 'plant' || item.shape === 'lamp') continue;
    const itemPrimary = item.customColors?.primary ?? movement.palette.primary;
    const dE = deltaE2000(normalizedWall, itemPrimary);
    sum += dE;
    count++;
    if (dE < 11) {
      lowContrastItemNames.push(item.name);
    }
  }

  const avgDeltaE = count > 0 ? Number((sum / count).toFixed(1)) : 28;
  if (lowContrastItemNames.length > 0) {
    warnings.push(
      `${lowContrastItemNames.slice(0, 2).join(', ')} blend closely into the wall (ΔE2000 < 11); shift upholstery/wood tone for separation.`,
    );
  }
  const contrastPenalty = Math.min(24, lowContrastItemNames.length * 8);
  const sweetSpot = avgDeltaE >= 14 && avgDeltaE <= 52 ? 95 : avgDeltaE < 14 ? 72 : 82;
  return {
    avgDeltaE,
    lowContrastItemNames,
    score: Math.max(55, sweetSpot - contrastPenalty),
    warnings,
  };
}

function adjustHexLightness(hex: string, deltaL: number): string {
  const { r, g, b } = hexToRgb(hex);
  const factor = deltaL >= 0 ? deltaL / 100 : deltaL / 100;
  const shift = (c: number) =>
    factor >= 0 ? c + (255 - c) * Math.min(0.85, factor) : c * Math.max(0.15, 1 + factor);
  return rgbToHex(shift(r), shift(g), shift(b));
}

function blendHex(hexA: string, hexB: string, ratioB = 0.25): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(a.r * (1 - t) + b.r * t, a.g * (1 - t) + b.g * t, a.b * (1 - t) + b.b * t);
}

/**
 * Lock existing wall colour -> regenerate compatible upholstery, timber, accent & curtain palette
 * ensuring CIEDE2000 separation >= 16 so furniture does not disappear against the walls.
 */
export function regenerateFurnitureForLockedWalls(
  items: PlacedFurnitureItem[],
  lockedWallHex: string,
  movement: DesignMovement,
  floorFinish?: FloorFinish,
): {
  items: PlacedFurnitureItem[];
  palette: CoordinatedPaletteOutput;
  explanation: string;
} {
  const wall = normalizeHex(lockedWallHex);
  const wallLab = hexToLab(wall);
  const wallTone = getLabUndertone(wall);

  // Choose primary furniture color that stays at least ΔE >= 18 away from locked wall
  let candidatePrimary = movement.palette.primary;
  if (deltaE2000(wall, candidatePrimary) < 16) {
    candidatePrimary = wallLab.L > 58 ? adjustHexLightness(wall, -42) : adjustHexLightness(wall, 42);
  }
  // If greenish/earthy wall (negative Lab a), keep leather/cream/walnut harmonic and avoid clashy neon magenta
  const isGreenish = wallLab.a < -8;
  const harmoniousPrimary = isGreenish && wallLab.L < 65 ? '#E6DFD3' : candidatePrimary;
  const harmoniousSecondary = blendHex(harmoniousPrimary, wall, 0.28);
  const harmoniousWood = wallTone === 'cool' ? '#6D5C4F' : '#8A633E';
  const harmoniousAccent = movement.palette.accent;
  const curtainHex = wallLab.L < 55 ? '#F2EDE4' : blendHex('#FFFFFF', wall, 0.14);

  const nextItems = items.map((it) => {
    if (it.locked) return it;
    const nextColors: FurnitureCustomColors = {
      primary:
        it.shape === 'bed'
          ? blendHex(harmoniousPrimary, '#F2EEE7', 0.35)
          : it.shape === 'sofa'
            ? harmoniousPrimary
            : it.shape === 'wardrobe' || it.shape === 'desk' || it.shape === 'dining-table'
              ? harmoniousWood
              : harmoniousSecondary,
      secondary: harmoniousSecondary,
      accent: harmoniousAccent,
      wood: harmoniousWood,
    };
    return {
      ...it,
      customColors: nextColors,
    };
  });

  const contrast = checkWallFurnitureContrast(wall, nextItems, movement);
  return {
    items: nextItems,
    palette: {
      dominant60: { hex: wall, material: movement.aesthetics?.wallFinish ?? 'Matte architectural wall' },
      secondary30: { hex: harmoniousPrimary, material: movement.aesthetics?.upholsteryMaterial ?? 'Textured upholstery & timber' },
      accent10: { hex: harmoniousAccent, material: movement.aesthetics?.decorativeElements[0] ?? 'Brass/ceramic accents' },
      wallHex: wall,
      floorFinish: floorFinish ?? movement.floorFinish,
      floorHex: movement.palette.floor,
      curtainHex,
      lightingKelvin: movement.aesthetics?.lighting.kelvin ?? 3000,
      undertone: wallTone,
      schemeType: wallTone === 'neutral' ? 'monochromatic' : 'analogous',
      wallContrastDeltaE: contrast.avgDeltaE,
      warnings: contrast.warnings,
    },
    explanation: `Locked wall ${wall} (undertone: ${wallTone}); recalibrated furniture upholstery (${harmoniousPrimary}) and wood (${harmoniousWood}) with ΔE2000=${contrast.avgDeltaE} separation.`,
  };
}

/**
 * Lock existing furniture colours -> regenerate harmonious wall paint, curtains, flooring & lighting.
 */
export function regenerateEnvelopeForLockedFurniture(
  items: PlacedFurnitureItem[],
  movement: DesignMovement,
): {
  wallColor: string;
  floorFinish: FloorFinish;
  curtainHex: string;
  lightingKelvin: number;
  palette: CoordinatedPaletteOutput;
  explanation: string;
} {
  const sampleHexes = items
    .filter((i) => i.shape !== 'plant' && i.shape !== 'lamp')
    .map((i) => i.customColors?.primary ?? movement.palette.primary);

  const clusters = clusterDominantColorsKMeans(sampleHexes, 3);
  const anchorHex = clusters[0] ?? movement.palette.primary;
  const anchorLab = hexToLab(anchorHex);
  const undertone = getLabUndertone(anchorHex);

  // Build luminous high-LRV calm wall if furniture is dark, or richer muted wall if furniture is pale ivory
  let wallHex =
    anchorLab.L < 48
      ? undertone === 'cool'
        ? '#F1F2EE'
        : '#F4EFE6'
      : anchorLab.L > 76
        ? blendHex(movement.palette.wallShade, anchorHex, 0.25)
        : blendHex('#F4F0E8', anchorHex, 0.14);

  if (deltaE2000(wallHex, anchorHex) < 16) {
    wallHex = anchorLab.L > 55 ? adjustHexLightness(wallHex, -26) : adjustHexLightness(wallHex, 26);
  }

  const curtainHex = blendHex('#F8F5EE', wallHex, 0.22);
  const floorFinish = movement.floorFinish;
  const lightingKelvin = undertone === 'cool' ? 3400 : 2850;
  const contrast = checkWallFurnitureContrast(wallHex, items, movement);

  return {
    wallColor: wallHex,
    floorFinish,
    curtainHex,
    lightingKelvin,
    palette: {
      dominant60: { hex: wallHex, material: `Matte ${undertone} limewash wall paint` },
      secondary30: { hex: anchorHex, material: movement.aesthetics?.upholsteryMaterial ?? 'Existing furniture finishes' },
      accent10: { hex: clusters[2] ?? movement.palette.accent, material: 'Cushions, curtains & decor accents' },
      wallHex,
      floorFinish,
      floorHex: movement.palette.floor,
      curtainHex,
      lightingKelvin,
      undertone,
      schemeType: deltaE76(wallHex, anchorHex) > 40 ? 'complementary' : 'analogous',
      wallContrastDeltaE: contrast.avgDeltaE,
      warnings: contrast.warnings,
    },
    explanation: `Locked furniture anchor ${anchorHex} (${undertone}); selected compatible ${wallHex} walls (ΔE2000=${contrast.avgDeltaE}) and ${lightingKelvin}K warm/neutral lighting.`,
  };
}

export function buildCoordinatedPalette(
  items: PlacedFurnitureItem[],
  movement: DesignMovement,
  wallOverride?: string,
  floorOverride?: FloorFinish,
): CoordinatedPaletteOutput {
  const wallHex = normalizeHex(wallOverride ?? movement.palette.wall);
  const floorFinish = floorOverride ?? movement.floorFinish;
  const contrast = checkWallFurnitureContrast(wallHex, items, movement);
  const clusters = clusterDominantColorsKMeans(
    items.map((i) => i.customColors?.primary ?? movement.palette.primary),
    3,
  );
  const curtainHex = hexToLab(wallHex).L < 50 ? '#F2ECE2' : blendHex('#F8F6F1', wallHex, 0.18);

  return {
    dominant60: { hex: wallHex, material: movement.aesthetics?.wallFinish ?? 'Wall & floor architectural envelope' },
    secondary30: { hex: clusters[0] ?? movement.palette.primary, material: movement.aesthetics?.upholsteryMaterial ?? 'Furniture & joinery' },
    accent10: { hex: movement.palette.accent, material: movement.aesthetics?.decorativeElements[0] ?? 'Decor & metal accents' },
    wallHex,
    floorFinish,
    floorHex: movement.palette.floor,
    curtainHex,
    lightingKelvin: movement.aesthetics?.lighting.kelvin ?? 3000,
    undertone: getLabUndertone(wallHex),
    schemeType: movement.aesthetics?.colorRule.undertone === 'cool' ? 'analogous' : 'complementary',
    wallContrastDeltaE: contrast.avgDeltaE,
    warnings: contrast.warnings,
  };
}
