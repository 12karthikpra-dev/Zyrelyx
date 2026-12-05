import React, { useEffect, useRef } from 'react';
import { useMotionMode } from '../stage/MotionMode';

interface BlobSpec {
  id: string;
  sizeVw: number;
  baseX: string;
  baseY: string;
  colorToken: string;
  alpha: number;
  depthPx: number;
  phase: number;
  speedMul: number;
}

const DESK_BLOBS: BlobSpec[] = [
  { id: 'b1', sizeVw: 66, baseX: '12%', baseY: '18%', colorToken: '--rf-sea-light', alpha: 0.45, depthPx: 18, phase: 0.2, speedMul: 0.14 },
  { id: 'b2', sizeVw: 58, baseX: '84%', baseY: '24%', colorToken: '--rf-cream', alpha: 0.35, depthPx: 14, phase: 1.7, speedMul: 0.11 },
  { id: 'b3', sizeVw: 54, baseX: '24%', baseY: '82%', colorToken: '--rf-cream', alpha: 0.35, depthPx: 20, phase: 3.1, speedMul: 0.12 },
  { id: 'b4', sizeVw: 46, baseX: '72%', baseY: '76%', colorToken: '--rf-sun', alpha: 0.16, depthPx: 12, phase: 4.4, speedMul: 0.16 },
  { id: 'b5', sizeVw: 50, baseX: '50%', baseY: '12%', colorToken: '--rf-orange', alpha: 0.12, depthPx: 8, phase: 2.3, speedMul: 0.10 },
  { id: 'b6', sizeVw: 62, baseX: '92%', baseY: '86%', colorToken: '--rf-forest', alpha: 0.10, depthPx: 22, phase: 5.1, speedMul: 0.09 },
];

const LAB_AURORA: BlobSpec[] = [
  { id: 'l1', sizeVw: 62, baseX: '18%', baseY: '22%', colorToken: '--rf-forest', alpha: 0.18, depthPx: 14, phase: 0.4, speedMul: 0.09 },
  { id: 'l2', sizeVw: 56, baseX: '78%', baseY: '28%', colorToken: '--rf-sea', alpha: 0.13, depthPx: 12, phase: 2.1, speedMul: 0.11 },
  { id: 'l3', sizeVw: 48, baseX: '32%', baseY: '80%', colorToken: '--rf-sun', alpha: 0.12, depthPx: 10, phase: 3.9, speedMul: 0.10 },
  { id: 'l4', sizeVw: 58, baseX: '82%', baseY: '82%', colorToken: '--rf-sea-deep', alpha: 0.16, depthPx: 16, phase: 5.0, speedMul: 0.08 },
];

export const BlobField: React.FC<{
  tone?: 'studio' | 'lab';
  ambientLow?: boolean;
}> = ({ tone = 'studio', ambientLow = false }) => {
  const { effectiveMode, isInteracting, isSmallScreen, degradeStage } = useMotionMode();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerTarget = useRef({ x: 0, y: 0 });
  const pointerCurrent = useRef({ x: 0, y: 0 });

  const sourceList = tone === 'lab' ? LAB_AURORA : DESK_BLOBS;
  const maxCount =
    tone === 'lab'
      ? 4
      : isSmallScreen || degradeStage >= 3
      ? 3
      : 6;
  const visibleBlobs = sourceList.slice(0, maxCount);

  useEffect(() => {
    if (effectiveMode === 'off' || isSmallScreen) return;
    const onMove = (e: MouseEvent) => {
      pointerTarget.current.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerTarget.current.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [effectiveMode, isSmallScreen]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const nodes = Array.from(el.children) as HTMLElement[];
    if (effectiveMode === 'off') {
      nodes.forEach((n) => {
        n.style.transform = 'translate3d(-50%, -50%, 0) scale(1)';
      });
      return;
    }

    const speedFactor =
      (effectiveMode === 'calm' ? 0.5 : 1) * (ambientLow ? 0.4 : 1);

    let raf = 0;
    const start = performance.now();

    const tick = (now: number) => {
      if (!isInteracting && !document.hidden) {
        const t = ((now - start) / 1000) * speedFactor;
        pointerCurrent.current.x += (pointerTarget.current.x - pointerCurrent.current.x) * 0.08;
        pointerCurrent.current.y += (pointerTarget.current.y - pointerCurrent.current.y) * 0.08;

        for (let i = 0; i < nodes.length; i++) {
          const spec = visibleBlobs[i];
          const node = nodes[i];
          if (!spec || !node) continue;

          const driftX = Math.sin(t * spec.speedMul + spec.phase) * 7.5; // vw
          const driftY = Math.cos(t * spec.speedMul * 0.85 + spec.phase) * 5.5; // vh
          const scale = 1 + Math.sin(t * spec.speedMul * 1.3 + spec.phase) * 0.06;
          const parX = -pointerCurrent.current.x * spec.depthPx;
          const parY = -pointerCurrent.current.y * spec.depthPx;

          node.style.transform = `translate3d(calc(-50% + ${driftX.toFixed(2)}vw + ${parX.toFixed(1)}px), calc(-50% + ${driftY.toFixed(2)}vh + ${parY.toFixed(1)}px), 0) scale(${scale.toFixed(3)})`;
        }
      }
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [ambientLow, effectiveMode, isInteracting, visibleBlobs]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {visibleBlobs.map((b) => (
        <div
          key={b.id}
          className="rf-blob-anim absolute rounded-full"
          style={{
            left: b.baseX,
            top: b.baseY,
            width: `${b.sizeVw}vw`,
            height: `${b.sizeVw}vw`,
            background: `radial-gradient(circle, color-mix(in srgb, var(${b.colorToken}) ${Math.round(
              b.alpha * 100,
            )}%, transparent) 0%, transparent 70%)`,
            transform: 'translate3d(-50%, -50%, 0)',
            willChange: 'transform',
          }}
        />
      ))}
    </div>
  );
};
