/* The artist shows list's layout, filled with the venue's shows. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMon, iconHtml, parseDT, relDay } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import { artistById, getVenue, isPast, roomById, sortedBookings, todayStr, unreadFor, useVenue, type Booking } from './venueStore.js';
import { EmptyState, HoldNote, MONTHS, fmtDay, openVenueSheet, parseDay, setTimes, statusColor } from './ui.jsx';

const FILTERS = [
  ['all', 'All'], ['upcoming', 'Upcoming'], ['past', 'Past'], ['confirmed', 'Confirmed'],
  ['offer', 'Offer'], ['hold', 'Hold'], ['enquiry', 'Enquiry'], ['cancelled', 'Cancelled'],
] as const;
type FilterKey = typeof FILTERS[number][0];

function applyFilter(list: Booking[], f: FilterKey, today: string){
  if(f === 'upcoming') return sortedBookings(list.filter((b) => !isPast(b, today)));
  if(f === 'past') return sortedBookings(list.filter((b) => isPast(b, today)), -1);
  return sortedBookings(f === 'all' ? list : list.filter((b) => b.status === f), -1);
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

function ShowRow({ b }: { b: Booking }){
  const navigate = useNavigate();
  const d = parseDT(b.date);
  const name = artistById(b.artistId)?.name || 'Unknown artist';
  const unread = unreadFor(b, 'venue');
  const detail = [getVenue().profile.rooms.length > 1 ? roomById(b.roomId)?.name : '', setTimes(b)].filter(Boolean).join(' · ');
  return (
    <div className="row show-row">
      <div className="ic show-date-ic" style={{ background: 'color-mix(in srgb, var(--accent-2) 14%, transparent)', color: 'var(--accent-2)' }} aria-label={fmtDay(b.date)}>
        {d ? <><span className="show-date-day">{d.getDate()}</span><span className="show-date-mon">{(getMon() || [])[d.getMonth()] || ''}</span></> : '—'}
      </div>
      <div {...clickableProps} className="show-row-wash show-row-card" style={{ ['--show-row-accent' as any]: statusColor(b.status) }} onClick={() => navigate(`/bookings/${encodeURIComponent(b.id)}`)}>
        <div className="body">
          <b>{name}</b>
          <span>{detail}<HoldNote b={b} /></span>
        </div>
        {unread ? <span className="venue-unread" role="img" aria-label={`${unread} new`}>{unread}</span> : null}
        <button type="button" className="header-btn show-row-edit" title="Edit show" aria-label={`Edit ${name}`} onClick={(e) => { e.stopPropagation(); openVenueSheet('Edit show', 'venue.booking', { id: b.id }); }}>
          <Icon name="edit" size={16} />
        </button>
        <div className="trail">
          <span style={{ fontSize: 12, fontWeight: 400 }}>{relDay(b.date)}</span>
          <Icon name="chevR" size={15} />
        </div>
      </div>
    </div>
  );
}

function emptyCopy(filter: FilterKey, query: string): [string, string] {
  if(query) return ['No matches', 'Try another search term.'];
  if(filter === 'past') return ['You have no past shows.', 'Shows move here the day after they happen.'];
  if(filter === 'upcoming' || filter === 'all') return [filter === 'all' ? 'You have no shows.' : 'You have no upcoming shows.', 'Use Add show in the header, then share it with the artist.'];
  return [`You have no ${filter === 'enquiry' ? 'enquiries' : `${filter} shows`}.`, 'Change a show’s stage when you edit it.'];
}

export default function VenueShowsPage(){
  const venue = useVenue();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const list = applyFilter(venue.bookings.filter((b) => !query || [artistById(b.artistId)?.name, b.support, roomById(b.roomId)?.name].some((x) => (x || '').toLowerCase().includes(query))), filter, todayStr());
  const [title, body] = emptyCopy(filter, query);

  return (
    <div className="tab-page">
      <div className="tab-page-sticky">
        <div className="lg-header">
          <div><div className="lg-title">Shows</div></div>
          <div className="shows-header-actions">
            <button type="button" className="btn cta shows-header-add shows-header-add-icon" aria-label="Add show" onClick={() => openVenueSheet('Add show', 'venue.booking', {})}>
              <Icon name="plus" size={22} />
            </button>
          </div>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        <div className="shows-view-tools">
          <div className="searchbar">
            <span className="ic" dangerouslySetInnerHTML={{ __html: iconHtml('search', 18) }} />
            <input placeholder="Search artist or room" aria-label="Search artist or room" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="chips shows-filter-chips">
            {FILTERS.map(([k, l]) => (
              <button key={k} type="button" className={`chip cta-filter-chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="section" style={{ marginTop: 8 }}>
          <div className="shows-list-head"><span className="shows-filter-total">{list.length} total</span></div>
          {list.length ? (
            <div className="shows-month-board venue-month-board">
              {groupByMonth(list).map((g) => (
                <div key={g.label} className="shows-month-col">
                  <div className="shows-month">{g.label}</div>
                  <div className="shows-list-stack">{g.items.map((b) => <ShowRow key={b.id} b={b} />)}</div>
                </div>
              ))}
            </div>
          ) : <EmptyState icon="music" title={title} body={body} />}
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}
