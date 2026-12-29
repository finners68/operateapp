/* Sheets for what goes into a shared show. One form drives every list. */
import { useState } from 'react';
import { call } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import {
  INFO_FIELDS, addFile, answerRider, bookingById, getVenue, removeItem, saveClosedNight, saveInfo,
  saveItem, saveProfile, setGuestLimit, showInfo, newId, type BookingList, type InfoKey, type Party,
} from './venueStore.js';
import { Field, Seg, num, val } from './VenueSheets.jsx';
import { venueToast } from './ui.jsx';

type FormField = {
  k: string; label: string; ph?: string; type?: 'text' | 'date' | 'time' | 'tel' | 'number' | 'area' | 'pick';
  need?: string;               // message when left empty
  half?: boolean;              // sits beside the next half field
  pick?: string[];
  showDate?: boolean;          // starts on the show's date
};
type Form = { noun: string; fields: FormField[] };

export const FORMS: Record<Exclude<BookingList, 'files'>, Form> = {
  runSheet: { noun: 'step', fields: [
    { k: 'label', label: 'What happens', ph: 'e.g. Dinner', need: 'Say what happens' },
    { k: 'time', label: 'Time', type: 'time', need: 'Choose a time' },
  ] },
  transfers: { noun: 'transport', fields: [
    { k: 'date', label: 'Date', type: 'date', half: true, showDate: true, need: 'Choose a date' },
    { k: 'time', label: 'Pickup time', type: 'time', half: true, need: 'Choose a pickup time' },
    { k: 'from', label: 'From', ph: 'e.g. Airport', half: true, need: 'Say where the pickup is' },
    { k: 'to', label: 'To', ph: 'e.g. Hotel', half: true, need: 'Say where they are going' },
    { k: 'driver', label: 'Driver', ph: 'Name', half: true },
    { k: 'phone', label: 'Driver’s phone', type: 'tel', ph: 'Phone', half: true },
    { k: 'vehicle', label: 'Vehicle', ph: 'e.g. Black V-Class, plate' },
  ] },
  stays: { noun: 'hotel', fields: [
    { k: 'name', label: 'Hotel', ph: 'Hotel name', need: 'Add the hotel’s name' },
    { k: 'address', label: 'Address', ph: 'Street and postcode' },
    { k: 'checkIn', label: 'Check-in', type: 'date', half: true, showDate: true },
    { k: 'checkOut', label: 'Check-out', type: 'date', half: true },
    { k: 'ref', label: 'Booking reference', ph: 'Reference', half: true },
    { k: 'phone', label: 'Reception phone', type: 'tel', ph: 'Phone', half: true },
    { k: 'notes', label: 'Notes', type: 'area', ph: 'Names on the booking, breakfast, late check-out' },
  ] },
  arrivals: { noun: 'travel', fields: [
    { k: 'how', label: 'Travelling by', type: 'pick', pick: ['Flight', 'Train', 'Car', 'Tour bus'] },
    { k: 'date', label: 'Date', type: 'date', half: true, showDate: true, need: 'Choose a date' },
    { k: 'time', label: 'Arrives', type: 'time', half: true, need: 'Add the arrival time' },
    { k: 'from', label: 'From', ph: 'e.g. Amsterdam', half: true },
    { k: 'to', label: 'Arriving at', ph: 'e.g. Bristol Airport', half: true, need: 'Say where you arrive' },
    { k: 'ref', label: 'Flight or train number', ph: 'Optional' },
  ] },
  party: { noun: 'person', fields: [
    { k: 'name', label: 'Name', ph: 'Full name', need: 'Add their name', half: true },
    { k: 'role', label: 'Role', ph: 'e.g. Tour manager', half: true },
  ] },
  contacts: { noun: 'contact', fields: [
    { k: 'name', label: 'Name', ph: 'Name', need: 'Add their name', half: true },
    { k: 'role', label: 'Role', ph: 'e.g. Artist liaison', half: true },
    { k: 'phone', label: 'Phone', type: 'tel', ph: 'Phone', need: 'Add a phone number' },
  ] },
  rider: { noun: 'request', fields: [
    { k: 'area', label: 'For', type: 'pick', pick: ['Tech', 'Hospitality'] },
    { k: 'text', label: 'What you need', type: 'area', ph: 'e.g. Two vocal mics and two DI boxes', need: 'Say what you need' },
  ] },
  guests: { noun: 'guest', fields: [
    { k: 'name', label: 'Name', ph: 'Full name', need: 'Add the guest’s name', half: true },
    { k: 'plus', label: 'Plus', type: 'number', ph: '0', half: true },
  ] },
};

function done(msg: string, icon = 'check'){
  call('closeSheet');
  venueToast(msg, icon);
}

