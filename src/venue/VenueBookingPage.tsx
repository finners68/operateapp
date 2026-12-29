/* One shared show, laid out like the artist's show page. `?view=artist` shows it as
   the artist sees it, so both sides can be tried before accounts are linked. */
import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Group, Icon, ShowSectionNav, isOpen, useStoreRevision } from '../show/ui.jsx';
import { iconHtml } from '../api/operate.js';
import {
  HOLD_LABEL, artistById, bookingById, closedOn, isLive, progress, roomById, saveBooking, setBookingStatus,
  shareBooking, useVenue, type Booking, type BookingStatus, type Party,
} from './venueStore.js';
import { DetailBar, EmptyState, StatusTag, fmtDay, fmtDayLong, fmtMoney, openVenueSheet, venueToast } from './ui.jsx';
import { SECTIONS, SectionBody, foldId, openSection, partyName, sectionSummary } from './SharedShowSections.jsx';

type Step = { text: string; primary?: [string, BookingStatus, string]; secondary?: [string, BookingStatus, string] };

/* What the venue does at each stage before a show is confirmed. */
const NEXT_STEP: Partial<Record<BookingStatus, Step>> = {
  enquiry: {
    text: 'An agent has asked about this date. Hold the night while you decide, or go straight to an offer.',
    primary: ['Place hold', 'hold', 'Date held'],
    secondary: ['Send offer', 'offer', 'Marked as offer sent'],
  },
  hold: {
    text: 'This night is held for the artist. Send an offer, or release the hold to free the date.',
    primary: ['Send offer', 'offer', 'Marked as offer sent'],
    secondary: ['Release hold', 'cancelled', 'Hold released'],
  },
  offer: {
    text: 'Your offer is with the agent. Confirm the show when they accept.',
    primary: ['Artist accepted', 'confirmed', 'Show confirmed'],
    secondary: ['Offer declined', 'cancelled', 'Marked as declined'],
  },
  cancelled: {
    text: 'This show is cancelled, so the night shows as free.',
    primary: ['Reopen as enquiry', 'enquiry', 'Show reopened'],
  },
};

function offerMailto(b: Booking, artistName: string, email: string, venueName: string){
  const lines = [
    'Hi,', '', `We'd like to offer ${artistName} ${fmtDayLong(b.date)} at ${venueName || 'our venue'}${roomById(b.roomId) ? ` (${roomById(b.roomId)!.name})` : ''}.`, '',
    b.dealType === 'door' ? `Deal: ${b.fee}% of the door` : `Deal: ${fmtMoney(b.fee)}${b.dealType === 'versus' ? ` guarantee${b.splitPct ? ` or ${b.splitPct}% of the door, whichever is higher` : ''}` : ' flat fee'}`,
    ...([['Doors', b.doors], ['Set time', b.setTime], ['Curfew', b.curfew]] as const).filter(([, v]) => v).map(([l, v]) => `${l}: ${v}`),
    '', 'Let us know if that works.',
  ];
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Offer: ${artistName}, ${fmtDayLong(b.date)}`)}&body=${encodeURIComponent(lines.join('\n'))}`;
}

function VenueNextStep({ b, bookings }: { b: Booking; bookings: Booking[] }){
  const artist = artistById(b.artistId);
  const name = partyName(b, 'artist');
  const clashes = bookings.filter((o) => o.id !== b.id && o.date === b.date && o.roomId === b.roomId && isLive(o));
  const closed = isLive(b) ? closedOn(b.date, b.roomId) : [];
  const step = NEXT_STEP[b.status];

  const move = (status: BookingStatus, msg: string) => {
    if(status === 'hold'){
      /* Join the queue behind any holds already on this room and night. */
      const holdRank = Math.min(HOLD_LABEL.length, Math.max(0, ...clashes.filter((c) => c.status === 'hold').map((c) => c.holdRank)) + 1);
      saveBooking({ ...b, status, holdRank });
      venueToast(`${HOLD_LABEL[holdRank - 1]} placed`);
      return;
    }
    setBookingStatus(b.id, status);
    if(b.status === 'hold' && status === 'cancelled'){
      /* Everyone waiting behind this hold moves up one. */
      const behind = clashes.filter((c) => c.status === 'hold' && c.holdRank > b.holdRank);
      behind.forEach((c) => saveBooking({ ...c, holdRank: c.holdRank - 1 }));
      if(behind.length){ venueToast('Hold released. Other holds moved up'); return; }
    }
    venueToast(msg);
  };

  return (
    <>
      {closed.length ? (
        <div className="card venue-next-step">
          <div className="venue-eyebrow" style={{ color: 'var(--orange)' }}>Marked unavailable</div>
          <p>This night is closed{closed[0].reason ? ` for ${closed[0].reason}` : ''}. Move the show, or reopen the night in the calendar.</p>
        </div>
      ) : null}
      {clashes.length ? (
        <div className="card venue-next-step">
          <div className="venue-eyebrow" style={{ color: 'var(--orange)' }}>Also on this night</div>
          <p>{clashes.map((c) => `${partyName(c, 'artist')} (${c.status === 'offer' ? 'offer sent' : c.status === 'hold' ? HOLD_LABEL[c.holdRank - 1] : c.status})`).join(', ')} in the same room.</p>
        </div>
      ) : null}
      {step ? (
        <div className="card venue-next-step">
          <div className="venue-eyebrow">Next step</div>
          <p>{step.text}</p>
          <div className="btn-row">
            {step.primary ? <button type="button" className="btn" onClick={() => move(step.primary![1], step.primary![2])}>{step.primary[0]}</button> : null}
            {step.secondary ? <button type="button" className="btn secondary" onClick={() => move(step.secondary![1], step.secondary![2])}>{step.secondary[0]}</button> : null}
          </div>
          {artist?.agentEmail && b.status !== 'cancelled' ? <a className="cta-outline secondary venue-below" href={offerMailto(b, name, artist.agentEmail, partyName(b, 'venue'))}><Icon name="chat" size={16} /> Email offer to {artist.agentName || 'agent'}</a> : null}
        </div>
      ) : null}
      {b.status === 'confirmed' && !b.sharedAt ? (
        <div className="card venue-next-step">
          <div className="venue-eyebrow">Next step</div>
          <p>Share this show with {name}. They’ll see the times, travel, hotel and venue info you add, and can confirm or send back what you need. Your notes stay private.</p>
          <div className="btn-row"><button type="button" className="btn" onClick={() => { shareBooking(b.id); venueToast(`Shared with ${name}`); }}>Share with {name}</button></div>
        </div>
      ) : null}
    </>
  );
}

