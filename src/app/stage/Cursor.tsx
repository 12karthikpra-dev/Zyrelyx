import React, { useEffect, useRef, useState } from 'react';
import { useMotionMode } from './MotionMode';

/**
 * Desktop-only non-intrusive cursor ring (14px -> 36px on [data-cursor] targets).
 * Never hides the native cursor and is disabled on touch devices & reduced motion.
 */
export const Cursor: React.FC = () => {
  const { effectiveMode, isSmallScreen, reducedMotion } = useMotionMode();
  const ringRef = useRef<HTMLDivElement | null>(null);
  const [label, setLabel] = useState<string>('');
  const [active, setActive] = useState(false);
  const [visible, setVisible] = useState(false);

  const finePointer =
    typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

  const enabled = finePointer && !isSmallScreen && !reducedMotion && effectiveMode !== 'off';

  useEffect(() => {
    if (!enabled) return;

    let rx = -100;
    let ry = -100;
    let tx = -100;
    let ty = -100;
    let raf = 0;

    const onMove = (e: MouseEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      setVisible(true);

      const target = (e.target as HTMLElement | null)?.closest?.('[data-cursor], button, a');
      if (target) {
        const custom = target.getAttribute('data-cursor') || '';
        setActive(true);
        setLabel(custom);
      } else {
        setActive(false);
        setLabel('');
      }
    };

    const onLeave = () => setVisible(false);

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);

    const loop = () => {
      rx += (tx - rx) * 0.24;
      ry += (ty - ry) * 0.24;
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
      window.cancelAnimationFrame(raf);
    };
  }, [enabled]);

  if (!enabled || !visible) return null;

  const size = active ? 36 : 14;

  return (
    <div
      ref={ringRef}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-[80] flex items-center justify-center rounded-full border-[1.5px] transition-[width,height,background-color] duration-150 ease-out"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderColor: 'var(--rf-app-line)',
        backgroundColor: active
          ? 'color-mix(in srgb, var(--rf-sun) 26%, transparent)'
          : 'transparent',
      }}
    >
      {label && (
        <span className="font-mono text-[8px] font-bold uppercase tracking-[0.06em] text-app-line leading-none">
          {label}
        </span>
      )}
    </div>
  );
};