function Control({ f, start, picked, onPick }: { f: FormField; start: string; picked: string; onPick: (v: string) => void }){
  const id = `vi-${f.k}`;
  if(f.type === 'pick') return <Seg label={f.label} options={f.pick!.map((o) => [o, o])} value={picked} onChange={onPick} />;
  if(f.type === 'area') return <Field label={f.label} id={id}><textarea className="textarea input" id={id} defaultValue={start} placeholder={f.ph} /></Field>;
  return <Field label={f.label} id={id} type={f.type === 'number' ? 'text' : f.type || 'text'} inputMode={f.type === 'number' ? 'numeric' : undefined} defaultValue={start} placeholder={f.ph} autoComplete="off" />;
}

/** Add or edit anything in a show's lists. With no `id`, edits the venue's usual contacts. */
export function VenueItemSheet({ id, list, itemId, me, preset = {} }: { id?: string; list: Exclude<BookingList, 'files'>; itemId?: string; me: Party; preset?: Record<string, string> }){
  const booking = id ? bookingById(id) : null;
  const { fields, noun } = FORMS[list];
  const source: any[] = booking ? booking[list] : getVenue().profile.contacts;
  const existing = itemId ? source.find((x) => x.id === itemId) : null;
  const pickField = fields.find((f) => f.type === 'pick');
  const [picked, setPicked] = useState<string>(existing?.[pickField?.k || ''] || preset[pickField?.k || ''] || pickField?.pick?.[0] || '');

  const save = () => {
    const out: Record<string, any> = existing ? { ...existing } : {};
    for(const f of fields){
      const v = f.type === 'pick' ? picked : f.type === 'number' ? Math.min(20, Math.round(num(`vi-${f.k}`))) : val(`vi-${f.k}`);
      if(f.need && !v){ venueToast(f.need, 'x'); return; }
      out[f.k] = v;
    }
    if(list === 'stays' && out.checkIn && out.checkOut && out.checkOut < out.checkIn){ venueToast('Check-out is before check-in', 'x'); return; }
    if(!existing){
      if(list === 'guests') Object.assign(out, { by: me, arrived: false });
      if(list === 'contacts') out.by = me;
      if(list === 'rider') Object.assign(out, { status: 'asked', reply: '' });
    }else if(list === 'rider' && (out.text !== existing.text || out.area !== existing.area)){
      /* A changed request needs a fresh answer. */
      Object.assign(out, { status: 'asked', reply: '' });
    }
    if(booking) saveItem(booking.id, me, list, out);
    else {
      const contacts = getVenue().profile.contacts;
      saveProfile({ contacts: existing ? contacts.map((c) => c.id === existing.id ? out as any : c) : [...contacts, { ...out, id: newId('co') } as any] });
    }
    done('Saved');
  };
  const remove = () => {
    if(booking) removeItem(booking.id, me, list, existing.id);
    else saveProfile({ contacts: getVenue().profile.contacts.filter((c) => c.id !== existing.id) });
    done('Removed', 'trash');
  };

  const rows: FormField[][] = [];
  fields.forEach((f) => {
    const last = rows[rows.length - 1];
    if(f.half && last?.length === 1 && last[0].half) last.push(f);
    else rows.push([f]);
  });
  const control = (f: FormField) => (
    <Control key={f.k} f={f} picked={picked} onPick={setPicked} start={existing ? String(existing[f.k] || '') : f.showDate ? booking?.date || '' : ''} />
  );
  return (
    <>
      {rows.map((r) => (r.length > 1 ? <div className="row-2" key={r[0].k}>{r.map(control)}</div> : control(r[0])))}
      {existing ? (
        <button type="button" className="btn secondary" style={{ marginBottom: 12 }} onClick={remove}><Icon name="trash" size={16} /> Remove {noun}</button>
      ) : null}
      <button type="button" className="btn" onClick={save}>{existing ? 'Save' : `Add ${noun}`}</button>
      <div className="spacer" />
    </>
  );
}

export function VenueRiderReplySheet({ id, itemId }: Record<string, any>){
  const item = bookingById(id)?.rider.find((r) => r.id === itemId);
  const [kind, setKind] = useState<'yes' | 'alt' | 'no'>(item && item.status !== 'asked' ? item.status : 'yes');
  if(!item) return null;
  const save = () => {
    const reply = kind === 'yes' ? '' : val('vrr-text');
    if(kind !== 'yes' && !reply){ venueToast(kind === 'alt' ? 'Say what you can offer' : 'Say why, so they can plan around it', 'x'); return; }
    answerRider(id, 'venue', itemId, kind, reply);
    done('Reply sent');
  };
  return (
    <>
      <p className="sheet-lede">They asked for: {item.text}</p>
      <Seg label="Your answer" options={[['yes', 'We’ll provide it'], ['alt', 'Something else'], ['no', 'Can’t']]} value={kind} onChange={setKind} />
      {kind !== 'yes' ? <Field label={kind === 'alt' ? 'What you can offer' : 'Reason'} id="vrr-text">
        <textarea className="textarea input" id="vrr-text" defaultValue={item.reply} placeholder={kind === 'alt' ? 'e.g. We have two, and can hire a third' : 'e.g. No kitchen on site'} />
      </Field> : null}
      <button type="button" className="btn" onClick={save}>Send reply</button>
      <div className="spacer" />
    </>
  );
}

