import React, { useEffect, useState } from 'react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function useLineBoil(fps = 8): number {
  const reduced = usePrefersReducedMotion();
  const [seed, setSeed] = useState(1);

  useEffect(() => {
    if (reduced) return;
    const intervalMs = Math.max(80, Math.round(1000 / Math.min(10, Math.max(6, fps))));
    const id = window.setInterval(() => {
      setSeed((s) => (s % 12) + 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [fps, reduced]);

  return reduced ? 1 : seed;
}

export const HandDrawnFilter: React.FC<{ id?: string; scale?: number; boil?: boolean }> = ({
  id = 'rf-hand-drawn',
  scale = 1.6,
  boil = true,
}) => {
  const seed = useLineBoil(boil ? 8 : 0);
  return (
    <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
      <defs>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="2"
            seed={seed}
            result="noise"
          />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={scale} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
};

export const ScribbleUnderline: React.FC<{ className?: string; color?: string }> = ({
  className = '',
  color = 'currentColor',
}) => (
  <svg
    viewBox="0 0 180 14"
    fill="none"
    aria-hidden="true"
    className={`w-full h-3 overflow-visible ${className}`}
  >
    <path
      d="M2 9.5C38 4.5 92 2.5 178 7.5"
      stroke={color}
      strokeWidth="2.4"
      strokeLinecap="round"
      style={{ filter: 'url(#rf-hand-drawn)' }}
    />
  </svg>
);

export const ScribbleCircle: React.FC<{ className?: string; color?: string }> = ({
  className = '',
  color = 'currentColor',
}) => (
  <svg
    viewBox="0 0 120 46"
    fill="none"
    aria-hidden="true"
    className={`pointer-events-none ${className}`}
  >
    <path
      d="M12 24C10 10 38 4 66 5C98 6 113 16 110 28C107 39 74 43 44 41C19 39 7 32 14 19"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      style={{ filter: 'url(#rf-hand-drawn)' }}
    />
  </svg>
);
