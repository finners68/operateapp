import { Component, useEffect, useMemo, useSyncExternalStore } from 'react';
import { call, fmtDate, getCats, getEvent, getSel, getShowDetailSnapshot, iconHtml, subscribeStore } from '../api/operate.js';
import { Group, Icon, ShowSectionNav, isOpen } from './ui.jsx';
import { UploadBanner, QuickLinks } from './Banner.jsx';
import { TravelLegsGroup, StayGroup } from './Travel.jsx';
import VenueGroup from './Venue.jsx';
import ContactsGroup from './Contacts.jsx';
import DealGroup from './Deal.jsx';
import { DayOverview, DayPrep, Attachments } from './Prep.jsx';

function useShow(showId: any){
  /* Snapshot is only a change-detector. The page always reads the live show
     so photos and files stay on the real record and we don't copy it. */
  const snap = useSyncExternalStore(
    subscribeStore,
    () => getShowDetailSnapshot(showId),
    () => ''
  );
  return useMemo(() => getEvent(showId), [snap, showId]);
}

function Foot({ show }: Record<string, any>){
  return (
    <div className="show-danger-zone">
      <button type="button" className="show-danger-link" onClick={() => call('confirmDeleteEvent', show.id)}>
        Delete show
      </button>
    </div>
  );
}

