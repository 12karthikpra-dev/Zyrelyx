import type { RoomfitClass } from '../api/types';

export interface ClassMetaItem {
  label: string;
  tag: string;
  colorVar: string;
  lineStyle: 'solid' | 'double' | 'dashed';
}

export const CLASS_META: Record<RoomfitClass, ClassMetaItem> = {
  wall: {
    label: 'Wall',
    tag: 'W',
    colorVar: 'var(--rf-ink)',
    lineStyle: 'solid',
  },
  door: {
    label: 'Door',
    tag: 'D',
    colorVar: 'var(--rf-orange)',
    lineStyle: 'solid',
  },
  window: {
    label: 'Window',
    tag: 'Wn',
    colorVar: 'var(--rf-sea-deep)',
    lineStyle: 'double',
  },
  bed: {
    label: 'Bed',
    tag: 'B',
    colorVar: 'var(--rf-forest)',
    lineStyle: 'solid',
  },
  sofa: {
    label: 'Sofa',
    tag: 'S',
    colorVar: 'var(--rf-leaf)',
    lineStyle: 'solid',
  },
  table: {
    label: 'Table',
    tag: 'T',
    colorVar: 'var(--rf-sun-edge)',
    lineStyle: 'solid',
  },
  chair: {
    label: 'Chair',
    tag: 'C',
    colorVar: 'var(--rf-sea)',
    lineStyle: 'solid',
  },
  wardrobe: {
    label: 'Wardrobe',
    tag: 'Wd',
    colorVar: 'var(--rf-sage)',
    lineStyle: 'dashed',
  },
  desk: {
    label: 'Desk',
    tag: 'Dk',
    colorVar: 'var(--rf-brick)',
    lineStyle: 'solid',
  },
};
