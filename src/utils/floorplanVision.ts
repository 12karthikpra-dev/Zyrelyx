import type { ExtractedRoomRegion, InferDetectionBox, InferResponse, RoomfitClass } from '../api/types';

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode floor plan image.'));
    img.src = dataUrl;
  });
}

function classifyCluster(
  wMeters: number,
  hMeters: number,
  cxNorm: number,
  cyNorm: number,
): RoomfitClass {
  const maxD = Math.max(wMeters, hMeters);
  const minD = Math.min(wMeters, hMeters);
  const area = wMeters * hMeters;
  const nearWall = cxNorm < 0.24 || cxNorm > 0.76 || cyNorm < 0.24 || cyNorm > 0.76;

  if (area >= 2.25 && minD >= 1.25 && maxD >= 1.7) return 'bed';
  if (maxD >= 1.65 && minD >= 0.65 && minD <= 1.25) return 'sofa';
  if (nearWall && minD <= 0.72 && maxD >= 1.0) return 'wardrobe';
  if (maxD >= 1.15 && minD >= 0.55 && area >= 0.65) return nearWall ? 'desk' : 'table';
  if (area >= 0.55 && minD >= 0.52) return 'table';
  return 'chair';
}

function inferRoomTypeFromBoxes(
  boxes: InferDetectionBox[],
  idx: number,
  wM: number,
  lM: number,
): { roomType: string; name: string } {
  const hasBed = boxes.some((b) => b.class_name === 'bed');
  const hasSofa = boxes.some((b) => b.class_name === 'sofa');
  const hasDesk = boxes.some((b) => b.class_name === 'desk');
  const hasTable = boxes.some((b) => b.class_name === 'table');
  const hasWardrobe = boxes.some((b) => b.class_name === 'wardrobe');

  if (hasBed) return { roomType: 'bedroom', name: idx === 0 ? 'Primary Bedroom' : `Bedroom ${idx + 1}` };
  if (hasSofa) return { roomType: 'living', name: 'Living Room' };
  if (hasWardrobe && !hasTable && wM * lM < 12) return { roomType: 'kitchen', name: 'Kitchen / Utility' };
  if (hasDesk && !hasSofa) return { roomType: 'study', name: 'Study / Office' };
  if (hasTable && wM * lM >= 7) return { roomType: 'dining', name: 'Dining Zone' };
  return { roomType: idx === 0 ? 'living' : 'bedroom', name: `Room ${idx + 1}` };
}

