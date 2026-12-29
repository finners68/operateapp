import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call, earliestJourneyMs, flightHasDetails, fmtDate, sortJourneysChrono } from '../api/operate.js';
import { Subsection, LegacyHtml, Icon, useStoreRevision } from './ui.jsx';
import { NoteItemsRead } from './NoteItems.jsx';
import { clickableProps } from '../components/clickable.js';

type TravelModePick = { key: string; icon: string; title: string; sub: string };

const TRAVEL_MODES_PRIMARY: TravelModePick[] = [
  { key: 'flight', icon: 'plane', title: 'Flight', sub: 'Number, times, passengers and boarding passes' },
  { key: 'ground', icon: 'car', title: 'Drive', sub: 'Pre-arranged or arrange at time' },
  { key: 'train', icon: 'train', title: 'Train', sub: 'Stations, times and service number' },
];

const TRAVEL_MODES_OTHER: TravelModePick[] = [
  { key: 'coach', icon: 'bus', title: 'Coach', sub: 'Service and times' },
  { key: 'ferry', icon: 'ferry', title: 'Ferry', sub: 'Ports and times' },
  { key: 'walk', icon: 'walk', title: 'Walk', sub: 'On foot between places' },
  { key: 'cycle', icon: 'cycle', title: 'Cycle', sub: 'Bike between places' },
];

function TravelModeButton({ show, mode }: { show: any; mode: TravelModePick }) {
  return (
    <button
      type="button"
      className="edit-section-btn add-travel-mode-btn"
      onClick={() => call('addTravelMode', show.id, mode.key)}
    >
      <Icon name={mode.icon} size={16} />
      <span>
        <b>{mode.title}</b>
        <small>{mode.sub}</small>
      </span>
    </button>
  );
}

type MenuAnchor = { top: number; left: number; width: number };

function AddTravelOtherDrop({ show }: { show: any }) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const syncAnchor = useCallback(() => {
    const btn = toggleRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const gap = 6;
    const menuH = menuRef.current?.offsetHeight || 280;
    const below = r.bottom + gap;
    const roomBelow = window.innerHeight - below;
    const top = roomBelow >= Math.min(menuH, 200) || below <= r.top
      ? below
      : Math.max(8, r.top - gap - menuH);
    setAnchor({ left: r.left, top, width: r.width });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setAnchor(null);
      return;
    }
    syncAnchor();
    const onMove = () => syncAnchor();
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    const sheetBody = wrapRef.current?.closest('.sheet-body');
    sheetBody?.addEventListener('scroll', onMove, { passive: true });
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
      sheetBody?.removeEventListener('scroll', onMove);
    };
  }, [open, syncAnchor]);

  useEffect(() => {
    if (open) syncAnchor();
  }, [open, syncAnchor]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t)) return;
      if (menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (key: string) => {
    setOpen(false);
    call('addTravelMode', show.id, key);
    call('haptic');
  };

  const menu = open && anchor ? (
    <div
      ref={menuRef}
      className="card flush add-travel-other-menu add-travel-other-menu--portal"
      role="menu"
      aria-label="Other travel"
      style={{
        position: 'fixed',
        top: anchor.top,
        left: anchor.left,
        width: anchor.width,
      }}
    >
      {TRAVEL_MODES_OTHER.map((m) => (
        <button
          type="button"
          key={m.key}
          role="menuitem"
          className="add-travel-other-menu-row"
          onClick={() => pick(m.key)}
        >
          <span className="add-travel-other-menu-ic" aria-hidden="true">
            <Icon name={m.icon} size={16} />
          </span>
          <span className="add-travel-other-menu-txt">
            <b>{m.title}</b>
            <small>{m.sub}</small>
          </span>
        </button>
      ))}
    </div>
  ) : null;

  return (
    <div ref={wrapRef} className={`add-travel-other-wrap add-travel-other-drop${open ? ' is-open' : ''}`}>
      <button
        ref={toggleRef}
        type="button"
        className="edit-section-btn add-travel-mode-btn add-travel-other-toggle"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          setOpen((v) => !v);
          call('haptic');
        }}
      >
        <Icon name="bag" size={16} />
        <span>
          <b>Other</b>
          <small>Coach, ferry, walk, cycle</small>
        </span>
        <span className="add-travel-other-chev" aria-hidden="true">
          <Icon name="chevDown" size={16} />
        </span>
      </button>
      {typeof document !== 'undefined' && menu ? createPortal(menu, document.body) : null}
    </div>
  );
}

