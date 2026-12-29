import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import { INFO_FIELDS, clearVenue, exportVenue, readVenueBackup, restoreVenue, todayStr, useVenue } from './venueStore.js';
import { AddButton, initials, openConfirm, openVenueSheet, venueToast } from './ui.jsx';

function Info({ label, value }: { label: string; value?: string }){
  return <div className="venue-info"><span>{label}</span><p className={value ? '' : 'is-empty'}>{value || 'Not added yet'}</p></div>;
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }){
  return <button type="button" className="venue-add" aria-label={label} onClick={onClick}><Icon name="edit" size={16} /></button>;
}

/** What every artist needs to know: info, rooms, tech specs and contacts. */
export default function VenueInfoPage(){
  const { profile: p, bookings } = useVenue();

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportVenue()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `operate-venue-${todayStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    venueToast('Backup downloaded');
  };

  const restore = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if(!file) return;
    const next = readVenueBackup(await file.text());
    if(!next){ venueToast('That isn’t a venue backup', 'x'); return; }
    openConfirm({
      key: 'venue-restore', title: 'Restore this backup?', label: 'Restore backup', danger: true,
      msg: `It has ${next.bookings.length} bookings and ${next.artists.length} artists, and replaces all venue data on this device. This cannot be undone.`,
      onConfirm: () => { restoreVenue(next); venueToast('Backup restored'); },
    });
  };

  const clear = () => openConfirm({
    key: 'venue-clear', title: 'Clear all venue data?', label: 'Clear venue data', danger: true,
    msg: `This deletes the venue’s details, artists and ${bookings.length} booking${bookings.length === 1 ? '' : 's'} from this device. Your artist side is not affected. This cannot be undone.`,
    onConfirm: () => { clearVenue(); venueToast('Venue data cleared', 'trash'); },
  });

  return (
    <div className="tab-page">
      <div className="tab-page-sticky">
        <div className="lg-header">
          <div>
            <div className="lg-title">{p.name || 'Your venue'}</div>
            <div className="lg-sub">{[p.address || p.city, `${p.rooms.length} room${p.rooms.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</div>
          </div>
          <div className="shows-header-actions">
            <button type="button" className="header-btn" aria-label="Edit venue details" onClick={() => openVenueSheet('Venue details', 'venue.profile', {})}><Icon name="edit" size={18} /></button>
          </div>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        <div className="venue-detail-columns">
          <div>
            <div className="venue-section">
              <div className="section-head">
                <div className="section-title">Info for artists</div>
                <EditButton label="Edit info for artists" onClick={() => openVenueSheet('Info for artists', 'venue.houseInfo', {})} />
              </div>
              <div className="card venue-infos">
                {INFO_FIELDS.map((f) => <Info key={f.key} label={f.label} value={p[f.key]} />)}
              </div>
            </div>
            {p.rooms.map((r) => (
              <div className="venue-section" key={r.id}>
                <div className="section-head">
                  <div className="section-title">{r.name}</div>
                  <div className="venue-head-end">
                    <span className="venue-section-note">Holds {r.capacity}</span>
                    <EditButton label={`Edit ${r.name} specs`} onClick={() => openVenueSheet(`${r.name} specs`, 'venue.roomSpec', { id: r.id })} />
                  </div>
                </div>
                <div className="card venue-infos">
                  <Info label="Stage" value={r.stage} />
                  <Info label="Sound" value={r.sound} />
                  <Info label="Lighting" value={r.lighting} />
                  <Info label="Backline" value={r.backline} />
                </div>
              </div>
            ))}
          </div>
          <div>
            <div className="venue-section">
              <div className="section-head">
                <div className="section-title">Contacts</div>
                <AddButton label="Add contact" onClick={() => openVenueSheet('Add contact', 'venue.item', { list: 'contacts', me: 'venue' })} />
              </div>
              <div className="card flush">
                {p.contacts.length ? p.contacts.map((c) => (
                  <div {...clickableProps} key={c.id} className="row venue-booking-row" onClick={() => openVenueSheet('Edit contact', 'venue.item', { list: 'contacts', me: 'venue', itemId: c.id })}>
                    <div className="ic venue-avatar" aria-hidden="true">{initials(c.name)}</div>
                    <div className="body"><b>{c.name}</b><span>{[c.role, c.phone].filter(Boolean).join(' · ')}</span></div>
                    <div className="trail"><Icon name="chevR" size={15} /></div>
                  </div>
                )) : <div className="empty-inline"><b>No contacts yet</b><span>Add your artist liaison and sound engineer. They appear on every show.</span></div>}
              </div>
            </div>
            <div className="venue-section">
              <div className="section-head"><div className="section-title">Backup</div></div>
              <div className="card">
                <div className="venue-notes">Venue data is saved on this device only. Download a backup to keep a copy or move it to another device.</div>
                <div className="venue-contact-links">
                  <button type="button" className="cta-outline secondary" onClick={download}><Icon name="file" size={16} /> Download</button>
                  <label className="cta-outline secondary venue-file"><Icon name="archive" size={16} /> Restore
                    <input type="file" accept="application/json,.json" onChange={(e) => restore(e.currentTarget)} />
                  </label>
                </div>
              </div>
              <button type="button" className="btn danger venue-below" onClick={clear}>Clear venue data</button>
            </div>
          </div>
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}
