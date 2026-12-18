import { useSyncExternalStore, useEffect, useLayoutEffect, useState, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { call, countdown, flightHasDetails, fmtDate, fmtDateLong, getSel, getStore, notifyStore, pad, parseDT, showTitle, subscribeStore, tickCountdowns } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import {
  buildTodayScheduleRows, stepLocation, todayScheduleLiveState, todayScheduleVisibleRows,
} from './todaySchedule.js';
import {
  collectAccommodationBookings, formatStayWhen, hotelConfirmationPass, pickAccommodation, statusLabel,
} from './accommodation.js';
import {
  collectJourneys, formatJourneyWhen, journeyBoardingPass, journeyCountdown, journeyDurationText,
  journeyDetailLines, journeyEndpointHints,
  journeyPassengerSummary, journeyPlaceDisplay, journeyRoutePlaceLabel, journeyStatusLabel,
  journeySupportingChips, pickNextJourney,
} from './upcomingTravel.js';
import {
  collectUpcomingShows, showCountdownLabel, showCountdownMs, showListStatus, showLocationLine,
  showPerformanceTitle, showSetTimeLine, showVenueLine,
} from './upcomingShows.js';
import {
  HOME_CONTACT_CATEGORIES, buildHomeKeyContactsGrouped, openHomeContact,
} from './keyContacts.js';
import {
  addHomeReminder, addHomeTask, collectHomeTasks, completeHomeTask, formatTaskDue,
  openHomeTask, priorityLabel, statusLabel as taskStatusLabel,
} from './tasksReminders.js';
import { LiveTimelineStepRow, TimelineDayRow } from '../show/timelineShared.jsx';
import { openTimelineStep } from '../show/openTimelineStep.js';
import {
  HOME_GRID_BASE_COLS, HOME_GRID_ROW_PX, appendGridWidget, packStackedGrid,   compactGridItems, colsForViewportWidth,
  dimensionsForWidget, displayGridItem, displayGridLayout, listCapForWidget, reconcileGridItem,
  placeGridWidgetAtPointer,
  removeGridWidget, replaceGridWidgetId, setWidgetSize, sizeTitle, sizeToDensity,
  sortGridItems, storeGridItem, widgetSizeOptions,
} from './homeWidgetGrid.js';
import {
  availableHomeWidgets, homeWidgetMeta, readHomeWidgetGrid, resetHomeWidgetLayout,
  swapOptionsForWidget, writeHomeWidgetGrid,
} from './homeWidgetMeta.js';
import { DailyOverview, buildDailyOverviewLines } from './dailyOverview.jsx';
import {
  DateTile, WidgetAction, WidgetActions, WidgetEmpty, WidgetFacts, WidgetHead, WidgetLink, WidgetPill,
  initialsOf, nightsBetween,
} from './widgetKit.jsx';

import { clickableProps } from '../components/clickable.js';
function useStoreTick(){
  return useSyncExternalStore(
    subscribeStore,
    () => getStore()?._seq || 0,
    () => 0
  );
}

function greeting(){
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function HomeActions({ className = '' }: { className?: string }){
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState('');
  useEffect(() => {
    if(!open) return undefined;
    const close = () => setOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [open]);
  const choose = (fn: any) => {
    setOpen(false);
    fn();
  };
  return (
    <div className={`home-actions${className ? ` ${className}` : ''}`}>
      <div className="home-create">
        <button
          type="button"
          className="home-action cta-solid"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={(e: any) => { e.stopPropagation(); setOpen((v: any) => !v); }}
        >
          <Icon name="plus" size={15} /> Create
        </button>
        {open ? (
          <div className="home-create-menu" onClick={(e: any) => e.stopPropagation()} onPointerLeave={() => setOn('')}>
            {[
              ['show', 'New show', () => call('sheetEvent')],
              ['idea', 'New idea', () => call('sheetIdea')],
              ['note', 'New note', () => call('sheetNote')],
              ['invoice', 'New invoice', () => call('pickEventForInvoice')],
              ['contact', 'New contact', () => call('sheetContact')],
            ].map(([id, label, fn]: any) => (
              <button
                key={id}
                type="button"
                className={on === id ? 'is-on' : ''}
                onPointerDown={() => setOn(id)}
                onPointerEnter={(e: any) => { if(e.pointerType === 'mouse' || e.buttons) setOn(id); }}
                onClick={() => choose(fn)}
              >{label}</button>
            ))}
          </div>
        ) : null}
      </div>
      <button type="button" className="home-action cta-outline" onClick={() => call('sheetItineraryStart')}>
        <Icon name="file" size={15} /> Upload itinerary
      </button>
      <button type="button" className="home-action cta-outline" onClick={() => call('sheetCalendarUpload')}>
        <Icon name="calendar" size={15} /> Upload calendar
      </button>
    </div>
  );
}

function HomePanel({ title, link, children, className = '' }: Record<string, any>){
  return (
    <div className={`home-panel${className ? ` ${className}` : ''}`}>
      <div className="home-panel-head home-panel-head-flex">
        <span>{title}</span>
        {link || null}
      </div>
      <div className="home-panel-body">{children}</div>
    </div>
  );
}

function NoShowsCard(){
  return (
    <div className="wg">
      <WidgetHead icon="music" label="Next show" />
      <WidgetEmpty
        icon="music"
        title="No upcoming shows"
        sub="Add a show to start planning travel and show day."
        action={<WidgetAction icon="plus" primary onClick={() => call('sheetEvent')}>Add show</WidgetAction>}
      />
    </div>
  );
}

function findNextShow(sel: any){
  const list = sel?.events ? sel.events() : [];
  return list.find((e: any) => {
    if(e.status === 'cancelled') return false;
    const passed = call('showPassed', e);
    return passed !== true;
  }) || null;
}

/** "Today", "Tomorrow" or "In 3 days" from the calendar day of `show.date`. */
function nextShowSnippetCountdown(show: any){
  const d = parseDT ? parseDT(show?.date) : null;
  if(!d) return '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const showDay = new Date(d);
  showDay.setHours(0, 0, 0, 0);
  const diff = Math.round((showDay.getTime() - today.getTime()) / 86400000);
  if(diff < 0) return '';
  if(diff === 0) return 'Today';
  if(diff === 1) return 'Tomorrow';
  return `In ${diff} days`;
}

function showStatusPill(show: any){
  const st = show?.status || 'confirmed';
  if(st === 'hold') return <WidgetPill tone="orange">Tentative</WidgetPill>;
  if(st === 'cancelled') return <WidgetPill tone="red">Cancelled</WidgetPill>;
  if(st === 'confirmed') return <WidgetPill tone="green">Confirmed</WidgetPill>;
  return null;
}

function nextShowExtraDetails(show: any){
  const a = show?.advance;
  if(!a) return [];
  const rows: any[] = [];
  if(a.stage) rows.push({ key: 'stage', label: 'Stage', value: String(a.stage) });
  if(a.soundcheck) rows.push({ key: 'soundcheck', label: 'Soundcheck', value: String(a.soundcheck) });
  if(a.access) rows.push({ key: 'access', label: 'Access', value: String(a.access) });
  if(a.curfew) rows.push({ key: 'curfew', label: 'Curfew', value: String(a.curfew) });
  if(a.guestlist) rows.push({ key: 'guestlist', label: 'Guestlist', value: String(a.guestlist) });
  return rows.slice(0, 5);
}

function NextShowHero({ show, density = 'default' }: Record<string, any>){
  const compact = density === 'compact';
  const expanded = density === 'expanded';
  const title = show.eventName || show.venue || 'Show';
  const venueLine = show.eventName && show.venue && show.venue !== title ? show.venue : '';
  const location = [show.city, show.country].filter(Boolean).join(', ');
  const placeLine = [venueLine, location].filter(Boolean).join(' · ');
  const countdownLine = nextShowSnippetCountdown(show);
  const drivers = call('showDrivers', show) || [];
  const contacts = showKeyContacts(show);
  const hasContacts = contacts.length > 0 || drivers.some((d: any) => !d.noGround && (d.phone || d.whatsapp));
  const venueQ = call('venueMapQuery', show) || call('formatVenueAddress', show) || location;
  const open = () => call('openView', 'event', show.id);
  const head = (
    <WidgetHead
      icon="music"
      label="Next show"
      meta={<>{countdownLine ? <WidgetPill tone="accent">{countdownLine}</WidgetPill> : null}{!compact ? showStatusPill(show) : null}</>}
    />
  );

  if(compact){
    return (
      <div {...clickableProps} className="wg wg-show is-small tap" onClick={open}>
        {head}
        <div className="wg-show-main">
          {show.date ? <DateTile ymd={show.date} size="sm" /> : null}
          <div className="wg-show-text">
            <h3 className="wg-title">{title}</h3>
            {show.setTime ? <span className="wg-sub wg-num">Set {show.setTime}</span> : null}
          </div>
        </div>
      </div>
    );
  }

  const times = [
    show.arrival ? { k: 'Arrive', v: show.arrival } : null,
    show.setTime ? { k: 'Set', v: show.endTime ? `${show.setTime}–${show.endTime}` : show.setTime } : null,
  ].filter(Boolean) as any[];

  const actions = (
    <WidgetActions>
      {venueQ ? <WidgetAction icon="map" onClick={() => call('openMaps', venueQ)}>Directions</WidgetAction> : null}
      {hasContacts ? <WidgetAction icon="users" onClick={() => call('openTourContacts', show.id)}>Contacts</WidgetAction> : null}
      {expanded ? <WidgetAction icon="chevR" onClick={open}>Open show</WidgetAction> : null}
    </WidgetActions>
  );

  const main = (
    <div className="wg-show-main">
      {show.date ? <DateTile ymd={show.date} /> : null}
      <div className="wg-show-text">
        <h3 className="wg-title">{title}</h3>
        {placeLine ? <p className="wg-sub">{placeLine}</p> : null}
      </div>
    </div>
  );
  const timeBoxes = times.length ? (
    <div className="wg-show-times">
      {times.map((t: any) => (
        <div key={t.k} className="wg-show-time">
          <span className="wg-show-time-k">{t.k}</span>
          <span className="wg-show-time-v">{t.v}</span>
        </div>
      ))}
    </div>
  ) : null;

  if(!expanded){
    return (
      <div {...clickableProps} className="wg wg-show tap" onClick={open}>
        {head}
        {main}
        {timeBoxes}
        {actions}
      </div>
    );
  }

  const details = nextShowExtraDetails(show);
  const primary = contacts[0] || null;
  const address = String(call('formatVenueAddress', show) || '');
  return (
    <div className="wg wg-show is-large">
      {head}
      <div className="wg-show-large">
        <div {...clickableProps} className="wg tap" style={{ gap: 14 }} onClick={open}>
          {main}
          {timeBoxes}
          {address && address !== location && !placeLine.includes(address) ? <p className="wg-sub">{address}</p> : null}
        </div>
        <div className="wg-show-large-side">
          <WidgetFacts rows={details} />
          {primary ? (
            <div className="wg-contact-strip">
              <span className="wg-avatar">{initialsOf(primary.name)}</span>
              <span className="wg-person-body">
                <b>{primary.name}</b>
                <span>{primary.label}</span>
              </span>
              <span className="wg-person-acts">
                {primary.phone ? (
                  <button type="button" className="wg-icon-btn is-call" title="Call" aria-label={`Call ${primary.name}`} onClick={() => call('callNumber', primary.phone)}>
                    <Icon name="phone" size={15} />
                  </button>
                ) : null}
                {(primary.whatsapp || primary.phone) ? (
                  <button type="button" className="wg-icon-btn" title="WhatsApp" aria-label={`Message ${primary.name}`} onClick={() => call('whatsapp', primary.whatsapp || primary.phone)}>
                    <Icon name="chat" size={15} />
                  </button>
                ) : null}
              </span>
            </div>
          ) : null}
        </div>
      </div>
      {actions}
    </div>
  );
}

function isoToday(){
  const fromApp = call('todayISO');
  if(fromApp) return fromApp;
  const t = new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

function showKeyContacts(show: any){
  if(!show) return [];
  const out: any[] = [];
  const p = show.promoter;
  if(p && (p.name || p.phone || p.whatsapp)){
    out.push({ name: p.name || 'Promoter', label: 'Promoter', phone: p.phone, whatsapp: p.whatsapp });
  }
  (call('showDrivers', show) || []).forEach((d: any) => {
    if(d.noGround || !(d.name || d.phone || d.whatsapp)) return;
    out.push({ name: d.name || 'Driver', label: d.label || 'Driver', phone: d.phone, whatsapp: d.whatsapp });
  });
  const h = show.hotel;
  if(h && (h.phone || h.whatsapp)){
    out.push({ name: h.name || 'Hotel', label: 'Hotel', phone: h.phone, whatsapp: h.whatsapp });
  }
  return out.filter((c: any) => c.phone || c.whatsapp);
}

function travelActions(journey: any, pass: any, onOpen: () => void){
  return (
    <WidgetActions>
      {pass?.showId ? (
        <WidgetAction icon="ticket" onClick={() => call('openPassByRef', pass.showId, pass.pass?.id, pass.flightId)}>Boarding pass</WidgetAction>
      ) : pass?.legId ? (
        <WidgetAction icon="ticket" onClick={() => call('viewItemPass', pass.legId, pass.pass?.id)}>Boarding pass</WidgetAction>
      ) : null}
      {journey.mapsQuery ? <WidgetAction icon="map" onClick={() => call('openMaps', journey.mapsQuery)}>Directions</WidgetAction> : null}
      {journey.phone ? <WidgetAction icon="phone" onClick={() => call('callNumber', journey.phone)}>Call driver</WidgetAction> : null}
      {journey.bookingRef ? <WidgetAction icon="copy" onClick={() => call('copyText', journey.bookingRef)}>Copy ref</WidgetAction> : null}
      {!pass && journey.showId ? <WidgetAction icon="chevR" onClick={onOpen}>Open show</WidgetAction> : null}
    </WidgetActions>
  );
}

function TravelTicket({ journey }: Record<string, any>){
  const raw = journey.rawFlight || journey.rawLeg || journey.rawDriver || journey.rawStep?.ref;
  const depLabel = journeyRoutePlaceLabel(journey.depPlace, raw, 'from');
  const arrLabel = journeyRoutePlaceLabel(journey.arrPlace, raw, 'to');
  const dep = journeyPlaceDisplay(depLabel);
  const arr = journeyPlaceDisplay(arrLabel);
  const duration = journeyDurationText(journey);
  const cd = (journey.status || 'upcoming') === 'upcoming' && journey.depMs ? journeyCountdown(journey.depMs) : null;
  const end = (p: any, label: string, date: any, time: any, cls: string) => {
    const code = p.code || '';
    const name = p.label || label || '';
    return (
      <div className={`wg-ticket-end ${cls}${code ? '' : ' is-long'}`}>
        <span className="wg-ticket-code">{code || name || '—'}</span>
        {code && name && name.toUpperCase() !== code ? <span className="wg-ticket-place">{name}</span> : null}
        {time ? <span className="wg-ticket-time">{time}</span> : null}
        {date ? <span className="wg-ticket-date">{fmtDate ? fmtDate(date) : date}</span> : null}
      </div>
    );
  };
  const stub = [
    journey.detail ? { k: journey.typeLabel === 'Flight' ? 'Flight' : 'Service', v: journey.detail } : null,
    journey.provider ? { k: journey.typeLabel === 'Car transfer' ? 'Vehicle' : 'Operator', v: journey.provider } : null,
    journey.bookingRef ? { k: 'Booking', v: journey.bookingRef } : null,
    cd ? { k: 'Departs in', v: `${cd.txt}${cd.unit || ''}` } : null,
  ].filter(Boolean).slice(0, 3) as any[];
  return (
    <div className="wg-ticket">
      <div className="wg-ticket-route">
        {end(dep, depLabel, journey.depDate, journey.depTime, 'is-dep')}
        <div className="wg-ticket-mid" aria-hidden>
          <span className="wg-ticket-line"><Icon name={journey.icon || 'planeTop'} size={16} /></span>
          {duration ? <span className="wg-ticket-dur">{duration}</span> : null}
        </div>
        {end(arr, arrLabel, journey.arrDate, journey.arrTime, 'is-arr')}
      </div>
      {stub.length ? (
        <>
          <div className="wg-ticket-tear" />
          <div className="wg-ticket-stub">
            {stub.map((s: any) => (
              <div key={s.k} className="wg-stub-item">
                <span className="wg-stub-k">{s.k}</span>
                <span className="wg-stub-v">{s.v}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function UpcomingTravelWidget({ journey, density = 'default' }: Record<string, any>){
  const expanded = density === 'expanded';
  if(!journey){
    return (
      <div className="wg">
        <WidgetHead icon="planeTop" tone="blue" label="Upcoming travel" />
        <WidgetEmpty icon="planeTop" title="No travel booked" sub="Flights, trains and transfers on your shows appear here." />
      </div>
    );
  }
  const status = journey.status || 'upcoming';
  const pass = journeyBoardingPass(journey);
  const openDetails = () => { if(journey.showId) call('openView', 'event', journey.showId); };
  const head = (
    <WidgetHead
      icon={journey.icon || 'planeTop'}
      tone="blue"
      label={journey.typeLabel ? `Next ${String(journey.typeLabel).toLowerCase()}` : 'Upcoming travel'}
      meta={<WidgetPill tone={status === 'ongoing' ? 'blue' : 'neutral'}>{journeyStatusLabel(status)}</WidgetPill>}
      action={journey.showId ? <WidgetLink onClick={openDetails}>Details</WidgetLink> : null}
    />
  );
  if(!expanded){
    return (
      <div {...clickableProps} className="wg wg-travel tap" onClick={openDetails}>
        {head}
        <TravelTicket journey={journey} />
        {travelActions(journey, pass, openDetails)}
      </div>
    );
  }
  const passengers = journeyPassengerSummary(journey);
  /* The ticket already shows route, times, duration, number and booking ref. */
  const shown = new Set(['flight', 'duration', 'booking', 'ref', 'airline', 'operator', 'vehicle', 'seat']);
  const details = journeyDetailLines(journey)
    .filter((l: any) => !shown.has(l.key) && !/^(Departure|Arrival)$/i.test(l.label))
    .map((l: any) => ({ key: `${l.key}-${l.label}`, label: l.label, value: l.value }));
  return (
    <div className="wg wg-travel is-large">
      {head}
      <div className="wg-travel-large">
        <div {...clickableProps} className="tap" onClick={openDetails}><TravelTicket journey={journey} /></div>
        <div className="wg-show-large-side">
          {passengers.length ? (
            <div>
              <p className="wg-section-k">Passengers</p>
              <div className="wg-pax">
                {passengers.map((p: any) => (
                  <div key={p.key} className="wg-pax-row">
                    <span className="wg-avatar is-driver" style={{ width: 28, height: 28, fontSize: 11 }}>{initialsOf(p.name)}</span>
                    <span className="wg-pax-name">{p.name}</span>
                    {p.seat ? <span className="wg-pax-seat">Seat {p.seat}</span> : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <WidgetFacts rows={details.slice(0, 4)} />
        </div>
      </div>
      {travelActions(journey, pass, openDetails)}
    </div>
  );
}

function AccommodationWidget({ booking, show, density = 'default' }: Record<string, any>){
  const compact = density === 'compact';
  if(!booking){
    return (
      <div className="wg">
        <WidgetHead icon="bed" tone="teal" label="Accommodation" />
        <WidgetEmpty icon="bed" title="No hotel booked" sub="Add a hotel on a show to see it here before check-in." />
      </div>
    );
  }
  const status = booking.status || 'upcoming';
  const nights = nightsBetween(booking.checkin, booking.checkout);
  const pass = hotelConfirmationPass(show);
  const openDetails = () => { if(booking.showId) call('openView', 'event', booking.showId); };
  const dateOf = (ymd: any) => (ymd ? (fmtDate ? fmtDate(ymd) : ymd) : '—');
  const strip = (
    <div className="wg-stay-strip">
      <div className="wg-stay-end">
        <span className="wg-stay-k">Check-in</span>
        <span className="wg-stay-v">{dateOf(booking.checkin)}</span>
        {booking.checkInTime ? <span className="wg-stay-t">from {booking.checkInTime}</span> : null}
      </div>
      {nights ? (
        <div className="wg-stay-nights" aria-label={`${nights} night${nights === 1 ? '' : 's'}`}>
          <b>{nights}</b><span>night{nights === 1 ? '' : 's'}</span>
        </div>
      ) : <span />}
      <div className="wg-stay-end is-out">
        <span className="wg-stay-k">Check-out</span>
        <span className="wg-stay-v">{dateOf(booking.checkout)}</span>
        {booking.checkOutTime ? <span className="wg-stay-t">by {booking.checkOutTime}</span> : null}
      </div>
    </div>
  );
  const head = (
    <WidgetHead
      icon="bed"
      tone="teal"
      label="Accommodation"
      meta={<WidgetPill tone={status === 'staying' ? 'green' : 'neutral'}>{statusLabel(status)}</WidgetPill>}
      action={!compact && booking.showId ? <WidgetLink onClick={openDetails}>Details</WidgetLink> : null}
    />
  );
  const name = (
    <div className="wg-stay-name">
      <h3 className="wg-title">{booking.name}</h3>
      {booking.address || booking.location ? <p className="wg-sub">{booking.address || booking.location}</p> : null}
    </div>
  );
  if(compact){
    return (
      <div {...clickableProps} className="wg wg-stay is-small tap" onClick={openDetails}>
        <WidgetHead icon="bed" tone="teal" label={nights ? `${nights} night${nights === 1 ? '' : 's'}` : 'Hotel'} />
        <div className="wg-stay-name"><h3 className="wg-title">{booking.name}</h3></div>
        <div className="wg-stay-rows">
          <div className="wg-stay-row"><span className="wg-stay-k">In</span><span className="wg-stay-v">{dateOf(booking.checkin)}</span></div>
          <div className="wg-stay-row"><span className="wg-stay-k">Out</span><span className="wg-stay-v">{dateOf(booking.checkout)}</span></div>
        </div>
      </div>
    );
  }
  const room = [booking.room, booking.roomType].filter(Boolean).join(' · ');
  return (
    <div {...clickableProps} className="wg wg-stay tap" onClick={openDetails}>
      {head}
      {name}
      {strip}
      <WidgetFacts rows={[
        { key: 'room', label: 'Room', value: room },
        { key: 'ref', label: 'Booking ref', value: booking.bookingRef },
        { key: 'phone', label: 'Reception', value: booking.phone },
      ]} />
      <WidgetActions>
        {booking.mapsQ ? <WidgetAction icon="map" onClick={() => call('openMaps', booking.mapsQ)}>Directions</WidgetAction> : null}
        {booking.phone ? <WidgetAction icon="phone" onClick={() => call('callNumber', booking.phone)}>Call hotel</WidgetAction> : null}
        {pass ? <WidgetAction icon="ticket" onClick={() => call('viewItemPass', pass.legId, pass.pass?.id)}>Confirmation</WidgetAction> : null}
        {booking.bookingRef ? <WidgetAction icon="copy" onClick={() => call('copyText', booking.bookingRef)}>Copy ref</WidgetAction> : null}
      </WidgetActions>
    </div>
  );
}

function TodayScheduleWidget({ today, sel, focusRun, storeTick, density = 'default', size = 'medium' }: Record<string, any>){
  const [minuteTick, setMinuteTick] = useState(0);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const isLarge = size === 'large' || density === 'expanded';
  const rowCap = listCapForWidget('todaySchedule', size);
  useEffect(() => {
    const id = setInterval(() => setMinuteTick((t: any) => t + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const rows = useMemo(
    () => buildTodayScheduleRows({ today, sel, focusRun }),
    [today, sel, focusRun, storeTick, minuteTick],
  );
  const live = useMemo(
    () => todayScheduleLiveState(today, rows),
    [today, rows, minuteTick, storeTick],
  );
  const visibleRows = useMemo(
    () => (isLarge ? rows : todayScheduleVisibleRows(rows, live, rowCap)),
    [rows, live, isLarge, rowCap],
  );
  const hiddenCount = Math.max(0, rows.length - visibleRows.length);
  const dayShort = fmtDate ? fmtDate(today) : today;

  const bump = useCallback(() => {
    if(typeof call === 'function') try{ call('haptic'); }catch(_){}
    notifyStore();
  }, []);

  return (
    <div className="wg wg-today">
      <WidgetHead
        icon="clock"
        label="Today"
        meta={<span className="wg-today-count">{dayShort}{rows.length ? ` · ${rows.length} item${rows.length === 1 ? '' : 's'}` : ''}</span>}
      />
      {rows.length ? (
        <div
          ref={timelineRef}
          className={`timeline show-day-timeline tl-preview home-today-timeline${
            isLarge ? ' home-today-timeline--scroll' : ''
          }${live?.activeId ? ' has-now' : ''}`}
        >
          {visibleRows.map((row: any) => {
            const isRun = !!row.runStep;
            const raw = isRun ? row.runStep : undefined;
            const runKey = isRun && focusRun?.key ? focusRun.key : undefined;
            const loc = stepLocation(row.timelineStep, row.show, row.runStep);
            return (
              <LiveTimelineStepRow
                key={row.key}
                step={row.timelineStep}
                rawStep={raw}
                runKey={runKey}
                expandOnRowClick={false}
                live={live}
                location={loc}
                onToggle={() => {
                  if(row.runStep && focusRun?.key){
                    call('completeRunStep', focusRun.key, row.runStep.id);
                  } else if(row.show && row.showStep && call('toggleShowAutoTimelineStep', row.show, row.showStep.id)){
                    call('persist', 'shows', row.show.id);
                  }
                  bump();
                }}
                onOpen={() => {
                  if(row.runStep && focusRun?.key){
                    call('timelineStepOptions', focusRun.key, row.runStep.id);
                  } else if(row.show && row.showStep){
                    openTimelineStep(row.show, row.showStep);
                  }
                }}
              />
            );
          })}
          {hiddenCount > 0 ? (
            <div className="tl-more-row">
              <span />
              <span />
              <span className="home-today-more hint">{hiddenCount} more later today</span>
            </div>
          ) : null}
        </div>
      ) : (
        <WidgetEmpty icon="sun" title="Nothing on today" sub="Travel, hotels and show-day times appear here on the day." />
      )}
    </div>
  );
}

function KeyContactsWidget({ grouped, focusRun, nextShow, persona, density = 'default', size = 'medium' }: Record<string, any>){
  const title = persona === 'agent' ? 'Booking contacts' : 'Key contacts';
  const totalCap = listCapForWidget('keyContacts', size);
  const maxCats = density === 'compact' ? 2 : HOME_CONTACT_CATEGORIES.length;
  const people = HOME_CONTACT_CATEGORIES.slice(0, maxCats)
    .flatMap((cat: any) => (grouped?.[cat.key] || [])
      .filter((c: any) => c.phone || c.whatsapp)
      .map((c: any) => ({ ...c, category: c.category || cat.key, catTitle: cat.title })))
    .slice(0, totalCap);
  const allLink = focusRun
    ? () => call('openTourContacts', focusRun.key)
    : nextShow
      ? () => call('sheetKeyContacts', nextShow.id)
      : null;

  if(!people.length){
    return (
      <div className="wg">
        <WidgetHead icon="users" label={title} />
        <WidgetEmpty
          icon="users"
          title="No contacts yet"
          sub="Contacts with a phone number for today or your next show appear here."
          action={nextShow ? <WidgetAction icon="plus" onClick={() => call('sheetKeyContacts', nextShow.id)}>Add</WidgetAction> : null}
        />
      </div>
    );
  }

  return (
    <div className="wg wg-contacts">
      <WidgetHead
        icon="users"
        label={title}
        meta={<span className="wg-today-count">{people.length}</span>}
        action={allLink ? <WidgetLink onClick={allLink}>All</WidgetLink> : null}
      />
      <div className="wg-people">
        {people.map((c: any, i: number) => {
          const phone = c.phone || '';
          const wa = c.whatsapp || phone;
          const kind = c.category === 'driver' ? 'is-driver' : c.category === 'hotel' ? 'is-hotel' : '';
          const role = c.role && c.role !== c.name ? c.role : c.catTitle;
          return (
            <div
              key={`${i}-${c.phone}-${c.name}`}
              className="wg-person"
              role="button"
              tabIndex={0}
              onClick={() => openHomeContact(c)}
              onKeyDown={(ev: any) => { if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); openHomeContact(c); } }}
            >
              <span className={`wg-avatar ${kind}`} aria-hidden>{initialsOf(c.name || c.role)}</span>
              <span className="wg-person-body">
                <b>{c.name || c.role}</b>
                <span>{[role, c.detail || c.booking].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="wg-person-acts" onClick={(e: any) => e.stopPropagation()}>
                {phone ? (
                  <button type="button" className="wg-icon-btn is-call" title="Call" aria-label={`Call ${c.name || c.role}`} onClick={() => call('callNumber', phone)}>
                    <Icon name="phone" size={15} />
                  </button>
                ) : null}
                {wa ? (
                  <button type="button" className="wg-icon-btn" title="WhatsApp" aria-label={`Message ${c.name || c.role}`} onClick={() => call('whatsapp', wa)}>
                    <Icon name="chat" size={15} />
                  </button>
                ) : null}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function UpcomingShowsWidget({ shows, title, size = 'medium' }: Record<string, any>){
  const cap = listCapForWidget('upcomingShows', size);
  const visible = shows.slice(0, cap);
  if(!shows.length){
    return (
      <div className="wg">
        <WidgetHead icon="calendar" label={title} />
        <WidgetEmpty
          icon="calendar"
          title="Nothing else booked"
          sub="Your next shows after this one appear here."
          action={<WidgetAction icon="plus" onClick={() => call('sheetEvent')}>Add show</WidgetAction>}
        />
      </div>
    );
  }
  return (
    <div className="wg wg-upcoming">
      <WidgetHead
        icon="calendar"
        label={title}
        meta={<span className="wg-today-count">{shows.length}</span>}
        action={<WidgetLink onClick={() => call('go', 'calendar')}>Calendar</WidgetLink>}
      />
      <div className="wg-shows">
        {visible.map((e: any) => {
          const status = showListStatus(e);
          const cdMs = showCountdownMs(e);
          const cdLabel = showCountdownLabel(e);
          const where = [showVenueLine(e), showLocationLine(e)].filter(Boolean).join(' · ');
          const setTime = showSetTimeLine(e);
          const tone = status?.className === 'hold' ? 'orange' : status?.className === 'cancelled' ? 'red' : null;
          return (
            <div {...clickableProps} key={e.id} className="wg-show-row" onClick={() => call('openView', 'event', e.id)}>
              <DateTile ymd={e.date} size="sm" />
              <div className="wg-show-row-body">
                <b>{showPerformanceTitle(e)}</b>
                <span>{[where, setTime ? `Set ${setTime}` : ''].filter(Boolean).join(' · ')}</span>
              </div>
              <div className="wg-show-row-trail">
                {cdLabel ? <span className="wg-show-row-cd" {...(cdMs ? { 'data-countdown-ms': cdMs } : {})}><span className="cd-txt">{cdLabel}</span></span> : null}
                {tone ? <WidgetPill tone={tone as any}>{status?.label}</WidgetPill> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WidgetSizePicker({ widgetId, size, onPick, disabled }: Record<string, any>){
  const options = widgetSizeOptions(widgetId);
  if(options.length < 2) return null;
  return (
    <div className="home-widget-size-bar" role="group" aria-label="Widget size" onClick={(e: any) => e.stopPropagation()}>
      {options.map((opt: any) => (
        <button
          key={opt}
          type="button"
          className={`home-widget-size-opt${size === opt ? ' is-on' : ''}`}
          disabled={disabled}
          title={sizeTitle(opt)}
          onClick={() => onPick(opt)}
        >
          {sizeTitle(opt).charAt(0)}
        </button>
      ))}
    </div>
  );
}

function TasksRemindersWidget({ tasks, nextShow, now, size = 'medium' }: Record<string, any>){
  const cap = listCapForWidget('tasksReminders', size);
  const visible = tasks.slice(0, cap);
  const overdueCount = tasks.filter((t: any) => t.overdue || formatTaskDue(t.dueMs, now)?.overdue).length;
  const head = (
    <WidgetHead
      icon="checkList"
      tone="orange"
      label="Tasks"
      meta={tasks.length ? (overdueCount ? <WidgetPill tone="red">{overdueCount} overdue</WidgetPill> : <span className="wg-today-count">{tasks.length} open</span>) : null}
      action={nextShow ? <WidgetLink onClick={() => addHomeTask(nextShow)}>Add</WidgetLink> : null}
    />
  );
  if(!visible.length){
    return (
      <div className="wg">
        {head}
        <WidgetEmpty
          icon="check"
          title="All caught up"
          sub="Nothing outstanding."
          action={nextShow ? <WidgetAction icon="reminder" onClick={() => addHomeReminder(nextShow)}>Reminder</WidgetAction> : null}
        />
      </div>
    );
  }
  return (
    <div className="wg wg-taskw">
      {head}
      <div className="wg-tasks">
        {visible.map((task: any) => {
          const due = formatTaskDue(task.dueMs, now);
          const overdue = task.overdue || due?.overdue;
          const prio = String(task.priority || 'med').toLowerCase();
          return (
            <div key={task.key} className="wg-task">
              <button
                type="button"
                className="wg-check"
                role="checkbox"
                aria-checked="false"
                aria-label={`Complete ${task.title}`}
                onClick={(e: any) => { e.stopPropagation(); completeHomeTask(task); }}
              >
                <Icon name="check" size={13} />
              </button>
              <div
                className="wg-task-body"
                role="button"
                tabIndex={0}
                onClick={() => openHomeTask(task)}
                onKeyDown={(ev: any) => { if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); openHomeTask(task); } }}
              >
                <b>{task.title}</b>
                <span className="wg-task-meta">
                  {due ? <WidgetPill tone={overdue ? 'red' : 'neutral'}>{overdue ? 'Overdue · ' : ''}{due.text}</WidgetPill> : null}
                  {task.status === 'progress' ? <WidgetPill tone="blue">{taskStatusLabel(task.status)}</WidgetPill> : null}
                  {task.recordLabel ? <span>{task.recordLabel}</span> : null}
                </span>
              </div>
              <span className={`wg-prio is-${prio === 'high' ? 'high' : prio === 'low' ? 'low' : 'med'}`} title={`${priorityLabel(task.priority)} priority`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function HomePage(){
  const tick = useStoreTick();
  const [widgetEditing, setWidgetEditing] = useState(false);
  const [gridDraft, setGridDraft] = useState(readHomeWidgetGrid);
  const [gridCols, setGridCols] = useState(HOME_GRID_BASE_COLS);
  const [swapPickerId, setSwapPickerId] = useState<any>(null);
  const [draggingWidgetId, setDraggingWidgetId] = useState<any>(null);
  const [dragFloat, setDragFloat] = useState<any>(null);
  const gridDraftRef = useRef(gridDraft);
  const widgetItemRefs = useRef(Object.create(null));
  const widgetDragRef = useRef<any>(null);
  const widgetDragRafRef = useRef<any>(null);
  const widgetListRef = useRef<any>(null);
  const pendingFlipRef = useRef<any>(null);
  const pendingFlipExcludeRef = useRef<any>(null);
  const pendingResizeIdRef = useRef<any>(null);
  const WIDGET_FLIP_MS = 520;

  const snapshotWidgetSlotRects = useCallback(() => {
    const snap = Object.create(null);
    Object.keys(widgetItemRefs.current).forEach((wid: any) => {
      const el = widgetItemRefs.current[wid];
      if(el) snap[wid] = el.getBoundingClientRect();
    });
    return snap;
  }, []);

  const clearWidgetSlotMotion = useCallback(() => {
    Object.keys(widgetItemRefs.current).forEach((wid: any) => {
      const el = widgetItemRefs.current[wid];
      if(!el) return;
      el.style.transform = '';
      el.style.transition = '';
      el.style.transformOrigin = '';
    });
  }, []);

  const queueWidgetFlip = useCallback((excludeId: any = null, resizeId: any = null) => {
    pendingFlipRef.current = snapshotWidgetSlotRects();
    pendingFlipExcludeRef.current = excludeId;
    pendingResizeIdRef.current = resizeId;
  }, [snapshotWidgetSlotRects]);

  useLayoutEffect(() => {
    const before = pendingFlipRef.current;
    if(!before) return;
    const excludeId = pendingFlipExcludeRef.current;
    const resizeId = pendingResizeIdRef.current;
    pendingFlipRef.current = null;
    pendingFlipExcludeRef.current = null;
    pendingResizeIdRef.current = null;
    const els = widgetItemRefs.current;
    const moved: any[] = [];
    Object.keys(before).forEach((id: any) => {
      if(excludeId && id === excludeId) return;
      const el = els[id];
      if(!el) return;
      const last = el.getBoundingClientRect();
      const prev = before[id];
      if(!prev || last.width < 1 || last.height < 1) return;
      const dx = prev.left - last.left;
      const dy = prev.top - last.top;
      const sx = prev.width / last.width;
      const sy = prev.height / last.height;
      const isResizeTarget = resizeId && id === resizeId;
      const sizeChanged = Math.abs(sx - 1) >= 0.01 || Math.abs(sy - 1) >= 0.01;
      const movedPos = Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5;
      if(!sizeChanged && !movedPos) return;
      el.style.transition = 'none';
      if(isResizeTarget){
        el.style.transformOrigin = 'center center';
        if(movedPos){
          el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
        } else {
          el.style.transform = `scale(${sx}, ${sy})`;
        }
      } else {
        if(!movedPos) return;
        el.style.transformOrigin = '0 0';
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      }
      moved.push(el);
    });
    if(!moved.length) return;
    void widgetListRef.current?.offsetHeight;
    requestAnimationFrame(() => {
      moved.forEach((el: any) => {
        el.style.transition = `transform ${WIDGET_FLIP_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        el.style.transform = '';
      });
      window.setTimeout(() => {
        moved.forEach((el: any) => {
          el.style.transition = '';
          el.style.transformOrigin = '';
        });
      }, WIDGET_FLIP_MS + 40);
    });
  }, [gridDraft]);

  gridDraftRef.current = gridDraft;

  useEffect(() => {
    const fn = tickCountdowns;
    if(typeof fn === 'function') try{ fn(); }catch(_){}
  }, [tick]);

  useEffect(() => {
    if(!widgetEditing) setGridDraft(readHomeWidgetGrid());
  }, [tick, widgetEditing]);

  useEffect(() => {
    const el = widgetListRef.current;
    if(!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries: any) => {
      const w = entries[0]?.contentRect?.width || el.clientWidth;
      setGridCols(colsForViewportWidth(w));
    });
    ro.observe(el);
    setGridCols(colsForViewportWidth(el.clientWidth));
    return () => ro.disconnect();
  }, [widgetEditing, tick]);

  const [taskClock, setTaskClock] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setTaskClock(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const startWidgetEdit = useCallback(() => {
    const display = displayGridLayout(readHomeWidgetGrid(), gridCols);
    setGridDraft(compactGridItems(display, gridCols));
    setWidgetEditing(true);
  }, [gridCols]);

  useEffect(() => {
    if(typeof window === 'undefined') return undefined;
    window.__homeStartWidgetEdit = startWidgetEdit;
    return () => { delete window.__homeStartWidgetEdit; };
  }, [startWidgetEdit]);

  const finishWidgetEdit = () => {
    setSwapPickerId(null);
    setDraggingWidgetId(null);
    widgetDragRef.current = null;
    setDragFloat(null);
    const packed = compactGridItems(gridDraftRef.current, gridCols);
    const stored = packed.map((item: any) => storeGridItem(item, gridCols));
    writeHomeWidgetGrid(stored, HOME_GRID_BASE_COLS);
    setGridDraft(readHomeWidgetGrid());
    setWidgetEditing(false);
  };

  const persistGrid = useCallback((next: any) => {
    const packed = compactGridItems(next, gridCols);
    const stored = packed.map((item: any) => storeGridItem(item, gridCols));
    const display = stored.map((g: any) => displayGridItem(g, gridCols));
    gridDraftRef.current = display;
    setGridDraft(display.slice());
    writeHomeWidgetGrid(stored, HOME_GRID_BASE_COLS);
  }, [gridCols]);

  const endWidgetDrag = useCallback((persist: any) => {
    const drag = widgetDragRef.current;
    if(drag && persist && drag.mode === 'move'){
      persistGrid(gridDraftRef.current);
    }
    if(widgetDragRafRef.current){
      cancelAnimationFrame(widgetDragRafRef.current);
      widgetDragRafRef.current = null;
    }
    widgetDragRef.current = null;
    setDraggingWidgetId(null);
    setDragFloat(null);
    pendingFlipRef.current = null;
    pendingFlipExcludeRef.current = null;
    pendingResizeIdRef.current = null;
    clearWidgetSlotMotion();
    if(typeof document !== 'undefined'){
      document.body.classList.remove('home-widget-dragging');
    }
  }, [persistGrid, clearWidgetSlotMotion]);

  const onWidgetDragMove = useCallback((e: any) => {
    const drag = widgetDragRef.current;
    if(!drag || drag.pointerId !== e.pointerId || drag.mode !== 'move') return;
    drag.clientX = e.clientX;
    drag.clientY = e.clientY;
    if(widgetDragRafRef.current) return;
    widgetDragRafRef.current = requestAnimationFrame(() => {
      widgetDragRafRef.current = null;
      const d = widgetDragRef.current;
      if(!d || d.mode !== 'move') return;
      setDragFloat((prev: any) => (
        prev
          ? {
              ...prev,
              x: d.clientX - d.offsetX,
              y: d.clientY - d.offsetY,
            }
          : prev
      ));
      const layoutGrid = widgetEditing
        ? gridDraftRef.current.slice()
        : gridDraftRef.current.map((g: any) => displayGridItem(g, gridCols));
      const next = placeGridWidgetAtPointer(
        layoutGrid,
        d.id,
        widgetListRef.current,
        d.clientX,
        d.clientY,
        gridCols,
        HOME_GRID_ROW_PX,
      );
      const samePlace = layoutGrid.every((g: any) => {
        const n = next.find((x: any) => x.id === g.id);
        return n && n.x === g.x && n.y === g.y;
      });
      if(samePlace) return;
      queueWidgetFlip(d.id);
      gridDraftRef.current = next;
      setGridDraft(next.slice());
      if(typeof call === 'function') try{ call('haptic'); }catch(_){}
    });
  }, [gridCols, queueWidgetFlip, widgetEditing]);

  const onWidgetDragEnd = useCallback((e: any) => {
    const drag = widgetDragRef.current;
    if(!drag || (e.pointerId != null && drag.pointerId !== e.pointerId)) return;
    endWidgetDrag(true);
    if(typeof call === 'function') try{ call('haptic'); }catch(_){}
  }, [endWidgetDrag]);

  useEffect(() => {
    if(!draggingWidgetId) return undefined;
    window.addEventListener('pointermove', onWidgetDragMove);
    window.addEventListener('pointerup', onWidgetDragEnd);
    window.addEventListener('pointercancel', onWidgetDragEnd);
    return () => {
      window.removeEventListener('pointermove', onWidgetDragMove);
      window.removeEventListener('pointerup', onWidgetDragEnd);
      window.removeEventListener('pointercancel', onWidgetDragEnd);
    };
  }, [draggingWidgetId, onWidgetDragMove, onWidgetDragEnd]);

  const startWidgetDrag = (id: any, e: any) => {
    if(swapPickerId) return;
    if(e.button != null && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try{ e.currentTarget.setPointerCapture(e.pointerId); }catch(_){}
    const slot = widgetItemRefs.current[id];
    const card = slot?.querySelector('.home-widget');
    [slot, card].forEach((el: any) => {
      if(!el) return;
      el.style.transform = '';
      el.style.transition = '';
      el.style.transformOrigin = '';
    });
    const r = (card || slot)?.getBoundingClientRect();
    if(!r || r.width < 1 || r.height < 1) return;
    const offsetX = e.clientX - r.left;
    const offsetY = e.clientY - r.top;
    widgetDragRef.current = {
      id,
      mode: 'move',
      pointerId: e.pointerId,
      offsetX,
      offsetY,
      clientX: e.clientX,
      clientY: e.clientY,
    };
    setDragFloat({
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
    });
    setDraggingWidgetId(id);
    document.body.classList.add('home-widget-dragging');
    if(typeof call === 'function') try{ call('haptic'); }catch(_){}
  };

  const changeWidgetSize = (id: any, size: any) => {
    queueWidgetFlip(null, id);
    const base = widgetEditing
      ? gridDraftRef.current.slice()
      : gridDraftRef.current.map((g: any) => displayGridItem(g, gridCols));
    const next = compactGridItems(setWidgetSize(base, id, size, gridCols), gridCols);
    gridDraftRef.current = next;
    setGridDraft(next.slice());
    if(widgetEditing){
      const stored = next.map((item: any) => storeGridItem(item, gridCols));
      writeHomeWidgetGrid(stored, HOME_GRID_BASE_COLS);
    } else {
      persistGrid(next);
    }
    if(typeof call === 'function') try{ call('haptic'); }catch(_){}
  };

  const removeWidget = (id: any) => {
    persistGrid(removeGridWidget(gridDraftRef.current, id));
  };
  const addWidget = (id: any) => {
    if(gridDraftRef.current.some((g: any) => g.id === id)) return;
    persistGrid(appendGridWidget(gridDraftRef.current, id, gridCols));
  };

  const resetWidgets = () => {
    resetHomeWidgetLayout();
    setGridDraft(readHomeWidgetGrid());
    setSwapPickerId(null);
  };

  const changeWidget = (oldId: any, newId: any) => {
    if(oldId === newId || gridDraftRef.current.some((g: any) => g.id === newId)) return;
    persistGrid(replaceGridWidgetId(gridDraftRef.current, oldId, newId));
    setSwapPickerId(null);
  };

  const store = getStore();
  const sel = getSel();
  const persona = call('homePersona') || 'dj';
  const personaBlurb = call('homePersonaBlurb') || '';
  const show = findNextShow(sel);
  const tourToday = call('currentRun');
  const focusRun = tourToday || (show ? call('runOf', show.id) : null);
  const today = isoToday();
  const nextJourney = pickNextJourney(collectJourneys({ sel, focusRun }));
  const nextJourneyShow = nextJourney?.showId ? (sel?.event ? sel.event(nextJourney.showId) : null) : null;
  const accommodationBooking = pickAccommodation(collectAccommodationBookings({ sel, focusRun }), today);
  const accommodationShow = accommodationBooking?.showId
    ? (sel?.event ? sel.event(accommodationBooking.showId) : null)
    : null;
  const greet = greeting();
  const nameBit = store?.settings?.artistName && store.settings.artistName !== 'You'
    ? `, ${store.settings.artistName}`
    : '';
  const photo = store?.settings?._homeHeaderUrl || store?.settings?.homeHeader;
  const homeTasks = collectHomeTasks({
    sel,
    store,
    today,
    nextShow: show,
    focusRun,
    accommodationShow,
    now: taskClock,
  });
  const keyContactsGrouped = buildHomeKeyContactsGrouped({
    sel,
    today,
    nextShow: show,
    accommodationShow,
    focusRun,
  });
  const upcomingTitle = persona === 'agent' ? 'Confirmed shows' : persona === 'tm' ? 'Show schedule' : 'Upcoming shows';

  const sourceGrid = widgetEditing ? gridDraft : readHomeWidgetGrid();
  const widgetGrid = useMemo(() => {
    if (widgetEditing) {
      return sortGridItems(
        sourceGrid.map((g: any) => {
          const dims = dimensionsForWidget(g.id, g.size);
          const w = Math.min(dims.w, gridCols);
          const x = Math.min(Math.max(0, g.x || 0), Math.max(0, gridCols - w));
          return { ...g, x, y: Math.max(0, g.y || 0), w, h: dims.h, size: dims.size };
        }),
      );
    }
    return displayGridLayout(sourceGrid, gridCols);
  }, [sourceGrid, gridCols, widgetEditing, gridDraft, tick]);
  const widgetsToAdd = widgetEditing ? availableHomeWidgets(widgetGrid) : [];
  const gridMaxRow = widgetGrid.reduce((m: any, g: any) => Math.max(m, g.y + g.h), 0);
  const dailyOverviewLines = useMemo(
    () => buildDailyOverviewLines({
      today,
      sel,
      focusRun,
      tourToday,
      nextShow: show,
      nextJourney,
      tasks: homeTasks,
      personaBlurb,
    }),
    [today, sel, focusRun, tourToday, show, nextJourney, homeTasks, personaBlurb, tick],
  );
  const dateLine = useMemo(() => fmtDateLong(today), [today, tick]);

  const widgetNode = (id: any, density: any, size: any, gridH?: number) => {
    switch(id){
      case 'nextShow':
        return show ? <NextShowHero show={show} density={density} /> : <NoShowsCard />;
      case 'todaySchedule':
        return (
          <TodayScheduleWidget
            today={today}
            sel={sel}
            focusRun={focusRun}
            storeTick={tick}
            density={density}
            size={size}
            gridH={gridH}
          />
        );
      case 'upcomingTravel':
        return <UpcomingTravelWidget journey={nextJourney} show={nextJourneyShow} density={density} />;
      case 'accommodation':
        return <AccommodationWidget booking={accommodationBooking} show={accommodationShow} density={density} />;
      case 'upcomingShows':
        return (
          <UpcomingShowsWidget
            shows={collectUpcomingShows(sel, {
              persona,
              excludeId: show?.id,
              max: listCapForWidget('upcomingShows', size),
            })}
            title={upcomingTitle}
            density={density}
            size={size}
          />
        );
      case 'keyContacts':
        return (
          <KeyContactsWidget
            grouped={keyContactsGrouped}
            focusRun={focusRun}
            nextShow={show}
            persona={persona}
            density={density}
            size={size}
          />
        );
      case 'tasksReminders':
        return (
          <TasksRemindersWidget
            tasks={homeTasks}
            nextShow={show}
            persona={persona}
            now={taskClock}
            density={density}
            size={size}
          />
        );
      default:
        return null;
    }
  };
  const heroActions = (
    <div className="home-hero-actions">
      <button type="button" className={`header-btn${photo ? ' glass' : ''}`} onClick={() => call('openSearch')}><Icon name="search" size={20} /></button>
      <button type="button" className={`header-btn${photo ? ' glass' : ''}`} onClick={() => call('openView', 'settings')}><Icon name="settings" size={20} /></button>
    </div>
  );

  const header = (
    <div
      className={`home-hero${photo ? '' : ' is-default'}`}
      style={photo ? {
        backgroundImage: `url('${photo}')`,
        backgroundPosition: call('homeHeaderPositionCss') || 'center',
      } : undefined}
    >
      {heroActions}
      <div className="home-hero-text">
        <div className="hero-hello">{greet}{nameBit}</div>
        <div className="hero-date">{dateLine}</div>
      </div>
    </div>
  );

  return (
    <div className="tab-page home-tab">
      <section className="home-permanent" aria-label="Home">
        {header}
        <div className="home-permanent-body screen-pad">
          {!widgetEditing ? (
            <>
              <DailyOverview lines={dailyOverviewLines} />
              <HomeActions className="home-quick-actions" />
            </>
          ) : null}
        </div>
      </section>
      <section
        className={`screen-pad home-screen home-workspace tab-page-body${widgetEditing ? ' home-screen--edit' : ''}`}
        aria-label="Your widgets"
      >
        {!widgetEditing ? (
          <div className="home-workspace-head">
            <p className="home-workspace-eyebrow" aria-hidden>Your workspace</p>
            <button
              type="button"
              className="home-workspace-edit-btn"
              onClick={() => startWidgetEdit()}
            >
              <Icon name="edit" size={14} />
              Edit widgets
            </button>
          </div>
        ) : null}
        {widgetEditing ? (
          <div className="home-widget-edit-bar">
            <span className="home-widget-edit-bar-title">Editing widgets</span>
            <span className="home-widget-edit-bar-hint">Drag by the handle to move widgets — drop them beside or below each other when there’s room (two Medium widgets can sit side by side on a wide screen). S / M / L changes size. Tap Done to save.</span>
            <div className="home-widget-edit-bar-actions">
              <button type="button" className="home-action" onClick={resetWidgets}>Reset essentials</button>
              <button type="button" className="home-action is-strong" onClick={finishWidgetEdit}>
                <Icon name="check" size={15} /> Done
              </button>
            </div>
          </div>
        ) : null}
        <div
          ref={widgetListRef}
          className={`home-widgets home-widgets-grid${draggingWidgetId ? ' is-reordering' : ''}${widgetEditing ? ' is-editing-grid' : ''}`}
          style={{
            '--home-cols': gridCols,
            '--home-row-h': `${HOME_GRID_ROW_PX}px`,
            // Editing snaps widgets to fixed rows; viewing lets each row grow to
            // fit what is in it, so a tall widget never spills onto the next.
            ...(widgetEditing
              ? { gridTemplateRows: `repeat(${Math.max(gridMaxRow, 1)}, var(--home-row-h))` }
              : { gridAutoRows: 'auto' }),
          }}
        >
          {widgetGrid.map((item: any) => {
            const id = item.id;
            const density = sizeToDensity(item.size);
            const node = widgetNode(id, density, item.size, item.h);
            const meta = homeWidgetMeta(id);
            if(!node && !widgetEditing) return null;
            const body = node || (
              <div className="home-widget-placeholder">
                <span className="hint">Nothing to show right now — you can remove this or keep it for later.</span>
              </div>
            );
            const swapOpts = widgetEditing ? swapOptionsForWidget(widgetGrid, id) : [];
            const isDragging = draggingWidgetId === id;
            const floatStyle = (isDragging && dragFloat) ? {
              position: 'fixed' as const,
              top: dragFloat.y,
              left: dragFloat.x,
              width: dragFloat.width,
              height: dragFloat.height,
              zIndex: 700,
              boxSizing: 'border-box' as const,
              margin: 0,
            } : undefined;
            const widgetChrome = widgetEditing ? (
              <>
                <div className="home-widget-chrome">
                  <button
                    type="button"
                    className="home-widget-drag-handle header-btn"
                    aria-label={`Drag to move ${meta.title}`}
                    onPointerDown={(e: any) => startWidgetDrag(id, e)}
                    disabled={!!swapPickerId && swapPickerId !== id}
                  >
                    <Icon name="grip" size={18} />
                  </button>
                  <span className="home-widget-chrome-title">{meta.title}</span>
                  <WidgetSizePicker
                    widgetId={id}
                    size={item.size}
                    disabled={!!draggingWidgetId || !!swapPickerId}
                    onPick={(opt: any) => changeWidgetSize(id, opt)}
                  />
                  <div className="home-widget-edit-act">
                    <button
                      type="button"
                      className={`home-widget-change-btn${swapPickerId === id ? ' is-open' : ''}`}
                      disabled={!swapOpts.length || !!draggingWidgetId}
                      onClick={() => setSwapPickerId((cur: any) => (cur === id ? null : id))}
                      title={swapOpts.length ? 'Change widget type' : 'No other widgets available'}
                    >
                      Change
                    </button>
                    <button type="button" className="header-btn" style={{ width: 34, height: 34 }} disabled={!!draggingWidgetId} onClick={() => { removeWidget(id); if(swapPickerId === id) setSwapPickerId(null); }} title="Remove">
                      <Icon name="x" size={16} />
                    </button>
                  </div>
                </div>
                {swapPickerId === id ? (
                  <div className="home-widget-swap-panel">
                    <span className="hint" style={{ display: 'block', marginBottom: 8, textAlign: 'left' }}>Replace with</span>
                    <div className="home-widget-swap-list">
                      {swapOpts.map((optId: any) => {
                        const om = homeWidgetMeta(optId);
                        return (
                          <button
                            key={optId}
                            type="button"
                            className="home-widget-swap-opt"
                            onClick={() => changeWidget(id, optId)}
                          >
                            <b>{om.title}</b>
                            <span>{om.desc}</span>
                          </button>
                        );
                      })}
                    </div>
                    <button type="button" className="home-panel-link" style={{ marginTop: 8 }} onClick={() => setSwapPickerId(null)}>Cancel</button>
                  </div>
                ) : null}
              </>
            ) : null;
            const floatLayer = (isDragging && dragFloat && typeof document !== 'undefined')
              ? createPortal(
                  <div
                    className={`home-widget${widgetEditing ? ' is-editing' : ''} is-dragging is-floating`}
                    style={floatStyle}
                  >
                    {widgetChrome}
                    <div className={`home-widget-body${widgetEditing ? ' is-dimmed' : ''}`}>{body}</div>
                  </div>,
                  document.body,
                )
              : null;
            return (
              <div
                key={id}
                ref={(el: any) => {
                  if(el) widgetItemRefs.current[id] = el;
                  else delete widgetItemRefs.current[id];
                }}
                className={`home-widget-slot${isDragging ? ' is-gap' : ''}`}
                style={{
                  gridColumn: `${item.x + 1} / span ${item.w}`,
                  gridRow: widgetEditing ? `${item.y + 1} / span ${item.h}` : 'auto',
                  '--gh': item.h,
                  ...(isDragging && dragFloat ? { minHeight: dragFloat.height } : null),
                }}
                data-widget={id}
                data-density={density}
                data-size={item.size || 'medium'}
              >
                {floatLayer}
                <div
                  className={`home-widget${widgetEditing ? ' is-editing' : ''}${swapPickerId === id ? ' is-swapping' : ''}${isDragging ? ' is-dragging' : ''}`}
                >
                  {widgetChrome}
                  <div className={`home-widget-body${widgetEditing ? ' is-dimmed' : ''}`}>{body}</div>
                </div>
              </div>
            );
          })}
        </div>
        {widgetEditing && widgetsToAdd.length ? (
          <div className="home-widget-add-panel">
            <div className="block-title" style={{ padding: '0 2px 8px' }}>Add widget</div>
            <div className="home-widget-add-grid">
              {widgetsToAdd.map((id: any) => {
                const m = homeWidgetMeta(id);
                return (
                  <button key={id} type="button" className="chip" onClick={() => addWidget(id)}>
                    <Icon name="plus" size={14} /> {m.title}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        <div className="spacer" />
      </section>
    </div>
  );
}
