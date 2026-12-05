export type WorldScreenKey =
  | 'home'
  | 'upload'
  | 'review'
  | 'layouts'
  | 'editor'
  | 'export'
  | 'lab';

export interface WorldCameraState {
  still: 'none' | '/world/world-wide.webp' | '/world/world-house.webp' | '/world/world-room.webp';
  scale: number;
  rotate: number;
  xPct: number;
  yPct: number;
  opacity: number;
  blurPx: number;
}

export const WORLD_CAMERA_STATES: Record<WorldScreenKey, WorldCameraState> = {
  home: {
    still: 'none',
    scale: 1,
    rotate: 0,
    xPct: 50,
    yPct: 50,
    opacity: 0,
    blurPx: 0,
  },
  upload: {
    still: '/world/world-wide.webp',
    scale: 1.2,
    rotate: 0,
    xPct: 72,
    yPct: 70,
    opacity: 0.55,
    blurPx: 0,
  },
  review: {
    still: '/world/world-house.webp',
    scale: 1.3,
    rotate: -6,
    xPct: 30,
    yPct: 60,
    opacity: 0.5,
    blurPx: 0,
  },
  layouts: {
    still: '/world/world-room.webp',
    scale: 1.4,
    rotate: 4,
    xPct: 62,
    yPct: 55,
    opacity: 0.45,
    blurPx: 0,
  },
  editor: {
    still: '/world/world-room.webp',
    scale: 1.6,
    rotate: 0,
    xPct: 50,
    yPct: 50,
    opacity: 0.15,
    blurPx: 6,
  },
  export: {
    still: '/world/world-wide.webp',
    scale: 1.1,
    rotate: 8,
    xPct: 35,
    yPct: 75,
    opacity: 0.6,
    blurPx: 0,
  },
  lab: {
    still: 'none',
    scale: 1,
    rotate: 0,
    xPct: 50,
    yPct: 50,
    opacity: 0,
    blurPx: 0,
  },
};

export function routeToCameraKey(pathname: string): WorldScreenKey {
  if (pathname.startsWith('/lab')) return 'lab';
  if (pathname === '/app' || pathname === '/app/') return 'home';
  if (pathname === '/app/new') return 'upload';
  if (pathname.endsWith('/review')) return 'review';
  if (pathname.endsWith('/layouts')) return 'layouts';
  if (pathname.endsWith('/editor')) return 'editor';
  if (pathname.endsWith('/export')) return 'export';
  return 'home';
}
