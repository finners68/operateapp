import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { OrgViewListDropdown } from '../components/org-view-list-dropdown.jsx';
import { call, getStore, subscribeStore } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import { readSavedOrgView, readSavedOrgViewRaw, shortOrgName, writeSavedOrgView } from './orgViewStorage.js';

type OrgChoice = { id: string; name: string };

function sameOrgIds(a: string[], b: string[]){
  if(a.length !== b.length) return false;
  const have = new Set(b);
  return a.every((id) => have.has(id));
}

function viewSummary(orgs: OrgChoice[], selected: string[]){
  if(!orgs.length || selected.length === orgs.length) return 'All organisations';
  if(selected.length === 1){
    const one = orgs.find((o) => o.id === selected[0]);
    return one?.name || 'One organisation';
  }
  const names = orgs.filter((o) => selected.includes(o.id)).map((o) => shortOrgName(o.name));
  return names.join(', ');
}

export function OrgNavTrigger({
  currentId,
  viewKey,
  variant,
  bindRow,
  onMenuOpenChange,
}: {
  currentId: string;
  viewKey: string;
  variant: 'sidebar' | 'bar';
  bindRow?: Record<string, unknown>;
  onMenuOpenChange?: (open: boolean) => void;
}){
  const savedOnLoad = useState(() => readSavedOrgViewRaw())[0];
  const [orgs, setOrgs] = useState<OrgChoice[]>([]);
  const [selected, setSelected] = useState<string[]>(savedOnLoad);
  const selectedRef = useRef<string[]>(savedOnLoad);
  const inflight = useRef(0);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  const commitSelected = (ids: string[]) => {
    selectedRef.current = ids;
    setSelected(ids);
  };

  const setMenuOpen = (next: boolean) => {
    setOpen(next);
    onMenuOpenChange?.(next);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = ((await call('listOrganisationsForUser')) || []) as OrgChoice[];
      if(cancelled) return;
      setOrgs(list);
      const ids = list.map((org) => org.id);
      const saved = readSavedOrgView(ids);
      const openId = currentId && ids.includes(currentId) ? [currentId] : [];
      const initial = saved.length ? saved : (openId.length ? openId : ids.slice(0, 1));
      commitSelected(initial);
      setReady(true);
      if(list.length < 2) return;
      if(initial.length > 1 || (initial.length === 1 && initial[0] !== currentId)){
        await call('applyDashboardOrganisations', initial);
      }else if(initial.length === 1){
        writeSavedOrgView(initial);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if(!ready || !viewKey || inflight.current) return;
    const ids = viewKey.split('|').filter(Boolean);
    if(!ids.length) return;
    if(sameOrgIds(selectedRef.current, ids)) return;
    commitSelected(ids);
  }, [viewKey, ready]);

  useEffect(() => subscribeStore(() => {
    if(inflight.current) return;
    const store = getStore();
    const ids = (store?.viewOrgIds || []).map(String).filter(Boolean);
    if(!ids.length) return;
    if(sameOrgIds(selectedRef.current, ids)) return;
    commitSelected(ids);
  }), []);

  useEffect(() => () => { onMenuOpenChange?.(false); }, []);

  const showInNav = orgs.length >= 2 || (!ready && savedOnLoad.length >= 2);
  if(!showInNav) return null;

  const summary = viewSummary(orgs, selected);

  async function apply(next: string[]){
    const ids = next.length ? next : selectedRef.current.slice(0, 1);
    commitSelected(ids);
    writeSavedOrgView(ids);
    inflight.current += 1;
    try{
      await call('applyDashboardOrganisations', ids);
    }catch(err){
      const previous = (getStore()?.viewOrgIds || [currentId]).filter(Boolean);
      commitSelected(previous);
      writeSavedOrgView(previous);
      call('toast', err instanceof Error ? err.message : 'Could not switch organisation.', 'x');
    }finally{
      inflight.current = Math.max(0, inflight.current - 1);
      if(!inflight.current){
        const live = (getStore()?.viewOrgIds || []).map(String).filter(Boolean);
        if(live.length && !sameOrgIds(selectedRef.current, live)) commitSelected(live);
      }
    }
  }

  function toggleOrg(id: string){
    const cur = selectedRef.current;
    if(cur.includes(id)){
      if(cur.length === 1) return;
      void apply(cur.filter((item) => item !== id));
      return;
    }
    void apply(cur.concat(id));
    call('haptic');
  }

  const onViewTrigger = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if(e.button !== 0) return;
    e.stopPropagation();
    setOpen((was) => {
      const next = !was;
      onMenuOpenChange?.(next);
      if(next) call('haptic');
      return next;
    });
  };

  const menu = (
    <OrgViewListDropdown
      open={open}
      anchor={btnRef.current}
      orgs={orgs}
      selected={selected}
      onToggle={toggleOrg}
      onClose={() => setMenuOpen(false)}
    />
  );

  if(variant === 'bar'){
    return (
      <>
        <button
          ref={btnRef}
          type="button"
          className={`nav-item nav-org-trigger${open ? ' active' : ''}`}
          title={summary}
          aria-label={`Organisation view: ${summary}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          onPointerDown={onViewTrigger}
        >
          <span className="ic"><Icon name="users" size={22} /></span>
          <span className="nav-item-label">View</span>
        </button>
        {menu}
      </>
    );
  }

  const rowBind = bindRow || {};

  return (
    <>
      <li className="fd-asn-li nav-org-li">
        <button
          ref={btnRef}
          type="button"
          className="fd-asn-row"
          {...rowBind}
          title={summary}
          aria-label={`Organisation view: ${summary}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          onPointerDown={onViewTrigger}
        >
          <span className="fd-asn-ico-wrap"><Icon name="users" size={22} /></span>
          <span className="fd-asn-label">View</span>
        </button>
      </li>
      {menu}
    </>
  );
}
