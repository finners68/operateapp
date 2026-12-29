/* Live tour: which tour is on, which day each step falls on, and what is happening now. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function load(events, now){
  class FakeDate extends Date {
    constructor(...args){ if(args.length) super(...args); else super(FakeDate.now()); }
    static now(){ return now ? new Date(now).getTime() : Date.now(); }
  }
  const sb = {
    window: { addEventListener() {} },
    document: { addEventListener() {}, getElementById() { return null; } },
    localStorage: { getItem() { return null; }, setItem() {} },
    navigator: {}, console, setTimeout, clearTimeout, Date: FakeDate, PASS_FILE_ACCEPT: '',
    cityQ: q => q,
  };
  vm.createContext(sb);
  for(const f of ['state.js', 'trip.js']) vm.runInContext(readFileSync(join(root, 'js', f), 'utf8'), sb, { filename: f });
  sb.__events = events;
  vm.runInContext("store = { settings: { homeAirport: 'LHR' }, events: __events, trips: [] }", sb);
  return sb;
}
const show = o => ({ kind: 'show', status: 'confirmed', city: 'X', flights: [], drivers: [], ...o });
const lateShow = o => show({ id: 's', date: '2026-06-10', setTime: '23:30', endTime: '01:00', venue: 'Club', ...o });
const tour = () => [
  show({ id: 'last', date: '2026-06-10', city: 'Lisbon', setTime: '23:00', endTime: '00:30', flights: [
    { id: 'f1', from: 'LHR', to: 'LIS', dep: '2026-06-10 09:00', arr: '2026-06-10 11:45' },
    { id: 'f2', from: 'LIS', to: 'LHR', dep: '2026-06-11 11:25', arr: '2026-06-11 14:10' },
  ] }),
  show({ id: 'paris', date: '2026-06-25', city: 'Paris', flights: [{ id: 'f3', from: 'LHR', to: 'CDG', dep: '2026-06-25 09:00' }] }),
];

test('a tour stays live through the journey home, then ends', () => {
  assert.equal(load(tour(), '2026-06-11T09:00').currentRun()?.key, 'last');
  assert.equal(load(tour(), '2026-06-12T09:00').currentRun(), null);
  const sb = load(tour(), '2026-06-11T09:00');
  assert.equal(sb.runs()[0].end, '2026-06-10', 'the dates shown for the tour do not change');
});

test('the last night stays live past midnight, but not the whole next day', () => {
  const one = [lateShow()];
  assert.equal(load(one, '2026-06-11T00:20').currentRun()?.key, 's');
  assert.equal(load(one, '2026-06-11T10:00').currentRun(), null);
});

test('a morning airport car goes on the day of the flight it meets', () => {
  const car = date => ({ id: 'c', from: 'Hotel', to: 'Airport', time: '07:30', date });
  const day = (flights, date) => {
    const sb = load([lateShow({ flights, drivers: [car(date)] })]);
    return sb.runTimeline(sb.runs()[0]).find(r => r.id === 'shdrv_c').trueDate;
  };
  const today = [{ id: 'f', from: 'BER', to: 'BCN', dep: '2026-06-10 09:45', arr: '2026-06-10 12:20' }];
  const tomorrow = [{ id: 'f', from: 'BCN', to: 'IBZ', dep: '2026-06-11 09:45', arr: '2026-06-11 10:50' }];
  assert.equal(day(today, '2026-06-10'), '2026-06-10');
  assert.equal(day(today, '2026-06-11'), '2026-06-10', 'a day guessed wrongly when it was saved is corrected');
  assert.equal(day(tomorrow, '2026-06-10'), '2026-06-11');
  assert.equal(day([], '2026-06-10'), '2026-06-11', 'with no flight the morning after is still assumed');
  assert.equal(day([...today, ...tomorrow], '2026-06-10'), '2026-06-11', 'a flight each morning leaves the usual guess');
});

test('a dated morning flight stays on its own day in the show timeline', () => {
  const e = lateShow({ flights: [{ id: 'f', from: 'BER', to: 'BCN', dep: '2026-06-10 09:45' }] });
  assert.equal(load([e]).showDayTimeline(e).find(r => r.kind === 'flight').trueDate, '2026-06-10');
});

test('hotel check-in follows the journey there and comes before leaving again', () => {
  const order = (flightAt, cars) => {
    const e = lateShow({
      hotel: { name: 'Inn', checkin: '2026-06-10' },
      flights: [{ id: 'f', from: 'LHR', to: 'BCN', dep: '2026-06-10 ' + flightAt }],
      drivers: cars.map(([time, from, to], i) => ({ id: 'c' + i, time, from, to, date: '2026-06-10' })),
    });
    const sb = load([e]);
    const label = r => r.kind === 'stay' || r.kind === 'hotel' ? 'hotel' : r.time;
    const run = sb.runTimeline(sb.runs()[0]).map(label);
    assert.deepEqual(run, sb.showDayTimeline(e).map(label), 'both timelines agree');
    return run.join(' ');
  };
  assert.equal(order('09:45', [['12:50', 'Airport', 'Hotel'], ['17:00', 'Hotel', 'Venue']]), '09:45 12:50 hotel 17:00 23:30');
  assert.equal(order('16:00', [['18:30', 'Airport', 'Hotel'], ['22:30', 'Hotel', 'Venue']]), '16:00 18:30 hotel 22:30 23:30');
  assert.equal(order('09:00', [['11:30', 'Airport', 'Hotel'], ['14:00', 'Hotel', 'Venue']]), '09:00 11:30 hotel 14:00 23:30');
  assert.equal(order('16:00', []), '16:00 hotel 23:30');
});

test('after midnight the set is what is on now, then the car back is next', () => {
  const events = [lateShow({ drivers: [{ id: 'c', from: 'Venue', to: 'Hotel', time: '01:30', date: '2026-06-11' }] })];
  const live = now => { const sb = load(events, now); return sb.runTimelineLiveState(sb.runs()[0]); };
  assert.equal(live('2026-06-10T23:45').activeId, 'set_s');
  assert.equal(live('2026-06-11T00:10').activeId, 'set_s');
  assert.equal(live('2026-06-11T01:10').activeId, 'shdrv_c');
});

test('a flight step offers each saved boarding pass', () => {
  const sb = load([lateShow({ flights: [{ id: 'f', from: 'LHR', to: 'BCN', dep: '2026-06-10 09:45', passes: [], passengers: [
    { id: 'p1', name: 'Ann <b>', passes: [{ id: 'one' }] }, { id: 'p2', name: 'Bo', passes: [{ id: 'two' }] },
  ] }] })]);
  const step = sb.runTimeline(sb.runs()[0]).find(r => r.id === 'shflt_f');
  assert.deepEqual(Array.from(step.ref.passes, p => p.id), ['one', 'two']);
  const html = sb.stepPills(step);
  assert.match(html, /openPassByRef\('s','one','f'\)/);
  assert.match(html, /openPassByRef\('s','two','f'\)/);
  assert.match(html, /Ann &lt;b&gt;/);
});
