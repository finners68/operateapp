/* Venue-side data (MVP): venue profile, artists and bookings.
   Kept on this device in localStorage, apart from the artist-side store and
   cloud sync, so the venue side cannot affect artist data. */
import { useSyncExternalStore } from 'react';

export type BookingStatus = 'enquiry' | 'hold' | 'offer' | 'confirmed' | 'cancelled';
export type DealType = 'flat' | 'door' | 'versus';

export type Room = { id: string; name: string; capacity: number };
export type VenueProfile = { name: string; city: string; currency: string; rooms: Room[] };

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

export type AdvanceKey = 'contract' | 'deposit' | 'techRider' | 'hospitality' | 'guestList' | 'marketing';

export type Booking = {
  id: string;
  artistId: string;
  date: string;          // YYYY-MM-DD
  roomId: string;
  status: BookingStatus;
  loadIn: string;        // HH:MM
  doors: string;
  setTime: string;
  curfew: string;
  dealType: DealType;
  fee: number;
  deposit: number;
  ticketPrice: number;
  advancing: Partial<Record<AdvanceKey, boolean>>;
  notes: string;
  createdAt: number;
  updatedAt: number;
};

type VenueState = {
  v: 1;
  profile: VenueProfile;
  artists: VenueArtist[];
  bookings: Booking[];
};

const KEY = 'operate_venue_v1';

