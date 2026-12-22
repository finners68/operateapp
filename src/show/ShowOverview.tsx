/* Show page overview: what needs attention on the left, the show timeline on
   the right. It summarises and links; the sections stay the place to edit. */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { call, fmtDate, getStore } from '../api/operate.js';
import { buildShowContactsGrouped, openReachSheet } from './Contacts.jsx';
import { DayOverview } from './Prep.jsx';
import { buildReadiness, missingText, upcomingDeadlines } from './readiness.js';
import type { Area, ManualCheck } from './readiness.js';
import { Icon, setFold, useStoreRevision } from './ui.jsx';

const SECTIONS = ['timeline', 'travel', 'stay', 'venue', 'contacts', 'prep', 'attachments', 'deal'];
const MAX_CONTACTS = 4;
const MAX_NOTES = 3;
const MAX_FILES = 4;

/** Desktop shows one section at a time (tabs); the phone page is an accordion. */
function openSection(showId: string, section: string){
  const id = `sg-${showId}-${section}`;
  if(window.matchMedia('(min-width:900px)').matches){
    SECTIONS.forEach((s) => setFold(`sg-${showId}-${s}`, s === section));
  } else {
    setFold(id, true);
    requestAnimationFrame(() => document.getElementById(`fold-${id}`)?.scrollIntoView({ block: 'start' }));
  }
  call('haptic');
}

/** Only owners and admins can change a show; the server refuses anyone else. */
function useCanEditShow(show: any){
  const orgId = show.organisationId || (getStore() as any)?.organisationId || '';
  const [can, setCan] = useState(false);
  useEffect(() => {
    let live = true;
    if(!call('isAuthRequired')){ setCan(true); return; }
    Promise.resolve(call('listOrganisationsForUser')).then((orgs: any) => {
      const org = (orgs || []).find((o: any) => o.id === orgId);
      if(live) setCan(org?.role === 'Owner' || org?.role === 'Admin');
    }).catch(() => { if(live) setCan(false); });
    return () => { live = false; };
  }, [orgId]);
  return can;
}

const showLegs = (show: any): any[] => call('showLegs', show.id) || [];
const isGroundLeg = (l: any) => l.kind === 'travel' && !!call('isDriverItem', l);

/** The show's timeline plus travel and stays saved separately from the show. */
function overviewSteps(show: any){
  const steps = (call('showDayTimeline', show) || []).slice();
  showLegs(show).forEach((l) => {
    const stay = l.kind === 'stay';
    const plane = !stay && !isGroundLeg(l) && (l.icon || 'plane') === 'plane';
    const from = l.fromCode || l.from || '';
    const to = l.toCode || l.to || '';
    const date = l.date || show.date;
    steps.push({
      id: `leg:${l.id}`, refId: l.id, auto: true,
      kind: stay ? 'hotel' : plane ? 'flight' : 'transport',
      icon: stay ? 'bed' : plane ? 'planeTop' : (l.icon || 'car'),
      from: stay ? '' : from, to: stay ? '' : to,
      title: stay ? (l.place || l.title || 'Accommodation') : (l.title || 'Travel'),
      sub: stay ? 'Check-in' : (l.flightNo || l.operator || l.driverName || ''),
      time: l.start || '', trueDate: date, dayOffset: call('dateDiffDays', show.date, date) || 0,
      done: !!l.done,
    });
  });
  return steps.sort((a: any, b: any) => call('showTimelineSortKey', show, a) - call('showTimelineSortKey', show, b));
}

function Block({ title, className, link, children }: { title: string; className?: string; link?: { label: string; onClick: () => void }; children: ReactNode }){
  return (
    <section className={`show-brief-block${className ? ` ${className}` : ''}`}>
      <div className="show-brief-head">
        <h3>{title}</h3>
        {link ? <button type="button" className="show-brief-link" onClick={link.onClick}>{link.label}</button> : null}
      </div>
      {children}
    </section>
  );
}

const STATE_ICON = { ready: 'check', missing: 'clock', na: 'x' } as const;

function areaDetail(a: Area){
  if(a.state === 'na') return 'Not needed';
  if(a.state === 'missing') return missingText(a);
  return a.manual ? 'Confirmed by you' : 'Ready';
}

