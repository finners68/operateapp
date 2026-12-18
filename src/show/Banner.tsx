import { useEffect, useState } from 'react';
import { call, getItineraryFullUploadByShow, getPassFileAccept, getStore } from '../api/operate.js';
import { Icon } from './ui.jsx';

/* Progress for an itinerary upload, from when it started. Eases towards 92%
   and only reaches 100% when the details have actually landed (status done). */
function uploadProgress(st: any, now: number){
  if(st.status === 'done') return 1;
  const elapsed = Math.max(0, now - (st.startedAt || now));
  return Math.min(0.92, 0.06 + 0.86 * (1 - Math.exp(-elapsed / 35000)));
}

/* Thin bar across the top of the screen while an itinerary fills this show. */
function UploadProgressBar({ st }: Record<string, any>){
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState(false);
  const done = st.status === 'done';
  useEffect(() => {
    if(done){
      setHidden(false);
      const t = setTimeout(() => setHidden(true), 900);
      return () => clearTimeout(t);
    }
    const t = setInterval(() => setNow(Date.now()), 400);
    return () => clearInterval(t);
  }, [done]);
  if(hidden) return null;
  const pct = Math.round(uploadProgress(st, now) * 1000) / 10;
  return (
    <div
      className={`itin-progress${done ? ' is-done' : ''}`}
      role="progressbar"
      aria-label="Adding itinerary details"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
    >
      <div className="itin-progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function UploadBanner({ showId }: Record<string, any>){
  const map = getItineraryFullUploadByShow() || {};
  const st = map[showId];
  if(!st) return null;

  if(st.status === 'uploading' || st.status === 'done'){
    /* Same tree for both states, so the bar animates from where it is to 100%. */
    return (
      <>
        <UploadProgressBar st={st} />
        {st.status === 'uploading' ? (
          <div className="hint" style={{ textAlign: 'left', margin: '0 0 14px', padding: '12px 14px', borderRadius: 11, background: 'var(--accent-soft)', color: 'var(--text-1)', fontWeight: 500 }}>
            {call('publicItineraryMessage', st.message, 'Adding itinerary details… hotel, travel and the rest will appear on this show.') || st.message}
          </div>
        ) : null}
      </>
    );
  }
  if(st.status === 'error'){
    return (
      <div className="hint" style={{ textAlign: 'left', margin: '0 0 14px', padding: '12px 14px', borderRadius: 11, background: 'rgba(239,68,68,.12)', color: 'var(--text-1)', fontWeight: 500 }}>
        {call('publicItineraryMessage', st.message, 'Couldn’t finish itinerary upload.') || 'Couldn’t finish itinerary upload.'}
        <button type="button" className="link-btn" style={{ display: 'inline', marginLeft: 8 }} onClick={() => call('retryItineraryFullUpload', showId)}>
          Retry
        </button>
      </div>
    );
  }
  return null;
}

function ActTile({ icon, color, label, onClick, className }: Record<string, any>){
  return (
    <button type="button" className={`show-qa-chip${className ? ` ${className}` : ''}`} onClick={onClick}>
      <div className="ic" style={{ background: `${color}22`, color }}><Icon name={icon} size={16} /></div>
      <span>{label}</span>
    </button>
  );
}

function ActFileTile({ icon, color, label, itemId }: Record<string, any>){
  return (
    <label className="show-qa-chip">
      <div className="ic" style={{ background: `${color}22`, color }}><Icon name={icon} size={16} /></div>
      <span>{label}</span>
      <input
        type="file"
        accept={getPassFileAccept() || 'image/*,application/pdf'}
        style={{ display: 'none' }}
        onChange={(e: any) => call('uploadItemPass', itemId, e.target)}
      />
    </label>
  );
}

function showQuickContext(show: any){
  const store = getStore();
  const items = (store?.events || []).filter((x: any) => x.showId === show.id);
  const flights = items.filter((x: any) => x.kind === 'travel' && (x.icon || 'plane') === 'plane');
  const hotelItem = items.find((x: any) => x.kind === 'stay');
  const driverLegItems = items.filter((x: any) => x.kind === 'travel' && call('isDriverItem', x));
  const safe = (name: any, ...args: any[]) => {
    try { return call(name, ...args); }
    catch(err){ console.error(name, err); return ''; }
  };
  const venueQ = safe('venueMapQuery', show)
    || safe('formatVenueAddress', show)
    || [show.city, show.country].filter(Boolean).join(', ');
  return { flights, hotelItem, driverLegItems, safe, venueQ };
}

export function QuickLinks({ show }: Record<string, any>){
  const { flights, hotelItem, driverLegItems, safe, venueQ } = showQuickContext(show);
  void venueQ;

  const tiles: any[] = [];

  if(flights.length){
    const withPass = flights.find((f: any) => f.passes && f.passes.length);
    if(withPass){
      tiles.push(
        <ActTile key="board" icon="ticket" color="var(--show-color, var(--accent-2))" label="Boarding" onClick={() => call('viewItemPass', withPass.id)} />
      );
    } else {
      tiles.push(
        <ActFileTile key="board" icon="ticket" color="var(--show-color, var(--accent-2))" label="Boarding" itemId={flights[0].id} />
      );
    }
  }

  if(hotelItem || show.hotel){
    const q = show.hotel
      ? safe('hotelMapQuery', show)
      : `${String(hotelItem?.place || hotelItem?.title || '').replace(/^hotel\s*[-–:]?\s*/i, '').trim()} ${show.city || ''}`.trim();
    tiles.push(
      <ActTile key="hotel" icon="bed" color="var(--orange)" label="Hotel" onClick={() => call('openMaps', q)} />
    );
  }

  const shown = tiles.slice(0, 4);
  if(!shown.length) return null;
  return (
    <div className={`show-qa-strip cols-${shown.length}`}>
      {shown}
    </div>
  );
}
