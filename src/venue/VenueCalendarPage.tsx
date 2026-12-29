/* The artist calendar's layout, filled with the venue's shows. It shares the artist
   calendar's month and selected day, so the month picker and arrows behave the same. */
import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { useContentTransition } from '../app/useContentTransition.js';
import { call, fmtCalAgendaDayTitle, getCalendarState, getDow, getMonths, getStore, parseDT, subscribeStore } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import {
  artistById, bookingsByDate, closedOn, deleteClosedNight, isLive, isPast, isVenueClosed, roomById, sortedBookings,
  todayStr, useVenue, type Booking, type ClosedNight,
} from './venueStore.js';
import { HoldNote, openConfirm, openVenueSheet, setTimes, statusColor, venueToast } from './ui.jsx';

const pad = (n: number) => String(n).padStart(2, '0');

function ShowBlock({ b, rooms }: { b: Booking; rooms: number }){
  const navigate = useNavigate();
  return (
    <div className="ag-show" style={{ ['--ag-show-status' as string]: statusColor(b.status) }} {...clickableProps} onClick={() => navigate(`/bookings/${encodeURIComponent(b.id)}`)}>
      <div className="ag-show-b">
        <b>{artistById(b.artistId)?.name || 'Unknown artist'}</b>
        <span>{setTimes(b) || 'TBA'}<HoldNote b={b} /></span>
      </div>
      {rooms > 1 ? <div className="ag-loc">{roomById(b.roomId)?.name}</div> : null}
    </div>
  );
}

function ClosedBlock({ c }: { c: ClosedNight }){
  const where = c.roomId ? roomById(c.roomId)?.name : 'Whole venue';
  const reopen = () => openConfirm({
    key: `venue-reopen-${c.id}`, title: 'Unblock this night?', label: 'Unblock',
    msg: `${where} will show as free again.`,
    onConfirm: () => { deleteClosedNight(c.id); venueToast('Night unblocked'); },
  });
  return (
    <div className="ag-mark is-allday" {...clickableProps} onClick={reopen}>
      <div className="ag-noent" aria-hidden="true"><Icon name="ban" size={20} /></div>
      <div className="ag-mark-b"><b>{c.reason || 'Blocked'}</b><span>{where}</span></div>
    </div>
  );
}