/** The venue's usual info (no `id`), or this one show's version of it. */
export function VenueHouseInfoSheet({ id }: Record<string, any>){
  const booking = id ? bookingById(id) : null;
  const { profile } = getVenue();
  const save = () => {
    const values = Object.fromEntries(INFO_FIELDS.map((f) => [f.key, val(`vh-${f.key}`)])) as Record<InfoKey, string>;
    if(booking) saveInfo(booking.id, values);
    else saveProfile(values);
    done('Venue info saved');
  };
  return (
    <>
      <p className="sheet-lede">{booking ? 'Changes here are for this show only. Your usual info stays as it is.' : 'Artists see this on every show. You can change it for a single show too.'}</p>
      {INFO_FIELDS.map((f) => (
        <Field key={f.key} label={f.label} id={`vh-${f.key}`}>
          <textarea className="textarea input" id={`vh-${f.key}`} defaultValue={booking ? showInfo(booking, f.key) : profile[f.key]} placeholder={f.placeholder} />
        </Field>
      ))}
      <button type="button" className="btn" onClick={save}>Save venue info</button>
      <div className="spacer" />
    </>
  );
}

export function VenueGuestLimitSheet({ id }: Record<string, any>){
  const b = bookingById(id);
  if(!b) return null;
  return (
    <>
      <Field label="Guest list places" id="vgl-n" inputMode="numeric" defaultValue={b.guestLimit ? String(b.guestLimit) : ''} placeholder="No limit" />
      <div className="venue-sheet-hint">Counts every name and their plus-ones. Leave empty for no limit.</div>
      <button type="button" className="btn" onClick={() => { setGuestLimit(id, Math.round(num('vgl-n'))); done('Guest list places saved'); }}>Save</button>
      <div className="spacer" />
    </>
  );
}

const CATEGORIES = ['Contract', 'Rider', 'Tech spec', 'Pass', 'Map', 'Other'];
const MAX_FILE = 1024 * 1024;

export function VenueFileSheet({ id, me, file: dropped }: { id: string; me: Party; file?: File }){
  const [category, setCategory] = useState(me === 'venue' ? 'Contract' : 'Rider');
  const [file, setFile] = useState<File | null>(dropped || null);
  const [busy, setBusy] = useState(false);
  const save = () => {
    if(!file){ venueToast('Choose a file', 'x'); return; }
    if(file.size > MAX_FILE){ venueToast('Choose a file under 1 MB for now', 'x'); return; }
    setBusy(true);
    const r = new FileReader();
    r.onload = () => {
      const ok = addFile(id, me, { name: file.name, type: file.type, kind: file.type.startsWith('image/') ? 'image' : 'file', category, data: String(r.result) });
      if(ok) done('File shared');
      else setBusy(false);
    };
    r.onerror = () => { setBusy(false); venueToast('Could not read that file', 'x'); };
    r.readAsDataURL(file);
  };
  return (
    <>
      <Field label="Type" id="vf-cat">
        <select className="input" id="vf-cat" value={category} onChange={(e: any) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="File" id="vf-file">
        {dropped ? <div className="venue-sheet-hint" style={{ margin: 0 }}>{dropped.name}</div>
          : <input className="input" id="vf-file" type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />}
      </Field>
      <div className="venue-sheet-hint">Up to 1 MB each while files are kept on this device.</div>
      <button type="button" className="btn" disabled={busy} onClick={save}>Share file</button>
      <div className="spacer" />
    </>
  );
}

export function VenueClosedNightSheet({ date }: Record<string, any>){
  const { profile } = getVenue();
  const save = () => {
    const d = val('vc-date');
    if(!d){ venueToast('Choose a date', 'x'); return; }
    saveClosedNight({ date: d, roomId: profile.rooms.length > 1 ? val('vc-room') : '', reason: val('vc-reason') });
    done('Night marked unavailable');
  };
  return (
    <>
      <p className="sheet-lede">Unavailable nights stop counting as free. Bookings already on that night are not changed.</p>
      <div className="row-2">
        <Field label="Date" id="vc-date" type="date" defaultValue={date || ''} />
        {profile.rooms.length > 1 ? (
          <Field label="Room" id="vc-room">
            <select className="input" id="vc-room" defaultValue="">
              <option value="">Whole venue</option>
              {profile.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
        ) : null}
      </div>
      <Field label="Reason" id="vc-reason" placeholder="e.g. Private hire" autoComplete="off" />
      <button type="button" className="btn" onClick={save}>Mark unavailable</button>
      <div className="spacer" />
    </>
  );
}
