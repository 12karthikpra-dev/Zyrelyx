import * as THREE from 'three';
import type { FloorFinish, RugPattern, WallTreatment } from '../../types/roomfit';

export interface PBRMapSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

const pbrCache = new Map<string, PBRMapSet>();
const simpleTexCache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureRepeat(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16) || 0;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function tintHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * factor)})`;
}

/**
 * Generates cached world-scaled diffuse, roughness, and bump CanvasTextures
 * for architectural floors (tileSizeM = physical meters per repeat).
 */
export function getFloorPBRMaps(
  finish: FloorFinish,
  baseHex: string,
  woodHex: string,
  roomWidthM: number,
  roomLengthM: number,
): PBRMapSet {
  const tileSizeM = finish === 'concrete' || finish === 'white-plane' ? 2.0 : 1.2;
  const repX = Math.max(1, roomWidthM / tileSizeM);
  const repY = Math.max(1, roomLengthM / tileSizeM);
  const key = `floor-${finish}-${baseHex}-${woodHex}-${repX.toFixed(1)}-${repY.toFixed(1)}`;
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const size = 512;
  const [colC, colCtx] = makeCanvas(size);
  const [roughC, roughCtx] = makeCanvas(size);
  const [bumpC, bumpCtx] = makeCanvas(size);

  colCtx.fillStyle = baseHex;
  colCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = '#9c9c9c';
  roughCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, size, size);

  if (finish === 'oak-planks' || finish === 'distressed-wood') {
    const planks = 6;
    const plankH = size / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      const shade = 0.93 + ((i * 37) % 14) * 0.01;
      colCtx.fillStyle = tintHex(finish === 'distressed-wood' ? woodHex : baseHex, shade);
      colCtx.fillRect(0, y, size, plankH - 2);
      roughCtx.fillStyle = i % 2 === 0 ? '#8a8a8a' : '#787878';
      roughCtx.fillRect(0, y, size, plankH - 2);

      // Subtle wood grain fibers
      colCtx.strokeStyle = tintHex(woodHex, 0.85);
      colCtx.globalAlpha = 0.16;
      colCtx.lineWidth = 1.2;
      for (let g = 0; g < 6; g++) {
        colCtx.beginPath();
        const gy = y + 8 + ((g * 19 + i * 7) % (plankH - 14));
        colCtx.moveTo(0, gy);
        colCtx.bezierCurveTo(size * 0.35, gy + 3, size * 0.65, gy - 3, size, gy);
        colCtx.stroke();
      }
      colCtx.globalAlpha = 1;

      // Plank seams
      colCtx.fillStyle = tintHex(woodHex, 0.62);
      colCtx.fillRect(0, y + plankH - 2, size, 2);
      const splitX = ((i * 193 + 90) % (size - 80)) + 40;
      colCtx.fillRect(splitX, y, 2, plankH);

      bumpCtx.fillStyle = '#404040';
      bumpCtx.fillRect(0, y + plankH - 2, size, 2);
      bumpCtx.fillRect(splitX, y, 2, plankH);
      roughCtx.fillStyle = '#c8c8c8';
      roughCtx.fillRect(0, y + plankH - 2, size, 2);
    }
  } else if (finish === 'parquet') {
    const step = 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const checker = ((x / step + y / step) | 0) % 2 === 0;
        colCtx.fillStyle = tintHex(baseHex, checker ? 0.94 : 1.04);
        colCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
        roughCtx.fillStyle = checker ? '#6f6f6f' : '#858585';
        roughCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
        bumpCtx.fillStyle = '#606060';
        bumpCtx.strokeRect(x, y, step, step);
      }
    }
  } else if (finish === 'terrazzo') {
    roughCtx.fillStyle = '#5e5e5e';
    roughCtx.fillRect(0, 0, size, size);
    const chips = [tintHex(woodHex, 0.8), tintHex(baseHex, 0.72), '#C76D4D', '#4A6860', '#D9B86C'];
    for (let i = 0; i < 180; i++) {
      const cx = (i * 137 + 19) % size;
      const cy = (i * 223 + 41) % size;
      const r = 3 + (i % 7);
      colCtx.fillStyle = chips[i % chips.length];
      colCtx.beginPath();
      colCtx.moveTo(cx, cy);
      colCtx.lineTo(cx + r, cy + 2);
      colCtx.lineTo(cx + 2, cy + r);
      colCtx.closePath();
      colCtx.fill();
    }
  } else if (finish === 'marble') {
    roughCtx.fillStyle = '#404040';
    roughCtx.fillRect(0, 0, size, size);
    colCtx.strokeStyle = tintHex(baseHex, 0.78);
    colCtx.lineWidth = 2.4;
    colCtx.globalAlpha = 0.28;
    for (let v = 0; v < 5; v++) {
      colCtx.beginPath();
      colCtx.moveTo(0, v * 110 + 25);
      colCtx.bezierCurveTo(170, v * 90 + 80, 340, v * 105 - 20, size, v * 100 + 60);
      colCtx.stroke();
    }
    colCtx.globalAlpha = 1;
  } else if (finish === 'terracotta' || finish === 'stone-tatami') {
    const tiles = finish === 'terracotta' ? 4 : 2;
    const tW = size / tiles;
    for (let ty = 0; ty < tiles; ty++) {
      for (let tx = 0; tx < tiles; tx++) {
        colCtx.fillStyle = tintHex(baseHex, 0.92 + ((tx + ty) % 3) * 0.04);
        colCtx.fillRect(tx * tW + 2, ty * tW + 2, tW - 4, tW - 4);
        bumpCtx.fillStyle = '#464646';
        bumpCtx.fillRect(tx * tW, ty * tW, tW, 3);
        bumpCtx.fillRect(tx * tW, ty * tW, 3, tW);
      }
    }
    roughCtx.fillStyle = '#a8a8a8';
    roughCtx.fillRect(0, 0, size, size);
  } else {
    // Concrete / white-plane subtle trowel mottling
    roughCtx.fillStyle = finish === 'white-plane' ? '#707070' : '#a4a4a4';
    roughCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 90; i++) {
      colCtx.fillStyle = tintHex(baseHex, i % 2 === 0 ? 0.97 : 1.03);
      colCtx.globalAlpha = 0.25;
      colCtx.beginPath();
      colCtx.arc((i * 113) % size, (i * 197) % size, 12 + (i % 18), 0, Math.PI * 2);
      colCtx.fill();
    }
    colCtx.globalAlpha = 1;
  }

  const maps: PBRMapSet = {
    map: configureRepeat(colC, repX, repY, true),
    roughnessMap: configureRepeat(roughC, repX, repY, false),
    bumpMap: configureRepeat(bumpC, repX, repY, false),
  };
  pbrCache.set(key, maps);
  return maps;
}

/**
 * Generates cached world-scaled architectural wall maps matching DesignMovement wall treatments.
 */
export function getWallTexture(
  treatment: WallTreatment,
  wallHex: string,
  accentHex: string,
  woodHex: string,
  wallLengthM: number,
  wallHeightM: number,
): THREE.CanvasTexture {
  const repX = Math.max(1, wallLengthM / 2.2);
  const repY = Math.max(1, wallHeightM / 2.6);
  const key = `wall-${treatment}-${wallHex}-${accentHex}-${woodHex}-${repX.toFixed(1)}-${repY.toFixed(1)}`;
  const cached = simpleTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, size, size);

  if (treatment === 'slats') {
    const slats = 16;
    const sw = size / slats;
    ctx.save();
    ctx.globalAlpha = 0.24;
    for (let i = 0; i < slats; i++) {
      ctx.fillStyle = tintHex(woodHex, i % 2 === 0 ? 1.04 : 0.94);
      ctx.fillRect(i * sw + 2, 0, sw * 0.42, size);
      ctx.fillStyle = tintHex(wallHex, 0.86);
      ctx.fillRect(i * sw + sw * 0.42 + 2, 0, sw * 0.14, size);
    }
    ctx.restore();
  } else if (treatment === 'paneling' || treatment === 'library-panel') {
    ctx.strokeStyle = tintHex(treatment === 'library-panel' ? woodHex : wallHex, 0.78);
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, size - 48, size * 0.55);
    ctx.strokeRect(24, size * 0.64, size - 48, size * 0.3);
  } else if (treatment === 'exposed-brick') {
    const rows = 12;
    const rowH = size / rows;
    const bw = size / 4;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 === 0 ? 0 : bw / 2;
      for (let col = -1; col < 5; col++) {
        ctx.fillStyle = tintHex(wallHex, 0.86 + ((r * 7 + col * 11) % 16) * 0.01);
        ctx.fillRect(col * bw + off + 3, r * rowH + 3, bw - 6, rowH - 6);
      }
    }
  } else if (treatment === 'concrete-seams') {
    ctx.strokeStyle = tintHex(wallHex, 0.82);
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, size / 2, size / 2);
    ctx.strokeRect(size / 2, 0, size / 2, size / 2);
    ctx.strokeRect(0, size / 2, size / 2, size / 2);
    ctx.strokeRect(size / 2, size / 2, size / 2, size / 2);
  } else {
    // Subtle plaster / gallery stipple
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = tintHex(wallHex, i % 2 === 0 ? 0.985 : 1.015);
      ctx.beginPath();
      ctx.arc((i * 89) % size, (i * 151) % size, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = configureRepeat(c, repX, repY, true);
  simpleTexCache.set(key, tex);
  return tex;
}

/**
 * Generates crisp woven / patterned rug diffuse texture for the seating area.
 */
export function getRugTexture(
  pattern: RugPattern,
  rugHex: string,
  rugAccentHex: string,
): THREE.CanvasTexture {
  const key = `rug-${pattern}-${rugHex}-${rugAccentHex}`;
  const cached = simpleTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = rugHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = rugAccentHex;
  ctx.fillStyle = rugAccentHex;

  if (pattern === 'kilim' || pattern === 'boho-layered') {
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, size - 48, size - 48);
    ctx.globalAlpha = 0.65;
    for (let d = 0; d < 3; d++) {
      const cx = size * (0.25 + d * 0.25);
      ctx.beginPath();
      ctx.moveTo(cx, size * 0.28);
      ctx.lineTo(cx + 46, size * 0.5);
      ctx.lineTo(cx, size * 0.72);
      ctx.lineTo(cx - 46, size * 0.5);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (pattern === 'deco-geo' || pattern === 'mondrian') {
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, size - 40, size - 40);
    ctx.strokeRect(64, 64, size - 128, size - 128);
    ctx.strokeRect(128, 128, size - 256, size - 256);
  } else {
    // Subtle woven textile crosshatch + clean border band
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 2;
    for (let i = 0; i < size; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.45;
    ctx.fillRect(0, 18, size, 12);
    ctx.fillRect(0, size - 30, size, 12);
    ctx.globalAlpha = 1;
  }

  const tex = configureRepeat(c, 1, 1, true);
  simpleTexCache.set(key, tex);
  return tex;
}

/**
 * Subtle woven upholstery diffuse & bump canvas textures shared across sofas, beds & armchairs.
 */
export function getFabricPBRMaps(baseHex: string): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const key = `fabric-pbr-${baseHex}`;
  const existing = pbrCache.get(key);
  if (existing) return { map: existing.map, bumpMap: existing.bumpMap };

  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [bc, bCtx] = makeCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7e7e7e';
  bCtx.fillRect(0, 0, size, size);

  ctx.strokeStyle = tintHex(baseHex, 0.88);
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 1;
  bCtx.strokeStyle = '#9c9c9c';
  bCtx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i, size);
    bCtx.moveTo(0, i);
    bCtx.lineTo(size, i);
    bCtx.stroke();
  }
  ctx.globalAlpha = 1;

  const map = configureRepeat(c, 4, 4, true);
  const bumpMap = configureRepeat(bc, 4, 4, false);
  pbrCache.set(key, { map, roughnessMap: bumpMap, bumpMap });
  return { map, bumpMap };
}

export function getFabricTexture(baseHex: string): THREE.CanvasTexture {
  return getFabricPBRMaps(baseHex).map;
}

/**
 * Natural fine furniture wood grain diffuse, roughness & bump maps for tables, bed frames & cabinets.
 */
export function getWoodPBRMaps(woodHex: string): PBRMapSet {
  const key = `wood-pbr-${woodHex}`;
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const size = 256;
  const [colC, colCtx] = makeCanvas(size);
  const [roughC, roughCtx] = makeCanvas(size);
  const [bumpC, bumpCtx] = makeCanvas(size);

  colCtx.fillStyle = woodHex;
  colCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = '#8b8b8b';
  roughCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, size, size);

  colCtx.strokeStyle = tintHex(woodHex, 0.82);
  colCtx.globalAlpha = 0.24;
  colCtx.lineWidth = 1.4;
  bumpCtx.strokeStyle = '#686868';
  bumpCtx.lineWidth = 1.2;
  for (let i = 0; i < 28; i++) {
    const y = (i / 28) * size;
    colCtx.beginPath();
    colCtx.moveTo(0, y);
    colCtx.bezierCurveTo(size * 0.3, y + 4, size * 0.7, y - 4, size, y + (i % 3) - 1);
    colCtx.stroke();
    bumpCtx.beginPath();
    bumpCtx.moveTo(0, y);
    bumpCtx.bezierCurveTo(size * 0.3, y + 4, size * 0.7, y - 4, size, y);
    bumpCtx.stroke();
  }
  colCtx.globalAlpha = 1;

  const set: PBRMapSet = {
    map: configureRepeat(colC, 2, 2, true),
    roughnessMap: configureRepeat(roughC, 2, 2, false),
    bumpMap: configureRepeat(bumpC, 2, 2, false),
  };
  pbrCache.set(key, set);
  return set;
}

/**
 * Feathered radial ambient-occlusion contact shadow texture for grounding furniture on floors.
 */
export function getContactShadowTexture(): THREE.CanvasTexture {
  const key = 'contact-ao-shadow-v1';
  const cached = simpleTexCache.get(key);
  if (cached) return cached;

  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(18, 22, 20, 0.42)');
  grad.addColorStop(0.55, 'rgba(18, 22, 20, 0.16)');
  grad.addColorStop(1, 'rgba(18, 22, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  simpleTexCache.set(key, tex);
  return tex;
}

/**
 * Generates full-bleed movement-specific gallery artwork (sunburst deco, abstract arches, Bauhaus geometry, organic horizon)
 * so framed wall pieces in 3D Real look like intentional bespoke prints filling the matboard.
 */
export function getArtworkTexture(
  artworkStyle: string,
  accentHex: string,
  secondaryHex: string,
  primaryHex: string,
  surfaceHex: string,
): THREE.CanvasTexture {
  const key = `art-${artworkStyle}-${accentHex}-${secondaryHex}-${primaryHex}-${surfaceHex}`;
  const cached = simpleTexCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = surfaceHex;
  ctx.fillRect(0, 0, w, h);

  if (artworkStyle === 'deco-relief' || artworkStyle === 'baroque-gilt') {
    ctx.fillStyle = '#142E2A';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#C8A24A';
    ctx.lineWidth = 5;
    for (let r = 45; r <= 240; r += 36) {
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.88, r, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.88, 34, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (artworkStyle === 'bauhaus-grid' || artworkStyle === 'pop-print') {
    ctx.fillStyle = '#F5F2EB';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = primaryHex;
    ctx.fillRect(42, 42, 165, 165);
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(340, 195, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = secondaryHex;
    ctx.fillRect(230, 52, 220, 46);
    ctx.strokeStyle = '#1E2422';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, w - 36, h - 36);
  } else if (artworkStyle === 'botanical-print' || artworkStyle === 'victorian-oil') {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, tintHex(primaryHex, 0.72));
    bg.addColorStop(1, tintHex(secondaryHex, 0.56));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.ellipse(w * 0.45, h * 0.52, 110, 62, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = surfaceHex;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.36, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = tintHex(surfaceHex, 0.96);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = secondaryHex;
    ctx.beginPath();
    ctx.arc(w * 0.36, h * 0.92, 168, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(w * 0.66, h * 0.92, 118, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = primaryHex;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(w * 0.48, h * 0.38, 42, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  simpleTexCache.set(key, tex);
  return tex;
}
