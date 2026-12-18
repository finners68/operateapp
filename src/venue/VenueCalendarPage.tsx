import { useState } from 'react';
import { clickableProps } from '../components/clickable.js';
import { Icon } from '../show/ui.jsx';
import { STATUS_META, bookingsByDate, isLive, sortedBookings, todayStr, useVenue, type Booking } from './venueStore.js';
import { BookingRow, MONTHS, fmtDayLong, openVenueSheet } from './ui.jsx';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const TONE_VAR: Record<string, string> = { blue: 'var(--blue)', orange: 'var(--orange)', green: 'var(--green)', red: 'var(--red)' };
const pad = (n: number) => String(n).padStart(2, '0');

export default function VenueCalendarPage(){
  const venue = useVenue();
  const today = todayStr();
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [sel, setSel] = useState<string | null>(null);
  const { y, m } = ym;

  const by = bookingsByDate();
  const first = new Date(y, m, 1);
  const startDow = first.getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const prevDays = new Date(y, m, 0).getDate();
  const monthKey = `${y}-${pad(m + 1)}`;

  const move = (delta: number) => {
    const d = new Date(y, m + delta, 1);
    setYm({ y: d.getFullYear(), m: d.getMonth() });
    setSel(null);
  };

  let freeCount = 0;
  let bookedCount = 0;
  const cells: any[] = [];
  for(let i = 0; i < startDow; i++){
    cells.push(<div className="cal-cell other" key={`p${i}`}>{prevDays - startDow + i + 1}</div>);
  }
  for(let d = 1; d <= daysInMonth; d++){
    const ds = `${monthKey}-${pad(d)}`;
    const items = by[ds] || [];
    const live = items.filter(isLive);
    if(ds >= today){ if(live.length) bookedCount++; else freeCount++; }
    const label = live.length
      ? `${fmtDayLong(ds)}: ${live.length} booking${live.length > 1 ? 's' : ''}`
      : `${fmtDayLong(ds)}: free night`;
    cells.push(
      <div {...clickableProps}
        key={ds}
        className={`cal-cell tap venue-cal-cell ${ds === today ? 'today' : ''} ${live.length ? 'has' : ''} ${sel === ds ? 'sel' : ''}`}
        aria-label={label}
        title={label}
        onClick={() => setSel(sel === ds ? null : ds)}
      >
        {d}
        {live.length ? (
          <div className="evt-dots">
            {live.slice(0, 3).map((b) => <i key={b.id} style={{ background: TONE_VAR[STATUS_META[b.status].tone] }} />)}
          </div>
        ) : null}
      </div>
    );
  }
  for(let i = startDow + daysInMonth; i % 7 !== 0; i++){
    cells.push(<div className="cal-cell other" key={`n${i}`}>{i - startDow - daysInMonth + 1}</div>);
  }

  const monthList: Booking[] = sortedBookings(venue.bookings.filter((b) => b.date.startsWith(monthKey)));
  const dayList: Booking[] = sel ? sortedBookings(by[sel] || []) : [];
  const dayLive = dayList.filter(isLive);

  return (
    <div className="tab-page tab-page-cal">
      <div className="tab-page-sticky">
        <div className="lg-header lg-header-cal">
          <div className="lg-title">Calendar</div>
          <button type="button" className="cta-outline cal-header-add" onClick={() => openVenueSheet('New booking', 'venue.booking', sel ? { date: sel } : {})}>
            <Icon name="plus" size={18} /> New booking
          </button>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        <div className="desktop-cal-split">
          <div className="desktop-cal-grid-col">
            <div className="card cal-grid-expanded" style={{ padding: '16px 14px 14px' }}>
              <div className="cal-head">
                <div className="cal-head-left">
                  <div className="cal-month">{MONTHS[m]} {y}</div>
                  {sel ? (
                    <button type="button" className="chip cta-filter-chip cal-view-whole-month-btn" onClick={() => setSel(null)}>
                      View whole month
                    </button>
                  ) : null}
                </div>
                <div className="cal-nav cal-nav-arrows">
                  <button type="button" aria-label="Previous month" onClick={() => move(-1)}><Icon name="chevL" size={18} /></button>
                  <button type="button" aria-label="Next month" onClick={() => move(1)}><Icon name="chevR" size={18} /></button>
                </div>
              </div>
              <div className="cal-grid">
                {DOW.map((d, i) => <div className="cal-dow" key={i}>{d}</div>)}
                {cells}
              </div>
            </div>
            <div className="venue-cal-summary" style={{ marginTop: 12 }}>
              {monthKey < today.slice(0, 7)
                ? `${monthList.filter(isLive).length} shows this month`
                : `${bookedCount} nights booked or held · ${freeCount} free nights left this month`}
            </div>
          </div>
          <div className="desktop-cal-agenda-col">
            <div className="section" style={{ marginTop: 8 }}>
              <div className="section-head">
                <div className="section-title">{sel ? fmtDayLong(sel) : `${MONTHS[m]} ${y}`}</div>
              </div>
              {sel && !dayLive.length && sel >= today ? (
                <div className="card venue-free-night" style={{ marginBottom: 12 }}>
                  <div>
                    <b>Free night</b>
                    <span>Nothing is booked or held on this date.</span>
                  </div>
                  <button type="button" className="cta-outline" onClick={() => openVenueSheet('New booking', 'venue.booking', { date: sel })}>
                    <Icon name="plus" size={16} /> Book this date
                  </button>
                </div>
              ) : null}
              {(sel ? dayList : monthList).length ? (
                <div className="card flush venue-list">
                  <div className="list">
                    {(sel ? dayList : monthList).map((b) => <BookingRow key={b.id} booking={b} today={today} showDate={!sel} />)}
                  </div>
                </div>
              ) : !sel ? (
                <div className="card"><div className="empty-inline"><b>Nothing booked this month</b><span>Tap a day to book it.</span></div></div>
              ) : sel < today ? (
                <div className="card"><div className="empty-inline"><b>No show on this date</b></div></div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}
