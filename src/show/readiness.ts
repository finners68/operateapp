/* Show readiness — works out what is sorted, what is missing and what clashes.
   Plain rules with no app dependencies, so they can be tested on their own. */

export type AreaKey = 'travel' | 'stay' | 'ground' | 'venue' | 'technical' | 'prep';
export type ManualCheck = 'confirmed' | 'na';
export type AreaState = 'ready' | 'missing' | 'na';

export type Area = {
  key: AreaKey;
  label: string;
  /** Show page section that holds the detail. */
  section: string;
  state: AreaState;
  /** What is outstanding, worded as things to do. Empty once ready. */
  missing: string[];
  manual: ManualCheck | '';
};
export type Issue = { id: string; text: string; section: string };

export type ReadinessInput = {
  show: any;
  flights: any[];
  drivers: any[];
  /** Travel saved separately from the show, without ground transfers. */
  travelLegs: any[];
  groundLegs: any[];
  stayLegs: any[];
  checks?: Partial<Record<AreaKey, ManualCheck>>;
};

const DAY = 1440;
const text = (v: any) => String(v ?? '').trim();

/** Minutes past midnight from the start of a field: "17:30", "17:30 – 18:00". */
export function clock(v: any): number | null {
  const m = text(v).match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function dayNumber(ymd: any): number | null {
  const m = text(ymd).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : null;
}

/** Minutes from the start of the show day, so different days can be compared. */
function minutesFrom(showDate: any, date: any, time: any): number | null {
  const mins = clock(time);
  const base = dayNumber(showDate);
  if(mins == null || base == null) return null;
  return ((dayNumber(date) ?? base) - base) * DAY + mins;
}

type Trip = { id: string; label: string; from: string; to: string; dep: number | null; arr: number | null; status: string; delay: string };

const routeLabel = (from: string, to: string, fallback: string) =>
  (from && to ? `${from} → ${to}` : fallback);

function splitStamp(v: any): { date: string; time: string } {
  const [a = '', b = ''] = text(v).split(/[\sT]+/);
  return /^\d{4}-\d{2}-\d{2}/.test(a) ? { date: a, time: b } : { date: '', time: a };
}

function flightTrip(show: any, f: any): Trip {
  const dep = splitStamp(f.dep);
  const arr = splitStamp(f.arr);
  const from = text(f.from);
  const to = text(f.to);
  return {
    id: `flight:${f.id}`, from, to,
    label: routeLabel(from, to, text(f.code) || 'Flight'),
    dep: minutesFrom(show.date, dep.date || show.date, dep.time),
    arr: minutesFrom(show.date, arr.date || dep.date || show.date, arr.time),
    status: text(f.fstatus), delay: text(f.delay),
  };
}

function legTrip(show: any, l: any): Trip {
  const from = text(l.fromCode || l.from);
  const to = text(l.toCode || l.to);
  return {
    id: `leg:${l.id}`, from, to,
    label: routeLabel(from, to, text(l.title) || 'Journey'),
    dep: minutesFrom(show.date, l.date, l.start),
    arr: minutesFrom(show.date, l.endDate || l.date, l.end),
    status: text(l.fstatus), delay: text(l.delay),
  };
}

function driverTrip(show: any, d: any, i: number): Trip {
  const from = text(d.from);
  const to = text(d.to);
  return {
    id: `driver:${d.id || i}`, from, to,
    label: routeLabel(from, to, text(d.name) || 'Transfer'),
    dep: minutesFrom(show.date, d.date || show.date, d.time), arr: null, status: '', delay: '',
  };
}

const isArrangedLater = (d: any) => !!(d.noGround || d.arrangement === 'arrange_at_time');
const cancelled = (t: Trip) => /cancel/i.test(t.status);

/** Show-day times, with the small hours counted as the morning after. */
function showTimes(show: any) {
  const a = show.advance || {};
  const late = (m: number | null) => (m != null && m < 360 ? m + DAY : m);
  const set = late(clock(show.setTime));
  /* Other times only roll over for an after-midnight set or its curfew. */
  const early = (v: any) => (set != null && set >= DAY ? late(clock(v)) : clock(v));
  let end = clock(show.endTime);
  if(end != null && set != null) while(end < set) end += DAY;
  return { set, end, arrival: early(show.arrival), soundcheck: early(a.soundcheck), curfew: late(clock(a.curfew)) };
}

export function findIssues(input: ReadinessInput): Issue[] {
  const { show } = input;
  const issues: Issue[] = [];
  const add = (id: string, section: string, message: string) => issues.push({ id, section, text: message });
  const t = showTimes(show);
  const ground = [
    ...input.drivers.filter((d) => !isArrangedLater(d)).map((d, i) => driverTrip(show, d, i)),
    ...input.groundLegs.map((l) => legTrip(show, l)),
  ];
  const all = [...input.flights.map((f) => flightTrip(show, f)), ...input.travelLegs.map((l) => legTrip(show, l))];

  all.forEach((j) => {
    if(cancelled(j)) add(`${j.id}:cancelled`, 'travel', `${j.label} is cancelled`);
    else if(j.delay) add(`${j.id}:delay`, 'travel', `${j.label} is delayed`);
  });

  const trips = all.filter((j) => !cancelled(j));
  trips.forEach((j) => {
    if(j.dep != null && j.arr != null && j.arr < j.dep - 12 * 60) add(`${j.id}:order`, 'travel', `${j.label} arrives before it leaves`);
    if(t.set == null || j.dep == null) return;
    if(j.dep < t.set && j.arr != null){
      if(j.arr > t.set) add(`${j.id}:set`, 'travel', `${j.label} arrives after the set starts`);
      else if(t.arrival != null && j.arr > t.arrival) add(`${j.id}:arrival`, 'travel', `${j.label} arrives after your venue arrival time`);
    }
    if(t.end != null && j.dep >= t.set && j.dep < t.end) add(`${j.id}:end`, 'travel', `${j.label} leaves before the set ends`);
  });

  /* Only connections at the same place can clash: people may travel separately. */
  const same = (a: string, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
  trips.forEach((a) => {
    trips.forEach((b) => {
      if(a === b || !same(a.to, b.from) || a.dep == null || a.arr == null || b.dep == null) return;
      if(b.dep > a.dep && b.dep < a.arr) add(`${a.id}>${b.id}`, 'travel', `${b.label} leaves before ${a.label} arrives`);
    });
    ground.forEach((g) => {
      const meets = same(a.to, g.from) || /^airport$/i.test(g.from);
      if(!meets || a.dep == null || a.arr == null || g.dep == null) return;
      if(g.dep > a.dep && g.dep < a.arr) add(`${a.id}>${g.id}`, 'travel', `${g.label} pickup is before ${a.label} arrives`);
    });
  });

  if(t.soundcheck != null && t.arrival != null && t.soundcheck < t.arrival) add('soundcheck:arrival', 'venue', 'Sound check is before venue arrival');
  if(t.soundcheck != null && t.set != null && t.soundcheck > t.set) add('soundcheck:set', 'venue', 'Sound check is after the set starts');
  if(t.arrival != null && t.set != null && t.arrival > t.set) add('arrival:set', 'venue', 'Venue arrival is after the set starts');
  if(t.curfew != null && t.end != null && t.end > t.curfew) add('curfew', 'venue', 'The set runs past curfew');

  const h = show.hotel || {};
  const checkin = dayNumber(h.checkin);
  const checkout = dayNumber(h.checkout);
  if(checkin != null && checkout != null && checkout < checkin) add('hotel:dates', 'stay', 'Hotel check-out is before check-in');
  const showDay = dayNumber(show.date);
  if(checkin != null && showDay != null && checkin > showDay) add('hotel:late', 'stay', 'Hotel check-in is after show day');
  return issues;
}

function missingFor(input: ReadinessInput): Record<AreaKey, string[]> {
  const { show } = input;
  const a = show.advance || {};
  const h = show.hotel || {};
  const trips = [...input.flights.map((f) => flightTrip(show, f)), ...input.travelLegs.map((l) => legTrip(show, l))];
  const untimed = trips.filter((t) => t.dep == null);
  const rides = [
    ...input.drivers.filter((d) => !isArrangedLater(d)).map((d, i) => ({ trip: driverTrip(show, d, i), driver: text(d.name || d.phone) })),
    ...input.groundLegs.filter((l) => !isArrangedLater(l)).map((l) => ({ trip: legTrip(show, l), driver: text(l.driverName || l.operator) })),
  ];
  const todo = (show.checklist || []).filter((c: any) => !c.done).length;
  const need = (...rows: [unknown, string][]) => rows.filter(([have]) => !have).map(([, label]) => label);

  return {
    travel: trips.length ? untimed.map((t) => `departure time for ${t.label}`) : ['travel'],
    stay: h.name || h.address
      ? need([h.checkin, 'check-in date'])
      : (input.stayLegs.length ? [] : ['accommodation']),
    ground: rides.length || input.drivers.length || input.groundLegs.length
      ? rides.flatMap(({ trip, driver }) => [
        ...(trip.dep == null ? [`pickup time for ${trip.label}`] : []),
        ...(driver ? [] : [`driver for ${trip.label}`]),
      ])
      : ['ground transport'],
    venue: need([text(show.venue), 'venue'], [text(show.venueAddr || show.venuePostcode), 'address'], [show.arrival, 'arrival time'], [show.setTime, 'set time']),
    technical: need([text(a.soundcheck), 'sound check'], [text(a.stage), 'stage']),
    prep: (show.checklist || []).length ? (todo ? [`${todo} checklist item${todo === 1 ? '' : 's'}`] : []) : ['checklist'],
  };
}

const AREAS: { key: AreaKey; label: string; section: string }[] = [
  { key: 'travel', label: 'Travel', section: 'travel' },
  { key: 'stay', label: 'Accommodation', section: 'stay' },
  { key: 'ground', label: 'Ground transport', section: 'travel' },
  { key: 'venue', label: 'Venue details', section: 'venue' },
  { key: 'technical', label: 'Technical', section: 'venue' },
  { key: 'prep', label: 'Day preparation', section: 'prep' },
];

/** "Add arrival time and set time", "Finish 2 checklist items". */
export function missingText(area: Pick<Area, 'key' | 'missing'>): string {
  const { missing } = area;
  if(!missing.length) return '';
  const verb = area.key === 'prep' && missing[0] !== 'checklist' ? 'Finish' : 'Add';
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0];
  return `${verb} ${list}`;
}

export function buildReadiness(input: ReadinessInput) {
  const checks = input.checks || {};
  const gaps = missingFor(input);
  const areas: Area[] = AREAS.map((def) => {
    const manual = checks[def.key] || '';
    const hasHotel = !!(input.show.hotel?.name || input.show.hotel?.address);
    const notNeeded = manual === 'na' || (!manual && def.key === 'stay' && !!input.show.noAccommodation && !hasHotel && !input.stayLegs.length);
    const missing = manual || notNeeded ? [] : gaps[def.key];
    return { ...def, manual, missing, state: notNeeded ? 'na' : missing.length ? 'missing' : 'ready' };
  });
  const needed = areas.filter((x) => x.state !== 'na');
  const ready = needed.filter((x) => x.state === 'ready').length;
  const rank = { missing: 0, ready: 1, na: 2 };
  return {
    /* Outstanding first, then done, then not needed. */
    areas: areas.slice().sort((x, y) => rank[x.state] - rank[y.state]),
    ready,
    total: needed.length,
    percent: needed.length ? Math.round((ready / needed.length) * 100) : 100,
    issues: findIssues(input),
  };
}

export type Deadline = { id: string; at: number; label: string };

/** Reminders still to come, plus schedule steps named as deadlines. */
export function upcomingDeadlines(show: any, reminders: any[], now: number): Deadline[] {
  const rows: Deadline[] = (reminders || [])
    .filter((r) => r && r.showId === show.id && !r.fired && Number(r.at) > now)
    .map((r) => ({ id: `r:${r.id}`, at: Number(r.at), label: r.kind === 'usb' ? 'Pack your USB' : (text(r.label) || 'Reminder') }));
  (show.timeline || []).forEach((s: any) => {
    if(!s || s.done || !/\b(deadline|due|cut[- ]?off)\b/i.test(text(s.title))) return;
    const at = new Date(`${s.date || show.date}T${clock(s.time) == null ? '23:59' : text(s.time).slice(0, 5).padStart(5, '0')}`).getTime();
    if(at > now) rows.push({ id: `s:${s.id}`, at, label: text(s.title) });
  });
  return rows.sort((a, b) => a.at - b.at);
}