export const STATUS_META: Record<BookingStatus, { label: string; tone: 'blue' | 'orange' | 'green' | 'red' }> = {
  enquiry: { label: 'Enquiry', tone: 'blue' },
  hold: { label: 'Hold', tone: 'orange' },
  offer: { label: 'Offer sent', tone: 'orange' },
  confirmed: { label: 'Confirmed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};

export const DEAL_LABEL: Record<DealType, string> = {
  flat: 'Flat fee',
  door: 'Door split',
  versus: 'Guarantee vs door',
};

export const ADVANCE_ITEMS: { key: AdvanceKey; label: string }[] = [
  { key: 'contract', label: 'Contract signed' },
  { key: 'deposit', label: 'Deposit paid' },
  { key: 'techRider', label: 'Tech rider received' },
  { key: 'hospitality', label: 'Hospitality rider received' },
  { key: 'guestList', label: 'Guest list received' },
  { key: 'marketing', label: 'Press assets received' },
];

function emptyState(): VenueState {
  return {
    v: 1,
    profile: {
      name: '',
      city: '',
      currency: 'GBP',
      rooms: [{ id: 'main', name: 'Main room', capacity: 400 }],
    },
    artists: [],
    bookings: [],
  };
}

function load(): VenueState {
  try{
    const raw = localStorage.getItem(KEY);
    if(!raw) return emptyState();
    const parsed = JSON.parse(raw);
    if(!parsed || parsed.v !== 1) return emptyState();
    const base = emptyState();
    return {
      v: 1,
      profile: { ...base.profile, ...(parsed.profile || {}), rooms: Array.isArray(parsed.profile?.rooms) && parsed.profile.rooms.length ? parsed.profile.rooms : base.profile.rooms },
      artists: Array.isArray(parsed.artists) ? parsed.artists : [],
      bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
    };
  }catch(_){
    return emptyState();
  }
}

let state: VenueState = load();
let seq = 0;
const listeners = new Set<() => void>();

function commit(next: VenueState){
  state = next;
  seq++;
  try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch(_){}
  listeners.forEach((fn) => fn());
}

if(typeof window !== 'undefined'){
  /* Another tab on this device changed venue data: pick it up. */
  window.addEventListener('storage', (e) => {
    if(e.key !== KEY) return;
    state = load();
    seq++;
    listeners.forEach((fn) => fn());
  });
}

export function subscribeVenue(fn: () => void){
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getVenue(){
  return state;
}

/** Re-render when venue data changes. Returns the current state. */
export function useVenue(){
  useSyncExternalStore(subscribeVenue, () => seq, () => 0);
  return state;
}

export function newId(prefix: string){
  const rnd = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

/* ---------- Profile ---------- */

export function saveProfile(patch: Partial<VenueProfile>){
  commit({ ...state, profile: { ...state.profile, ...patch } });
}

export function roomById(id: string){
  return state.profile.rooms.find((r) => r.id === id) || state.profile.rooms[0] || null;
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

export function saveBooking(input: Partial<Booking> & { artistId: string; date: string }){
  const now = Date.now();
  if(input.id && bookingById(input.id)){
    const bookings = state.bookings.map((b) => b.id === input.id ? { ...b, ...input, updatedAt: now } : b);
    commit({ ...state, bookings });
    return input.id;
  }
  const booking: Booking = {
    id: newId('bk'),
    artistId: input.artistId,
    date: input.date,
    roomId: input.roomId || state.profile.rooms[0]?.id || 'main',
    status: input.status || 'enquiry',
    loadIn: input.loadIn || '',
    doors: input.doors || '',
    setTime: input.setTime || '',
    curfew: input.curfew || '',
    dealType: input.dealType || 'flat',
    fee: Number(input.fee) || 0,
    deposit: Number(input.deposit) || 0,
    ticketPrice: Number(input.ticketPrice) || 0,
    advancing: input.advancing || {},
    notes: input.notes || '',
    createdAt: now,
    updatedAt: now,
  };
  commit({ ...state, bookings: [...state.bookings, booking] });
  return booking.id;
}

export function setBookingStatus(id: string, status: BookingStatus){
  const b = bookingById(id);
  if(!b) return;
  saveBooking({ ...b, status });
}

export function toggleAdvance(id: string, key: AdvanceKey){
  const b = bookingById(id);
  if(!b) return;
  saveBooking({ ...b, advancing: { ...b.advancing, [key]: !b.advancing?.[key] } });
}

export function deleteBooking(id: string){
  commit({ ...state, bookings: state.bookings.filter((b) => b.id !== id) });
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

export function advanceProgress(b: Booking){
  const done = ADVANCE_ITEMS.filter((i) => b.advancing?.[i.key]).length;
  return { done, total: ADVANCE_ITEMS.length };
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

/** Nights in [from, from+days) with no live booking in any room. */
export function freeNights(from: string, days: number){
  const by = bookingsByDate();
  let free = 0;
  for(let i = 0; i < days; i++){
    const ds = addDays(from, i);
    if(!(by[ds] || []).some(isLive)) free++;
  }
  return free;
}

/* ---------- Example data ---------- */

export function loadExampleData(){
  const today = todayStr();
  const now = Date.now();
  const profile: VenueProfile = {
    name: state.profile.name || 'The Lantern',
    city: state.profile.city || 'Bristol',
    currency: state.profile.currency || 'GBP',
    rooms: [
      { id: 'main', name: 'Main room', capacity: 450 },
      { id: 'studio', name: 'Studio', capacity: 120 },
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
  const bk = (i: number, offset: number, status: BookingStatus, roomId: string, fee: number, ticket: number, adv: AdvanceKey[] = []): Booking => ({
    id: newId('bk'), artistId: artists[i].id, date: addDays(today, offset), roomId, status,
    loadIn: '16:00', doors: '19:00', setTime: roomId === 'main' ? '21:00' : '20:30', curfew: '23:00',
    dealType: fee >= 2000 ? 'versus' : 'flat', fee, deposit: Math.round(fee * 0.5), ticketPrice: ticket,
    advancing: Object.fromEntries(adv.map((k) => [k, true])), notes: '', createdAt: now, updatedAt: now,
  });
  const bookings = [
    bk(0, 0, 'confirmed', 'main', 2500, 22, ['contract', 'deposit', 'techRider', 'hospitality', 'guestList', 'marketing']),
    bk(1, 3, 'confirmed', 'studio', 800, 15, ['contract', 'deposit', 'techRider']),
    bk(2, 9, 'offer', 'main', 1800, 18),
    bk(3, 12, 'hold', 'main', 1500, 20),
    bk(4, 16, 'enquiry', 'studio', 600, 12),
    bk(2, 24, 'confirmed', 'main', 2000, 20, ['contract']),
    bk(3, -6, 'confirmed', 'main', 1500, 20, ['contract', 'deposit', 'techRider', 'hospitality', 'guestList', 'marketing']),
  ];
  commit({ v: 1, profile, artists: [...state.artists, ...artists], bookings: [...state.bookings, ...bookings] });
}
