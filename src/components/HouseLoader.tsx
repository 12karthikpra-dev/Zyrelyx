import React from 'react';
import { HandDrawnFilter } from './HandDrawn';

export const HouseLoader: React.FC<{ label?: string; className?: string }> = ({
  label = 'LOADING',
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 select-none ${className}`}
      role="status"
      aria-live="polite"
    >
      <HandDrawnFilter id="rf-loader-boil" scale={1.4} boil />
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        style={{ filter: 'url(#rf-loader-boil)' }}
      >
        {/* Hand-drawn house / floor-plan outline */}
        <path
          d="M8 22L24 9L40 22V39H8V22Z"
          stroke="var(--rf-ink)"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M8 25H24V39" stroke="var(--rf-ink)" strokeWidth="2" />
        <path d="M24 25H34" stroke="var(--rf-ink)" strokeWidth="2" />
        <rect x="28" y="30" width="6" height="9" stroke="var(--rf-ink)" strokeWidth="1.8" />
      </svg>
      <span className="font-slab text-[11px] tracking-[0.16em] uppercase text-rf-ink">
        {label}
      </span>
    </div>
  );
};
