import { useEffect, useRef } from 'react';
import { useMotionMode } from '../stage/MotionMode';

/**
 * Monitors rendered desk frame interval on desktop Full motion mode.
 * If average rAF frame delta exceeds 22ms (< ~45fps sustained), gracefully
 * steps down background density via reportDegrade().
 */
export function useAutoDegrade(enabled: boolean) {
  const { effectiveMode, isInteracting, reportDegrade } = useMotionMode();
  const samplesRef = useRef<number[]>([]);
  const lastRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled || effectiveMode !== 'full' || isInteracting) return;

    let raf = 0;
    let cancelled = false;
    samplesRef.current = [];
    lastRef.current = performance.now();

    const sample = (now: number) => {
      if (cancelled || document.hidden) return;
      const dt = now - lastRef.current;
      lastRef.current = now;
      if (dt > 0 && dt < 120) {
        samplesRef.current.push(dt);
      }

      if (samplesRef.current.length >= 90) {
        const arr = samplesRef.current;
        const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
        samplesRef.current = [];
        // Trigger degrade only under genuine sustained slowness (< 45 fps)
        if (avg > 22) {
          reportDegrade();
        }
      }

      raf = window.requestAnimationFrame(sample);
    };

    raf = window.requestAnimationFrame(sample);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
  }, [enabled, effectiveMode, isInteracting, reportDegrade]);
}
