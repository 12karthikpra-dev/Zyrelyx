import React, { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../components/HandDrawn';
import { PIXEL_POSES, type PixelPoseName } from './pixelPoses';
import { useScrollVelocity } from './useScrollVelocity';

interface PixelFigureProps {
  velocity: number;
  anchorIndex: number;
  visible?: boolean;
}

// Horizontal & vertical viewport anchors as chapters progress
const ANCHORS: Array<{ xVw: number; yVh: number; pose: PixelPoseName }> = [
  { xVw: 16, yVh: 34, pose: 'standing' },
  { xVw: 58, yVh: 42, pose: 'armRaised' },
  { xVw: 20, yVh: 48, pose: 'standing' },
  { xVw: 46, yVh: 38, pose: 'sitting' },
  { xVw: 76, yVh: 46, pose: 'standing' },
  { xVw: 62, yVh: 40, pose: 'armRaised' },
];

export const PixelFigure: React.FC<PixelFigureProps> = ({
  velocity,
  anchorIndex,
  visible = true,
}) => {
  const reduced = usePrefersReducedMotion();
  const { isScrolling, stretchY, scaleX } = useScrollVelocity(velocity);
  const [walkStep, setWalkStep] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const anchor = ANCHORS[anchorIndex % ANCHORS.length] ?? ANCHORS[0];

  // Cycle walk A <-> walk B every 140ms while scrolling
  useEffect(() => {
    if (reduced || !isScrolling) return;
    const id = window.setInterval(() => {
      setWalkStep((s) => (s === 0 ? 1 : 0));
    }, 140);
    return () => window.clearInterval(id);
  }, [isScrolling, reduced]);

  // Move smoothly between chapter anchors (0.8s power2.inOut)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || reduced) return;
    import('gsap').then(({ default: gsap }) => {
      gsap.to(el, {
        left: `${anchor.xVw}vw`,
        top: `${anchor.yVh}vh`,
        duration: 0.8,
        ease: 'power2.inOut',
      });
    });
  }, [anchor.xVw, anchor.yVh, reduced]);

  const activePose: PixelPoseName = reduced
    ? 'standing'
    : isScrolling
    ? walkStep === 0
      ? 'walkA'
      : 'walkB'
    : anchor.pose;

  const grid = PIXEL_POSES[activePose];
  const blurPx = !reduced && stretchY > 1.12 ? 2 : 0;

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="hidden sm:block fixed z-[1] pointer-events-none select-none"
      style={{
        left: `${anchor.xVw}vw`,
        top: `${anchor.yVh}vh`,
        opacity: visible ? 1 : 0,
        transform: `translate(-50%, -50%) scale(${scaleX.toFixed(3)}, ${stretchY.toFixed(3)})`,
        transition: reduced ? 'none' : 'transform 0.5s cubic-bezier(.2,.8,.2,1), opacity 250ms ease',
        filter: blurPx ? `blur(${blurPx}px)` : undefined,
      }}
    >
      <div className={reduced ? '' : 'rf-pixel-bob'}>
        <svg
          width="110"
          height="176"
          viewBox="0 0 10 16"
          shapeRendering="crispEdges"
          className="w-[82px] h-[132px] lg:w-[110px] lg:h-[176px]"
        >
          {grid.map((row, r) =>
            row.split('').map((cell, c) => {
              if (cell === '.') return null;
              return (
                <rect
                  key={`${r}-${c}`}
                  x={c}
                  y={r}
                  width="1"
                  height="1"
                  fill={cell === '1' ? 'var(--rf-cream)' : 'var(--rf-sage)'}
                  fillOpacity={cell === '1' ? 0.75 : 0.55}
                />
              );
            })
          )}
        </svg>
      </div>
      <style>{`
        @keyframes rf-pixel-bob {
          0%, 100% { transform: translateY(-3px); }
          50% { transform: translateY(3px); }
        }
        .rf-pixel-bob {
          animation: rf-pixel-bob 1.6s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
};
