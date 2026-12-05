import React, { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from './HandDrawn';

export type FurnitureKind =
  | 'sofa'
  | 'chair'
  | 'table'
  | 'bed'
  | 'desk'
  | 'shelf'
  | 'plant'
  | 'lamp';

interface FurnitureBody {
  kind: FurnitureKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  scale: number;
  alpha: number;
  phase: number;
  ox: number;
  oy: number;
  colorIndex: number;
}

const KINDS: FurnitureKind[] = [
  'sofa',
  'chair',
  'table',
  'bed',
  'desk',
  'shelf',
  'plant',
  'lamp',
];

function drawFurnitureSprite(
  ctx: CanvasRenderingContext2D,
  kind: FurnitureKind,
  fill: string,
  accent: string,
  ink: string,
) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.2;

  switch (kind) {
    case 'sofa': {
      // 3-seat sofa top-down: back cushion, armrests, 3 seat cushions
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(-28, -13, 56, 26, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(-24, -10, 48, 7, 2);
      ctx.fill();
      ctx.stroke();

      // Cushion seams
      ctx.beginPath();
      ctx.moveTo(-8, -3);
      ctx.lineTo(-8, 12);
      ctx.moveTo(8, -3);
      ctx.lineTo(8, 12);
      ctx.stroke();
      break;
    }

    case 'chair': {
      // Lounge armchair with curved back & seat
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(-14, -14, 28, 28, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(-10, -11, 20, 7, 3);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'table': {
      // Round dining/coffee table with subtle grain cross
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bed': {
      // Double bed with two pillows and turned-down quilt
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(-20, -24, 40, 48, 4);
      ctx.fill();
      ctx.stroke();

      // Pillows
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(-16, -20, 14, 9, 2);
      ctx.roundRect(2, -20, 14, 9, 2);
      ctx.fill();
      ctx.stroke();

      // Quilt fold line
      ctx.beginPath();
      ctx.moveTo(-20, -4);
      ctx.lineTo(20, -4);
      ctx.stroke();
      break;
    }

    case 'desk': {
      // Drafting desk + small chair + sheet corner
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(-24, -12, 48, 24, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.rect(-10, -7, 18, 12);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'shelf': {
      // Bookshelf / cabinet top-down with divider ticks
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(-24, -8, 48, 16, 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-12, -8);
      ctx.lineTo(-12, 8);
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 8);
      ctx.moveTo(12, -8);
      ctx.lineTo(12, 8);
      ctx.stroke();
      break;
    }

    case 'plant': {
      // Potted plant with leaf star
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fill;
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 9, Math.sin(a) * 9, 6, 3.2, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'lamp': {
      // Floor lamp shade + inner bulb ring
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
}

export interface FloatingFurnitureProps {
  count?: number;
  opacity?: number;
  speedMultiplier?: number;
  paused?: boolean;
  className?: string;
}

/**
 * Shared 30 fps 2D Canvas rendering hand-drawn/Abeto furniture pieces
 * drifting and rotating gently in random motion with subtle pointer repulsion.
 */
export const FloatingFurniture: React.FC<FloatingFurnitureProps> = ({
  count = 16,
  opacity = 0.36,
  speedMultiplier = 1,
  paused = false,
  className = '',
}) => {
  const reduced = usePrefersReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: -9999, y: -9999 });
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const speedRef = useRef(speedMultiplier);
  speedRef.current = speedMultiplier;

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
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const css = getComputedStyle(document.documentElement);
    const tok = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    const fills = [
      tok('--rf-cream', 'ivory'),
      tok('--rf-sea-light', 'mintcream'),
      tok('--rf-sun', 'gold'),
      tok('--rf-orange', 'coral'),
      tok('--rf-leaf', 'seagreen'),
    ];
    const accents = [
      tok('--rf-sun', 'gold'),
      tok('--rf-orange', 'coral'),
      tok('--rf-cream', 'ivory'),
      tok('--rf-forest', 'darkgreen'),
      tok('--rf-sea', 'teal'),
    ];
    const ink = tok('--rf-ink', 'black');

    // Pre-render one offscreen sprite tile (72x72) per (kind, palette pair)
    const SPRITE_SIZE = 76;
    const sprites: HTMLCanvasElement[] = [];
    for (let i = 0; i < KINDS.length; i++) {
      const sp = document.createElement('canvas');
      sp.width = SPRITE_SIZE;
      sp.height = SPRITE_SIZE;
      const sctx = sp.getContext('2d');
      if (sctx) {
        sctx.translate(SPRITE_SIZE / 2, SPRITE_SIZE / 2);
        drawFurnitureSprite(
          sctx,
          KINDS[i],
          fills[i % fills.length],
          accents[i % accents.length],
          ink,
        );
      }
      sprites.push(sp);
    }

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
    };
    resize();
    window.addEventListener('resize', resize);

    const bodies: FurnitureBody[] = Array.from({ length: count }, (_, idx) => {
      const heading = Math.random() * Math.PI * 2;
      const speed = 10 + Math.random() * 14;
      return {
        kind: KINDS[idx % KINDS.length],
        x: Math.random() * width,
        y: Math.random() * height,
        vx: Math.cos(heading) * speed,
        vy: Math.sin(heading) * speed,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 0.28,
        scale: 0.72 + Math.random() * 0.45,
        alpha: opacity * (0.72 + Math.random() * 0.35),
        phase: Math.random() * Math.PI * 2,
        ox: 0,
        oy: 0,
        colorIndex: idx % KINDS.length,
      };
    });

    const renderFrame = (dt: number, now: number) => {
      ctx.clearRect(0, 0, width, height);
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;
      const spMul = speedRef.current;

      for (const b of bodies) {
        if (!reduced && !pausedRef.current) {
          // Gentle random organic wander
          const wander = Math.sin(now * 0.0007 + b.phase) * 5;
          b.x += (b.vx * spMul + wander) * dt;
          b.y += (b.vy * spMul + Math.cos(now * 0.0006 + b.phase) * 4) * dt;
          b.angle += b.vAngle * spMul * dt;

          // Wrap smoothly around viewport edges
          if (b.x < -55) b.x = width + 55;
          if (b.x > width + 55) b.x = -55;
          if (b.y < -55) b.y = height + 55;
          if (b.y > height + 55) b.y = -55;

          // Subtle pointer repulsion
          const dx = b.x - px;
          const dy = b.y - py;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.1 && dist < 110) {
            const push = ((110 - dist) / 110) * 26;
            b.ox += ((dx / dist) * push - b.ox) * 0.2;
            b.oy += ((dy / dist) * push - b.oy) * 0.2;
          } else {
            b.ox *= 0.9;
            b.oy *= 0.9;
          }
        }

        const sprite = sprites[b.colorIndex];
        ctx.save();
        ctx.globalAlpha = b.alpha;
        ctx.translate(b.x + b.ox, b.y + b.oy);
        ctx.rotate(b.angle);
        ctx.scale(b.scale, b.scale);
        ctx.drawImage(sprite, -SPRITE_SIZE / 2, -SPRITE_SIZE / 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    };

    // Draw one clean static frame for reduced-motion
    if (reduced) {
      renderFrame(0, performance.now());
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    let raf = 0;
    let lastDraw = performance.now();
    const interval = 1000 / 30; // 30 fps

    const loop = (now: number) => {
      raf = window.requestAnimationFrame(loop);
      if (document.hidden || pausedRef.current) {
        lastDraw = now;
        return;
      }
      const elapsed = now - lastDraw;
      if (elapsed < interval) return;
      lastDraw = now - (elapsed % interval);
      renderFrame(Math.min(0.08, elapsed / 1000), now);
    };

    raf = window.requestAnimationFrame(loop);
    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(raf);
    };
  }, [count, opacity, reduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 ${className}`}
    />
  );
};
