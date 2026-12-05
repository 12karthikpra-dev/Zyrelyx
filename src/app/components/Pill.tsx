import React from 'react';
import type { RoomfitClass } from '../../api/types';
import { CLASS_META } from '../classMeta';

export type PillVariant = 'good' | 'warn' | 'bad' | 'info' | 'neutral' | 'sun';

export interface PillProps {
  variant?: PillVariant;
  classTag?: RoomfitClass;
  tone?: 'studio' | 'lab';
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

const VARIANT_STYLES: Record<PillVariant, { bg: string; fg: string; border: string }> = {
  good: {
    bg: 'color-mix(in srgb, var(--rf-forest) 16%, color-mix(in srgb, var(--rf-white) 58%, transparent))',
    fg: 'var(--rf-forest)',
    border: 'color-mix(in srgb, var(--rf-forest) 70%, transparent)',
  },
  warn: {
    bg: 'color-mix(in srgb, var(--rf-orange) 22%, color-mix(in srgb, var(--rf-white) 58%, transparent))',
    fg: 'var(--rf-ink)',
    border: 'color-mix(in srgb, var(--rf-orange) 75%, transparent)',
  },
  bad: {
    bg: 'color-mix(in srgb, var(--rf-brick) 16%, color-mix(in srgb, var(--rf-white) 58%, transparent))',
    fg: 'var(--rf-brick)',
    border: 'color-mix(in srgb, var(--rf-brick) 75%, transparent)',
  },
  info: {
    bg: 'color-mix(in srgb, var(--rf-sea-light) 48%, color-mix(in srgb, var(--rf-white) 48%, transparent))',
    fg: 'var(--rf-ink)',
    border: 'color-mix(in srgb, var(--rf-sea-deep) 65%, transparent)',
  },
  sun: {
    bg: 'color-mix(in srgb, var(--rf-sun) 85%, transparent)',
    fg: 'var(--rf-ink)',
    border: 'color-mix(in srgb, var(--rf-ink) 75%, transparent)',
  },
  neutral: {
    bg: 'color-mix(in srgb, var(--rf-cream) 65%, transparent)',
    fg: 'var(--rf-ink)',
    border: 'color-mix(in srgb, var(--rf-ink) 45%, transparent)',
  },
};

const LAB_VARIANT_STYLES: Record<PillVariant, { bg: string; fg: string; border: string }> = {
  good: {
    bg: 'color-mix(in srgb, var(--rf-leaf) 20%, var(--rf-lab-panel))',
    fg: 'var(--rf-sea-light)',
    border: 'var(--rf-leaf)',
  },
  warn: {
    bg: 'color-mix(in srgb, var(--rf-orange) 22%, var(--rf-lab-panel))',
    fg: 'var(--rf-sun)',
    border: 'var(--rf-orange)',
  },
  bad: {
    bg: 'color-mix(in srgb, var(--rf-brick) 24%, var(--rf-lab-panel))',
    fg: 'var(--rf-lab-text)',
    border: 'var(--rf-brick)',
  },
  info: {
    bg: 'color-mix(in srgb, var(--rf-sea) 18%, var(--rf-lab-panel))',
    fg: 'var(--rf-sea)',
    border: 'var(--rf-sea-deep)',
  },
  sun: {
    bg: 'var(--rf-sun)',
    fg: 'var(--rf-ink)',
    border: 'var(--rf-sun-edge)',
  },
  neutral: {
    bg: 'var(--rf-lab-bg)',
    fg: 'var(--rf-lab-text)',
    border: 'var(--rf-lab-line)',
  },
};

export const Pill: React.FC<PillProps> = ({
  variant = 'neutral',
  classTag,
  tone = 'studio',
  dot = false,
  children,
  className = '',
}) => {
  if (classTag) {
    const meta = CLASS_META[classTag];
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] border-[1.5px] font-mono text-[11px] font-medium leading-tight max-w-full ${className}`}
        style={{
          backgroundColor: `color-mix(in srgb, ${meta.colorVar} 18%, var(--rf-app-sheet))`,
          borderColor: meta.colorVar,
          color: 'var(--rf-ink)',
        }}
      >
        <span
          aria-hidden="true"
          className="inline-flex items-center justify-center px-1 rounded-[2px] text-[10px] font-bold text-rf-white"
          style={{ backgroundColor: meta.colorVar }}
        >
          {meta.tag}
        </span>
        <span>{children}</span>
      </span>
    );
  }

  const palette = tone === 'lab' ? LAB_VARIANT_STYLES[variant] : VARIANT_STYLES[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] border-[1.5px] font-mono text-[11px] font-medium leading-tight max-w-full ${className}`}
      style={{
        backgroundColor: palette.bg,
        color: palette.fg,
        borderColor: palette.border,
      }}
    >
      {dot && (
        <span
          aria-hidden="true"
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: palette.border }}
        />
      )}
      {children}
    </span>
  );
};
