/* The smaller Live tour cards, built from the home widget parts. */
import { call, getStore } from '../api/operate.js';
import { clickableProps } from '../components/clickable.js';
import { showCountdownLabel, showLocationLine, showPerformanceTitle, showSetTimeLine, showVenueLine } from '../home/upcomingShows.js';
import { DateTile, WidgetAction, WidgetActions, WidgetEmpty, WidgetHead, WidgetLink, WidgetPill, initialsOf } from '../home/widgetKit.jsx';
import { Icon, isOpen, setFold } from '../show/ui.jsx';

const MAX_PEOPLE = 4;

function ShowTrail({ show, isNext }: { show: any; isNext: boolean }){
  if(show.setDone) return <WidgetPill tone="green"><Icon name="check" size={11} /> Done</WidgetPill>;
  if(show.status === 'hold') return <WidgetPill tone="orange">Tentative</WidgetPill>;
  if(isNext) return <WidgetPill tone="accent">Next</WidgetPill>;
  const label = showCountdownLabel(show);
  return label ? <span className="wg-show-row-cd">{label}</span> : null;
}

export function TourShows({ run, nextShow }: { run: any; nextShow: any }){
  return (
    <section className="card tour-card">
      <div className="wg">
        <WidgetHead icon="music" label="Shows on this tour" meta={<span className="wg-today-count">{run.shows.length}</span>} />
        <div className="wg-shows">
          {run.shows.map((e: any) => (
            <div {...clickableProps} key={e.id} className="wg-show-row" onClick={() => call('openView', 'event', e.id)}>
              <DateTile ymd={e.date} size="sm" />
              <div className="wg-show-row-body">
                <b>{showPerformanceTitle(e)}</b>
                <span>{[showVenueLine(e), showLocationLine(e), showSetTimeLine(e)].filter(Boolean).join(' · ')}</span>
              </div>
              <div className="wg-show-row-trail"><ShowTrail show={e} isNext={nextShow?.id === e.id} /></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** People for the show you are on; "All" opens everyone on the tour. */
export function TourContacts({ run, show }: { run: any; show: any }){
  const reachable = (list: any) => {
    const seen = new Set();
    return (list || []).filter((c: any) => {
      const id = c.phone || c.whatsapp;
      if(!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };
  const everyone = reachable(call('tourContacts', run));
  const here = show ? reachable(call('tourContacts', { ...run, shows: [show] })) : [];
  const people = (here.length ? here : everyone).slice(0, MAX_PEOPLE);
  const roleOf = (c: any) => (c.category === 'driver' ? `Driver · ${c.sub}` : c.category === 'hotel' ? c.label : `${c.label} · ${c.show}`);

  return (
    <section className="card tour-card">
      <div className="wg">
        <WidgetHead
          icon="users"
          label="Key contacts"
          meta={everyone.length ? <span className="wg-today-count">{everyone.length}</span> : null}
          action={everyone.length ? <WidgetLink onClick={() => call('openTourContacts', run.key)}>All</WidgetLink> : null}
        />
        {people.length ? (
          <div className="wg-people">
            {people.map((c: any) => {
              const name = c.name || c.label;
              return (
                <div key={c.phone || c.whatsapp} className="wg-person tour-person">
                  <span className="wg-avatar" aria-hidden>{initialsOf(name)}</span>
                  <span className="wg-person-body"><b>{name}</b><span>{roleOf(c)}</span></span>
                  <span className="wg-person-acts">
                    {c.phone ? (
                      <button type="button" className="wg-icon-btn" aria-label={`Call ${name}`} onClick={() => call('callNumber', c.phone)}><Icon name="phone" size={15} /></button>
                    ) : null}
                    <button type="button" className="wg-icon-btn" aria-label={`Message ${name}`} onClick={() => call('whatsapp', c.whatsapp || c.phone)}><Icon name="chat" size={15} /></button>
                  </span>
                </div>
              );
            })}
          </div>
        ) : <WidgetEmpty icon="users" title="No contacts yet" sub="Liaisons, drivers and hotels with a phone number appear here." />}
      </div>
    </section>
  );
}

export function TourPacking({ foldId }: { foldId: string }){
  const items = (getStore() as any)?.packing || [];
  const open = isOpen(foldId, false);
  const done = items.filter((i: any) => i.done).length;
  return (
    <section className="card tour-card">
      <div className="wg">
        <WidgetHead
          icon="checkList"
          label="Packing"
          meta={<span className="wg-today-count">{done} of {items.length} packed</span>}
          action={<WidgetLink onClick={() => setFold(foldId, !open)}>{open ? 'Hide' : 'Show'}</WidgetLink>}
        />
        <div className="progress"><i style={{ width: `${items.length ? Math.round(done / items.length * 100) : 0}%` }} /></div>
        {open ? (
          <>
            <div className="wg-tasks">
              {items.map((i: any) => (
                <div key={i.id} className={`wg-task tour-pack${i.done ? ' is-done' : ''}`}>
                  <button type="button" className="wg-check" role="checkbox" aria-checked={!!i.done} aria-label={i.label} onClick={() => call('togglePack', i.id)}>
                    <Icon name="check" size={14} />
                  </button>
                  <b>{i.label}</b>
                  <button type="button" className="wg-icon-btn" aria-label={`Remove ${i.label}`} onClick={() => call('delPack', i.id)}><Icon name="x" size={14} /></button>
                </div>
              ))}
            </div>
            <WidgetActions><WidgetAction icon="plus" onClick={() => call('addPackPrompt')}>Add item</WidgetAction></WidgetActions>
          </>
        ) : null}
      </div>
    </section>
  );
}
