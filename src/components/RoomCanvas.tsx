import React, { useId, useMemo, useRef, useState } from 'react';
import type {
  AISuggestion,
  DesignMovement,
  OverlaySettings,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
} from '../types/roomfit';
import {
  getClearanceZones,
  getDaylightBeams,
  getDoorSwingArcs,
  getWalkPaths,
} from '../utils/scoring';

interface RoomCanvasProps {
  svgId?: string;
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  items: PlacedFurnitureItem[];
  movement: DesignMovement;
  viewMode: '2d' | '3d';
  interactive?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onChangeItems?: (items: PlacedFurnitureItem[], commitHistory: boolean) => void;
  overlays?: OverlaySettings;
  highlightedOverlay?: 'movement' | 'light' | 'space' | null;
  ghostSuggestion?: AISuggestion | null;
  className?: string;
}

const VIEW_W = 760;
const VIEW_H = 520;
const SQRT1_2 = Math.SQRT1_2;
const ISO_Y_SCALE = 0.62;

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function getItemColor(item: PlacedFurnitureItem, movement: DesignMovement): string {
  const pal = item.customColors ?? movement.palette;
  switch (item.colorRole) {
    case 'primary':
      return pal.primary;
    case 'secondary':
      return pal.secondary;
    case 'accent':
      return pal.accent;
    case 'wood':
    default:
      return pal.wood;
  }
}

function localToWorld(
  cx: number,
  cy: number,
  lx: number,
  ly: number,
  rotDeg: number,
): { x: number; y: number } {
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  };
}

