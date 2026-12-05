import React, { useEffect, useRef } from 'react';
import { DESIGN_MOVEMENTS } from '../../data/movements';
import { useMotionMode } from '../stage/MotionMode';

export const MovementTicker: React.FC = () => {
  const { effectiveMode, isSmallScreen, isInteracting, reducedMotion } = useMotionMode();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const lastXRef = useRef(0);
  const skewTargetRef = useRef(0);
  const skewCurrentRef = useRef(0);

  useEffect(() => {
    if (isSmallScreen || reducedMotion || effectiveMode !== 'full') return;

    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - lastXRef.current;
      lastXRef.current = e.clientX;
      skewTargetRef.current = Math.max(-6, Math.min(6, dx * 0.2));
    };
    window.addEventListener('mousemove', onMove, { passive: true });

    let raf = 0;
    const tick = () => {
      if (!isInteracting && trackRef.current) {
        skewCurrentRef.current += (skewTargetRef.current - skewCurrentRef.current) * 0.12;
        skewTargetRef.current *= 0.9;
        trackRef.current.style.transform = `skewX(${skewCurrentRef.current.toFixed(2)}deg)`;
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.cancelAnimationFrame(raf);
    };
  }, [effectiveMode, isInteracting, isSmallScreen, reducedMotion]);

  if (isSmallScreen) return null;

  const list = [...DESIGN_MOVEMENTS, ...DESIGN_MOVEMENTS];

  return (
    <div
      aria-hidden="true"
      className="w-full overflow-hidden border-t-[1.5px] py-1.5 select-none"
      style={{ borderColor: 'color-mix(in srgb, var(--rf-app-line) 35%, transparent)' }}
    >
      <div ref={trackRef} className="w-full overflow-hidden">
        <div
          className={`flex items-center gap-6 whitespace-nowrap w-max font-mono text-[11px] uppercase tracking-[0.08em] text-app-line ${
            effectiveMode === 'full' && !reducedMotion ? 'rf-ticker-track' : ''
          }`}
        >
          {list.map((m, idx) => (
            <span key={`${m.id}-${idx}`} className="inline-flex items-center gap-2 opacity-80">
              <span
                className="w-2 h-2 rounded-[2px] border border-rf-ink inline-block"
                style={{ backgroundColor: m.palette.accent }}
              />
              <span>{m.name}</span>
              <span className="opacity-50">·</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
