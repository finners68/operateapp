import { Fragment } from 'react';
import { call, earliestJourneyMs, flightHasDetails, fmtDate, sortJourneysChrono } from '../api/operate.js';
import { Subsection, CompactAddRow, LegacyHtml, Icon } from './ui.jsx';
import { NoteItemsRead } from './NoteItems.jsx';

const TRAVEL_MODES = [
  { key: 'flight', icon: 'plane', title: 'Flight', sub: 'Number, times, passengers and boarding passes' },
  { key: 'train', icon: 'train', title: 'Train', sub: 'Stations, times and service number' },
  { key: 'coach', icon: 'bus', title: 'Coach', sub: 'Service and times' },
  { key: 'ferry', icon: 'ferry', title: 'Ferry', sub: 'Ports and times' },
  { key: 'ground', icon: 'car', title: 'Drive', sub: 'Pre-arranged or arrange at time' },
  { key: 'walk', icon: 'walk', title: 'Walk', sub: 'On foot between places' },
  { key: 'cycle', icon: 'cycle', title: 'Cycle', sub: 'Bike between places' }
];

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
      {legs.map((l: any) => (
        <div className="card flush flight-card-wrap" key={l.id}>
          <LegacyHtml html={call('travelLegCard', l)} />
        </div>
      ))}
    </>
  );
}

export function AddTravelPicker({ show, inSheet }: Record<string, any>){
  return (
    <div className="edit-section-grid" style={inSheet ? undefined : { marginBottom: 12 }}>
      {TRAVEL_MODES.map((m: any) => (
        <button
          type="button"
          key={m.key}
          className="edit-section-btn"
          onClick={() => call('addTravelMode', show.id, m.key)}
        >
          <Icon name={m.icon} size={16} />
          <span>
            <b>{m.title}</b>
            <small>{m.sub}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

function Flights({ show }: Record<string, any>){
  const legs = flightLegs(show);
  const manual = manualFlights(show);
  const cards = chrono([
    ...legs.map((l: any) => ({ id: 'leg-' + l.id, _kind: 'leg', date: l.date, start: l.start, time: l.time, dep: l.dep, trueDate: l.trueDate, data: l })),
    ...manual.map((f: any) => ({ id: 'flt-' + f.id, _kind: 'flight', date: show.date, dep: f.dep, data: f }))
  ], show.date);
  if(!cards.length) return null;
  return (
    <Subsection
      id={`ss-${show.id}-flights`}
      title="Flights"
      addLabel="Add"
      button4
      onAdd={() => call('sheetFlight', show.id, '__new__')}
    >
      {cards.map((card: any) => (
        <div className="card flush flight-card-wrap" key={card.id}>
          <LegacyHtml html={card._kind === 'leg' ? call('travelLegCard', card.data) : call('flightLine', show.id, card.data)} />
        </div>
      ))}
    </Subsection>
  );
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

  const inner = has ? (
    <>
      {!h && legs.length ? <JourneyCards legs={legs} /> : null}
      {h ? (
        <div className="card flush show-stay-card" onClick={() => call('sheetHotel', show.id)}>
          <div className="show-stay-main">
            <div className="ic"><Icon name="bed" size={17} /></div>
            <div className="show-stay-body">
              <div className="show-stay-name">{h.name || 'Accommodation'}</div>
              {addr ? <div className="show-stay-addr">{addr}</div> : null}
              {(() => {
                const inn = h.checkin && fmtDate ? fmtDate(h.checkin) : (h.checkin || '');
                const out = h.checkout && fmtDate ? fmtDate(h.checkout) : (h.checkout || '');
                const dates = [inn, out].filter(Boolean).join(' → ');
                return dates ? <div className="show-stay-meta">{dates}</div> : null;
              })()}
              {conf ? <div className="show-stay-meta">Ref {conf}</div> : null}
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
    <CompactAddRow
      label="There is currently no accommodation"
      onAdd={() => call('sheetHotel', show.id)}
    />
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

function Transport({ show }: Record<string, any>){
  const legs = driverLegs(show);
  const drivers = call('showDrivers', show) || [];
  const ordered = call('orderedDrivers', show) || drivers.map((d: any, idx: any) => ({ d, idx }));
  const cards = chrono([
    ...legs.map((l: any) => ({ id: 'leg-' + l.id, _kind: 'leg', date: l.date, start: l.start, time: l.time, dep: l.dep, trueDate: l.trueDate, data: l })),
    ...ordered.map((o: any) => ({ id: 'drv-' + (o.d.id || o.idx), _kind: 'driver', date: o.d.date, time: o.d.time, start: o.d.start, dep: o.d.dep, data: o }))
  ], show.date);
  if(!cards.length) return null;

  return (
    <Subsection
      id={`ss-${show.id}-driver`}
      title="Ground transport"
      addLabel="Add"
      button4
      onAdd={() => call('sheetDriver', show.id)}
    >
      {cards.map((card: any) => (
        <div className="card flush flight-card-wrap" key={card.id}>
          <LegacyHtml html={
            card._kind === 'leg'
              ? call('travelLegCard', card.data)
              : call('driverCard', show.id, card.data.d, card.data.idx)
          } />
        </div>
      ))}
    </Subsection>
  );
}

function TravelTypeSection({ show, spec }: Record<string, any>){
  const legs = legsOfType(show, spec.key);
  if(!legs.length) return null;
  return (
    <Subsection
      id={`ss-${show.id}-${spec.key}`}
      title={spec.title}
      addLabel="Add"
      onAdd={() => call('sheetTravelLeg', show.id, spec.mode)}
    >
      {legs.map((l: any) => (
        <div className="card flush flight-card-wrap" key={l.id}>
          <LegacyHtml html={call('travelLegCard', l)} />
        </div>
      ))}
    </Subsection>
  );
}

export function TravelLegsGroup({ show }: Record<string, any>){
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
      <>
        <div className="block-title" style={{ margin: '2px 2px 8px' }}>Add travel</div>
        <AddTravelPicker show={show} />
      </>
    );
  }
  const drivers = call('showDrivers', show) || [];
  const when = (items: any) => {
    const ms = earliestJourneyMs(items, show.date);
    return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
  };
  const sections = [
    {
      key: 'flights',
      when: when([...flightLegs(show), ...manualFlights(show)]),
      node: <Flights show={show} />
    },
    ...typeSpecs.map((spec: any) => ({
      key: spec.key,
      when: when(legsOfType(show, spec.key)),
      node: <TravelTypeSection show={show} spec={spec} />
    })),
    {
      key: 'ground',
      when: when([...driverLegs(show), ...drivers]),
      node: <Transport show={show} />
    }
  ].sort((a, b) => a.when - b.when);
  return (
    <>
      {sections.map((s) => <Fragment key={s.key}>{s.node}</Fragment>)}
      <button
        type="button"
        className="quiet-add quiet-add-text"
        onClick={() => call('sheetAddTravel', show.id)}
      >
        Add travel
      </button>
    </>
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
