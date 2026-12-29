/** Home widget sizes on 12 columns (widgetOrder.ts places them): Large = 12; two Medium (6+6) = Large width; three Small (2+2+2) = one Medium width; Small height = half Medium. */

import type {
  HomeWidgetId,
  WidgetDensity,
  WidgetSize,
} from '../types/homeWidgets.js';

export const HOME_GRID_BASE_COLS = 12;

export const WIDGET_SIZE_PRESETS: Record<WidgetSize, { w: number; h: number }> = {
  small: { w: 2, h: 2 },
  medium: { w: 6, h: 4 },
  large: { w: 12, h: 4 },
};

/** Per-widget footprints — height matches typical content (not one tall box for all). */
export const WIDGET_SIZE_PRESETS_BY_WIDGET: Partial<
  Record<HomeWidgetId, Partial<Record<WidgetSize, { w: number; h: number }>>>
> = {
  nextShow: {
    small: { w: 2, h: 2 },
    medium: { w: 6, h: 3 },
    large: { w: 12, h: 3 },
  },
  upcomingTravel: {
    medium: { w: 6, h: 3 },
    large: { w: 12, h: 4 },
  },
  accommodation: {
    small: { w: 2, h: 2 },
    medium: { w: 6, h: 3 },
  },
  upcomingShows: {
    medium: { w: 6, h: 4 },
    large: { w: 12, h: 4 },
  },
  keyContacts: {
    medium: { w: 6, h: 3 },
    large: { w: 6, h: 5 },
  },
  tasksReminders: {
    small: { w: 2, h: 2 },
    medium: { w: 6, h: 4 },
    large: { w: 12, h: 4 },
  },
  todaySchedule: {
    medium: { w: 6, h: 4 },
    large: {
      w: WIDGET_SIZE_PRESETS.medium.w,
      h: WIDGET_SIZE_PRESETS.medium.h * 2,
    },
  },
};

/** Which preset sizes each widget may use (per product spec). */
export const WIDGET_SIZE_OPTIONS: Record<string, WidgetSize[]> = {
  nextShow: ['small', 'medium', 'large'],
  todaySchedule: ['medium', 'large'],
  upcomingTravel: ['medium', 'large'],
  accommodation: ['small', 'medium'],
  upcomingShows: ['medium', 'large'],
  keyContacts: ['medium', 'large'],
  tasksReminders: ['small', 'medium', 'large'],
};

export function colsForViewportWidth(px: number): number {
  if (px >= 1024) return 12;
  if (px >= 640) return 8;
  return 4;
}

export function widgetSizeOptions(id: HomeWidgetId): WidgetSize[] {
  const fromWin = typeof window !== 'undefined' ? window.WIDGET_SIZE_OPTIONS?.[id] : undefined;
  const opts = fromWin || WIDGET_SIZE_OPTIONS[id] || (['medium'] as WidgetSize[]);
  return opts.slice();
}

export function defaultSizeForWidget(id: HomeWidgetId): WidgetSize {
  const opts = widgetSizeOptions(id);
  if (id === 'todaySchedule' && opts.includes('large')) return 'large';
  return opts.includes('medium') ? 'medium' : opts[0];
}

function inferSizeFromDims(id: HomeWidgetId, w?: number, h?: number): WidgetSize {
  const opts = widgetSizeOptions(id);
  let best: WidgetSize = defaultSizeForWidget(id);
  let bestD = Number.POSITIVE_INFINITY;
  opts.forEach((key) => {
    const p = dimensionsForWidget(id, key);
    const d = Math.abs(p.w - (w || 0)) + Math.abs(p.h - (h || 0));
    if (d < bestD) {
      bestD = d;
      best = key;
    }
  });
  return best;
}

export function normalizeWidgetSize(
  id: HomeWidgetId,
  size: WidgetSize | null | undefined,
  w?: number,
  h?: number,
): WidgetSize {
  const opts = widgetSizeOptions(id);
  let s = size;
  if (!s || !opts.includes(s)) s = inferSizeFromDims(id, w, h);
  if (!opts.includes(s)) s = defaultSizeForWidget(id);
  return s;
}

export function dimensionsForWidget(
  id: HomeWidgetId,
  size?: WidgetSize | null,
): { w: number; h: number; size: WidgetSize } {
  const s = normalizeWidgetSize(id, size);
  const preset =
    WIDGET_SIZE_PRESETS_BY_WIDGET[id]?.[s] || WIDGET_SIZE_PRESETS[s] || WIDGET_SIZE_PRESETS.medium;
  return { w: preset.w, h: preset.h, size: s };
}

export function sizeToDensity(size?: WidgetSize | string): WidgetDensity {
  if (size === 'small') return 'compact';
  if (size === 'large') return 'expanded';
  return 'default';
}

export function sizeLabel(size?: WidgetSize | string): 'S' | 'M' | 'L' {
  if (size === 'small') return 'S';
  if (size === 'large') return 'L';
  return 'M';
}

export function sizeTitle(size?: WidgetSize | string): 'Small' | 'Medium' | 'Large' {
  if (size === 'small') return 'Small';
  if (size === 'large') return 'Large';
  return 'Medium';
}

export function densityListLimit<T>(density: WidgetDensity, compact: T, def: T, expanded: T): T {
  if (density === 'compact') return compact;
  if (density === 'expanded') return expanded;
  return def;
}

/** Max list rows that fit inside a preset without inner scrolling. */
export function listCapForWidget(widgetId: HomeWidgetId, size?: WidgetSize | string): number {
  const caps: Record<string, Partial<Record<WidgetSize, number>>> = {
    tasksReminders: { small: 3, medium: 5, large: 7 },
    keyContacts: { small: 4, medium: 6, large: 8 },
    todaySchedule: { medium: 5, large: 10 },
    upcomingShows: { medium: 4, large: 6 },
  };
  const byWidget = caps[widgetId];
  const s = (size || 'medium') as WidgetSize;
  if (byWidget && byWidget[s] != null) return byWidget[s] as number;
  if (s === 'small') return 3;
  if (s === 'large') return 7;
  return 5;
}

if (typeof window !== 'undefined') {
  window.WIDGET_SIZE_PRESETS = WIDGET_SIZE_PRESETS;
  window.WIDGET_SIZE_PRESETS_BY_WIDGET = WIDGET_SIZE_PRESETS_BY_WIDGET;
  window.WIDGET_SIZE_OPTIONS = WIDGET_SIZE_OPTIONS;
  window.HOME_WIDGET_GRID_SPECS = undefined;
}