import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { call, iconHtml } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import { artistById, deleteArtist, isLive, isPast, sortedBookings, todayStr, useVenue, type Booking, type VenueArtist } from './venueStore.js';
import { BookingRow, DetailBar, EmptyState, fmtDay, initials, openVenueSheet, venueToast } from './ui.jsx';

function artistSummary(a: VenueArtist, today: string, bookings: Booking[]){
  const mine = bookings.filter((b) => b.artistId === a.id && isLive(b));
  const next = sortedBookings(mine.filter((b) => !isPast(b, today)))[0];
  const last = sortedBookings(mine.filter((b) => isPast(b, today)), -1)[0];
  if(next) return `Next: ${fmtDay(next.date)}`;
  if(last) return `Last: ${fmtDay(last.date)}`;
  return 'Not booked yet';
}

export function VenueArtistsPage(){
  const navigate = useNavigate();
  const venue = useVenue();
  const today = todayStr();
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const list = venue.artists
    .filter((a) => !query || a.name.toLowerCase().includes(query) || a.genre.toLowerCase().includes(query) || a.agentName.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name));
  const bookedThisYear = new Set(venue.bookings.filter((b) => isLive(b) && b.date.startsWith(today.slice(0, 4))).map((b) => b.artistId)).size;

  return (
    <div className="tab-page">
      <div className="tab-page-sticky">
        <div className="lg-header">
          <div>
            <div className="lg-title">Artists</div>
            <div className="lg-sub">{venue.artists.length} artist{venue.artists.length === 1 ? '' : 's'} · {bookedThisYear} booked this year</div>
          </div>
          <div className="shows-header-actions">
            <button type="button" className="btn cta shows-header-add shows-header-add-icon" aria-label="Add artist" onClick={() => openVenueSheet('Add artist', 'venue.artist', {})}>
              <Icon name="plus" size={22} />
            </button>
          </div>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        {venue.artists.length ? (
          <div className="searchbar">
            <span className="ic" dangerouslySetInnerHTML={{ __html: iconHtml('search', 18) }} />
            <input placeholder="Search artists, genres or agents" aria-label="Search artists" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        ) : null}
        <div className="section" style={{ marginTop: 8 }}>
          {!list.length ? (
            <EmptyState
              icon="mic"
              title={query ? 'No matches' : 'No artists yet'}
              body={query ? 'Try another name, genre or agent.' : 'Artists are added when you create a booking, or add one here with their agent details.'}
            />
          ) : (
            <div className="card flush venue-list">
              <div className="list">
                {list.map((a) => (
                  <div {...clickableProps} key={a.id} className="row venue-booking-row" onClick={() => navigate(`/artists/${encodeURIComponent(a.id)}`)}>
                    <div className="ic venue-avatar" aria-hidden="true">{initials(a.name)}</div>
                    <div className="body">
                      <b>{a.name}</b>
                      <span>{[a.genre, a.agentName ? `Agent: ${a.agentName}` : ''].filter(Boolean).join(' · ') || 'No details yet'}</span>
                    </div>
                    <div className="trail">{artistSummary(a, today, venue.bookings)} <Icon name="chevR" size={15} /></div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}

export function VenueArtistPage(){
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const venue = useVenue();
  const today = todayStr();
  const a = artistById(id);

  if(!a){
    return (
      <>
        <DetailBar title="Artists" fallback="artists" />
        <div className="screen-pad">
          <EmptyState icon="mic" title="This artist no longer exists" body="They may have been deleted on this device." />
        </div>
      </>
    );
  }

  const mine = venue.bookings.filter((b) => b.artistId === a.id);
  const upcoming = sortedBookings(mine.filter((b) => !isPast(b, today)));
  const past = sortedBookings(mine.filter((b) => isPast(b, today)), -1);

  const confirmDelete = () => {
    const key = call('sheetCallback', `venue-del-artist-${a.id}`, () => {
      deleteArtist(a.id);
      venueToast('Artist deleted', 'trash');
      navigate('/artists', { replace: true });
    });
    call('openSheetReact', `Delete ${a.name}?`, 'common.confirm', {
      msg: mine.length
        ? `This also deletes their ${mine.length} booking${mine.length === 1 ? '' : 's'} from this device. This cannot be undone.`
        : 'This removes the artist from this device. This cannot be undone.',
      confirmLabel: 'Delete artist',
      danger: true,
      onConfirmKey: key,
    });
  };

  return (
    <>
      <DetailBar
        title="Artists"
        fallback="artists"
        right={(
          <button type="button" className="header-btn" aria-label="Edit artist" onClick={() => openVenueSheet('Edit artist', 'venue.artist', { id: a.id })}>
            <Icon name="edit" size={18} />
          </button>
        )}
      />
      <div className="screen-pad">
        <div className="venue-hero">
          <h1 className="show-hero-title">{a.name}</h1>
          <div className="venue-hero-date">{[a.genre, `${mine.filter(isLive).length} show${mine.filter(isLive).length === 1 ? '' : 's'} here`].filter(Boolean).join(' · ')}</div>
        </div>

        <button type="button" className="btn cta" style={{ marginBottom: 20 }} onClick={() => openVenueSheet('New booking', 'venue.booking', { artistId: a.id })}>
          <Icon name="plus" size={18} /> Book {a.name}
        </button>

        <div className="venue-detail-columns">
          <div>
            <div className="venue-section">
              <div className="section-head"><div className="section-title">Upcoming</div></div>
              {upcoming.length ? (
                <div className="card flush venue-list"><div className="list">
                  {upcoming.map((b) => <BookingRow key={b.id} booking={b} today={today} />)}
                </div></div>
              ) : (
                <div className="card"><div className="empty-inline"><b>Nothing coming up</b><span>Book them for a date above.</span></div></div>
              )}
            </div>
            {past.length ? (
              <div className="venue-section">
                <div className="section-head"><div className="section-title">Past</div></div>
                <div className="card flush venue-list"><div className="list">
                  {past.map((b) => <BookingRow key={b.id} booking={b} today={today} />)}
                </div></div>
              </div>
            ) : null}
          </div>
          <div>
            <div className="venue-section">
              <div className="section-head"><div className="section-title">Agent</div></div>
              <div className="card">
                <div className="venue-kv is-2">
                  <div><span>Name</span><b className={a.agentName ? '' : 'is-empty'}>{a.agentName || 'Not set'}</b></div>
                  <div><span>Phone</span><b className={a.agentPhone ? '' : 'is-empty'}>{a.agentPhone || 'Not set'}</b></div>
                </div>
                <div className="venue-kv" style={{ marginTop: 14, gridTemplateColumns: '1fr' }}>
                  <div><span>Email</span><b className={a.agentEmail ? '' : 'is-empty'}>{a.agentEmail || 'Not set'}</b></div>
                </div>
                {a.agentEmail || a.agentPhone ? (
                  <div className="venue-contact-links">
                    {a.agentEmail ? <a className="cta-outline secondary" href={`mailto:${encodeURIComponent(a.agentEmail)}`}><Icon name="chat" size={16} /> Email</a> : null}
                    {a.agentPhone ? <a className="cta-outline secondary" href={`tel:${a.agentPhone.replace(/\s+/g, '')}`}><Icon name="phone" size={16} /> Call</a> : null}
                  </div>
                ) : null}
              </div>
            </div>
            {a.notes ? (
              <div className="venue-section">
                <div className="section-head"><div className="section-title">Notes</div></div>
                <div className="card"><div className="venue-notes">{a.notes}</div></div>
              </div>
            ) : null}
          </div>
        </div>

        <button type="button" className="btn secondary" style={{ marginTop: 4 }} onClick={confirmDelete}>
          <Icon name="trash" size={16} /> Delete artist
        </button>
        <div className="spacer" />
      </div>
    </>
  );
}
