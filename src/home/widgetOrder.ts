/**
 * Home widgets: the user's order is the one fixed thing, and the fit follows it.
 *
 * Widgets fill rows in order, left to right. A row takes widgets until the next
 * one does not fit, then its widgets stretch to share the full width, so there
 * are never holes. Nothing here looks at show data: the same order and sizes
 * always give the same page.
 */
import type { HomeWidgetGridItem, HomeWidgetId, WidgetSize } from '../types/homeWidgets.js';
import {
  HOME_GRID_BASE_COLS, defaultSizeForWidget, dimensionsForWidget, normalizeWidgetSize, widgetSizeOptions,
} from './homeWidgetGrid.js';

export interface OrderedWidget { id: HomeWidgetId; size: WidgetSize }

export interface FittedWidget extends OrderedWidget {
  /** Row number from the top. */
  row: number;
  /** How many widgets share the row. */
  inRow: number;
  /** Part of the row's width this one takes, 0 to 1. */
  share: number;
  /** The size whose content suits the space it ended up with. */
  shown: WidgetSize;
}

const FULL = HOME_GRID_BASE_COLS;

/** Saved layouts hold positions: read them as you would a page. */
export function orderFromGrid(grid: Partial<HomeWidgetGridItem>[] | null | undefined): OrderedWidget[] {
  return (grid || [])
    .filter((g) => !!g?.id)
    .slice()
    .sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0))
    .map((g) => ({ id: g.id as HomeWidgetId, size: normalizeWidgetSize(g.id as HomeWidgetId, g.size, g.w, g.h) }));
}

/** On a narrow screen only Small widgets share a row, two at a time. */
function unitsFor(w: OrderedWidget, wide: boolean): number {
  if (!wide) return w.size === 'small' ? FULL / 2 : FULL;
  return Math.min(FULL, dimensionsForWidget(w.id, w.size).w);
}

function shownSize(w: OrderedWidget, units: number, inRow: number, wide: boolean): WidgetSize {
  const opts = widgetSizeOptions(w.id);
  if (w.size === 'small' && (wide ? units >= 5 : inRow === 1) && opts.includes('medium')) return 'medium';
  if (w.size === 'medium' && wide && units === FULL && opts.includes('large')
    && dimensionsForWidget(w.id, 'large').w === FULL) return 'large';
  return w.size;
}

export function fitInOrder(order: OrderedWidget[], wide: boolean): FittedWidget[] {
  const rows: OrderedWidget[][] = [];
  let used = FULL;
  order.forEach((w) => {
    const units = unitsFor(w, wide);
    if (!rows.length || used + units > FULL) { rows.push([]); used = 0; }
    rows[rows.length - 1].push(w);
    used += units;
  });
  return rows.flatMap((row, i) => {
    const total = row.reduce((n, w) => n + unitsFor(w, wide), 0);
    return row.map((w) => {
      const share = unitsFor(w, wide) / total;
      return { ...w, row: i, inRow: row.length, share, shown: shownSize(w, share * FULL, row.length, wide) };
    });
  });
}

/** Positions to save. Reading them back with `orderFromGrid` gives the same order. */
export function gridFromOrder(order: OrderedWidget[]): HomeWidgetGridItem[] {
  let row = -1;
  let x = 0;
  let y = 0;
  let rowH = 0;
  return fitInOrder(order, true).map((f) => {
    const { w, h } = dimensionsForWidget(f.id, f.size);
    if (f.row !== row) { row = f.row; y += rowH; x = 0; rowH = 0; }
    const item = { id: f.id, x, y, w, h, size: f.size };
    x += w;
    rowH = Math.max(rowH, h);
    return item;
  });
}

/** Put `id` at place `index`; everything else keeps its order. */
export function moveInOrder(order: OrderedWidget[], id: HomeWidgetId, index: number): OrderedWidget[] {
  const from = order.findIndex((w) => w.id === id);
  if (from < 0 || from === index) return order;
  const next = order.filter((w) => w.id !== id);
  next.splice(index, 0, order[from]);
  return next;
}

export function resizeInOrder(order: OrderedWidget[], id: HomeWidgetId, size: WidgetSize): OrderedWidget[] {
  return order.map((w) => (w.id === id ? { ...w, size: normalizeWidgetSize(id, size) } : w));
}

/** A different widget takes the same place in the order. */
export function swapInOrder(order: OrderedWidget[], oldId: HomeWidgetId, newId: HomeWidgetId): OrderedWidget[] {
  if (order.some((w) => w.id === newId)) return order;
  return order.map((w) => (w.id === oldId ? { id: newId, size: defaultSizeForWidget(newId) } : w));
}

export function addToOrder(order: OrderedWidget[], id: HomeWidgetId): OrderedWidget[] {
  return order.some((w) => w.id === id) ? order : [...order, { id, size: defaultSizeForWidget(id) }];
}

export interface DragSpace {
  wide: boolean;
  /** Width of the whole widget area, and the space between widgets. */
  width: number;
  gap: number;
  /** Each widget's own height, measured when the drag began. */
  heights: Record<HomeWidgetId, number>;
}

/**
 * The order for a widget held at (x, y) in the widget area. It tries every place
 * the widget could go and takes the one that would put it closest to the pointer.
 * That depends on the pointer alone, not on where things have just shifted to,
 * so widgets cannot flicker between two places.
 */
export function orderAtPointer(order: OrderedWidget[], id: HomeWidgetId, x: number, y: number, space: DragSpace): OrderedWidget[] {
  const distance = (next: OrderedWidget[]) => {
    const fitted = fitInOrder(next, space.wide);
    const me = fitted.find((f) => f.id === id);
    if (!me) return Number.POSITIVE_INFINITY;
    const heightOf = (row: number) => Math.max(...fitted.filter((f) => f.row === row).map((f) => space.heights[f.id] || 0));
    let top = 0;
    for (let r = 0; r < me.row; r += 1) top += heightOf(r) + space.gap;
    const usable = space.width - (me.inRow - 1) * space.gap;
    const before = fitted.slice(0, fitted.indexOf(me)).filter((f) => f.row === me.row);
    const left = before.reduce((n, f) => n + f.share * usable + space.gap, 0);
    return Math.hypot(x - (left + (me.share * usable) / 2), y - (top + heightOf(me.row) / 2));
  };
  let best = order;
  /* A new place has to be clearly closer, so a trembling hand changes nothing. */
  let bestAt = distance(order) - 8;
  order.forEach((_, i) => {
    const next = moveInOrder(order, id, i);
    if (next === order) return;
    const at = distance(next);
    if (at < bestAt) { best = next; bestAt = at; }
  });
  return best;
}
