import { useEffect } from 'react';
import { useMotionMode } from '../stage/MotionMode';

/**
 * Orchestrates Noomo-style GSAP core reveals (zero ScrollTrigger) inside any active stage view:
 *  - [data-reveal="line"]    : Masked headline rise (0.6s power4.out, 60ms stagger)
 *  - [data-reveal="clip"]    : Sheet clip-path expand inset(38% 0 0 0) -> inset(0), 500ms
 *  - [data-reveal="hairline"]: scaleX 0 -> 1, 500ms
 *  - [data-reveal="row"]     : 40ms staggered row/card rise
 */
export function useStageReveals(
  containerRef: React.RefObject<HTMLElement | null>,
  triggerKey: string,
) {
  const { effectiveMode, reducedMotion } = useMotionMode();

  useEffect(() => {
    const root = containerRef.current;
    if (!root || reducedMotion || effectiveMode === 'off') return;

    let cancelled = false;
    let ctxRevert: (() => void) | null = null;

    import('gsap').then(({ default: gsap }) => {
      if (cancelled) return;
      const ctx = gsap.context(() => {
        const lines = root.querySelectorAll('[data-reveal="line"]');
        if (lines.length) {
          gsap.fromTo(
            lines,
            { yPercent: 110, opacity: 0.01 },
            {
              yPercent: 0,
              opacity: 1,
              duration: 0.6,
              ease: 'power4.out',
              stagger: 0.06,
              clearProps: 'transform,opacity',
            },
          );
        }

        const clips = root.querySelectorAll('[data-reveal="clip"]');
        if (clips.length) {
          gsap.fromTo(
            clips,
            { clipPath: 'inset(38% 0% 0% 0%)', opacity: 0.4 },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              opacity: 1,
              duration: 0.5,
              ease: 'power2.out',
              stagger: 0.08,
              clearProps: 'clipPath,opacity',
            },
          );
        }

        const hairlines = root.querySelectorAll('[data-reveal="hairline"]');
        if (hairlines.length) {
          gsap.fromTo(
            hairlines,
            { scaleX: 0, transformOrigin: 'left center' },
            {
              scaleX: 1,
              duration: 0.5,
              ease: 'power2.out',
              clearProps: 'transform',
            },
          );
        }

        const rows = root.querySelectorAll('[data-reveal="row"]');
        if (rows.length) {
          gsap.fromTo(
            rows,
            { y: 12, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.35,
              ease: 'power3.out',
              stagger: 0.04,
              clearProps: 'transform,opacity',
            },
          );
        }
      }, root);

      ctxRevert = () => ctx.revert();
    });

    return () => {
      cancelled = true;
      ctxRevert?.();
    };
  }, [containerRef, effectiveMode, reducedMotion, triggerKey]);
}
