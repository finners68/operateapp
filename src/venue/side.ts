/* Which side of Operate this device shows: the artist side (default) or the
   venue side. Stored per device; no imports so the nav layer can use it freely. */

export type Side = 'artist' | 'venue';

const KEY = 'operate_side';
const listeners = new Set<() => void>();

export const VENUE_TABS = Object.freeze([
  { id: 'home', label: 'Home', icon: 'home', hint: 'Tonight, what needs a reply and what to advance' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar', hint: 'Booked, held and free nights' },
  { id: 'shows', label: 'Shows', icon: 'music', hint: 'Every booking, from enquiry to confirmed' },
  { id: 'artists', label: 'Artists', icon: 'mic', hint: 'Artists you book and their agents' },
]);

let cached: Side | null = null;

export function getSide(): Side {
  if(cached) return cached;
  try{
    cached = (typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'venue') ? 'venue' : 'artist';
  }catch(_){
    cached = 'artist';
  }
  return cached;
}

export function isVenueSide(){
  return getSide() === 'venue';
}

export function setSide(side: Side){
  cached = side === 'venue' ? 'venue' : 'artist';
  try{ localStorage.setItem(KEY, cached); }catch(_){}
  listeners.forEach((fn) => fn());
  const w: any = typeof window !== 'undefined' ? window : null;
  if(w && typeof w.notifyStore === 'function') w.notifyStore();
}

export function subscribeSide(fn: () => void){
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
