import { useState } from 'react';
import { Icon } from '../show/ui.jsx';
import { iconHtml } from '../api/operate.js';
import {
  artistById, isPast, needsReply, sortedBookings, todayStr, useVenue, type Booking,
} from './venueStore.js';
import { BookingRow, EmptyState, MONTHS, openVenueSheet, parseDay } from './ui.jsx';

const FILTERS = [
  { k: 'upcoming', l: 'Upcoming' },
  { k: 'reply', l: 'Waiting on reply' },
  { k: 'confirmed', l: 'Confirmed' },
  { k: 'past', l: 'Past' },
  { k: 'cancelled', l: 'Cancelled' },
  { k: 'all', l: 'All' },
] as const;
type FilterKey = typeof FILTERS[number]['k'];

function applyFilter(list: Booking[], f: FilterKey, today: string){
  switch(f){
    case 'upcoming': return sortedBookings(list.filter((b) => !isPast(b, today) && b.status !== 'cancelled'));
    case 'reply': return sortedBookings(list.filter((b) => needsReply(b, today)));
    case 'confirmed': return sortedBookings(list.filter((b) => b.status === 'confirmed' && !isPast(b, today)));
    case 'past': return sortedBookings(list.filter((b) => isPast(b, today) && b.status !== 'cancelled'), -1);
    case 'cancelled': return sortedBookings(list.filter((b) => b.status === 'cancelled'), -1);
    default: return sortedBookings(list, -1);
  }
}

function groupByMonth(list: Booking[]){
  const out: { label: string; items: Booking[] }[] = [];
  list.forEach((b) => {
    const d = parseDay(b.date);
    const label = d ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : 'No date';
    if(!out.length || out[out.length - 1].label !== label) out.push({ label, items: [] });
    out[out.length - 1].items.push(b);
  });
  return out;
}

const EMPTY_COPY: Record<FilterKey, { title: string; body: string }> = {
  upcoming: { title: 'No upcoming shows', body: 'Add a booking when an agent gets in touch, or when you place a hold.' },
  reply: { title: 'Nothing waiting on a reply', body: 'Enquiries, holds and offers you have sent show up here.' },
  confirmed: { title: 'No confirmed shows coming up', body: 'Confirm a booking once the artist accepts your offer.' },
  past: { title: 'No past shows', body: 'Shows move here the day after they happen.' },
  cancelled: { title: 'No cancelled shows', body: 'Released holds, declined offers and cancelled shows show up here.' },
  all: { title: 'No shows yet', body: 'Add your first booking to get started.' },
};

export default function VenueShowsPage(){
  const venue = useVenue();
  const today = todayStr();
  const [filter, setFilter] = useState<FilterKey>('upcoming');
  const [q, setQ] = useState('');

  const query = q.trim().toLowerCase();
  const searched = query
    ? venue.bookings.filter((b) => (artistById(b.artistId)?.name || '').toLowerCase().includes(query))
    : venue.bookings;
  const list = applyFilter(searched, filter, today);
  const groups = groupByMonth(list);
  const upcomingN = venue.bookings.filter((b) => !isPast(b, today) && b.status !== 'cancelled').length;
  const replyN = venue.bookings.filter((b) => needsReply(b, today)).length;

  return (
    <div className="tab-page">
      <div className="tab-page-sticky">
        <div className="lg-header">
          <div>
            <div className="lg-title">Shows</div>
            <div className="lg-sub">{upcomingN} upcoming · {replyN} waiting on a reply</div>
          </div>
          <div className="shows-header-actions">
            <button type="button" className="btn cta shows-header-add shows-header-add-icon" aria-label="New booking" onClick={() => openVenueSheet('New booking', 'venue.booking', {})}>
              <Icon name="plus" size={22} />
            </button>
          </div>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        <div className="shows-view-tools">
          <div className="searchbar">
            <span className="ic" dangerouslySetInnerHTML={{ __html: iconHtml('search', 18) }} />
            <input placeholder="Search artists" aria-label="Search artists" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="chips shows-filter-chips">
            {FILTERS.map((c) => (
              <button
                key={c.k}
                type="button"
                className={`chip cta-filter-chip${filter === c.k ? ' on' : ''}`}
                aria-pressed={filter === c.k}
                onClick={() => setFilter(c.k)}
              >
                {c.l}
              </button>
            ))}
          </div>
        </div>
        <div className="section" style={{ marginTop: 8 }}>
          {!list.length ? (
            <EmptyState
              icon="music"
              title={query ? 'No matches' : EMPTY_COPY[filter].title}
              body={query ? 'Try another artist name.' : EMPTY_COPY[filter].body}
            />
          ) : groups.map((g) => (
            <div key={g.label}>
              <div className="shows-month">{g.label}</div>
              <div className="card flush venue-list">
                <div className="list">
                  {g.items.map((b) => <BookingRow key={b.id} booking={b} today={today} />)}
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}
