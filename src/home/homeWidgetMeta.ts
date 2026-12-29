import { defaultSizeForWidget } from './homeWidgetGrid.js';
import { gridFromOrder } from './widgetOrder.js';
import type { HomeWidgetGridItem, HomeWidgetId } from '../types/homeWidgets.js';
import type { HomeWidgetMetaEntry } from '../types/window-bridge.js';

const FALLBACK_LAYOUT: HomeWidgetId[] = ['nextShow', 'todaySchedule', 'upcomingTravel', 'accommodation'];

function widgetMetaMap(): Record<string, HomeWidgetMetaEntry> {
  return (typeof window !== 'undefined' && window.HOME_WIDGET_META) || {};
}

export function homeWidgetMeta(id: HomeWidgetId): HomeWidgetMetaEntry {
  const m = widgetMetaMap()[id];
  return m || { title: id, desc: '', essential: false };
}

export function readHomeWidgetLayout(): HomeWidgetId[] {
  const fn = typeof window !== 'undefined' ? window.getHomeWidgetLayout : null;
  return typeof fn === 'function' ? fn().slice() : FALLBACK_LAYOUT.slice();
}

export function readHomeWidgetGrid(): HomeWidgetGridItem[] {
  const fn = typeof window !== 'undefined' ? window.getHomeWidgetGrid : null;
  if (typeof fn === 'function') return fn().slice();
  return gridFromOrder(readHomeWidgetLayout().map((id) => ({ id, size: defaultSizeForWidget(id) })));
}

export function writeHomeWidgetLayout(layout: HomeWidgetId[]): void {
  const fn = typeof window !== 'undefined' ? window.setHomeWidgetLayout : null;
  if (typeof fn === 'function') fn(layout);
}

export function writeHomeWidgetGrid(grid: HomeWidgetGridItem[], cols?: number): void {
  const fn = typeof window !== 'undefined' ? window.setHomeWidgetGrid : null;
  if (typeof fn === 'function') fn(grid, cols);
}

export function resetHomeWidgetLayout(): void {
  const fn = typeof window !== 'undefined' ? window.resetHomeWidgetLayout : null;
  if (typeof fn === 'function') fn();
}

export function availableHomeWidgets(widgets: { id: HomeWidgetId }[]): string[] {
  const have = new Set(widgets.map((w) => w.id));
  return Object.keys(widgetMetaMap()).filter((id: any) => !have.has(id));
}

/** Widget types you can swap in for `currentId` (not already on the home row). */
export function swapOptionsForWidget(
  widgets: { id: HomeWidgetId }[],
  currentId: HomeWidgetId,
): string[] {
  const have = new Set(widgets.map((w) => w.id));
  return Object.keys(widgetMetaMap()).filter((id: any) => id !== currentId && !have.has(id));
}
