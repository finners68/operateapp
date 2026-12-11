import { useEffect, useState } from 'react';
import { call, getStore, subscribeStore } from '../../api/operate.js';
import { writeSavedOrgView } from '../../shell/orgViewStorage.js';

type OrgChoice = { id: string; name: string };

function selectionFromStore(orgs: OrgChoice[]){
  const store = getStore();
  const allowed = new Set(orgs.map((o) => o.id));
  const fromStore = (store?.viewOrgIds || []).map(String).filter((id) => allowed.has(id));
  if(fromStore.length) return fromStore;
  const current = String(store?.organisationId || '');
  if(current && allowed.has(current)) return [current];
  return orgs.length ? [orgs[0].id] : [];
}

export function OrgViewSheet(){
  const [orgs, setOrgs] = useState<OrgChoice[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = ((await call('listOrganisationsForUser')) || []) as OrgChoice[];
      if(cancelled) return;
      setOrgs(list);
      setSelected(selectionFromStore(list));
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    return subscribeStore(() => {
      setOrgs((prev) => {
        if(!prev.length) return prev;
        setSelected(selectionFromStore(prev));
        return prev;
      });
    });
  }, []);

  const allOn = orgs.length > 0 && selected.length === orgs.length;
  const multi = selected.length > 1;

  async function apply(next: string[]){
    const ids = next.length ? next : selected.slice(0, 1);
    setSelected(ids);
    writeSavedOrgView(ids);
    setBusy(true);
    try{
      await call('applyDashboardOrganisations', ids);
    }catch(err){
      const previous = selectionFromStore(orgs);
      setSelected(previous);
      writeSavedOrgView(previous);
      call('toast', err instanceof Error ? err.message : 'Could not switch organisation.', 'x');
    }finally{
      setBusy(false);
    }
  }

  function toggle(id: string){
    if(selected.includes(id)){
      if(selected.length === 1) return;
      apply(selected.filter((item) => item !== id));
      return;
    }
    apply(selected.concat(id));
  }

  if(!orgs.length){
    return <p className="hint" style={{ textAlign: 'left', padding: '2px 2px 0' }}>Loading organisations…</p>;
  }

  return (
    <>
      <p className="hint" style={{ textAlign: 'left', padding: '2px 2px 14px', margin: 0, lineHeight: 1.45 }}>
        Choose which organisations appear across Home, Calendar, Shows, and the rest of the app.
        {multi ? ' Pick one organisation when you want to edit.' : ''}
      </p>
      <div className="chips" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          className={`chip cta-filter-chip${allOn ? ' on' : ''}`}
          disabled={busy}
          onClick={() => apply(orgs.map((org) => org.id))}
        >
          All
        </button>
        {orgs.map((org) => (
          <button
            key={org.id}
            type="button"
            className={`chip cta-filter-chip${selected.includes(org.id) ? ' on' : ''}`}
            disabled={busy}
            onClick={() => toggle(org.id)}
          >
            {org.name}
          </button>
        ))}
      </div>
      {busy ? (
        <p className="hint" style={{ textAlign: 'left', padding: '12px 2px 0', margin: 0 }}>Updating your view…</p>
      ) : null}
    </>
  );
}
