import { call } from '../api/operate.js';

/**
 * A read-only view of the store selectors for one pass over Home's data.
 * Several widgets need the same lists, legs and tour timeline; each is worked
 * out once here and shared. Build a new one whenever the store changes: it
 * holds on to what it has read.
 */
export function readHomeOnce(sel: any, store: any){
  if(!sel) return sel;
  let events: any[] | null = null;
  let byId: Map<any, any> | null = null;
  let legs: Map<any, any[]> | null = null;
  const sortedLegs = new Map<any, any[]>();
  const timelines = new Map<any, any[]>();

  const view = Object.create(sel);
  view.events = () => (events ??= sel.events ? sel.events() : []);
  view.event = (id: any) => {
    if(!byId){
      byId = new Map();
      for(const e of store?.events || []) if(!byId.has(e.id)) byId.set(e.id, e);
    }
    return byId.get(id);
  };
  /** Same as the engine's showLegs, without scanning every record per show. */
  view.showLegs = (showId: any) => {
    if(!legs){
      legs = new Map();
      for(const e of store?.events || []){
        if(e.kind !== 'travel' && e.kind !== 'stay') continue;
        const list = legs.get(e.showId);
        if(list) list.push(e);
        else legs.set(e.showId, [e]);
      }
    }
    const own = legs.get(showId);
    if(!own) return [];
    let sorted = sortedLegs.get(showId);
    if(!sorted){
      sorted = (own.length > 1 ? call('showLegs', showId) : own) || own;
      sortedLegs.set(showId, sorted as any[]);
    }
    return sorted;
  };
  view.runTimeline = (run: any) => {
    if(!run) return [];
    let rows = timelines.get(run);
    if(!rows){
      rows = call('runTimeline', run) || [];
      timelines.set(run, rows as any[]);
    }
    return rows;
  };
  return view;
}
