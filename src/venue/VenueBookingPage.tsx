import { useNavigate, useParams } from 'react-router-dom';
import { call } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import {
  ADVANCE_ITEMS, DEAL_LABEL, advanceProgress, artistById, bookingById, deleteBooking, isLive,
  roomById, setBookingStatus, toggleAdvance, todayStr, useVenue,
  type Booking, type BookingStatus,
} from './venueStore.js';
import { DetailBar, EmptyState, StatusTag, fmtDayLong, fmtMoney, openVenueSheet, soonLabel, venueToast } from './ui.jsx';

type Step = { text: string; primary?: [string, BookingStatus, string]; secondary?: [string, BookingStatus, string] };

/* Venue-side next steps: what the venue does at each stage of a booking. */
const NEXT_STEP: Record<BookingStatus, Step> = {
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
  confirmed: {
    text: 'Confirmed. Work through advancing below so nothing is missing on the day.',
  },
  cancelled: {
    text: 'This booking is cancelled, so the night shows as free.',
    primary: ['Reopen as enquiry', 'enquiry', 'Booking reopened'],
  },
};

function KV({ label, value }: { label: string; value: string }){
  return (
    <div>
      <span>{label}</span>
      <b className={value ? '' : 'is-empty'}>{value || 'Not set'}</b>
    </div>
  );
}

function offerMailto(b: Booking, artistName: string, email: string, v: VenueState){
  const room = roomById(b.roomId);
  const lines = [
    `Hi,`,
    ``,
    `We'd like to offer ${artistName} ${fmtDayLong(b.date)} at ${v.profile.name || 'our venue'}${room && v.profile.rooms.length > 1 ? ` (${room.name})` : ''}.`,
    ``,
    `Deal: ${DEAL_LABEL[b.dealType]}${b.fee ? `, ${fmtMoney(b.fee)}` : ''}`,
    b.ticketPrice ? `Ticket price: ${fmtMoney(b.ticketPrice)}` : '',
    b.doors ? `Doors: ${b.doors}` : '',
    b.setTime ? `Set time: ${b.setTime}` : '',
    b.curfew ? `Curfew: ${b.curfew}` : '',
    ``,
    `Let us know if that works.`,
  ].filter((l, i, arr) => l !== '' || arr[i - 1] !== '');
  const subject = `Offer: ${artistName}, ${fmtDayLong(b.date)}`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
}

type VenueState = ReturnType<typeof useVenue>;

