import React, { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from './HandDrawn';

interface SpecksProps {
  count?: number;
  opacity?: number;
  speedMultiplier?: number;
  parallax?: boolean;
  className?: string;
}

interface Particle {
  x: number;
  y: number;
  size: number;
  vy: number;
  phase: number;
  amp: number;
  alpha: number;
  isLightMint: boolean;
}

export const Specks: React.FC<SpecksProps> = ({
  count = 75,
  opacity = 1,
  speedMultiplier = 1,
  parallax = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const speedRef = useRef(speedMultiplier);
  speedRef.current = speedMultiplier;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = (canvas.width = canvas.offsetWidth || window.innerWidth);
    let h = (canvas.height = canvas.offsetHeight || window.innerHeight);

    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      size: 2 + Math.random() * 4,
      vy: 6 + Math.random() * 8,
      phase: Math.random() * Math.PI * 2,
      amp: 0.3 + Math.random() * 0.6,
      alpha: 0.35 + Math.random() * 0.2,
      isLightMint: Math.random() > 0.4,
    }));

    let ptrX = 0;
    let ptrY = 0;
    const onMove = (e: PointerEvent) => {
      if (!parallax) return;
      ptrX = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * 8;
      ptrY = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * 8;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const onResize = () => {
      if (!canvas) return;
      w = canvas.width = canvas.offsetWidth || window.innerWidth;
      h = canvas.height = canvas.offsetHeight || window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const styles = getComputedStyle(document.documentElement);
    const mintColor = styles.getPropertyValue('--rf-sea-light').trim() || 'rgb(177, 223, 203)';
    const whiteColor = styles.getPropertyValue('--rf-white').trim() || 'rgb(255, 255, 255)';

    const drawStatic = () => {
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        ctx.globalAlpha = p.alpha * opacity;
        ctx.fillStyle = p.isLightMint ? mintColor : whiteColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (reduced) {
      drawStatic();
      return () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('resize', onResize);
      };
    }

    let animId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.y -= p.vy * dt * speedRef.current;
        p.phase += dt * 1.4;
        if (p.y < -10) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        const px = p.x + Math.sin(p.phase) * p.amp * 8 + ptrX;
        const py = p.y + ptrY;

        ctx.globalAlpha = p.alpha * opacity;
        ctx.fillStyle = p.isLightMint ? mintColor : whiteColor;
        ctx.beginPath();
        ctx.arc(px, py, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
    };
  }, [count, opacity, parallax, reduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full ${className}`}
    />
  );
};
