/* The sections of a shared show, in the same order and with the same markup as the
   artist's own show page (src/show), plus Messages. Both sides see the same sections;
   `me` decides what each can add, answer or confirm. Nothing private to the venue is
   shown here unless `me` is the venue. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { call } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { openReachSheet } from '../show/Contacts.jsx';
import { NoteItemsEditor } from '../show/NoteItems.jsx';
import { LiveTimelineStepRow, TimelineDayRow } from '../show/timelineShared.jsx';
import { CompactAddRow, EmptyTap, FieldTx, Icon, PrepBlock, Subsection, setFold } from '../show/ui.jsx';
import {
  CHECKS, DEAL_LABEL, acknowledge, answerRider, artistById, askForChange, checksFor, getVenue, guestCount, keepAsIs,
  markSeen, progress, removeItem, roomById, runningOrder, saveBooking, saveNotes, sendMessage, setNotNeeded, showContacts,
  showInfo, showMinutes, toggleArrived, toggleStep, unreadFor,
  type AckKey, type Arrival, type Booking, type BookingList, type Check, type DealType, type FeedItem, type Party,
  type RiderItem, type SectionKey, type ShowFile, type Stay, type Transfer,
} from './venueStore.js';
import { Field, Seg, num } from './VenueSheets.jsx';
import { fmtDay, fmtMoney, openConfirm, openVenueSheet, venueToast } from './ui.jsx';

export type Side = { b: Booking; me: Party };

export const SECTIONS: { key: SectionKey; title: string; icon: string; className?: string }[] = [
  { key: 'overview', title: 'Overview', icon: 'home' },
  { key: 'travel', title: 'Travel', icon: 'plane' },
  { key: 'stay', title: 'Stay', icon: 'bed' },
  { key: 'venue', title: 'Venue', icon: 'pin', className: 'show-venue-panel' },
  { key: 'contacts', title: 'Contacts', icon: 'users' },
  { key: 'prep', title: 'Day prep', icon: 'checkList', className: 'is-mid' },
  { key: 'files', title: 'Files', icon: 'file' },
  { key: 'deal', title: 'Fee & deal', icon: 'coins', className: 'is-quiet' },
  { key: 'messages', title: 'Messages', icon: 'chat' },
];
const TITLE = {
  ...Object.fromEntries(SECTIONS.map((s) => [s.key, s.title])), rider: 'Rider', guests: 'Guest list',
} as Record<SectionKey, string>;
/** Rider and guest list are worked through on Day prep. */
const pageOf = (s: SectionKey): SectionKey => (s === 'rider' || s === 'guests' ? 'prep' : s);

export const foldId = (b: Booking, s: SectionKey) => `vs-${b.id}-${s}`;

/** Desktop shows one section at a time (tabs); the phone page is an accordion. */
export function openSection(b: Booking, target: SectionKey){
  const section = pageOf(target);
  if(window.matchMedia('(min-width:900px)').matches){
    SECTIONS.forEach((s) => setFold(foldId(b, s.key), s.key === section));
  }else{
    setFold(foldId(b, section), true);
    requestAnimationFrame(() => document.getElementById(`fold-${foldId(b, section)}`)?.scrollIntoView({ block: 'start' }));
  }
  call('haptic');
}

export function partyName(b: Booking, who: Party){
  return who === 'venue' ? getVenue().profile.name || 'The venue' : artistById(b.artistId)?.name || 'The artist';
}
const other = (me: Party): Party => (me === 'venue' ? 'artist' : 'venue');

const ADD_TITLE: Record<string, string> = {
  runSheet: 'Add to timeline', transfers: 'Add transport', stays: 'Add hotel', arrivals: 'Add travel',
  party: 'Add person', contacts: 'Add contact', rider: 'Add request', guests: 'Add guest',
};
function openItem({ b, me }: Side, list: BookingList, itemId?: string, preset?: Record<string, string>){
  openVenueSheet(itemId ? ADD_TITLE[list].replace(/^Add( to)?/, 'Edit') : ADD_TITLE[list], 'venue.item', { id: b.id, me, list, itemId, preset });
}
const editShow = (b: Booking) => openVenueSheet('Edit show', 'venue.booking', { id: b.id });
const editInfo = (b: Booking) => openVenueSheet('Venue info for this show', 'venue.houseInfo', { id: b.id });

/* ---------- Confirming a part of the show ---------- */

const ASK_CONFIRM: Record<AckKey, string> = {
  times: 'Do these times work?', transport: 'Does this transport work?', stay: 'Is this hotel right?', venue: 'Got everything you need?',
};

/** The artist confirms what the venue has put in, or asks for a change. */
function Confirm({ b, me, k }: Side & { k: AckKey }){
  const [asking, setAsking] = useState(false);
  const check = checksFor(b).find((c) => c.key === k)!;
  const ask = b.asks[k];
  const added = !!ask || check.state === 'ready' || check.waitingOn === 'artist';
  if(!b.sharedAt || !added || check.state === 'na') return null;
  const ok = !!b.acks[k];
  if(ask){
    return (
      <div className="venue-confirm is-ask">
        <Icon name="chat" size={16} />
        <span>{me === 'venue' ? partyName(b, 'artist') : 'You'} asked: “{ask}”</span>
        {me === 'venue' ? <div className="venue-confirm-btns"><button type="button" className="cta-outline secondary" onClick={() => { keepAsIs(b.id, k); venueToast('Sent back to confirm'); }}>Keep as it is</button></div> : null}
      </div>
    );
  }
  if(me === 'venue'){
    return <div className={`venue-confirm${ok ? ' is-ok' : ''}`}><Icon name={ok ? 'check' : 'clock'} size={16} /><span>{ok ? `${partyName(b, 'artist')} confirmed this` : `Waiting for ${partyName(b, 'artist')} to confirm`}</span></div>;
  }
  if(asking){
    return (
      <form className="venue-composer" onSubmit={(e) => {
        e.preventDefault();
        const text = String(new FormData(e.currentTarget).get('text') || '');
        if(!text.trim()) return;
        askForChange(b.id, k, text);
        setAsking(false);
        venueToast('Change request sent');
      }}>
        <input className="input" name="text" autoFocus aria-label={`Change to ${check.label.toLowerCase()}`} placeholder="What needs to change?" autoComplete="off" />
        <button type="submit" className="cta-solid">Send</button>
        <button type="button" className="link-btn plain" onClick={() => setAsking(false)}>Cancel</button>
      </form>
    );
  }
  return (
    <div className={`venue-confirm${ok ? ' is-ok' : ''}`}>
      <Icon name={ok ? 'check' : 'clock'} size={16} />
      <span>{ok ? 'You confirmed this' : ASK_CONFIRM[k]}</span>
      <div className="venue-confirm-btns">
        {ok ? null : <button type="button" className="cta-solid" onClick={() => { acknowledge(b.id, k); venueToast('Confirmed'); }}>Confirm</button>}
        <button type="button" className="cta-outline secondary" onClick={() => setAsking(true)}>Ask for a change</button>
      </div>
    </div>
  );
}

