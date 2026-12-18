import { resolveMovementId } from '../data/movements';
import type { DesignMovement, MovementId, ThemeIntensity } from '../types/roomfit';

export interface MovementPersonality {
  radiusSm: string;
  radiusMd: string;
  radiusLg: string;
  hairline: string;
  lineStyle: 'solid' | 'dashed' | 'double';
}

const PERSONALITIES: Record<MovementId, MovementPersonality> = {
  renaissance: { radiusSm: '3px', radiusMd: '5px', radiusLg: '9px', hairline: '2px', lineStyle: 'double' },
  baroque: { radiusSm: '4px', radiusMd: '8px', radiusLg: '12px', hairline: '2px', lineStyle: 'double' },
  rococo: { radiusSm: '8px', radiusMd: '14px', radiusLg: '18px', hairline: '2px', lineStyle: 'solid' },
  neoclassicism: { radiusSm: '2px', radiusMd: '4px', radiusLg: '6px', hairline: '2px', lineStyle: 'double' },
  victorian: { radiusSm: '2px', radiusMd: '4px', radiusLg: '6px', hairline: '2px', lineStyle: 'double' },
  'arts-and-crafts': { radiusSm: '3px', radiusMd: '6px', radiusLg: '10px', hairline: '2px', lineStyle: 'solid' },
  'art-nouveau': { radiusSm: '8px', radiusMd: '14px', radiusLg: '18px', hairline: '2px', lineStyle: 'solid' },
  'art-deco': { radiusSm: '0px', radiusMd: '0px', radiusLg: '2px', hairline: '2px', lineStyle: 'double' },
  bauhaus: { radiusSm: '0px', radiusMd: '2px', radiusLg: '2px', hairline: '2px', lineStyle: 'solid' },
  'de-stijl': { radiusSm: '0px', radiusMd: '0px', radiusLg: '0px', hairline: '2px', lineStyle: 'solid' },
  modernism: { radiusSm: '2px', radiusMd: '2px', radiusLg: '4px', hairline: '2px', lineStyle: 'solid' },
  'international-style': { radiusSm: '0px', radiusMd: '2px', radiusLg: '2px', hairline: '2px', lineStyle: 'solid' },
  'scandinavian-modern': { radiusSm: '4px', radiusMd: '8px', radiusLg: '12px', hairline: '2px', lineStyle: 'solid' },
  'mid-century-modern': { radiusSm: '6px', radiusMd: '10px', radiusLg: '14px', hairline: '2px', lineStyle: 'solid' },
  brutalism: { radiusSm: '0px', radiusMd: '1px', radiusLg: '2px', hairline: '2px', lineStyle: 'solid' },
  'pop-art': { radiusSm: '4px', radiusMd: '10px', radiusLg: '16px', hairline: '2px', lineStyle: 'dashed' },
  minimalism: { radiusSm: '0px', radiusMd: '2px', radiusLg: '2px', hairline: '1.5px', lineStyle: 'solid' },
  postmodernism: { radiusSm: '4px', radiusMd: '10px', radiusLg: '16px', hairline: '2px', lineStyle: 'dashed' },
  'memphis-design': { radiusSm: '2px', radiusMd: '8px', radiusLg: '14px', hairline: '2px', lineStyle: 'dashed' },
  contemporary: { radiusSm: '4px', radiusMd: '8px', radiusLg: '14px', hairline: '2px', lineStyle: 'solid' },
  japandi: { radiusSm: '2px', radiusMd: '4px', radiusLg: '6px', hairline: '1.5px', lineStyle: 'solid' },
  industrial: { radiusSm: '0px', radiusMd: '2px', radiusLg: '4px', hairline: '2px', lineStyle: 'solid' },
  bohemian: { radiusSm: '8px', radiusMd: '12px', radiusLg: '16px', hairline: '2px', lineStyle: 'dashed' },
  rustic: { radiusSm: '3px', radiusMd: '6px', radiusLg: '10px', hairline: '2px', lineStyle: 'solid' },
  mediterranean: { radiusSm: '6px', radiusMd: '12px', radiusLg: '16px', hairline: '2px', lineStyle: 'solid' },
  'wabi-sabi': { radiusSm: '4px', radiusMd: '10px', radiusLg: '14px', hairline: '1.5px', lineStyle: 'solid' },
  'indian-contemporary': { radiusSm: '4px', radiusMd: '8px', radiusLg: '12px', hairline: '2px', lineStyle: 'solid' },
  'traditional-indian': { radiusSm: '3px', radiusMd: '6px', radiusLg: '10px', hairline: '2px', lineStyle: 'double' },
  'modern-luxury': { radiusSm: '1px', radiusMd: '3px', radiusLg: '6px', hairline: '2px', lineStyle: 'double' },
  'organic-modern': { radiusSm: '8px', radiusMd: '14px', radiusLg: '20px', hairline: '1.5px', lineStyle: 'solid' },
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = getRelativeLuminance(fgHex);
  const l2 = getRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickAccessibleInk(bgHex: string, preferredHex?: string): string {
  if (preferredHex && getContrastRatio(preferredHex, bgHex) >= 4.5) {
    return preferredHex;
  }
  const dark = '#1F2420';
  const light = '#FFFFFF';
  return getContrastRatio(dark, bgHex) >= getContrastRatio(light, bgHex) ? dark : light;
}

export function getMovementPersonality(movementId: string): MovementPersonality {
  return PERSONALITIES[resolveMovementId(movementId)] ?? PERSONALITIES.contemporary;
}

export function computeThemeVars(
  movement: DesignMovement,
  intensity: ThemeIntensity
): Record<string, string> {
  // Never override --rf-ink, --rf-sun, or --rf-sea.
  if (intensity === 'off' || movement.id === 'contemporary') {
    return {
      '--rf-bg': '#F3F7EC',
      '--rf-bg-alt': '#EBF2E2',
      '--rf-surface': '#FFFFFF',
      '--rf-paper-grid': '#D9E6D6',
      '--rf-accent': '#366347',
      '--rf-accent-soft': '#B1DFCB',
      '--rf-accent-ink': '#FFFFFF',
      '--rf-radius-sm': '4px',
      '--rf-radius-md': '8px',
      '--rf-radius-lg': '14px',
      '--rf-hairline': '2px',
      '--rf-line-style': 'solid',
    };
  }

  const p = getMovementPersonality(movement.id);
  const accent = movement.palette.accent;
  const accentInk = pickAccessibleInk(accent);

  if (intensity === 'subtle') {
    return {
      '--rf-bg': '#F3F7EC',
      '--rf-bg-alt': '#EBF2E2',
      '--rf-surface': '#FFFFFF',
      '--rf-paper-grid': '#D9E6D6',
      '--rf-accent': accent,
      '--rf-accent-soft': movement.palette.accentSoft,
      '--rf-accent-ink': accentInk,
      '--rf-radius-sm': p.radiusSm,
      '--rf-radius-md': p.radiusMd,
      '--rf-radius-lg': p.radiusLg,
      '--rf-hairline': p.hairline,
      '--rf-line-style': p.lineStyle,
    };
  }

  // Full intensity: studio layouts/export can tint surface/paper while keeping ink legible
  return {
    '--rf-bg': movement.palette.bg,
    '--rf-bg-alt': movement.palette.wall,
    '--rf-surface': movement.palette.surface,
    '--rf-paper-grid': movement.palette.wallShade,
    '--rf-accent': accent,
    '--rf-accent-soft': movement.palette.accentSoft,
    '--rf-accent-ink': accentInk,
    '--rf-radius-sm': p.radiusSm,
    '--rf-radius-md': p.radiusMd,
    '--rf-radius-lg': p.radiusLg,
    '--rf-hairline': p.hairline,
    '--rf-line-style': p.lineStyle,
  };
}
