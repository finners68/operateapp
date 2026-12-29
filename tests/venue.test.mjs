import test from 'node:test';
import assert from 'node:assert/strict';

/* Minimal localStorage so the venue store can persist and reload. */
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const v = await import('../src/venue/venueStore.ts');

test('booking moves through the venue stages and persists', () => {
  const aid = v.ensureArtist('Hollow Coves');
  assert.equal(v.ensureArtist('hollow coves'), aid, 'same artist name is not duplicated');
  const date = v.addDays(v.todayStr(), 5);
  const id = v.saveBooking({ artistId: aid, date, fee: 1200 });
  let b = v.bookingById(id);
  assert.equal(b.status, 'enquiry');
  assert.equal(v.needsReply(b), true);
  v.setBookingStatus(id, 'hold');
  v.setBookingStatus(id, 'offer');
  assert.equal(v.needsReply(v.bookingById(id)), true);
  v.setBookingStatus(id, 'confirmed');
  b = v.bookingById(id);
  assert.equal(b.status, 'confirmed');
  assert.equal(v.needsReply(b), false);
  const saved = JSON.parse(localStorage.getItem(v.venueStorageKey()));
  assert.equal(saved.bookings.find((x) => x.id === id).status, 'confirmed');
});

test('free nights ignore cancelled bookings and past dates are not replies', () => {
  const start = v.addDays(v.todayStr(), 200);
  const before = v.freeNights(start, 7);
  assert.equal(before, 7);
  const aid = v.ensureArtist('Vela');
  const id = v.saveBooking({ artistId: aid, date: v.addDays(start, 1), status: 'hold' });
  assert.equal(v.freeNights(start, 7), 6);
  v.setBookingStatus(id, 'cancelled');
  assert.equal(v.freeNights(start, 7), 7, 'a released hold frees the night');
  const past = v.saveBooking({ artistId: aid, date: v.addDays(v.todayStr(), -3), status: 'offer' });
  assert.equal(v.needsReply(v.bookingById(past)), false);
});

test('deleting an artist removes their bookings', () => {
  const aid = v.ensureArtist('Odessa Blue');
  v.saveBooking({ artistId: aid, date: v.addDays(v.todayStr(), 9) });
  v.deleteArtist(aid);
  assert.equal(v.artistById(aid), null);
  assert.equal(v.getVenue().bookings.some((b) => b.artistId === aid), false);
});

test('example data adds rooms, artists and bookings', () => {
  const n = v.getVenue().bookings.length;
  v.loadExampleData();
  const s = v.getVenue();
  assert.equal(s.profile.rooms.length, 2);
  assert.ok(s.bookings.length > n);
  assert.ok(s.bookings.every((b) => v.artistById(b.artistId)), 'every booking has an artist');
});

const night = (over = {}) => v.saveBooking({ artistId: v.ensureArtist('Shared Test'), date: v.addDays(v.todayStr(), 40), status: 'confirmed', ...over });
const get = (id) => v.bookingById(id);
const check = (id, key) => v.checksFor(get(id)).find((c) => c.key === key);
const TIMES = { loadIn: '16:00', soundcheck: '17:00', doors: '19:00', setTime: '21:00', curfew: '23:00' };

test('nothing is logged or waiting on the artist until the show is shared', () => {
  const id = night(TIMES);
  v.saveItem(id, 'venue', 'stays', { name: 'Hotel A' });
  assert.equal(get(id).feed.length, 0);
  assert.deepEqual(v.waitingOn(get(id), 'artist'), []);
  v.shareBooking(id);
  assert.equal(v.unreadFor(get(id), 'artist'), 1);
  assert.equal(v.unreadFor(get(id), 'venue'), 0, 'your own changes are not news to you');
  assert.equal(check(id, 'stay').waitingOn, 'artist');
  assert.equal(check(id, 'transport').waitingOn, 'venue');
});

test('a time change tells the artist and asks them to confirm again', () => {
  const id = night(TIMES);
  v.shareBooking(id);
  v.acknowledge(id, 'times');
  assert.equal(check(id, 'times').state, 'ready');
  v.saveBooking({ ...get(id), notes: 'private thought' });
  assert.equal(check(id, 'times').state, 'ready');
  assert.ok(!get(id).feed.some((f) => f.text.includes('private')), 'notes never reach the feed');
  v.saveBooking({ ...get(id), doors: '19:30' });
  assert.equal(get(id).feed.at(-1).text, 'Doors now 19:30');
  assert.equal(check(id, 'times').waitingOn, 'artist');
});

test('a change request waits on the venue until they edit it or keep it', () => {
  const id = night(TIMES);
  v.shareBooking(id);
  v.acknowledge(id, 'times');
  v.askForChange(id, 'times', 'Doors later?');
  assert.equal(check(id, 'times').waitingOn, 'venue');
  assert.equal(v.unreadFor(get(id), 'venue'), 2);
  v.keepAsIs(id, 'times');
  assert.equal(check(id, 'times').waitingOn, 'artist');
  v.askForChange(id, 'times', 'Please?');
  v.saveBooking({ ...get(id), doors: '20:00' });
  assert.equal(check(id, 'times').waitingOn, 'artist');
  assert.deepEqual(get(id).asks, {});
});

