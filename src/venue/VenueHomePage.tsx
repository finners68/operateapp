import { useNavigate } from 'react-router-dom';
import { call } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import {
  artistById, isLive, isPast, loadExampleData, needsReply, progress, roomById, sortedBookings, todayStr,
  unreadFor, useVenue, waitingOn, type Booking,
} from './venueStore.js';
import { BookingRow, EmptyState, StatusTag, bookingTimes, fmtDay, fmtDayLong, openVenueSheet, venueToast } from './ui.jsx';
import { openSection, when } from './SharedShowSections.jsx';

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
  const { done, total } = progress(next);
  const open = () => navigate(`/bookings/${encodeURIComponent(next.id)}`);
  return (
    <div className="card tap venue-tonight" role="button" tabIndex={0} onClick={open}
      onKeyDown={(e) => { if(e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); open(); } }}>
      <div className="venue-tonight-head">
        <div className="venue-eyebrow">{isTonight ? 'Tonight' : 'Next show'}</div>
        <StatusTag status={next.status} holdRank={next.holdRank} />
      </div>
      <div className="venue-tonight-title">{artist ? artist.name : 'Unknown artist'}</div>
      <div className="venue-tonight-meta">{meta}{tonight.length > 1 ? ` · +${tonight.length - 1} more tonight` : ''}</div>
      {next.status === 'confirmed' ? (
        <>
          <div className="progress" role="img" aria-label={`${done} of ${total} sorted`}><i style={{ width: `${total ? done / total * 100 : 100}%` }} /></div>
          <div className="venue-tonight-meta" style={{ marginTop: 8 }}>{next.sharedAt ? `${done} of ${total} sorted between you` : 'Not shared with the artist yet'}</div>
          <div className="venue-contact-links">
            {([['messages', 'Messages', 'chat'], ['guests', 'Guest list', 'ticket'], ['travel', 'Travel', 'car']] as const).map(([k, l, icon]) => (
              <button key={k} type="button" className="cta-outline secondary" onClick={(e) => { e.stopPropagation(); openSection(next, k); open(); }}><Icon name={icon} size={16} /> {l}</button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** One show with the first things waiting on someone. */
function WaitingRow({ b, who }: { b: Booking; who: 'venue' | 'artist' }){
  const navigate = useNavigate();
  const items = waitingOn(b, who);
  return (
    <button type="button" className="row venue-row-btn" onClick={() => { openSection(b, items[0].section); navigate(`/bookings/${encodeURIComponent(b.id)}`); }}>
      <div className="body"><b>{artistById(b.artistId)?.name || 'Unknown artist'}</b><span>{items.slice(0, 3).map((c) => c.label).join(', ')}{items.length > 3 ? ` +${items.length - 3} more` : ''}</span></div>
      <div className="trail">{fmtDay(b.date)} <Icon name="chevR" size={15} /></div>
    </button>
  );
}

function Section({ title, count, children, empty }: { title: string; count: number; children: any; empty: [string, string] }){
  return (
    <div className="venue-section">
      <div className="section-head"><div className="section-title">{title}</div>{count ? <span className="venue-section-note">{count}</span> : null}</div>
      {count ? <div className="card flush venue-list"><div className="list">{children}</div></div>
        : <div className="card"><div className="empty-inline"><b>{empty[0]}</b><span>{empty[1]}</span></div></div>}
    </div>
  );
}

export default function VenueHomePage(){
  const venue = useVenue();
  const today = todayStr();
  const navigate = useNavigate();
  const coming = sortedBookings(venue.bookings.filter((b) => b.status === 'confirmed' && !isPast(b, today)));
  const onYou = coming.filter((b) => waitingOn(b, 'venue').length);
  const onArtists = coming.filter((b) => waitingOn(b, 'artist').length);
  const offers = sortedBookings(venue.bookings.filter((b) => needsReply(b, today)));
  const news = venue.bookings.filter((b) => b.sharedAt && unreadFor(b, 'venue'))
    .map((b) => ({ b, last: b.feed.filter((f) => f.by === 'artist').pop()! })).sort((x, y) => y.last.at - x.last.at);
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
            <button type="button" className="home-action cta-solid" onClick={() => openVenueSheet('New show', 'venue.booking', {})}>
              <Icon name="plus" size={18} /> New show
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
            body="Add a show, then share it with the artist. You put in the times, travel, hotel and venue info, and they confirm or send back what they need."
          >
            <button type="button" className="cta-outline" onClick={() => openVenueSheet('Venue details', 'venue.profile', {})}>
              <Icon name="edit" size={16} /> Set up venue
            </button>
            <button type="button" className="cta-outline secondary" onClick={() => { loadExampleData(); venueToast('Example shows added'); }}>
              <Icon name="sparkle" size={16} /> Try example data
            </button>
          </EmptyState>
        ) : (
          <>
            <TonightCard today={today} />

            <div className="venue-home-columns">
              <div>
                <Section title="New from artists" count={news.length} empty={['No new messages', 'Replies and requests from artists show up here.']}>
                  {news.map(({ b, last }) => (
                    <button key={b.id} type="button" className="row venue-row-btn" onClick={() => { openSection(b, 'messages'); navigate(`/bookings/${encodeURIComponent(b.id)}`); }}>
                      <div className="body"><b>{artistById(b.artistId)?.name || 'Unknown artist'}</b><span>{last.text}</span></div>
                      <div className="trail">{when(last.at)} <span className="venue-unread" aria-label={`${unreadFor(b, 'venue')} new`}>{unreadFor(b, 'venue')}</span></div>
                    </button>
                  ))}
                </Section>
                <Section title="Waiting on you" count={onYou.length} empty={['All caught up', 'Artists have everything they need from you.']}>
                  {onYou.slice(0, 6).map((b) => <WaitingRow key={b.id} b={b} who="venue" />)}
                </Section>
              </div>
              <div>
                <Section title="Waiting on artists" count={onArtists.length} empty={['Nothing outstanding', 'No artist owes you anything right now.']}>
                  {onArtists.slice(0, 6).map((b) => <WaitingRow key={b.id} b={b} who="artist" />)}
                </Section>
                <Section title="Offers & holds" count={offers.length} empty={['Nothing open', 'Enquiries, holds and offers show up here.']}>
                  {offers.slice(0, 6).map((b) => <BookingRow key={b.id} booking={b} today={today} />)}
                </Section>
              </div>
            </div>
          </>
        )}
        <div className="spacer" />
      </section>
    </div>
  );
}
