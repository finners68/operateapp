import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { iconHtml } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import { artistById, sortedBookings, todayStr, useVenue } from './venueStore.js';
import { BookingRow, DetailBar, EmptyState, fmtDayLong, initials } from './ui.jsx';

export default function VenueSearchPage(){
  const navigate = useNavigate();
  const venue = useVenue();
  const today = todayStr();
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const hit = (...fields: (string | undefined)[]) => fields.some((f) => (f || '').toLowerCase().includes(query));

  const shows = query ? sortedBookings(venue.bookings.filter((b) =>
    hit(artistById(b.artistId)?.name, b.support, b.notes, b.date, fmtDayLong(b.date)) || [...b.guests, ...b.party, ...b.contacts, ...b.stays].some((x) => hit(x.name)) || b.feed.some((f) => f.kind === 'message' && hit(f.text))), -1) : [];
  const artists = query ? venue.artists.filter((a) => hit(a.name, a.genre, a.agentName, a.agentEmail)) : [];
  const nothing = query && !shows.length && !artists.length;

  return (
    <>
      <DetailBar title="Home" fallback="home" />
      <div className="screen-pad">
        <div className="searchbar" style={{ marginBottom: 16 }}>
          <span className="ic" dangerouslySetInnerHTML={{ __html: iconHtml('search', 18) }} />
          <input autoFocus placeholder="Search shows, artists, people or messages" aria-label="Search your venue" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {!query ? <EmptyState icon="search" title="Search your venue" body="Find a show by artist, date, guest, hotel or something said in its messages." /> : null}
        {nothing ? <EmptyState icon="search" title="No matches" body="Try another name or date." /> : null}
        {shows.length ? (
          <div className="venue-section">
            <div className="section-head"><div className="section-title">Shows</div><span className="venue-section-note">{shows.length}</span></div>
            <div className="card flush"><div className="list">{shows.map((b) => <BookingRow key={b.id} booking={b} today={today} />)}</div></div>
          </div>
        ) : null}
        {artists.length ? (
          <div className="venue-section">
            <div className="section-head"><div className="section-title">Artists</div></div>
            <div className="card flush"><div className="list">{artists.map((a) => (
              <div {...clickableProps} key={a.id} className="row venue-booking-row" onClick={() => navigate(`/artists/${encodeURIComponent(a.id)}`)}>
                <div className="ic venue-avatar" aria-hidden="true">{initials(a.name)}</div>
                <div className="body"><b>{a.name}</b><span>{[a.genre, a.agentName ? `Agent: ${a.agentName}` : ''].filter(Boolean).join(' · ') || 'No details yet'}</span></div>
                <div className="trail"><Icon name="chevR" size={15} /></div>
              </div>
            ))}</div></div>
          </div>
        ) : null}
        <div className="spacer" />
      </div>
    </>
  );
}
