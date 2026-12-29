import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

/* The app imports its own .ts files by their built .js names. */
registerHooks({
  resolve(spec, ctx, next){
    try{ return next(spec, ctx); }
    catch(e){ if(spec.startsWith('.') && spec.endsWith('.js')) return next(spec.replace(/\.js$/, '.ts'), ctx); throw e; }
  },
});
const O = await import('../src/home/widgetOrder.ts');

const SIZES = {
  nextShow: ['small', 'medium', 'large'], todaySchedule: ['medium', 'large'], upcomingTravel: ['medium', 'large'],
  accommodation: ['small', 'medium'], upcomingShows: ['medium', 'large'], keyContacts: ['medium', 'large'],
  tasksReminders: ['small', 'medium', 'large'],
};
const ids = (list) => list.map((w) => w.id);
/* Repeatable pseudo-random layouts. */
function layouts(n){
  let seed = 7;
  const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % k; };
  return Array.from({ length: n }, () => {
    const pool = Object.keys(SIZES);
    const out = [];
    for(let i = 1 + rnd(7); i > 0; i--){
      const id = pool.splice(rnd(pool.length), 1)[0];
      out.push({ id, size: SIZES[id][rnd(SIZES[id].length)] });
    }
    return out;
  });
}

test('the order never changes and every row is full, on any screen', () => {
  for(const order of layouts(400)) for(const wide of [true, false]){
    const out = O.fitInOrder(order, wide);
    assert.deepEqual(ids(out), ids(order));
    const rows = new Map();
    out.forEach((w, i) => {
      assert.ok(i === 0 || w.row >= out[i - 1].row, 'rows run down the page');
      assert.equal(w.size, order[i].size, 'the chosen size is kept');
      rows.set(w.row, (rows.get(w.row) || 0) + w.share);
    });
    for(const total of rows.values()) assert.ok(Math.abs(total - 1) < 1e-9);
  }
});

test('saving and loading keeps the order and sizes', () => {
  for(const order of layouts(400)) assert.deepEqual(O.orderFromGrid(O.gridFromOrder(order)), order);
});

test('layouts saved by the old grid load in reading order', () => {
  const order = O.orderFromGrid([
    { id: 'accommodation', x: 6, y: 3, w: 6, h: 3, size: 'medium' },
    { id: 'todaySchedule', x: 6, y: 0, w: 6, h: 3, size: 'medium' },
    { id: 'upcomingTravel', x: 0, y: 3, w: 6, h: 3, size: 'medium' },
    { id: 'nextShow', x: 0, y: 0, w: 6, h: 3 },
  ]);
  assert.deepEqual(ids(order), ['nextShow', 'todaySchedule', 'upcomingTravel', 'accommodation']);
  assert.equal(order[0].size, 'medium');
});

test('on a phone only small widgets share a row', () => {
  const out = O.fitInOrder([
    { id: 'nextShow', size: 'small' }, { id: 'accommodation', size: 'small' },
    { id: 'upcomingTravel', size: 'medium' }, { id: 'tasksReminders', size: 'small' },
  ], false);
  assert.deepEqual(out.map((w) => [w.row, w.share, w.shown]), [
    [0, .5, 'small'], [0, .5, 'small'], [1, 1, 'medium'], [2, 1, 'medium'],
  ]);
});

test('moving, resizing and swapping leave everyone else in order', () => {
  const order = ['nextShow', 'todaySchedule', 'upcomingTravel', 'accommodation'].map((id) => ({ id, size: 'medium' }));
  assert.deepEqual(ids(O.moveInOrder(order, 'accommodation', 0)), ['accommodation', 'nextShow', 'todaySchedule', 'upcomingTravel']);
  assert.deepEqual(ids(O.moveInOrder(order, 'nextShow', 2)), ['todaySchedule', 'upcomingTravel', 'nextShow', 'accommodation']);
  assert.equal(O.moveInOrder(order, 'nextShow', 0), order, 'already there');
  assert.deepEqual(ids(O.resizeInOrder(order, 'nextShow', 'large')), ids(order));
  assert.deepEqual(ids(O.swapInOrder(order, 'todaySchedule', 'keyContacts')), ['nextShow', 'keyContacts', 'upcomingTravel', 'accommodation']);
  assert.equal(O.swapInOrder(order, 'todaySchedule', 'nextShow'), order);
});

test('dragging follows the pointer and settles, wherever it is held', () => {
  for(const order of layouts(60)) for(const wide of [true, false]){
    const space = { wide, width: wide ? 1180 : 340, gap: 16, heights: Object.fromEntries(order.map((w, i) => [w.id, 150 + (i * 97) % 260])) };
    const { id } = order[0];
    for(let x = 0; x <= space.width; x += space.width / 7) for(let y = 0; y < 1600; y += 110){
      const next = O.orderAtPointer(order, id, x, y, space);
      assert.equal(O.orderAtPointer(next, id, x, y, space), next, 'holding still never moves it again');
      assert.deepEqual(ids(next).filter((w) => w !== id), ids(order).slice(1), 'the others keep their order');
    }
  }
  const four = ['nextShow', 'todaySchedule', 'upcomingTravel', 'accommodation'].map((id) => ({ id, size: 'medium' }));
  const space = { wide: true, width: 1016, gap: 16, heights: Object.fromEntries(four.map((w) => [w.id, 200])) };
  assert.deepEqual(ids(O.orderAtPointer(four, 'accommodation', 250, 100, space)), ['accommodation', 'nextShow', 'todaySchedule', 'upcomingTravel']);
  assert.deepEqual(ids(O.orderAtPointer(four, 'nextShow', 750, 100, space)), ['todaySchedule', 'nextShow', 'upcomingTravel', 'accommodation']);
  assert.deepEqual(ids(O.orderAtPointer(four, 'nextShow', 750, 900, space)), ['todaySchedule', 'upcomingTravel', 'accommodation', 'nextShow']);
});
