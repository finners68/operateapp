import { useNavigate } from 'react-router-dom';
import { call } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import { showStatusColor } from '../calendar/showStatus.js';
import {
  HOLD_LABEL, STATUS_META, isLive, unreadFor, waitingOn, artistById, getVenue, roomById,
  type Booking, type BookingStatus,
} from './venueStore.js';
import './venue.css';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function parseDay(ds: string){
  const [y, m, d] = String(ds || '').split('-').map(Number);
  if(!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/** "Fri 12 Mar", via the engine's fmtDate so dates read the same everywhere. */
export function fmtDay(ds: string){
  return call('fmtDate', ds) || ds;
}

export function fmtDayLong(ds: string){
  return call('fmtDateLong', ds) || fmtDay(ds);
}

export function fmtMoney(n: number, currency = getVenue().profile.currency || 'GBP'){
  try{
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: Number.isInteger(n || 0) ? 0 : 2, maximumFractionDigits: 2 }).format(n || 0);
  }catch(_){
    return `${currency} ${Math.round(n || 0)}`;
  }
}

export function relDay(ds: string, today: string){
  const a = parseDay(ds); const b = parseDay(today);
  if(!a || !b) return '';
  const diff = Math.round((a.getTime() - b.getTime()) / 86400000);
  if(diff === 0) return 'Tonight';
  if(diff === 1) return 'Tomorrow';
  if(diff === -1) return 'Last night';
  if(diff > 1 && diff < 7) return `In ${diff} days`;
  if(diff < 0) return `${-diff} days ago`;
  return fmtDay(ds);
}

/** "Tonight", "In 3 days", "2 days ago" within a week either side; otherwise empty. */
export function soonLabel(ds: string, today: string){
  const a = parseDay(ds); const b = parseDay(today);
  if(!a || !b) return '';
  const diff = Math.round((a.getTime() - b.getTime()) / 86400000);
  return Math.abs(diff) < 7 ? relDay(ds, today) : '';
}

export function openVenueSheet(title: string, kind: string, props: Record<string, any> = {}){
  call('openSheetReact', title, kind, props);
}

export function venueToast(msg: string, icon = 'check'){
  call('toast', msg, icon);
}

/** Small centred confirm. `label` is the action button. */
export function openConfirm({ key, title, msg, label, danger = false, onConfirm }: { key: string; title: string; msg: string; label: string; danger?: boolean; onConfirm: () => void }){
  call('openSheetReact', title, 'common.confirm', { msg, confirmLabel: label, danger, onConfirmKey: call('sheetCallback', key, onConfirm) });
}

export function StatusTag({ status, holdRank }: { status: BookingStatus; holdRank?: number }){
  const meta = STATUS_META[status] || STATUS_META.enquiry;
  return <span className={`tag venue-tag is-${meta.tone}`}>{status === 'hold' ? HOLD_LABEL[(holdRank || 1) - 1] || meta.label : meta.label}</span>;
}

/** Same colours as the artist side, plus blue for an enquiry. */
export function statusColor(status: BookingStatus){
  return status === 'enquiry' ? 'var(--blue)' : showStatusColor(status === 'offer' ? 'hold' : status);
}

/** Stages the colour alone can't tell apart: " · 2nd hold", " · Offer sent". */
export function HoldNote({ b }: { b: Booking }){
  if(b.status === 'confirmed') return null;
  return <> · {b.status === 'hold' ? HOLD_LABEL[b.holdRank - 1] : STATUS_META[b.status].label}</>;
}

export function setTimes(b: Booking){
  return b.setTime ? `${b.setTime}${b.setEnd ? ` – ${b.setEnd}` : ''}` : '';
}

/** Round + at the end of a section heading. */
export function AddButton({ label, onClick }: { label: string; onClick: () => void }){
  return <button type="button" className="venue-add" aria-label={label} onClick={onClick}><Icon name="plus" size={18} /></button>;
}

export function CheckRow({ on, label, sub, onToggle }: { on: boolean; label: string; sub?: string; onToggle: () => void }){
  return (
    <button type="button" className={`venue-check${on ? ' is-done' : ''}`} aria-pressed={on} onClick={onToggle}>
      <span className="venue-check-box" aria-hidden="true">{on ? <Icon name="check" size={14} /> : null}</span>
      <span className="venue-check-label">{label}{sub ? <small>{sub}</small> : null}</span>
    </button>
  );
}

export function DateTile({ date }: { date: string }){
  const d = parseDay(date);
  return (
    <div className="ic venue-date-tile" aria-hidden="true">
      <span className="venue-date-day">{d ? d.getDate() : '–'}</span>
      <span className="venue-date-mon">{d ? MON[d.getMonth()] : ''}</span>
    </div>
  );
}

export function bookingTimes(b: Booking){
  const bits: string[] = [];
  if(b.doors) bits.push(`Doors ${b.doors}`);
  if(b.setTime) bits.push(`On ${b.setTime}`);
  return bits.join(' · ');
}

export function BookingRow({ booking, today, showDate = true }: { booking: Booking; today: string; showDate?: boolean }){
  const navigate = useNavigate();
  const artist = artistById(booking.artistId);
  const room = roomById(booking.roomId);
  const venue = getVenue();
  const meta = [venue.profile.rooms.length > 1 && room ? room.name : '', bookingTimes(booking)].filter(Boolean).join(' · ');
  const active = isLive(booking) && booking.date >= today;
  const mine = active && booking.status === 'confirmed' ? waitingOn(booking, 'venue').length : 0;
  const unread = unreadFor(booking, 'venue');
  return (
    <div {...clickableProps}
      className="row venue-booking-row"
      onClick={() => navigate(`/bookings/${encodeURIComponent(booking.id)}`)}
    >
      {showDate ? <DateTile date={booking.date} /> : null}
      <div className="body">
        <b>{artist ? artist.name : 'Unknown artist'}</b>
        <span>
          {showDate ? `${relDay(booking.date, today)}${meta ? ' · ' : ''}` : ''}{meta || (showDate ? '' : 'Times to be set')}
        </span>
        {mine || (active && booking.status === 'confirmed' && !booking.sharedAt) ? <span className="venue-row-todo">{booking.sharedAt ? '' : 'Not shared yet'}{!booking.sharedAt && mine ? ' · ' : ''}{mine ? `${mine} waiting on you` : ''}</span> : null}
      </div>
      <div className="trail">
        {unread ? <span className="venue-unread" aria-label={`${unread} new`}>{unread}</span> : null}
        <StatusTag status={booking.status} holdRank={booking.holdRank} />
        <Icon name="chevR" size={15} />
      </div>
    </div>
  );
}

export function DetailBar({ title, fallback, right }: { title: string; fallback: string; right?: any }){
  const navigate = useNavigate();
  const back = () => {
    const idx = (typeof window !== 'undefined' && window.history.state && typeof window.history.state.idx === 'number') ? window.history.state.idx : 0;
    if(idx > 0) navigate(-1);
    else call('go', fallback);
  };
  return (
    <div className="detail-top">
      <div className="detail-bar">
        <button type="button" className="back-btn" onClick={back}>
          <Icon name="chevL" size={20} /> {title}
        </button>
        <div style={{ flex: 1 }} />
        {right || <div style={{ width: 36 }} />}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, children }: { icon: string; title: string; body: string; children?: any }){
  return (
    <div className="empty">
      <div className="ic"><Icon name={icon} size={28} /></div>
      <b>{title}</b>
      <span>{body}</span>
      {children ? <div className="venue-empty-actions">{children}</div> : null}
    </div>
  );
}

export function initials(name: string){
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
}