function AreaRow({ show, area: a, canEdit }: { show: any; area: Area; canEdit: boolean }){
  const [open, setOpen] = useState(false);
  const set = (value: ManualCheck | '') => {
    call('setShowReadinessCheck', show.id, a.key, value);
    setOpen(false);
  };
  const options: { value: ManualCheck | ''; label: string }[] = [
    { value: 'confirmed', label: 'Confirmed' },
    { value: 'na', label: 'Not needed' },
    { value: '', label: 'Automatic' },
  ];
  return (
    <li className={`show-brief-area is-${a.state}`}>
      <div className="show-brief-row">
        <button type="button" className="show-brief-main" onClick={() => openSection(show.id, a.section)}>
          <span className="show-brief-state" aria-hidden="true"><Icon name={STATE_ICON[a.state]} size={14} /></span>
          <span className="show-brief-text">
            <b>{a.label}</b>
            <span>{areaDetail(a)}</span>
          </span>
        </button>
        {canEdit ? (
          <button type="button" className="show-brief-link" aria-expanded={open} aria-label={`Change status for ${a.label}`} onClick={() => setOpen(!open)}>
            {open ? 'Close' : 'Change'}
          </button>
        ) : null}
      </div>
      {open && canEdit ? (
        <div className="show-brief-options" role="group" aria-label={`${a.label} status`}>
          {options.map((o) => (
            <button key={o.label} type="button" className={`chip${a.manual === o.value ? ' on' : ''}`} aria-pressed={a.manual === o.value} onClick={() => set(o.value)}>{o.label}</button>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function deadlineWhen(at: number){
  const d = new Date(at);
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${fmtDate ? fmtDate(ymd) : ymd}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

function Readiness({ show }: { show: any }){
  const canEdit = useCanEditShow(show);
  if(show.status === 'cancelled'){
    return <Block title="Show readiness" className="is-lead"><p className="show-brief-empty">This show is cancelled.</p></Block>;
  }
  /* A day's grace, so a set that runs past midnight is still live. */
  const graceEnd = new Date(`${show.date}T23:59`).getTime() + 86400000;
  if(graceEnd < Date.now()){
    return <Block title="Show readiness" className="is-lead"><p className="show-brief-empty">This show has taken place.</p></Block>;
  }
  const legs = showLegs(show);
  const travel = legs.filter((l) => l.kind === 'travel');
  const r = buildReadiness({
    show,
    flights: (show.flights || []).filter((f: any) => call('flightHasDetails', f)),
    drivers: call('showDrivers', show) || [],
    travelLegs: travel.filter((l) => !isGroundLeg(l)),
    groundLegs: travel.filter(isGroundLeg),
    stayLegs: legs.filter((l) => l.kind === 'stay'),
    checks: show.readiness,
  });
  const deadlines = upcomingDeadlines(show, (getStore() as any)?.reminders || [], Date.now());
  return (
    <Block title="Show readiness" className="is-lead">
      <div className="show-brief-progress">
        <b>{r.ready} of {r.total} ready</b>
        <span className={`show-brief-bar${r.percent === 100 ? ' is-full' : ''}`} role="progressbar" aria-label="Advancing progress" aria-valuenow={r.percent} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${r.percent}%` }} />
        </span>
      </div>
      {r.issues.length ? (
        <ul className="show-brief-issues" aria-label="Conflicts">
          {r.issues.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => openSection(show.id, i.section)}>
                <span>{i.text}</span><Icon name="chevR" size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="show-brief-areas">
        {r.areas.map((a) => <AreaRow key={a.key} show={show} area={a} canEdit={canEdit} />)}
      </ul>
      {deadlines.length ? (
        <div className="show-brief-deadlines">
          <h4>Upcoming deadlines</h4>
          {deadlines.slice(0, 3).map((d) => (
            <button type="button" key={d.id} onClick={() => (d.id.startsWith('s:') ? call('sheetShowTimelineStep', show.id, d.id.slice(2)) : openSection(show.id, 'prep'))}>
              <span>{d.label}</span><span>{deadlineWhen(d.at)}</span>
            </button>
          ))}
        </div>
      ) : null}
    </Block>
  );
}

function KeyContacts({ show }: { show: any }){
  const g = buildShowContactsGrouped(show);
  const everyone = [...g.show, ...g.drivers, ...g.hotel];
  const reachable = everyone.filter((p) => p.phone || p.whatsapp);
  const people = [...reachable, ...everyone.filter((p) => !reachable.includes(p))].slice(0, MAX_CONTACTS);
  return (
    <Block title="Key contacts" link={{ label: everyone.length > people.length ? `All ${everyone.length}` : everyone.length ? 'View' : 'Add', onClick: () => openSection(show.id, 'contacts') }}>
      {people.length ? (
        <ul className="show-brief-people">
          {people.map((p, i) => (
            <li key={`${p.kind}-${p.id || i}`} className="show-brief-row">
              <span className="show-brief-text"><b>{p.name}</b><span>{p.role}</span></span>
              {p.phone || p.whatsapp ? (
                <>
                  <button type="button" className="show-brief-act" title="Call" aria-label={`Call ${p.name}`} onClick={() => openReachSheet(p, 'call')}><Icon name="phone" size={16} /></button>
                  <button type="button" className="show-brief-act" title="Message" aria-label={`Message ${p.name}`} onClick={() => openReachSheet(p, 'message')}><Icon name="chat" size={16} /></button>
                </>
              ) : <span className="show-brief-none">No number</span>}
            </li>
          ))}
        </ul>
      ) : <p className="show-brief-empty">No contacts yet.</p>}
    </Block>
  );
}

function ImportantNotes({ show }: { show: any }){
  const a = show.advance || {};
  const notes: { text: string; section: string }[] = [
    { text: a.remarks, section: 'venue' },
    { text: a.access, section: 'venue' },
    ...(call('parseNoteItems', show.notes) || []).map((n: any) => ({ text: n.text, section: 'prep' })),
  ].map((n) => ({ ...n, text: String(n.text || '').trim() })).filter((n) => n.text);
  return (
    <Block title="Important notes" link={{ label: notes.length > MAX_NOTES ? `All ${notes.length}` : notes.length ? 'View' : 'Add', onClick: () => openSection(show.id, 'prep') }}>
      {notes.length ? (
        <ul className="show-brief-notes">
          {notes.slice(0, MAX_NOTES).map((n, i) => (
            <li key={i}><button type="button" onClick={() => openSection(show.id, n.section)}>{n.text}</button></li>
          ))}
        </ul>
      ) : <p className="show-brief-empty">No notes yet.</p>}
    </Block>
  );
}

function KeyFiles({ show }: { show: any }){
  const all = (show.attachments || []).filter(Boolean);
  /* The original itinerary first, then documents, then photos. */
  const rank = (f: any) => (f.fromItinerary ? 0 : f.kind === 'image' ? 2 : 1);
  const files = all.slice().sort((x: any, y: any) => rank(x) - rank(y)).slice(0, MAX_FILES);
  return (
    <Block title="Key files" link={{ label: all.length > files.length ? `All ${all.length}` : all.length ? 'View' : 'Add', onClick: () => openSection(show.id, 'attachments') }}>
      {files.length ? (
        <ul className="show-brief-files">
          {files.map((f: any) => (
            <li key={f.id}>
              <button type="button" onClick={() => call('openShowAttachment', show.id, f.id)}>
                <Icon name="file" size={15} /><span>{f.name || (f.fromItinerary ? 'Original itinerary' : f.kind === 'image' ? 'Photo' : 'File')}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="show-brief-empty">No files yet.</p>}
    </Block>
  );
}

export function ShowOverview({ show }: { show: any }){
  useStoreRevision();
  return (
    <div className="show-brief">
      <div className="show-brief-side">
        <Readiness show={show} />
        <KeyContacts show={show} />
        <ImportantNotes show={show} />
        <KeyFiles show={show} />
      </div>
      <div className="show-brief-timeline">
        <DayOverview show={show} steps={overviewSteps(show)} embedded />
      </div>
    </div>
  );
}
