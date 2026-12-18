import { useNavigate } from 'react-router-dom';
import { call } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import {
  STATUS_META, advanceProgress, artistById, getVenue, roomById,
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
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(n || 0);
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

export function StatusTag({ status }: { status: BookingStatus }){
  const meta = STATUS_META[status] || STATUS_META.enquiry;
  return <span className={`tag venue-tag is-${meta.tone}`}>{meta.label}</span>;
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
  const { done, total } = advanceProgress(booking);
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
          {booking.status === 'confirmed' && booking.date >= today ? ` · Advanced ${done}/${total}` : ''}
        </span>
      </div>
      <div className="trail">
        <StatusTag status={booking.status} />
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