export default function VenueBookingPage(){
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const venue = useVenue();
  const today = todayStr();
  const b = bookingById(id);

  if(!b){
    return (
      <>
        <DetailBar title="Shows" fallback="shows" />
        <div className="screen-pad">
          <EmptyState icon="music" title="This booking no longer exists" body="It may have been deleted on this device." />
        </div>
      </>
    );
  }

  const artist = artistById(b.artistId);
  const artistName = artist?.name || 'Unknown artist';
  const room = roomById(b.roomId);
  const step = NEXT_STEP[b.status];
  const { done, total } = advanceProgress(b);
  const clashes = venue.bookings.filter((o) => o.id !== b.id && o.date === b.date && o.roomId === b.roomId && isLive(o));
  const capacity = room?.capacity || 0;
  const gross = capacity && b.ticketPrice ? capacity * b.ticketPrice : 0;

  const move = (status: BookingStatus, msg: string) => {
    setBookingStatus(b.id, status);
    venueToast(msg);
  };

  const confirmCancel = () => {
    const key = call('sheetCallback', `venue-cancel-${b.id}`, () => move('cancelled', 'Show cancelled'));
    call('openSheetReact', 'Cancel this show?', 'common.confirm', {
      msg: `${artistName} on ${fmtDayLong(b.date)} will be marked as cancelled and the night will show as free. You can reopen it later.`,
      confirmLabel: 'Cancel show',
      danger: true,
      onConfirmKey: key,
    });
  };

  const confirmDelete = () => {
    const key = call('sheetCallback', `venue-del-${b.id}`, () => {
      deleteBooking(b.id);
      venueToast('Booking deleted', 'trash');
      navigate('/shows', { replace: true });
    });
    call('openSheetReact', 'Delete this booking?', 'common.confirm', {
      msg: 'This removes the booking and its advancing from this device. This cannot be undone.',
      confirmLabel: 'Delete booking',
      danger: true,
      onConfirmKey: key,
    });
  };

  return (
    <>
      <DetailBar
        title="Shows"
        fallback="shows"
        right={(
          <button type="button" className="header-btn" aria-label="Edit booking" onClick={() => openVenueSheet('Edit booking', 'venue.booking', { id: b.id })}>
            <Icon name="edit" size={18} />
          </button>
        )}
      />
      <div className="screen-pad">
        <div className="venue-hero">
          <h1 className="show-hero-title">{artistName}</h1>
          <div className="venue-hero-date">
            {[fmtDayLong(b.date), soonLabel(b.date, today), venue.profile.rooms.length > 1 && room ? room.name : ''].filter(Boolean).join(' · ')}
          </div>
          <div className="venue-hero-tags">
            <StatusTag status={b.status} />
            {b.status === 'confirmed' ? <span className="venue-section-note">Advanced {done}/{total}</span> : null}
          </div>
        </div>

        {clashes.length ? (
          <div className="card venue-next-step" style={{ borderColor: 'var(--orange-soft)' }}>
            <div className="venue-eyebrow" style={{ color: 'var(--orange)' }}>Also on this night</div>
            <p style={{ marginTop: 6 }}>
              {clashes.map((c) => `${artistById(c.artistId)?.name || 'Unknown artist'} (${c.status === 'offer' ? 'offer sent' : c.status})`).join(', ')}
              {' '}in the same room.
            </p>
          </div>
        ) : null}

        <div className="card venue-next-step">
          <div className="venue-eyebrow">Next step</div>
          <p style={{ marginTop: 6 }}>{step.text}</p>
          {step.primary || step.secondary ? (
            <div className="btn-row">
              {step.primary ? <button type="button" className="btn" onClick={() => move(step.primary![1], step.primary![2])}>{step.primary[0]}</button> : null}
              {step.secondary ? <button type="button" className="btn secondary" onClick={() => move(step.secondary![1], step.secondary![2])}>{step.secondary[0]}</button> : null}
            </div>
          ) : null}
        </div>

        <div className="venue-detail-columns">
          <div>
            <div className="venue-section">
              <div className="section-head"><div className="section-title">Times</div></div>
              <div className="card venue-kv">
                <KV label="Load-in" value={b.loadIn} />
                <KV label="Doors" value={b.doors} />
                <KV label="Set time" value={b.setTime} />
                <KV label="Curfew" value={b.curfew} />
              </div>
            </div>

            <div className="venue-section">
              <div className="section-head"><div className="section-title">Deal</div></div>
              <div className="card venue-kv">
                <KV label="Type" value={DEAL_LABEL[b.dealType]} />
                <KV label={b.dealType === 'door' ? 'Artist share' : b.dealType === 'versus' ? 'Guarantee' : 'Fee'} value={b.fee ? (b.dealType === 'door' ? `${b.fee}%` : fmtMoney(b.fee)) : ''} />
                <KV label="Deposit" value={b.deposit ? fmtMoney(b.deposit) : ''} />
                <KV label="Ticket price" value={b.ticketPrice ? fmtMoney(b.ticketPrice) : ''} />
                <KV label="Capacity" value={capacity ? String(capacity) : ''} />
                <KV label="Gross if sold out" value={gross ? fmtMoney(gross) : ''} />
              </div>
            </div>

            <div className="venue-section">
              <div className="section-head"><div className="section-title">Notes</div></div>
              <div className="card">
                <div className={`venue-notes${b.notes ? '' : ' is-empty'}`}>{b.notes || 'No notes yet. Add them when you edit the booking.'}</div>
              </div>
            </div>
          </div>

          <div>
            <div className="venue-section">
              <div className="section-head">
                <div className="section-title">Advancing</div>
                <span className="venue-section-note">{done}/{total}</span>
              </div>
              <div className="card flush">
                {ADVANCE_ITEMS.map((item) => {
                  const on = !!b.advancing?.[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`venue-check${on ? ' is-done' : ''}`}
                      aria-pressed={on}
                      onClick={() => toggleAdvance(b.id, item.key)}
                    >
                      <span className="venue-check-box" aria-hidden="true">{on ? <Icon name="check" size={14} /> : null}</span>
                      <span className="venue-check-label">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="venue-section">
              <div className="section-head"><div className="section-title">Artist & agent</div></div>
              <div className="card">
                <div className="venue-kv is-2">
                  <KV label="Artist" value={artistName} />
                  <KV label="Agent" value={artist?.agentName || ''} />
                </div>
                <div className="venue-contact-links">
                  {artist ? (
                    <button type="button" className="cta-outline secondary" onClick={() => navigate(`/artists/${encodeURIComponent(artist.id)}`)}>
                      <Icon name="mic" size={16} /> Artist page
                    </button>
                  ) : null}
                  {artist?.agentEmail ? (
                    <a className="cta-outline secondary" href={offerMailto(b, artistName, artist.agentEmail, venue)}>
                      <Icon name="chat" size={16} /> {b.status === 'enquiry' || b.status === 'hold' || b.status === 'offer' ? 'Email offer' : 'Email agent'}
                    </a>
                  ) : null}
                  {artist?.agentPhone ? (
                    <a className="cta-outline secondary" href={`tel:${artist.agentPhone.replace(/\s+/g, '')}`}>
                      <Icon name="phone" size={16} /> Call agent
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="btn-row" style={{ marginTop: 4 }}>
          {b.status !== 'cancelled' ? (
            <button type="button" className="btn danger" onClick={confirmCancel}>Cancel show</button>
          ) : null}
          <button type="button" className="btn secondary" onClick={confirmDelete}><Icon name="trash" size={16} /> Delete</button>
        </div>
        <div className="spacer" />
      </div>
    </>
  );
}
