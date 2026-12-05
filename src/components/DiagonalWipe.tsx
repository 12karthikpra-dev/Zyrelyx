import React from 'react';
import { usePrefersReducedMotion } from './HandDrawn';

interface DiagonalWipeProps {
  active: boolean;
  direction?: 'in' | 'out';
  color?: string;
  durationMs?: number;
  className?: string;
}

/**
 * Full-screen clip-path polygon diagonal wipe (~ -12 deg edge).
 * direction="in" rises from bottom-right to cover the viewport.
 * direction="out" wipes away to reveal the underlying page.
 */
export const DiagonalWipe: React.FC<DiagonalWipeProps> = ({
  active,
  direction = 'in',
  color = 'var(--rf-white)',
  durationMs = 700,
  className = '',
}) => {
  const reduced = usePrefersReducedMotion();

  const hiddenClip =
    direction === 'in'
      ? 'polygon(0% 120%, 100% 102%, 100% 130%, 0% 130%)'
      : 'polygon(0% -30%, 100% -30%, 100% -2%, 0% -20%)';
  const fullClip = 'polygon(0% -20%, 100% -20%, 100% 120%, 0% 120%)';

  if (reduced) {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-50 transition-opacity duration-200 ${className}`}
        style={{
          background: color,
          opacity: active ? 1 : 0,
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-50 ${className}`}
      style={{
        background: color,
        clipPath: active ? fullClip : hiddenClip,
        transition: `clip-path ${durationMs}ms var(--rf-ease-inout)`,
      }}
    />
  );
};