function legsOf(showId: any){
  return call('showLegs', showId) || [];
}

function chrono(list: any, fallbackDate: any){
  const sorted = sortJourneysChrono(list, fallbackDate);
  return Array.isArray(sorted) ? sorted : (list || []).slice();
}

function flightLegs(show: any){
  return chrono(
    legsOf(show.id).filter((x: any) => x.kind === 'travel' && (x.icon || 'plane') === 'plane'),
    show.date
  );
}

function stayLegs(show: any){
  return chrono(
    legsOf(show.id).filter((x: any) => x.kind === 'stay'),
    show.date
  );
}

function driverLegs(show: any){
  return chrono(
    legsOf(show.id).filter((x: any) => x.kind === 'travel' && call('isDriverItem', x)),
    show.date
  );
}

function transferLegs(show: any){
  return chrono(
    legsOf(show.id).filter((x: any) => x.kind === 'travel' && call('travelTypeKey', x)),
    show.date
  );
}

function legsOfType(show: any, key: any){
  return chrono(
    legsOf(show.id).filter((x: any) => x.kind === 'travel' && call('travelTypeKey', x) === key),
    show.date
  );
}

function manualFlights(show: any){
  const list = (show.flights || []).filter((f: any) => {
    const fn = flightHasDetails;
    return typeof fn !== 'function' || fn(f);
  });
  return chrono(list, show.date);
}

function hasAnyTravel(show: any){
  const drivers = call('showDrivers', show) || [];
  return !!(
    flightLegs(show).length
    || manualFlights(show).length
    || driverLegs(show).length
    || drivers.length
    || transferLegs(show).length
  );
}

function travelLegDisplayGroups(legs: any[]){
  const groups = call('groupTravelLegsForDisplay', legs);
  return Array.isArray(groups) && groups.length ? groups : legs.map((l: any) => [l]);
}

function JourneyCards({ legs }: Record<string, any>){
  if(!legs.length) return null;
  const stays = legs.every((l: any) => l.kind === 'stay');
  if(stays){
    return (
      <div className="card flush">
        {legs.map((l: any) => <LegacyHtml key={l.id} html={call('journeyRow', l)} />)}
      </div>
    );
  }
  return (
    <>
      {travelLegDisplayGroups(legs).map((group: any[]) => (
        <div className="card flush flight-card-wrap" key={group.length > 1 ? `grp-${group[0].id}` : group[0].id}>
          <LegacyHtml html={call('travelLegCard', group.length > 1 ? group : group[0])} />
        </div>
      ))}
    </>
  );
}

export function AddTravelPicker({ show, inSheet }: Record<string, any>){
  return (
    <div className="add-travel-picker">
      <div
        className="edit-section-grid add-travel-mode-grid"
        style={inSheet ? undefined : { marginBottom: 0 }}
      >
        {TRAVEL_MODES_PRIMARY.map((m) => (
          <TravelModeButton key={m.key} show={show} mode={m} />
        ))}
        <AddTravelOtherDrop show={show} />
      </div>
    </div>
  );
}

const STAY_MODES: TravelModePick[] = [
  { key: 'hotel', icon: 'bed', title: 'Hotel', sub: 'Name, address, dates and booking reference' },
  { key: 'other', icon: 'bag', title: 'Other', sub: 'Apartment, Airbnb or other arrangement' },
];

function StayModeButton({ show, mode }: { show: any; mode: TravelModePick }) {
  return (
    <button
      type="button"
      className="edit-section-btn add-travel-mode-btn"
      onClick={() => call('addStayMode', show.id, mode.key)}
    >
      <Icon name={mode.icon} size={16} />
      <span>
        <b>{mode.title}</b>
        <small>{mode.sub}</small>
      </span>
    </button>
  );
}

