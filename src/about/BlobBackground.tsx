import React, { useEffect, useRef } from 'react';
import { FloatingFurniture } from '../components/FloatingFurniture';
import { Grain } from '../components/Grain';
import { usePrefersReducedMotion } from '../components/HandDrawn';

const BLOBS = [
  { id: 'sea-1', left: '-10%', top: '6%', size: '52vw', color: 'var(--rf-sea)', alpha: 0.35, k: 0.12, dur: 38, delay: 0 },
  { id: 'orange-1', left: '56%', top: '-8%', size: '48vw', color: 'var(--rf-orange)', alpha: 0.22, k: 0.22, dur: 44, delay: -8 },
  { id: 'cream-1', left: '16%', top: '26%', size: '56vw', color: 'var(--rf-cream)', alpha: 0.55, k: 0.08, dur: 52, delay: -14 },
  { id: 'sun-1', left: '60%', top: '42%', size: '44vw', color: 'var(--rf-sun)', alpha: 0.22, k: 0.28, dur: 36, delay: -20 },
  { id: 'sea-2', left: '-6%', top: '62%', size: '54vw', color: 'var(--rf-sea)', alpha: 0.35, k: 0.18, dur: 48, delay: -10 },
  { id: 'orange-2', left: '38%', top: '76%', size: '46vw', color: 'var(--rf-orange)', alpha: 0.22, k: 0.26, dur: 42, delay: -26 },
  { id: 'cream-2', left: '68%', top: '86%', size: '50vw', color: 'var(--rf-cream)', alpha: 0.55, k: 0.14, dur: 58, delay: -4 },
];

export const BlobBackground: React.FC = () => {
  const reduced = usePrefersReducedMotion();
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reduced) return;
    let ctxRevert: (() => void) | null = null;

    (async () => {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
      ]);
      gsap.registerPlugin(ScrollTrigger);

      const container = layerRef.current;
      if (!container) return;

      const ctx = gsap.context(() => {
        BLOBS.forEach((b) => {
          const el = container.querySelector(`[data-blob="${b.id}"]`);
          if (!el) return;
          gsap.to(el, {
            y: () => -window.innerHeight * b.k * 2.2,
            ease: 'none',
            scrollTrigger: {
              trigger: document.documentElement,
              start: 'top top',
              end: 'bottom bottom',
              scrub: 0.6,
            },
          });
        });
      });
      ctxRevert = () => ctx.revert();
    })();

    return () => ctxRevert?.();
  }, [reduced]);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
      style={{ backgroundColor: 'var(--rf-about-bg)' }}
    >
      {BLOBS.map((b) => (
        <div
          key={b.id}
          data-blob={b.id}
          className="absolute will-change-transform"
          style={{ left: b.left, top: b.top, width: b.size, height: b.size }}
        >
          <div
            className={`w-full h-full rounded-full ${reduced ? '' : 'rf-blob-drift'}`}
            style={{
              backgroundColor: b.color,
              opacity: b.alpha,
              filter: 'blur(80px)',
              animationDuration: `${b.dur}s`,
              animationDelay: `${b.delay}s`,
            }}
          />
        </div>
      ))}

      <FloatingFurniture count={14} opacity={0.32} speedMultiplier={0.9} />
      <Grain opacity={0.04} />

      <style>{`
        @keyframes rf-blob-drift {
          0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
          33% { transform: translate3d(5vw, -3vh, 0) scale(1.06); }
          66% { transform: translate3d(-4vw, 4vh, 0) scale(0.95); }
        }
        .rf-blob-drift {
          animation-name: rf-blob-drift;
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }
      `}</style>
    </div>
  );
};
