import React, { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '../../components/HandDrawn';

export type PixelGuidePose = 'idle' | 'scan' | 'think' | 'happy' | 'shrug' | 'wave';

export interface PixelGuideProps {
  pose?: PixelGuidePose;
  size?: number;
  caption?: string;
  className?: string;
}

/**
 * Tiny drafting surveyor sprite in the RoomFit world palette.
 * Renders crisp SVG pixel rectangles matching Abeto / RoomFit colors.
 */
export const PixelGuide: React.FC<PixelGuideProps> = ({
  pose = 'idle',
  size = 56,
  caption,
  className = '',
}) => {
  const reduced = usePrefersReducedMotion();
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const periodMs = pose === 'scan' ? 280 : pose === 'wave' ? 340 : 620;
    const id = window.setInterval(() => {
      setFrame((f) => (f + 1) % 2);
    }, periodMs);
    return () => window.clearInterval(id);
  }, [pose, reduced]);

  const bobY = !reduced && frame === 1 && (pose === 'idle' || pose === 'happy') ? -1 : 0;
  const armWaveY = !reduced && pose === 'wave' && frame === 1 ? -3 : 0;
  const scanOffsetX = !reduced && pose === 'scan' ? (frame === 0 ? -1 : 1) : 0;

  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 20 20"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Ground shadow */}
        <rect x="4" y="18" width="12" height="1" fill="var(--rf-sage)" opacity="0.6" />

        <g transform={`translate(0, ${bobY})`}>
          {/* Surveyor hard-hat / drafting visor in sun gold */}
          <rect x="6" y="2" width="8" height="2" fill="var(--rf-ink)" />
          <rect x="7" y="3" width="6" height="2" fill="var(--rf-sun)" />
          <rect x="5" y="4" width="10" height="1" fill="var(--rf-sun-edge)" />
          <rect x="5" y="5" width="10" height="1" fill="var(--rf-ink)" />

          {/* Head */}
          <rect x="6" y="6" width="8" height="5" fill="var(--rf-cream)" />
          <rect x="5" y="6" width="1" height="5" fill="var(--rf-ink)" />
          <rect x="14" y="6" width="1" height="5" fill="var(--rf-ink)" />

          {/* Eyes / expression by pose */}
          {pose === 'happy' ? (
            <>
              <rect x="7" y="8" width="2" height="1" fill="var(--rf-ink)" />
              <rect x="11" y="8" width="2" height="1" fill="var(--rf-ink)" />
              <rect x="8" y="9" width="4" height="1" fill="var(--rf-forest)" />
            </>
          ) : pose === 'shrug' ? (
            <>
              <rect x="7" y="7" width="2" height="2" fill="var(--rf-ink)" />
              <rect x="11" y="7" width="2" height="2" fill="var(--rf-ink)" />
              <rect x="8" y="10" width="4" height="1" fill="var(--rf-brick)" />
            </>
          ) : (
            <>
              <rect x="7" y="7" width="2" height="2" fill="var(--rf-ink)" />
              <rect x="11" y="7" width="2" height="2" fill="var(--rf-ink)" />
              <rect x="9" y="9" width="2" height="1" fill="var(--rf-sage)" />
            </>
          )}

          {/* Overalls / drafting tunic in forest & sea */}
          <rect x="6" y="11" width="8" height="5" fill="var(--rf-forest)" />
          <rect x="5" y="11" width="1" height="5" fill="var(--rf-ink)" />
          <rect x="14" y="11" width="1" height="5" fill="var(--rf-ink)" />
          <rect x="8" y="12" width="4" height="3" fill="var(--rf-sea)" />

          {/* Left arm */}
          {pose === 'shrug' ? (
            <rect x="3" y="9" width="2" height="3" fill="var(--rf-cream)" stroke="var(--rf-ink)" strokeWidth="0.4" />
          ) : (
            <rect x="3" y="11" width="2" height="4" fill="var(--rf-forest)" />
          )}

          {/* Right arm + prop */}
          {pose === 'wave' ? (
            <g transform={`translate(0, ${armWaveY})`}>
              <rect x="15" y="8" width="2" height="4" fill="var(--rf-cream)" />
              <rect x="15" y="7" width="2" height="1" fill="var(--rf-ink)" />
            </g>
          ) : pose === 'scan' ? (
            <g transform={`translate(${scanOffsetX}, 0)`}>
              {/* T-square / scanner beam */}
              <rect x="15" y="9" width="3" height="2" fill="var(--rf-sun)" />
              <rect x="16" y="6" width="2" height="6" fill="var(--rf-sea)" opacity="0.85" />
            </g>
          ) : pose === 'think' ? (
            <>
              <rect x="15" y="10" width="2" height="3" fill="var(--rf-cream)" />
              {/* Floating question dot */}
              <rect x="16" y="2" width="2" height="2" fill="var(--rf-orange)" />
              <rect x="16" y="5" width="2" height="1" fill="var(--rf-ink)" />
            </>
          ) : pose === 'shrug' ? (
            <rect x="15" y="9" width="2" height="3" fill="var(--rf-cream)" stroke="var(--rf-ink)" strokeWidth="0.4" />
          ) : (
            /* Carrying rolled blueprint */
            <>
              <rect x="15" y="11" width="2" height="4" fill="var(--rf-forest)" />
              <rect x="16" y="9" width="2" height="5" fill="var(--rf-white)" />
              <rect x="16" y="9" width="2" height="1" fill="var(--rf-sea-deep)" />
            </>
          )}

          {/* Boots */}
          <rect x="6" y="16" width="3" height="2" fill="var(--rf-ink)" />
          <rect x="11" y="16" width="3" height="2" fill="var(--rf-ink)" />
        </g>
      </svg>

      {caption && (
        <div className="rf-app-card px-3 py-1.5 text-[12px] font-mono text-app-line">
          {caption}
        </div>
      )}
    </div>
  );
};