export default function VenueCalendarPage(){
  const venue = useVenue();
  useSyncExternalStore(subscribeStore, () => getStore()?._seq || 0, () => 0);
  const { y, m, sel } = getCalendarState();
  const MONTHS = getMonths() || [];
  const DOW = getDow() || [];
  const today = todayStr();
  const monthMotion = useContentTransition(`${y}-${m}`);
  const by = bookingsByDate();
  const monthKey = `${y}-${pad(m + 1)}`;

  const startDow = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const prevDays = new Date(y, m, 0).getDate();
  const cells: any[] = [];
  for(let i = 0; i < startDow; i++) cells.push(<div className="cal-cell other" key={`p${i}`}>{prevDays - startDow + i + 1}</div>);
  for(let d = 1; d <= daysInMonth; d++){
    const ds = `${monthKey}-${pad(d)}`;
    const shows = (by[ds] || []).filter(isLive);
    const blocked = closedOn(ds).length > 0;
    cells.push(
      <div {...clickableProps}
        key={ds}
        className={`cal-cell tap ${ds === today ? 'today' : ''} ${shows.length ? 'has' : ''} ${blocked ? 'has-block' : ''} ${sel === ds ? 'sel' : ''}`}
        onClick={() => call('selectCalDay', ds)}
        title={`View shows on ${ds}`}
      >
        {blocked ? <span className="cal-block-flag" aria-label={isVenueClosed(ds) ? 'Venue blocked on this day' : 'A room is blocked on this day'}><Icon name="ban" size={11} /></span> : null}
        {d}
        {shows.length ? <div className="evt-dots">{shows.slice(0, 3).map((b) => <i key={b.id} style={{ background: statusColor(b.status) }} />)}</div> : null}
      </div>
    );
  }
  for(let i = startDow + daysInMonth; i % 7 !== 0; i++) cells.push(<div className="cal-cell other" key={`n${i}`}>{i - startDow - daysInMonth + 1}</div>);

  /* Like the artist calendar, this month leaves out nights that have been and gone. */
  const inView = (date: string) => (sel ? date === sel : date.startsWith(monthKey) && !(monthKey === today.slice(0, 7) && date < today));
  const days: Record<string, { shows: Booking[]; closed: ClosedNight[] }> = {};
  const day = (ds: string) => (days[ds] = days[ds] || { shows: [], closed: [] });
  sortedBookings(venue.bookings.filter((b) => inView(b.date) && (sel || isLive(b) || isPast(b, today)))).forEach((b) => day(b.date).shows.push(b));
  venue.closed.filter((c) => inView(c.date)).forEach((c) => day(c.date).closed.push(c));
  const dates = Object.keys(days).sort();

  return (
    <div className="tab-page tab-page-cal">
      <div className="tab-page-sticky">
        <div className="lg-header lg-header-cal">
          <div className="lg-title">Calendar</div>
          <button type="button" className="cta-outline cal-header-add" onClick={() => openVenueSheet('Add show', 'venue.booking', sel ? { date: sel } : {})}>
            <Icon name="plus" size={18} /> Add show
          </button>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        <div ref={monthMotion} className="desktop-cal-split">
          <div className="desktop-cal-grid-col">
            <div className="card cal-grid-expanded" style={{ padding: '16px 14px 14px' }}>
              <div className="cal-head">
                <div className="cal-head-left">
                  <button type="button" className="cal-month cal-month-btn" aria-label="Choose month" onClick={() => call('sheetCalMonth')}>
                    {MONTHS[m]} {y}
                    <span className="cal-month-chev" aria-hidden="true"><Icon name="chevDown" size={16} /></span>
                  </button>
                  {sel ? <button type="button" className="chip cta-filter-chip cal-view-whole-month-btn" onClick={() => call('clearCalSel')}>View month</button> : null}
                </div>
                <div className="cal-head-actions">
                  <button type="button" className="chip cta-filter-chip" onClick={() => openVenueSheet('Block a night', 'venue.closedNight', sel ? { date: sel } : {})}>Block</button>
                  <div className="cal-nav cal-nav-arrows">
                    <button type="button" aria-label="Previous month" onClick={() => call('calMove', -1)}><Icon name="chevL" size={18} /></button>
                    <button type="button" aria-label="Next month" onClick={() => call('calMove', 1)}><Icon name="chevR" size={18} /></button>
                  </div>
                </div>
              </div>
              <div className="cal-grid venue-cal-grid">
                {DOW.map((d: string) => <div className="cal-dow" key={d}>{d[0]}</div>)}
                {cells}
              </div>
            </div>
          </div>
          <div className="desktop-cal-agenda-col">
            <div className="section" style={{ marginTop: 8 }}>
              <div className="section-head"><div className="section-title">{sel ? fmtCalAgendaDayTitle(sel) : `${MONTHS[m]} ${y}`}</div></div>
              {dates.length ? dates.map((ds) => {
                const d = parseDT(ds);
                return (
                  <div className="agenda-day" key={ds}>
                    <div className={`agenda-date ${ds === today ? 'today' : ''}`}>
                      <span className="ad-dow">{d ? DOW[d.getDay()] : ''}</span>
                      <span className="ad-num">{d ? d.getDate() : ''}</span>
                    </div>
                    <div className="agenda-list">
                      {days[ds].closed.map((c) => <ClosedBlock key={c.id} c={c} />)}
                      {days[ds].shows.map((b) => <ShowBlock key={b.id} b={b} rooms={venue.profile.rooms.length} />)}
                    </div>
                  </div>
                );
              }) : (
                <div className="empty">
                  <div className="ic"><Icon name="calendar" size={26} /></div>
                  <b>Nothing {sel ? 'this day' : 'this month'}</b>
                  <span>Use Add show above to create one, then tap its day on the calendar.</span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}
