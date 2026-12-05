import React, { useEffect, useRef } from 'react';
import { useMotionMode } from '../stage/MotionMode';
import { routeToCameraKey, WORLD_CAMERA_STATES } from './worldCamera';

export const WorldStill: React.FC<{
  pathname: string;
  isDetecting?: boolean;
}> = ({ pathname, isDetecting = false }) => {
  const { effectiveMode, isSmallScreen, reducedMotion } = useMotionMode();
  const imgRef = useRef<HTMLImageElement | null>(null);

  const key = routeToCameraKey(pathname);
  const cam = WORLD_CAMERA_STATES[key];

  useEffect(() => {
    const el = imgRef.current;
    if (!el || cam.still === 'none') return;

    const targetOpacity = isSmallScreen ? Math.min(0.3, cam.opacity) : cam.opacity;
    const targetScale = reducedMotion || isSmallScreen ? 1.05 : cam.scale;
    const targetRotate = reducedMotion || isSmallScreen ? 0 : cam.rotate;

    if (reducedMotion || effectiveMode === 'off') {
      el.style.left = `${cam.xPct}%`;
      el.style.top = `${cam.yPct}%`;
      el.style.opacity = String(targetOpacity);
      el.style.transform = `translate(-50%, -50%) scale(${targetScale}) rotate(${targetRotate}deg)`;
      return;
    }

    let cancelled = false;
    import('gsap').then(({ default: gsap }) => {
      if (cancelled || !imgRef.current) return;
      gsap.to(imgRef.current, {
        left: `${cam.xPct}%`,
        top: `${cam.yPct}%`,
        scale: targetScale,
        rotation: targetRotate,
        opacity: targetOpacity,
        duration: 0.7,
        ease: 'power2.inOut',
      });
    });

    return () => {
      cancelled = true;
    };
  }, [cam.opacity, cam.rotate, cam.scale, cam.still, cam.xPct, cam.yPct, effectiveMode, isSmallScreen, reducedMotion]);

  if (cam.still === 'none') return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <img
        ref={imgRef}
        src={cam.still}
        alt=""
        className={`absolute w-[125vw] max-w-none h-auto select-none object-cover ${
          isDetecting && effectiveMode === 'full' && !reducedMotion ? 'rf-world-breathe' : ''
        }`}
        style={{
          left: `${cam.xPct}%`,
          top: `${cam.yPct}%`,
          opacity: isSmallScreen ? Math.min(0.3, cam.opacity) : cam.opacity,
          transform: `translate(-50%, -50%) scale(${reducedMotion || isSmallScreen ? 1.05 : cam.scale}) rotate(${
            reducedMotion || isSmallScreen ? 0 : cam.rotate
          }deg)`,
          filter: cam.blurPx > 0 ? `blur(${cam.blurPx}px)` : undefined,
          willChange: 'transform, opacity',
        }}
      />
    </div>
  );
};
