import React, { useId, useRef, useState } from 'react';
import { DESIGN_MOVEMENTS } from '../data/movements';
import { MovementPalette, PlacedFurnitureItem, RoomDimensions, RoomOpening } from '../types/roomfit';

interface RoomCanvasProps {
  svgId?: string;
  viewMode: '2d' | '3d';
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  items: PlacedFurnitureItem[];
  selectedId: string | null;
  palette?: MovementPalette;
  interactive?: boolean;
  onSelect?: (id: string | null) => void;
  onItemsChange?: (items: PlacedFurnitureItem[], recordHistory?: boolean) => void;
  onCommitHistory?: (previousItems: PlacedFurnitureItem[]) => void;
}

const SQRT1_2 = Math.SQRT1_2;
const DEFAULT_PALETTE = DESIGN_MOVEMENTS[12].palette;

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function rotatePoint(dx: number, dy: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [dx * c - dy * s, dx * s + dy * c];
}

export const RoomCanvas: React.FC<RoomCanvasProps> = ({
  svgId,
  viewMode,
  dimensions,
  openings,
  items,
  selectedId,
  palette = DEFAULT_PALETTE,
  interactive = true,
  onSelect,
  onItemsChange,
  onCommitHistory,
}) => {
  const uid = useId().replace(/:/g, '');
  const gridPatternId = `floorGrid-${uid}`;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragState, setDragState] = useState<{
    mode: 'move' | 'rotate';
    itemId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origRotation: number;
    snapshot: PlacedFurnitureItem[];
    moved: boolean;
  } | null>(null);

  const pxPerM =
    viewMode === '3d'
      ? Math.min(340 / Math.max(dimensions.width, 3), 285 / Math.max(dimensions.length, 3))
      : Math.min(540 / Math.max(dimensions.width, 3), 380 / Math.max(dimensions.length, 3));

  const floorW = dimensions.width * pxPerM;
  const floorL = dimensions.length * pxPerM;
  const halfW = floorW / 2;
  const halfL = floorL / 2;
  const wallH = Math.min(108, dimensions.height * 34);

  const isoOriginX = 380;
  const isoOriginY = 315;

  const projectIso = (lx: number, ly: number, zPx = 0): [number, number] => {
    const rx = (lx - ly) * SQRT1_2;
    const ry = (lx + ly) * SQRT1_2;
    return [isoOriginX + rx, isoOriginY + 0.58 * ry - zPx];
  };

  const pts = (coords: Array<[number, number]>) => coords.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

  const toSvgDelta = (clientDx: number, clientDy: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [clientDx, clientDy];
    const rect = svg.getBoundingClientRect();
    const scaleX = 760 / Math.max(1, rect.width);
    const scaleY = 520 / Math.max(1, rect.height);
    return [clientDx * scaleX, clientDy * scaleY];
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState || !interactive || !onItemsChange) return;
    const [svgDx, svgDy] = toSvgDelta(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);

    if (dragState.mode === 'move') {
      let dlx = svgDx;
      let dly = svgDy;
      if (viewMode === '3d') {
        const u = svgDx / SQRT1_2;
        const v = svgDy / 0.58 / SQRT1_2;
        dlx = (u + v) / 2;
        dly = (v - u) / 2;
      }
      const dxM = dlx / pxPerM;
      const dyM = dly / pxPerM;
      const margin = 0.35;
      const nextX = Number(
        Math.min(Math.max(dragState.origX + dxM, margin), dimensions.width - margin).toFixed(2)
      );
      const nextY = Number(
        Math.min(Math.max(dragState.origY + dyM, margin), dimensions.length - margin).toFixed(2)
      );

      const updated = items.map((item) =>
        item.id === dragState.itemId ? { ...item, x: nextX, y: nextY } : item
      );
      setDragState((prev) => (prev ? { ...prev, moved: true } : prev));
      onItemsChange(updated, false);
    } else if (dragState.mode === 'rotate') {
      const rawAngle = dragState.origRotation + Math.round((svgDx + svgDy) * 0.8);
      const snapped = Math.round(rawAngle / 15) * 15;
      const normalized = ((snapped % 360) + 360) % 360;
      const updated = items.map((item) =>
        item.id === dragState.itemId ? { ...item, rotation: normalized } : item
      );
      setDragState((prev) => (prev ? { ...prev, moved: true } : prev));
      onItemsChange(updated, false);
    }
  };

  const handlePointerUp = () => {
    if (dragState && dragState.moved && onCommitHistory) {
      onCommitHistory(dragState.snapshot);
    }
    setDragState(null);
  };

  const startDrag = (
    e: React.PointerEvent<SVGGElement | SVGCircleElement>,
    item: PlacedFurnitureItem,
    mode: 'move' | 'rotate'
  ) => {
    if (!interactive) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    onSelect?.(item.id);
    setDragState({
      mode,
      itemId: item.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.x,
      origY: item.y,
      origRotation: item.rotation,
      snapshot: items.map((i) => ({ ...i })),
      moved: false,
    });
  };

  // Helper to render a rotated 3D isometric box at local offset (offsetX, offsetY) around item center (cx, cy)
  const renderIsoBox = (
    key: string,
    cx: number,
    cy: number,
    rotDeg: number,
    offsetX: number,
    offsetY: number,
    w: number,
    d: number,
    zBottom: number,
    height: number,
    topFill: string,
    stroke: string,
    strokeWidth = 1.2
  ) => {
    const hw = w / 2;
    const hd = d / 2;
    const localOffsets: Array<[number, number]> = [
      [offsetX - hw, offsetY - hd],
      [offsetX + hw, offsetY - hd],
      [offsetX + hw, offsetY + hd],
      [offsetX - hw, offsetY + hd],
    ];
    const worldCorners = localOffsets.map(([ox, oy]) => {
      const [rx, ry] = rotatePoint(ox, oy, rotDeg);
      return [cx + rx, cy + ry] as [number, number];
    });
    const bot = worldCorners.map(([wx, wy]) => projectIso(wx, wy, zBottom));
    const top = worldCorners.map(([wx, wy]) => projectIso(wx, wy, zBottom + height));

    const sideFaces: Array<{ points: string; fill: string }> = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      // Edge vector in clockwise local coords -> outward normal is (edgeY, -edgeX)
      const ex = worldCorners[j][0] - worldCorners[i][0];
      const ey = worldCorners[j][1] - worldCorners[i][1];
      const nx = ey;
      const ny = -ex;
      if (nx + ny > 0.01) {
        const isLeftLit = nx - ny < 0;
        const sideFill = shadeHex(topFill, isLeftLit ? 0.87 : 0.74);
        sideFaces.push({
          points: pts([bot[i], bot[j], top[j], top[i]]),
          fill: sideFill,
        });
      }
    }

    return (
      <g key={key}>
        {sideFaces.map((f, idx) => (
          <polygon
            key={`${key}-s${idx}`}
            points={f.points}
            fill={f.fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        ))}
        <polygon
          points={pts(top)}
          fill={topFill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      </g>
    );
  };

  // Isometric wall corners
  const bl = projectIso(-halfW, halfL, 0);
  const tl = projectIso(-halfW, -halfL, 0);
  const tr = projectIso(halfW, -halfL, 0);
  const blTop = projectIso(-halfW, halfL, wallH);
  const tlTop = projectIso(-halfW, -halfL, wallH);
  const trTop = projectIso(halfW, -halfL, wallH);

  // Window on back-left wall (lx = -halfW) for dramatic daylight shaft, or top wall
  const winOp = openings.find((o) => o.type === 'window');
  const winCenterLy = winOp ? (winOp.offsetRatio - 0.5) * floorL * 0.65 : 0;
  const winHalfPx = Math.min(floorL * 0.36, ((winOp?.widthM ?? 2.0) * pxPerM) / 2);
  const wB0 = projectIso(-halfW, winCenterLy + winHalfPx, wallH * 0.18);
  const wB1 = projectIso(-halfW, winCenterLy - winHalfPx, wallH * 0.18);
  const wT1 = projectIso(-halfW, winCenterLy - winHalfPx, wallH * 0.86);
  const wT0 = projectIso(-halfW, winCenterLy + winHalfPx, wallH * 0.86);

  // Movement-styled wall architectural details
  const renderWallArchitecture = () => {
    const details: React.ReactNode[] = [];

    if (palette.wallTreatment === 'slats') {
      // Scandinavian / Arts & Crafts warm vertical timber slats on back-right wall
      const count = 14;
      for (let i = 1; i < count; i++) {
        const lx = -halfW + (floorW * i) / count;
        const p0 = projectIso(lx, -halfL, 4);
        const p1 = projectIso(lx, -halfL, wallH - 4);
        details.push(
          <line
            key={`slat-${i}`}
            x1={p0[0]}
            y1={p0[1]}
            x2={p1[0]}
            y2={p1[1]}
            stroke={palette.featureWallAccent}
            strokeOpacity="0.35"
            strokeWidth="2"
          />
        );
      }
      // Warm built-in timber shelf niche on back-right wall
      const n0 = projectIso(halfW * 0.2, -halfL, wallH * 0.42);
      const n1 = projectIso(halfW * 0.72, -halfL, wallH * 0.42);
      const n2 = projectIso(halfW * 0.72, -halfL, wallH * 0.82);
      const n3 = projectIso(halfW * 0.2, -halfL, wallH * 0.82);
      details.push(
        <polygon
          key="slat-niche"
          points={pts([n0, n1, n2, n3])}
          fill={shadeHex(palette.woodFill, 1.05)}
          fillOpacity="0.45"
          stroke={palette.woodStroke}
          strokeWidth="1.5"
        />
      );
    } else if (palette.wallTreatment === 'concrete-seams') {
      // Brutalism: Horizontal board-formed concrete panel seams + recessed step ledge
      for (let row = 1; row <= 3; row++) {
        const z = (wallH * row) / 4;
        const lA = projectIso(-halfW, halfL, z);
        const lB = projectIso(-halfW, -halfL, z);
        const rB = projectIso(halfW, -halfL, z);
        details.push(
          <line key={`cL-${row}`} x1={lA[0]} y1={lA[1]} x2={lB[0]} y2={lB[1]} stroke="#8C8980" strokeWidth="1" strokeOpacity="0.6" />,
          <line key={`cR-${row}`} x1={lB[0]} y1={lB[1]} x2={rB[0]} y2={rB[1]} stroke="#8C8980" strokeWidth="1" strokeOpacity="0.6" />
        );
      }
      // Built-in concrete bench ledge along back-right wall
      details.push(
        renderIsoBox(
          'brut-ledge',
          0,
          -halfL + 14,
          0,
          0,
          0,
          floorW * 0.86,
          26,
          0,
          12,
          '#B4B1AA',
          '#6E6B65',
          1.2
        )
      );
    } else if (palette.wallTreatment === 'paneling') {
      // Classical wainscoting & framed wall mouldings
      const panels = [
        [-halfW + 22, -halfW + floorW * 0.44],
        [-halfW + floorW * 0.52, halfW - 22],
      ];
      panels.forEach(([x0, x1], idx) => {
        const m0 = projectIso(x0, -halfL, wallH * 0.34);
        const m1 = projectIso(x1, -halfL, wallH * 0.34);
        const m2 = projectIso(x1, -halfL, wallH * 0.84);
        const m3 = projectIso(x0, -halfL, wallH * 0.84);
        details.push(
          <polygon
            key={`panel-${idx}`}
            points={pts([m0, m1, m2, m3])}
            fill="none"
            stroke={palette.featureWallAccent}
            strokeWidth="1.8"
            strokeOpacity="0.7"
          />
        );
      });
    } else if (palette.wallTreatment === 'color-block') {
      // De Stijl / Bauhaus / Pop Art / Postmodern asymmetric feature block + mullions
      const b0 = projectIso(-halfW + floorW * 0.35, -halfL, 0);
      const b1 = projectIso(halfW, -halfL, 0);
      const b2 = projectIso(halfW, -halfL, wallH);
      const b3 = projectIso(-halfW + floorW * 0.35, -halfL, wallH);
      details.push(
        <polygon
          key="cb-block"
          points={pts([b0, b1, b2, b3])}
          fill={palette.wallRight}
          stroke={palette.featureWallAccent}
          strokeWidth="2.5"
        />
      );
      const g0 = projectIso(-halfW + floorW * 0.35, -halfL, wallH * 0.58);
      const g1 = projectIso(halfW, -halfL, wallH * 0.58);
      details.push(
        <line key="cb-rail" x1={g0[0]} y1={g0[1]} x2={g1[0]} y2={g1[1]} stroke={palette.featureWallAccent} strokeWidth="2.5" />
      );
    } else if (palette.wallTreatment === 'memphis') {
      // Memphis colorful framed geometric graphic & vertical totem accent
      const p0 = projectIso(-halfW + floorW * 0.22, -halfL, wallH * 0.32);
      const p1 = projectIso(-halfW + floorW * 0.56, -halfL, wallH * 0.32);
      const p2 = projectIso(-halfW + floorW * 0.56, -halfL, wallH * 0.82);
      const p3 = projectIso(-halfW + floorW * 0.22, -halfL, wallH * 0.82);
      details.push(
        <polygon
          key="memphis-poster"
          points={pts([p0, p1, p2, p3])}
          fill={palette.featureWallAccent}
          stroke="#1E1B15"
          strokeWidth="2"
        />
      );
      const cMid = projectIso(-halfW + floorW * 0.39, -halfL, wallH * 0.57);
      details.push(
        <circle key="memphis-dot" cx={cMid[0]} cy={cMid[1]} r="10" fill={palette.rugAccent} stroke="#1E1B15" strokeWidth="1.5" />
      );
    } else {
      // Clean Gallery: Large framed artwork + walnut pivot door panel (Contemporary / MCM / Modernism / Minimalism)
      const a0 = projectIso(-halfW + floorW * 0.16, -halfL, wallH * 0.34);
      const a1 = projectIso(-halfW + floorW * 0.5, -halfL, wallH * 0.34);
      const a2 = projectIso(-halfW + floorW * 0.5, -halfL, wallH * 0.82);
      const a3 = projectIso(-halfW + floorW * 0.16, -halfL, wallH * 0.82);
      details.push(
        <polygon
          key="art-frame"
          points={pts([a0, a1, a2, a3])}
          fill="#FAF7F2"
          stroke={palette.woodStroke}
          strokeWidth="2.5"
        />
      );
      const artCenter = projectIso(-halfW + floorW * 0.33, -halfL, wallH * 0.58);
      details.push(
        <circle key="art-motif-1" cx={artCenter[0] - 8} cy={artCenter[1] - 2} r="9" fill={palette.featureWallAccent} fillOpacity="0.85" />,
        <circle key="art-motif-2" cx={artCenter[0] + 10} cy={artCenter[1] + 5} r="6" fill={palette.accentFill} fillOpacity="0.85" />
      );
      // Tall pivot timber door panel on right end of back-right wall
      const d0 = projectIso(halfW * 0.58, -halfL, 0);
      const d1 = projectIso(halfW * 0.84, -halfL, 0);
      const d2 = projectIso(halfW * 0.84, -halfL, wallH * 0.88);
      const d3 = projectIso(halfW * 0.58, -halfL, wallH * 0.88);
      details.push(
        <polygon
          key="pivot-door"
          points={pts([d0, d1, d2, d3])}
          fill={palette.woodFill}
          stroke={palette.woodStroke}
          strokeWidth="1.6"
        />
      );
    }

    return details;
  };

  // Floor finish pattern inside local floor coordinate space
  const renderFloorPattern = () => {
    if (palette.floorFinish === 'oak-planks' || palette.floorFinish === 'parquet') {
      const planks = [];
      const count = 12;
      for (let i = 1; i < count; i++) {
        const y = -halfL + (floorL * i) / count;
        planks.push(
          <line
            key={`plank-${i}`}
            x1={-halfW}
            y1={y}
            x2={halfW}
            y2={y}
            stroke={palette.grid}
            strokeWidth="1"
            strokeOpacity="0.7"
          />
        );
      }
      return planks;
    }
    if (palette.floorFinish === 'terrazzo') {
      const dots = [
        [-0.38, -0.32, palette.rugAccent],
        [-0.18, 0.36, palette.woodFill],
        [0.34, -0.35, palette.sofaFill],
        [0.41, 0.28, palette.featureWallAccent],
        [-0.42, 0.14, palette.accentFill],
        [0.12, -0.41, palette.rugAccent],
      ] as const;
      return (
        <>
          <rect x={-halfW} y={-halfL} width={floorW} height={floorL} fill={`url(#${gridPatternId})`} />
          {dots.map(([rx, ry, color], idx) => (
            <circle key={`tz-${idx}`} cx={rx * floorW} cy={ry * floorL} r="3.5" fill={color} fillOpacity="0.65" />
          ))}
        </>
      );
    }
    return <rect x={-halfW} y={-halfL} width={floorW} height={floorL} fill={`url(#${gridPatternId})`} />;
  };

  // Styled rug inside local floor plane
  const renderStyledRug = () => {
    const rw = floorW * 0.64;
    const rh = floorL * 0.54;
    const rx = -rw / 2;
    const ry = -rh / 2;

    return (
      <g>
        <rect x={rx} y={ry} width={rw} height={rh} rx="4" fill={palette.rug} stroke={palette.rugStroke} strokeWidth="2" />
        {palette.rugPattern === 'kilim' && (
          <>
            <rect
              x={rx + 10}
              y={ry + 10}
              width={rw - 20}
              height={rh - 20}
              fill="none"
              stroke={palette.rugAccent}
              strokeWidth="2"
              strokeDasharray="6 4"
            />
            <polygon
              points={`0,${ry + 24} ${rx + rw * 0.68},0 0,${ry + rh - 24} ${rx + rw * 0.32},0`}
              fill={palette.rugAccent}
              fillOpacity="0.28"
              stroke={palette.rugStroke}
              strokeWidth="1.5"
            />
          </>
        )}
        {palette.rugPattern === 'mondrian' && (
          <>
            <line x1={rx + rw * 0.35} y1={ry} x2={rx + rw * 0.35} y2={ry + rh} stroke="#141414" strokeWidth="2.5" />
            <line x1={rx} y1={ry + rh * 0.58} x2={rx + rw} y2={ry + rh * 0.58} stroke="#141414" strokeWidth="2.5" />
            <rect x={rx + 2} y={ry + 2} width={rw * 0.33} height={rh * 0.56} fill={palette.rugAccent} fillOpacity="0.75" />
            <rect x={rx + rw * 0.37} y={ry + rh * 0.6} width={rw * 0.61} height={rh * 0.38} fill={palette.woodFill} fillOpacity="0.7" />
          </>
        )}
        {palette.rugPattern === 'terrazzo' && (
          <>
            <rect x={rx + 12} y={ry + 12} width={rw - 24} height={rh - 24} fill="none" stroke={palette.rugAccent} strokeWidth="2" strokeDasharray="3 6" />
            <circle cx={rx + rw * 0.25} cy={ry + rh * 0.3} r="6" fill={palette.rugAccent} />
            <circle cx={rx + rw * 0.72} cy={ry + rh * 0.72} r="7" fill={palette.featureWallAccent} />
            <rect x={rx + rw * 0.65} y={ry + rh * 0.22} width="14" height="14" fill={palette.woodFill} transform={`rotate(20, ${rx + rw * 0.65}, ${ry + rh * 0.22})`} />
          </>
        )}
        {palette.rugPattern === 'deco-geo' && (
          <>
            <rect x={rx + 9} y={ry + 9} width={rw - 18} height={rh - 18} fill="none" stroke={palette.rugAccent} strokeWidth="1.8" />
            <rect x={rx + 18} y={ry + 18} width={rw - 36} height={rh - 36} fill="none" stroke={palette.rugAccent} strokeWidth="1.2" />
          </>
        )}
        {palette.rugPattern === 'woven' && (
          <rect
            x={rx + 8}
            y={ry + 8}
            width={rw - 16}
            height={rh - 16}
            rx="2"
            fill="none"
            stroke={palette.rugAccent}
            strokeWidth="1.5"
            strokeOpacity="0.45"
          />
        )}
      </g>
    );
  };

  // True 3D extruded furniture rendering
  const render3DFurnitureItem = (item: PlacedFurnitureItem) => {
    const cx = (item.x - dimensions.width / 2) * pxPerM;
    const cy = (item.y - dimensions.length / 2) * pxPerM;
    const w = (item.widthCm / 100) * pxPerM;
    const d = (item.depthCm / 100) * pxPerM;
    const isSelected = interactive && item.id === selectedId;
    const stroke = isSelected ? '#0284C7' : '#3C3830';
    const r = item.rotation;

    const pieces: React.ReactNode[] = [];

    // Selection gizmo in floor plane
    if (isSelected) {
      const hw = w / 2 + 8;
      const hd = d / 2 + 8;
      const boxCorners = [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ].map(([ox, oy]) => {
        const [rx, ry] = rotatePoint(ox, oy, r);
        return projectIso(cx + rx, cy + ry, 1);
      });
      const [rLine0x, rLine0y] = rotatePoint(0, -hd, r);
      const [rLine1x, rLine1y] = rotatePoint(0, -hd - 24, r);
      const rStart = projectIso(cx + rLine0x, cy + rLine0y, 1);
      const rEnd = projectIso(cx + rLine1x, cy + rLine1y, 1);

      pieces.push(
        <polygon
          key={`${item.id}-sel`}
          points={pts(boxCorners)}
          fill="#0284C7"
          fillOpacity="0.08"
          stroke="#0284C7"
          strokeWidth="2.2"
          strokeDasharray="6 4"
        />,
        ...boxCorners.map((pt, idx) => (
          <circle key={`${item.id}-h${idx}`} cx={pt[0]} cy={pt[1]} r="4" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" />
        )),
        <line key={`${item.id}-rl`} x1={rStart[0]} y1={rStart[1]} x2={rEnd[0]} y2={rEnd[1]} stroke="#0284C7" strokeWidth="2" />,
        <circle
          key={`${item.id}-rh`}
          cx={rEnd[0]}
          cy={rEnd[1]}
          r="7"
          fill="#0284C7"
          className="cursor-grab"
          onPointerDown={(e) => startDrag(e, item, 'rotate')}
        />
      );
    }

    // Drop shadow on floor
    const shadowCorners = [
      [-w / 2 + 4, -d / 2 + 4],
      [w / 2 + 4, -d / 2 + 4],
      [w / 2 + 4, d / 2 + 4],
      [-w / 2 + 4, d / 2 + 4],
    ].map(([ox, oy]) => {
      const [rx, ry] = rotatePoint(ox, oy, r);
      return projectIso(cx + rx, cy + ry, 0.5);
    });
    pieces.push(
      <polygon key={`${item.id}-sh`} points={pts(shadowCorners)} fill="#1E1B15" fillOpacity="0.11" />
    );

    if (item.variant === 'sofa') {
      const armW = Math.max(8, w * 0.11);
      const backD = Math.max(10, d * 0.26);
      const seatD = d - backD;
      const seatW = w - armW * 2;
      // Plinth
      pieces.push(renderIsoBox(`${item.id}-base`, cx, cy, r, 0, 0, w - 4, d - 4, 0, 4, palette.woodFill, palette.woodStroke, 1));
      // 3 Seat Cushions
      const cW = seatW / 3 - 1.5;
      for (let c = -1; c <= 1; c++) {
        pieces.push(
          renderIsoBox(
            `${item.id}-seat-${c}`,
            cx,
            cy,
            r,
            c * (seatW / 3),
            backD / 2,
            cW,
            seatD,
            4,
            11,
            palette.sofaFill,
            stroke,
            1
          )
        );
      }
      // Backrest
      pieces.push(
        renderIsoBox(`${item.id}-back`, cx, cy, r, 0, -d / 2 + backD / 2, w, backD, 4, 24, palette.sofaBack, stroke, 1.2)
      );
      // Armrests
      pieces.push(
        renderIsoBox(`${item.id}-armL`, cx, cy, r, -w / 2 + armW / 2, backD * 0.15, armW, d * 0.9, 4, 17, palette.sofaBack, stroke, 1.1),
        renderIsoBox(`${item.id}-armR`, cx, cy, r, w / 2 - armW / 2, backD * 0.15, armW, d * 0.9, 4, 17, palette.sofaBack, stroke, 1.1)
      );
      // Throw cushions
      pieces.push(
        renderIsoBox(`${item.id}-pil1`, cx, cy, r, -w * 0.28, -d * 0.14, 12, 8, 15, 7, palette.cushionAccent, stroke, 0.9),
        renderIsoBox(`${item.id}-pil2`, cx, cy, r, w * 0.28, -d * 0.14, 12, 8, 15, 7, palette.accentFill, stroke, 0.9)
      );
    } else if (item.variant === 'chair') {
      const armW = Math.max(6, w * 0.14);
      const backD = Math.max(9, d * 0.25);
      pieces.push(
        renderIsoBox(`${item.id}-base`, cx, cy, r, 0, 0, w - 4, d - 4, 0, 4, palette.woodFill, palette.woodStroke, 1),
        renderIsoBox(`${item.id}-seat`, cx, cy, r, 0, backD * 0.35, w - armW * 1.4, d - backD * 0.8, 4, 10, palette.accentFill, palette.accentStroke, 1.1),
        renderIsoBox(`${item.id}-back`, cx, cy, r, 0, -d / 2 + backD / 2, w, backD, 4, 23, palette.accentStroke, '#1E1B15', 1.1),
        renderIsoBox(`${item.id}-armL`, cx, cy, r, -w / 2 + armW / 2, 2, armW, d * 0.82, 4, 16, palette.woodFill, palette.woodStroke, 1),
        renderIsoBox(`${item.id}-armR`, cx, cy, r, w / 2 - armW / 2, 2, armW, d * 0.82, 4, 16, palette.woodFill, palette.woodStroke, 1),
        renderIsoBox(`${item.id}-pil`, cx, cy, r, 0, -d * 0.1, 10, 7, 14, 6, palette.cushionAccent, stroke, 0.9)
      );
    } else if (item.variant === 'table' || item.variant === 'desk') {
      const topZ = item.variant === 'desk' ? 18 : 11;
      const legOffsetX = w * 0.38;
      const legOffsetY = d * 0.36;
      const legOffsets: Array<[number, number]> = [
        [-legOffsetX, -legOffsetY],
        [legOffsetX, -legOffsetY],
        [legOffsetX, legOffsetY],
        [-legOffsetX, legOffsetY],
      ];
      legOffsets.forEach(([lx, ly], idx) => {
        pieces.push(
          renderIsoBox(`${item.id}-leg${idx}`, cx, cy, r, lx, ly, 4.5, 4.5, 0, topZ, palette.woodStroke, '#1E1B15', 0.8)
        );
      });
      pieces.push(
        renderIsoBox(`${item.id}-top`, cx, cy, r, 0, 0, w, d, topZ, 4, palette.woodFill, palette.woodStroke, 1.3),
        // Decorative book/tray + ceramic vessel on tabletop
        renderIsoBox(`${item.id}-tray`, cx, cy, r, -w * 0.14, 0, Math.min(18, w * 0.28), Math.min(14, d * 0.36), topZ + 4, 2, palette.sofaFill, stroke, 0.8),
        renderIsoBox(`${item.id}-vase`, cx, cy, r, w * 0.16, -2, 7, 7, topZ + 4, 7, palette.cushionAccent, stroke, 0.8)
      );
    } else if (item.variant === 'shelf') {
      const shelfH = item.name.toLowerCase().includes('wardrobe') ? 52 : 34;
      pieces.push(
        renderIsoBox(`${item.id}-body`, cx, cy, r, 0, 0, w, d, 0, shelfH, palette.shelfFill, palette.woodStroke, 1.3),
        renderIsoBox(`${item.id}-topTrim`, cx, cy, r, 0, 0, w + 2, d + 2, shelfH, 3, palette.woodFill, palette.woodStroke, 1),
        // Decorative art objects on top
        renderIsoBox(`${item.id}-obj1`, cx, cy, r, -w * 0.2, 0, 10, 8, shelfH + 3, 7, palette.cushionAccent, stroke, 0.8),
        renderIsoBox(`${item.id}-obj2`, cx, cy, r, w * 0.22, 0, 8, 8, shelfH + 3, 10, palette.accentFill, stroke, 0.8)
      );
    } else if (item.variant === 'bed') {
      pieces.push(
        renderIsoBox(`${item.id}-frame`, cx, cy, r, 0, 0, w, d, 0, 6, palette.woodFill, palette.woodStroke, 1.2),
        renderIsoBox(`${item.id}-mattress`, cx, cy, r, 0, 2, w - 6, d - 8, 6, 8, '#FAF7F2', stroke, 1),
        renderIsoBox(`${item.id}-duvet`, cx, cy, r, 0, d * 0.14, w - 4, d * 0.62, 13, 4, palette.cushionAccent, stroke, 1),
        renderIsoBox(`${item.id}-head`, cx, cy, r, 0, -d / 2 + 6, w, 10, 6, 26, palette.sofaBack, palette.woodStroke, 1.2),
        renderIsoBox(`${item.id}-pL`, cx, cy, r, -w * 0.22, -d * 0.3, w * 0.34, 16, 14, 4, '#FFFFFF', stroke, 0.8),
        renderIsoBox(`${item.id}-pR`, cx, cy, r, w * 0.22, -d * 0.3, w * 0.34, 16, 14, 4, '#FFFFFF', stroke, 0.8)
      );
    } else if (item.variant === 'plant') {
      const potCenter = projectIso(cx, cy, 4);
      const canopyCenter = projectIso(cx, cy, 22);
      pieces.push(
        renderIsoBox(`${item.id}-pot`, cx, cy, r, 0, 0, 16, 16, 0, 12, '#B66E4C', '#6B3820', 1),
        <circle key={`${item.id}-leaf1`} cx={canopyCenter[0] - 5} cy={canopyCenter[1]} r="11" fill="#4A7A58" stroke="#24472F" strokeWidth="1.2" />,
        <circle key={`${item.id}-leaf2`} cx={canopyCenter[0] + 6} cy={canopyCenter[1] - 3} r="10" fill="#689A74" stroke="#24472F" strokeWidth="1.2" />,
        <circle key={`${item.id}-leaf3`} cx={potCenter[0]} cy={canopyCenter[1] - 9} r="9" fill="#7FB38A" stroke="#24472F" strokeWidth="1.2" />
      );
    } else if (item.variant === 'lamp') {
      const basePt = projectIso(cx, cy, 2);
      const shadePt = projectIso(cx, cy, 38);
      pieces.push(
        <ellipse key={`${item.id}-lbase`} cx={basePt[0]} cy={basePt[1]} rx="10" ry="6" fill={palette.woodStroke} />,
        <line key={`${item.id}-stem`} x1={basePt[0]} y1={basePt[1]} x2={shadePt[0]} y2={shadePt[1]} stroke={palette.woodStroke} strokeWidth="2.5" />,
        <circle key={`${item.id}-glow`} cx={shadePt[0]} cy={shadePt[1]} r="16" fill="#FFE8A3" fillOpacity="0.35" />,
        <ellipse key={`${item.id}-shade`} cx={shadePt[0]} cy={shadePt[1]} rx="11" ry="8" fill="#FAF2DC" stroke={palette.woodStroke} strokeWidth="1.3" />
      );
    }

    return (
      <g
        key={item.id}
        onPointerDown={(e) => startDrag(e, item, 'move')}
        className={interactive ? 'cursor-move' : ''}
      >
        {pieces}
      </g>
    );
  };

  // 2D Architectural Item Renderer
  const render2DFurnitureItem = (item: PlacedFurnitureItem) => {
    const cx = (item.x - dimensions.width / 2) * pxPerM;
    const cy = (item.y - dimensions.length / 2) * pxPerM;
    const w = (item.widthCm / 100) * pxPerM;
    const d = (item.depthCm / 100) * pxPerM;
    const isSelected = interactive && item.id === selectedId;
    const stroke = isSelected ? '#0284C7' : '#4A463E';

    return (
      <g
        key={item.id}
        transform={`translate(${cx}, ${cy}) rotate(${item.rotation})`}
        onPointerDown={(e) => startDrag(e, item, 'move')}
        className={interactive ? 'cursor-move' : ''}
      >
        {isSelected && (
          <>
            <rect
              x={-w / 2 - 8}
              y={-d / 2 - 8}
              width={w + 16}
              height={d + 16}
              rx="6"
              fill="none"
              stroke="#0284C7"
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
            <circle cx={-w / 2 - 8} cy={-d / 2 - 8} r="4.5" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" />
            <circle cx={w / 2 + 8} cy={-d / 2 - 8} r="4.5" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" />
            <circle cx={-w / 2 - 8} cy={d / 2 + 8} r="4.5" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" />
            <circle cx={w / 2 + 8} cy={d / 2 + 8} r="4.5" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" />
            <line x1={0} y1={-d / 2 - 8} x2={0} y2={-d / 2 - 26} stroke="#0284C7" strokeWidth="2" />
            <circle
              cx={0}
              cy={-d / 2 - 30}
              r="7"
              fill="#0284C7"
              className="cursor-grab"
              onPointerDown={(e) => startDrag(e, item, 'rotate')}
            />
          </>
        )}

        {item.variant === 'plant' || item.variant === 'lamp' ? (
          <circle
            cx={0}
            cy={0}
            r={Math.max(12, w / 2)}
            fill={item.variant === 'plant' ? '#689A74' : '#FAF2DC'}
            stroke={item.variant === 'plant' ? '#24472F' : palette.woodStroke}
            strokeWidth="2"
          />
        ) : (
          <>
            <rect
              x={-w / 2}
              y={-d / 2}
              width={w}
              height={d}
              rx="5"
              fill={
                item.variant === 'table' || item.variant === 'desk'
                  ? palette.woodFill
                  : item.variant === 'shelf'
                  ? palette.shelfFill
                  : item.variant === 'chair'
                  ? palette.accentFill
                  : palette.sofaFill
              }
              stroke={stroke}
              strokeWidth="2"
            />
            {(item.variant === 'sofa' || item.variant === 'chair' || item.variant === 'bed') && (
              <rect
                x={-w / 2}
                y={-d / 2}
                width={w}
                height={Math.min(16, d * 0.28)}
                rx="3"
                fill={palette.sofaBack}
                stroke={stroke}
                strokeWidth="1.5"
              />
            )}
          </>
        )}
        <text
          x={0}
          y={4}
          textAnchor="middle"
          fontFamily="Inter, sans-serif"
          fontSize="11"
          fontWeight="600"
          fill="#1E1B15"
          transform={`rotate(${-item.rotation})`}
          className="pointer-events-none select-none"
        >
          {item.name.length > 14 ? item.name.split(' ').slice(-1)[0] : item.name}
        </text>
      </g>
    );
  };

  // Painter's depth sorting for 3D items: smaller (x + y) draws first (back-to-front)
  const depthSortedItems = [...items].sort((a, b) => a.x + a.y - (b.x + b.y));

  // Sunlight shaft cast from left window across the floor
  const sunP0 = projectIso(-halfW, winCenterLy + winHalfPx, 0.5);
  const sunP1 = projectIso(-halfW, winCenterLy - winHalfPx, 0.5);
  const sunP2 = projectIso(halfW * 0.35, winCenterLy - winHalfPx + 24, 0.5);
  const sunP3 = projectIso(halfW * 0.35, winCenterLy + winHalfPx + 24, 0.5);

  const floorPlaneContent = (
    <>
      <rect x={-halfW} y={-halfL} width={floorW} height={floorL} fill={palette.floor} stroke="#7A756C" strokeWidth="3" />
      {renderFloorPattern()}
      {renderStyledRug()}

      {/* Door swing marker on bottom wall */}
      {openings
        .filter((o) => o.type === 'door')
        .map((door) => {
          const dx = (door.offsetRatio - 0.5) * floorW;
          const dw = door.widthM * pxPerM;
          return (
            <g key={door.id}>
              <line x1={dx - dw / 2} y1={halfL} x2={dx + dw / 2} y2={halfL} stroke={palette.floor} strokeWidth="5" />
              <path
                d={`M ${dx - dw / 2} ${halfL} A ${dw} ${dw} 0 0 1 ${dx + dw / 2} ${halfL - dw} L ${dx + dw / 2} ${halfL}`}
                fill="#A65E0A"
                fillOpacity="0.1"
                stroke="#A65E0A"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            </g>
          );
        })}

      {viewMode === '2d' &&
        openings
          .filter((o) => o.type === 'window')
          .map((win) => {
            const wx = (win.offsetRatio - 0.5) * floorW;
            const ww = win.widthM * pxPerM;
            return (
              <rect
                key={win.id}
                x={wx - ww / 2}
                y={-halfL - 4}
                width={ww}
                height={8}
                rx="2"
                fill={palette.windowTint}
                stroke="#1F5F7A"
                strokeWidth="2"
              />
            );
          })}
    </>
  );

  return (
    <svg
      id={svgId}
      ref={svgRef}
      viewBox="0 0 760 520"
      className="w-full max-w-[760px] h-auto select-none touch-none"
      aria-label={`Interactive ${viewMode.toUpperCase()} room layout`}
      onPointerDown={() => interactive && onSelect?.(null)}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <defs>
        <pattern id={gridPatternId} width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M 28 0 L 0 0 0 28" fill="none" stroke={palette.grid} strokeWidth="1" />
        </pattern>
      </defs>

      {viewMode === '3d' ? (
        <>
          {/* Back Left Wall */}
          <polygon
            points={pts([bl, tl, tlTop, blTop])}
            fill={palette.wallLeft}
            stroke="#7A756C"
            strokeWidth="2"
          />
          {/* Back Right Wall */}
          <polygon
            points={pts([tl, tr, trTop, tlTop])}
            fill={palette.wallRight}
            stroke="#7A756C"
            strokeWidth="2"
          />

          {/* Glazed Window on Back Left Wall with mullions */}
          {winOp && (
            <g>
              <polygon
                points={pts([wB0, wB1, wT1, wT0])}
                fill={palette.windowTint}
                stroke="#4A463E"
                strokeWidth="2.2"
              />
              <line
                x1={(wB0[0] + wB1[0]) / 2}
                y1={(wB0[1] + wB1[1]) / 2}
                x2={(wT0[0] + wT1[0]) / 2}
                y2={(wT0[1] + wT1[1]) / 2}
                stroke="#4A463E"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Movement Wall Architecture & Artwork */}
          {renderWallArchitecture()}

          {/* Isometric Floor Plane */}
          <g transform={`translate(${isoOriginX}, ${isoOriginY}) scale(1, 0.58) rotate(45)`}>
            {floorPlaneContent}
          </g>

          {/* Soft Natural Daylight Beam on Floor */}
          {winOp && (
            <polygon
              points={pts([sunP0, sunP1, sunP2, sunP3])}
              fill="#FFFFFF"
              fillOpacity="0.22"
              className="pointer-events-none"
            />
          )}

          {/* True 3D Extruded Furniture */}
          {depthSortedItems.map(render3DFurnitureItem)}
        </>
      ) : (
        <g transform="translate(380, 260)">
          {floorPlaneContent}
          {items.map(render2DFurnitureItem)}
          <text
            x={0}
            y={-halfL - 16}
            textAnchor="middle"
            fontFamily="JetBrains Mono, monospace"
            fontSize="12"
            fill="#4A463E"
          >
            {dimensions.width.toFixed(2)} m
          </text>
          <text
            x={-halfW - 18}
            y={0}
            textAnchor="middle"
            fontFamily="JetBrains Mono, monospace"
            fontSize="12"
            fill="#4A463E"
            transform={`rotate(-90, ${-halfW - 18}, 0)`}
          >
            {dimensions.length.toFixed(2)} m
          </text>
        </g>
      )}
    </svg>
  );
};