export async function analyzeFloorplanImage(
  dataUrl: string,
  options?: { widthM?: number; lengthM?: number },
): Promise<InferResponse> {
  const img = await loadImage(dataUrl);
  const maxDim = 280;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(64, Math.round(img.width * scale));
  const h = Math.max(64, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  ctx.drawImage(img, 0, 0, w, h);

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  let borderSum = 0;
  let borderCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const v = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      lum[y * w + x] = v;
      if (x < 4 || x >= w - 4 || y < 4 || y >= h - 4) {
        borderSum += v;
        borderCount++;
      }
    }
  }

  const borderMean = borderSum / Math.max(1, borderCount);
  const darkBackground = borderMean < 110; // Handles AutoCAD dark model-space & white paper exports

  // Foreground mask (drawn lines / furniture / walls)
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    fg[i] = darkBackground ? (lum[i] > borderMean + 38 ? 1 : 0) : lum[i] < borderMean - 38 ? 1 : 0;
  }

  // Locate outer structural floorplan bounding box ignoring tiny margin annotations
  const rowCounts = new Int32Array(h);
  const colCounts = new Int32Array(w);
  for (let y = 0; y < h; y++) {
    let rc = 0;
    for (let x = 0; x < w; x++) {
      if (fg[y * w + x]) {
        rc++;
        colCounts[x]++;
      }
    }
    rowCounts[y] = rc;
  }

  let rx1 = Math.round(w * 0.05);
  let rx2 = Math.round(w * 0.95);
  let ry1 = Math.round(h * 0.05);
  let ry2 = Math.round(h * 0.95);
  for (let x = 2; x < w * 0.45; x++) {
    if (colCounts[x] > h * 0.12) {
      rx1 = x;
      break;
    }
  }
  for (let x = w - 3; x > w * 0.55; x--) {
    if (colCounts[x] > h * 0.12) {
      rx2 = x;
      break;
    }
  }
  for (let y = 2; y < h * 0.45; y++) {
    if (rowCounts[y] > w * 0.12) {
      ry1 = y;
      break;
    }
  }
  for (let y = h - 3; y > h * 0.55; y--) {
    if (rowCounts[y] > w * 0.12) {
      ry2 = y;
      break;
    }
  }

  const rw = Math.max(32, rx2 - rx1);
  const rh = Math.max(32, ry2 - ry1);
  const aspect = Math.max(0.45, Math.min(2.0, rh / rw));

  const widthM = options?.widthM && options.widthM >= 1.5
    ? Number(options.widthM.toFixed(2))
    : 5.4;
  const lengthM = options?.lengthM && options.lengthM >= 1.5
    ? Number(options.lengthM.toFixed(2))
    : Number((widthM * aspect).toFixed(2));

  // Build interior furniture mask strictly inside perimeter walls
  const wallPadX = Math.max(4, Math.round(rw * 0.045));
  const wallPadY = Math.max(4, Math.round(rh * 0.045));
  const ix1 = rx1 + wallPadX;
  const ix2 = rx2 - wallPadX;
  const iy1 = ry1 + wallPadY;
  const iy2 = ry2 - wallPadY;

  // Slightly dilate foreground inside interior so CAD multi-line sofa/bed outlines fuse into whole blocks
  const dilated = new Uint8Array(w * h);
  for (let y = iy1; y <= iy2; y++) {
    for (let x = ix1; x <= ix2; x++) {
      if (!fg[y * w + x]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= ix1 && nx <= ix2 && ny >= iy1 && ny <= iy2) {
            dilated[ny * w + nx] = 1;
          }
        }
      }
    }
  }

  // Connected component flood-fill for furniture footprints
  const visited = new Uint8Array(w * h);
  const queueX = new Int32Array(w * h);
  const queueY = new Int32Array(w * h);
  interface Blob {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    pixels: number;
  }
  const blobs: Blob[] = [];

  for (let y = iy1; y <= iy2; y++) {
    for (let x = ix1; x <= ix2; x++) {
      const start = y * w + x;
      if (!dilated[start] || visited[start]) continue;
      let head = 0;
      let tail = 0;
      queueX[tail] = x;
      queueY[tail] = y;
      tail++;
      visited[start] = 1;

      let bMinX = x,
        bMaxX = x,
        bMinY = y,
        bMaxY = y,
        pxCount = 0;

      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;
        pxCount++;
        if (cx < bMinX) bMinX = cx;
        if (cx > bMaxX) bMaxX = cx;
        if (cy < bMinY) bMinY = cy;
        if (cy > bMaxY) bMaxY = cy;

        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < ix1 || nx > ix2 || ny < iy1 || ny > iy2) continue;
          const nIdx = ny * w + nx;
          if (dilated[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueX[tail] = nx;
            queueY[tail] = ny;
            tail++;
          }
        }
      }

      const bw = bMaxX - bMinX + 1;
      const bh = bMaxY - bMinY + 1;
      const nw = bw / rw;
      const nh = bh / rh;
      // Ignore tiny text specks or full-width partition walls
      if (nw < 0.055 || nh < 0.055) continue;
      if (nw > 0.72 && nh < 0.09) continue;
      if (nh > 0.72 && nw < 0.09) continue;
      if (nw > 0.86 && nh > 0.86) continue;
      if (pxCount < 24) continue;

      blobs.push({ minX: bMinX, maxX: bMaxX, minY: bMinY, maxY: bMaxY, pixels: pxCount });
    }
  }

  // Sort by bounding box area descending, keep up to 16 detected furniture pieces
  blobs.sort((a, b) => (b.maxX - b.minX) * (b.maxY - b.minY) - (a.maxX - a.minX) * (a.maxY - a.minY));

  const detections: InferDetectionBox[] = [];
  blobs.slice(0, 16).forEach((b, idx) => {
    const nx = (b.minX - rx1) / rw;
    const ny = (b.minY - ry1) / rh;
    const nw = Math.min(0.68, (b.maxX - b.minX) / rw);
    const nh = Math.min(0.68, (b.maxY - b.minY) / rh);
    const wMeters = nw * widthM;
    const hMeters = nh * lengthM;
    const cls = classifyCluster(wMeters, hMeters, nx + nw / 2, ny + nh / 2);

    detections.push({
      id: `cv-${idx + 1}`,
      class_name: cls,
      bbox_norm: [
        Number(Math.max(0.03, nx).toFixed(3)),
        Number(Math.max(0.03, ny).toFixed(3)),
        Number(nw.toFixed(3)),
        Number(nh.toFixed(3)),
      ],
      confidence: 0.89,
    });
  });

  // Scan top and bottom / left walls for opening gaps -> door & window detections
  let doorAdded = false;
  let winAdded = false;
  for (let gx = ix1 + 6; gx < ix2 - 14; gx += 4) {
    let topSolid = 0;
    let botSolid = 0;
    for (let dx = 0; dx < 12; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        if (fg[Math.max(0, ry1 + dy) * w + (gx + dx)]) topSolid++;
        if (fg[Math.min(h - 1, ry2 + dy) * w + (gx + dx)]) botSolid++;
      }
    }
    if (!winAdded && topSolid > 6 && topSolid < 38) {
      detections.push({
        id: 'cv-win-1',
        class_name: 'window',
        bbox_norm: [Number(((gx - rx1) / rw).toFixed(3)), 0.0, Number(Math.min(0.35, 24 / rw).toFixed(3)), 0.05],
        confidence: 0.85,
      });
      winAdded = true;
    }
    if (!doorAdded && botSolid < 18) {
      detections.push({
        id: 'cv-door-1',
        class_name: 'door',
        bbox_norm: [Number(((gx - rx1) / rw).toFixed(3)), 0.95, Number(Math.min(0.24, 16 / rw).toFixed(3)), 0.05],
        confidence: 0.86,
      });
      doorAdded = true;
    }
  }

  if (!winAdded) {
    detections.push({ id: 'cv-win-1', class_name: 'window', bbox_norm: [0.32, 0.0, 0.28, 0.05], confidence: 0.78 });
  }
  if (!doorAdded) {
    detections.push({ id: 'cv-door-1', class_name: 'door', bbox_norm: [0.12, 0.95, 0.18, 0.05], confidence: 0.78 });
  }

  // Detect strong continuous internal dividing walls across [rx1..rx2, ry1..ry2] to separate distinct rooms
  const pickWallCuts = (startPx: number, endPx: number, isVertical: boolean): number[] => {
    const span = endPx - startPx;
    const perpSpan = isVertical ? rh : rw;
    const minGapPx = Math.max(30, Math.round(span * 0.24));
    const candidates: Array<{ pos: number; strength: number }> = [];
    for (let pos = startPx + minGapPx; pos <= endPx - minGapPx; pos++) {
      let hits = 0;
      let curRun = 0;
      let maxRun = 0;
      for (let t = isVertical ? ry1 : rx1; t < (isVertical ? ry2 : rx2); t++) {
        const hit = isVertical
          ? fg[t * w + pos] || fg[t * w + Math.max(0, pos - 1)] || fg[t * w + Math.min(w - 1, pos + 1)]
          : fg[pos * w + t] || fg[Math.max(0, pos - 1) * w + t] || fg[Math.min(h - 1, pos + 1) * w + t];
        if (hit) {
          hits++;
          curRun++;
          if (curRun > maxRun) maxRun = curRun;
        } else {
          curRun = 0;
        }
      }
      const ratio = hits / Math.max(1, perpSpan);
      const runRatio = maxRun / Math.max(1, perpSpan);
      if (ratio >= 0.62 && runRatio >= 0.50) {
        candidates.push({ pos, strength: ratio + runRatio });
      }
    }
    const cuts: number[] = [];
    for (const c of candidates) {
      if (cuts.length === 0 || c.pos - cuts[cuts.length - 1] >= minGapPx) {
        cuts.push(c.pos);
      }
    }
    return cuts.slice(0, 2);
  };

  const xCutsPx = pickWallCuts(rx1, rx2, true);
  const yCutsPx = pickWallCuts(ry1, ry2, false);
  const xBoundsNorm = [0, ...xCutsPx.map((p) => (p - rx1) / rw), 1];
  const yBoundsNorm = [0, ...yCutsPx.map((p) => (p - ry1) / rh), 1];

  const rooms: ExtractedRoomRegion[] = [];
  if (xBoundsNorm.length > 2 || yBoundsNorm.length > 2) {
    let rIdx = 0;
    for (let yi = 0; yi < yBoundsNorm.length - 1; yi++) {
      for (let xi = 0; xi < xBoundsNorm.length - 1; xi++) {
        if (rooms.length >= 6) break;
        const bx0 = xBoundsNorm[xi];
        const bx1 = xBoundsNorm[xi + 1];
        const by0 = yBoundsNorm[yi];
        const by1 = yBoundsNorm[yi + 1];
        const bw = bx1 - bx0;
        const bh = by1 - by0;
        if (bw < 0.16 || bh < 0.16) continue;

        const roomDims = {
          widthM: Number(Math.max(2.2, widthM * bw).toFixed(2)),
          lengthM: Number(Math.max(2.2, lengthM * bh).toFixed(2)),
          heightM: 2.8,
        };

        const localDetections: InferDetectionBox[] = [];
        detections.forEach((d) => {
          const cx = d.bbox_norm[0] + d.bbox_norm[2] / 2;
          const cy = d.bbox_norm[1] + d.bbox_norm[3] / 2;
          if (cx >= bx0 - 0.03 && cx <= bx1 + 0.03 && cy >= by0 - 0.03 && cy <= by1 + 0.03) {
            const lx = Math.max(0.02, Math.min(0.9, (d.bbox_norm[0] - bx0) / bw));
            const ly = Math.max(0.02, Math.min(0.9, (d.bbox_norm[1] - by0) / bh));
            const lw = Math.max(0.06, Math.min(0.75, d.bbox_norm[2] / bw));
            const lh = Math.max(0.05, Math.min(0.75, d.bbox_norm[3] / bh));
            localDetections.push({
              ...d,
              id: `${d.id}-r${rIdx}`,
              bbox_norm: [
                Number(lx.toFixed(3)),
                Number(ly.toFixed(3)),
                Number(lw.toFixed(3)),
                Number(lh.toFixed(3)),
              ],
            });
          }
        });

        if (!localDetections.some((d) => d.class_name === 'door')) {
          localDetections.push({ id: `r${rIdx}-door`, class_name: 'door', bbox_norm: [0.16, 0.94, 0.2, 0.05], confidence: 0.8 });
        }
        if (!localDetections.some((d) => d.class_name === 'window')) {
          localDetections.push({ id: `r${rIdx}-win`, class_name: 'window', bbox_norm: [0.35, 0.0, 0.28, 0.05], confidence: 0.8 });
        }

        const { roomType, name } = inferRoomTypeFromBoxes(localDetections, rIdx, roomDims.widthM, roomDims.lengthM);
        rooms.push({
          id: `room-${rIdx + 1}`,
          name,
          room_type: roomType,
          bounds_norm: [
            Number(bx0.toFixed(3)),
            Number(by0.toFixed(3)),
            Number(bw.toFixed(3)),
            Number(bh.toFixed(3)),
          ],
          dimensions_m: roomDims,
          detections: localDetections,
          dynamics_note: `Separated ${name} partition (${roomDims.widthM}×${roomDims.lengthM}m)`,
        });
        rIdx++;
      }
    }
  }

  return {
    image_width: img.width,
    image_height: img.height,
    dimensions_m: { widthM, lengthM, heightM: 2.8 },
    detections,
    ...(rooms.length > 1 ? { rooms } : {}),
    model_source: 'client_vision_cad',
  };
}