export default function VenueBookingPage(){
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const venue = useVenue();
  useStoreRevision();   // sections open and close through the app's fold state
  const b = bookingById(id);
  const me: Party = b?.sharedAt && params.get('view') === 'artist' ? 'artist' : 'venue';

  useEffect(() => {
    if(b && !SECTIONS.some((s) => isOpen(foldId(b, s.key), false)) && typeof window.setFoldOpen === 'function') window.setFoldOpen(foldId(b, 'overview'), true);
  }, [id]);

  if(!b){
    return (
      <>
        <DetailBar title="Shows" fallback="shows" />
        <div className="screen-pad"><EmptyState icon="music" title="This show no longer exists" body="It may have been deleted on this device." /></div>
      </>
    );
  }

  const artistName = partyName(b, 'artist');
  const venueName = partyName(b, 'venue');
  const room = roomById(b.roomId);
  const { done, total } = progress(b);
  const advancing = done === total ? ['completed', 'Completed'] : done ? ['in_progress', 'In progress'] : ['not_started', 'Not started'];
  const place = [venueName, venue.profile.city].filter(Boolean).join(', ');
  const flip = () => setParams(me === 'venue' ? { view: 'artist' } : {}, { replace: true });

  return (
    <>
      <DetailBar
        title="Shows"
        fallback="shows"
        right={(
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {b.sharedAt ? <button type="button" className="chip cta-filter-chip" onClick={flip}>{me === 'venue' ? 'See artist’s view' : 'Back to venue view'}</button> : null}
            {me === 'venue' ? <button type="button" className="header-btn" style={{ width: 36, height: 36 }} aria-label="Edit show" title="Edit show" onClick={() => openVenueSheet('Edit show', 'venue.booking', { id: b.id })}><Icon name="edit" size={18} /></button> : null}
          </div>
        )}
      />
      <div className="screen-pad show-detail show-detail-react venue-shared" style={{ '--show-color': 'var(--accent)' } as any} key={me}>
        {me === 'artist' ? <div className="venue-as" role="status"><Icon name="users" size={16} /> This is what {artistName} sees. Anything you do here is done as them.</div> : null}
        <div className="dhero show-hero">
          <div className="cat-bar" style={{ background: 'var(--accent)' }} />
          <div className="show-hero-head">
            <div className="show-hero-top"><StatusTag status={b.status} holdRank={b.holdRank} /></div>
            {isLive(b) ? (
              <div className={`show-hero-advancing show-hero-advancing-dd is-${advancing[0]}`}>
                <button type="button" className="show-hero-advancing-btn" aria-label={`Show advancing: ${advancing[1]}, ${done} of ${total} ready`} onClick={() => openSection(b, 'overview')}>
                  <span className="show-hero-advancing-k">Show advancing</span>
                  <span className="show-hero-advancing-v">{advancing[1]}</span>
                </button>
              </div>
            ) : null}
          </div>
          <h1 className="show-hero-title">{me === 'venue' ? artistName : venueName}</h1>
          <div className="show-hero-place">{[me === 'venue' ? place : venue.profile.city, venue.profile.rooms.length > 1 ? room?.name : '', b.support ? `with ${b.support}` : ''].filter(Boolean).join(' · ')}</div>
          <div className="show-hero-facts">
            <span>{fmtDay(b.date)}</span>
            {b.loadIn ? <span>Venue arrival {b.loadIn}</span> : null}
            {b.setTime ? <span>Set {b.setTime}{b.setEnd ? `–${b.setEnd}` : ''}</span> : null}
          </div>
        </div>

        {me === 'venue' ? <VenueNextStep b={b} bookings={venue.bookings} /> : null}

        <div className="show-detail-sections">
          <ShowSectionNav sections={SECTIONS.map((s) => ({ id: foldId(b, s.key), title: s.title, icon: s.icon }))} />
          <div className="show-groups">
            {SECTIONS.map((s) => (
              <Group key={s.key} id={foldId(b, s.key)} title={s.title} icon={iconHtml(s.icon, 20)} summary={sectionSummary(s.key, { b, me })} className={s.className || ''} defaultOpen={s.key === 'overview'}>
                <SectionBody section={s.key} b={b} me={me} />
              </Group>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
