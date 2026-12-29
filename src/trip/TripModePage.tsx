import { useSyncExternalStore, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call, getStore, notifyStore, parseDT, subscribeStore, tickCountdowns } from '../api/operate.js';
import { WidgetHead, WidgetPill } from '../home/widgetKit.jsx';
import { Icon } from '../show/ui.jsx';
import { RunDayTimeline } from './RunDayTimeline.jsx';
import { UpNextTimelineCarousel } from './UpNextTimelineCarousel.jsx';
import { useContentTransition } from '../app/useContentTransition.js';
import { TourContacts, TourPacking, TourShows } from './TourWidgets.jsx';
import './trip.css';

function useStoreTick(){
  return useSyncExternalStore(
    subscribeStore,
    () => getStore()?._seq || 0,
    () => 0
  );
}

const TOUR_DASH_VIEW_KEY = 'operate_tour_dash_view';

export function readTourDashView(){
  try{
    return sessionStorage.getItem(TOUR_DASH_VIEW_KEY) === 'day' ? 'day' : 'upnext';
  }catch(_){
    return 'upnext';
  }
}

export function writeTourDashView(mode: any){
  try{ sessionStorage.setItem(TOUR_DASH_VIEW_KEY, mode === 'day' ? 'day' : 'upnext'); }catch(_){}
}

export function TourModeViewToggle({ value, onChange }: Record<string, any>){
  const trackRef = useRef<HTMLButtonElement>(null);
  const optRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const [thumbReady, setThumbReady] = useState(false);

  const measure = useCallback(() => {
    const el = optRefs.current[value === 'day' ? 'day' : 'upnext'];
    if (el) setThumb({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value]);

  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const t = window.setTimeout(() => setThumbReady(true), 32);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && trackRef.current) ro.observe(trackRef.current);
    return () => {
      window.clearTimeout(t);
      ro?.disconnect();
    };
  }, [measure]);

  const flip = () => onChange(value === 'day' ? 'upnext' : 'day');

  return (
    <button
      ref={trackRef}
      type="button"
      className={`tour-mode-seg shows-mode-seg-text${thumbReady ? ' is-ready' : ''}`}
      aria-label={value === 'day' ? 'Tour timeline — tap to show up next' : 'Up next — tap to show tour timeline'}
      onClick={flip}
    >
      {thumb ? (
        <span
          className="tour-mode-seg-thumb"
          aria-hidden="true"
          style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }}
        />
      ) : null}
      <span
        ref={(n) => { optRefs.current.upnext = n; }}
        className={`tour-mode-seg-opt${value === 'upnext' ? ' active' : ''}`}
      >
        Up next
      </span>
      <span
        ref={(n) => { optRefs.current.day = n; }}
        className={`tour-mode-seg-opt${value === 'day' ? ' active' : ''}`}
      >
        Tour timeline
      </span>
    </button>
  );
}

function TourDashViewPanel({ view, run, tl }: Record<string, any>){
  const panelMotion = useContentTransition(view);

  return (
    <div ref={panelMotion} className="card tour-card is-lead">
      {view === 'upnext' ? (
        <UpNextTimelineCarousel run={run} timeline={tl} />
      ) : (
        <div className="wg">
          <WidgetHead
            icon="clock"
            label="Tour timeline"
            meta={<span className="wg-today-count">{tl.length} step{tl.length !== 1 ? 's' : ''}</span>}
          />
          <RunDayTimeline run={run} onAfterToggle={notifyStore} />
        </div>
      )}
    </div>
  );
}

export function useTourDashView(){
  const [dashView, setDashView] = useState(readTourDashView);
  const setView = (mode: any) => {
    const v = mode === 'day' ? 'day' : 'upnext';
    setDashView(v);
    writeTourDashView(v);
  };
  return [dashView, setView];
}