/* ---------- Overview ---------- */

function Block({ title, className, link, children }: { title: string; className?: string; link?: { label: string; onClick: () => void }; children: ReactNode }){
  return (
    <section className={`show-brief-block${className ? ` ${className}` : ''}`}>
      <div className="show-brief-head">
        <h3>{title}</h3>
        {link ? <button type="button" className="show-brief-link" onClick={link.onClick}>{link.label}</button> : null}
      </div>
      {children}
    </section>
  );
}

const STATE_ICON = { ready: 'check', waiting: 'clock', na: 'x' } as const;

function AreaRow({ b, me, c }: Side & { c: Check }){
  const [open, setOpen] = useState(false);
  const who = c.waitingOn === me ? 'Waiting on you' : c.waitingOn ? `Waiting on ${partyName(b, c.waitingOn)}` : '';
  /* "Artist to confirm" already says who. */
  const detail = !who ? c.detail : c.detail === 'Added. Artist to confirm' ? who : `${who} · ${c.detail}`;
  const off = !!b.na[c.key];
  return (
    <li className={`show-brief-area is-${c.state === 'waiting' ? 'missing' : c.state}`}>
      <div className="show-brief-row">
        <button type="button" className="show-brief-main" onClick={() => openSection(b, c.section)}>
          <span className="show-brief-state" aria-hidden="true"><Icon name={STATE_ICON[c.state]} size={14} /></span>
          <span className="show-brief-text"><b>{c.label}</b><span>{detail}</span></span>
        </button>
        {c.owner === me ? <button type="button" className="show-brief-link" aria-expanded={open} aria-label={`Change status for ${c.label}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button> : null}
      </div>
      {open ? (
        <div className="show-brief-options" role="group" aria-label={`${c.label} status`}>
          {([[false, 'Needed'], [true, 'Not needed']] as const).map(([v, l]) => (
            <button key={l} type="button" className={`chip${off === v ? ' on' : ''}`} aria-pressed={off === v} onClick={() => { if(off !== v) setNotNeeded(b.id, me, c.key, v); setOpen(false); }}>{l}</button>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function Readiness({ b, me }: Side){
  if(b.status === 'cancelled') return <Block title="Show readiness" className="is-lead"><p className="show-brief-empty">This show is cancelled.</p></Block>;
  const { done, total } = progress(b);
  const pct = total ? Math.round(done / total * 100) : 100;
  const rank = (c: Check) => (c.waitingOn === me ? 0 : c.waitingOn ? 1 : c.state === 'ready' ? 2 : 3);
  return (
    <Block title="Show readiness" className="is-lead">
      <div className="show-brief-progress">
        <b>{done} of {total} ready</b>
        <span className={`show-brief-bar${pct === 100 ? ' is-full' : ''}`} role="progressbar" aria-label="Advancing progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></span>
      </div>
      <ul className="show-brief-areas">
        {checksFor(b).sort((x, y) => rank(x) - rank(y)).map((c) => <AreaRow key={c.key} b={b} me={me} c={c} />)}
      </ul>
    </Block>
  );
}

type Person = { id: string; role: string; name: string; phone: string; journey?: string; email?: string; edit?: () => void };

function people(s: Side): Record<'venue' | 'artist' | 'drivers' | 'hotel', Person[]> {
  const { b, me } = s;
  const from = (who: Party): Person[] => showContacts(b).filter((c) => c.by === who).map((c) => ({
    id: c.id, role: c.role || 'Contact', name: c.name, phone: c.phone,
    edit: c.by === me && b.contacts.includes(c) ? () => openItem(s, 'contacts', c.id) : undefined,
  }));
  /* The agent is the venue's own contact, so only the venue sees them. */
  const a = me === 'venue' ? artistById(b.artistId) : null;
  const agent: Person[] = a?.agentName ? [{ id: 'agent', role: 'Agent', name: a.agentName, phone: a.agentPhone, email: a.agentEmail, edit: () => openVenueSheet('Edit artist', 'venue.artist', { id: a.id }) }] : [];
  return {
    venue: from('venue'),
    artist: [...from('artist'), ...agent],
    drivers: byTime(b.transfers).filter((t) => t.driver || t.phone).map((t, i) => ({
      id: t.id, role: `Driver ${i + 1}`, name: t.driver || 'Driver', phone: t.phone, journey: `${t.from} → ${t.to} · ${t.time}`,
      edit: me === 'venue' ? () => openItem(s, 'transfers', t.id) : undefined,
    })),
    hotel: b.stays.map((h) => ({ id: h.id, role: 'Reception', name: h.name, phone: h.phone, edit: me === 'venue' ? () => openItem(s, 'stays', h.id) : undefined })),
  };
}

const reach = (p: Person, intent: 'call' | 'message') => openReachSheet({ ...p, whatsapp: '', notes: '', kind: 'contact' }, intent);

function KeyContacts(s: Side){
  const g = people(s);
  /* The other side's people first: those are the ones you need to call. */
  const all = [...g[other(s.me)], ...g[s.me], ...g.drivers, ...g.hotel];
  const shown = [...all.filter((p) => p.phone), ...all.filter((p) => !p.phone)].slice(0, 4);
  return (
    <Block title="Key contacts" link={{ label: all.length > shown.length ? `All ${all.length}` : all.length ? 'View' : 'Add', onClick: () => openSection(s.b, 'contacts') }}>
      {shown.length ? (
        <ul className="show-brief-people">
          {shown.map((p) => (
            <li key={p.id} className="show-brief-row">
              <span className="show-brief-text"><b>{p.name}</b><span>{p.role}</span></span>
              {p.phone ? (
                <>
                  <button type="button" className="show-brief-act" title="Call" aria-label={`Call ${p.name}`} onClick={() => reach(p, 'call')}><Icon name="phone" size={16} /></button>
                  <button type="button" className="show-brief-act" title="Message" aria-label={`Message ${p.name}`} onClick={() => reach(p, 'message')}><Icon name="chat" size={16} /></button>
                </>
              ) : <span className="show-brief-none">No number</span>}
            </li>
          ))}
        </ul>
      ) : <p className="show-brief-empty">No contacts yet.</p>}
    </Block>
  );
}

const noteItems = (notes: string) => notes.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean).map((text, i) => ({ id: `n${i}`, text }));

function ImportantNotes({ b, me }: Side){
  const notes: [string, SectionKey][] = [
    ...(me === 'venue' ? noteItems(b.notes).map((n): [string, SectionKey] => [n.text, 'prep']) : []),
    [showInfo(b, 'loadInInfo'), 'venue'], [showInfo(b, 'access'), 'venue'],
  ].filter(([t]) => t) as [string, SectionKey][];
  return (
    <Block title="Important notes" link={{ label: notes.length ? 'View' : 'Add', onClick: () => openSection(b, me === 'venue' ? 'prep' : 'venue') }}>
      {notes.length ? (
        <ul className="show-brief-notes">{notes.slice(0, 3).map(([t, to], i) => <li key={i}><button type="button" onClick={() => openSection(b, to)}>{t}</button></li>)}</ul>
      ) : <p className="show-brief-empty">No notes yet.</p>}
    </Block>
  );
}

function KeyFiles({ b }: Side){
  const files = b.files.slice(0, 4);
  return (
    <Block title="Key files" link={{ label: b.files.length > 4 ? `All ${b.files.length}` : files.length ? 'View' : 'Add', onClick: () => openSection(b, 'files') }}>
      {files.length ? (
        <ul className="show-brief-files">{files.map((f) => <li key={f.id}><button type="button" onClick={() => openFile(f)}><Icon name="file" size={15} /><span>{f.name}</span></button></li>)}</ul>
      ) : <p className="show-brief-empty">No files yet.</p>}
    </Block>
  );
}

function Latest({ b, me }: Side){
  if(!b.sharedAt) return null;
  const unread = unreadFor(b, me);
  return (
    <Block title={unread ? `Messages · ${unread} new` : 'Messages'} link={{ label: 'View', onClick: () => openSection(b, 'messages') }}>
      <ul className="venue-latest">
        {b.feed.slice(-3).reverse().map((f) => <li key={f.id}><b>{f.by === me ? 'You' : partyName(b, f.by)}</b> {f.text}<small>{when(f.at)}</small></li>)}
      </ul>
    </Block>
  );
}

/* ---------- Timeline ---------- */

function byTime<T extends { date: string; time: string }>(list: T[]): T[] {
  return list.slice().sort((a, z) => (a.date + a.time).localeCompare(z.date + z.time));
}

const TRAVEL_ICON: Record<string, string> = { Flight: 'plane', Train: 'train', Car: 'car', 'Tour bus': 'bus' };

type Step = { id: string; kind: string; icon: string; title: string; time: string; date: string; sub?: string; from?: string; to?: string; endTime?: string; done: boolean; open: () => void };

function timelineSteps(s: Side): Step[] {
  const { b, me } = s;
  const mine = (list: BookingList, id: string, section: SectionKey, owner: Party = 'venue') => () => (me === owner ? openItem(s, list, id) : openSection(b, section));
  const time = () => (me === 'venue' ? editShow(b) : undefined);
  const steps: Omit<Step, 'done'>[] = [
    ...b.arrivals.map((a) => ({ id: a.id, kind: a.how === 'Flight' ? 'flight' : 'transport', icon: TRAVEL_ICON[a.how] || 'car', title: a.how, from: a.from, to: a.to, sub: a.ref, time: a.time, date: a.date, open: mine('arrivals', a.id, 'travel', 'artist') })),
    ...b.transfers.map((t) => ({ id: t.id, kind: 'transport', icon: 'car', title: 'Drive', from: t.from, to: t.to, sub: t.driver, time: t.time, date: t.date, open: mine('transfers', t.id, 'travel') })),
    ...b.stays.map((h) => ({ id: h.id, kind: 'hotel', icon: 'bed', title: h.name, sub: 'Check-in', time: '', date: h.checkIn || b.date, open: mine('stays', h.id, 'stay') })),
    ...([['loadIn', 'arrival', 'pin', 'Load-in'], ['soundcheck', 'advance', 'music', 'Sound check'], ['doors', 'custom', 'clock', 'Doors'], ['curfew', 'advance', 'clock', 'Curfew']] as const)
      .filter(([k]) => b[k]).map(([k, kind, icon, title]) => ({ id: k, kind, icon, title, time: b[k], date: b.date, open: time })),
    ...(b.setTime ? [{ id: 'setTime', kind: 'set', icon: 'music', title: partyName(b, 'artist'), time: b.setTime, endTime: b.setEnd, date: b.date, open: time }] : []),
    ...b.runSheet.map((r) => ({ id: r.id, kind: 'custom', icon: 'clock', title: r.label, time: r.time, date: b.date, open: mine('runSheet', r.id, 'overview') })),
  ];
  /* A check-in has no time, so it follows whatever brings them to the hotel. */
  const at = (x: Omit<Step, 'done'>) => {
    if(x.kind !== 'hotel') return showMinutes(x.time) ?? 0;
    const ride = b.transfers.find((t) => t.date === x.date && /hotel/i.test(t.to));
    return ride ? (showMinutes(ride.time) ?? 0) + 1 : 0;
  };
  return steps.map((x) => ({ ...x, done: !!b.done[x.id] })).sort((x, z) => x.date.localeCompare(z.date) || at(x) - at(z));
}

function Timeline(s: Side){
  const { b, me } = s;
  const steps = timelineSteps(s);
  const days = steps.map((x) => x.date).filter((d, i, all) => all.indexOf(d) === i);
  const add = me === 'venue' ? () => openItem(s, 'runSheet') : undefined;
  return (
    <section className="show-day-overview is-embedded">
      <Subsection id={`vs-${b.id}-tl`} title="Show timeline" addLabel="Add" onAdd={add} defaultOpen>
        {steps.length ? (
          <div className="timeline show-day-timeline tl-preview">
            {days.map((d) => [
              <TimelineDayRow key={d} label={fmtDay(d)} />,
              ...steps.filter((x) => x.date === d).map((x) => <LiveTimelineStepRow key={x.id} step={x} live={null} onToggle={() => toggleStep(b.id, x.id)} onOpen={() => x.open()} />),
            ])}
          </div>
        ) : <EmptyTap icon="clock" title="No schedule yet" sub={me === 'venue' ? 'Add show details — this overview fills in automatically' : 'This fills in as the venue adds times'} onClick={() => { if(me === 'venue') editShow(b); }} />}
        <Confirm b={b} me={me} k="times" />
      </Subsection>
    </section>
  );
}

function Overview(s: Side){
  return (
    <div className="show-brief">
      <div className="show-brief-side">
        <Readiness {...s} />
        <Latest {...s} />
        <KeyContacts {...s} />
        <ImportantNotes {...s} />
        <KeyFiles {...s} />
      </div>
      <div className="show-brief-timeline"><Timeline {...s} /></div>
    </div>
  );
}

/* ---------- Travel ---------- */

type Journey = {
  icon: string; title: string; date: string; from: string; to: string; infoHead: string; facts: [string, string][];
  tableHead: string; cols: string[]; rows: string[][]; driver?: boolean; notes?: string; onEdit?: () => void; onRemove?: () => void;
};

/** Same markup as the engine's driverCard / flightLine, so it takes the same styles. */
function JourneyCard(j: Journey){
  const cell = ['flight-pax-name', 'flight-pax-seat', 'flight-pax-boarding', 'flight-pax-refcell'];
  return (
    <div className="card flush flight-card-wrap"><div className="flight-block">
      <div className="flight-card-body flight-card-flight">
        <div className="flight-card-header">
          <div className="flight-card-header-route">
            <div className="flight-card-title">
              <span className="flight-journey-ic"><Icon name={j.icon} size={17} /></span>
              <div className="flight-journey-heading"><b className="flight-journey-code">{j.title}</b> <span className="flight-journey-date">{j.date}</span></div>
            </div>
          </div>
          <div className="flight-card-header-info"><div className="flight-pax-head">{j.infoHead}</div></div>
          <div className="flight-card-header-pax"><div className="flight-pax-head">{j.tableHead}</div></div>
          <div className="flight-card-header-tools">
            {j.onEdit ? <button type="button" className="flight-card-tool" title="Edit" aria-label={`Edit ${j.title.toLowerCase()}, ${j.from} to ${j.to}`} onClick={j.onEdit}><Icon name="edit" size={15} /></button> : null}
            {j.onRemove ? <button type="button" className="flight-card-tool is-danger" title="Remove" aria-label={`Remove ${j.title.toLowerCase()}, ${j.from} to ${j.to}`} onClick={j.onRemove}><Icon name="trash" size={15} /></button> : null}
          </div>
        </div>
        <div className="flight-journey-main">
          <div className="flight-card-route" dangerouslySetInnerHTML={{ __html: call('travelRouteFromPlaces', j.from || '—', j.to || '—', j.icon, '', '') || '' }} />
        </div>
        <div className={`flight-pax-wrap${j.driver ? ' ground-facts' : ''}`}>
          <div className={`flight-pax-preview${j.driver ? ' is-driver' : ''}`}>
            <div className="flight-pax-col-labels" aria-hidden="true">{j.cols.map((c) => <span key={c}>{c}</span>)}</div>
            {j.rows.map((r, i) => <div className="flight-pax-row is-compact" key={i}>{r.map((v, n) => <div key={n} className={cell[n]}>{v || '—'}</div>)}</div>)}
          </div>
        </div>
        <div className="flight-journey-side">
          {j.facts.filter(([, v]) => v).map(([k, v]) => <div className="flight-side-kv" key={k}><div className="flight-side-k">{k}</div><div className="flight-side-v">{v}</div></div>)}
        </div>
      </div>
    </div></div>
  );
}

function confirmRemove({ b, me }: Side, list: BookingList, id: string, what: string){
  openConfirm({
    key: `venue-rm-${id}`, title: `Remove ${what}?`, label: 'Remove', danger: true, msg: 'It will be removed for both sides. This cannot be undone.',
    onConfirm: () => { removeItem(b.id, me, list, id); venueToast('Removed', 'trash'); },
  });
}

function transferCard(s: Side, t: Transfer): Journey {
  const mine = s.me === 'venue';
  return {
    icon: 'car', title: 'Drive', date: fmtDay(t.date), from: t.from, to: t.to, infoHead: 'Trip info', facts: [['Departure', t.time]],
    tableHead: 'Driver info', cols: ['Name', 'Number', 'Vehicle'], rows: [[t.driver, t.phone, t.vehicle]], driver: true,
    onEdit: mine ? () => openItem(s, 'transfers', t.id) : undefined, onRemove: mine ? () => confirmRemove(s, 'transfers', t.id, 'this transport') : undefined,
  };
}

function arrivalCard(s: Side, a: Arrival): Journey {
  const mine = s.me === 'artist';
  return {
    icon: TRAVEL_ICON[a.how] || 'car', title: a.how, date: fmtDay(a.date), from: a.from, to: a.to, infoHead: `${a.how === 'Flight' ? 'Flight' : 'Trip'} info`,
    facts: [[a.how === 'Flight' ? 'Flight No.' : 'Service', a.ref], ['Arrival', a.time]],
    tableHead: 'Passengers', cols: ['Name', 'Role'], rows: s.b.party.length ? s.b.party.map((p) => [p.name, p.role]) : [['', '']],
    onEdit: mine ? () => openItem(s, 'arrivals', a.id) : undefined, onRemove: mine ? () => confirmRemove(s, 'arrivals', a.id, 'this travel') : undefined,
  };
}

function PickButton({ icon, title, sub, onClick }: { icon: string; title: string; sub: string; onClick: () => void }){
  return <button type="button" className="edit-section-btn add-travel-mode-btn" onClick={onClick}><Icon name={icon} size={16} /><span><b>{title}</b><small>{sub}</small></span></button>;
}

function Travel(s: Side){
  const { b, me } = s;
  const [tab, setTab] = useState('all');
  const legs = byTime([
    ...b.transfers.map((t) => ({ id: t.id, tab: 'Ground', date: t.date, time: t.time, card: transferCard(s, t) })),
    ...b.arrivals.map((a) => ({ id: a.id, tab: ({ Flight: 'Flights', Train: 'Trains' } as Record<string, string>)[a.how] || 'Ground', date: a.date, time: a.time, card: arrivalCard(s, a) })),
  ]);
  const tabs = legs.map((l) => l.tab).filter((t, i, all) => all.indexOf(t) === i);
  const active = tabs.includes(tab) ? tab : 'all';
  const add = () => openItem(s, me === 'venue' ? 'transfers' : 'arrivals');
  return (
    <>
      {legs.length ? (
        <div className="show-travel-types">
          <div className="show-travel-type-chips chips shows-filter-chips" role="tablist" aria-label="Travel type">
            {['all', ...tabs].map((t) => <button key={t} type="button" role="tab" aria-selected={active === t} className={`chip cta-filter-chip${active === t ? ' on' : ''}`} onClick={() => { setTab(t); call('haptic'); }}>{t === 'all' ? 'All' : t}</button>)}
            <button type="button" className="chip cta-filter-chip show-travel-add-chip" aria-label="Add travel" onClick={add}><Icon name="plus" size={16} /></button>
          </div>
          <div className="show-travel-type-panel show-subsection-body" role="tabpanel">
            {legs.filter((l) => active === 'all' || l.tab === active).map((l) => <JourneyCard key={l.id} {...l.card} />)}
          </div>
        </div>
      ) : (
        <div className="show-travel-empty"><div className="add-travel-picker"><div className="edit-section-grid add-travel-mode-grid" style={{ marginBottom: 0 }}>
          {me === 'venue'
            ? <PickButton icon="car" title="Drive" sub="Pickups, times and driver details" onClick={add} />
            : ([['plane', 'Flight', 'Number and arrival time'], ['train', 'Train', 'Station and arrival time'], ['car', 'Car', 'When you’ll arrive'], ['bus', 'Tour bus', 'When you’ll arrive']] as const)
              .map(([icon, how, sub]) => <PickButton key={how} icon={icon} title={how} sub={sub} onClick={() => openItem(s, 'arrivals', undefined, { how })} />)}
        </div></div></div>
      )}
      <Confirm b={b} me={me} k="transport" />
      <div className="venue-gap">
        <Bucket title="Who’s travelling" icon="users" empty={me === 'artist' ? 'Add everyone coming, for rooms, meals and passes.' : 'The artist hasn’t said who is coming yet.'}
          people={b.party.map((p) => ({ id: p.id, role: p.name, name: p.role, phone: '', edit: me === 'artist' ? () => openItem(s, 'party', p.id) : undefined }))} />
        {me === 'artist' ? <div className="show-contacts-edit-footer"><button type="button" className="quiet-add" onClick={() => openItem(s, 'party')}>Add person</button></div> : null}
      </div>
    </>
  );
}

/* ---------- Stay ---------- */

function StayCard({ h, ...s }: Side & { h: Stay }){
  const mine = s.me === 'venue';
  const dates = [h.checkIn, h.checkOut].filter(Boolean).map(fmtDay).join(' → ');
  return (
    <div {...(mine ? { ...clickableProps, onClick: () => openItem(s, 'stays', h.id) } : {})} className="card flush show-stay-card">
      <div className="show-stay-head">
        <span className="show-stay-head-ic" aria-hidden="true"><Icon name="bed" size={18} /></span>
        <span className="show-stay-head-title">Accommodation</span>
      </div>
      <div className="show-stay-main">
        <div className="show-stay-body">
          <div className="show-stay-name">{h.name}</div>
          {h.address ? <div className="show-stay-addr">{h.address}</div> : null}
          {dates ? <div className="show-stay-meta">{dates}</div> : null}
          {h.ref ? <div className="show-stay-meta">Ref {h.ref}</div> : null}
        </div>
        {h.address ? <button type="button" className="show-stay-maps" title="Open in Maps" onClick={(e) => { e.stopPropagation(); call('openMaps', `${h.name}, ${h.address}`); }}><Icon name="map" size={16} /> Maps</button> : null}
      </div>
      {h.phone ? <div {...clickableProps} className="show-stay-extra" onClick={(e: any) => { e.stopPropagation(); call('callNumber', h.phone); }}>{h.phone}</div> : null}
      {h.notes ? <div className="info-line" style={{ alignItems: 'flex-start' }}><div className="ic"><Icon name="note" size={17} /></div><div className="tx"><div className="k">Room notes</div><div className="v note-item-read">{h.notes}</div></div></div> : null}
    </div>
  );
}

function StaySection(s: Side){
  const { b, me } = s;
  if(!b.stays.length){
    if(me === 'artist') return <CompactAddRow label="The venue hasn’t added a hotel yet." />;
    return (
      <div className="show-travel-empty show-stay-empty"><div className="add-travel-picker add-stay-picker"><div className="edit-section-grid add-travel-mode-grid add-stay-mode-grid" style={{ marginBottom: 0 }}>
        <PickButton icon="bed" title="Hotel" sub="Name, address, dates and booking reference" onClick={() => openItem(s, 'stays')} />
      </div></div></div>
    );
  }
  return (
    <>
      {b.stays.map((h) => <StayCard key={h.id} h={h} b={b} me={me} />)}
      <Confirm b={b} me={me} k="stay" />
      {me === 'venue' ? <div className="show-contacts-edit-footer"><button type="button" className="quiet-add" onClick={() => openItem(s, 'stays')}>Add another hotel</button></div> : null}
    </>
  );
}

/* ---------- Venue ---------- */

function InfoRow({ icon, label, value, extra }: { icon: string; label: string; value?: string; extra?: ReactNode }){
  if(!value) return null;
  return (
    <div className="info-line show-venue-row is-block">
      <div className="ic"><Icon name={icon} size={16} /></div>
      <div className="tx" style={{ width: '100%' }}><div className="k">{label}</div><div className="v" style={{ whiteSpace: 'pre-wrap' }}>{value}</div></div>
      {extra || null}
    </div>
  );
}

function Mini({ title, onEdit, children }: { title: string; onEdit?: () => void; children: ReactNode }){
  return (
    <div className="show-adv-mini">
      <div className="show-adv-mini-head"><span>{title}</span>{onEdit ? <button type="button" className="add" onClick={onEdit}>Edit</button> : null}</div>
      <div className="show-venue-stack">{children}</div>
    </div>
  );
}

function VenueInfo({ b, me }: Side){
  const { profile: p } = getVenue();
  const room = roomById(b.roomId);
  const mine = me === 'venue';
  const info = (k: Parameters<typeof showInfo>[1]) => showInfo(b, k);
  const order = runningOrder(b).filter((r) => r.from !== 'transfers' && !['loadIn', 'soundcheck', 'curfew', 'setEnd'].includes(r.id));
  const guests = guestCount(b);
  const hasArrival = !!(room || info('loadInInfo') || info('access') || info('parking') || order.length);
  const hasBackstage = !!(info('dressingRoom') || info('hospitality') || info('wifi') || guests);
  const profile = () => openVenueSheet('Venue details', 'venue.profile', {});
  return (
    <>
      {p.address ? (
        <Mini title="Venue" onEdit={mine ? profile : undefined}>
          <div className="info-line show-venue-row is-block">
            <div className="ic"><Icon name="pin" size={16} /></div>
            <FieldTx label="Address"><span>{p.address}</span></FieldTx>
            <button type="button" className="show-venue-action" title="Open in Maps" aria-label="Open in Maps" onClick={() => call('openMaps', `${p.name}, ${p.address}`)}><Icon name="map" size={16} /></button>
          </div>
        </Mini>
      ) : <CompactAddRow label={mine ? 'Add venue address' : 'No address yet'} onAdd={mine ? profile : undefined} />}
      {hasArrival ? (
        <Mini title="Arrival & access" onEdit={mine ? () => editInfo(b) : undefined}>
          <InfoRow icon="pin" label="Stage / area" value={room ? `${room.name}, holds ${room.capacity}` : ''} />
          <InfoRow icon="planeUp" label="Access / arrival" value={[info('loadInInfo'), info('access')].filter(Boolean).join('\n')} />
          <InfoRow icon="car" label="Parking" value={info('parking')} />
          <InfoRow icon="music" label="Sound check" value={b.soundcheck} />
          <InfoRow icon="clock" label="Curfew" value={b.curfew} />
          {order.length ? (
            <div className="info-line show-venue-row is-block" style={{ alignItems: 'flex-start' }}>
              <div className="ic"><Icon name="clock" size={16} /></div>
              <div className="tx" style={{ width: '100%' }}>
                <div className="k">Running order</div>
                <div className="ro-list">{order.map((r) => <div key={r.id} className="ro-row"><div className="ro-lab">{r.label}</div><div className="ro-time">{r.time}</div></div>)}</div>
              </div>
            </div>
          ) : null}
        </Mini>
      ) : null}
      {hasBackstage ? (
        <Mini title="Backstage" onEdit={mine ? () => editInfo(b) : undefined}>
          <InfoRow icon="face" label="Dressing room" value={info('dressingRoom')} />
          <InfoRow icon="users" label="Guest list" value={guests || b.guestLimit ? `${guests}${b.guestLimit ? ` of ${b.guestLimit} places used` : ` name${guests === 1 ? '' : 's'}`}` : ''} />
          <InfoRow icon="bag" label="Catering / rider" value={info('hospitality')} />
          <InfoRow icon="globe" label="Wi‑Fi" value={info('wifi')} />
        </Mini>
      ) : null}
      {room && (room.stage || room.sound || room.lighting || room.backline) ? (
        <Mini title="Tech specs" onEdit={mine ? () => openVenueSheet(`${room.name} specs`, 'venue.roomSpec', { id: room.id }) : undefined}>
          <InfoRow icon="music" label="Stage" value={room.stage} />
          <InfoRow icon="sound" label="Sound" value={room.sound} />
          <InfoRow icon="sun" label="Lighting" value={room.lighting} />
          <InfoRow icon="mic" label="Backline" value={room.backline} />
        </Mini>
      ) : mine && room ? <CompactAddRow label={`Add tech specs for ${room.name}`} onAdd={() => openVenueSheet(`${room.name} specs`, 'venue.roomSpec', { id: room.id })} /> : null}
      <Confirm b={b} me={me} k="venue" />
    </>
  );
}

/* ---------- Contacts ---------- */

function Bucket({ title, icon, people: list, empty = 'None saved yet.' }: { title: string; icon: string; people: Person[]; empty?: string }){
  return (
    <div className="card flush show-contacts-bucket">
      <div className="show-contacts-bucket-head">
        <span className="show-contacts-bucket-ic" aria-hidden="true"><Icon name={icon} size={17} /></span>
        <div className="show-contacts-bucket-title">{title}</div>
      </div>
      <div className="show-contacts-bucket-body">
        {list.length ? list.map((p) => {
          const lines = (
            <>
              <span className="show-contacts-entry-role">{p.role}</span>
              {p.journey ? <span className="show-contacts-entry-journey">{p.journey}</span> : null}
              {p.name ? <span className="show-contacts-entry-name">{p.name}</span> : null}
              {p.phone || p.email ? <span className="show-contacts-entry-number">{p.phone || p.email}</span> : null}
            </>
          );
          return (
            <div className="show-contacts-entry" key={p.id}>
              {p.edit ? <button type="button" className="show-contacts-entry-main" onClick={p.edit}>{lines}</button> : <div className="show-contacts-entry-main venue-static">{lines}</div>}
              {p.phone || p.email ? (
                <div className="show-contacts-entry-actions">
                  {p.phone ? (
                    <>
                      <button type="button" className="chip cta-filter-chip show-contact-card__chip" aria-label={`Call ${p.name}`} onClick={() => reach(p, 'call')}><Icon name="phone" size={14} /> Phone</button>
                      <button type="button" className="chip cta-filter-chip show-contact-card__chip" aria-label={`Message ${p.name}`} onClick={() => reach(p, 'message')}><Icon name="chat" size={14} /> Message</button>
                    </>
                  ) : <a className="chip cta-filter-chip show-contact-card__chip" href={`mailto:${encodeURIComponent(p.email!)}`} aria-label={`Email ${p.name}`}><Icon name="chat" size={14} /> Email</a>}
                </div>
              ) : null}
            </div>
          );
        }) : <p className="show-contacts-bucket-empty">{empty}</p>}
      </div>
    </div>
  );
}

function Contacts(s: Side){
  const g = people(s);
  return (
    <>
      <div className="show-contacts-grouped">
        <Bucket title="Show & Venue" icon="user" people={g.venue} />
        <Bucket title="Artist team" icon="users" people={g.artist} />
        <Bucket title="Drivers" icon="car" people={g.drivers} />
        <Bucket title="Hotel" icon="bed" people={g.hotel} />
      </div>
      <div className="show-contacts-edit-footer"><button type="button" className="quiet-add" onClick={() => openItem(s, 'contacts')}>Add contact</button></div>
    </>
  );
}

/* ---------- Day prep: private notes, rider and guest list ---------- */

function Column({ title, onAdd, emptyIcon, emptyTitle, isEmpty, children }: { title: string; onAdd?: () => void; emptyIcon: string; emptyTitle: string; isEmpty: boolean; children: ReactNode }){
  return (
    <div className="day-prep-col show-subsection show-subsection--flat open">
      <div className="show-subsection-head show-subsection-head--static">
        <span>{title}</span>
        <div className="show-subsection-actions">{!isEmpty && onAdd ? <button type="button" className="add" onClick={onAdd}>Add</button> : null}</div>
      </div>
      <div className="show-subsection-body">
        {isEmpty ? <button type="button" className="day-prep-col-add" disabled={!onAdd} onClick={onAdd}><Icon name={emptyIcon} size={20} /><span>{emptyTitle}</span></button> : children}
      </div>
    </div>
  );
}

function CheckLine({ done, onCheck, checkLabel, onOpen, label, sub, children }: { done: boolean; onCheck?: () => void; checkLabel: string; onOpen?: () => void; label: string; sub?: string; children?: ReactNode }){
  return (
    <div className={`check show-prep-check${done ? ' done' : ''}`}>
      <div {...(onCheck ? { ...clickableProps, onClick: onCheck, 'aria-label': checkLabel } : { 'aria-hidden': true })} className="box"><Icon name="check" size={15} /></div>
      <div className="lbl venue-lbl">
        <div {...(onOpen ? { ...clickableProps, onClick: onOpen } : {})}>{label}{sub ? <small>{sub}</small> : null}</div>
        {children}
      </div>
    </div>
  );
}

function RiderColumn({ area, ...s }: Side & { area: RiderItem['area'] }){
  const { b, me } = s;
  const items = b.rider.filter((r) => r.area === area);
  const agreed = items.filter((r) => r.status === 'yes').length;
  const name = area === 'Tech' ? 'Tech rider' : area;
  return (
    <Column title={items.length ? `${name} · ${agreed}/${items.length}` : name} isEmpty={!items.length} emptyIcon={area === 'Tech' ? 'mic' : 'bag'}
      emptyTitle={me === 'artist' ? 'Add request' : 'No requests yet'} onAdd={me === 'artist' ? () => openItem(s, 'rider', undefined, { area }) : undefined}>
      <div className="card flush show-prep-checklist day-prep-col-fill">
        {items.map((r) => {
          const state = { asked: me === 'venue' ? 'Waiting on you' : `Waiting on ${partyName(b, 'venue')}`, yes: r.reply ? 'Agreed' : '', alt: 'Offered instead', no: 'Can’t provide' }[r.status];
          return (
            <CheckLine key={r.id} done={r.status === 'yes'} label={r.text} sub={[state, r.status === 'asked' ? '' : r.reply].filter(Boolean).join(': ')}
              checkLabel={`We’ll provide: ${r.text}`} onCheck={me === 'venue' ? () => answerRider(b.id, me, r.id, r.status === 'yes' ? 'asked' : 'yes', '') : undefined}
              onOpen={me === 'venue' ? () => openVenueSheet('Reply to request', 'venue.riderReply', { id: b.id, itemId: r.id }) : () => openItem(s, 'rider', r.id)}>
              {me === 'artist' && (r.status === 'alt' || r.status === 'no') ? (
                <div className="venue-lbl-btns">
                  {r.status === 'alt' ? <button type="button" className="chip cta-filter-chip on" onClick={() => answerRider(b.id, me, r.id, 'yes')}>That works</button> : null}
                  <button type="button" className="chip cta-filter-chip" onClick={() => answerRider(b.id, me, r.id, 'asked')}>Ask again</button>
                </div>
              ) : null}
            </CheckLine>
          );
        })}
      </div>
    </Column>
  );
}

function GuestColumn(s: Side){
  const { b, me } = s;
  const count = guestCount(b);
  const over = b.guestLimit ? count - b.guestLimit : 0;
  return (
    <Column title={count || b.guestLimit ? `Guest list · ${count}${b.guestLimit ? `/${b.guestLimit}` : ''}` : 'Guest list'} isEmpty={!b.guests.length} emptyIcon="ticket" emptyTitle="Add guest" onAdd={() => openItem(s, 'guests')}>
      {over > 0 ? <div className="venue-warn">{over} over the agreed {b.guestLimit} places.</div> : null}
      <div className="card flush show-prep-checklist day-prep-col-fill">
        {b.guests.slice().sort((x, y) => x.name.localeCompare(y.name)).map((g) => (
          <CheckLine key={g.id} done={g.arrived} label={`${g.name}${g.plus ? ` +${g.plus}` : ''}`} sub={g.by === me ? 'Added by you' : `Added by ${partyName(b, g.by)}`}
            checkLabel={`${g.name} has arrived`} onCheck={me === 'venue' ? () => toggleArrived(b.id, g.id) : undefined} onOpen={g.by === me ? () => openItem(s, 'guests', g.id) : undefined} />
        ))}
      </div>
      {me === 'venue' ? <button type="button" className="quiet-add" onClick={() => openVenueSheet('Guest list places', 'venue.guestLimit', { id: b.id })}>{b.guestLimit ? 'Change places' : 'Set places'}</button> : null}
    </Column>
  );
}

function VenueNotes({ b }: { b: Booking }){
  const ref = useRef<any>(null);
  const value = useMemo(() => noteItems(b.notes), [b.notes]);
  return (
    <PrepBlock title="Internal notes" addLabel="Add" onAdd={() => ref.current?.add()}>
      <NoteItemsEditor ref={ref} listId={`venue-notes-${b.id}`} value={value} placeholder="Only your venue sees these"
        onCommit={(items: any[]) => { const text = items.map((x) => String(x.text).trim()).join('\n\n'); queueMicrotask(() => saveNotes(b.id, text)); }} />
    </PrepBlock>
  );
}

function DayPrep(s: Side){
  return (
    <div className="day-prep-layout">
      {s.me === 'venue' ? <VenueNotes b={s.b} /> : null}
      <div className="day-prep-extras-grid">
        <RiderColumn {...s} area="Tech" />
        <RiderColumn {...s} area="Hospitality" />
        <GuestColumn {...s} />
      </div>
    </div>
  );
}

/* ---------- Files ---------- */

function openFile(f: ShowFile){
  if(f.kind === 'image'){ call('openViewer', f.data); return; }
  /* Saved, never opened as a page: a shared file could contain scripts. */
  const a = document.createElement('a');
  a.href = f.data;
  a.download = f.name;
  a.click();
}

function Files(s: Side){
  const { b, me } = s;
  const [over, setOver] = useState(false);
  const add = (file?: File) => openVenueSheet('Share a file', 'venue.file', { id: b.id, me, file });
  return (
    <div className="show-attachments-block">
      <div className="show-attachments-title">Attachments</div>
      <div className="show-attachments-strip">
        <button type="button" className={`thumb thumb-add show-attachments-drop${over ? ' is-drag-over' : ''}`} onClick={() => add()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); if(e.dataTransfer.files[0]) add(e.dataTransfer.files[0]); }}>
          <Icon name="plus" size={22} /><span>Drop or tap</span>
        </button>
        <div className="thumb-row show-attachments-thumbs">
          {b.files.map((f) => (
            <div {...clickableProps} key={f.id} className="thumb" title={`${f.name}, from ${f.by === me ? 'you' : partyName(b, f.by)}`} onClick={() => openFile(f)}>
              {f.kind === 'image' ? <img src={f.data} alt={f.name} loading="lazy" decoding="async" /> : <div className="pdf"><Icon name="file" size={26} /><span>{f.name}</span></div>}
              <span className="thumb-tag">{f.category}</span>
              {f.by === me ? <div {...clickableProps} className="del-badge" aria-label={`Remove ${f.name}`} onClick={(e: any) => { e.stopPropagation(); confirmRemove(s, 'files', f.id, f.name); }}><Icon name="x" size={13} /></div> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Fee & deal ---------- */

function DealForm({ b }: { b: Booking }){
  const cur = getVenue().profile.currency;
  const [deal, setDeal] = useState<DealType>(b.dealType);
  const save = () => {
    const fee = num('vd-fee');
    if(deal === 'door' && fee > 100){ venueToast('The artist’s share can’t be over 100%', 'x'); return; }
    saveBooking({ ...b, dealType: deal, fee, deposit: deal === 'door' ? 0 : num('vd-deposit'), splitPct: deal === 'versus' ? Math.min(100, num('vd-split')) : 0 });
    venueToast('Deal saved');
  };
  return (
    <div className="show-deal-form">
      <div className="row-2">
        <Field label={deal === 'door' ? 'Artist share (%)' : deal === 'versus' ? `Guarantee (${cur})` : `Fee (${cur})`} id="vd-fee" type="text" inputMode="decimal" defaultValue={b.fee ? String(b.fee) : ''} placeholder="0" />
        {deal !== 'door' ? <Field label={`Deposit (${cur})`} id="vd-deposit" type="text" inputMode="decimal" defaultValue={b.deposit ? String(b.deposit) : ''} placeholder="0" /> : null}
      </div>
      <Seg label="Deal type" options={(Object.keys(DEAL_LABEL) as DealType[]).map((k) => [k, DEAL_LABEL[k]])} value={deal} onChange={setDeal} />
      {deal === 'versus' ? <Field label="Artist’s share of the door (%)" id="vd-split" type="text" inputMode="decimal" defaultValue={b.splitPct ? String(b.splitPct) : ''} placeholder="e.g. 80" /> : null}
      <button type="button" className="btn" onClick={save}>Save deal</button>
      {b.sharedAt ? <p className="hint" style={{ textAlign: 'left', paddingTop: 10 }}>{partyName(b, 'artist')} sees the deal and is told when it changes.</p> : null}
    </div>
  );
}

function Deal({ b, me }: Side){
  const door = b.dealType === 'door';
  const rows: [string, string][] = [
    [door ? 'Share of the door' : b.dealType === 'versus' ? 'Guarantee' : 'Fee', door ? `${b.fee}%` : fmtMoney(b.fee)],
    ...(b.dealType === 'versus' && b.splitPct ? [['Or share of the door, if higher', `${b.splitPct}%`] as [string, string]] : []),
    ...(!door && b.deposit ? [['Deposit', fmtMoney(b.deposit)], ['After deposit', fmtMoney(Math.max(0, b.fee - b.deposit))]] as [string, string][] : []),
  ];
  return (
    <div className="show-deal-inline">
      {me === 'venue' ? <DealForm key={`${b.id}-${b.dealType}-${b.fee}-${b.deposit}-${b.splitPct}`} b={b} /> : null}
      {b.fee ? (
        <div className="show-deal-summary">
          <div className="deal-head" style={{ marginTop: 14 }}><div><div className="deal-k">{DEAL_LABEL[b.dealType]}</div><div className="deal-amount">{rows[0][1]}</div></div></div>
          <div className="divi" style={{ margin: '13px 0' }} />
          <div className="deal-rows">{rows.map(([k, v]) => <div className="deal-row" key={k}><span className="deal-row-k">{k}</span><span className="deal-row-v">{v}</span></div>)}</div>
        </div>
      ) : me === 'artist' ? <CompactAddRow label="No deal added yet." /> : null}
    </div>
  );
}

/* ---------- Messages ---------- */

export function when(at: number){
  const d = new Date(at);
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? time : `${fmtDay(ymd)}, ${time}`;
}

function Messages({ b, me }: Side){
  const end = useRef<HTMLDivElement>(null);
  const unread = unreadFor(b, me);
  useEffect(() => { if(unread) markSeen(b.id, me); }, [b.id, me, unread]);
  useEffect(() => { const box = end.current?.parentElement; if(box) box.scrollTop = box.scrollHeight; }, [b.feed.length, me]);
  if(!b.sharedAt) return <PrepBlock title="Messages"><p className="show-contacts-bucket-empty">Share the show with {partyName(b, 'artist')} to start messaging.</p></PrepBlock>;
  const from = (f: FeedItem) => (f.by === me ? 'You' : partyName(b, f.by));
  return (
    <PrepBlock title={`Messages with ${partyName(b, other(me))}`}>
      <div className="venue-feed" role="log" aria-label="Messages and changes" tabIndex={0}>
        {b.feed.map((f) => (f.kind === 'change' ? (
          <button key={f.id} type="button" className="venue-change" onClick={() => openSection(b, f.section)}><b>{from(f)}</b> · {f.text} <small>{when(f.at)}</small></button>
        ) : (
          <div key={f.id} className={`venue-msg${f.by === me ? ' is-mine' : ''}`}>
            <small>{from(f)}{f.section !== 'messages' ? ` · about ${TITLE[f.section].toLowerCase()}` : ''} · {when(f.at)}</small>
            <p>{f.text}</p>
          </div>
        )))}
        <div ref={end} />
      </div>
      <form className="venue-composer" onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        sendMessage(b.id, me, String(new FormData(form).get('text') || ''));
        form.reset();
      }}>
        <input className="input" name="text" aria-label="Message" placeholder={`Message ${partyName(b, other(me))}`} autoComplete="off" />
        <button type="submit" className="cta-solid">Send</button>
      </form>
    </PrepBlock>
  );
}

const BODY: Record<string, (s: Side) => any> = {
  overview: Overview, travel: Travel, stay: StaySection, venue: VenueInfo, contacts: Contacts,
  prep: DayPrep, files: Files, deal: Deal, messages: Messages,
};

export function SectionBody({ section, b, me }: Side & { section: SectionKey }){
  const Body = BODY[section];
  return <Body b={b} me={me} />;
}

/** The one line under each heading on a phone. */
export function sectionSummary(section: SectionKey, s: Side){
  const { b, me } = s;
  if(section === 'messages'){ const n = unreadFor(b, me); return n ? `${n} new` : 'Up to date'; }
  if(section === 'overview'){ const n = timelineSteps(s).length; return n ? `${n} schedule step${n > 1 ? 's' : ''}` : 'Add your day schedule'; }
  if(section === 'deal') return b.fee ? DEAL_LABEL[b.dealType] : 'Not agreed yet';
  const waiting = checksFor(b).filter((c) => pageOf(c.section) === section && c.waitingOn);
  if(waiting.some((c) => c.waitingOn === me)) return 'Waiting on you';
  if(waiting.length) return `Waiting on ${partyName(b, waiting[0].waitingOn!)}`;
  return CHECKS.some((c) => pageOf(c.section) === section) ? 'Ready' : '';
}