export function AddStayPicker({ show, inSheet }: Record<string, any>){
  return (
    <div className="add-travel-picker add-stay-picker">
      <div
        className="edit-section-grid add-travel-mode-grid add-stay-mode-grid"
        style={inSheet ? undefined : { marginBottom: 0 }}
      >
        {STAY_MODES.map((m) => (
          <StayModeButton key={m.key} show={show} mode={m} />
        ))}
      </div>
    </div>
  );
}

function flightCards(show: any){
  const legs = flightLegs(show);
  const manual = manualFlights(show);
  return chrono([
    ...legs.map((l: any) => ({ id: 'leg-' + l.id, _kind: 'leg', date: l.date, start: l.start, time: l.time, dep: l.dep, trueDate: l.trueDate, data: l })),
    ...manual.map((f: any) => ({ id: 'flt-' + f.id, _kind: 'flight', date: show.date, dep: f.dep, data: f }))
  ], show.date);
}

function travelCardHtml(show: any, card: any){
  if(card._kind === 'flight') return call('flightLine', show.id, card.data);
  if(card._kind === 'driver') return call('driverCard', show.id, card.data.d, card.data.idx);
  const leg = card.data;
  return call('travelLegCard', Array.isArray(leg) ? leg : leg);
}

function buildAllTravelCards(show: any, typeSpecs: any[]){
  const items: any[] = [
    ...flightCards(show),
    ...groundCards(show)
  ];
  typeSpecs.forEach((spec: any) => {
    travelLegDisplayGroups(legsOfType(show, spec.key)).forEach((group: any[]) => {
      const first = group[0];
      items.push({
        id: group.length > 1 ? `grp-${first.id}` : `leg-${first.id}`,
        _kind: 'leg',
        date: first.date,
        start: first.start,
        time: first.time,
        dep: first.dep,
        trueDate: first.trueDate,
        data: group.length > 1 ? group : first
      });
    });
  });
  return chrono(items, show.date);
}

function FlightsContent({ show }: Record<string, any>){
  const cards = flightCards(show);
  if(!cards.length) return null;
  return cards.map((card: any) => (
    <div className="card flush flight-card-wrap" key={card.id}>
      <LegacyHtml html={card._kind === 'leg' ? call('travelLegCard', card.data) : call('flightLine', show.id, card.data)} />
    </div>
  ));
}

function formatClock(t: any){
  const s = String(t || '').trim();
  if(!s) return '';
  if(s.length >= 5 && /^\d{1,2}:\d{2}/.test(s)) return s.slice(0, 5);
  return s;
}
function hotelStayDateLine(h: any){
  const inn = h.checkin && fmtDate ? fmtDate(h.checkin) : (h.checkin || '');
  const out = h.checkout && fmtDate ? fmtDate(h.checkout) : (h.checkout || '');
  let line = [inn, out].filter(Boolean).join(' → ');
  const inT = formatClock(h.checkInTime || h.checkIn);
  const outT = formatClock(h.checkOutTime || h.checkOut);
  const times = [
    inT ? `Check-in ${inT}` : '',
    outT ? `Check-out ${outT}` : ''
  ].filter(Boolean);
  if(times.length) line = [line, times.join(' · ')].filter(Boolean).join(' · ');
  return line;
}
function hotelRoomRows(h: any){
  const rows = Array.isArray(h?.rooms) ? h.rooms.filter((r: any) => r && (r.room || r.bookingRef || r.guests)) : [];
  return rows;
}

