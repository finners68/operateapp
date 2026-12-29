/* Venue-side data: the venue, its artists, and shows shared with those artists.
   A show is one record seen from two sides. Until the backend exists it is kept on
   this device in localStorage, apart from the artist-side store and cloud sync. */
import { useSyncExternalStore } from 'react';

export type Party = 'venue' | 'artist';
export type BookingStatus = 'enquiry' | 'hold' | 'offer' | 'confirmed' | 'cancelled';
export type DealType = 'flat' | 'door' | 'versus';

export type Room = {
  id: string; name: string; capacity: number;
  stage?: string; sound?: string; lighting?: string; backline?: string;
};

/* Practical info: set once for the venue, and changed per show where it differs. */
export const INFO_FIELDS = [
  { key: 'loadInInfo', label: 'Arrival & load-in', icon: 'pin', placeholder: 'Artist entrance, door size, who to ask for' },
  { key: 'parking', label: 'Parking', icon: 'car', placeholder: 'Vans, cars, overnight' },
  { key: 'dressingRoom', label: 'Dressing room', icon: 'face', placeholder: 'Where it is, showers, mirrors' },
  { key: 'hospitality', label: 'Hospitality', icon: 'bag', placeholder: 'Meals, buyout, drinks' },
  { key: 'wifi', label: 'Wi-Fi', icon: 'globe', placeholder: 'Network and guest password' },
  { key: 'access', label: 'Access', icon: 'users', placeholder: 'Step-free routes, viewing area' },
] as const;
export type InfoKey = typeof INFO_FIELDS[number]['key'];

export type Contact = { id: string; name: string; role: string; phone: string; by: Party };

export type VenueProfile = {
  name: string; city: string; currency: string; rooms: Room[];
  address: string; phone: string; email: string;
  defaultLoadIn: string; defaultDoors: string; defaultCurfew: string;
  /* People an artist can reach on any show here. */
  contacts: Contact[];
} & Record<InfoKey, string>;

export type RunItem = { id: string; time: string; label: string };
export type Guest = { id: string; name: string; plus: number; by: Party; arrived: boolean };
export type Stay = { id: string; name: string; address: string; checkIn: string; checkOut: string; ref: string; phone: string; notes: string };
export type Transfer = { id: string; date: string; time: string; from: string; to: string; driver: string; phone: string; vehicle: string };
export type Arrival = { id: string; date: string; time: string; how: string; from: string; to: string; ref: string };
export type Traveller = { id: string; name: string; role: string };
export type RiderStatus = 'asked' | 'yes' | 'alt' | 'no';
export type RiderItem = { id: string; text: string; area: 'Tech' | 'Hospitality'; status: RiderStatus; reply: string };
export type ShowFile = { id: string; name: string; type: string; kind: 'image' | 'file'; category: string; data: string; by: Party; at: number };
/* Messages and automatic change notes, in one feed. */
export type FeedItem = { id: string; by: Party; kind: 'message' | 'change'; text: string; section: SectionKey; at: number };
/* An unavailable night; an empty roomId means the whole venue. */
export type ClosedNight = { id: string; date: string; roomId: string; reason: string };

export type SectionKey = 'overview' | 'travel' | 'stay' | 'venue' | 'rider' | 'guests' | 'contacts' | 'prep' | 'files' | 'deal' | 'messages';
export type AckKey = 'times' | 'transport' | 'stay' | 'venue';
export type CheckKey = AckKey | 'contacts' | 'contract' | 'arrivals' | 'party' | 'rider' | 'guests';

export type VenueArtist = {
  id: string;
  name: string;
  genre: string;
  agentName: string;
  agentEmail: string;
  agentPhone: string;
  notes: string;
  createdAt: number;
  updatedAt: number;
};

export type Booking = {
  id: string;
  artistId: string;
  date: string;          // YYYY-MM-DD
  roomId: string;
  status: BookingStatus;
  holdRank: number;      // 1 = first hold, 2 = second…
  sharedAt: number;      // 0 until the venue shares the show with the artist
  loadIn: string;        // HH:MM
  soundcheck: string;
  doors: string;
  setTime: string;
  setEnd: string;
  curfew: string;
  support: string;
  dealType: DealType;
  fee: number;
  splitPct: number;      // artist's share of the door on a guarantee vs door deal
  deposit: number;
  info: Partial<Record<InfoKey, string>>;   // this show's changes to the venue's usual info
  guestLimit: number;    // 0 = no limit agreed
  runSheet: RunItem[];
  stays: Stay[];
  transfers: Transfer[];
  arrivals: Arrival[];
  party: Traveller[];
  contacts: Contact[];
  rider: RiderItem[];
  guests: Guest[];
  files: ShowFile[];
  feed: FeedItem[];
  acks: Partial<Record<AckKey, number>>;    // when the artist confirmed each part
  asks: Partial<Record<AckKey, string>>;    // changes the artist has asked for, not yet answered
  na: Partial<Record<CheckKey, boolean>>;   // not needed for this show
  seen: Record<Party, number>;              // when each side last read the feed
  done: Record<string, boolean>;            // timeline steps ticked off on the day
  notes: string;         // private to the venue
  createdAt: number;
  updatedAt: number;
};

type VenueState = {
  v: 1;
  profile: VenueProfile;
  artists: VenueArtist[];
  bookings: Booking[];
  closed: ClosedNight[];
};

