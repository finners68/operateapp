import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReadiness, findIssues, missingText, upcomingDeadlines } from '../src/show/readiness.ts';

const input = (show = {}, rest = {}) => ({
  show: { id: 's1', date: '2026-12-24', ...show },
  flights: [], drivers: [], travelLegs: [], groundLegs: [], stayLegs: [], ...rest,
});
const full = () => input({
  venue: 'Test Hall', venueAddr: '1 Sample Street', arrival: '16:00', setTime: '21:00', endTime: '22:30',
  hotel: { name: 'Sample Hotel', checkin: '2026-12-24', checkout: '2026-12-25' },
  advance: { soundcheck: '17:30', stage: 'Main', curfew: '23:00' },
  checklist: [{ id: 'c', label: 'x', done: true }],
}, {
  flights: [{ id: 'f', from: 'LHR', to: 'LBA', dep: '2026-12-24 10:20', arr: '2026-12-24 11:25' }],
  drivers: [{ id: 'd', from: 'Airport', to: 'Hotel', time: '12:00', name: 'Sample Driver' }],
});
const area = (r, key) => r.areas.find((a) => a.key === key);
const issueText = (i) => findIssues(i).map((x) => x.text);

test('a complete show is fully ready with no conflicts', () => {
  const r = buildReadiness(full());
  assert.equal(r.percent, 100);
  assert.deepEqual(r.issues, []);
});

test('an empty show lists everything outstanding', () => {
  const r = buildReadiness(input());
  assert.equal(r.ready, 0);
  assert.equal(r.total, 6);
  assert.equal(missingText(area(r, 'venue')), 'Add venue, address, arrival time and set time');
});

test('areas that are not needed leave the total', () => {
  const r = buildReadiness(input({ noAccommodation: true }, { checks: { ground: 'na' } }));
  assert.equal(r.total, 4);
  assert.equal(area(r, 'stay').state, 'na');
  assert.equal(r.areas.at(-1).state, 'na', 'not needed goes last');
});

test('manual confirmation clears missing items but never hides a conflict', () => {
  const i = full();
  i.show.checklist = [];
  i.show.advance.soundcheck = '15:00';
  i.checks = { prep: 'confirmed' };
  const r = buildReadiness(i);
  assert.equal(area(r, 'prep').state, 'ready');
  assert.deepEqual(r.issues.map((x) => x.text), ['Sound check is before venue arrival']);
});

test('transport to be arranged at the time counts as ready', () => {
  assert.equal(area(buildReadiness(input({}, { drivers: [{ id: 'd', noGround: true }] })), 'ground').state, 'ready');
});

test('travel that clashes with the show is flagged', () => {
  const i = full();
  i.flights[0].arr = '2026-12-24 21:30';
  assert.ok(issueText(i).includes('LHR → LBA arrives after the set starts'));
  assert.ok(issueText(i).includes('Airport → Hotel pickup is before LHR → LBA arrives'));
  i.flights[0].fstatus = 'Cancelled';
  assert.deepEqual(issueText(i), ['LHR → LBA is cancelled']);
});

test('people travelling separately are not a conflict, a missed connection is', () => {
  const a = { id: 'a', from: 'LHR', to: 'AMS', dep: '2026-12-24 08:00', arr: '2026-12-24 10:00' };
  assert.deepEqual(issueText(input({}, { flights: [a, { id: 'b', from: 'MAN', to: 'LBA', dep: '2026-12-24 09:00', arr: '2026-12-24 10:00' }] })), []);
  assert.deepEqual(issueText(input({}, { flights: [a, { id: 'b', from: 'AMS', to: 'LBA', dep: '2026-12-24 09:30', arr: '2026-12-24 11:00' }] })), ['AMS → LBA leaves before LHR → AMS arrives']);
});

test('sets after midnight are compared on the right day', () => {
  const late = { arrival: '23:30', setTime: '01:00', endTime: '02:30', advance: { curfew: '03:00' } };
  assert.deepEqual(issueText(input(late)), []);
  assert.deepEqual(issueText(input({ setTime: '23:00', endTime: '00:30', advance: { curfew: '00:00' } })), ['The set runs past curfew']);
});

test('deadlines are upcoming reminders and deadline steps, soonest first', () => {
  const now = new Date('2026-12-22T12:00').getTime();
  const rows = upcomingDeadlines({ id: 's1', date: '2026-12-24', timeline: [{ id: 't', title: 'Guest list deadline', time: '12:00' }, { id: 'u', title: 'Lunch', time: '13:00' }] },
    [{ id: 'r', showId: 's1', at: now + 1000, label: 'Call venue' }, { id: 'old', showId: 's1', at: now - 1 }, { id: 'x', showId: 's2', at: now + 5 }], now);
  assert.deepEqual(rows.map((r) => r.label), ['Call venue', 'Guest list deadline']);
});

test('readiness loads from the server, and an older server never wipes local answers', async () => {
  const vm = await import('node:vm');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../js/db-v2-compose.js', import.meta.url), 'utf8');
  const box = vm.createContext({ V2_SHOW_STATUS_TO_STORE: {}, store: { events: [{ id: 's1', readiness: { prep: 'na' }, advancingState: 'completed' }] } });
  vm.runInContext(`${src}\n;this.display = showDisplay;`, box);
  const plain = (row) => { const d = box.display(row); return JSON.parse(JSON.stringify([d.readiness, d.advancingState])); };
  assert.deepEqual(plain({ id: 's1' }), [{ prep: 'na' }, 'completed']);
  assert.deepEqual(plain({ id: 's1', readiness: { checks: { stay: 'confirmed' }, advancing: 'in_progress' } }), [{ stay: 'confirmed' }, 'in_progress']);
});