class ShowPageBoundary extends Component<{ children?: any }, { error: any }> {
  constructor(props: any){
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: any){
    return { error };
  }
  componentDidCatch(error: any){
    console.error('Show page failed', error);
  }
  render(){
    if(this.state.error){
      return (
        <div className="empty" style={{ marginTop: 28 }}>
          <b>Couldn’t open this show</b>
          <span>Something in the show details stopped the screen. You can go back. The rest of the app is still there.</span>
          <button type="button" className="btn" style={{ marginTop: 14, maxWidth: 220 }} onClick={() => call('back')}>Back</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ShowPage({ showId }: Record<string, any>){
  const show = useShow(showId);
  const timelineId = show?.id ? `sg-${show.id}-timeline` : '';

  const filesWanted = !!(show?.id && (
    isOpen(`sg-${show.id}-travel`, false) || isOpen(`sg-${show.id}-attachments`, false)
  ));

  useEffect(() => {
    if(!show?.id || !timelineId) return;
    const prefix = `sg-${show.id}-`;
    const sectionIds = ['timeline', 'travel', 'stay', 'venue', 'contacts', 'prep', 'attachments', 'deal'].map((s) => prefix + s);
    if(sectionIds.some((id) => isOpen(id, false))) return;
    /* Remember the overview is open without redrawing the whole show. */
    if(typeof window.setFoldOpen === 'function') window.setFoldOpen(timelineId, true);
  }, [show?.id, timelineId]);

  useEffect(() => {
    if(!filesWanted || !show?.id) return;
    call('hydrateShowFiles', show.id);
  }, [filesWanted, show?.id]);

  if(!show){
    return <div className="empty"><b>Gone</b></div>;
  }
  if(typeof window.migrateShowFlightInfo === 'function') window.migrateShowFlightInfo(show);

  const CATS = getCats() || {};
  const c = CATS[show.color || 'purple'] || CATS.purple || '#6E35F7';
  const titleColor = show.textColor && CATS[show.textColor] ? CATS[show.textColor] : '';
  const trip = show.tripId && getSel()?.trip ? getSel().trip(show.tripId) : null;
  const returnLabel = typeof window !== 'undefined' && window.__navReturn?.label;
  const backLabel = returnLabel || (trip ? trip.name : (call('overlayBackLabel') || 'Back'));

  const safeSummary = (name: any) => {
    try { return call(name, show) || ''; }
    catch(err){ console.error(name, err); return ''; }
  };
  const travelSummary = safeSummary('travelLegsGroupSummary');
  const staySummary = safeSummary('stayGroupSummary');
  const venueSummary = safeSummary('venueGroupSummary');
  const contactsSummary = safeSummary('contactsGroupSummary');
  const attachmentsSummary = safeSummary('attachmentsGroupSummary');
  const dealSummary = safeSummary('dealGroupSummary');
  const prepSummary = safeSummary('prepGroupSummary');
  const advancing = call('showAdvancingStatus', show) || { state: 'in_progress', stateLabel: 'In progress' };
  const timelineSteps = call('showDayTimeline', show) || show.timeline || [];
  const timelineSummary = timelineSteps.length
    ? `${timelineSteps.length} schedule step${timelineSteps.length > 1 ? 's' : ''}`
    : 'Add your day schedule';

  const sectionDefs = [
    {
      id: `sg-${show.id}-timeline`,
      title: 'Overview',
      icon: 'home',
      iconHtml: iconHtml('home', 20),
      summary: timelineSummary,
      className: '',
      body: <DayOverview show={show} embedded />,
    },
    {
      id: `sg-${show.id}-travel`,
      title: 'Travel',
      icon: 'plane',
      iconHtml: iconHtml('plane', 20),
      summary: travelSummary,
      className: '',
      body: <TravelLegsGroup show={show} />,
    },
    {
      id: `sg-${show.id}-stay`,
      title: 'Stay',
      icon: 'bed',
      iconHtml: iconHtml('bed', 20),
      summary: staySummary,
      className: '',
      body: <StayGroup show={show} />,
    },
    {
      id: `sg-${show.id}-venue`,
      title: 'Venue',
      icon: 'pin',
      iconHtml: iconHtml('pin', 20),
      summary: venueSummary,
      className: 'show-venue-panel',
      body: <VenueGroup show={show} />,
    },
    {
      id: `sg-${show.id}-contacts`,
      title: 'Contacts',
      icon: 'users',
      iconHtml: iconHtml('users', 20),
      summary: contactsSummary,
      className: '',
      body: <ContactsGroup show={show} />,
    },
    {
      id: `sg-${show.id}-prep`,
      title: 'Day prep',
      icon: 'checkList',
      iconHtml: iconHtml('checkList', 20),
      summary: prepSummary,
      className: 'is-mid',
      body: <DayPrep show={show} />,
    },
    {
      id: `sg-${show.id}-attachments`,
      title: 'Files',
      icon: 'file',
      iconHtml: iconHtml('file', 20),
      summary: attachmentsSummary,
      className: '',
      body: <Attachments show={show} standalone />,
    },
    {
      id: `sg-${show.id}-deal`,
      title: 'Fee & deal',
      icon: 'coins',
      iconHtml: iconHtml('coins', 20),
      summary: dealSummary,
      className: 'is-quiet',
      body: <DealGroup show={show} />,
    },
  ];

  const navSections = sectionDefs.map(({ id, title, icon }) => ({ id, title, icon }));

  return (
    <>
      <div className="detail-top">
        <div className="detail-bar">
          <button type="button" className="back-btn" onClick={() => call('back')}>
            <Icon name="chevL" size={20} /> {backLabel}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="header-btn" style={{ width: 36, height: 36 }} aria-label="Share day sheet" title="Share day sheet" onClick={() => call('shareDaySheet', show.id)}>
              <Icon name="share" size={17} />
            </button>
            <button type="button" className="header-btn" style={{ width: 36, height: 36 }} aria-label="Edit show" title="Edit show" onClick={() => call('eventMenu', show.id)}>
              <Icon name="edit" size={18} />
            </button>
          </div>
        </div>
      </div>

      <div
        className={`screen-pad show-detail show-detail-react${titleColor ? ' show-title-toned' : ''}`}
        style={{ '--show-color': c, ...(titleColor ? { '--show-title': titleColor } : {}) }}
      >
        <UploadBanner showId={show.id} />

        <div className="dhero show-hero">
          <div className="cat-bar" style={{ background: c }} />
          <div className="show-hero-head">
            <div className="show-hero-top">
              <span className={`tag ${show.status}`}>{show.status}</span>
              {trip ? (
                <span className="tag" style={{ background: `${c}22`, color: c }} onClick={() => call('openView', 'trip', trip.id)}>
                  {trip.name}
                </span>
              ) : null}
            </div>
            <div
              className={`show-hero-advancing is-${advancing.state}`}
              aria-label={`Show advancing: ${advancing.stateLabel}`}
            >
              <span className="show-hero-advancing-k">Show advancing</span>
              <span className="show-hero-advancing-v">{advancing.stateLabel}</span>
            </div>
          </div>
          <h1 className="show-hero-title">{show.eventName || show.venue || 'Untitled show'}</h1>
          {(() => {
            const bits: any[] = [];
            if(show.eventName && show.venue) bits.push(show.venue);
            const loc = [show.city, show.country].filter(Boolean).join(', ');
            if(loc) bits.push(loc);
            else if(!show.eventName && !show.venue) bits.push('City TBA');
            return bits.length ? <div className="show-hero-place">{bits.join(' · ')}</div> : null;
          })()}
          <div className="show-hero-facts">
            <span>{fmtDate ? fmtDate(show.date) : show.date}</span>
            {show.arrival ? <span>Venue arrival {show.arrival}</span> : null}
            {show.setTime ? (
              <span>Set {show.setTime}{show.endTime ? `–${show.endTime}` : ''}</span>
            ) : null}
          </div>
        </div>

        <QuickLinks show={show} />

        <div className="show-detail-sections">
          <ShowSectionNav sections={navSections} />

          <div className="show-groups">
            {sectionDefs.map((s) => (
              <Group
                key={s.id}
                id={s.id}
                title={s.title}
                icon={s.iconHtml}
                summary={s.summary}
                className={s.className}
                defaultOpen={s.id === timelineId}
              >
                {s.body}
              </Group>
            ))}
          </div>
        </div>

        <div className="show-detail-foot">
          <Foot show={show} />
        </div>
      </div>
    </>
  );
}

export default function ShowPageGuarded(props: any){
  return (
    <ShowPageBoundary>
      <ShowPage {...props} />
    </ShowPageBoundary>
  );
}