import { useState } from 'react';
import { call } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import {
  DEAL_LABEL, STATUS_META, artistById, bookingById, ensureArtist, getVenue, newId, saveArtist,
  saveBooking, saveProfile, type BookingStatus, type DealType, type Room,
} from './venueStore.js';
import { getSide, setSide } from './side.js';
import { navigatePath } from '../app/nav.js';
import { venueToast } from './ui.jsx';

const val = (id: string) => {
  const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  return el ? String(el.value || '').trim() : '';
};
const num = (id: string) => {
  const n = Number(val(id).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

function Field({ label, id, children, ...input }: Record<string, any>){
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children || <input className="input" id={id} {...input} />}
    </div>
  );
}

function Seg<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (v: T) => void; label: string }){
  return (
    <div className="field">
      <label>{label}</label>
      <div className="seg seg-wrap" role="group" aria-label={label}>
        {options.map(([k, l]) => (
          <button key={k} type="button" className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Booking ---------- */

export function VenueBookingSheet({ id, date, artistId }: Record<string, any>){
  const venue = getVenue();
  const existing = id ? bookingById(id) : null;
  const artists = venue.artists.slice().sort((a, b) => a.name.localeCompare(b.name));
  const [artistSel, setArtistSel] = useState<string>(existing?.artistId || artistId || (artists.length ? '' : '__new'));
  const [status, setStatus] = useState<BookingStatus>(existing?.status && existing.status !== 'cancelled' ? existing.status : (existing?.status || 'enquiry'));
  const [deal, setDeal] = useState<DealType>(existing?.dealType || 'flat');
  const rooms = venue.profile.rooms;

  const save = () => {
    let aid = artistSel;
    if(aid === '__new' || !aid){
      const name = val('vb-artist-name');
      if(!name){ venueToast('Add the artist’s name', 'x'); return; }
      aid = ensureArtist(name);
    }
    const d = val('vb-date');
    if(!d){ venueToast('Choose a date', 'x'); return; }
    const savedId = saveBooking({
      ...(existing || {}),
      id: existing?.id,
      artistId: aid,
      date: d,
      roomId: rooms.length > 1 ? val('vb-room') : rooms[0]?.id,
      status,
      loadIn: val('vb-loadin'),
      doors: val('vb-doors'),
      setTime: val('vb-set'),
      curfew: val('vb-curfew'),
      dealType: deal,
      fee: num('vb-fee'),
      deposit: deal === 'door' ? 0 : num('vb-deposit'),
      ticketPrice: num('vb-ticket'),
      notes: val('vb-notes'),
    });
    call('closeSheet');
    venueToast(existing ? 'Booking saved' : 'Booking added');
    if(!existing){
      navigatePath(`/bookings/${encodeURIComponent(savedId)}`);
    }
  };

  const statusOptions: [BookingStatus, string][] = (['enquiry', 'hold', 'offer', 'confirmed'] as BookingStatus[]).map((k) => [k, STATUS_META[k].label]);
  if(existing?.status === 'cancelled') statusOptions.push(['cancelled', STATUS_META.cancelled.label]);

  return (
    <>
      {artists.length ? (
        <Field label="Artist" id="vb-artist">
          <select className="input" id="vb-artist" value={artistSel} onChange={(e) => setArtistSel(e.target.value)}>
            <option value="" disabled>Choose an artist</option>
            {artists.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="__new">+ New artist</option>
          </select>
        </Field>
      ) : null}
      {artistSel === '__new' || !artists.length ? (
        <Field label={artists.length ? 'New artist name' : 'Artist'} id="vb-artist-name" placeholder="e.g. Hollow Coves" autoComplete="off" />
      ) : null}
      {artistSel === '__new' || !artists.length ? (
        <div className="venue-sheet-hint">Add their agent from the artist page afterwards.</div>
      ) : null}

      <div className="row-2">
        <Field label="Date" id="vb-date" type="date" defaultValue={existing?.date || date || ''} />
        {rooms.length > 1 ? (
          <Field label="Room" id="vb-room">
            <select className="input" id="vb-room" defaultValue={existing?.roomId || rooms[0].id}>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
        ) : null}
      </div>

      <Seg label="Stage" options={statusOptions} value={status} onChange={setStatus} />

      <div className="row-2">
        <Field label="Load-in" id="vb-loadin" type="time" defaultValue={existing?.loadIn || ''} />
        <Field label="Doors" id="vb-doors" type="time" defaultValue={existing?.doors || ''} />
      </div>
      <div className="row-2">
        <Field label="Set time" id="vb-set" type="time" defaultValue={existing?.setTime || ''} />
        <Field label="Curfew" id="vb-curfew" type="time" defaultValue={existing?.curfew || ''} />
      </div>

      <Seg label="Deal" options={(Object.keys(DEAL_LABEL) as DealType[]).map((k) => [k, DEAL_LABEL[k]])} value={deal} onChange={setDeal} />
      <div className="row-2">
        <Field
          label={deal === 'door' ? 'Artist share (%)' : deal === 'versus' ? `Guarantee (${venue.profile.currency})` : `Fee (${venue.profile.currency})`}
          id="vb-fee" type="text" inputMode="decimal" defaultValue={existing?.fee ? String(existing.fee) : ''} placeholder="0"
        />
        {deal !== 'door' ? (
          <Field label={`Deposit (${venue.profile.currency})`} id="vb-deposit" type="text" inputMode="decimal" defaultValue={existing?.deposit ? String(existing.deposit) : ''} placeholder="0" />
        ) : null}
      </div>
      <Field label={`Ticket price (${venue.profile.currency})`} id="vb-ticket" type="text" inputMode="decimal" defaultValue={existing?.ticketPrice ? String(existing.ticketPrice) : ''} placeholder="0" />

      <Field label="Notes" id="vb-notes">
        <textarea className="textarea input" id="vb-notes" defaultValue={existing?.notes || ''} placeholder="Promoter, support act, anything to remember" />
      </Field>

      <button type="button" className="btn" onClick={save}>{existing ? 'Save booking' : 'Add booking'}</button>
      <div className="spacer" />
    </>
  );
}

/* ---------- Artist ---------- */

export function VenueArtistSheet({ id }: Record<string, any>){
  const existing = id ? artistById(id) : null;
  const save = () => {
    const name = val('va-name');
    if(!name){ venueToast('Add the artist’s name', 'x'); return; }
    const email = val('va-email');
    if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ venueToast('Check the agent’s email', 'x'); return; }
    const savedId = saveArtist({
      ...(existing || {}),
      id: existing?.id,
      name,
      genre: val('va-genre'),
      agentName: val('va-agent'),
      agentEmail: email,
      agentPhone: val('va-phone'),
      notes: val('va-notes'),
    });
    call('closeSheet');
    venueToast(existing ? 'Artist saved' : 'Artist added');
    if(!existing){
      navigatePath(`/artists/${encodeURIComponent(savedId)}`);
    }
  };
  return (
    <>
      <Field label="Artist" id="va-name" defaultValue={existing?.name || ''} placeholder="e.g. Hollow Coves" autoComplete="off" />
      <Field label="Genre" id="va-genre" defaultValue={existing?.genre || ''} placeholder="e.g. Indie folk" />
      <Field label="Agent" id="va-agent" defaultValue={existing?.agentName || ''} placeholder="Agent’s name" />
      <div className="row-2">
        <Field label="Agent email" id="va-email" type="email" defaultValue={existing?.agentEmail || ''} placeholder="name@agency.com" />
        <Field label="Agent phone" id="va-phone" type="tel" defaultValue={existing?.agentPhone || ''} placeholder="Phone" />
      </div>
      <Field label="Notes" id="va-notes">
        <textarea className="textarea input" id="va-notes" defaultValue={existing?.notes || ''} placeholder="Draw, past shows, anything to remember" />
      </Field>
      <button type="button" className="btn" onClick={save}>{existing ? 'Save artist' : 'Add artist'}</button>
      <div className="spacer" />
    </>
  );
}

/* ---------- Venue profile ---------- */

export function VenueProfileSheet(){
  const venue = getVenue();
  const [rooms, setRooms] = useState<Room[]>(venue.profile.rooms.map((r) => ({ ...r })));
  const update = (i: number, patch: Partial<Room>) => setRooms(rooms.map((r, j) => j === i ? { ...r, ...patch } : r));
  const save = () => {
    const clean = rooms
      .map((r) => ({ ...r, name: r.name.trim(), capacity: Math.max(0, Math.round(Number(r.capacity) || 0)) }))
      .filter((r) => r.name);
    if(!clean.length){ venueToast('Add at least one room', 'x'); return; }
    const currency = val('vp-currency').toUpperCase() || 'GBP';
    if(!/^[A-Z]{3}$/.test(currency)){ venueToast('Use a 3-letter currency code, like GBP', 'x'); return; }
    saveProfile({ name: val('vp-name'), city: val('vp-city'), currency, rooms: clean });
    call('closeSheet');
    venueToast('Venue saved');
  };
  return (
    <>
      <Field label="Venue name" id="vp-name" defaultValue={venue.profile.name} placeholder="e.g. The Lantern" autoComplete="organization" />
      <div className="row-2">
        <Field label="City" id="vp-city" defaultValue={venue.profile.city} placeholder="City" />
        <Field label="Currency" id="vp-currency" defaultValue={venue.profile.currency} placeholder="GBP" maxLength={3} autoCapitalize="characters" />
      </div>
      <div className="field">
        <label>Rooms</label>
        {rooms.map((r, i) => (
          <div className="row-2" key={r.id} style={{ marginBottom: 8, alignItems: 'center' }}>
            <input className="input" aria-label={`Room ${i + 1} name`} value={r.name} placeholder="Room name" onChange={(e) => update(i, { name: e.target.value })} />
            <input className="input" aria-label={`Room ${i + 1} capacity`} inputMode="numeric" value={r.capacity ? String(r.capacity) : ''} placeholder="Capacity" onChange={(e) => update(i, { capacity: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
            {rooms.length > 1 ? (
              <button type="button" className="header-btn" aria-label={`Remove ${r.name || 'room'}`} onClick={() => setRooms(rooms.filter((_, j) => j !== i))}>
                <Icon name="x" size={16} />
              </button>
            ) : null}
          </div>
        ))}
        <button type="button" className="btn secondary" onClick={() => setRooms([...rooms, { id: newId('room'), name: '', capacity: 0 }])}>
          <Icon name="plus" size={16} /> Add room
        </button>
      </div>
      <button type="button" className="btn" onClick={save}>Save venue</button>
      <div className="spacer" />
    </>
  );
}

/* ---------- Side switch ---------- */

export function VenueSideSheet(){
  const current = getSide();
  const pick = (side: 'artist' | 'venue') => {
    call('closeSheet');
    if(side === current) return;
    setSide(side);
    call('go', 'home');
    venueToast(side === 'venue' ? 'Switched to the venue side' : 'Switched to the artist side');
  };
  return (
    <>
      <p className="sheet-lede">Operate has two sides. Switching changes the tabs and pages on this device. Your data on each side is kept.</p>
      <div className="card flush" style={{ marginBottom: 16 }}>
        <div className="list">
          {([
            ['artist', 'Artist', 'Your shows, travel, tours and ideas', 'mic'],
            ['venue', 'Venue', 'Book artists into your rooms and advance shows', 'ticket'],
          ] as const).map(([k, title, sub, icon]) => (
            <button key={k} type="button" className="row venue-booking-row" style={{ width: '100%', textAlign: 'left', background: 'none', font: 'inherit', color: 'inherit' }} aria-pressed={current === k} onClick={() => pick(k)}>
              <div className="ic" style={{ background: 'var(--accent-soft)', color: 'var(--accent-2)' }}><Icon name={icon} size={18} /></div>
              <div className="body">
                <b>{title}</b>
                <span>{sub}</span>
              </div>
              <div className="trail">{current === k ? <Icon name="check" size={18} /> : null}</div>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
