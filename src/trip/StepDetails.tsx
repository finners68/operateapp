/* What a tour step shows and lets you do. Shared by the Up next cards and the
   opened rows of the tour timeline. */
import { call, fmtDate, getPassFileAccept } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import { WidgetAction, WidgetActions } from '../home/widgetKit.jsx';

const iconOf = (step: any) => step?.icon || (step?.kind === 'stay' ? 'bed' : 'plane');
export const isFlightStep = (step: any) => step?.kind === 'travel' && iconOf(step) === 'plane';
const isCarStep = (step: any) => step?.kind === 'travel' && iconOf(step) === 'car';

/** Every saved pass on a flight or ticketed leg, with whose it is. */
function stepPasses(step: any){
  const ref = step?.ref || {};
  const seen = new Set();
  const out: { pass: any; who: string }[] = [];
  const add = (pass: any, who: string) => {
    if(!pass?.id || seen.has(pass.id)) return;
    seen.add(pass.id);
    out.push({ pass, who });
  };
  (ref.passengers || []).forEach((p: any) => (p.passes || []).forEach((pass: any) => add(pass, String(p.name || '').trim())));
  (ref.passes || []).forEach((pass: any) => add(pass, ''));
  return out;
}

export function flightTone(ref: any): 'green' | 'orange' | 'red' | 'blue' | 'neutral' {
  const s = String(ref?.fstatus || '').toLowerCase();
  if(/cancel/.test(s)) return 'red';
  if(ref?.delay || /delay/.test(s)) return 'orange';
  if(/on time/.test(s)) return 'green';
  if(/board|depart|air|gate/.test(s)) return 'blue';
  return 'neutral';
}

/** Label/value rows for a step. */
export function stepFacts(step: any){
  const ref = step?.ref || {};
  if(isFlightStep(step)){
    return [
      { key: 'no', label: 'Flight', value: ref.flightNo || ref.code || '' },
      { key: 'status', label: 'Status', value: [ref.fstatus, ref.delay].filter(Boolean).join(' · ') },
      { key: 'term', label: 'Terminal', value: ref.terminal || '' },
      { key: 'gate', label: 'Gate', value: ref.gate || '' },
      ...seatFacts(step),
    ].filter((r) => r.value);
  }
  if(isCarStep(step) && !ref.noGround){
    return [
      { key: 'driver', label: 'Driver', value: ref.name || ref.driverName || '' },
      { key: 'vehicle', label: 'Vehicle', value: ref.vehicle || '' },
      { key: 'phone', label: 'Phone', value: ref.phone || '' },
    ].filter((r) => r.value);
  }
  return [];
}

export function seatFacts(step: any){
  return (step?.ref?.passengers || [])
    .filter((p: any) => p?.name || p?.seat)
    .map((p: any, i: number) => ({ key: p.id || `pax-${i}`, label: p.name || 'Passenger', value: p.seat ? `Seat ${p.seat}` : 'No seat yet' }));
}

export function stepWhen(step: any){
  const day = step?.trueDate || step?.date || '';
  const today = call('todayISO');
  const label = day && day === today ? 'Today' : day ? fmtDate(day) : '';
  return [label, step?.time].filter(Boolean).join(' · ');
}

export function StepActions({ step, onEdit }: { step: any; onEdit?: () => void }){
  const ref = step?.ref || {};
  const show = call('stepShow', step) || (step?.showId ? call('runOf', step.showId)?.shows.find((s: any) => s.id === step.showId) : null);
  const maps = call('tlMapsQuery', step) || '';
  const flight = isFlightStep(step);
  const car = isCarStep(step);
  const ticketed = step?.kind === 'travel' && !car && iconOf(step) !== 'walk' && iconOf(step) !== 'cycle';
  const passes = ticketed ? stepPasses(step) : [];
  const word = flight ? 'Boarding pass' : 'Ticket';
  const phone = car ? (ref.phone || (!step.embedded && show?.driver?.phone) || '') : '';
  const wa = car ? (ref.whatsapp || (!step.embedded && show?.driver?.whatsapp) || phone) : '';
  const liaison = step?.kind === 'set' && (show?.promoter?.phone || show?.promoter?.whatsapp);

  return (
    <WidgetActions>
      {passes.map(({ pass, who }) => (
        <WidgetAction
          key={pass.id}
          icon="ticket"
          onClick={() => (step.embedded ? call('openPassByRef', show?.id, pass.id, ref.id) : call('viewItemPass', ref.id, pass.id))}
        >
          {passes.length > 1 && who ? `${word}: ${who}` : word}
        </WidgetAction>
      ))}
      {ticketed && !passes.length && !step.embedded ? (
        <label className="wg-action">
          <Icon name="ticket" size={14} /> Add {word.toLowerCase()}
          <input type="file" accept={getPassFileAccept()} className="tour-file" onChange={(ev) => call('uploadItemPass', ref.id, ev.currentTarget)} />
        </label>
      ) : null}
      {car && ref.noGround ? <WidgetAction icon="car" onClick={() => call('openExternal', 'https://m.uber.com/', 'uber://')}>Open Uber</WidgetAction> : null}
      {phone ? <WidgetAction icon="phone" onClick={() => call('callNumber', phone)}>Call driver</WidgetAction> : null}
      {wa ? <WidgetAction icon="chat" onClick={() => call('whatsapp', wa)}>Message</WidgetAction> : null}
      {liaison ? <WidgetAction icon="chat" onClick={() => call('contactPromoter', show.id)}>Message liaison</WidgetAction> : null}
      {maps ? <WidgetAction icon="map" onClick={() => call('openMaps', maps)}>Directions</WidgetAction> : null}
      {step?.kind === 'set' && show && call('showDrivers', show)?.length
        ? <WidgetAction icon="car" onClick={() => call('showTransport', show.id)}>Transport</WidgetAction> : null}
      {flight ? (
        <WidgetAction icon="edit" onClick={() => (step.embedded ? call('sheetFlight', show?.id, ref.id) : call('sheetFlightInfo', ref.id))}>Flight info</WidgetAction>
      ) : null}
      {flight && !step.embedded && ref.flightNo ? <WidgetAction icon="reminder" onClick={() => call('flightTrack', ref.id)}>Track live</WidgetAction> : null}
      {show ? <WidgetAction icon="music" onClick={() => call('openView', 'event', show.id)}>Open show</WidgetAction> : null}
      {onEdit ? <WidgetAction icon="edit" onClick={onEdit}>Edit step</WidgetAction> : null}
    </WidgetActions>
  );
}
