import React from 'react';
import type { RoomDimensions, RoomOpening } from '../../types/roomfit';

export interface MiniBoxItem {
  id: string;
  name?: string;
  widthM: number;
  depthM: number;
  x: number;
  y: number;
  rotation?: number;
}

export const RoomMiniPreview: React.FC<{
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  items: MiniBoxItem[];
  accentColor?: string;
  className?: string;
}> = ({
  dimensions,
  openings,
  items,
  accentColor = 'var(--rf-sea)',
  className = '',
}) => {
  const w = Math.max(1, dimensions.widthM);
  const h = Math.max(1, dimensions.lengthM);
  const pad = 0.35;
  const vb = `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`;

  return (
    <svg
      viewBox={vb}
      aria-hidden="true"
      className={`w-full h-full block ${className}`}
      style={{ backgroundColor: 'var(--rf-app-canvas)' }}
    >
      {/* Room floor (polygon or rectangle) */}
      {dimensions.polygon && dimensions.polygon.length >= 3 ? (
        <polygon
          points={dimensions.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="var(--rf-white)"
          stroke="var(--rf-ink)"
          strokeWidth={0.12}
        />
      ) : (
        <rect
          x={0}
          y={0}
          width={w}
          height={h}
          fill="var(--rf-white)"
          stroke="var(--rf-ink)"
          strokeWidth={0.12}
        />
      )}

      {/* Subtle floor grid */}
      <line x1={w / 2} y1={0} x2={w / 2} y2={h} stroke="var(--rf-app-grid)" strokeWidth={0.04} />
      <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="var(--rf-app-grid)" strokeWidth={0.04} />

      {/* Openings */}
      {openings.map((op) => {
        const isTopBottom = op.wall === 'top' || op.wall === 'bottom';
        const x =
          op.wall === 'top' || op.wall === 'bottom'
            ? op.offsetM
            : op.wall === 'left'
            ? 0
            : w;
        const y =
          op.wall === 'left' || op.wall === 'right'
            ? op.offsetM
            : op.wall === 'top'
            ? 0
            : h;
        return (
          <rect
            key={op.id}
            x={isTopBottom ? x : x - 0.08}
            y={isTopBottom ? y - 0.08 : y}
            width={isTopBottom ? op.widthM : 0.16}
            height={isTopBottom ? 0.16 : op.widthM}
            fill={op.kind === 'door' ? 'var(--rf-orange)' : 'var(--rf-sea)'}
            stroke="var(--rf-ink)"
            strokeWidth={0.04}
          />
        );
      })}

      {/* Furniture */}
      {items.map((it) => (
        <g
          key={it.id}
          transform={`translate(${it.x}, ${it.y}) rotate(${it.rotation ?? 0})`}
        >
          <rect
            x={-it.widthM / 2}
            y={-it.depthM / 2}
            width={it.widthM}
            height={it.depthM}
            rx={0.05}
            fill={accentColor}
            stroke="var(--rf-ink)"
            strokeWidth={0.07}
          />
        </g>
      ))}
    </svg>
  );
};
