import { useNavigate } from 'react-router-dom';
import { call } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import {
  addDays, advanceProgress, artistById, freeNights, isLive, loadExampleData, needsReply,
  roomById, sortedBookings, todayStr, useVenue,
} from './venueStore.js';
import { BookingRow, EmptyState, StatusTag, bookingTimes, fmtDayLong, openVenueSheet, venueToast } from './ui.jsx';

function greeting(){
  const h = new Date().getHours();
  if(h < 12) return 'Good morning';
  if(h < 18) return 'Good afternoon';
  return 'Good evening';
}

function TonightCard({ today }: { today: string }){
  const navigate = useNavigate();
  const venue = useVenue();
  const upcoming = sortedBookings(venue.bookings.filter((b) => isLive(b) && b.date >= today));
  const tonight = upcoming.filter((b) => b.date === today);
  const next = tonight[0] || upcoming.find((b) => b.status === 'confirmed') || upcoming[0];
  if(!next){
    return (
      <div className="card venue-tonight">
        <div className="venue-eyebrow">Next show</div>
        <div className="venue-tonight-title">Nothing booked yet</div>
        <div className="venue-tonight-meta">Add a booking to see it here.</div>
      </div>
    );
  }
  const artist = artistById(next.artistId);
  const room = roomById(next.roomId);
  const isTonight = next.date === today;
  const meta = [
    isTonight ? '' : fmtDayLong(next.date),
    venue.profile.rooms.length > 1 && room ? room.name : '',
    bookingTimes(next),
  ].filter(Boolean).join(' · ');
  const { done, total } = advanceProgress(next);
  return (
    <div
      className="card tap venue-tonight"
      role="button"
      tabIndex={0}
      onClick={() => navigate(`/bookings/${encodeURIComponent(next.id)}`)}
      onKeyDown={(e) => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); navigate(`/bookings/${encodeURIComponent(next.id)}`); } }}
    >
      <div className="venue-tonight-head">
        <div className="venue-eyebrow">{isTonight ? 'Tonight' : 'Next show'}</div>
        <StatusTag status={next.status} />
      </div>
      <div className="venue-tonight-title">{artist ? artist.name : 'Unknown artist'}</div>
      <div className="venue-tonight-meta">
        {meta}
        {next.status === 'confirmed' ? ` · Advanced ${done}/${total}` : ''}
        {tonight.length > 1 ? ` · +${tonight.length - 1} more tonight` : ''}
      </div>
    </div>
  );
}

export default function VenueHomePage(){
  const venue = useVenue();
  const today = todayStr();
  const live = venue.bookings.filter(isLive);
  const confirmedThisMonth = live.filter((b) => b.status === 'confirmed' && b.date.slice(0, 7) === today.slice(0, 7)).length;
  const awaiting = sortedBookings(venue.bookings.filter((b) => needsReply(b, today)));
  const free30 = freeNights(today, 30);
  const advanceDue = sortedBookings(live.filter((b) => {
    if(b.status !== 'confirmed' || b.date < today || b.date > addDays(today, 21)) return false;
    const { done, total } = advanceProgress(b);
    return done < total;
  }));
  const name = venue.profile.name;
  const dateLine = fmtDayLong(today);

  const hasData = venue.bookings.length > 0 || venue.artists.length > 0;

  return (
    <div className="tab-page home-tab venue-home">
      <section className="home-permanent" aria-label="Home">
        <div className="home-hero is-default">
          <div className="home-hero-actions">
            <button type="button" className="header-btn" aria-label="Settings" onClick={() => call('openView', 'settings')}>
              <Icon name="settings" size={20} />
            </button>
          </div>
          <div className="home-hero-text">
            <div className="hero-hello">{greeting()}{name ? <>, <span>{name}</span></> : null}</div>
            <div className="hero-date">{dateLine}</div>
          </div>
        </div>
        <div className="home-permanent-body screen-pad">
          <div className="home-actions home-quick-actions">
            <button type="button" className="home-action cta-solid" onClick={() => openVenueSheet('New booking', 'venue.booking', {})}>
              <Icon name="plus" size={18} /> New booking
            </button>
            <button type="button" className="home-action cta-outline" onClick={() => openVenueSheet('Add artist', 'venue.artist', {})}>
              <Icon name="mic" size={18} /> Add artist
            </button>
          </div>
        </div>
      </section>

      <section className="screen-pad tab-page-body" aria-label="Your venue">
        {!hasData ? (
          <EmptyState
            icon="music"
            title={name ? `Nothing booked at ${name} yet` : 'Start booking your venue'}
            body="Add a booking when an agent gets in touch. Track it from enquiry to hold, offer and confirmed, then advance the show."
          >
            <button type="button" className="cta-outline" onClick={() => openVenueSheet('Venue details', 'venue.profile', {})}>
              <Icon name="edit" size={16} /> Set up venue
            </button>
            <button type="button" className="cta-outline secondary" onClick={() => { loadExampleData(); venueToast('Example bookings added'); }}>
              <Icon name="sparkle" size={16} /> Try example data
            </button>
          </EmptyState>
        ) : (
          <>
            <TonightCard today={today} />

            <div className="venue-stats">
              <div className="card venue-stat">
                <b>{confirmedThisMonth}</b>
                <span>Confirmed this month</span>
              </div>
              <div className="card venue-stat">
                <b>{awaiting.length}</b>
                <span>Waiting on a reply</span>
              </div>
              <div className="card venue-stat">
                <b>{free30}</b>
                <span>Free nights, next 30 days</span>
              </div>
            </div>

            <div className="venue-home-columns">
              <div className="venue-section">
                <div className="section-head">
                  <div className="section-title">Waiting on a reply</div>
                  {awaiting.length ? <span className="venue-section-note">{awaiting.length}</span> : null}
                </div>
                {awaiting.length ? (
                  <div className="card flush venue-list">
                    <div className="list">
                      {awaiting.slice(0, 6).map((b) => <BookingRow key={b.id} booking={b} today={today} />)}
                    </div>
                  </div>
                ) : (
                  <div className="card"><div className="empty-inline"><b>All caught up</b><span>No enquiries, holds or offers are open.</span></div></div>
                )}
              </div>

              <div className="venue-section">
                <div className="section-head">
                  <div className="section-title">To advance</div>
                  <span className="venue-section-note">Next 3 weeks</span>
                </div>
                {advanceDue.length ? (
                  <div className="card flush venue-list">
                    <div className="list">
                      {advanceDue.slice(0, 6).map((b) => <BookingRow key={b.id} booking={b} today={today} />)}
                    </div>
                  </div>
                ) : (
                  <div className="card"><div className="empty-inline"><b>Nothing to chase</b><span>Confirmed shows in the next 3 weeks are fully advanced.</span></div></div>
                )}
              </div>
            </div>
          </>
        )}
        <div className="spacer" />
      </section>
    </div>
  );
}
