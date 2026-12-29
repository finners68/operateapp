import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call, fmtDate } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { TravelTicket } from '../home/TravelTicket.jsx';
import { journeyCountdown, journeyForStep } from '../home/upcomingTravel.js';
import { DateTile, WidgetEmpty, WidgetFacts, WidgetHead, WidgetPill, nightsBetween } from '../home/widgetKit.jsx';
import { Icon } from '../show/ui.jsx';
import { StepActions, flightTone, isFlightStep, seatFacts, stepWhen } from './StepDetails.jsx';

function readCarouselIndex(scroller: any){
  if(!scroller) return 0;
  const w = Math.max(scroller.clientWidth, 1);
  return Math.max(0, Math.min(Math.round(scroller.scrollLeft / w), scroller.children.length - 1));
}

function Times({ items }: { items: { k: string; v: any }[] }){
  const list = items.filter((t) => t.v);
  if(!list.length) return null;
  return (
    <div className="wg-show-times">
      {list.map((t) => (
        <div key={t.k} className="wg-show-time">
          <span className="wg-show-time-k">{t.k}</span>
          <span className="wg-show-time-v">{t.v}</span>
        </div>
      ))}
    </div>
  );
}

function StepBody({ step, show }: { step: any; show: any }){
  const ref = step.ref || {};
  if(step.kind === 'travel'){
    const flight = isFlightStep(step);
    const stub = (flight
      ? [{ k: 'Flight', v: ref.flightNo || ref.code }, { k: 'Terminal', v: ref.terminal }, { k: 'Gate', v: ref.gate }]
      : [{ k: 'Driver', v: ref.name || ref.driverName }, { k: 'Vehicle', v: ref.vehicle }, { k: 'Operator', v: ref.operator }]
    ).filter((s) => s.v);
    return (
      <>
        <TravelTicket journey={journeyForStep(show, step)} stub={stub} />
        {flight ? <WidgetFacts rows={seatFacts(step)} /> : null}
        {ref.noGround || !step.embedded ? <p className="wg-sub">{step.sub || (ref.noGround ? 'Uber or taxi' : '')}</p> : null}
      </>
    );
  }
  if(step.kind === 'stay'){
    const h = (step.embedded && show?.hotel) || {};
    const nights = nightsBetween(h.checkin, h.checkout);
    return (
      <>
        <div className="wg-stay-name">
          <h3 className="wg-title">{ref.place || step.title}</h3>
          {ref.addr || step.sub ? <p className="wg-sub">{ref.addr || step.sub}</p> : null}
        </div>
        <Times items={[
          { k: 'Check-in', v: fmtDate(h.checkin || step.date) },
          { k: 'Check-out', v: h.checkout ? fmtDate(h.checkout) : '' },
          { k: 'Nights', v: nights || '' },
        ]} />
      </>
    );
  }
  const place = [show?.eventName ? show?.venue : '', [show?.city, show?.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  return (
    <>
      <div className="wg-show-main">
        <DateTile ymd={show?.date || step.date} />
        <div className="wg-show-text">
          <h3 className="wg-title">{step.title}</h3>
          {place ? <p className="wg-sub">{place}</p> : null}
        </div>
      </div>
      <Times items={[
        { k: 'Arrive', v: show?.arrival },
        { k: 'Set', v: step.time ? [step.time, step.endTime].filter(Boolean).join('–') : 'TBA' },
      ]} />
    </>
  );
}

function stepName(step: any){
  if(step.kind === 'set') return 'Show';
  if(step.kind === 'stay') return 'Hotel';
  if(isFlightStep(step)) return 'Flight';
  return call('logisticTypeLabel', { ...step.ref, kind: 'travel', icon: step.icon }) || 'Travel';
}

function StepStatus({ step, isNext }: { step: any; isNext: boolean }){
  if(isFlightStep(step) && step.ref?.fstatus && !(step.done && /landed/i.test(step.ref.fstatus))){
    return <WidgetPill tone={flightTone(step.ref)}>{[step.ref.fstatus, step.ref.delay].filter(Boolean).join(' ')}</WidgetPill>;
  }
  if(step.done) return <WidgetPill tone="green"><Icon name="check" size={11} /> Done</WidgetPill>;
  if(!isNext || !step.time) return null;
  const at = call('journeyWhenMs', { date: step.trueDate, time: step.time, dep: `${step.trueDate} ${step.time}` });
  const cd: any = Number.isFinite(at) ? journeyCountdown(at) : null;
  return cd ? <WidgetPill tone="accent">In {cd.txt}</WidgetPill> : null;
}

function UpNextStepCard({ run, step, stepIdx, current, isNext }: Record<string, any>){
  const show = (run.shows || []).find((s: any) => s.id === step.showId) || null;
  return (
    <article
      {...clickableProps}
      data-step-idx={stepIdx}
      className="tour-step"
      inert={!current}
      aria-label={`${stepName(step)}: ${step.title}`}
      onClick={() => call('timelineStepOptions', run.key, step.id)}
    >
      <div className="tour-step-top">
        <Icon name={step.icon || 'clock'} size={14} />
        <span>{[stepName(step), stepWhen(step)].filter(Boolean).join(' · ')}</span>
        <StepStatus step={step} isNext={isNext} />
      </div>
      <StepBody step={step} show={show} />
      <StepActions step={step} />
    </article>
  );
}

export function UpNextTimelineCarousel({ run, timeline }: Record<string, any>){
  const tl = timeline || [];
  const firstOpen = tl.findIndex((s: any) => !s.done);
  const focusIdx = Math.max(0, firstOpen);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [viewIdx, setViewIdx] = useState(focusIdx);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const placedFor = useRef('');

  /* Opens on the next step straight away; only later changes glide. */
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if(!el || !tl.length) return;
    const behavior = placedFor.current === run?.key ? 'smooth' : 'instant';
    placedFor.current = run?.key;
    el.scrollTo({ left: focusIdx * el.clientWidth, behavior: behavior as ScrollBehavior });
    setViewIdx(focusIdx);
  }, [run?.key, focusIdx, tl.length]);

  const onScroll = useCallback(() => setViewIdx(readCarouselIndex(scrollerRef.current)), []);

  /* The card is as tall as the step on show, and stays on it when the width changes. */
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    const slide = el?.children[viewIdx] as HTMLElement | undefined;
    if(!el || !slide || typeof ResizeObserver === 'undefined') return undefined;
    let width = el.clientWidth;
    const fit = () => {
      setHeight(slide.offsetHeight);
      if(el.clientWidth !== width){
        width = el.clientWidth;
        el.scrollTo({ left: viewIdx * width, behavior: 'instant' as ScrollBehavior });
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(slide);
    return () => ro.disconnect();
  }, [viewIdx, tl.length]);

  const [, setMinute] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setMinute((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);

  if(!tl.length){
    return (
      <div className="wg">
        <WidgetHead icon="clock" label="Up next" />
        <WidgetEmpty icon="planeTop" title="Nothing planned yet" sub="Flights, hotels and set times from your shows appear here." />
      </div>
    );
  }

  const go = (idx: number) => {
    const el = scrollerRef.current;
    el?.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
  };
  const label = firstOpen < 0 ? 'Tour steps' : viewIdx === focusIdx ? 'Up next' : viewIdx < focusIdx ? 'Earlier' : 'Coming up';

  return (
    <div className="wg tour-upnext">
      <WidgetHead
        icon="clock"
        label={label}
        meta={(
          <>
            <button type="button" className="wg-icon-btn" aria-label="Previous step" disabled={viewIdx <= 0} onClick={() => go(viewIdx - 1)}>
              <Icon name="chevL" size={16} />
            </button>
            <span className="wg-today-count tour-pos" aria-live="polite">{viewIdx + 1} / {tl.length}</span>
            <button type="button" className="wg-icon-btn" aria-label="Next step" disabled={viewIdx >= tl.length - 1} onClick={() => go(viewIdx + 1)}>
              <Icon name="chevR" size={16} />
            </button>
          </>
        )}
      />
      <div className="tour-steps" ref={scrollerRef} style={{ height }} onScroll={onScroll} role="group" aria-label="Tour steps">
        {tl.map((step: any, i: number) => (
          <UpNextStepCard key={step.id} run={run} step={step} stepIdx={i} current={i === viewIdx} isNext={i === firstOpen} />
        ))}
      </div>
    </div>
  );
}
