import type { InferDetectionBox, InferResponse, RoomfitClass } from '../api/types';

export interface CadParseResult {
  infer: InferResponse;
  previewDataUrl: string;
  summary: string;
  format: 'dxf' | 'svg' | 'dwg';
}

interface DxfLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: string;
}

interface DxfInsert {
  name: string;
  layer: string;
  x: number;
  y: number;
  xscale: number;
  yscale: number;
}

interface DxfText {
  text: string;
  layer: string;
  x: number;
  y: number;
}

interface DxfPoly {
  pts: Array<{ x: number; y: number }>;
  closed: boolean;
  layer: string;
}

function classifyCadToken(raw: string): RoomfitClass | null {
  const s = raw.toLowerCase();
  if (/wall|a-wall|struc|partition/.test(s)) return 'wall';
  if (/door|dr-|swing|entry/.test(s)) return 'door';
  if (/win|glaz|casement|sash/.test(s)) return 'window';
  if (/bed|king|queen|twin|bunk|sleep/.test(s)) return 'bed';
  if (/sofa|couch|settee|divan|sectional|lounge/.test(s)) return 'sofa';
  if (/desk|workstation|study|computer/.test(s)) return 'desk';
  if (/wardrobe|closet|cupboard|almirah|cabinet|armoire|shelf|bookcase|storage/.test(s))
    return 'wardrobe';
  if (/table|dining|coffee|center|side.?table/.test(s)) return 'table';
  if (/chair|seat|stool|armchair|ottoman/.test(s)) return 'chair';
  return null;
}

function unitScaleFromInsUnits(insUnits: number, rawSpan: number): number {
  switch (insUnits) {
    case 1:
      return 0.0254; // inches
    case 2:
      return 0.3048; // feet
    case 4:
      return 0.001; // mm
    case 5:
      return 0.01; // cm
    case 6:
      return 1.0; // meters
    default:
      if (rawSpan > 800) return 0.001; // likely mm
      if (rawSpan > 80) return 0.01; // likely cm
      if (rawSpan > 22) return 0.3048; // likely feet
      return 1.0;
  }
}

function defaultFootprintMeters(cls: RoomfitClass): [number, number] {
  switch (cls) {
    case 'bed':
      return [1.6, 2.05];
    case 'sofa':
      return [2.1, 0.92];
    case 'desk':
      return [1.4, 0.72];
    case 'table':
      return [1.2, 0.75];
    case 'wardrobe':
      return [1.3, 0.6];
    case 'door':
      return [0.9, 0.16];
    case 'window':
      return [1.5, 0.16];
    default:
      return [0.75, 0.75];
  }
}

