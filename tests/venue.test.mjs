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
  const saved = JSON.parse(localStorage.getItem('operate_venue_v1'));
  assert.equal(saved.bookings.find((x) => x.id === id).status, 'confirmed');
});

test('advancing checklist toggles and counts', () => {
  const aid = v.ensureArtist('Kaia Rose');
  const id = v.saveBooking({ artistId: aid, date: v.addDays(v.todayStr(), 2), status: 'confirmed' });
  assert.deepEqual(v.advanceProgress(v.bookingById(id)), { done: 0, total: v.ADVANCE_ITEMS.length });
  v.toggleAdvance(id, 'contract');
  v.toggleAdvance(id, 'deposit');
  assert.equal(v.advanceProgress(v.bookingById(id)).done, 2);
  v.toggleAdvance(id, 'deposit');
  assert.equal(v.advanceProgress(v.bookingById(id)).done, 1);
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
