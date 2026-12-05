import { useEffect, useRef, useState } from 'react';

export function useScrollVelocity(velocityInput: number) {
  const [isScrolling, setIsScrolling] = useState(false);
  const [stretchY, setStretchY] = useState(1);
  const idleTimer = useRef<number | null>(null);

  useEffect(() => {
    const absV = Math.abs(velocityInput * 55);
    if (absV > 12) {
      setIsScrolling(true);
      const sy = 1 + Math.min(1.3, absV / 2500);
      setStretchY(sy);
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => {
        setIsScrolling(false);
        setStretchY(1);
      }, 400);
    }
  }, [velocityInput]);

  useEffect(() => {
    return () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
  }, []);

  const scaleX = 1 - (stretchY - 1) * 0.12;
  return { isScrolling, stretchY, scaleX };
}