test('rider requests pass back and forth until both sides agree', () => {
  const id = night();
  v.shareBooking(id);
  assert.equal(check(id, 'rider').waitingOn, 'artist');
  v.saveItem(id, 'artist', 'rider', { area: 'Tech', text: 'Two mics', status: 'asked', reply: '' });
  const item = get(id).rider[0].id;
  assert.equal(check(id, 'rider').waitingOn, 'venue');
  v.answerRider(id, 'venue', item, 'alt', 'One mic');
  assert.equal(check(id, 'rider').waitingOn, 'artist');
  v.answerRider(id, 'artist', item, 'yes');
  assert.equal(check(id, 'rider').state, 'ready');
  assert.equal(get(id).rider[0].reply, 'One mic', 'the agreed alternative stays on show');
});

test('messages count as unread for the other side until read', () => {
  const id = night();
  v.shareBooking(id);
  v.markSeen(id, 'artist');
  v.sendMessage(id, 'venue', '  Hello ');
  v.sendMessage(id, 'venue', '   ');
  assert.equal(get(id).feed.at(-1).text, 'Hello');
  assert.equal(v.unreadFor(get(id), 'venue'), 0);
});

test('parts that are not needed leave the count', () => {
  const id = night();
  const { total } = v.progress(get(id));
  v.setNotNeeded(id, 'venue', 'stay', true);
  assert.equal(v.progress(get(id)).total, total - 1);
  assert.equal(check(id, 'stay').waitingOn, null);
});

test('usual venue info reaches every show, and one show can differ', () => {
  const a = night(); const b = night();
  v.shareBooking(a);
  v.acknowledge(a, 'venue');
  const usual = Object.fromEntries(v.INFO_FIELDS.map((f) => [f.key, v.getVenue().profile[f.key]]));
  v.saveInfo(b, { ...usual, parking: 'Street only' });
  v.saveProfile({ parking: 'Rear yard' });
  assert.equal(v.showInfo(get(a), 'parking'), 'Rear yard');
  assert.equal(v.showInfo(get(b), 'parking'), 'Street only');
  assert.equal(get(a).acks.venue, undefined, 'the artist is asked to check it again');
});

test('running order carries past midnight and includes pickups that day', () => {
  const id = night({ doors: '22:00', setTime: '01:30', curfew: '03:00', loadIn: '16:00' });
  v.saveItem(id, 'venue', 'runSheet', { time: '00:15', label: 'Support' });
  v.saveItem(id, 'venue', 'transfers', { date: get(id).date, time: '15:00', from: 'Airport', to: 'Venue' });
  v.saveItem(id, 'venue', 'transfers', { date: v.addDays(get(id).date, 1), time: '10:00', from: 'Hotel', to: 'Airport' });
  assert.deepEqual(v.runningOrder(get(id)).map((i) => i.time), ['15:00', '16:00', '22:00', '00:15', '01:30', '03:00']);
});

test('items can be added, edited and removed; guests count their plus-ones', () => {
  const id = night();
  v.saveItem(id, 'artist', 'guests', { name: 'A', plus: 2, by: 'artist', arrived: false });
  v.saveItem(id, 'venue', 'guests', { name: 'B', plus: 0, by: 'venue', arrived: false });
  assert.equal(v.guestCount(get(id)), 4);
  const [a] = get(id).guests;
  v.toggleArrived(id, a.id);
  assert.equal(get(id).guests[0].arrived, true);
  v.removeItem(id, 'artist', 'guests', a.id);
  assert.equal(v.guestCount(get(id)), 1);
});

test('a file the device has no room for is taken back out', () => {
  const id = night();
  const real = localStorage.setItem;
  localStorage.setItem = () => { throw new Error('full'); };
  assert.equal(v.addFile(id, 'venue', { name: 'x', type: '', kind: 'file', category: 'Contract', data: 'data:,' }), false);
  localStorage.setItem = real;
  assert.equal(get(id).files.length, 0);
});

test('closed nights are not free, and one closed room does not close the venue', () => {
  const start = v.addDays(v.todayStr(), 900);
  const [r1] = v.getVenue().profile.rooms;
  v.saveClosedNight({ date: start, roomId: '', reason: 'Private hire' });
  v.saveClosedNight({ date: v.addDays(start, 1), roomId: r1.id, reason: '' });
  assert.equal(v.freeNights(start, 3), 2);
  v.deleteClosedNight(v.closedOn(start)[0].id);
  assert.equal(v.freeNights(start, 3), 3);
});

test('backups round-trip, fill in older bookings and reject other files', () => {
  const text = v.exportVenue();
  const count = v.getVenue().bookings.length;
  assert.equal(v.readVenueBackup('{"events":[]}'), null);
  assert.equal(v.readVenueBackup('nope'), null);
  v.clearVenue();
  assert.equal(v.getVenue().bookings.length, 0);
  v.restoreVenue(v.readVenueBackup(text));
  assert.equal(v.getVenue().bookings.length, count);
  /* The shape the first venue release saved. */
  const old = { app: 'operate-venue', data: { v: 1, profile: { name: 'Old', city: '', currency: 'GBP', rooms: [{ id: 'main', name: 'Main', capacity: 10 }] }, artists: [], bookings: [{ id: 'b1', artistId: 'a', date: '2030-01-01', status: 'hold', dealType: 'flat', fee: 5, deposit: 0, ticketPrice: 0, advancing: {}, guests: [{ id: 'g', name: 'Ann', plus: 1, from: 'Venue', arrived: false }] }] } };
  const s = v.readVenueBackup(JSON.stringify(old));
  assert.equal(s.bookings[0].guests[0].by, 'venue');
  assert.deepEqual(s.bookings[0].feed, []);
  assert.deepEqual(v.waitingOn(s.bookings[0], 'artist'), []);
  assert.equal(s.bookings[0].holdRank, 1);
  assert.equal(s.profile.name, 'Old');
});
