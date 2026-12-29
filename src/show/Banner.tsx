import { call, getItineraryFullUploadByShow, getPassFileAccept, getStore } from '../api/operate.js';
import { Icon } from './ui.jsx';

export function UploadBanner({ showId }: Record<string, any>){
  const map = getItineraryFullUploadByShow() || {};
  const st = map[showId];
  if(!st) return null;

  if(st.status === 'uploading'){
    /* The Operate O spins while the details arrive; once they land the show
       refreshes quietly and this disappears. */
    return (
      <div className="itin-loading" role="status" aria-live="polite">
        <Icon name="loader" size={20} />
        <span>{call('publicItineraryMessage', st.message, 'Adding itinerary details… hotel, travel and the rest will appear on this show.') || st.message}</span>
      </div>
    );
  }
  if(st.status === 'done') return null;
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
  return { flights };
}

export function QuickLinks({ show }: Record<string, any>){
  const { flights } = showQuickContext(show);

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

  const shown = tiles.slice(0, 4);
  if(!shown.length) return null;
  return (
    <div className={`show-qa-strip cols-${shown.length}`}>
      {shown}
    </div>
  );
}
