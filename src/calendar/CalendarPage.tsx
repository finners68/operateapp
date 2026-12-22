import { useSyncExternalStore } from 'react';
import { useContentTransition } from '../app/useContentTransition.js';
import { call, fmtCalAgendaDayTitle, getCalendarState, getCats, getDow, getMonths, getSel, getStore, itemSort, parseDT, showPassed, subscribeStore } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import { ShowListTitle } from '../show/ShowListTitle.jsx';
import { clickableProps } from '../components/clickable.js';
import { showStatusColor } from './showStatus.js';

function useStoreTick(){
  return useSyncExternalStore(
    subscribeStore,
    () => getStore()?._seq || 0,
    () => 0
  );
}

function calState(){
  const fn = getCalendarState;
  if(typeof fn === 'function') return fn();
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth(), sel: null, gridOpen: true };
}

function PageIntro({ id, title, body }: Record<string, any>){
  const html = call('pageIntro', id, title, body);
  if(!html) return null;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

function pad(n: any){
  return String(n).padStart(2, '0');
}

function todayStr(){
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function eventsByDate(){
  const byDate: Record<string, any[]> = {};
  const sel = getSel();
  const list = sel?.events ? sel.events() : [];
  list.forEach((e: any) => {
    if(!e?.date) return;
    (byDate[e.date] = byDate[e.date] || []).push(e);
  });
  return byDate;
}

function blocksByDate(){
  const byDate: Record<string, any[]> = {};
  (getStore()?.events || []).forEach((e: any) => {
    if(e?.kind !== 'marker' || !e.date) return;
    (byDate[e.date] = byDate[e.date] || []).push(e);
  });
  return byDate;
}

function blockTimeLabel(e: any){
  if(e?.allDay || (!e?.start && !e?.end)) return 'All day';
  if(e.start && e.end) return `${e.start} – ${e.end}`;
  if(e.start) return `From ${e.start}`;
  if(e.end) return `Until ${e.end}`;
  return 'Blocked';
}

function ShowBlock({ e }: Record<string, any>){
  const time = e.setTime ? `${e.setTime}${e.endTime ? ` – ${e.endTime}` : ''}` : 'TBA';
  const statusColor = showStatusColor(e?.status);
  return (
    <div
      className="ag-show"
      style={{ ['--ag-show-status' as string]: statusColor }}
      {...clickableProps}
      onClick={() => call('openView', 'event', e.id)}
    >
      <div className="ag-show-b">
        <b><ShowListTitle show={e} fallback="Show" /></b>
        <span>{e.organisationName ? `${e.organisationName} · ` : ''}{time}</span>
      </div>
      {e.city ? <div className="ag-loc">{e.city}</div> : null}
    </div>
  );
}

function MarkBlock({ e }: Record<string, any>){
  const timed = !e.allDay && (e.start || e.end);
  return (
    <div
      className={`ag-mark${timed ? ' is-timed' : ' is-allday'}`}
      {...clickableProps}
      onClick={() => call('openItem', e.id)}
    >
      <div className="ag-noent" aria-hidden="true">
        {timed ? <Icon name="clock" size={20} /> : <Icon name="ban" size={20} />}
      </div>
      <div className="ag-mark-b">
        <b>{e.title || 'Blocked'}</b>
        <span>{blockTimeLabel(e)}</span>
      </div>
    </div>
  );
}

function AgendaItem({ e }: Record<string, any>){
  if(e.kind === 'travel' || e.kind === 'stay'){
    /* Rare in month agenda (filtered out), keep a safe fallback. */
    const html = call('agendaItem', e);
    if(html) return <div dangerouslySetInnerHTML={{ __html: html }} />;
    return null;
  }
  if(e.kind === 'marker') return <MarkBlock e={e} />;
  return <ShowBlock e={e} />;
}

function MonthAgenda({ y, m, sel, today }: Record<string, any>){
  const store = getStore();
  const DOW = getDow() || [];
  const days = {};
  const now = new Date();
  const hidePassedInMonthRollup = !sel && y === now.getFullYear() && m === now.getMonth();
  (store?.events || []).forEach((e: any) => {
    if(e.kind === 'travel' || e.kind === 'stay') return;
  /* Whole current month: hide wrapped shows; tapping a day or browsing another month shows them. */
    if(hidePassedInMonthRollup && showPassed && showPassed(e)) return;
    const d = parseDT ? parseDT(e.date) : null;
    if(!d || d.getFullYear() !== y || d.getMonth() !== m) return;
    if(sel && e.date !== sel) return;
    (days[e.date] = days[e.date] || []).push(e);
  });
  const dates = Object.keys(days).sort();
  if(!dates.length){
    return (
      <div className="empty">
        <div className="ic"><Icon name="calendar" size={26} /></div>
        <b>Nothing {sel ? 'this day' : 'this month'}</b>
        <span>Use Add show above to create one, then tap its day on the calendar.</span>
      </div>
    );
  }
  return (
    <div>
      {dates.map((ds: any) => {
        const d = parseDT ? parseDT(ds) : null;
        const items = days[ds].slice().sort(itemSort || ((a: any, b: any) => 0));
        return (
          <div className="agenda-day" key={ds}>
            <div className={`agenda-date ${ds === today ? 'today' : ''}`}>
              <span className="ad-dow">{d ? (DOW[d.getDay()] || '') : ''}</span>
              <span className="ad-num">{d ? d.getDate() : ''}</span>
            </div>
            <div className="agenda-list">
              {items.map((e: any) => <AgendaItem key={e.id} e={e} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CalGrid({ y, m, sel, today }: Record<string, any>){
  const MONTHS = getMonths() || [];
  const DOW = getDow() || [];
  const first = new Date(y, m, 1);
  const startDow = first.getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const prevDays = new Date(y, m, 0).getDate();
  const byDate = eventsByDate();
  const blocks = blocksByDate();
  const cells: any[] = [];

  for(let i = 0; i < startDow; i++){
    const d = prevDays - startDow + i + 1;
    cells.push(<div className="cal-cell other" key={`p${d}`}>{d}</div>);
  }
  for(let d = 1; d <= daysInMonth; d++){
    const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
    const evs = byDate[ds] || [];
    const blocked = (blocks[ds] || []).length > 0;
    cells.push(
      <div {...clickableProps}
        key={ds}
        className={`cal-cell tap ${ds === today ? 'today' : ''} ${evs.length ? 'has' : ''} ${blocked ? 'has-block' : ''} ${sel === ds ? 'sel' : ''}`}
        onClick={() => call('selectCalDay', ds)}
        title={`View shows on ${ds}`}
      >
        {blocked ? (
          <span className="cal-block-flag" aria-label="Blocked time on this day">
            <Icon name="ban" size={11} />
          </span>
        ) : null}
        {d}
        {evs.length ? (
          <div className="evt-dots">
            {evs.slice(0, 3).map((e: any, i: any) => (
              <i key={e.id || i} style={{ background: showStatusColor(e.status) }} />
            ))}
          </div>
        ) : null}
      </div>
    );
  }
  const total = startDow + daysInMonth;
  for(let i = total; i % 7 !== 0; i++){
    const d = i - total + 1;
    cells.push(<div className="cal-cell other" key={`n${d}`}>{d}</div>);
  }

  return (
    <div className="card cal-grid-expanded" style={{ padding: '16px 14px 14px' }}>
      <div className="cal-head">
        <div className="cal-head-left">
          <button
            type="button"
            className="cal-month cal-month-btn"
            aria-label="Choose month"
            onClick={() => call('sheetCalMonth')}
          >
            {MONTHS[m]} {y}
            <span className="cal-month-chev" aria-hidden="true"><Icon name="chevDown" size={16} /></span>
          </button>
          {sel ? (
            <button
              type="button"
              className="chip cta-filter-chip cal-view-whole-month-btn"
              onClick={() => call('clearCalSel')}
            >
              View month
            </button>
          ) : null}
        </div>
        <div className="cal-head-actions">
          <button
            type="button"
            className="chip cta-filter-chip"
            onClick={() => call('sheetCalBlock', sel || '')}
          >
            Block
          </button>
          <div className="cal-nav cal-nav-arrows">
            <button type="button" aria-label="Previous month" onClick={() => call('calMove', -1)}><Icon name="chevL" size={18} /></button>
            <button type="button" aria-label="Next month" onClick={() => call('calMove', 1)}><Icon name="chevR" size={18} /></button>
          </div>
        </div>
      </div>
      <div className="cal-grid">
        {DOW.map((d: any) => <div className="cal-dow" key={d}>{d[0]}</div>)}
        {cells}
      </div>
    </div>
  );
}

export default function CalendarPage(){
  useStoreTick();
  const { y, m, sel } = calState();
  const MONTHS = getMonths() || [];
  const today = todayStr();
  const monthMotion = useContentTransition(`${y}-${m}`);

  return (
    <div className="tab-page tab-page-cal">
      <div className="tab-page-sticky">
        <div className="lg-header lg-header-cal">
          <div className="lg-title">Calendar</div>
          <button type="button" className="cta-outline cal-header-add" onClick={() => call('sheetEvent')}>
            <Icon name="plus" size={18} /> Add show
          </button>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        <PageIntro
          id="calendar"
          title="Your master schedule"
          body="Tap the month name to jump to another month. Tap a day for that day only, or View month to see the full month again."
        />
        <div ref={monthMotion} className="desktop-cal-split">
          <div className="desktop-cal-grid-col">
            <CalGrid y={y} m={m} sel={sel} today={today} />
          </div>
          <div className="desktop-cal-agenda-col">
            <div className="section" style={{ marginTop: 8 }}>
              <div className="section-head">
                <div className="section-title">
                  {sel ? (fmtCalAgendaDayTitle ? fmtCalAgendaDayTitle(sel) : sel) : `${MONTHS[m]} ${y}`}
                </div>
              </div>
              <MonthAgenda y={y} m={m} sel={sel} today={today} />
            </div>
          </div>
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}
