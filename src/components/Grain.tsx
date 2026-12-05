import React, { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from './HandDrawn';

export const Grain: React.FC<{ opacity?: number; className?: string }> = ({
  opacity = 0.06,
  className = '',
}) => {
  const reduced = usePrefersReducedMotion();
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (reduced) return;
    // Stepped 24 fps noise jitter
    const id = window.setInterval(() => {
      setOffset({
        x: Math.round((Math.random() - 0.5) * 32),
        y: Math.round((Math.random() - 0.5) * 32),
      });
    }, 42);
    return () => window.clearInterval(id);
  }, [reduced]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-40 overflow-hidden ${className}`}
      style={{ opacity }}
    >
      <svg
        className="w-[120%] h-[120%] -ml-[10%] -mt-[10%]"
        style={{
          transform: reduced ? undefined : `translate(${offset.x}px, ${offset.y}px)`,
        }}
      >
        <filter id="rf-grain-filter">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#rf-grain-filter)" />
      </svg>
    </div>
  );
};