/**
 * Computes the 24-D visual feature vector (16 HSV histogram bins + RGB/sat/brightness/warmth +
 * open-center ratio + left-right symmetry) compatible with Kaggle style classifier weights.
 */
export async function extractStyleFeatureVector(dataUrl: string): Promise<number[]> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, 128, 128);
  const { data } = ctx.getImageData(0, 0, 128, 128);

  const n = 128 * 128;
  let sumR = 0, sumG = 0, sumB = 0, sumS = 0, sumV = 0;
  const hsvBins = new Array(16).fill(0);
  const gray = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    sumR += r / 255;
    sumG += g / 255;
    sumB += b / 255;
    gray[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const max = Math.max(r, g, b) / 255;
    const min = Math.min(r, g, b) / 255;
    const d = max - min;
    const s = max === 0 ? 0 : d / max;
    let h = 0;
    if (d !== 0) {
      if (max === r / 255) h = ((g / 255 - b / 255) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g / 255) h = ((b / 255 - r / 255) / d + 2) / 6;
      else h = ((r / 255 - g / 255) / d + 4) / 6;
    }
    sumS += s;
    sumV += max;
    const hb = Math.min(7, Math.floor(h * 8));
    const sb = s >= 0.35 ? 1 : 0;
    hsvBins[hb * 2 + sb]++;
  }

  let centerEdges = 0, perimEdges = 0, symDiff = 0, symCount = 0;
  for (let y = 1; y < 127; y++) {
    for (let x = 1; x < 127; x++) {
      const idx = y * 128 + x;
      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const gy = Math.abs(gray[idx + 128] - gray[idx - 128]);
      const e = gx + gy > 0.22 ? 1 : 0;
      if (x >= 40 && x < 88 && y >= 40 && y < 88) centerEdges += e;
      else perimEdges += e;
      if (x < 64) {
        symDiff += Math.abs(gray[idx] - gray[y * 128 + (127 - x)]);
        symCount++;
      }
    }
  }

  const centerDensity = centerEdges / (48 * 48);
  const perimDensity = perimEdges / (126 * 126 - 48 * 48);
  const openCenter = Math.max(0, Math.min(1, 1 - centerDensity / Math.max(0.02, centerDensity + perimDensity)));
  const symmetry = Math.max(0, 1 - (symDiff / Math.max(1, symCount)) * 2.2);
  const warmth = (sumR - sumB) / n + 0.5;

  return [
    ...hsvBins.map((v) => v / n),
    sumR / n,
    sumG / n,
    sumB / n,
    sumS / n,
    sumV / n,
    warmth,
    openCenter,
    symmetry,
  ].map((x) => Number(x.toFixed(4)));
}