function Accommodation({ show, embedded }: Record<string, any>){
  const legs = stayLegs(show);
  const h = show.hotel;
  const has = !!(legs.length || h);
  const addr = h
    ? (call('formatHotelAddress', h)
      || [h.address, h.postcode].filter(Boolean).join(', '))
    : '';
  const conf = h ? (call('hotelBookingRef', h) || h.conf || h.bookingRef || '') : '';
  const mapQ = call('hotelMapQuery', show) || '';
  const rooms = h ? hotelRoomRows(h) : [];
  const openHotel = () => call('sheetHotel', show.id);

  const inner = has ? (
    <>
      {!h && legs.length ? <JourneyCards legs={legs} /> : null}
      {h ? (
        <div className="card flush show-stay-card">
          <div className="show-stay-head">
            <span className="show-stay-head-ic" aria-hidden="true"><Icon name="bed" size={18} /></span>
            <span className="show-stay-head-title">Accommodation</span>
            <div className="show-stay-head-tools">
              <button type="button" className="flight-card-tool" title="Edit accommodation" onClick={openHotel}>
                <Icon name="edit" size={15} />
              </button>
            </div>
          </div>
          <div className="show-stay-main">
            <div className="show-stay-body">
              {h.name ? <div className="show-stay-name">{h.name}</div> : null}
              {addr ? <div className="show-stay-addr">{addr}</div> : null}
              {hotelStayDateLine(h) ? <div className="show-stay-meta">{hotelStayDateLine(h)}</div> : null}
              {rooms.length ? rooms.map((r: any) => (
                <div className="show-stay-meta show-stay-room" key={r.id || `${r.room}-${r.bookingRef}`}>
                  {[r.room, r.guests, r.bookingRef ? `Ref ${r.bookingRef}` : ''].filter(Boolean).join(' · ')}
                </div>
              )) : (conf ? <div className="show-stay-meta">Ref {conf}</div> : null)}
            </div>
            {mapQ ? (
              <button
                type="button"
                className="show-stay-maps"
                title="Open in Maps"
                onClick={(e: any) => { e.stopPropagation(); call('openMaps', mapQ); }}
              >
                <Icon name="map" size={16} /> Maps
              </button>
            ) : null}
          </div>
          {h.phone ? (
            <div className="show-stay-extra" onClick={(e: any) => { e.stopPropagation(); call('callNumber', h.phone); }}>
              {h.phone}
            </div>
          ) : null}
          <NoteItemsRead label="Room notes" value={h.notes} />
        </div>
      ) : null}
    </>
  ) : (
    <div className="show-travel-empty show-stay-empty">
      <AddStayPicker show={show} />
    </div>
  );
  if(embedded) return inner;
  return (
    <Subsection
      id={`ss-${show.id}-hotel`}
      title="Accommodation"
      addLabel={has ? 'Edit' : undefined}
      onAdd={has ? () => call('sheetHotel', show.id) : undefined}
    >
      {inner}
    </Subsection>
  );
}

function groundCards(show: any){
  const legs = driverLegs(show);
  const drivers = call('showDrivers', show) || [];
  const ordered = call('orderedDrivers', show) || drivers.map((d: any, idx: any) => ({ d, idx }));
  return chrono([
    ...legs.map((l: any) => ({ id: 'leg-' + l.id, _kind: 'leg', date: l.date, start: l.start, time: l.time, dep: l.dep, trueDate: l.trueDate, data: l })),
    ...ordered.map((o: any) => ({ id: 'drv-' + (o.d.id || o.idx), _kind: 'driver', date: o.d.date, time: o.d.time, start: o.d.start, dep: o.d.dep, data: o }))
  ], show.date);
}

function TransportContent({ show }: Record<string, any>){
  const cards = groundCards(show);
  if(!cards.length) return null;
  return cards.map((card: any) => (
    <div className="card flush flight-card-wrap" key={card.id}>
      <LegacyHtml html={
        card._kind === 'leg'
          ? call('travelLegCard', card.data)
          : call('driverCard', show.id, card.data.d, card.data.idx)
      } />
    </div>
  ));
}

function TravelTypeContent({ show, spec }: Record<string, any>){
  const legs = legsOfType(show, spec.key);
  if(!legs.length) return null;
  return travelLegDisplayGroups(legs).map((group: any[]) => (
    <div className="card flush flight-card-wrap" key={group.length > 1 ? `grp-${group[0].id}` : group[0].id}>
      <LegacyHtml html={call('travelLegCard', group.length > 1 ? group : group[0])} />
    </div>
  ));
}

const TRAVEL_TAB_LABELS: Record<string, string> = {
  flights: 'Flights',
  ground: 'Ground',
  train: 'Trains',
  coach: 'Coach',
  ferry: 'Ferry',
  walk: 'Walk',
  cycle: 'Cycle'
};

