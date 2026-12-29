import { useState } from 'react';
import { call } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import {
  DEAL_LABEL, HOLD_LABEL, STATUS_META, artistById, bookingById, ensureArtist, getVenue, newId, saveArtist,
  saveBooking, saveProfile, deleteBooking, setBookingStatus, type Booking, type BookingStatus, type DealType, type Room,
} from './venueStore.js';
import { getSide, setSide } from './side.js';
import { navigatePath } from '../app/nav.js';
import { openConfirm, venueToast } from './ui.jsx';

export const val = (id: string) => {
  const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  return el ? String(el.value || '').trim() : '';
};
export const num = (id: string) => {
  const n = Number(val(id).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function Field({ label, id, children, ...input }: Record<string, any>){
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children || <input className="input" id={id} {...input} />}
    </div>
  );
}

export function Seg<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (v: T) => void; label: string }){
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

function confirmCancelShow(b: Booking){
  openConfirm({
    key: `venue-cancel-${b.id}`, title: 'Cancel this show?', label: 'Cancel show', danger: true,
    msg: `${artistById(b.artistId)?.name || 'This show'} will be marked as cancelled${b.sharedAt ? ' for both of you' : ''} and the night will show as free. You can reopen it later.`,
    onConfirm: () => { setBookingStatus(b.id, 'cancelled'); venueToast('Show cancelled'); },
  });
}

function confirmDeleteShow(b: Booking){
  openConfirm({
    key: `venue-del-${b.id}`, title: 'Delete this show?', label: 'Delete show', danger: true,
    msg: 'This removes the show, its files and its messages from this device. This cannot be undone.',
    onConfirm: () => { deleteBooking(b.id); venueToast('Show deleted', 'trash'); navigatePath('/shows'); },
  });
}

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
    if(deal === 'door' && num('vb-fee') > 100){ venueToast('The artist’s share can’t be over 100%', 'x'); return; }
    const savedId = saveBooking({
      ...(existing || {}),
      id: existing?.id,
      artistId: aid,
      date: d,
      roomId: rooms.length > 1 ? val('vb-room') : rooms[0]?.id,
      status,
      loadIn: val('vb-loadin'),
      soundcheck: val('vb-soundcheck'),
      setEnd: val('vb-setend'),
      doors: val('vb-doors'),
      setTime: val('vb-set'),
      curfew: val('vb-curfew'),
      dealType: deal,
      fee: num('vb-fee'),
      deposit: deal === 'door' ? 0 : num('vb-deposit'),
      splitPct: deal === 'versus' ? Math.min(100, num('vb-split')) : 0,
      support: val('vb-support'),
      holdRank: status === 'hold' ? Number(val('vb-hold')) || 1 : existing?.holdRank || 1,
      notes: val('vb-notes'),
    });
    call('closeSheet');
    venueToast(existing ? 'Show saved' : 'Show added');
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

      <Field label="Support" id="vb-support" defaultValue={existing?.support || ''} placeholder="Support act, if there is one" autoComplete="off" />

      <Seg label="Stage" options={statusOptions} value={status} onChange={setStatus} />
      {status === 'hold' ? (
        <Field label="Hold position" id="vb-hold">
          <select className="input" id="vb-hold" defaultValue={String(existing?.holdRank || 1)}>
            {HOLD_LABEL.map((l, i) => <option key={l} value={i + 1}>{l}</option>)}
          </select>
        </Field>
      ) : null}

      {([
        [['Load-in', 'loadin', 'loadIn', venue.profile.defaultLoadIn], ['Soundcheck', 'soundcheck', 'soundcheck', '']],
        [['Doors', 'doors', 'doors', venue.profile.defaultDoors], ['Curfew', 'curfew', 'curfew', venue.profile.defaultCurfew]],
        [['Set starts', 'set', 'setTime', ''], ['Set ends', 'setend', 'setEnd', '']],
      ] as [string, string, string, string][][]).map((pair) => (
        <div className="row-2" key={pair[0][1]}>
          {pair.map(([label, fid, key, usual]: readonly [string, string, string, string]) => <Field key={fid} label={label} id={`vb-${fid}`} type="time" defaultValue={existing ? (existing as any)[key] : usual} />)}
        </div>
      ))}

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
      {deal === 'versus' ? (
        <Field label="Artist’s share of the door (%)" id="vb-split" type="text" inputMode="decimal" defaultValue={existing?.splitPct ? String(existing.splitPct) : ''} placeholder="e.g. 80" />
      ) : null}

      <Field label="Private notes" id="vb-notes">
        <textarea className="textarea input" id="vb-notes" defaultValue={existing?.notes || ''} placeholder="Only your venue sees these" />
      </Field>

      <button type="button" className="btn" onClick={save}>{existing ? 'Save show' : 'Add show'}</button>
      {existing ? (
        <div className="btn-row" style={{ marginTop: 12 }}>
          {existing.status !== 'cancelled' ? <button type="button" className="btn danger" onClick={() => confirmCancelShow(existing)}>Cancel show</button> : null}
          <button type="button" className="btn secondary" onClick={() => confirmDeleteShow(existing)}><Icon name="trash" size={16} /> Delete</button>
        </div>
      ) : null}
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
    saveProfile({
      name: val('vp-name'), city: val('vp-city'), currency, rooms: clean,
      address: val('vp-address'), phone: val('vp-phone'), email: val('vp-email'),
      defaultLoadIn: val('vp-loadin'), defaultDoors: val('vp-doors'), defaultCurfew: val('vp-curfew'),
    });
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
      <Field label="Address" id="vp-address" defaultValue={venue.profile.address} placeholder="Street and postcode" autoComplete="off" />
      <div className="row-2">
        <Field label="Phone" id="vp-phone" type="tel" defaultValue={venue.profile.phone} placeholder="Phone" autoComplete="off" />
        <Field label="Email" id="vp-email" type="email" defaultValue={venue.profile.email} placeholder="Bookings email" autoComplete="off" />
      </div>
      <div className="row-2">
        <Field label="Usual load-in" id="vp-loadin" type="time" defaultValue={venue.profile.defaultLoadIn} />
        <Field label="Usual doors" id="vp-doors" type="time" defaultValue={venue.profile.defaultDoors} />
      </div>
      <Field label="Usual curfew" id="vp-curfew" type="time" defaultValue={venue.profile.defaultCurfew} />
      <div className="venue-sheet-hint">New bookings start with these times.</div>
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

/* ---------- Room tech specs ---------- */

export function VenueRoomSpecSheet({ id }: Record<string, any>){
  const { profile } = getVenue();
  const room = profile.rooms.find((r) => r.id === id);
  if(!room) return null;
  const save = () => {
    saveProfile({
      rooms: profile.rooms.map((r) => r.id === id
        ? { ...r, stage: val('vrs-stage'), sound: val('vrs-sound'), lighting: val('vrs-lighting'), backline: val('vrs-backline') }
        : r),
    });
    call('closeSheet');
    venueToast('Tech specs saved');
  };
  return (
    <>
      <Field label="Stage" id="vrs-stage" defaultValue={room.stage || ''} placeholder="e.g. 8 m × 5 m, 1 m high" />
      {([['sound', 'Sound', 'PA, desk and monitors'], ['lighting', 'Lighting', 'Fixtures, desk and haze'], ['backline', 'Backline', 'Kit, amps and DJ gear']] as const).map(([k, l, ph]) => (
        <Field key={k} label={l} id={`vrs-${k}`}>
          <textarea className="textarea input" id={`vrs-${k}`} defaultValue={room[k] || ''} placeholder={ph} />
        </Field>
      ))}
      <button type="button" className="btn" onClick={save}>Save specs</button>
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
            ['venue', 'Venue', 'Share times, travel, hotels and messages with your artists', 'ticket'],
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