/** Shared live tour dashboard — used by Tour Mode tab (and matches tripBody). */
export function TripDashboard({
  run,
  compactHeader = false,
  dashView: dashViewProp,
  onDashViewChange,
  showViewToggle = true,
  showViewToggleBelowTitle = true,
}: Record<string, any>){
  const active = call('runInProgress', run);
  const tl = call('runTimeline', run) || [];
  const nextIdx = tl.findIndex((s: any) => !s.done);
  const nextStep = nextIdx >= 0 ? tl[nextIdx] : null;
  const legShow = nextStep
    ? (call('stepShow', nextStep) || run.shows.find((s: any) => !s.setDone))
    : null;
  const [internalView, setInternalView] = useState(readTourDashView);
  const dashView = dashViewProp ?? internalView;
  const setDashView = onDashViewChange ?? ((v: any) => {
    const mode = v === 'day' ? 'day' : 'upnext';
    setInternalView(mode);
    writeTourDashView(mode);
  });
  const showToggle = showViewToggle && showViewToggleBelowTitle;

  return (
    <div className="tour-mode">
      <header className="tour-hero">
        {active ? <WidgetPill tone="green">On tour</WidgetPill> : null}
        <h2 className="show-hero-title">{run.title}</h2>
        <p className="tour-hero-facts">
          <span>{call('runDateLabel', run)}</span>
          <span>{run.shows.length} show{run.shows.length !== 1 ? 's' : ''}</span>
          {tl.length ? <span>{tl.filter((s: any) => s.done).length} of {tl.length} steps done</span> : null}
        </p>
        {showToggle ? <TourModeViewToggle value={dashView} onChange={setDashView} /> : null}
      </header>

      <div className="tour-grid">
        <div className="tour-col">
          <TourDashViewPanel view={dashView} run={run} tl={tl} />
          <TourShows run={run} nextShow={legShow} />
        </div>
        <div className="tour-col">
          <TourContacts run={run} show={legShow} />
          <TourPacking foldId={compactHeader ? 'tm-pack' : 'trip-pack'} />
        </div>
      </div>

      <div className="spacer" /><div className="spacer" />
    </div>
  );
}

function pickTourRun(){
  const all = call('runs') || [];
  if(!all.length) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return call('currentRun')
    || all.find((x: any) => {
      const end = parseDT ? parseDT(call('runLastDay', x) || x.end) : null;
      return end && end >= today;
    })
    || all[all.length - 1];
}

export default function TripModePage(){
  const tick = useStoreTick();
  useEffect(() => {
    const fn = tickCountdowns;
    if(typeof fn === 'function') try{ fn(); }catch(_){}
  }, [tick]);

  const all = call('runs') || [];
  if(!all.length){
    return (
      <div className="tab-page tour-mode">
        <div className="tab-page-sticky">
          <div className="lg-header">
            <div>
              <div className="lg-title">Live tour</div>
              <div className="lg-sub">Your tour dashboard</div>
            </div>
          </div>
        </div>
        <div className="screen-pad tab-page-body">
          <div className="empty">
            <div className="ic"><Icon name="trips" size={28} /></div>
            <b>No tours yet</b>
            <span>A tour is the shows between your flight out from home and your flight back.</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14, maxWidth: 240, width: '100%' }}>
              <button type="button" className="btn" onClick={() => call('sheetEvent')}>
                <Icon name="plus" size={18} /> Add show
              </button>
              <button type="button" className="btn secondary" onClick={() => call('go', 'shows')}>
                <Icon name="music" size={18} /> View shows
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const r = pickTourRun();
  const active = call('runInProgress', r);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const upcoming = all.filter((x: any) => {
    const end = parseDT ? parseDT(call('runLastDay', x) || x.end) : null;
    return end && end >= today;
  });

  return (
    <div className="tab-page tour-mode">
      <div className="tab-page-sticky">
        <div className="lg-header">
          <div>
            <div className="lg-title">Live tour</div>
            <div className="lg-sub">
              {active ? 'On tour today' : (parseDT && parseDT(r.end) >= today ? 'Next tour' : 'Latest tour')}
              {upcoming.length > 1 ? ` · ${upcoming.length} upcoming` : ''}
            </div>
          </div>
          <button type="button" className="header-btn" title="All tours" aria-label="All tours" onClick={() => call('goToursList')}>
            <Icon name="trips" size={20} />
          </button>
        </div>
      </div>
      <div className="screen-pad tab-page-body">
        <TripDashboard run={r} compactHeader />
      </div>
    </div>
  );
}