export const RoomCanvas: React.FC<RoomCanvasProps> = ({
  svgId,
  dimensions,
  openings,
  items,
  movement,
  viewMode,
  interactive = false,
  selectedId = null,
  onSelect,
  onChangeItems,
  overlays,
  highlightedOverlay = null,
  ghostSuggestion = null,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const patNs = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [dragState, setDragState] = useState<{
    mode: 'move' | 'rotate';
    itemId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origRot: number;
    moved: boolean;
  } | null>(null);

  const wallH = Math.min(2.2, dimensions.heightM * 0.78);

  const pxPerM = useMemo(() => {
    if (viewMode === '2d') {
      const maxSpan = Math.max(dimensions.widthM, dimensions.lengthM, 3.2);
      return Math.min(96, 400 / maxSpan);
    }
    const isoSpanW = (dimensions.widthM + dimensions.lengthM) * SQRT1_2;
    const isoSpanH = isoSpanW * ISO_Y_SCALE + wallH * 0.92;
    return Math.min(118, (VIEW_W - 56) / Math.max(3.2, isoSpanW), (VIEW_H - 40) / Math.max(3.2, isoSpanH));
  }, [dimensions.widthM, dimensions.lengthM, viewMode, wallH]);

  const originX = VIEW_W / 2;
  const originY = viewMode === '3d' ? VIEW_H / 2 + wallH * 0.42 * pxPerM : VIEW_H / 2;

  const project = useMemo(() => {
    const halfW = dimensions.widthM / 2;
    const halfL = dimensions.lengthM / 2;
    return (xm: number, ym: number, zM = 0): { x: number; y: number } => {
      if (viewMode === '2d') {
        return {
          x: originX + (xm - halfW) * pxPerM,
          y: originY + (ym - halfL) * pxPerM,
        };
      }
      const lx = (xm - halfW) * pxPerM;
      const ly = (ym - halfL) * pxPerM;
      const zPx = zM * pxPerM;
      const isoX = (lx - ly) * SQRT1_2;
      const isoY = (lx + ly) * SQRT1_2 * ISO_Y_SCALE - zPx;
      return { x: originX + isoX, y: originY + isoY };
    };
  }, [dimensions.widthM, dimensions.lengthM, originX, originY, pxPerM, viewMode]);

  const unprojectDelta = (dxSvg: number, dySvg: number): { dxM: number; dyM: number } => {
    if (viewMode === '2d') {
      return { dxM: dxSvg / pxPerM, dyM: dySvg / pxPerM };
    }
    const a = dxSvg / SQRT1_2;
    const b = dySvg / (SQRT1_2 * ISO_Y_SCALE);
    const lx = (a + b) / 2;
    const ly = (b - a) / 2;
    return { dxM: lx / pxPerM, dyM: ly / pxPerM };
  };

  const clientToSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW_W,
      y: ((clientY - rect.top) / rect.height) * VIEW_H,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState || !interactive || !onChangeItems) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = VIEW_W / rect.width;
    const scaleY = VIEW_H / rect.height;

    if (dragState.mode === 'move') {
      const dxSvg = (e.clientX - dragState.startClientX) * scaleX;
      const dySvg = (e.clientY - dragState.startClientY) * scaleY;
      const { dxM, dyM } = unprojectDelta(dxSvg, dySvg);
      const nextX = Math.min(dimensions.widthM - 0.25, Math.max(0.25, dragState.origX + dxM));
      const nextY = Math.min(dimensions.lengthM - 0.25, Math.max(0.25, dragState.origY + dyM));
      const updated = items.map((it) =>
        it.id === dragState.itemId
          ? { ...it, x: Number(nextX.toFixed(2)), y: Number(nextY.toFixed(2)) }
          : it
      );
      const commitFirst = !dragState.moved;
      if (commitFirst) setDragState((d) => (d ? { ...d, moved: true } : d));
      onChangeItems(updated, commitFirst);
    } else if (dragState.mode === 'rotate') {
      const item = items.find((i) => i.id === dragState.itemId);
      if (!item) return;
      const center = project(item.x, item.y, item.heightM * 0.5);
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      const angleRad = Math.atan2(pt.y - center.y, pt.x - center.x);
      const rawDeg = (angleRad * 180) / Math.PI + 90;
      const snapped = ((Math.round(rawDeg / 15) * 15) % 360 + 360) % 360;
      const updated = items.map((it) =>
        it.id === dragState.itemId ? { ...it, rotation: snapped } : it
      );
      const commitFirst = !dragState.moved;
      if (commitFirst) setDragState((d) => (d ? { ...d, moved: true } : d));
      onChangeItems(updated, commitFirst);
    }
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  const floorPts = (
    dimensions.polygon && dimensions.polygon.length >= 3
      ? dimensions.polygon
      : [
          { x: 0, y: 0 },
          { x: dimensions.widthM, y: 0 },
          { x: dimensions.widthM, y: dimensions.lengthM },
          { x: 0, y: dimensions.lengthM },
        ]
  ).map((pt) => project(pt.x, pt.y, 0));
  const floorPoly = floorPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const backLeftWall = [
    project(0, 0, 0),
    project(0, dimensions.lengthM, 0),
    project(0, dimensions.lengthM, wallH),
    project(0, 0, wallH),
  ];
  const backTopWall = [
    project(0, 0, 0),
    project(dimensions.widthM, 0, 0),
    project(dimensions.widthM, 0, wallH),
    project(0, 0, wallH),
  ];

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => a.x + a.y - (b.x + b.y));
  }, [items]);

  const showWalkways = overlays?.walkways || highlightedOverlay === 'movement';
  const showDoorSwing = overlays?.doorSwing || highlightedOverlay === 'movement';
  const showClearance = overlays?.clearance || highlightedOverlay === 'space';
  const showDaylight = overlays?.daylight || highlightedOverlay === 'light';
  const showDimensions = overlays?.dimensions ?? false;

  const walkPaths = useMemo(
    () => (showWalkways ? getWalkPaths(items, dimensions, openings) : []),
    [showWalkways, items, dimensions, openings]
  );
  const doorArcs = useMemo(
    () => (showDoorSwing ? getDoorSwingArcs(items, dimensions, openings) : []),
    [showDoorSwing, items, dimensions, openings]
  );
  const clearanceZones = useMemo(
    () => (showClearance ? getClearanceZones(items, dimensions) : []),
    [showClearance, items, dimensions]
  );
  const daylightBeams = useMemo(
    () => (showDaylight ? getDaylightBeams(items, dimensions, openings) : []),
    [showDaylight, items, dimensions, openings]
  );

  const rugW = Math.min(dimensions.widthM * 0.56, 2.8);
  const rugL = Math.min(dimensions.lengthM * 0.52, 2.2);
  const rugX0 = (dimensions.widthM - rugW) / 2;
  const rugY0 = (dimensions.lengthM - rugL) / 2;
  const rugPts = [
    project(rugX0, rugY0, 0.005),
    project(rugX0 + rugW, rugY0, 0.005),
    project(rugX0 + rugW, rugY0 + rugL, 0.005),
    project(rugX0, rugY0 + rugL, 0.005),
  ];
  const rugPoly = rugPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  // Renders an extruded wireframe/silhouette box at offset (ox, oy) in local item coords
  const renderPart = (
    cx: number,
    cy: number,
    ox: number,
    oy: number,
    pw: number,
    pd: number,
    z0: number,
    z1: number,
    rotDeg: number,
    fillColor: string,
    key: string,
    isGhost = false,
    fillOpacity = 0.16,
  ) => {
    const hw = pw / 2;
    const hd = pd / 2;
    const worldCorners = [
      localToWorld(cx, cy, ox - hw, oy - hd, rotDeg),
      localToWorld(cx, cy, ox + hw, oy - hd, rotDeg),
      localToWorld(cx, cy, ox + hw, oy + hd, rotDeg),
      localToWorld(cx, cy, ox - hw, oy + hd, rotDeg),
    ];

    if (viewMode === '2d') {
      const pts = worldCorners.map((wc) => project(wc.x, wc.y, 0));
      const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      return (
        <polygon
          key={key}
          points={poly}
          fill={isGhost ? 'none' : fillColor}
          fillOpacity={isGhost ? 0 : Math.min(0.97, fillOpacity + 0.72)}
          stroke={movement.palette.ink}
          strokeWidth={isGhost ? 1.4 : 1.35}
          strokeDasharray={isGhost ? '5 4' : undefined}
        />
      );
    }

    const basePts = worldCorners.map((wc) => project(wc.x, wc.y, z0));
    const topPts = worldCorners.map((wc) => project(wc.x, wc.y, z1));
    const topPoly = topPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    // Rich opaque architectural shading so furniture finishes match exact photo colors clearly in 3D
    const sideOp = isGhost ? 0 : Math.min(0.98, 0.9 + fillOpacity * 0.2);
    const topOp = isGhost ? 0 : Math.min(0.99, 0.94 + fillOpacity * 0.15);
    const sideFaces: React.ReactNode[] = [];
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      const p1 = worldCorners[i];
      const p2 = worldCorners[next];
      const nx = p2.y - p1.y;
      const ny = -(p2.x - p1.x);
      if (nx + ny > 0) {
        const facePoly = [basePts[i], basePts[next], topPts[next], topPts[i]]
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ');
        const shade = nx > ny ? 0.9 : 0.76;
        sideFaces.push(
          <polygon
            key={`${key}-s-${i}`}
            points={facePoly}
            fill={isGhost ? 'none' : shadeHex(fillColor, shade)}
            fillOpacity={sideOp}
            stroke={movement.palette.ink}
            strokeWidth={isGhost ? 1.05 : 1.15}
            strokeLinejoin="round"
            strokeDasharray={isGhost ? '4 4' : undefined}
          />
        );
      }
    }

    return (
      <g key={key}>
        {sideFaces}
        <polygon
          points={topPoly}
          fill={isGhost ? 'none' : fillColor}
          fillOpacity={topOp}
          stroke={movement.palette.ink}
          strokeWidth={isGhost ? 1.2 : 1.25}
          strokeLinejoin="round"
          strokeDasharray={isGhost ? '4 4' : undefined}
        />
      </g>
    );
  };

  // Detailed architectural furniture renderer for both 2D plan symbols and 3D Iso
  const renderFurniture = (
    item: PlacedFurnitureItem,
    cx: number,
    cy: number,
    rotDeg: number,
    color: string,
    key: string,
    isGhost = false,
  ) => {
    const w = item.widthM;
    const d = item.depthM;
    const h = item.heightM;

    const hw = w / 2;
    const hd = d / 2;
    const footprint = [
      localToWorld(cx, cy, -hw, -hd, rotDeg),
      localToWorld(cx, cy, hw, -hd, rotDeg),
      localToWorld(cx, cy, hw, hd, rotDeg),
      localToWorld(cx, cy, -hw, hd, rotDeg),
    ].map((wc) => project(wc.x, wc.y, 0));
    const footprintPoly = footprint.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    const p3 = (ox: number, oy: number, z: number) => {
      const wc = localToWorld(cx, cy, ox, oy, rotDeg);
      return project(wc.x, wc.y, viewMode === '3d' ? z : 0);
    };

    const drawPoly = (
      pts: Array<[number, number, number]>,
      fill: string,
      fillOpacity: number,
      strokeWidth: number,
      subKey: string,
      strokeColor = movement.palette.ink,
    ) => {
      const ptStr = pts
        .map(([ox, oy, z]) => {
          const sp = p3(ox, oy, z);
          return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
        })
        .join(' ');
      return (
        <polygon
          key={`${key}-${subKey}`}
          points={ptStr}
          fill={isGhost ? 'none' : fill}
          fillOpacity={isGhost ? 0 : fillOpacity}
          stroke={strokeColor}
          strokeWidth={isGhost ? Math.max(0.9, strokeWidth * 0.85) : strokeWidth}
          strokeLinejoin="round"
          strokeDasharray={isGhost ? '3 3' : undefined}
        />
      );
    };

    const drawSeg = (
      a: [number, number, number],
      b: [number, number, number],
      strokeWidth: number,
      subKey: string,
      strokeOpacity = 0.85,
      strokeColor = movement.palette.ink,
    ) => {
      const pa = p3(a[0], a[1], a[2]);
      const pb = p3(b[0], b[1], b[2]);
      return (
        <line
          key={`${key}-${subKey}`}
          x1={pa.x}
          y1={pa.y}
          x2={pb.x}
          y2={pb.y}
          stroke={strokeColor}
          strokeOpacity={isGhost ? 0.55 : strokeOpacity}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={isGhost ? '3 3' : undefined}
        />
      );
    };

    const parts: React.ReactNode[] = [];
    const fillOp = 0.86;
    const pal = item.customColors
      ? {
          ...movement.palette,
          primary: item.customColors.primary,
          secondary: item.customColors.secondary,
          accent: item.customColors.accent,
          wood: item.customColors.wood,
        }
      : movement.palette;
    const vtag = (item.variantTag ?? '').toLowerCase();

    const drawCircleCylinder = (
      ox: number,
      oy: number,
      radW: number,
      radD: number,
      z0: number,
      z1: number,
      fillHex: string,
      subKey: string,
      op = 0.94,
    ) => {
      const segs = 18;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i < segs; i++) {
        const a = (i * Math.PI * 2) / segs;
        pts.push([ox + Math.cos(a) * radW, oy + Math.sin(a) * radD, z1]);
      }
      if (viewMode === '3d' && z1 > z0) {
        const lowPts: Array<[number, number, number]> = [];
        for (let i = 0; i < segs; i++) {
          const a = (i * Math.PI * 2) / segs;
          lowPts.push([ox + Math.cos(a) * radW, oy + Math.sin(a) * radD, z0]);
        }
        parts.push(drawPoly(lowPts, shadeHex(fillHex, 0.82), Math.max(0.9, op), 1.15, `${subKey}-low`));
        for (let i = 0; i < segs; i++) {
          const next = (i + 1) % segs;
          const aMid = ((i + 0.5) * Math.PI * 2) / segs;
          if (Math.cos(aMid) + Math.sin(aMid) > -0.15) {
            parts.push(
              drawPoly(
                [lowPts[i], lowPts[next], pts[next], pts[i]],
                shadeHex(fillHex, 0.86),
                Math.max(0.92, op),
                0.7,
                `${subKey}-rim-${i}`,
              ),
            );
          }
        }
      }
      parts.push(drawPoly(pts, fillHex, Math.max(0.95, op), 1.35, `${subKey}-top`));
    };

    if (item.shape === 'sofa') {
      const isSectional = vtag === 'sectional' || (d > 1.25 && w >= 2.0);
      const isCurved = vtag === 'curved';

      if (isSectional) {
        // Main 3-seat back span along top edge + right-side L chaise extension
        const mainD = d * 0.54;
        const mainY = -d * 0.22;
        parts.push(renderPart(cx, cy, 0, mainY, w * 0.96, mainD, 0.08, 0.22, rotDeg, pal.wood, `${key}-plinth`, isGhost, 0.28));
        parts.push(renderPart(cx, cy, -w * 0.16, mainY + 0.04, w * 0.62, mainD * 0.8, 0.22, h * 0.48, rotDeg, color, `${key}-sc-main`, isGhost, fillOp + 0.08));
        parts.push(renderPart(cx, cy, w * 0.3, d * 0.06, w * 0.34, d * 0.86, 0.22, h * 0.48, rotDeg, shadeHex(color, 1.04), `${key}-sc-chaise`, isGhost, fillOp + 0.1));
        parts.push(renderPart(cx, cy, 0, -d * 0.43, w * 0.96, d * 0.12, 0.12, h * 0.94, rotDeg, color, `${key}-backshell`, isGhost, fillOp + 0.12));
        parts.push(renderPart(cx, cy, -w * 0.435, mainY + 0.04, w * 0.11, mainD * 0.92, 0.12, h * 0.68, rotDeg, color, `${key}-armL`, isGhost, fillOp + 0.08));
        parts.push(renderPart(cx, cy, w * 0.435, mainY + 0.04, w * 0.11, mainD * 0.92, 0.12, h * 0.68, rotDeg, color, `${key}-armR`, isGhost, fillOp + 0.08));
        if (!isGhost) {
          [-0.28, -0.04, 0.22].forEach((fx, i) => {
            parts.push(renderPart(cx, cy, w * fx, -d * 0.34, w * 0.22, d * 0.11, h * 0.46, h * 0.96, rotDeg, shadeHex(color, 1.08), `${key}-bc-${i}`, false, fillOp + 0.1));
          });
          parts.push(renderPart(cx, cy, w * 0.3, d * 0.34, w * 0.28, d * 0.14, h * 0.48, h * 0.68, rotDeg - 12, pal.accent, `${key}-pillowC`, false, 0.36));
        }
      } else if (isCurved) {
        // True crescent curved sofa silhouette (angled arc segments instead of straight box)
        drawCircleCylinder(-w * 0.36, -d * 0.12, w * 0.14, d * 0.3, 0.06, h * 0.68, color, `${key}-crv-armL`, 0.96);
        drawCircleCylinder(w * 0.36, -d * 0.12, w * 0.14, d * 0.3, 0.06, h * 0.68, color, `${key}-crv-armR`, 0.96);
        [-0.3, -0.1, 0.1, 0.3].forEach((fx, i) => {
          const arcY = (1 - Math.abs(fx) * 2.2) * d * 0.16;
          const segAngle = fx * -26;
          parts.push(renderPart(cx, cy, w * fx, arcY, w * 0.23, d * 0.62, 0.08, h * 0.48, rotDeg + segAngle, color, `${key}-crv-sc-${i}`, isGhost, 0.95));
          parts.push(renderPart(cx, cy, w * fx * 1.04, arcY - d * 0.27, w * 0.24, d * 0.16, h * 0.24, h * 0.94, rotDeg + segAngle, shadeHex(color, 0.94), `${key}-crv-bc-${i}`, isGhost, 0.96));
        });
        if (!isGhost) {
          parts.push(renderPart(cx, cy, -w * 0.22, 0.04, 0.3, 0.14, h * 0.48, h * 0.74, rotDeg - 18, pal.accent, `${key}-crv-pilL`, false, 0.95));
          parts.push(renderPart(cx, cy, w * 0.22, 0.04, 0.3, 0.14, h * 0.48, h * 0.74, rotDeg + 18, pal.secondary, `${key}-crv-pilR`, false, 0.95));
        }
      } else {
        // 4 short wooden feet + lower plinth rail
        if (viewMode === '3d') {
          [
            [-w * 0.43, -d * 0.39],
            [w * 0.43, -d * 0.39],
            [w * 0.43, d * 0.39],
            [-w * 0.43, d * 0.39],
          ].forEach(([lx, ly], li) => {
            parts.push(drawSeg([lx, ly, 0], [lx, ly, 0.1], 2.2, `sleg-${li}`, 0.9, pal.wood));
          });
        }
        parts.push(
          renderPart(cx, cy, 0, d * 0.02, w * 0.94, d * 0.9, 0.08, 0.22, rotDeg, pal.wood, `${key}-plinth`, isGhost, 0.26),
        );
        // Segmented seat cushions (4 fluted bolster channels when curved/tufted, 3 classic otherwise)
        const count = isCurved || vtag === 'tufted' ? 4 : 3;
        const innerW = w * 0.74;
        const cushW = innerW / count - 0.02;
        for (let i = 0; i < count; i++) {
          const frac = (i / (count - 1) - 0.5) * (innerW - cushW);
          const curveAdvance = isCurved ? (1 - Math.abs((i / (count - 1) - 0.5) * 2)) * 0.08 : 0;
          parts.push(
            renderPart(cx, cy, frac, d * 0.08 + curveAdvance, cushW, d * 0.74, 0.22, h * 0.48, rotDeg, color, `${key}-sc-${i}`, isGhost, fillOp + 0.06),
          );
          if (!isGhost) {
            parts.push(
              drawSeg([frac - cushW * 0.35, d * 0.12 + curveAdvance, h * 0.485], [frac + cushW * 0.35, d * 0.12 + curveAdvance, h * 0.485], 0.75, `sc-seam-${i}`, 0.45),
            );
          }
        }
        // Outer sculpted back shell + segmented backrest cushions
        parts.push(
          renderPart(cx, cy, 0, -d * 0.4, w * (isCurved ? 0.88 : 1), d * 0.16, 0.12, h * 0.92, rotDeg, color, `${key}-backshell`, isGhost, fillOp + 0.08),
        );
        [-1, 0, 1].forEach((slot, idx) => {
          const ox = slot * (innerW / 3);
          parts.push(
            renderPart(cx, cy, ox, -d * 0.29, (innerW / 3 - 0.02) * 0.96, d * 0.16, h * 0.44, h, rotDeg, shadeHex(color, 1.06), `${key}-bc-${idx}`, isGhost, fillOp + 0.1),
          );
        });
        // Left & right sculpted armrests
        [-1, 1].forEach((side) => {
          const tag = side < 0 ? 'L' : 'R';
          parts.push(
            renderPart(cx, cy, side * w * 0.435, d * 0.03, w * 0.13, d * (isCurved ? 0.76 : 0.92), 0.12, h * 0.68, rotDeg, color, `${key}-arm-${tag}`, isGhost, fillOp + 0.08),
          );
          parts.push(
            drawPoly(
              [
                [side * w * 0.39, -d * 0.32, h * 0.69],
                [side * w * 0.48, -d * 0.32, h * 0.69],
                [side * w * 0.48, d * 0.36, h * 0.69],
                [side * w * 0.39, d * 0.36, h * 0.69],
              ],
              pal.surface,
              0.35,
              0.9,
              `armcap-${tag}`,
            ),
          );
        });
        // Angled corner accent throw pillows
        [-1, 1].forEach((side) => {
          const tag = side < 0 ? 'L' : 'R';
          parts.push(
            renderPart(
              cx + Math.cos((rotDeg * Math.PI) / 180) * (side * w * 0.31),
              cy + Math.sin((rotDeg * Math.PI) / 180) * (side * w * 0.31),
              0,
              -d * 0.15,
              0.34,
              0.14,
              h * 0.48,
              h * 0.78,
              rotDeg + side * -20,
              pal.accent,
              `${key}-throw-${tag}`,
              isGhost,
              0.38,
            ),
          );
        });
      }
    } else if (item.shape === 'bed') {
      // 4 timber legs + perimeter bed frame
      if (viewMode === '3d') {
        [
          [-w * 0.46, -d * 0.46],
          [w * 0.46, -d * 0.46],
          [w * 0.46, d * 0.46],
          [-w * 0.46, d * 0.46],
        ].forEach(([lx, ly], li) => {
          parts.push(drawSeg([lx, ly, 0], [lx, ly, 0.1], 2.1, `bleg-${li}`, 0.9, pal.wood));
        });
      }
      parts.push(renderPart(cx, cy, 0, 0, w, d, 0.08, h * 0.28, rotDeg, pal.wood, `${key}-frame`, isGhost, 0.28));
      // Panelled headboard (with optional triple-cane panels or wing slats)
      parts.push(renderPart(cx, cy, 0, -d * 0.45, w, d * 0.1, 0.08, h, rotDeg, pal.wood, `${key}-hb`, isGhost, 0.34));
      if (!isGhost) {
        if (vtag === 'cane-arch') {
          [-0.31, 0, 0.31].forEach((frac, si) => {
            parts.push(
              drawPoly(
                [
                  [w * (frac - 0.11), -d * 0.4, h * 0.42],
                  [w * (frac + 0.11), -d * 0.4, h * 0.42],
                  [w * (frac + 0.11), -d * 0.4, h * 0.92],
                  [w * (frac - 0.11), -d * 0.4, h * 0.92],
                ],
                pal.secondary,
                0.48,
                1.0,
                `hbcane-${si}`,
              ),
            );
          });
        } else {
          [-0.36, -0.18, 0, 0.18, 0.36].forEach((frac, si) => {
            parts.push(drawSeg([w * frac, -d * 0.4, h * 0.45], [w * frac, -d * 0.4, h * 0.95], 0.95, `hbslat-${si}`, 0.65));
          });
        }
      }
      // Plush mattress
      parts.push(renderPart(cx, cy, 0, d * 0.02, w * 0.92, d * 0.88, h * 0.24, h * 0.46, rotDeg, pal.surface, `${key}-mattress`, isGhost, 0.55));
      // Folded duvet + cuff + runner
      parts.push(renderPart(cx, cy, 0, d * 0.15, w * 0.96, d * 0.64, h * 0.42, h * 0.5, rotDeg, color, `${key}-duvet`, isGhost, fillOp + 0.12));
      parts.push(renderPart(cx, cy, 0, -d * 0.12, w * 0.96, d * 0.1, h * 0.47, h * 0.52, rotDeg, pal.surface, `${key}-cuff`, isGhost, 0.6));
      parts.push(renderPart(cx, cy, 0, d * 0.35, w * 0.97, d * 0.16, h * 0.49, h * 0.525, rotDeg, pal.accent, `${key}-runner`, isGhost, 0.36));
      if (vtag === 'tufted-bench') {
        parts.push(renderPart(cx, cy, 0, d * 0.46, w * 0.78, d * 0.16, 0.08, h * 0.44, rotDeg, pal.secondary, `${key}-footbench`, isGhost, 0.44));
      }
      // Twin sleeping pillows + bolster shams
      [-w * 0.23, w * 0.23].forEach((px, pi) => {
        parts.push(renderPart(cx, cy, px, -d * 0.34, w * 0.36, d * 0.1, h * 0.46, h * 0.61, rotDeg, color, `${key}-sham-${pi}`, isGhost, 0.32));
        parts.push(renderPart(cx, cy, px, -d * 0.25, w * 0.34, d * 0.15, h * 0.46, h * 0.57, rotDeg, pal.surface, `${key}-pil-${pi}`, isGhost, 0.68));
      });
    } else if (item.shape === 'nightstand') {
      if (vtag === 'pedestal') {
        drawCircleCylinder(0, 0, w * 0.42, d * 0.42, 0, h - 0.05, pal.primary, `${key}-nsped`, 0.95);
        drawCircleCylinder(0, 0, w * 0.48, d * 0.48, h - 0.05, h, pal.wood, `${key}-nstop-round`, 0.96);
        if (!isGhost) {
          drawCircleCylinder(-w * 0.1, -d * 0.08, w * 0.19, d * 0.19, h, h + 0.22, pal.secondary, `${key}-nslamp`, 0.94);
        }
      } else {
        const legH = 0.14;
        if (viewMode === '3d') {
          [
            [-w * 0.4, -d * 0.38],
            [w * 0.4, -d * 0.38],
            [w * 0.4, d * 0.38],
            [-w * 0.4, d * 0.38],
          ].forEach(([lx, ly], li) => {
            parts.push(drawSeg([lx, ly, 0], [lx, ly, legH], 1.7, `nsleg-${li}`, 0.9, pal.wood));
          });
        }
        parts.push(renderPart(cx, cy, 0, 0, w, d, legH, h - 0.04, rotDeg, color, `${key}-nsbody`, isGhost, 0.94));
        parts.push(renderPart(cx, cy, 0, 0, w * 1.04, d * 1.04, h - 0.04, h, rotDeg, pal.wood, `${key}-nstop`, isGhost, 0.96));
        if (!isGhost) {
          parts.push(drawSeg([-w * 0.4, hd + 0.01, (legH + h) * 0.5], [w * 0.4, hd + 0.01, (legH + h) * 0.5], 1.1, 'ns-drw', 0.8));
          parts.push(drawSeg([-w * 0.12, hd + 0.02, h * 0.74], [w * 0.12, hd + 0.02, h * 0.74], 2, 'ns-pull1', 0.95, pal.accent));
          drawCircleCylinder(-w * 0.12, -d * 0.08, w * 0.2, d * 0.2, h, h + 0.22, pal.surface, `${key}-nslamp`, 0.95);
        }
      }
    } else if (item.shape === 'coffee-table') {
      const topZ0 = Math.max(0.1, h - 0.055);
      const isRound = vtag === 'round';
      const isOval = vtag === 'oval' || vtag === 'pedestal-oval';
      const isLiveEdge = vtag === 'live-edge';
      const isNested = vtag === 'nested';
      if (isRound) {
        drawCircleCylinder(0, 0, w * 0.43, d * 0.43, 0.02, topZ0, pal.secondary, `${key}-drum`, 0.94);
        drawCircleCylinder(0, 0, w * 0.49, d * 0.49, topZ0, h, pal.primary, `${key}-rtop`, 0.96);
      } else if (isOval) {
        drawCircleCylinder(-w * 0.22, 0, w * 0.13, d * 0.34, 0.02, topZ0, pal.wood, `${key}-opillL`, 0.94);
        drawCircleCylinder(w * 0.22, 0, w * 0.13, d * 0.34, 0.02, topZ0, pal.wood, `${key}-opillR`, 0.94);
        drawCircleCylinder(0, 0, w * 0.49, d * 0.48, topZ0, h, pal.primary, `${key}-ovaltop`, 0.97);
      } else if (isLiveEdge) {
        if (viewMode === '3d') {
          parts.push(drawSeg([-w * 0.35, -d * 0.32, 0], [-w * 0.35, d * 0.32, topZ0], 2.4, 'ulegL', 0.9, pal.accent));
          parts.push(drawSeg([w * 0.35, -d * 0.32, 0], [w * 0.35, d * 0.32, topZ0], 2.4, 'ulegR', 0.9, pal.accent));
        }
        const livePts: Array<[number, number, number]> = [
          [-w * 0.48, -d * 0.36, h],
          [-w * 0.16, -d * 0.46, h],
          [w * 0.22, -d * 0.38, h],
          [w * 0.49, -d * 0.28, h],
          [w * 0.46, d * 0.34, h],
          [w * 0.12, d * 0.46, h],
          [-w * 0.24, d * 0.39, h],
          [-w * 0.49, d * 0.26, h],
        ];
        parts.push(drawPoly(livePts, pal.wood, 0.96, 1.5, `${key}-live-slab`));
      } else if (isNested) {
        drawCircleCylinder(-w * 0.16, -d * 0.04, w * 0.34, d * 0.44, 0.03, h, pal.primary, `${key}-nest1`, 0.96);
        drawCircleCylinder(w * 0.2, d * 0.1, w * 0.26, d * 0.34, 0.02, h - 0.08, pal.wood, `${key}-nest2`, 0.95);
      } else {
        parts.push(renderPart(cx, cy, 0, 0, w * 0.58, d * 0.56, 0.03, topZ0, rotDeg, pal.wood, `${key}-ped`, isGhost, 0.92));
        parts.push(renderPart(cx, cy, 0, 0, w, d, topZ0, h, rotDeg, color, `${key}-ctop`, isGhost, 0.96));
      }
      if (!isGhost) {
        parts.push(renderPart(cx, cy, -w * 0.14, 0, w * 0.24, d * 0.32, h, h + 0.04, rotDeg, pal.surface, `${key}-book`, false, 0.95));
        drawCircleCylinder(w * 0.18, 0.02, 0.09, 0.09, h, h + 0.06, pal.accent, `${key}-mug`, 0.95);
      }
    } else if (item.shape === 'dining-table') {
      const topZ0 = Math.max(0.14, h - 0.055);
      const isRoundMarble = vtag === 'round-marble' || vtag === 'round';
      const isOvalDining = vtag === 'pedestal-oval' || vtag === 'oval';
      const isTrestle = vtag === 'trestle';
      if (isRoundMarble) {
        drawCircleCylinder(0, 0, w * 0.22, d * 0.22, 0.02, topZ0, pal.secondary, `${key}-fluted-drum`, 0.94);
        drawCircleCylinder(0, 0, w * 0.46, d * 0.46, topZ0, h, pal.primary, `${key}-marble-top`, 0.97);
        [0, 90, 180, 270].forEach((ang, ci) => {
          const rRad = (ang * Math.PI) / 180;
          const cxOff = Math.cos(rRad) * w * 0.42;
          const cyOff = Math.sin(rRad) * d * 0.42;
          parts.push(renderPart(cx, cy, cxOff, cyOff, 0.38, 0.38, 0.05, h * 0.56, rotDeg + ang, pal.accent, `${key}-rchair-${ci}`, isGhost, 0.92));
        });
      } else if (isOvalDining) {
        drawCircleCylinder(-w * 0.23, 0, w * 0.11, d * 0.22, 0.02, topZ0, pal.wood, `${key}-odrumL`, 0.94);
        drawCircleCylinder(w * 0.23, 0, w * 0.11, d * 0.22, 0.02, topZ0, pal.wood, `${key}-odrumR`, 0.94);
        drawCircleCylinder(0, 0, w * 0.48, d * 0.36, topZ0, h, color, `${key}-oval-dtop`, 0.97);
        [-0.25, 0.25].forEach((fx, ci) => {
          parts.push(renderPart(cx, cy, w * fx, -d * 0.4, 0.4, 0.34, 0.04, h * 0.62, rotDeg, pal.secondary, `${key}-odcT-${ci}`, isGhost, 0.94));
          parts.push(renderPart(cx, cy, w * fx, d * 0.4, 0.4, 0.34, 0.04, h * 0.62, rotDeg, pal.secondary, `${key}-odcB-${ci}`, isGhost, 0.94));
        });
      } else {
        parts.push(renderPart(cx, cy, 0, 0, w * 0.84, d * 0.68, topZ0 - 0.05, topZ0, rotDeg, pal.wood, `${key}-dapron`, isGhost, 0.92));
        if (viewMode === '3d') {
          if (isTrestle) {
            parts.push(drawSeg([-w * 0.32, -d * 0.26, 0], [-w * 0.32, d * 0.26, topZ0], 2.6, 'trL1', 0.92, pal.wood));
            parts.push(drawSeg([-w * 0.32, d * 0.26, 0], [-w * 0.32, -d * 0.26, topZ0], 2.6, 'trL2', 0.92, pal.wood));
            parts.push(drawSeg([w * 0.32, -d * 0.26, 0], [w * 0.32, d * 0.26, topZ0], 2.6, 'trR1', 0.92, pal.wood));
            parts.push(drawSeg([w * 0.32, d * 0.26, 0], [w * 0.32, -d * 0.26, topZ0], 2.6, 'trR2', 0.92, pal.wood));
            parts.push(drawSeg([-w * 0.32, 0, topZ0 * 0.45], [w * 0.32, 0, topZ0 * 0.45], 2.4, 'trCross', 0.9, pal.wood));
          } else {
            [
              [-w * 0.38, -d * 0.32],
              [w * 0.38, -d * 0.32],
              [w * 0.38, d * 0.32],
              [-w * 0.38, d * 0.32],
            ].forEach(([lx, ly], li) => {
              parts.push(drawSeg([lx, ly, 0], [lx, ly, topZ0], 2, `dleg-${li}`, 0.9, pal.wood));
            });
          }
        }
        parts.push(renderPart(cx, cy, 0, 0, w * 0.92, d * 0.66, topZ0, h, rotDeg, color, `${key}-dtop`, isGhost, 0.96));
        [-0.28, 0.28].forEach((fx, ci) => {
          parts.push(renderPart(cx, cy, w * fx, -d * 0.4, 0.4, 0.34, 0.04, h * 0.62, rotDeg, pal.secondary, `${key}-dcT-${ci}`, isGhost, 0.94));
          parts.push(renderPart(cx, cy, w * fx, d * 0.4, 0.4, 0.34, 0.04, h * 0.62, rotDeg, pal.secondary, `${key}-dcB-${ci}`, isGhost, 0.94));
        });
        if (!isGhost) {
          drawCircleCylinder(0, 0, 0.14, 0.14, h, h + 0.06, pal.accent, `${key}-centerpiece`, 0.95);
        }
      }
    } else if (item.shape === 'vanity') {
      const topZ0 = Math.max(0.12, h - 0.05);
      const isLChest = vtag === 'l-chest';
      parts.push(renderPart(cx, cy, isLChest ? -w * 0.14 : 0, -d * 0.08, isLChest ? w * 0.72 : w, d * 0.68, h * 0.56, topZ0, rotDeg, color, `${key}-vdresser`, isGhost, 0.95));
      if (isLChest) {
        parts.push(renderPart(cx, cy, w * 0.34, -d * 0.08, w * 0.32, d * 0.74, 0.04, h + 0.08, rotDeg, pal.wood, `${key}-vlchest`, isGhost, 0.96));
      }
      if (viewMode === '3d') {
        [
          [-w * 0.44, -d * 0.36],
          [w * 0.44, -d * 0.36],
          [w * 0.44, d * 0.18],
          [-w * 0.44, d * 0.18],
        ].forEach(([lx, ly], li) => {
          parts.push(drawSeg([lx, ly, 0], [lx, ly, h * 0.56], 1.7, `vleg-${li}`, 0.92, pal.accent));
        });
      }
      parts.push(renderPart(cx, cy, 0, -d * 0.08, w * 1.02, d * 0.72, topZ0, h, rotDeg, pal.wood, `${key}-vtop`, isGhost, 0.96));
      const mirH = h + 0.56;
      if (vtag === 'ring-mirror') {
        const mirC = p3(0, -d * 0.34, (h + mirH) * 0.5);
        const rMir = Math.max(12, Math.min(w * 0.24, 0.3) * pxPerM);
        parts.push(
          <circle
            key={`${key}-vmirror`}
            cx={mirC.x}
            cy={mirC.y}
            r={rMir}
            fill={isGhost ? 'none' : pal.surface}
            fillOpacity={0.86}
            stroke={pal.accent}
            strokeWidth="2.8"
          />,
        );
      } else if (vtag === 'arch-mirror') {
        const archPts: Array<[number, number, number]> = [
          [-w * 0.24, -d * 0.33, h + 0.02],
          [w * 0.24, -d * 0.33, h + 0.02],
          [w * 0.24, -d * 0.33, mirH - 0.18],
          [w * 0.14, -d * 0.33, mirH - 0.04],
          [0, -d * 0.33, mirH],
          [-w * 0.14, -d * 0.33, mirH - 0.04],
          [-w * 0.24, -d * 0.33, mirH - 0.18],
        ];
        parts.push(drawPoly(archPts, pal.surface, 0.86, 2.2, `${key}-vmarch`, pal.accent));
      } else {
        const mirW = vtag === 'wide-mirror' ? w * 0.78 : w * 0.54;
        parts.push(renderPart(cx, cy, isLChest ? -w * 0.14 : 0, -d * 0.34, mirW, 0.04, h + 0.02, mirH, rotDeg, pal.accent, `${key}-vmframe`, isGhost, 0.92));
        parts.push(renderPart(cx, cy, isLChest ? -w * 0.14 : 0, -d * 0.32, mirW * 0.88, 0.02, h + 0.06, mirH - 0.04, rotDeg, pal.surface, `${key}-vmglass`, isGhost, 0.9));
      }
      drawCircleCylinder(0, d * 0.34, 0.21, 0.21, 0.02, h * 0.58, pal.secondary, `${key}-vsbench`, 0.95);
    } else if (item.shape === 'kitchen') {
      // Kitchen island / counter unit with Shaker cabinets, countertop, inset sink + 4-burner stove + stools
      const cabTopZ = h - 0.06;
      parts.push(renderPart(cx, cy, 0, -d * 0.08, w, d * 0.72, 0, cabTopZ, rotDeg, pal.primary, `${key}-kcab`, isGhost, 0.36));
      parts.push(renderPart(cx, cy, 0, -d * 0.06, w * 1.03, d * 0.78, cabTopZ, h, rotDeg, pal.secondary, `${key}-kcounter`, isGhost, 0.55));
      if (!isGhost) {
        // Left Sink Basin + Faucet
        parts.push(renderPart(cx, cy, -w * 0.24, -d * 0.06, w * 0.24, d * 0.44, h, h + 0.01, rotDeg, pal.wood, `${key}-ksink`, false, 0.45));
        parts.push(drawSeg([-w * 0.24, -d * 0.24, h + 0.01], [-w * 0.24, -d * 0.14, h + 0.22], 2.2, 'kfaucet', 0.9, pal.accent));
        // Right 4-burner Cooktop + Grates
        parts.push(renderPart(cx, cy, w * 0.22, -d * 0.06, w * 0.28, d * 0.48, h, h + 0.015, rotDeg, pal.ink, `${key}-kstove`, false, 0.42));
        [
          [w * 0.15, -d * 0.16],
          [w * 0.29, -d * 0.16],
          [w * 0.15, d * 0.04],
          [w * 0.29, d * 0.04],
        ].forEach(([bx, by], bi) => {
          drawCircleCylinder(bx, by, 0.07, 0.07, h + 0.015, h + 0.028, pal.accent, `${key}-burn-${bi}`, 0.6);
        });
        if (vtag !== 'galley') {
          [-0.28, 0, 0.28].forEach((fx, si) => {
            drawCircleCylinder(w * fx, d * 0.38, 0.18, 0.16, 0.02, h * 0.72, pal.wood, `${key}-kstool-${si}`, 0.52);
          });
        }
      }
    } else if (item.shape === 'table' || item.shape === 'desk') {
      const topZ0 = Math.max(0.1, h - 0.055);
      const apronZ0 = Math.max(0.08, topZ0 - 0.055);
      if (item.shape === 'desk') {
        if (vtag === 'floating') {
          parts.push(renderPart(cx, cy, 0, 0, w * 0.94, d * 0.85, topZ0 - 0.14, topZ0, rotDeg, pal.wood, `${key}-dfloatdrawer`, isGhost, 0.94));
        } else if (vtag === 'hairpin') {
          if (viewMode === '3d') {
            [
              [-w * 0.44, -d * 0.38],
              [w * 0.44, -d * 0.38],
              [w * 0.44, d * 0.38],
              [-w * 0.44, d * 0.38],
            ].forEach(([lx, ly], li) => {
              parts.push(drawSeg([lx * 0.85, ly * 0.85, 0], [lx, ly, topZ0], 1.5, `hlegA-${li}`, 0.95, pal.accent));
              parts.push(drawSeg([lx * 0.95, ly * 0.95, 0], [lx, ly, topZ0], 1.5, `hlegB-${li}`, 0.95, pal.accent));
            });
          }
        } else {
          parts.push(renderPart(cx, cy, w * 0.3, 0, w * 0.31, d * 0.86, 0.04, apronZ0, rotDeg, pal.wood, `${key}-ped`, isGhost, 0.94));
          if (!isGhost && viewMode === '3d') {
            [0.24, 0.46, 0.68].forEach((frac, di) => {
              const dz = 0.06 + (apronZ0 - 0.08) * frac;
              parts.push(drawSeg([w * 0.17, d * 0.435, dz], [w * 0.43, d * 0.435, dz], 0.9, `drw-${di}`, 0.75));
              parts.push(drawSeg([w * 0.26, d * 0.44, dz - 0.04], [w * 0.34, d * 0.44, dz - 0.04], 1.4, `pull-${di}`, 0.85, pal.accent));
            });
          }
          if (viewMode === '3d') {
            [
              [-w * 0.44, -d * 0.39],
              [-w * 0.44, d * 0.39],
            ].forEach(([lx, ly], li) => {
              parts.push(drawSeg([lx, ly, 0], [lx, ly, apronZ0], 1.7, `dleg-${li}`, 0.9, pal.wood));
            });
            parts.push(drawSeg([-w * 0.44, -d * 0.39, 0.18], [-w * 0.44, d * 0.39, 0.18], 1.1, 'dbrace', 0.7, pal.wood));
          }
        }
      } else {
        parts.push(renderPart(cx, cy, 0, 0, w * 0.86, d * 0.82, apronZ0, topZ0, rotDeg, pal.wood, `${key}-apron`, isGhost, 0.22));
        if (viewMode === '3d') {
          [
            [-w * 0.41, -d * 0.38],
            [w * 0.41, -d * 0.38],
            [w * 0.41, d * 0.38],
            [-w * 0.41, d * 0.38],
          ].forEach(([lx, ly], li) => {
            parts.push(drawSeg([lx, ly, 0], [lx * 0.96, ly * 0.96, apronZ0], 1.8, `tleg-${li}`, 0.9, pal.wood));
          });
        }
      }

      parts.push(renderPart(cx, cy, 0, 0, w, d, topZ0, h, rotDeg, color, `${key}-top`, isGhost, fillOp + 0.06));
      if (!isGhost) {
        parts.push(
          drawPoly(
            [
              [-w * 0.44, -d * 0.4, h + 0.004],
              [w * 0.44, -d * 0.4, h + 0.004],
              [w * 0.44, d * 0.4, h + 0.004],
              [-w * 0.44, d * 0.4, h + 0.004],
            ],
            'none',
            0,
            0.75,
            'chamfer',
          ),
        );
      }

      if (item.shape === 'desk') {
        parts.push(renderPart(cx, cy, -w * 0.06, d * 0.06, w * 0.44, d * 0.42, h, h + 0.012, rotDeg, pal.secondary, `${key}-mat`, isGhost, 0.34));
        parts.push(renderPart(cx, cy, -w * 0.1, d * 0.12, w * 0.26, d * 0.15, h + 0.012, h + 0.025, rotDeg, pal.surface, `${key}-kb`, isGhost, 0.65));
        parts.push(renderPart(cx, cy, -w * 0.06, -d * 0.25, w * 0.14, d * 0.12, h, h + 0.02, rotDeg, pal.ink, `${key}-mbase`, isGhost, 0.4));
        parts.push(renderPart(cx, cy, -w * 0.06, -d * 0.26, w * 0.44, 0.045, h + 0.1, h + 0.42, rotDeg, pal.ink, `${key}-scr`, isGhost, 0.32));
        if (viewMode === '3d') {
          parts.push(drawSeg([-w * 0.06, -d * 0.26, h + 0.02], [-w * 0.06, -d * 0.26, h + 0.1], 2.1, 'mneck', 0.9));
        }
      } else if (!isGhost) {
        parts.push(
          drawPoly(
            [
              [-w * 0.14, -d * 0.34, h + 0.005],
              [w * 0.14, -d * 0.34, h + 0.005],
              [w * 0.14, d * 0.34, h + 0.005],
              [-w * 0.14, d * 0.34, h + 0.005],
            ],
            pal.surface,
            0.35,
            0.85,
            'runner',
          ),
        );
        const bowlC = p3(0, 0, h + 0.03);
        const rBowl = Math.max(4, Math.min(w, d) * pxPerM * 0.14);
        parts.push(
          <circle key={`${key}-bowl`} cx={bowlC.x} cy={bowlC.y} r={rBowl} fill={pal.accent} fillOpacity="0.4" stroke={pal.ink} strokeWidth="1" />,
        );
      }
    } else if (item.shape === 'chair') {
      const seatH = h * 0.46;
      const isLounge = /lounge|arm/i.test(item.name) || w >= 0.65;
      if (viewMode === '3d') {
        [
          [-w * 0.38, -d * 0.36],
          [w * 0.38, -d * 0.36],
          [w * 0.38, d * 0.36],
          [-w * 0.38, d * 0.36],
        ].forEach(([lx, ly], li) => {
          parts.push(drawSeg([lx, ly, 0], [lx, ly, seatH - 0.02], 1.5, `cl-${li}`, 0.9, pal.wood));
        });
        parts.push(drawSeg([-w * 0.38, 0, seatH * 0.35], [w * 0.38, 0, seatH * 0.35], 1, 'cstretch', 0.55));
      }
      parts.push(renderPart(cx, cy, 0, d * 0.03, w * 0.84, d * 0.82, seatH - 0.07, seatH, rotDeg, pal.wood, `${key}-cframe`, isGhost, 0.25));
      parts.push(renderPart(cx, cy, 0, d * 0.05, w * 0.78, d * 0.74, seatH, seatH + 0.06, rotDeg, color, `${key}-cseat`, isGhost, fillOp + 0.12));
      parts.push(renderPart(cx, cy, 0, -d * 0.34, w * 0.84, d * 0.14, seatH, h, rotDeg, color, `${key}-cback`, isGhost, fillOp + 0.14));
      if (!isGhost) {
        parts.push(drawSeg([-w * 0.24, -d * 0.27, seatH + 0.04], [-w * 0.24, -d * 0.27, h - 0.04], 0.9, 'csp-1', 0.55));
        parts.push(drawSeg([0, -d * 0.27, seatH + 0.04], [0, -d * 0.27, h - 0.04], 0.9, 'csp-2', 0.55));
        parts.push(drawSeg([w * 0.24, -d * 0.27, seatH + 0.04], [w * 0.24, -d * 0.27, h - 0.04], 0.9, 'csp-3', 0.55));
      }
      if (isLounge) {
        parts.push(renderPart(cx, cy, -w * 0.41, d * 0.04, w * 0.12, d * 0.78, seatH, seatH + 0.18, rotDeg, pal.wood, `${key}-carmL`, isGhost, 0.3));
        parts.push(renderPart(cx, cy, w * 0.41, d * 0.04, w * 0.12, d * 0.78, seatH, seatH + 0.18, rotDeg, pal.wood, `${key}-carmR`, isGhost, 0.3));
      }
    } else if (item.shape === 'wardrobe') {
      if (vtag === 'open-closet') {
        parts.push(renderPart(cx, cy, -w * 0.22, 0, w * 0.52, d * 0.96, 0.04, h * 0.56, rotDeg, pal.wood, `${key}-wchest`, isGhost, 0.94));
        parts.push(renderPart(cx, cy, w * 0.26, 0, w * 0.46, d * 0.92, 0.04, h, rotDeg, color, `${key}-wrailbox`, isGhost, 0.92));
        if (!isGhost && viewMode === '3d') {
          parts.push(drawSeg([w * 0.04, 0, h * 0.88], [w * 0.46, 0, h * 0.88], 2.2, 'wrod', 0.95, pal.accent));
          [0.12, 0.24, 0.36].forEach((gx, gi) => {
            parts.push(renderPart(cx, cy, w * gx, 0, w * 0.07, d * 0.55, h * 0.32, h * 0.84, rotDeg, gi % 2 === 0 ? pal.secondary : pal.accent, `${key}-gar-${gi}`, false, 0.92));
          });
        }
      } else {
        parts.push(renderPart(cx, cy, 0, 0, w * 0.98, d * 0.96, 0, 0.08, rotDeg, pal.wood, `${key}-wbase`, isGhost, 0.94));
        parts.push(renderPart(cx, cy, 0, 0, w, d, 0.08, h - 0.06, rotDeg, color, `${key}-wbody`, isGhost, 0.95));
        parts.push(renderPart(cx, cy, 0, 0, w * 1.03, d * 1.04, h - 0.06, h, rotDeg, pal.wood, `${key}-wcrown`, isGhost, 0.96));
        if (!isGhost) {
          parts.push(drawSeg([0, hd + 0.005, 0.1], [0, hd + 0.005, h - 0.08], 1.4, 'wseam', 0.9));
          if (viewMode === '3d') {
            [-1, 1].forEach((side) => {
              const px0 = side < 0 ? -w * 0.42 : w * 0.08;
              const px1 = side < 0 ? -w * 0.08 : w * 0.42;
              parts.push(
                drawPoly(
                  [
                    [px0, hd + 0.005, 0.2],
                    [px1, hd + 0.005, 0.2],
                    [px1, hd + 0.005, h - 0.18],
                    [px0, hd + 0.005, h - 0.18],
                  ],
                  vtag === 'cane' || vtag === 'mosaic' || vtag === 'carved' ? pal.secondary : 'none',
                  vtag === 'cane' || vtag === 'mosaic' || vtag === 'carved' ? 0.72 : 0,
                  1.0,
                  `wpan-${side}`,
                ),
              );
              if (vtag === 'mosaic') {
                parts.push(drawSeg([px0, hd + 0.01, 0.25], [px1, hd + 0.01, h * 0.55], 1.1, `wm1-${side}`, 0.75, pal.accent));
                parts.push(drawSeg([px0, hd + 0.01, h * 0.55], [px1, hd + 0.01, 0.25], 1.1, `wm2-${side}`, 0.75, pal.accent));
              }
              parts.push(drawSeg([side * w * 0.05, hd + 0.015, h * 0.42], [side * w * 0.05, hd + 0.015, h * 0.58], 2.2, `whan-${side}`, 0.95, pal.accent));
            });
          }
        }
      }
    } else if (item.shape === 'shelf') {
      parts.push(renderPart(cx, cy, 0, -hd * 0.85, w, d * 0.15, 0, h, rotDeg, pal.wood, `${key}-shback`, isGhost, 0.94));
      parts.push(renderPart(cx, cy, -w * 0.46, 0, w * 0.08, d, 0, h, rotDeg, pal.wood, `${key}-shL`, isGhost, 0.94));
      parts.push(renderPart(cx, cy, w * 0.46, 0, w * 0.08, d, 0, h, rotDeg, pal.wood, `${key}-shR`, isGhost, 0.94));
      [0.04, 0.34, 0.65, 0.96].forEach((frac, si) => {
        const z = h * frac;
        parts.push(renderPart(cx, cy, 0, 0, w * 0.92, d * 0.94, z, z + 0.045, rotDeg, color, `${key}-tier-${si}`, isGhost, 0.95));
      });
      if (!isGhost && viewMode === '3d') {
        parts.push(renderPart(cx, cy, -w * 0.22, d * 0.05, w * 0.18, d * 0.55, h * 0.385, h * 0.59, rotDeg, pal.accent, `${key}-bk1`, false, 0.94));
        parts.push(renderPart(cx, cy, w * 0.18, d * 0.05, w * 0.22, d * 0.55, h * 0.695, h * 0.9, rotDeg, pal.secondary, `${key}-bk2`, false, 0.94));
      }
    } else if (item.shape === 'plant') {
      const potZ = h * 0.38;
      // Tapered octagonal ceramic pot + rim + soil
      const potPts: Array<[number, number, number]> = [];
      const soilPts: Array<[number, number, number]> = [];
      const rx = w * 0.32;
      const ry = d * 0.32;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        potPts.push([Math.cos(a) * rx, Math.sin(a) * ry, potZ]);
        soilPts.push([Math.cos(a) * rx * 0.82, Math.sin(a) * ry * 0.82, potZ + 0.01]);
      }
      parts.push(renderPart(cx, cy, 0, 0, w * 0.56, d * 0.56, 0, potZ, rotDeg, movement.palette.wood, `${key}-pot`, isGhost, 0.3));
      parts.push(drawPoly(potPts, movement.palette.wood, 0.38, 1.2, 'potrim'));
      if (!isGhost) {
        parts.push(drawPoly(soilPts, movement.palette.ink, 0.45, 0.8, 'soil'));
      }
      // 7 radiating botanical leaves with midrib veins
      const leafCenter = project(cx, cy, viewMode === '3d' ? h * 0.72 : 0);
      const rPx = Math.max(10, (w * pxPerM) / 2);
      const frondAngles = [-140, -95, -45, 5, 52, 105, 155];
      parts.push(
        <g key={`${key}-foliage`}>
          {frondAngles.map((deg, fi) => {
            const rad = ((deg + rotDeg) * Math.PI) / 180;
            const len = rPx * (fi % 2 === 0 ? 1.05 : 0.82);
            const tipX = leafCenter.x + Math.cos(rad) * len;
            const tipY = leafCenter.y + Math.sin(rad) * len * (viewMode === '3d' ? 0.78 : 1);
            const perp = rad + Math.PI / 2;
            const wLeaf = len * 0.32;
            const c1x = leafCenter.x + Math.cos(rad) * (len * 0.48) + Math.cos(perp) * wLeaf;
            const c1y = leafCenter.y + Math.sin(rad) * (len * 0.48) * (viewMode === '3d' ? 0.78 : 1) + Math.sin(perp) * wLeaf;
            const c2x = leafCenter.x + Math.cos(rad) * (len * 0.48) - Math.cos(perp) * wLeaf;
            const c2y = leafCenter.y + Math.sin(rad) * (len * 0.48) * (viewMode === '3d' ? 0.78 : 1) - Math.sin(perp) * wLeaf;
            const leafD = `M ${leafCenter.x.toFixed(1)} ${leafCenter.y.toFixed(1)} Q ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)} Q ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${leafCenter.x.toFixed(1)} ${leafCenter.y.toFixed(1)} Z`;
            return (
              <g key={`${key}-leaf-${fi}`}>
                <path
                  d={leafD}
                  fill={isGhost ? 'none' : fi % 2 === 0 ? color : shadeHex(color, 1.15)}
                  fillOpacity={isGhost ? 0 : 0.46}
                  stroke={movement.palette.ink}
                  strokeWidth="1.05"
                  strokeDasharray={isGhost ? '3 3' : undefined}
                />
                {!isGhost && (
                  <line
                    x1={leafCenter.x}
                    y1={leafCenter.y}
                    x2={tipX}
                    y2={tipY}
                    stroke={movement.palette.ink}
                    strokeOpacity="0.45"
                    strokeWidth="0.7"
                  />
                )}
              </g>
            );
          })}
        </g>,
      );
    } else {
      // Sculpted floor lamp: weighted base, slender stem, tapered conical fabric shade + warm light halo
      const baseC = project(cx, cy, 0);
      const neckC = project(cx, cy, viewMode === '3d' ? h * 0.72 : 0);
      const topC = project(cx, cy, viewMode === '3d' ? h : 0);
      const rPx = Math.max(9, w * pxPerM * 0.48);
      const topRx = rPx * 0.62;
      const ySquash = viewMode === '3d' ? 0.52 : 1;
      parts.push(
        <g key={`${key}-lamp`}>
          {!isGhost && (
            <ellipse
              cx={neckC.x}
              cy={neckC.y}
              rx={rPx * 1.45}
              ry={rPx * 1.45 * ySquash}
              fill={movement.palette.accent}
              fillOpacity="0.14"
            />
          )}
          <ellipse
            cx={baseC.x}
            cy={baseC.y}
            rx={rPx * 0.68}
            ry={rPx * 0.68 * ySquash}
            fill={isGhost ? 'none' : movement.palette.wood}
            fillOpacity="0.34"
            stroke={movement.palette.ink}
            strokeWidth="1.2"
          />
          {viewMode === '3d' && (
            <>
              <line x1={baseC.x} y1={baseC.y} x2={neckC.x} y2={neckC.y} stroke={movement.palette.ink} strokeWidth="2" />
              {/* Tapered drum/cone shade body */}
              <polygon
                points={`${(neckC.x - rPx).toFixed(1)},${neckC.y.toFixed(1)} ${(neckC.x + rPx).toFixed(1)},${neckC.y.toFixed(1)} ${(topC.x + topRx).toFixed(1)},${topC.y.toFixed(1)} ${(topC.x - topRx).toFixed(1)},${topC.y.toFixed(1)}`}
                fill={isGhost ? 'none' : color}
                fillOpacity={isGhost ? 0 : 0.36}
                stroke={movement.palette.ink}
                strokeWidth="1.25"
                strokeLinejoin="round"
              />
            </>
          )}
          <ellipse
            cx={topC.x}
            cy={topC.y}
            rx={viewMode === '3d' ? topRx : rPx}
            ry={(viewMode === '3d' ? topRx : rPx) * ySquash}
            fill={isGhost ? 'none' : movement.palette.surface}
            fillOpacity={isGhost ? 0 : 0.55}
            stroke={movement.palette.ink}
            strokeWidth="1.25"
          />
          {!isGhost && viewMode === '2d' && (
            <circle cx={topC.x} cy={topC.y} r={rPx * 0.26} fill={movement.palette.accent} stroke={movement.palette.ink} strokeWidth="0.9" />
          )}
        </g>,
      );
    }

    return (
      <g key={key} opacity={isGhost ? 0.65 : 1}>
        <polygon points={footprintPoly} fill="transparent" />
        {parts}
      </g>
    );
  };

  const selectedItem = items.find((i) => i.id === selectedId) ?? null;
  const ghostItem = ghostSuggestion
    ? items.find((i) => i.id === ghostSuggestion.targetItemId)
    : null;

  const floorFill =
    movement.floorFinish === 'oak-planks'
      ? `url(#${patNs}-planks)`
      : movement.floorFinish === 'terrazzo'
      ? `url(#${patNs}-terrazzo)`
      : movement.floorFinish === 'parquet'
      ? `url(#${patNs}-parquet)`
      : movement.floorFinish === 'marble'
      ? `url(#${patNs}-marble)`
      : movement.floorFinish === 'concrete'
      ? `url(#${patNs}-concrete)`
      : movement.floorFinish === 'stone-tatami'
      ? `url(#${patNs}-tatami)`
      : movement.floorFinish === 'terracotta'
      ? `url(#${patNs}-terracotta)`
      : movement.floorFinish === 'distressed-wood'
      ? `url(#${patNs}-distressed)`
      : `url(#${patNs}-white)`;

  return (
    <svg
      ref={svgRef}
      id={svgId}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className={`w-full h-full select-none touch-none ${className}`}
      role="img"
      aria-label={`Room layout ${dimensions.widthM.toFixed(1)} by ${dimensions.lengthM.toFixed(
        1
      )} metres in ${movement.name} style with ${items.length} furniture items`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onClick={(e) => {
        if (e.target === svgRef.current && onSelect) onSelect(null);
      }}
    >
      <defs>
        <pattern id="rf-hatch-danger" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--rf-brick)" strokeWidth="1.6" strokeOpacity="0.7" />
        </pattern>
        <pattern id={`${patNs}-planks`} width="24" height="10" patternUnits="userSpaceOnUse">
          <rect width="24" height="10" fill={movement.palette.floor} />
          <line x1="0" y1="5" x2="24" y2="5" stroke={shadeHex(movement.palette.floor, 0.85)} strokeWidth="0.9" />
          <line x1="12" y1="0" x2="12" y2="5" stroke={shadeHex(movement.palette.floor, 0.85)} strokeWidth="0.7" />
        </pattern>
        <pattern id={`${patNs}-distressed`} width="28" height="12" patternUnits="userSpaceOnUse">
          <rect width="28" height="12" fill={movement.palette.floor} />
          <line x1="0" y1="6" x2="28" y2="6" stroke={shadeHex(movement.palette.floor, 0.8)} strokeWidth="1" />
          <line x1="6" y1="2" x2="20" y2="2" stroke={shadeHex(movement.palette.floor, 1.1)} strokeWidth="0.7" opacity="0.6" />
          <line x1="15" y1="0" x2="15" y2="6" stroke={shadeHex(movement.palette.floor, 0.78)} strokeWidth="0.8" />
        </pattern>
        <pattern id={`${patNs}-terrazzo`} width="22" height="22" patternUnits="userSpaceOnUse">
          <rect width="22" height="22" fill={movement.palette.floor} />
          <circle cx="5" cy="6" r="1.6" fill={movement.palette.accent} opacity="0.55" />
          <circle cx="15" cy="15" r="2.0" fill={movement.palette.secondary} opacity="0.55" />
          <polygon points="15,3 19,5 17,9" fill={movement.palette.primary} opacity="0.42" />
        </pattern>
        <pattern id={`${patNs}-parquet`} width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill={movement.palette.floor} />
          <path d="M0 8H16M8 0V16M0 0L16 16" stroke={shadeHex(movement.palette.floor, 0.82)} strokeWidth="0.7" />
        </pattern>
        <pattern id={`${patNs}-tatami`} width="36" height="18" patternUnits="userSpaceOnUse">
          <rect width="36" height="18" fill={movement.palette.floor} />
          <rect x="0.5" y="0.5" width="35" height="17" fill="none" stroke={shadeHex(movement.palette.floor, 0.76)} strokeWidth="1.2" />
          <line x1="0" y1="9" x2="36" y2="9" stroke={shadeHex(movement.palette.floor, 0.9)} strokeWidth="0.6" strokeDasharray="2 2" />
        </pattern>
        <pattern id={`${patNs}-terracotta`} width="20" height="20" patternUnits="userSpaceOnUse">
          <rect width="20" height="20" fill={movement.palette.floor} />
          <path d="M0 20H20V0" fill="none" stroke={shadeHex(movement.palette.floor, 0.72)} strokeWidth="1.2" />
          <circle cx="10" cy="10" r="1.2" fill={shadeHex(movement.palette.floor, 0.84)} opacity="0.45" />
        </pattern>
        <pattern id={`${patNs}-marble`} width="44" height="44" patternUnits="userSpaceOnUse">
          <rect width="44" height="44" fill={movement.palette.floor} />
          <path d="M0 14 Q 16 6 28 22 T 44 36" fill="none" stroke={shadeHex(movement.palette.floor, 0.78)} strokeWidth="1.2" opacity="0.65" />
          <path d="M8 44 Q 22 26 44 18" fill="none" stroke={movement.palette.accent} strokeWidth="0.6" opacity="0.3" />
          <line x1="0" y1="0" x2="44" y2="0" stroke={shadeHex(movement.palette.floor, 0.88)} strokeWidth="0.6" />
          <line x1="0" y1="0" x2="0" y2="44" stroke={shadeHex(movement.palette.floor, 0.88)} strokeWidth="0.6" />
        </pattern>
        <pattern id={`${patNs}-concrete`} width="28" height="28" patternUnits="userSpaceOnUse">
          <rect width="28" height="28" fill={movement.palette.floor} />
          <path d="M0 28H28V0" fill="none" stroke={shadeHex(movement.palette.floor, 0.8)} strokeWidth="0.8" />
          <circle cx="9" cy="11" r="0.8" fill={shadeHex(movement.palette.floor, 0.7)} opacity="0.45" />
          <circle cx="20" cy="21" r="0.9" fill={shadeHex(movement.palette.floor, 0.7)} opacity="0.45" />
        </pattern>
        <pattern id={`${patNs}-white`} width="32" height="32" patternUnits="userSpaceOnUse">
          <rect width="32" height="32" fill={movement.palette.floor} />
          <path d="M0 32H32V0" fill="none" stroke={shadeHex(movement.palette.floor, 0.91)} strokeWidth="0.7" />
        </pattern>
      </defs>

      {/* Backdrop tint subtly reflects selected style and boosts 3D shell visibility */}
      <rect
        width={VIEW_W}
        height={VIEW_H}
        fill={viewMode === '3d' ? '#EDE8DA' : movement.palette.bg}
        fillOpacity={viewMode === '3d' ? '0.68' : '0.45'}
        pointerEvents="none"
      />

      {/* Walls (3D only) */}
      {viewMode === '3d' && (
        <g>
          <polygon
            points={backLeftWall.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill={movement.palette.wallShade}
            stroke={movement.palette.ink}
            strokeWidth="1.2"
          />
          <polygon
            points={backTopWall.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill={movement.palette.wall}
            stroke={movement.palette.ink}
            strokeWidth="1.2"
          />
          {movement.wallTreatment === 'slats' &&
            Array.from({ length: 12 }).map((_, i) => {
              const x = (dimensions.widthM / 13) * (i + 1);
              const p1 = project(x, 0, 0.12);
              const p2 = project(x, 0, wallH - 0.12);
              return (
                <line key={`slat-${i}`} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={movement.palette.wood} strokeOpacity="0.45" strokeWidth="2.4" />
              );
            })}
          {movement.wallTreatment === 'paneling' &&
            [0.14, 0.42, 0.7].map((fx, pi) => (
              <polygon
                key={`panel-${pi}`}
                points={[
                  project(dimensions.widthM * fx, 0, 0.22),
                  project(dimensions.widthM * (fx + 0.18), 0, 0.22),
                  project(dimensions.widthM * (fx + 0.18), 0, wallH * 0.65),
                  project(dimensions.widthM * fx, 0, wallH * 0.65),
                ]
                  .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                  .join(' ')}
                fill="none"
                stroke={movement.palette.accent}
                strokeOpacity="0.42"
                strokeWidth="1.3"
              />
            ))}
          {movement.wallTreatment === 'concrete-seams' &&
            [0.33, 0.66].map((fx, ci) => {
              const a = project(dimensions.widthM * fx, 0, 0);
              const b = project(dimensions.widthM * fx, 0, wallH);
              return <line key={`seam-${ci}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={movement.palette.ink} strokeOpacity="0.28" strokeWidth="1" />;
            })}
          {movement.wallTreatment === 'color-block' && (
            <polygon
              points={[
                project(dimensions.widthM * 0.56, 0, 0.18),
                project(dimensions.widthM * 0.92, 0, 0.18),
                project(dimensions.widthM * 0.92, 0, wallH * 0.85),
                project(dimensions.widthM * 0.56, 0, wallH * 0.85),
              ]
                .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                .join(' ')}
              fill={movement.palette.accent}
              fillOpacity="0.32"
              stroke={movement.palette.ink}
              strokeWidth="1.2"
            />
          )}
          {movement.wallTreatment === 'exposed-brick' &&
            [0.2, 0.36, 0.52, 0.68].map((fz, row) => {
              const pA = project(0.1, 0, wallH * fz);
              const pB = project(dimensions.widthM - 0.1, 0, wallH * fz);
              const brickTicks = [0.22, 0.48, 0.74].map((bx, bi) => {
                const offset = row % 2 === 0 ? bx : Math.min(0.92, bx + 0.12);
                const t1 = project(dimensions.widthM * offset, 0, wallH * fz);
                const t2 = project(dimensions.widthM * offset, 0, wallH * (fz - 0.14));
                return <line key={`brt-${row}-${bi}`} x1={t1.x} y1={t1.y} x2={t2.x} y2={t2.y} stroke={movement.palette.accent} strokeOpacity="0.4" strokeWidth="1" />;
              });
              return (
                <g key={`brick-r-${row}`}>
                  <line x1={pA.x} y1={pA.y} x2={pB.x} y2={pB.y} stroke={movement.palette.accent} strokeOpacity="0.38" strokeWidth="1.2" />
                  {brickTicks}
                </g>
              );
            })}
          {movement.wallTreatment === 'plaster' && (
            <path
              d={`M ${project(0.2, 0, wallH * 0.75).x} ${project(0.2, 0, wallH * 0.75).y} Q ${project(dimensions.widthM * 0.5, 0, wallH * 0.92).x} ${project(dimensions.widthM * 0.5, 0, wallH * 0.92).y} ${project(dimensions.widthM - 0.2, 0, wallH * 0.75).x} ${project(dimensions.widthM - 0.2, 0, wallH * 0.75).y}`}
              fill="none"
              stroke={movement.palette.secondary}
              strokeOpacity="0.35"
              strokeWidth="2"
              strokeDasharray="6 3"
            />
          )}
          {(movement.wallTreatment === 'wainscot-floral' || movement.wallTreatment === 'library-panel') && (
            <g>
              <line
                x1={project(0, 0, wallH * 0.36).x}
                y1={project(0, 0, wallH * 0.36).y}
                x2={project(dimensions.widthM, 0, wallH * 0.36).x}
                y2={project(dimensions.widthM, 0, wallH * 0.36).y}
                stroke={movement.palette.wood}
                strokeWidth="2.2"
                strokeOpacity="0.7"
              />
              {[0.18, 0.5, 0.82].map((fx, fi) => {
                const c = project(dimensions.widthM * fx, 0, wallH * 0.64);
                return movement.wallTreatment === 'wainscot-floral' ? (
                  <circle key={`fl-${fi}`} cx={c.x} cy={c.y} r="7" fill={movement.palette.secondary} fillOpacity="0.28" stroke={movement.palette.accent} strokeOpacity="0.45" strokeWidth="1" />
                ) : (
                  <polygon
                    key={`lp-${fi}`}
                    points={[
                      project(dimensions.widthM * (fx - 0.1), 0, wallH * 0.42),
                      project(dimensions.widthM * (fx + 0.1), 0, wallH * 0.42),
                      project(dimensions.widthM * (fx + 0.1), 0, wallH * 0.86),
                      project(dimensions.widthM * (fx - 0.1), 0, wallH * 0.86),
                    ]
                      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                      .join(' ')}
                    fill={movement.palette.wood}
                    fillOpacity="0.24"
                    stroke={movement.palette.secondary}
                    strokeWidth="1.1"
                  />
                );
              })}
            </g>
          )}
          {movement.wallTreatment === 'memphis' && (
            <g opacity="0.65">
              {(() => {
                const c = project(dimensions.widthM * 0.72, 0, wallH * 0.56);
                return <circle cx={c.x} cy={c.y} r="14" fill={movement.palette.accent} stroke={movement.palette.ink} strokeWidth="1.2" />;
              })()}
              {(() => {
                const pA = project(dimensions.widthM * 0.25, 0, wallH * 0.35);
                const pB = project(dimensions.widthM * 0.42, 0, wallH * 0.72);
                return <line x1={pA.x} y1={pA.y} x2={pB.x} y2={pB.y} stroke={movement.palette.secondary} strokeWidth="3.5" strokeLinecap="round" />;
              })()}
            </g>
          )}
        </g>
      )}

      {/* 2D Perimeter Wall Band so movement wall color is clearly visible in 2D too */}
      {viewMode === '2d' && (
        <polygon
          points={floorPoly}
          fill="none"
          stroke={movement.palette.wallShade}
          strokeWidth="10"
          pointerEvents="none"
        />
      )}

      {/* Floor */}
      {viewMode === '3d' && (
        <g pointerEvents="none">
          {/* 3D Architectural Base Plinth Skirt for crystal-clear depth separation */}
          <polygon
            points={[
              project(0, dimensions.lengthM, 0),
              project(dimensions.widthM, dimensions.lengthM, 0),
              project(dimensions.widthM, dimensions.lengthM, -0.16),
              project(0, dimensions.lengthM, -0.16),
            ]
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ')}
            fill={shadeHex(movement.palette.wood, 0.72)}
            stroke={movement.palette.ink}
            strokeWidth="1.2"
          />
          <polygon
            points={[
              project(dimensions.widthM, 0, 0),
              project(dimensions.widthM, dimensions.lengthM, 0),
              project(dimensions.widthM, dimensions.lengthM, -0.16),
              project(dimensions.widthM, 0, -0.16),
            ]
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ')}
            fill={shadeHex(movement.palette.wood, 0.58)}
            stroke={movement.palette.ink}
            strokeWidth="1.2"
          />
        </g>
      )}
      <polygon
        points={floorPoly}
        fill={floorFill}
        stroke={movement.palette.ink}
        strokeWidth={viewMode === '2d' ? '2.4' : '1.6'}
        onClick={() => onSelect && onSelect(null)}
      />

      {/* Rug */}
      <g pointerEvents="none">
        <polygon
          points={rugPoly}
          fill={movement.palette.rug}
          stroke={movement.palette.rugAccent}
          strokeWidth="1.5"
          strokeDasharray={movement.rugPattern === 'woven' ? '4 2' : undefined}
          opacity="0.92"
        />
        {movement.rugPattern === 'mondrian' && (
          <line
            x1={rugPts[0].x + (rugPts[1].x - rugPts[0].x) * 0.35}
            y1={rugPts[0].y + (rugPts[1].y - rugPts[0].y) * 0.35}
            x2={rugPts[3].x + (rugPts[2].x - rugPts[3].x) * 0.35}
            y2={rugPts[3].y + (rugPts[2].y - rugPts[3].y) * 0.35}
            stroke={movement.palette.ink}
            strokeWidth="1.6"
          />
        )}
        {(movement.rugPattern === 'kilim' || movement.rugPattern === 'deco-geo' || movement.rugPattern === 'boho-layered') && (
          <polygon
            points={[
              project(rugX0 + rugW * 0.5, rugY0 + rugL * 0.16, 0.008),
              project(rugX0 + rugW * 0.84, rugY0 + rugL * 0.5, 0.008),
              project(rugX0 + rugW * 0.5, rugY0 + rugL * 0.84, 0.008),
              project(rugX0 + rugW * 0.16, rugY0 + rugL * 0.5, 0.008),
            ]
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ')}
            fill={movement.rugPattern === 'boho-layered' ? movement.palette.accentSoft : 'none'}
            fillOpacity={movement.rugPattern === 'boho-layered' ? 0.35 : 0}
            stroke={movement.palette.rugAccent}
            strokeWidth="1.4"
          />
        )}
        {movement.rugPattern === 'floral-quilt' && (
          <polygon
            points={[
              project(rugX0 + rugW * 0.18, rugY0 + rugL * 0.18, 0.008),
              project(rugX0 + rugW * 0.82, rugY0 + rugL * 0.18, 0.008),
              project(rugX0 + rugW * 0.82, rugY0 + rugL * 0.82, 0.008),
              project(rugX0 + rugW * 0.18, rugY0 + rugL * 0.82, 0.008),
            ]
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ')}
            fill={movement.palette.surface}
            fillOpacity="0.45"
            stroke={movement.palette.rugAccent}
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
        )}
      </g>

      {/* Openings (doors & windows on perimeter) */}
      {openings.map((op) => {
        const isWin = op.kind === 'window';
        let p1 = { x: 0, y: 0 };
        let p2 = { x: 0, y: 0 };
        if (op.wall === 'top') {
          p1 = project(op.offsetM, 0, isWin ? 0.85 : 0);
          p2 = project(op.offsetM + op.widthM, 0, isWin ? 0.85 : 0);
        } else if (op.wall === 'bottom') {
          p1 = project(op.offsetM, dimensions.lengthM, 0);
          p2 = project(op.offsetM + op.widthM, dimensions.lengthM, 0);
        } else if (op.wall === 'left') {
          p1 = project(0, op.offsetM, isWin ? 0.85 : 0);
          p2 = project(0, op.offsetM + op.widthM, isWin ? 0.85 : 0);
        } else {
          p1 = project(dimensions.widthM, op.offsetM, isWin ? 0.85 : 0);
          p2 = project(dimensions.widthM, op.offsetM + op.widthM, isWin ? 0.85 : 0);
        }

        if (isWin && viewMode === '3d') {
          const b1 = project(
            op.wall === 'left' || op.wall === 'right' ? (op.wall === 'left' ? 0 : dimensions.widthM) : op.offsetM,
            op.wall === 'top' || op.wall === 'bottom' ? (op.wall === 'top' ? 0 : dimensions.lengthM) : op.offsetM,
            0.7
          );
          const b2 = project(
            op.wall === 'left' || op.wall === 'right' ? (op.wall === 'left' ? 0 : dimensions.widthM) : op.offsetM + op.widthM,
            op.wall === 'top' || op.wall === 'bottom' ? (op.wall === 'top' ? 0 : dimensions.lengthM) : op.offsetM + op.widthM,
            0.7
          );
          const t2 = project(
            op.wall === 'left' || op.wall === 'right' ? (op.wall === 'left' ? 0 : dimensions.widthM) : op.offsetM + op.widthM,
            op.wall === 'top' || op.wall === 'bottom' ? (op.wall === 'top' ? 0 : dimensions.lengthM) : op.offsetM + op.widthM,
            wallH * 0.82
          );
          const t1 = project(
            op.wall === 'left' || op.wall === 'right' ? (op.wall === 'left' ? 0 : dimensions.widthM) : op.offsetM,
            op.wall === 'top' || op.wall === 'bottom' ? (op.wall === 'top' ? 0 : dimensions.lengthM) : op.offsetM,
            wallH * 0.82
          );
          return (
            <polygon
              key={op.id}
              points={[b1, b2, t2, t1].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              fill="var(--rf-sea-light)"
              fillOpacity="0.72"
              stroke={movement.palette.ink}
              strokeWidth="1.1"
            />
          );
        }

        return (
          <line
            key={op.id}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={isWin ? 'var(--rf-sea-deep)' : 'var(--rf-orange)'}
            strokeWidth={isWin ? 5 : 6}
            strokeLinecap="butt"
          />
        );
      })}

      {/* Ergonomic Overlay Layer */}
      <g pointerEvents="none" className="rf-overlays">
        {daylightBeams.map((beam) => {
          const pts = beam.polygon.map((pt) => project(pt.x, pt.y, 0.01));
          return (
            <polygon
              key={beam.id}
              points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              fill={beam.blockedByTallItem ? 'var(--rf-orange)' : 'var(--rf-sun)'}
              fillOpacity={beam.blockedByTallItem ? 0.18 : 0.28}
              stroke={beam.blockedByTallItem ? 'var(--rf-orange)' : 'var(--rf-sun-edge)'}
              strokeWidth="1.2"
              strokeDasharray={beam.blockedByTallItem ? '4 3' : undefined}
            />
          );
        })}

        {walkPaths.map((wp) => {
          const p1 = project(wp.from.x, wp.from.y, 0.015);
          const p2 = project(wp.to.x, wp.to.y, 0.015);
          return (
            <g key={wp.id}>
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={wp.blocked ? 'var(--rf-brick)' : 'var(--rf-sea)'}
                strokeWidth={Math.max(10, wp.widthM * pxPerM * 0.35)}
                strokeOpacity="0.32"
                strokeLinecap="round"
              />
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={wp.blocked ? 'var(--rf-brick)' : 'var(--rf-forest)'}
                strokeWidth="1.8"
                strokeDasharray={wp.blocked ? '4 3' : '6 4'}
              />
            </g>
          );
        })}

        {doorArcs.map((arc) => {
          const steps = 12;
          const pts: Array<{ x: number; y: number }> = [project(arc.hinge.x, arc.hinge.y, 0.02)];
          for (let i = 0; i <= steps; i++) {
            const deg = arc.startAngleDeg + ((arc.endAngleDeg - arc.startAngleDeg) * i) / steps;
            const rad = (deg * Math.PI) / 180;
            pts.push(
              project(
                arc.hinge.x + Math.cos(rad) * arc.radiusM,
                arc.hinge.y + Math.sin(rad) * arc.radiusM,
                0.02
              )
            );
          }
          return (
            <polygon
              key={arc.id}
              points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              fill={arc.blocked ? 'url(#rf-hatch-danger)' : 'var(--rf-orange)'}
              fillOpacity={arc.blocked ? 0.55 : 0.16}
              stroke={arc.blocked ? 'var(--rf-brick)' : 'var(--rf-orange)'}
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
          );
        })}

        {clearanceZones.map((cz) => {
          const pad = 0.12;
          const pts = [
            project(cz.box.minX - pad, cz.box.minY - pad, 0.01),
            project(cz.box.maxX + pad, cz.box.minY - pad, 0.01),
            project(cz.box.maxX + pad, cz.box.maxY + pad, 0.01),
            project(cz.box.minX - pad, cz.box.maxY + pad, 0.01),
          ];
          const hasWarn = cz.wallViolation || cz.proximityViolation;
          return (
            <polygon
              key={`clr-${cz.itemId}`}
              points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              fill={hasWarn ? 'var(--rf-brick)' : 'var(--rf-forest)'}
              fillOpacity="0.1"
              stroke={hasWarn ? 'var(--rf-brick)' : 'var(--rf-forest)'}
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
          );
        })}

        {showDimensions && (
          <g>
            {(() => {
              const a = project(0, dimensions.lengthM + 0.28, 0);
              const b = project(dimensions.widthM, dimensions.lengthM + 0.28, 0);
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              return (
                <>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={movement.palette.ink} strokeWidth="1" />
                  <text x={mx} y={my + 14} textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono, monospace" fill={movement.palette.ink}>
                    {dimensions.widthM.toFixed(1)} m
                  </text>
                </>
              );
            })()}
            {(() => {
              const a = project(dimensions.widthM + 0.28, 0, 0);
              const b = project(dimensions.widthM + 0.28, dimensions.lengthM, 0);
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              return (
                <>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={movement.palette.ink} strokeWidth="1" />
                  <text x={mx + 22} y={my} textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono, monospace" fill={movement.palette.ink}>
                    {dimensions.lengthM.toFixed(1)} m
                  </text>
                </>
              );
            })()}
          </g>
        )}
      </g>

      {/* Furniture items */}
      {sortedItems.map((item) => {
        const isSelected = item.id === selectedId;
        const baseColor = getItemColor(item, movement);
        return (
          <g
            key={item.id}
            data-furniture-id={item.id}
            data-furniture-name={item.name}
            aria-label={interactive ? item.name : undefined}
            style={{ cursor: interactive ? 'grab' : 'default' }}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelect?.(item.id);
              (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
              setDragState({
                mode: 'move',
                itemId: item.id,
                startClientX: e.clientX,
                startClientY: e.clientY,
                origX: item.x,
                origY: item.y,
                origRot: item.rotation,
                moved: false,
              });
            }}
          >
            {renderFurniture(item, item.x, item.y, item.rotation, baseColor, `furn-${item.id}`, false)}
            {isSelected && (
              <circle
                cx={project(item.x, item.y, viewMode === '3d' ? item.heightM : 0).x}
                cy={project(item.x, item.y, viewMode === '3d' ? item.heightM : 0).y}
                r="4.5"
                fill={movement.palette.accent}
                stroke="var(--rf-white)"
                strokeWidth="1.5"
              />
            )}
          </g>
        );
      })}

      {/* Ghost suggestion preview */}
      {ghostSuggestion && ghostItem && (
        <g pointerEvents="none">
          {renderFurniture(
            ghostItem,
            ghostSuggestion.proposedX,
            ghostSuggestion.proposedY,
            ghostSuggestion.proposedRotation,
            movement.palette.accent,
            `ghost-${ghostItem.id}`,
            true
          )}
        </g>
      )}

      {/* Selection rotation handle */}
      {interactive && selectedItem && (
        <g>
          {(() => {
            const topCenter = project(
              selectedItem.x,
              selectedItem.y,
              viewMode === '3d' ? selectedItem.heightM : 0
            );
            const handlePos = { x: topCenter.x, y: topCenter.y - 28 };
            return (
              <>
                <line
                  x1={topCenter.x}
                  y1={topCenter.y}
                  x2={handlePos.x}
                  y2={handlePos.y}
                  stroke={movement.palette.accent}
                  strokeWidth="1.5"
                  strokeDasharray="3 2"
                />
                  <circle
                  cx={handlePos.x}
                  cy={handlePos.y}
                  r="8"
                  fill="var(--rf-white)"
                  stroke={movement.palette.accent}
                  strokeWidth="2"
                  style={{ cursor: 'crosshair' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragState({
                      mode: 'rotate',
                      itemId: selectedItem.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: selectedItem.x,
                      origY: selectedItem.y,
                      origRot: selectedItem.rotation,
                      moved: false,
                    });
                  }}
                />
                {/* Crisp finish color + shape callout for the selected piece */}
                <g transform={`translate(${Math.min(VIEW_W - 140, Math.max(16, handlePos.x + 14)).toFixed(1)}, ${(handlePos.y - 11).toFixed(1)})`} pointerEvents="none">
                  <rect
                    width={Math.min(180, selectedItem.name.length * 6.8 + 28)}
                    height={20}
                    rx={4}
                    fill="#1E2422"
                    fillOpacity="0.92"
                    stroke="#FFFFFF"
                    strokeWidth="0.9"
                  />
                  <circle
                    cx={10}
                    cy={10}
                    r={4.2}
                    fill={getItemColor(selectedItem, movement)}
                    stroke="#FFFFFF"
                    strokeWidth="0.8"
                  />
                  <text x={19} y={13.5} fontSize="10" fontFamily="JetBrains Mono, monospace" fontWeight="600" fill="#FFFFFF">
                    {selectedItem.name.slice(0, 22)}
                  </text>
                </g>
              </>
            );
          })()}
        </g>
      )}

      {/* Active style pill rendered directly inside room canvas */}
      <g pointerEvents="none">
        <rect
          x={14}
          y={VIEW_H - 34}
          width={Math.min(260, movement.name.length * 8.2 + 78)}
          height={22}
          rx={4}
          fill={movement.palette.surface}
          fillOpacity="0.92"
          stroke={movement.palette.ink}
          strokeWidth="1.2"
        />
        <circle cx={26} cy={VIEW_H - 23} r={4.5} fill={movement.palette.accent} stroke={movement.palette.ink} strokeWidth="0.9" />
        <text x={36} y={VIEW_H - 19} fontSize="10.5" fontFamily="JetBrains Mono, monospace" fontWeight="600" fill={movement.palette.ink}>
          {movement.name} · {movement.floorFinish}
        </text>
      </g>
    </svg>
  );
};