function TravelAddChip({ show }: { show: any }){
  return (
    <button
      type="button"
      className="chip cta-filter-chip show-travel-add-chip"
      aria-label="Add travel"
      onClick={() => {
        call('sheetAddTravel', show.id);
        call('haptic');
      }}
    >
      <Icon name="plus" size={16} />
    </button>
  );
}

export function TravelLegsGroup({ show }: Record<string, any>){
  const storeRev = useStoreRevision();
  const hasTravel = hasAnyTravel(show);
  const typeSpecs = (typeof window !== 'undefined' && window.TRAVEL_TYPE_SECTIONS) || [
    { key: 'train', title: 'Trains', mode: 'train' },
    { key: 'coach', title: 'Coaches', mode: 'coach' },
    { key: 'ferry', title: 'Ferries', mode: 'ferry' },
    { key: 'walk', title: 'Walks', mode: 'walk' },
    { key: 'cycle', title: 'Cycles', mode: 'cycle' }
  ];
  if(!hasTravel){
    return (
      <div className="show-travel-empty">
        <AddTravelPicker show={show} />
      </div>
    );
  }
  const when = (items: any) => {
    const ms = earliestJourneyMs(items, show.date);
    return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
  };
  const tabs = useMemo(() => {
    const drivers = call('showDrivers', show) || [];
    const list: { key: string; label: string; when: number; content: any }[] = [];
    if(flightCards(show).length){
      list.push({
        key: 'flights',
        label: TRAVEL_TAB_LABELS.flights,
        when: when([...flightLegs(show), ...manualFlights(show)]),
        content: <FlightsContent show={show} />
      });
    }
    typeSpecs.forEach((spec: any) => {
      if(!legsOfType(show, spec.key).length) return;
      list.push({
        key: spec.key,
        label: TRAVEL_TAB_LABELS[spec.key] || spec.title,
        when: when(legsOfType(show, spec.key)),
        content: <TravelTypeContent show={show} spec={spec} />
      });
    });
    if(groundCards(show).length){
      list.push({
        key: 'ground',
        label: TRAVEL_TAB_LABELS.ground,
        when: when([...driverLegs(show), ...drivers]),
        content: <TransportContent show={show} />
      });
    }
    list.sort((a, b) => a.when - b.when);
    return list;
  }, [show, typeSpecs, storeRev]);

  const [activeKey, setActiveKey] = useState('all');
  useEffect(() => {
    if(activeKey === 'all') return;
    if(!tabs.some((t) => t.key === activeKey)) setActiveKey('all');
  }, [tabs, activeKey]);

  const allCards = useMemo(() => buildAllTravelCards(show, typeSpecs), [show, typeSpecs, storeRev]);

  const active = activeKey === 'all' ? null : tabs.find((t) => t.key === activeKey);
  if(!tabs.length) return null;

  const panelContent = activeKey === 'all'
    ? allCards.map((card: any) => (
      <div className="card flush flight-card-wrap" key={card.id}>
        <LegacyHtml html={travelCardHtml(show, card)} />
      </div>
    ))
    : active?.content;

  return (
    <div className="show-travel-types">
      <div className="show-travel-type-chips chips shows-filter-chips" role="tablist" aria-label="Travel type">
        <button
          type="button"
          role="tab"
          aria-selected={activeKey === 'all'}
          className={`chip cta-filter-chip${activeKey === 'all' ? ' on' : ''}`}
          onClick={() => { setActiveKey('all'); call('haptic'); }}
        >
          All
        </button>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={activeKey === t.key}
            className={`chip cta-filter-chip${activeKey === t.key ? ' on' : ''}`}
            onClick={() => { setActiveKey(t.key); call('haptic'); }}
          >
            {t.label}
          </button>
        ))}
        <TravelAddChip show={show} />
      </div>
      <div className="show-travel-type-panel show-subsection-body" role="tabpanel">
        {panelContent}
      </div>
    </div>
  );
}

export function StayGroup({ show }: Record<string, any>){
  return <Accommodation show={show} embedded />;
}

/* Legacy: travel + stay in one block (sheets / older callers). */
export default function TravelGroup({ show }: Record<string, any>){
  return (
    <>
      <TravelLegsGroup show={show} />
      <Accommodation show={show} />
    </>
  );
}