export function parseDxfContent(text: string, fileName = 'plan.dxf'): CadParseResult {
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: Array<[number, string]> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = parseInt(rawLines[i].trim(), 10);
    if (!Number.isNaN(code)) {
      pairs.push([code, rawLines[i + 1].trim()]);
    }
  }

  let insUnits = 0;
  let inEntities = false;
  let expectingVar = '';

  const lines: DxfLine[] = [];
  const polys: DxfPoly[] = [];
  const inserts: DxfInsert[] = [];
  const texts: DxfText[] = [];

  let curType = '';
  let curLayer = '0';
  let curName = '';
  let curText = '';
  let x1 = 0,
    y1 = 0,
    x2 = 0,
    y2 = 0,
    xscale = 1,
    yscale = 1;
  let polyPts: Array<{ x: number; y: number }> = [];
  let polyClosed = false;
  let pendingX: number | null = null;

  const flushEntity = () => {
    if (!curType) return;
    if (curType === 'LINE') {
      lines.push({ x1, y1, x2, y2, layer: curLayer });
    } else if (curType === 'LWPOLYLINE' && polyPts.length >= 2) {
      polys.push({ pts: [...polyPts], closed: polyClosed, layer: curLayer });
    } else if (curType === 'INSERT') {
      inserts.push({
        name: curName || curLayer,
        layer: curLayer,
        x: x1,
        y: y1,
        xscale: Math.abs(xscale) || 1,
        yscale: Math.abs(yscale) || 1,
      });
    } else if ((curType === 'TEXT' || curType === 'MTEXT') && curText) {
      texts.push({ text: curText.replace(/\\[A-Za-z0-9;]+/g, ' '), layer: curLayer, x: x1, y: y1 });
    }
    curType = '';
    curLayer = '0';
    curName = '';
    curText = '';
    x1 = 0;
    y1 = 0;
    x2 = 0;
    y2 = 0;
    xscale = 1;
    yscale = 1;
    polyPts = [];
    polyClosed = false;
    pendingX = null;
  };

  for (const [code, val] of pairs) {
    if (code === 9 && val === '$INSUNITS') {
      expectingVar = '$INSUNITS';
      continue;
    }
    if (expectingVar === '$INSUNITS' && code === 70) {
      insUnits = parseInt(val, 10) || 0;
      expectingVar = '';
      continue;
    }
    if (code === 2 && val === 'ENTITIES') {
      inEntities = true;
      continue;
    }
    if (inEntities && code === 0 && val === 'ENDSEC') {
      flushEntity();
      inEntities = false;
      continue;
    }
    if (!inEntities) continue;

    if (code === 0) {
      flushEntity();
      curType = val.toUpperCase();
      continue;
    }
    if (code === 8) {
      curLayer = val;
      continue;
    }
    if (code === 2) curName = val;
    if (code === 1) curText = val;
    if (code === 41) xscale = parseFloat(val) || 1;
    if (code === 42) yscale = parseFloat(val) || 1;
    if (code === 70) polyClosed = (parseInt(val, 10) & 1) === 1;

    if (curType === 'LWPOLYLINE') {
      if (code === 10) {
        pendingX = parseFloat(val);
      } else if (code === 20 && pendingX !== null) {
        polyPts.push({ x: pendingX, y: parseFloat(val) });
        pendingX = null;
      }
    } else {
      if (code === 10) x1 = parseFloat(val) || 0;
      else if (code === 20) y1 = parseFloat(val) || 0;
      else if (code === 11) x2 = parseFloat(val) || 0;
      else if (code === 21) y2 = parseFloat(val) || 0;
    }
  }
  flushEntity();

  // Compute spatial bounds across all geometry
  const xs: number[] = [];
  const ys: number[] = [];
  for (const l of lines) {
    xs.push(l.x1, l.x2);
    ys.push(l.y1, l.y2);
  }
  for (const p of polys) {
    for (const pt of p.pts) {
      xs.push(pt.x);
      ys.push(pt.y);
    }
  }
  for (const ins of inserts) {
    xs.push(ins.x);
    ys.push(ins.y);
  }

  if (xs.length < 2 || ys.length < 2) {
    throw new Error(`No readable DXF geometry entities found in ${fileName}.`);
  }

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const rawSpanX = Math.max(1e-3, maxX - minX);
  const rawSpanY = Math.max(1e-3, maxY - minY);
  const scale = unitScaleFromInsUnits(insUnits, Math.max(rawSpanX, rawSpanY));

  let widthM = Number((rawSpanX * scale).toFixed(2));
  let lengthM = Number((rawSpanY * scale).toFixed(2));
  if (widthM < 1.8 || lengthM < 1.8 || widthM > 24 || lengthM > 24) {
    const aspect = Math.max(0.45, Math.min(2.0, rawSpanY / rawSpanX));
    widthM = Number(Math.max(2.6, Math.min(14, widthM > 24 ? 6.2 : Math.max(4.4, widthM))).toFixed(2));
    lengthM = Number((widthM * aspect).toFixed(2));
  }

  const detections: InferDetectionBox[] = [];

  // 1. Named block INSERT entities
  inserts.forEach((ins, idx) => {
    const cls = classifyCadToken(`${ins.name} ${ins.layer}`);
    if (!cls || cls === 'wall') return;
    const [defW, defD] = defaultFootprintMeters(cls);
    const nx = (ins.x - minX) / rawSpanX;
    // Flip Y because CAD +Y is upward, SVG +Y is downward
    const ny = 1 - (ins.y - minY) / rawSpanY;
    const nw = Math.min(0.65, Math.max(0.06, defW / widthM));
    const nh = Math.min(0.65, Math.max(0.06, defD / lengthM));
    detections.push({
      id: `dxf-ins-${idx + 1}`,
      class_name: cls,
      bbox_norm: [
        Number(Math.max(0.02, Math.min(0.95 - nw, nx - nw / 2)).toFixed(3)),
        Number(Math.max(0.02, Math.min(0.95 - nh, ny - nh / 2)).toFixed(3)),
        Number(nw.toFixed(3)),
        Number(nh.toFixed(3)),
      ],
      confidence: 0.96,
    });
  });

  // 2. Closed rectangular interior polylines (CAD drawn furniture without INSERT blocks)
  polys.forEach((p, idx) => {
    const pxs = p.pts.map((pt) => pt.x);
    const pys = p.pts.map((pt) => pt.y);
    const pMinX = Math.min(...pxs);
    const pMaxX = Math.max(...pxs);
    const pMinY = Math.min(...pys);
    const pMaxY = Math.max(...pys);
    const nw = (pMaxX - pMinX) / rawSpanX;
    const nh = (pMaxY - pMinY) / rawSpanY;
    if (nw > 0.85 || nh > 0.85 || nw < 0.05 || nh < 0.05) return;

    const nx = (pMinX - minX) / rawSpanX;
    const ny = 1 - (pMaxY - minY) / rawSpanY;
    let cls = classifyCadToken(p.layer);
    if (!cls || cls === 'wall') {
      const areaM = nw * widthM * (nh * lengthM);
      const maxDim = Math.max(nw * widthM, nh * lengthM);
      if (areaM >= 2.2) cls = 'bed';
      else if (maxDim >= 1.75) cls = 'sofa';
      else if (areaM >= 0.8) cls = 'table';
      else cls = 'chair';
    }
    // Avoid duplicates near existing INSERT detections
    const dup = detections.some((d) => {
      const cx = d.bbox_norm[0] + d.bbox_norm[2] / 2;
      const cy = d.bbox_norm[1] + d.bbox_norm[3] / 2;
      return Math.hypot(cx - (nx + nw / 2), cy - (ny + nh / 2)) < 0.08;
    });
    if (dup) return;

    detections.push({
      id: `dxf-poly-${idx + 1}`,
      class_name: cls,
      bbox_norm: [
        Number(Math.max(0.02, nx).toFixed(3)),
        Number(Math.max(0.02, ny).toFixed(3)),
        Number(Math.min(0.65, nw).toFixed(3)),
        Number(Math.min(0.65, nh).toFixed(3)),
      ],
      confidence: 0.9,
    });
  });

  // 3. TEXT / MTEXT labels (e.g. when AutoCAD rooms have "SOFA", "QUEEN BED", "DESK" annotations)
  texts.forEach((t, idx) => {
    const cls = classifyCadToken(`${t.text} ${t.layer}`);
    if (!cls || cls === 'wall') return;
    const nx = (t.x - minX) / rawSpanX;
    const ny = 1 - (t.y - minY) / rawSpanY;
    const dup = detections.some((d) => {
      const cx = d.bbox_norm[0] + d.bbox_norm[2] / 2;
      const cy = d.bbox_norm[1] + d.bbox_norm[3] / 2;
      return Math.hypot(cx - nx, cy - ny) < 0.1;
    });
    if (dup) return;
    const [defW, defD] = defaultFootprintMeters(cls);
    const nw = Math.min(0.6, defW / widthM);
    const nh = Math.min(0.6, defD / lengthM);
    detections.push({
      id: `dxf-txt-${idx + 1}`,
      class_name: cls,
      bbox_norm: [
        Number(Math.max(0.02, Math.min(0.95 - nw, nx - nw / 2)).toFixed(3)),
        Number(Math.max(0.02, Math.min(0.95 - nh, ny - nh / 2)).toFixed(3)),
        Number(nw.toFixed(3)),
        Number(nh.toFixed(3)),
      ],
      confidence: 0.87,
    });
  });

  // Build crisp SVG preview of the AutoCAD drawing
  const svgW = 800;
  const svgH = Math.round((800 * rawSpanY) / rawSpanX);
  const mapX = (x: number) => (((x - minX) / rawSpanX) * (svgW - 40) + 20).toFixed(1);
  const mapY = (y: number) => ((1 - (y - minY) / rawSpanY) * (svgH - 40) + 20).toFixed(1);

  const lineEls = lines
    .slice(0, 600)
    .map((l) => `<line x1="${mapX(l.x1)}" y1="${mapY(l.y1)}" x2="${mapX(l.x2)}" y2="${mapY(l.y2)}" />`)
    .join('');
  const polyEls = polys
    .slice(0, 300)
    .map((p) => {
      const pts = p.pts.map((pt) => `${mapX(pt.x)},${mapY(pt.y)}`).join(' ');
      return p.closed
        ? `<polygon points="${pts}" fill="none" />`
        : `<polyline points="${pts}" fill="none" />`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">
    <rect width="${svgW}" height="${svgH}" fill="#0E2233"/>
    <g stroke="#7CE0D3" stroke-width="2" stroke-linecap="round" opacity="0.9">${lineEls}${polyEls}</g>
  </svg>`;

  return {
    format: 'dxf',
    previewDataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    summary: `Parsed AutoCAD DXF (${lines.length} lines, ${polys.length} polylines, ${inserts.length} blocks, ${texts.length} labels) -> ${widthM}×${lengthM} m, ${detections.length} items.`,
    infer: {
      image_width: svgW,
      image_height: svgH,
      dimensions_m: { widthM, lengthM, heightM: 2.8 },
      detections,
    },
  };
}

export function parseSvgCadContent(svgText: string, fileName = 'plan.svg'): CadParseResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const root = doc.querySelector('svg');
  if (!root) throw new Error(`Invalid SVG CAD file: ${fileName}`);

  const vb = (root.getAttribute('viewBox') || '0 0 800 600')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const vbW = vb[2] > 0 ? vb[2] : 800;
  const vbH = vb[3] > 0 ? vb[3] : 600;
  const aspect = Math.max(0.45, Math.min(2.0, vbH / vbW));
  const widthM = 5.4;
  const lengthM = Number((widthM * aspect).toFixed(2));

  const detections: InferDetectionBox[] = [];
  const rects = Array.from(doc.querySelectorAll('rect, polygon, g[id], g[data-name]'));
  rects.forEach((el, idx) => {
    const label = [el.getAttribute('id'), el.getAttribute('data-name'), el.getAttribute('class')]
      .filter(Boolean)
      .join(' ');
    const cls = classifyCadToken(label);
    if (!cls || cls === 'wall') return;
    if (el.tagName.toLowerCase() === 'rect') {
      const rx = parseFloat(el.getAttribute('x') || '0') / vbW;
      const ry = parseFloat(el.getAttribute('y') || '0') / vbH;
      const rw = Math.max(0.06, Math.min(0.65, parseFloat(el.getAttribute('width') || '60') / vbW));
      const rh = Math.max(0.06, Math.min(0.65, parseFloat(el.getAttribute('height') || '60') / vbH));
      detections.push({
        id: `svg-${idx + 1}`,
        class_name: cls,
        bbox_norm: [Number(rx.toFixed(3)), Number(ry.toFixed(3)), Number(rw.toFixed(3)), Number(rh.toFixed(3))],
        confidence: 0.92,
      });
    }
  });

  return {
    format: 'svg',
    previewDataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svgText)}`,
    summary: `Parsed SVG CAD vector plan (${widthM}×${lengthM} m, ${detections.length} labeled items).`,
    infer: {
      image_width: Math.round(vbW),
      image_height: Math.round(vbH),
      dimensions_m: { widthM, lengthM, heightM: 2.8 },
      detections,
    },
  };
}

export function inspectDwgBinaryHeader(bytes: Uint8Array, fileName: string): string {
  const sig = new TextDecoder('ascii', { fatal: false }).decode(bytes.slice(0, 6));
  const versionMap: Record<string, string> = {
    AC1015: 'AutoCAD 2000',
    AC1018: 'AutoCAD 2004',
    AC1021: 'AutoCAD 2007',
    AC1024: 'AutoCAD 2010',
    AC1027: 'AutoCAD 2013',
    AC1032: 'AutoCAD 2018+',
  };
  const label = versionMap[sig] || `Binary DWG (${sig || 'unknown'})`;
  return `Detected ${label} binary file "${fileName}". Binary .dwg uses Autodesk's proprietary compressed binary format — export as .DXF (Save As -> AutoCAD DXF) or PNG/JPG plot in AutoCAD so every wall & furniture block is extracted accurately.`;
}
