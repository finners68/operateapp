import { call } from '../api/operate.js';
import { CompactAddRow, FieldTx, Icon } from './ui.jsx';

function AdvRow({ icon, label, value, extra }: Record<string, any>){
  if(!value) return null;
  return (
    <div className="info-line show-venue-row is-block">
      <div className="ic"><Icon name={icon} size={16} /></div>
      <div className="tx" style={{ width: '100%' }}>
        <div className="k">{label}</div>
        <div className="v" style={{ whiteSpace: 'pre-wrap' }}>{value}</div>
      </div>
      {extra || null}
    </div>
  );
}

function WifiAdvRow({ wifi, legacy }: Record<string, any>){
  const name = wifi?.name || '';
  const pass = wifi?.pass || '';
  if(!name && !pass && !legacy) return null;
  if(!name && !pass && legacy) return <AdvRow icon="globe" label="Wi‑Fi" value={legacy} />;
  return (
    <div className="info-line show-venue-row is-block">
      <div className="ic"><Icon name="globe" size={16} /></div>
      <div className="tx" style={{ width: '100%' }}>
        <div className="k">Wi‑Fi</div>
        <div className="v show-venue-wifi-lines">
          {name ? (
            <div className="show-venue-wifi-line">
              <span className="show-venue-wifi-k">Network</span>
              <span>{name}</span>
            </div>
          ) : null}
          {pass ? (
            <div className="show-venue-wifi-line">
              <span className="show-venue-wifi-k">Password</span>
              <span>{pass}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Mini({ title, action, children }: Record<string, any>){
  const items: any[] = [].concat(children).filter(Boolean);
  if(!items.length) return null;
  return (
    <div className="show-adv-mini">
      <div className="show-adv-mini-head">
        <span>{title}</span>
        {action || null}
      </div>
      <div className="show-venue-stack">{items}</div>
    </div>
  );
}

export default function VenueGroup({ show }: Record<string, any>){
  const addr = call('formatVenueAddress', show) || '';
  const addrDisplay = addr
    || (show.city ? [show.city, show.country].filter(Boolean).join(', ') : '');
  const mapQ = call('venueMapQuery', show) || '';
  const a = show.advance || {};
  const wifi = call('parseAdvanceWifi', a) || {};
  const navMapQ = call('advanceNavMapQuery', a) || a.navAddr || '';
  const sched = (a.schedule || []).filter((s: any) => s.time || s.label || s.title);
  const venueGroup = (
    <Mini
      title="Venue"
      action={(
        <button type="button" className="add" onClick={() => call('sheetVenueAddr', show.id)}>Edit</button>
      )}
    >
      {addrDisplay ? (
        <div className="info-line show-venue-row is-block">
          <div className="ic"><Icon name="pin" size={16} /></div>
          <FieldTx label="Address"><span>{addrDisplay}</span></FieldTx>
          {mapQ ? (
            <button type="button" className="show-venue-action" title="Open in Maps" onClick={() => call('openMaps', mapQ)}>
              <Icon name="map" size={16} />
            </button>
          ) : null}
        </div>
      ) : null}
    </Mini>
  );

  const arrivalGroup = (
    <Mini
      title="Arrival & access"
      action={(
        <button type="button" className="add" onClick={() => call('sheetAdvance', show.id, 'arrival')}>Edit</button>
      )}
    >
      <AdvRow icon="pin" label="Stage / area" value={a.stage} />
      <AdvRow
        icon="pin"
        label="Navigation / artist entrance"
        value={call('formatNavAddress', a) || a.navAddr}
        extra={navMapQ ? (
          <button type="button" className="show-venue-action" onClick={() => call('openMaps', navMapQ)}>
            <Icon name="map" size={16} />
          </button>
        ) : null}
      />
      <AdvRow icon="planeUp" label="Access / arrival" value={a.access} />
      <AdvRow icon="car" label="Parking" value={a.parking} />
      <AdvRow icon="music" label="Sound check" value={a.soundcheck} />
      <AdvRow icon="clock" label="Curfew" value={a.curfew} />
      {sched.length ? (
        <div className="info-line show-venue-row is-block" style={{ alignItems: 'flex-start' }}>
          <div className="ic"><Icon name="clock" size={16} /></div>
          <div className="tx" style={{ width: '100%' }}>
            <div className="k">Running order</div>
            <div className="ro-list">
              {sched.map((s: any, i: any) => (
                <div key={i} className="ro-row">
                  <div className="ro-lab">{s.label || s.title || ''}</div>
                  <div className="ro-time">{s.time || ''}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </Mini>
  );

  const backstageGroup = (
    <Mini
      title="Backstage"
      action={(
        <button type="button" className="add" onClick={() => call('sheetAdvance', show.id, 'backstage')}>Edit</button>
      )}
    >
      <AdvRow icon="face" label="Dressing room" value={a.dressingRoom} />
      <AdvRow icon="users" label="Guest list" value={a.guestlist} />
      <AdvRow icon="bag" label="Catering / rider" value={a.catering} />
      <WifiAdvRow wifi={wifi} legacy={a.wifi} />
      <AdvRow icon="note" label="Remarks" value={a.remarks} />
    </Mini>
  );

  const hasVenue = !!addrDisplay;
  const hasArrival = !!(a.access || a.parking || a.soundcheck || a.curfew || sched.length || a.stage || a.navAddr);
  const hasBackstage = !!(a.dressingRoom || a.guestlist || a.catering || a.wifi || wifi.name || wifi.pass || a.remarks);

  return (
    <>
      {hasVenue ? venueGroup : (
        <CompactAddRow label="Add venue address" onAdd={() => call('sheetVenueAddr', show.id)} />
      )}
      {hasArrival ? arrivalGroup : null}
      {hasBackstage ? backstageGroup : null}
      {!hasArrival && !hasBackstage ? (
        <CompactAddRow label="Add show-day details" onAdd={() => call('sheetAdvance', show.id)} />
      ) : null}
    </>
  );
}
