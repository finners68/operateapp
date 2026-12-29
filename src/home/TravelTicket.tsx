import { fmtDate } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import { journeyCountdown, journeyDurationText, journeyPlaceDisplay, journeyRoutePlaceLabel } from './upcomingTravel.js';

/** Route, times and a few key facts for one journey. `stub` replaces the default facts. */
export function TravelTicket({ journey, stub: ownStub }: { journey: any; stub?: { k: string; v: any }[] }){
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
  const stub = ownStub || [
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
