import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../components/HandDrawn';

export interface ScrollState {
  velocity: number;
  direction: 'up' | 'down';
  scrollY: number;
}

export function useLenisGsap(onScrollUpdate?: (state: ScrollState) => void) {
  const reduced = usePrefersReducedMotion();
  const [ready, setReady] = useState(false);
  const callbackRef = useRef(onScrollUpdate);
  callbackRef.current = onScrollUpdate;

  useEffect(() => {
    if (reduced) {
      setReady(true);
      return;
    }

    let lenisInstance: { raf: (t: number) => void; destroy: () => void } | null = null;
    let removeTicker: (() => void) | null = null;
    let lastScroll = 0;

    (async () => {
      const [{ default: Lenis }, { default: gsap }, { ScrollTrigger }] = await Promise.all([
        import('lenis'),
        import('gsap'),
        import('gsap/ScrollTrigger'),
      ]);

      gsap.registerPlugin(ScrollTrigger);

      const lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
      lenisInstance = lenis;

      lenis.on('scroll', (e: { velocity?: number; scroll?: number }) => {
        ScrollTrigger.update();
        const sy = e.scroll ?? window.scrollY;
        const dir = sy >= lastScroll ? 'down' : 'up';
        lastScroll = sy;
        callbackRef.current?.({
          velocity: e.velocity ?? 0,
          direction: dir,
          scrollY: sy,
        });
      });

      const tickerFn = (time: number) => {
        lenis.raf(time * 1000);
      };
      gsap.ticker.add(tickerFn);
      gsap.ticker.lagSmoothing(0);
      removeTicker = () => gsap.ticker.remove(tickerFn);
      setReady(true);
    })();

    return () => {
      removeTicker?.();
      lenisInstance?.destroy();
    };
  }, [reduced]);

  return { ready, reduced };
}
