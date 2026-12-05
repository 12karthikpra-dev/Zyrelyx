import React, { useRef } from 'react';
import { useMotionMode } from './MotionMode';

/**
 * Wraps primary Slab CTAs to pull gently toward pointer (up to 8px within 80px)
 * on desktop Full motion mode. Inert on touch / Calm / Off / reduced-motion.
 */
export const Magnetic: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const { effectiveMode, isSmallScreen, reducedMotion } = useMotionMode();
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const active =
    !isSmallScreen &&
    !reducedMotion &&
    effectiveMode === 'full' &&
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: fine)').matches;

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!active || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const maxPull = 8;
    const pullX = Math.max(-maxPull, Math.min(maxPull, dx * 0.22));
    const pullY = Math.max(-maxPull, Math.min(maxPull, dy * 0.22));
    wrapRef.current.style.transform = `translate3d(${pullX.toFixed(1)}px, ${pullY.toFixed(1)}px, 0)`;
  };

  const onLeave = () => {
    if (wrapRef.current) {
      wrapRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  return (
    <div
      ref={wrapRef}
      onMouseMove={active ? onMove : undefined}
      onMouseLeave={active ? onLeave : undefined}
      className={`inline-block transition-transform duration-150 ease-out ${className}`}
    >
      {children}
    </div>
  );
};
