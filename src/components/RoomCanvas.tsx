import React, { useMemo, useRef, useState } from 'react';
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
const ISO_Y_SCALE = 0.58;

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function getItemColor(item: PlacedFurnitureItem, movement: DesignMovement): string {
  switch (item.colorRole) {
    case 'primary':
      return movement.palette.primary;
    case 'secondary':
      return movement.palette.secondary;
    case 'accent':
      return movement.palette.accent;
    case 'wood':
    default:
      return movement.palette.wood;
  }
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

  const pxPerM = useMemo(() => {
    const maxSpan = Math.max(dimensions.widthM, dimensions.lengthM, 3.2);
    return viewMode === '3d' ? Math.min(64, 260 / maxSpan) : Math.min(82, 340 / maxSpan);
  }, [dimensions.widthM, dimensions.lengthM, viewMode]);

  const originX = VIEW_W / 2;
  const originY = viewMode === '3d' ? 285 : VIEW_H / 2;

  // Isometric projection: room center at (widthM/2, lengthM/2)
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

  // Floor corners
  const floorPts = [
    project(0, 0, 0),
    project(dimensions.widthM, 0, 0),
    project(dimensions.widthM, dimensions.lengthM, 0),
    project(0, dimensions.lengthM, 0),
  ];
  const floorPoly = floorPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const wallH = Math.min(2.6, dimensions.heightM * 0.85);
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

  // Sorted items for painter's depth order
  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => a.x + a.y - (b.x + b.y));
  }, [items]);

  // Overlay calculations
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

  // Rug placement in center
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

  const renderIsoBox = (
    cx: number,
    cy: number,
    w: number,
    d: number,
    h: number,
    rotDeg: number,
    color: string,
    key: string,
    isGhost = false
  ) => {
    const rad = (rotDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = w / 2;
    const hd = d / 2;
    const localCorners = [
      { lx: -hw, ly: -hd },
      { lx: hw, ly: -hd },
      { lx: hw, ly: hd },
      { lx: -hw, ly: hd },
    ];
    const worldCorners = localCorners.map((c) => ({
      x: cx + c.lx * cos - c.ly * sin,
      y: cy + c.lx * sin + c.ly * cos,
    }));

    if (viewMode === '2d') {
      const pts = worldCorners.map((wc) => project(wc.x, wc.y, 0));
      const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      return (
        <polygon
          key={key}
          points={poly}
          fill={isGhost ? 'none' : color}
          fillOpacity={isGhost ? 0 : 0.92}
          stroke={movement.palette.ink}
          strokeWidth={isGhost ? 1.5 : 1.2}
          strokeDasharray={isGhost ? '5 4' : undefined}
        />
      );
    }

    const basePts = worldCorners.map((wc) => project(wc.x, wc.y, 0));
    const topPts = worldCorners.map((wc) => project(wc.x, wc.y, h));
    const topPoly = topPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    // Determine visible side faces (facing viewer: +x or +y in screen space)
    const sideFaces: React.ReactNode[] = [];
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      const p1 = worldCorners[i];
      const p2 = worldCorners[next];
      const nx = p2.y - p1.y;
      const ny = -(p2.x - p1.x);
      // Camera looks from (+1, +1) toward (0,0)
      if (nx + ny > 0) {
        const facePoly = [basePts[i], basePts[next], topPts[next], topPts[i]]
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ');
        const shade = nx > ny ? 0.87 : 0.74;
        sideFaces.push(
          <polygon
            key={`${key}-side-${i}`}
            points={facePoly}
            fill={isGhost ? 'none' : shadeHex(color, shade)}
            stroke={movement.palette.ink}
            strokeWidth={isGhost ? 1.2 : 0.9}
            strokeDasharray={isGhost ? '4 4' : undefined}
          />
        );
      }
    }

    return (
      <g key={key} opacity={isGhost ? 0.65 : 1}>
        {sideFaces}
        <polygon
          points={topPoly}
          fill={isGhost ? 'none' : color}
          stroke={movement.palette.ink}
          strokeWidth={isGhost ? 1.4 : 1.1}
          strokeDasharray={isGhost ? '4 4' : undefined}
        />
      </g>
    );
  };

  const selectedItem = items.find((i) => i.id === selectedId) ?? null;
  const ghostItem = ghostSuggestion
    ? items.find((i) => i.id === ghostSuggestion.targetItemId)
    : null;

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
        <pattern id="rf-floor-planks" width="24" height="10" patternUnits="userSpaceOnUse">
          <rect width="24" height="10" fill={movement.palette.floor} />
          <line x1="0" y1="5" x2="24" y2="5" stroke={shadeHex(movement.palette.floor, 0.88)} strokeWidth="0.8" />
          <line x1="12" y1="0" x2="12" y2="5" stroke={shadeHex(movement.palette.floor, 0.88)} strokeWidth="0.6" />
        </pattern>
        <pattern id="rf-floor-terrazzo" width="20" height="20" patternUnits="userSpaceOnUse">
          <rect width="20" height="20" fill={movement.palette.floor} />
          <circle cx="5" cy="6" r="1.3" fill={movement.palette.accent} opacity="0.45" />
          <circle cx="14" cy="14" r="1.6" fill={movement.palette.secondary} opacity="0.5" />
          <polygon points="15,3 18,5 16,8" fill={movement.palette.primary} opacity="0.35" />
        </pattern>
        <pattern id="rf-floor-parquet" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill={movement.palette.floor} />
          <path d="M0 8H16M8 0V16" stroke={shadeHex(movement.palette.floor, 0.85)} strokeWidth="0.8" />
        </pattern>
      </defs>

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
          {/* Wall treatment accents */}
          {movement.wallTreatment === 'slats' &&
            Array.from({ length: 12 }).map((_, i) => {
              const x = (dimensions.widthM / 13) * (i + 1);
              const p1 = project(x, 0, 0.15);
              const p2 = project(x, 0, wallH - 0.15);
              return (
                <line
                  key={`slat-${i}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={movement.palette.wood}
                  strokeOpacity="0.35"
                  strokeWidth="2"
                />
              );
            })}
          {movement.wallTreatment === 'color-block' && (
            <polygon
              points={[
                project(dimensions.widthM * 0.58, 0, 0.2),
                project(dimensions.widthM * 0.92, 0, 0.2),
                project(dimensions.widthM * 0.92, 0, wallH * 0.85),
                project(dimensions.widthM * 0.58, 0, wallH * 0.85),
              ]
                .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                .join(' ')}
              fill={movement.palette.accent}
              fillOpacity="0.22"
              stroke={movement.palette.ink}
              strokeWidth="1"
            />
          )}
        </g>
      )}

      {/* Floor */}
      <polygon
        points={floorPoly}
        fill={
          movement.floorFinish === 'oak-planks'
            ? 'url(#rf-floor-planks)'
            : movement.floorFinish === 'terrazzo'
            ? 'url(#rf-floor-terrazzo)'
            : movement.floorFinish === 'parquet'
            ? 'url(#rf-floor-parquet)'
            : movement.palette.floor
        }
        stroke={movement.palette.ink}
        strokeWidth={viewMode === '2d' ? '2.5' : '1.4'}
        onClick={() => onSelect && onSelect(null)}
      />

      {/* Rug */}
      <g pointerEvents="none">
        <polygon
          points={rugPoly}
          fill={movement.palette.rug}
          stroke={movement.palette.rugAccent}
          strokeWidth="1.2"
          strokeDasharray={movement.rugPattern === 'woven' ? '3 2' : undefined}
          opacity="0.9"
        />
        {movement.rugPattern === 'mondrian' && (
          <line
            x1={rugPts[0].x + (rugPts[1].x - rugPts[0].x) * 0.35}
            y1={rugPts[0].y + (rugPts[1].y - rugPts[0].y) * 0.35}
            x2={rugPts[3].x + (rugPts[2].x - rugPts[3].x) * 0.35}
            y2={rugPts[3].y + (rugPts[2].y - rugPts[3].y) * 0.35}
            stroke={movement.palette.ink}
            strokeWidth="1.5"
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

      {/* Ergonomic Overlay Layer (non-interactive, works in 2D & 3D) */}
      <g pointerEvents="none" className="rf-overlays">
        {/* Daylight beams */}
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

        {/* Walkways */}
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

        {/* Door swing arcs */}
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

        {/* Clearance zones */}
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

        {/* Dimensions */}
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
                  <text
                    x={mx}
                    y={my + 14}
                    textAnchor="middle"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fill={movement.palette.ink}
                  >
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
                  <text
                    x={mx + 22}
                    y={my}
                    textAnchor="middle"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fill={movement.palette.ink}
                  >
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
            {renderIsoBox(
              item.x,
              item.y,
              item.widthM,
              item.depthM,
              item.heightM,
              item.rotation,
              baseColor,
              `box-${item.id}`,
              false
            )}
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
          {renderIsoBox(
            ghostSuggestion.proposedX,
            ghostSuggestion.proposedY,
            ghostItem.widthM,
            ghostItem.depthM,
            ghostItem.heightM,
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
              </>
            );
          })()}
        </g>
      )}
    </svg>
  );
};