const VENUE_STORAGE_PREFIX = 'operate_venue_v2:';
/** Unscoped v1 data has no provable owner. Keep it untouched for recovery;
 * never assign it automatically to the next person who signs in. */
export function venueStorageKey(): string | null {
  const w: any = typeof window === 'undefined' ? null : window;
  const config = w?.OPERATE_CONFIG;
  const requiresAuth = config?.SUPABASE_URL && !String(config.SUPABASE_URL).includes('YOUR-PROJECT') && config.REQUIRE_AUTH !== false;
  if(!requiresAuth) return VENUE_STORAGE_PREFIX + 'local';
  const user = w.authUser;
  const workspace = w.getStore?.() || w.store;
  if(!user?.id || !workspace?.organisationId || workspace.multiOrgView) return null;
  return VENUE_STORAGE_PREFIX + encodeURIComponent(user.id) + ':' + encodeURIComponent(workspace.organisationId);
}
const MAX_FEED = 500;

export const STATUS_META: Record<BookingStatus, { label: string; tone: 'blue' | 'orange' | 'green' | 'red' }> = {
  enquiry: { label: 'Enquiry', tone: 'blue' },
  hold: { label: 'Hold', tone: 'orange' },
  offer: { label: 'Offer sent', tone: 'orange' },
  confirmed: { label: 'Confirmed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};

export const HOLD_LABEL = ['1st hold', '2nd hold', '3rd hold', '4th hold'];

export const DEAL_LABEL: Record<DealType, string> = {
  flat: 'Flat fee',
  door: 'Door split',
  versus: 'Guarantee vs door',
};

/* ---------- Loading and saving ---------- */

function emptyState(): VenueState {
  return {
    v: 1,
    profile: {
      name: '', city: '', currency: 'GBP',
      rooms: [{ id: 'main', name: 'Main room', capacity: 400 }],
      address: '', phone: '', email: '',
      loadInInfo: '', parking: '', dressingRoom: '', hospitality: '', wifi: '', access: '',
      defaultLoadIn: '', defaultDoors: '', defaultCurfew: '',
      contacts: [],
    },
    artists: [],
    bookings: [],
    closed: [],
  };
}

const BOOKING_LISTS = ['runSheet', 'stays', 'transfers', 'arrivals', 'party', 'contacts', 'rider', 'guests', 'files', 'feed'] as const;

/** Fill in anything a booking saved by an earlier version (or a backup) lacks. */
function normalizeBooking(b: any): Booking {
  const out = {
    ...b,
    holdRank: Number(b.holdRank) || 1,
    sharedAt: Number(b.sharedAt) || 0,
    splitPct: Number(b.splitPct) || 0,
    guestLimit: Number(b.guestLimit) || 0,
    support: b.support || '', soundcheck: b.soundcheck || '', setEnd: b.setEnd || '',
    info: b.info || {}, acks: b.acks || {}, asks: b.asks || {}, na: b.na || {}, done: b.done || {},
    seen: { venue: Number(b.seen?.venue) || 0, artist: Number(b.seen?.artist) || 0 },
  };
  BOOKING_LISTS.forEach((k) => { out[k] = Array.isArray(b[k]) ? b[k] : []; });
  out.guests = out.guests.map((g: any) => ({ ...g, plus: Number(g.plus) || 0, by: g.by || (g.from === 'Venue' ? 'venue' : 'artist') }));
  return out;
}

function normalizeState(parsed: any): VenueState {
  const base = emptyState();
  const list = (x: any) => (Array.isArray(x) ? x.filter((i: any) => i && typeof i === 'object' && i.id) : []);
  const rooms = list(parsed.profile?.rooms);
  return {
    v: 1,
    profile: { ...base.profile, ...(parsed.profile || {}), rooms: rooms.length ? rooms : base.profile.rooms, contacts: list(parsed.profile?.contacts) },
    artists: list(parsed.artists),
    bookings: list(parsed.bookings).map(normalizeBooking),
    closed: list(parsed.closed),
  };
}

function load(key: string | null): VenueState {
  try{
    if(!key) return emptyState();
    const raw = localStorage.getItem(key);
    if(!raw) return emptyState();
    const parsed = JSON.parse(raw);
    if(!parsed || parsed.v !== 1) return emptyState();
    return normalizeState(parsed);
  }catch(_){
    return emptyState();
  }
}

let activeKey = venueStorageKey();
let state: VenueState = load(activeKey);
let seq = 0;
const listeners = new Set<() => void>();

function changed(){
  seq++;
  listeners.forEach((fn) => fn());
}

function ensureVenueScope(){
  const next = venueStorageKey();
  if(next === activeKey) return;
  activeKey = next;
  state = load(activeKey);
  changed();
}

/** Returns false when the device could not store it. */
function commit(next: VenueState){
  const key = venueStorageKey();
  if(!key || key !== activeKey){
    ensureVenueScope();
    (typeof window !== 'undefined' ? window as any : null)?.toast?.('Choose one signed-in organisation before editing venue data', 'x');
    return false;
  }
  try{
    localStorage.setItem(key, JSON.stringify(next));
  }catch(_){
    const w: any = typeof window !== 'undefined' ? window : null;
    if(w && typeof w.toast === 'function') w.toast('This device is out of space, so that was not saved', 'x');
    return false;
  }
  state = next;
  changed();
  return true;
}

if(typeof window !== 'undefined'){
  /* Another tab on this device changed venue data: pick it up. */
  window.addEventListener('storage', (e) => {
    ensureVenueScope();
    if(e.key !== activeKey && e.key !== null) return;
    state = load(activeKey);
    changed();
  });
  window.__operateStoreListeners ??= new Set();
  window.__operateStoreListeners.add(ensureVenueScope);
  (window as any).clearVenueSession = () => {
    activeKey = null;
    state = emptyState();
    changed();
  };
}

export function subscribeVenue(fn: () => void){
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getVenue(){
  ensureVenueScope();
  return state;
}

/** Re-render when venue data changes. Returns the current state. */
export function useVenue(){
  useSyncExternalStore(subscribeVenue, () => seq, () => 0);
  return getVenue();
}

export function newId(prefix: string){
  const rnd = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

/* ---------- The feed: messages and change notes ---------- */

/** Add a change note. Only once shared: before that nobody else is reading. */
function logged(b: Booking, by: Party, text: string, section: SectionKey): Booking {
  if(!b.sharedAt || !text) return b;
  const item: FeedItem = { id: newId('fe'), by, kind: 'change', text, section, at: Date.now() };
  /* Repeating the same edit moves its note down instead of stacking copies. */
  const last = b.feed[b.feed.length - 1];
  const feed = last && last.kind === 'change' && last.by === by && last.text === text ? b.feed.slice(0, -1) : b.feed;
  return { ...b, feed: [...feed, item].slice(-MAX_FEED) };
}

/** The venue changed this part: any request is dealt with and the artist checks it again. */
function withoutAck(b: Booking, key?: AckKey): Booking {
  if(!key || (!b.acks[key] && !b.asks[key])) return b;
  const acks = { ...b.acks };
  const asks = { ...b.asks };
  delete acks[key];
  delete asks[key];
  return { ...b, acks, asks };
}

function replaceBooking(next: Booking){
  return commit({ ...state, bookings: state.bookings.map((b) => b.id === next.id ? { ...next, updatedAt: Date.now() } : b) });
}

export function sendMessage(id: string, by: Party, text: string, section: SectionKey = 'messages'){
  const b = bookingById(id);
  const clean = text.trim();
  if(!b || !clean) return;
  replaceBooking({ ...b, feed: [...b.feed, { id: newId('fe'), by, kind: 'message' as const, text: clean, section, at: Date.now() }].slice(-MAX_FEED) });
}

/** The artist wants part of the show changed, so it is now waiting on the venue. */
export function askForChange(id: string, key: AckKey, text: string){
  const b = bookingById(id);
  const check = CHECKS.find((c) => c.key === key);
  const clean = text.trim();
  if(!b || !check || !clean) return;
  sendMessage(id, 'artist', clean, check.section);
  const next = withoutAck(bookingById(id)!, key);
  replaceBooking({ ...next, asks: { ...next.asks, [key]: clean } });
}

/** The venue is leaving it as it is: back to the artist to confirm. */
export function keepAsIs(id: string, key: AckKey){
  const b = bookingById(id);
  const check = CHECKS.find((c) => c.key === key);
  if(b && check && b.asks[key]) replaceBooking(withoutAck(logged(b, 'venue', `Kept as it is: ${check.label.toLowerCase()}`, check.section), key));
}

export function unreadFor(b: Booking, me: Party){
  return b.feed.filter((f) => f.by !== me && f.at > b.seen[me]).length;
}

export function markSeen(id: string, me: Party){
  const b = bookingById(id);
  if(!b || !unreadFor(b, me)) return;
  replaceBooking({ ...b, seen: { ...b.seen, [me]: Math.max(Date.now(), ...b.feed.map((f) => f.at)) } });
}

/* ---------- Venue profile ---------- */

/** What the artist sees for this show: its own details, else the venue's usual ones. */
export function showInfo(b: Booking, key: InfoKey, profile = state.profile){
  return b.info[key] ?? profile[key] ?? '';
}

function venueFacts(b: Booking, p: VenueProfile){
  const room = p.rooms.find((r) => r.id === b.roomId) || p.rooms[0];
  return JSON.stringify([p.name, p.address, room, INFO_FIELDS.map((f) => showInfo(b, f.key, p))]);
}

export function saveProfile(patch: Partial<VenueProfile>){
  const profile = { ...state.profile, ...patch };
  const today = todayStr();
  /* Upcoming shared shows use these details, so tell those artists and ask again. */
  const bookings = state.bookings.map((b) => (
    b.sharedAt && b.date >= today && isLive(b) && venueFacts(b, state.profile) !== venueFacts(b, profile)
      ? withoutAck(logged(b, 'venue', 'Updated the venue info', 'venue'), 'venue') : b
  ));
  commit({ ...state, profile, bookings });
}

export function roomById(id: string){
  return state.profile.rooms.find((r) => r.id === id) || state.profile.rooms[0] || null;
}

export function saveInfo(id: string, values: Record<InfoKey, string>){
  const b = bookingById(id);
  if(!b) return;
  const info: Booking['info'] = {};
  INFO_FIELDS.forEach(({ key }) => { if(values[key] !== state.profile[key]) info[key] = values[key]; });
  if(JSON.stringify(info) === JSON.stringify(b.info)) return;
  replaceBooking(withoutAck(logged({ ...b, info }, 'venue', 'Updated the venue info', 'venue'), 'venue'));
}

/* ---------- Artists ---------- */

export function artistById(id: string){
  return state.artists.find((a) => a.id === id) || null;
}

export function saveArtist(input: Partial<VenueArtist> & { name: string }){
  const now = Date.now();
  const name = input.name.trim();
  if(input.id){
    const artists = state.artists.map((a) => a.id === input.id ? { ...a, ...input, name, updatedAt: now } : a);
    commit({ ...state, artists });
    return input.id;
  }
  const artist: VenueArtist = {
    id: newId('art'),
    name,
    genre: input.genre || '',
    agentName: input.agentName || '',
    agentEmail: input.agentEmail || '',
    agentPhone: input.agentPhone || '',
    notes: input.notes || '',
    createdAt: now,
    updatedAt: now,
  };
  commit({ ...state, artists: [...state.artists, artist] });
  return artist.id;
}

/** Find an artist by name (case-insensitive) or create one. */
export function ensureArtist(name: string){
  const clean = name.trim();
  const hit = state.artists.find((a) => a.name.toLowerCase() === clean.toLowerCase());
  return hit ? hit.id : saveArtist({ name: clean });
}

export function deleteArtist(id: string){
  commit({
    ...state,
    artists: state.artists.filter((a) => a.id !== id),
    bookings: state.bookings.filter((b) => b.artistId !== id),
  });
}

/* ---------- Bookings ---------- */

export function bookingById(id: string){
  return state.bookings.find((b) => b.id === id) || null;
}

const TIME_FIELDS = [
  ['loadIn', 'Load-in'], ['soundcheck', 'Soundcheck'], ['doors', 'Doors'],
  ['setTime', 'Set time'], ['setEnd', 'Set end'], ['curfew', 'Curfew'],
] as const;

function dayLabel(ds: string){
  const w: any = typeof window !== 'undefined' ? window : null;
  return (w && typeof w.fmtDate === 'function' && w.fmtDate(ds)) || ds;
}

/** "Doors now 19:30. Curfew removed." Empty when nothing the artist relies on moved. */
function timeChanges(a: Booking, b: Booking){
  const out: string[] = [];
  if(a.date !== b.date) out.push(`Show moved to ${dayLabel(b.date)}`);
  if(a.roomId !== b.roomId) out.push(`Room changed to ${roomById(b.roomId)?.name || 'another room'}`);
  TIME_FIELDS.forEach(([k, label]) => { if(a[k] !== b[k]) out.push(b[k] ? `${label} now ${b[k]}` : `${label} removed`); });
  return out.join('. ');
}

export function saveBooking(input: Partial<Booking> & { artistId: string; date: string }){
  const now = Date.now();
  const existing = input.id ? bookingById(input.id) : null;
  if(existing){
    let next: Booking = { ...existing, ...input, id: existing.id };
    const moved = timeChanges(existing, next);
    if(moved) next = withoutAck(logged(next, 'venue', moved, 'overview'), 'times');
    const deal = (b: Booking) => [b.dealType, b.fee, b.splitPct, b.deposit].join();
    if(deal(existing) !== deal(next)) next = logged(next, 'venue', 'Updated the deal', 'deal');
    if(existing.status !== next.status) next = logged(next, 'venue', next.status === 'cancelled' ? 'Cancelled the show' : `Show is now ${STATUS_META[next.status].label.toLowerCase()}`, 'overview');
    replaceBooking(next);
    return existing.id;
  }
  const booking = normalizeBooking({
    loadIn: '', doors: '', setTime: '', curfew: '', dealType: 'flat', fee: 0, deposit: 0, notes: '',
    ...input,
    id: newId('bk'),
    roomId: input.roomId || state.profile.rooms[0]?.id || 'main',
    status: input.status || 'enquiry',
    createdAt: now,
    updatedAt: now,
  });
  commit({ ...state, bookings: [...state.bookings, booking] });
  return booking.id;
}

export function setBookingStatus(id: string, status: BookingStatus){
  const b = bookingById(id);
  if(b) saveBooking({ ...b, status });
}

export function shareBooking(id: string){
  const b = bookingById(id);
  if(b && !b.sharedAt) replaceBooking(logged({ ...b, sharedAt: Date.now() }, 'venue', 'Shared this show', 'overview'));
}

export function deleteBooking(id: string){
  commit({ ...state, bookings: state.bookings.filter((b) => b.id !== id) });
}

/* ---------- Lists inside a show ---------- */

export type BookingList = Exclude<typeof BOOKING_LISTS[number], 'feed'>;

const LIST_META: Record<BookingList, { section: SectionKey; ack?: AckKey; note: (i: any) => string }> = {
  runSheet: { section: 'overview', ack: 'times', note: (i) => `${i.label} at ${i.time}` },
  stays: { section: 'stay', ack: 'stay', note: (i) => `hotel: ${i.name}` },
  transfers: { section: 'travel', ack: 'transport', note: (i) => `transport: ${i.from} to ${i.to}, ${i.time}` },
  arrivals: { section: 'travel', note: (i) => `travel: ${i.how}${i.to ? ` to ${i.to}` : ''}, ${i.time}` },
  party: { section: 'travel', note: (i) => `${i.name} to the travelling party` },
  contacts: { section: 'contacts', note: (i) => `contact: ${i.name}` },
  rider: { section: 'rider', note: (i) => `rider request: ${i.text}` },
  guests: { section: 'guests', note: (i) => `guest: ${i.name}${i.plus ? ` +${i.plus}` : ''}` },
  files: { section: 'files', note: (i) => `file: ${i.name}` },
};

/** Add an item, or update it when `item.id` is already in the list. False if not stored. */
export function saveItem(id: string, by: Party, list: BookingList, item: Record<string, any>){
  const b = bookingById(id);
  if(!b) return false;
  const items = b[list] as any[];
  const before = item.id ? items.find((x) => x.id === item.id) : null;
  const after = before ? { ...before, ...item } : { ...item, id: newId(list.slice(0, 2)) };
  if(before && JSON.stringify(before) === JSON.stringify(after)) return true;
  const { section, ack, note } = LIST_META[list];
  const next = { ...b, [list]: before ? items.map((x) => x.id === after.id ? after : x) : [...items, after] };
  return replaceBooking(withoutAck(logged(next, by, `${before ? 'Changed' : 'Added'} ${note(after)}`, section), ack));
}

export function removeItem(id: string, by: Party, list: BookingList, itemId: string){
  const b = bookingById(id);
  const item = b && (b[list] as any[]).find((x) => x.id === itemId);
  if(!b || !item) return;
  const { section, ack, note } = LIST_META[list];
  const next = { ...b, [list]: (b[list] as any[]).filter((x) => x.id !== itemId) };
  replaceBooking(withoutAck(logged(next, by, `Removed ${note(item)}`, section), ack));
}

/** Files are big, so take one back out again if the device has no room for it. */
export function addFile(id: string, by: Party, file: Omit<ShowFile, 'id' | 'by' | 'at'>){
  const before = state;
  const ok = saveItem(id, by, 'files', { ...file, by, at: Date.now() });
  if(!ok){ state = before; changed(); }
  return ok;
}

/** Door check-in. Not a change the artist needs telling about. */
export function toggleArrived(id: string, guestId: string){
  const b = bookingById(id);
  if(b) replaceBooking({ ...b, guests: b.guests.map((g) => g.id === guestId ? { ...g, arrived: !g.arrived } : g) });
}

/** Ticking a step off on the day. Not a change either side needs telling about. */
export function toggleStep(id: string, stepId: string){
  const b = bookingById(id);
  if(b) replaceBooking({ ...b, done: { ...b.done, [stepId]: !b.done[stepId] } });
}

export function saveNotes(id: string, notes: string){
  const b = bookingById(id);
  if(b && b.notes !== notes) replaceBooking({ ...b, notes });
}

export function setGuestLimit(id: string, guestLimit: number){
  const b = bookingById(id);
  if(b && b.guestLimit !== guestLimit) replaceBooking(logged({ ...b, guestLimit }, 'venue', guestLimit ? `Guest list set to ${guestLimit} places` : 'Removed the guest list limit', 'guests'));
}

const RIDER_NOTE: Record<RiderStatus, string> = { asked: 'Asked again for', yes: 'Confirmed', alt: 'Suggested an alternative for', no: 'Can’t provide' };

export function answerRider(id: string, by: Party, itemId: string, status: RiderStatus, reply?: string){
  const b = bookingById(id);
  const item = b?.rider.find((r) => r.id === itemId);
  if(!b || !item) return;
  const rider = b.rider.map((r) => r.id === itemId ? { ...r, status, reply: reply ?? r.reply } : r);
  const note = by === 'artist' && status === 'yes' ? 'Accepted the alternative for' : RIDER_NOTE[status];
  replaceBooking(logged({ ...b, rider }, by, `${note}: ${item.text}`, 'rider'));
}

/* ---------- What is sorted, and who it is waiting on ---------- */

export const CHECKS: { key: CheckKey; label: string; owner: Party; section: SectionKey }[] = [
  { key: 'times', label: 'Show times', owner: 'venue', section: 'overview' },
  { key: 'transport', label: 'Ground transport', owner: 'venue', section: 'travel' },
  { key: 'stay', label: 'Hotel', owner: 'venue', section: 'stay' },
  { key: 'venue', label: 'Venue info', owner: 'venue', section: 'venue' },
  { key: 'contacts', label: 'Show-day contact', owner: 'venue', section: 'contacts' },
  { key: 'contract', label: 'Contract', owner: 'venue', section: 'files' },
  { key: 'arrivals', label: 'Travel plans', owner: 'artist', section: 'travel' },
  { key: 'party', label: 'Who’s travelling', owner: 'artist', section: 'travel' },
  { key: 'rider', label: 'Rider', owner: 'artist', section: 'rider' },
  { key: 'guests', label: 'Guest list', owner: 'artist', section: 'guests' },
];
const ACKS: CheckKey[] = ['times', 'transport', 'stay', 'venue'];

export type Check = typeof CHECKS[number] & { state: 'ready' | 'waiting' | 'na'; waitingOn: Party | null; detail: string };

export function showContacts(b: Booking): Contact[] {
  return [...state.profile.contacts, ...b.contacts];
}

export function guestCount(b: Booking){
  return b.guests.reduce((n, g) => n + 1 + g.plus, 0);
}

function missingDetail(b: Booking, key: CheckKey): string {
  switch(key){
    case 'times': {
      const gone = TIME_FIELDS.filter(([k]) => k !== 'setEnd' && !b[k]).map(([, l]) => l.toLowerCase());
      return gone.length ? `Add ${gone.join(', ')}` : '';
    }
    case 'transport': return b.transfers.length ? '' : 'Add pickups and drivers';
    case 'stay': return b.stays.length ? '' : 'Add the hotel';
    case 'venue': return !state.profile.address ? 'Add the venue’s address' : !showInfo(b, 'loadInInfo') ? 'Say where to arrive' : '';
    case 'contacts': return showContacts(b).some((c) => c.by === 'venue' && c.phone) ? '' : 'Add someone with a phone number';
    case 'contract': return b.files.some((f) => f.category === 'Contract') ? '' : 'Add the contract to Files';
    case 'arrivals': return b.arrivals.length ? '' : 'Add how and when they arrive';
    case 'party': return b.party.length ? '' : 'Add who is coming';
    case 'rider': return b.rider.length || b.files.some((f) => f.category === 'Rider') ? '' : 'Add rider requests or a file';
    case 'guests': return b.guests.some((g) => g.by === 'artist') ? '' : 'Add names';
  }
}

export function checksFor(b: Booking): Check[] {
  return CHECKS.map((c) => {
    if(b.na[c.key]) return { ...c, state: 'na', waitingOn: null, detail: 'Not needed' };
    const wait = (waitingOn: Party, detail: string): Check => ({ ...c, state: 'waiting', waitingOn, detail });
    const missing = missingDetail(b, c.key);
    if(missing) return wait(c.owner, missing);
    if(c.key === 'rider'){
      const asked = b.rider.filter((r) => r.status === 'asked').length;
      const alt = b.rider.filter((r) => r.status === 'alt').length;
      if(asked) return wait('venue', `${asked} request${asked === 1 ? '' : 's'} to answer`);
      if(alt) return wait('artist', `${alt} alternative${alt === 1 ? '' : 's'} to accept`);
    }
    if(ACKS.includes(c.key)){
      if(b.asks[c.key as AckKey]) return wait('venue', 'Change requested');
      if(b.acks[c.key as AckKey]) return { ...c, state: 'ready', waitingOn: null, detail: 'Confirmed by the artist' };
      if(b.sharedAt) return wait('artist', 'Added. Artist to confirm');
    }
    return { ...c, state: 'ready', waitingOn: null, detail: 'Added' };
  });
}

export function waitingOn(b: Booking, who: Party){
  /* The artist can't act on a show they haven't been given yet. */
  if(who === 'artist' && !b.sharedAt) return [];
  return checksFor(b).filter((c) => c.waitingOn === who);
}

export function progress(b: Booking){
  const needed = checksFor(b).filter((c) => c.state !== 'na');
  return { done: needed.filter((c) => c.state === 'ready').length, total: needed.length };
}

export function acknowledge(id: string, key: AckKey){
  const b = bookingById(id);
  const check = CHECKS.find((c) => c.key === key);
  if(b && check) replaceBooking(logged({ ...b, acks: { ...b.acks, [key]: Date.now() } }, 'artist', `Confirmed: ${check.label.toLowerCase()}`, check.section));
}

export function setNotNeeded(id: string, by: Party, key: CheckKey, off: boolean){
  const b = bookingById(id);
  const check = CHECKS.find((c) => c.key === key);
  if(b && check) replaceBooking(logged({ ...b, na: { ...b.na, [key]: off } }, by, `${check.label} ${off ? 'not needed' : 'needed after all'}`, check.section));
}

/* ---------- Unavailable nights ---------- */

export function saveClosedNight(input: Omit<ClosedNight, 'id'>){
  commit({ ...state, closed: [...state.closed, { ...input, id: newId('cl') }] });
}

export function deleteClosedNight(id: string){
  commit({ ...state, closed: state.closed.filter((c) => c.id !== id) });
}

export function closedOn(date: string, roomId?: string){
  return state.closed.filter((c) => c.date === date && (!roomId || !c.roomId || c.roomId === roomId));
}

/** True when nothing can be booked that night: the venue, or every room, is closed. */
export function isVenueClosed(date: string){
  const hits = closedOn(date);
  return hits.some((c) => !c.roomId) || (hits.length > 0 && state.profile.rooms.every((r) => hits.some((c) => c.roomId === r.id)));
}

/* ---------- Running order ---------- */

/** Minutes into the show day. Anything before 06:00 belongs to the night before. */
export function showMinutes(hhmm: string){
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || '');
  if(!m) return null;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  return mins < 360 ? mins + 1440 : mins;
}

export type RunRow = { id: string; time: string; label: string; from: 'times' | 'runSheet' | 'transfers' };

/** The show day in order: set times, the venue's extra steps and that day's pickups. */
export function runningOrder(b: Booking): RunRow[] {
  const act = artistById(b.artistId)?.name || 'Artist';
  const labels: Record<string, string> = { setTime: `${act} on stage`, setEnd: `${act} finishes` };
  const rows: RunRow[] = [
    ...TIME_FIELDS.filter(([k]) => b[k]).map(([k, l]) => ({ id: k, time: b[k], label: labels[k] || l, from: 'times' as const })),
    ...b.runSheet.map((i) => ({ id: i.id, time: i.time, label: i.label, from: 'runSheet' as const })),
    ...b.transfers.filter((t) => t.date === b.date && t.time).map((t) => ({ id: t.id, time: t.time, label: `Pickup: ${t.from} to ${t.to}`, from: 'transfers' as const })),
  ];
  return rows.sort((x, y) => (showMinutes(x.time) ?? 9999) - (showMinutes(y.time) ?? 9999));
}

/* ---------- Backup ---------- */

export function exportVenue(){
  return JSON.stringify({ app: 'operate-venue', savedAt: new Date().toISOString(), data: state }, null, 2);
}

/** Read a backup without applying it. Returns null when it isn't a venue backup. */
export function readVenueBackup(text: string): VenueState | null {
  try{
    const file = JSON.parse(text);
    if(file?.app !== 'operate-venue' || file.data?.v !== 1) return null;
    return normalizeState(file.data);
  }catch(_){
    return null;
  }
}

export function restoreVenue(next: VenueState){
  commit(next);
}

export function clearVenue(){
  commit(emptyState());
}

/* ---------- Queries ---------- */

export function todayStr(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(ds: string, n: number){
  const [y, m, d] = ds.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function sortedBookings(list: Booking[] = state.bookings, dir: 1 | -1 = 1){
  return list.slice().sort((a, b) => dir * String(a.date + (a.doors || a.setTime)).localeCompare(String(b.date + (b.doors || b.setTime))));
}

export function isLive(b: Booking){
  return b.status !== 'cancelled';
}

export function isPast(b: Booking, today = todayStr()){
  return b.date < today;
}

export function needsReply(b: Booking, today = todayStr()){
  return !isPast(b, today) && (b.status === 'enquiry' || b.status === 'hold' || b.status === 'offer');
}

/** Live (not cancelled) bookings by date. */
export function bookingsByDate(){
  const out: Record<string, Booking[]> = {};
  state.bookings.forEach((b) => {
    if(!b.date) return;
    (out[b.date] = out[b.date] || []).push(b);
  });
  return out;
}

/** Open nights in [from, from+days) with no live booking in any room. */
export function freeNights(from: string, days: number){
  const by = bookingsByDate();
  let free = 0;
  for(let i = 0; i < days; i++){
    const ds = addDays(from, i);
    if(!(by[ds] || []).some(isLive) && !isVenueClosed(ds)) free++;
  }
  return free;
}

/* ---------- Example data ---------- */

export function loadExampleData(){
  const today = todayStr();
  const now = Date.now();
  const p = state.profile;
  const ago = (hours: number) => now - hours * 3600000;
  const profile: VenueProfile = {
    ...p,
    name: p.name || 'The Lantern',
    city: p.city || 'Bristol',
    address: p.address || '12 Example Street, Bristol',
    loadInInfo: p.loadInInfo || 'Artist entrance on Example Lane, behind the venue. Ground level, 2.1 m wide door. Ring the bell and ask for Jo.',
    parking: p.parking || 'One van space at the rear. No overnight parking.',
    dressingRoom: p.dressingRoom || 'Two rooms on the first floor with a shower, fridge and mirrors.',
    hospitality: p.hospitality || 'Hot meal for the touring party at 18:00, or a £15 buyout each.',
    wifi: p.wifi || 'Network: Lantern Backstage. Ask Jo for the password.',
    access: p.access || 'Step-free entrance, accessible toilet and viewing area.',
    defaultLoadIn: p.defaultLoadIn || '16:00', defaultDoors: p.defaultDoors || '19:00', defaultCurfew: p.defaultCurfew || '23:00',
    /* Numbers are from Ofcom's reserved drama range and reach nobody. */
    contacts: p.contacts.length ? p.contacts : [
      { id: newId('co'), name: 'Jo Marsh', role: 'Artist liaison', phone: '+44 7700 900201', by: 'venue' },
      { id: newId('co'), name: 'Ade Cole', role: 'Sound engineer', phone: '+44 7700 900202', by: 'venue' },
    ],
    rooms: [
      { id: 'main', name: 'Main room', capacity: 450, stage: '8 m × 5 m, 1 m high', sound: '4-way stereo PA, 32-channel digital desk, 6 monitor mixes', lighting: '16 moving heads, haze', backline: 'Drum kit, bass amp and two guitar amps' },
      { id: 'studio', name: 'Studio', capacity: 120, stage: '4 m × 3 m, floor level', sound: '2-way stereo PA, 16-channel desk, 2 monitor mixes', lighting: 'Fixed LED wash', backline: 'DJ booth with two players and a mixer' },
    ],
  };
  const mk = (name: string, genre: string, agentName: string, agency: string): VenueArtist => ({
    id: newId('art'), name, genre, agentName,
    agentEmail: `${agentName.split(' ')[0].toLowerCase()}@${agency}.example`,
    agentPhone: '', notes: '', createdAt: now, updatedAt: now,
  });
  const artists = [
    mk('Hollow Coves', 'Indie folk', 'Sam Reid', 'northline'),
    mk('Kaia Rose', 'Electronic', 'Priya Shah', 'wavefront'),
    mk('The Night Shift', 'Rock', 'Tom Hale', 'northline'),
    mk('Odessa Blue', 'Soul', 'Lena Park', 'meridian'),
    mk('Vela', 'Techno', 'Priya Shah', 'wavefront'),
  ];
  const bk = (i: number, offset: number, status: BookingStatus, roomId: string, fee: number, extra: Partial<Booking> = {}): Booking => normalizeBooking({
    id: newId('bk'), artistId: artists[i].id, date: addDays(today, offset), roomId, status,
    loadIn: '16:00', soundcheck: '', doors: '19:00', setTime: roomId === 'main' ? '21:00' : '20:30', curfew: '23:00',
    dealType: 'flat', fee, deposit: Math.round(fee / 2), notes: '', createdAt: now, updatedAt: now, ...extra,
  });
  const say = (by: Party, text: string, hours: number, section: SectionKey = 'messages', kind: 'message' | 'change' = 'message'): FeedItem =>
    ({ id: newId('fe'), by, kind, text, section, at: ago(hours) });
  const ask = (text: string, area: RiderItem['area'], status: RiderStatus = 'asked', reply = ''): RiderItem => ({ id: newId('ri'), text, area, status, reply });
  const file = (name: string, category: string, by: Party): ShowFile => ({
    id: newId('fi'), name, category, by, at: ago(70), kind: 'file', type: 'text/plain',
    data: 'data:text/plain;charset=utf-8,' + encodeURIComponent(`Example ${category.toLowerCase()}, not a real document.`),
  });
  const soon = addDays(today, 3);
  const bookings = [
    bk(0, 0, 'confirmed', 'main', 2500, {
      sharedAt: ago(200), support: 'Juniper Lane', soundcheck: '17:00', setEnd: '22:30', guestLimit: 10,
      runSheet: [
        { id: newId('ru'), time: '18:00', label: 'Dinner' },
        { id: newId('ru'), time: '19:45', label: 'Juniper Lane on stage' },
      ],
      stays: [{ id: newId('st'), name: 'Harbour House Hotel', address: '4 Example Quay, Bristol', checkIn: today, checkOut: addDays(today, 1), ref: 'EXAMPLE-4471', phone: '+44 7700 900203', notes: 'Late check-out until 13:00. Breakfast included.' }],
      transfers: [
        { id: newId('tr'), date: today, time: '14:45', from: 'Bristol Temple Meads', to: 'Hotel', driver: 'Marc Dunn', phone: '+44 7700 900204', vehicle: 'Black V-Class' },
        { id: newId('tr'), date: today, time: '23:30', from: 'Venue', to: 'Hotel', driver: 'Marc Dunn', phone: '+44 7700 900204', vehicle: 'Black V-Class' },
      ],
      arrivals: [{ id: newId('ar'), date: today, time: '14:32', how: 'Train', from: 'London Paddington', to: 'Bristol Temple Meads', ref: '' }],
      party: [{ id: newId('pa'), name: 'Hollow Coves', role: 'Artist (2 people)' }, { id: newId('pa'), name: 'Dana Wells', role: 'Tour manager' }],
      contacts: [{ id: newId('co'), name: 'Dana Wells', role: 'Tour manager', phone: '+44 7700 900205', by: 'artist' }],
      rider: [
        ask('Two vocal mics and two DI boxes', 'Tech', 'yes'),
        ask('Four monitor mixes', 'Tech', 'yes'),
        ask('Vegan hot meal for three', 'Hospitality', 'yes'),
        ask('Oat milk and fresh ginger', 'Hospitality'),
      ],
      guests: [
        { id: newId('gu'), name: 'Nina Ford', plus: 2, by: 'artist', arrived: false },
        { id: newId('gu'), name: 'Sam Reid', plus: 1, by: 'artist', arrived: true },
        { id: newId('gu'), name: 'Callum West', plus: 0, by: 'venue', arrived: false },
      ],
      files: [file('Hollow Coves contract.txt', 'Contract', 'venue'), file('Hollow Coves tech rider.txt', 'Rider', 'artist')],
      acks: { times: ago(48), stay: ago(48), venue: ago(48) },
      feed: [
        say('venue', 'Shared this show', 200, 'overview', 'change'),
        say('venue', 'Hi both, everything for the show is on here. Shout if anything looks off.', 199),
        say('artist', 'Thanks Jo. Could we soundcheck an hour earlier? Our train gets in at 14:32.', 74, 'overview'),
        say('venue', 'Soundcheck now 17:00', 72, 'overview', 'change'),
        say('venue', 'Done, soundcheck is now 17:00.', 72),
        say('venue', 'Changed transport: Venue to Hotel, 23:30', 5, 'travel', 'change'),
        say('artist', 'Is there somewhere to lock up two guitars overnight?', 2, 'venue'),
      ],
      seen: { venue: ago(4), artist: ago(6) },
    }),
    bk(1, 3, 'confirmed', 'studio', 800, {
      sharedAt: ago(90), guestLimit: 6,
      transfers: [{ id: newId('tr'), date: soon, time: '15:00', from: 'Bristol Airport', to: 'Venue', driver: '', phone: '', vehicle: '' }],
      arrivals: [{ id: newId('ar'), date: soon, time: '14:20', how: 'Flight', from: 'Amsterdam', to: 'Bristol Airport', ref: '' }],
      rider: [ask('Third media player', 'Tech', 'alt', 'We only have two. We can hire a third for £60, or you can bring one.'), ask('Booth monitors at ear height', 'Tech')],
      feed: [say('venue', 'Shared this show', 90, 'overview', 'change'), say('artist', 'Landing 14:20, hand luggage only.', 30, 'travel')],
      seen: { venue: ago(20), artist: ago(80) },
    }),
    bk(2, 9, 'offer', 'main', 1800),
    bk(3, 12, 'hold', 'main', 1500),
    bk(4, 12, 'hold', 'main', 1200, { holdRank: 2 }),
    bk(4, 16, 'enquiry', 'studio', 600),
    bk(2, 24, 'confirmed', 'main', 2000),
    bk(3, -6, 'confirmed', 'main', 1500, { sharedAt: ago(500) }),
  ];
  commit({
    v: 1, profile,
    artists: [...state.artists, ...artists],
    bookings: [...state.bookings, ...bookings],
    closed: [...state.closed, { id: newId('cl'), date: addDays(today, 6), roomId: '', reason: 'PA maintenance' }],
  });
}
