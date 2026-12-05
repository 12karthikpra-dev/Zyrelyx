import React, { useEffect, useRef } from 'react';
import { useMotionMode } from '../stage/MotionMode';

interface Speck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  isLightMint: boolean;
  ox: number;
  oy: number;
}

/**
 * Single 2D Canvas for Desk Specks + pre-rendered Pixel Drafting Props.
 * Stepped ~30 fps on rAF, DPR capped at 1.5, imageSmoothingEnabled = false.
 * Freezes cleanly while interacting in Editor or when tab is hidden.
 */
export const DeskCanvas: React.FC<{
  ambientLow?: boolean;
}> = ({ ambientLow = false }) => {
  const {
    effectiveMode,
    isInteracting,
    isSmallScreen,
    specksBoost,
    degradeStage,
  } = useMotionMode();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: -9999, y: -9999 });
  const boostRef = useRef(specksBoost);
  boostRef.current = specksBoost;

  const interactingRef = useRef(isInteracting);
  interactingRef.current = isInteracting;

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      pointerRef.current.x = e.clientX;
      pointerRef.current.y = e.clientY;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (effectiveMode !== 'full') {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const css = getComputedStyle(document.documentElement);
    const mintHex = css.getPropertyValue('--rf-sea-light').trim() || 'white';
    const whiteHex = css.getPropertyValue('--rf-white').trim() || 'white';
    const inkHex = css.getPropertyValue('--rf-ink').trim() || 'black';
    const creamHex = css.getPropertyValue('--rf-cream').trim() || 'ivory';

    // Pre-render 3 tiny pixel architectural props onto an offscreen sprite sheet
    const sprite = document.createElement('canvas');
    sprite.width = 48;
    sprite.height = 16;
    const sctx = sprite.getContext('2d');
    if (sctx) {
      sctx.imageSmoothingEnabled = false;
      // Prop 0: tiny pixel stool/chair (16x16)
      sctx.fillStyle = inkHex;
      sctx.fillRect(4, 3, 8, 9);
      sctx.fillStyle = creamHex;
      sctx.fillRect(5, 4, 6, 4);
      sctx.fillRect(5, 9, 2, 3);
      sctx.fillRect(9, 9, 2, 3);
      // Prop 1: tiny pixel desk square (16x16)
      sctx.fillStyle = inkHex;
      sctx.fillRect(19, 4, 10, 8);
      sctx.fillStyle = mintHex;
      sctx.fillRect(20, 5, 8, 6);
      // Prop 2: tiny pixel ruler L-square (16x16)
      sctx.fillStyle = inkHex;
      sctx.fillRect(35, 3, 2, 10);
      sctx.fillRect(35, 11, 8, 2);
    }

    const baseCount = isSmallScreen ? 18 : 40;
    const count =
      (ambientLow || degradeStage >= 2 ? Math.floor(baseCount / 2) : baseCount);

    let width = window.innerWidth;
    let height = window.innerHeight;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };
    resize();
    window.addEventListener('resize', resize);

    const specks: Speck[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: -(6 + Math.random() * 8), // up-left drift
      vy: -(6 + Math.random() * 8),
      size: 2 + Math.floor(Math.random() * 5),
      alpha: 0.35 + Math.random() * 0.2,
      phase: i * 0.7,
      isLightMint: i % 2 === 0,
      ox: 0,
      oy: 0,
    }));

    const showProps = !isSmallScreen && degradeStage === 0 && !ambientLow;
    const propsState = [
      { x: width * 0.14, y: height * 0.78, vy: -4, idx: 0 },
      { x: width * 0.86, y: height * 0.34, vy: -3.5, idx: 1 },
      { x: width * 0.78, y: height * 0.84, vy: -4.5, idx: 2 },
    ];

    let raf = 0;
    let lastDraw = performance.now();
    const frameInterval = 1000 / 30; // 30 fps cap

    const draw = (now: number) => {
      raf = window.requestAnimationFrame(draw);
      if (document.hidden || interactingRef.current) {
        lastDraw = now;
        return;
      }
      const elapsed = now - lastDraw;
      if (elapsed < frameInterval) return;
      lastDraw = now - (elapsed % frameInterval);

      const dt = Math.min(0.08, elapsed / 1000);
      const speedMul = (ambientLow ? 0.5 : 1) * boostRef.current;

      ctx.clearRect(0, 0, width, height);

      // Draw drifting specks with pointer push (radius 90px, max 24px)
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;

      for (const s of specks) {
        const wobble = Math.sin(now * 0.0014 + s.phase) * 4;
        s.x += (s.vx * speedMul + wobble) * dt;
        s.y += s.vy * speedMul * dt;

        if (s.x < -12) s.x = width + 10;
        if (s.y < -12) s.y = height + 10;

        // Cursor push repulsion
        const dx = s.x - px;
        const dy = s.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.1 && dist < 90) {
          const force = ((90 - dist) / 90) * 24;
          s.ox += ((dx / dist) * force - s.ox) * 0.25;
          s.oy += ((dy / dist) * force - s.oy) * 0.25;
        } else {
          // ~600ms ease-back
          s.ox *= 0.88;
          s.oy *= 0.88;
        }

        ctx.globalAlpha = s.alpha;
        ctx.fillStyle = s.isLightMint ? mintHex : whiteHex;
        ctx.fillRect(Math.round(s.x + s.ox), Math.round(s.y + s.oy), s.size, s.size);
      }

      // Draw subtle offscreen-cached pixel drafting props (3 max on desktop)
      if (showProps) {
        ctx.globalAlpha = 0.28;
        for (const p of propsState) {
          p.y += p.vy * dt * speedMul;
          if (p.y < -20) p.y = height + 20;
          ctx.drawImage(sprite, p.idx * 16, 0, 16, 16, Math.round(p.x), Math.round(p.y), 16, 16);
        }
      }
      ctx.globalAlpha = 1;
    };

    raf = window.requestAnimationFrame(draw);
    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(raf);
    };
  }, [ambientLow, degradeStage, effectiveMode, isSmallScreen]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
};
