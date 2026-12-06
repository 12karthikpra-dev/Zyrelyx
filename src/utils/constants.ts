import type { OverlaySettings } from '../types/roomfit';

export const STORAGE_KEY = 'roomfit_ai_project_v1';

export const WALL_MARGIN_M = 0.08;
export const ITEM_PROXIMITY_GAP_M = 0.15;
export const DOOR_CLEARANCE_M = 1.0;
export const DOOR_SWING_RADIUS_M = 0.85;
export const WALKWAY_WIDTH_M = 0.9;
export const WINDOW_PROXIMITY_M = 0.65;
export const WINDOW_SPAN_FACTOR = 0.6;
export const TARGET_COVERAGE_RATIO = 0.30;

export const DEFAULT_OVERLAYS: OverlaySettings = {
  walkways: false,
  doorSwing: false,
  clearance: false,
  daylight: false,
  dimensions: false,
};
