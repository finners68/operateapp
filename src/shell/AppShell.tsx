import { useSyncExternalStore, useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { activeNavTab, call, enhanceDateTimeFields, getOverlay, getStore, getTabs, subscribeStore } from '../api/operate.js';
import { isVenueSide } from '../venue/side.js';
import { AccountSetup } from './AccountSetup.jsx';
import { AccountAuthForm } from './AccountAuthForm.jsx';
import { Icon } from '../show/ui.jsx';
import {
  subscribeChrome, getChromeSeq,
  sheetState, toastState, lockState, authState, viewerState,
} from './chromeState.js';
import { resolveSheetBody } from '../sheets/registry.jsx';
import { OperateSidebarNav } from './OperateSidebarNav.jsx';
import { OrgNavTrigger } from './OrgNav.jsx';
import { buildDesktopSidebarItems, SIDEBAR_FOOTER } from './navDesktopItems.js';
import { CONTENT_MOTION } from '../app/motion.js';

function useStoreTick(){
  return useSyncExternalStore(
    subscribeStore,
    () => getStore()?._seq || 0,
    () => 0
  );
}

function useChromeTick(){
  return useSyncExternalStore(subscribeChrome, getChromeSeq, () => 0);
}

function activeTab(){
  return activeNavTab();
}

function readSidebarCollapsed(){
  if(typeof window === 'undefined') return false;
  const w = window as Window & { isSidebarCollapsed?: () => boolean };
  if(typeof w.isSidebarCollapsed === 'function') return w.isSidebarCollapsed();
  try{
    const v = localStorage.getItem('operate_sidebar_hidden');
    if(v === null) return true;
    return v === '1';
  }catch{
    return true;
  }
}

function useSidebarCollapsed(){
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('operate-sidebar', cb);
      return () => window.removeEventListener('operate-sidebar', cb);
    },
    readSidebarCollapsed,
    () => true
  );
}

function useMinWidth(px: number){
  return useSyncExternalStore(
    (cb) => {
      if(typeof window === 'undefined' || typeof matchMedia !== 'function') return () => {};
      const mq = matchMedia(`(min-width: ${px}px)`);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => (typeof window !== 'undefined' && typeof matchMedia === 'function'
      ? matchMedia(`(min-width: ${px}px)`).matches
      : false),
    () => false,
  );
}

export function NavBar(){
  useStoreTick();
  const collapsed = useSidebarCollapsed();
  const desktopNav = useMinWidth(900);
  const tabs = getTabs() || [];
  /* Search covers artist-side data only, so the venue side hides it for now. */
  const venueSide = isVenueSide();
  const active = activeTab();
  const overlayType = getOverlay()?.type;
  const store = getStore();
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const onOrgMenuOpenChange = useCallback((open: boolean) => setOrgMenuOpen(open), []);
  const dismissOrgMenu = useCallback(() => setOrgMenuOpen(false), []);
  const orgNavProps = {
    currentId: String(store?.organisationId || ''),
    viewKey: (store?.viewOrgIds || []).join('|'),
    onMenuOpenChange: onOrgMenuOpenChange,
  };
  const activeNavId = orgMenuOpen ? 'orgView'
    : overlayType === 'settings' ? 'settings'
    : overlayType === 'search' ? 'search'
    : active;

  if(desktopNav){
    return (
      <OperateSidebarNav
        items={buildDesktopSidebarItems(tabs)}
        footer={venueSide ? SIDEBAR_FOOTER.filter((f) => f.id !== 'search') : SIDEBAR_FOOTER}
        activeId={activeNavId}
        collapsed={collapsed}
        onCollapsedChange={(c) => {
          dismissOrgMenu();
          call('toggleSidebar', c);
        }}
        onNavigate={(id) => {
          if(id === 'orgView') return;
          dismissOrgMenu();
          if(id === 'settings') call('openView', 'settings');
          else if(id === 'search') call('openSearch');
          else call('go', id);
        }}
        footerBetween={(bind) => (
          <OrgNavTrigger
            {...orgNavProps}
            variant="sidebar"
            bindRow={bind({ id: 'orgView', label: 'View', icon: 'users' })}
          />
        )}
      />
    );
  }

  const utilActiveSearch = overlayType === 'search';
  const utilActiveSettings = overlayType === 'settings';

  return (
    <>
      <div className="nav-tabs">
      <div className="nav-brand nav-brand-stack">
        <span className="nav-brand-mark" aria-hidden="true">
          <img src="icons/icon-192.png" width="26" height="26" alt="" decoding="async" />
        </span>
        <button
          type="button"
          className="nav-collapse nav-collapse-inline nav-sidebar-toggle"
          onClick={() => call('toggleSidebar', collapsed ? false : true)}
          title={collapsed ? 'Show names' : 'Icons only'}
          aria-label={collapsed ? 'Show names' : 'Icons only'}
        >
          <Icon name={collapsed ? 'chevR' : 'chevL'} size={14} />
        </button>
        <span className="nav-brand-name">Operate</span>
      </div>
      {tabs.map((t: any) => (
        <button
          key={t.id}
          type="button"
          className={`nav-item ${active === t.id ? 'active' : ''}`}
          title={t.hint || ''}
          onPointerDown={(e) => { if(e.button === 0) { dismissOrgMenu(); call('go', t.id); } }}
        >
          <span className="ic"><Icon name={t.icon} size={22} /></span>
          <span className="nav-item-label">{t.label}</span>
        </button>
      ))}
      </div>
      <div className="nav-foot">
        <div className="nav-foot-util" role="group" aria-label={venueSide ? 'Organisation view and settings' : 'Search, organisation view, and settings'}>
          {venueSide ? null : <button
            type="button"
            className={`nav-item${utilActiveSearch ? ' active' : ''}`}
            title="Search"
            onPointerDown={(e) => { if(e.button === 0) { dismissOrgMenu(); call('openSearch'); } }}
          >
            <span className="ic"><Icon name="search" size={22} /></span>
            <span className="nav-item-label">Search</span>
          </button>}
          <OrgNavTrigger {...orgNavProps} variant="bar" />
          <button
            type="button"
            className={`nav-item${utilActiveSettings ? ' active' : ''}`}
            title="Settings"
            onPointerDown={(e) => { if(e.button === 0) { dismissOrgMenu(); call('openView', 'settings'); } }}
          >
            <span className="ic"><Icon name="settings" size={22} /></span>
            <span className="nav-item-label">Settings</span>
          </button>
        </div>
      </div>
    </>
  );
}

export function ToastHost(){
  useChromeTick();
  const t = toastState;
  useEffect(() => {
    const el = document.getElementById('toast');
    if(!el) return;
    el.classList.toggle('on', !!t.on);
  }, [t.on, t.msg]);

  if(!t.msg) return null;
  return (
    <>
      <span className="tic"><Icon name={t.icon || 'check'} size={18} /></span>
      {t.msg}
    </>
  );
}

export function SheetHost(){
  useChromeTick();
  const sheet = sheetState;
  const sheetRef = useRef<any>(null);
  const [shown, setShown] = useState(false);
  const app = typeof document !== 'undefined' ? document.getElementById('app') : null;

  useEffect(() => {
    const scrim = document.getElementById('scrim');
    const appEl = document.getElementById('app');
    if(!sheet || !sheet.open){
      if(scrim){ scrim.classList.remove('on'); scrim.onclick = null; }
      if(appEl && !sheet) appEl.classList.remove('sheet-open');
      setShown(false);
      return;
    }
    if(scrim){
      scrim.classList.add('on');
      scrim.onclick = (sheet.opts && sheet.opts.scrimClose === false)
        ? null
        : () => call('closeSheet');
    }
    if(appEl) appEl.classList.add('sheet-open');
    if(sheet.closing){
      setShown(false);
      return;
    }
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
    return () => cancelAnimationFrame(id);
  }, [sheet, sheet?.open, sheet?.key, sheet?.closing]);

  useEffect(() => {
    const bump = () => {
      if(sheet?.open && !sheet.closing) setShown(true);
    };
    const onVis = () => { if(!document.hidden) bump(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', bump);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pageshow', bump);
    };
  }, [sheet?.open, sheet?.closing]);

  useEffect(() => {
    if(!sheet?.open || !sheetRef.current) return;
    if(typeof window !== 'undefined') window.sheetEl = sheetRef.current;
    const enhance = enhanceDateTimeFields;
    if(typeof enhance === 'function') enhance(sheetRef.current);
    const actionBtn = sheetRef.current.querySelector('#sheet-action');
    const opts = sheet.opts || {};
    if(actionBtn && typeof opts.action === 'string' && opts.action){
      actionBtn.setAttribute('onclick', opts.action);
    }
  }, [sheet?.key, sheet?.open, sheet?.bodyHTML, sheet?.bodyKind, sheet?.bodyProps, sheet?.opts]);

  /* Move focus into each newly opened sheet (its title, so phones don't pop the
     keyboard). The engine gives focus back to the opener on close. */
  useEffect(() => {
    const el = sheetRef.current;
    if(!sheet?.open || !el) return;
    if(el.contains(document.activeElement)) return;
    const title = el.querySelector('.sheet-title') as HTMLElement | null;
    try{ title?.focus({ preventScroll: true }); }catch(_){}
  }, [sheet?.key, sheet?.open]);

  if(!sheet || !sheet.open || !app) return null;

  const opts = sheet.opts || {};
  const full = !!opts.full;
  const reactBody = sheet.bodyKind ? resolveSheetBody(sheet.bodyKind, sheet.bodyProps || {}) : null;

  return createPortal(
    <div ref={sheetRef} className={`sheet${full ? ' full' : ''}${shown && !sheet.closing ? ' on' : ''}`} role="dialog" aria-modal="true" aria-label={sheet.title || undefined}
      data-close-handler={opts.closeHandler || undefined}
      data-close-arg={opts.closeHandler && opts.closeArg != null ? String(opts.closeArg) : undefined}
      data-dismiss={opts.scrimClose === false && !opts.closeHandler ? 'locked' : undefined}>
      {full ? (
        <div className="sheet-head sheet-full-head show-cta-head bordered">
          <button type="button" className="link-btn plain" onClick={() => call('closeSheet')}>Cancel</button>
          <div className="sheet-title" tabIndex={-1}>{sheet.title}</div>
          <button
            type="button"
            className="link-btn"
            id="sheet-action"
            style={opts.action ? undefined : { visibility: 'hidden' }}
          >
            {opts.actionLabel || 'Save'}
          </button>
        </div>
      ) : (
        <div className="sheet-top show-cta-head">
          <div className="grabber" />
          <div className="sheet-head">
            <div className="sheet-title" tabIndex={-1}>{sheet.title}</div>
            <button type="button" className="header-btn" aria-label="Close" style={{ width: 32, height: 32 }} onClick={() => {
              if(opts.closeHandler) call(opts.closeHandler, opts.closeArg);
              else call('closeSheet');
            }}>
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>
      )}
      <div className="sheet-body">
        {reactBody || (
          <div dangerouslySetInnerHTML={{ __html: sheet.bodyHTML || '' }} />
        )}
      </div>
    </div>,
    app
  );
}

export function LockHost(){
  useChromeTick();
  const L = lockState;

  useEffect(() => {
    const el = document.getElementById('lock');
    if(!el) return;
    el.classList.toggle('on', !!L.open);
  }, [L.open]);

  if(!L.open) return null;

  return (
    <>
      <div className="lock-logo">
        <svg width="42" height="42" viewBox="0 0 1024 1024" fill="none" stroke="#fff" strokeLinecap="round">
          <circle cx="512" cy="512" r="232" strokeWidth="72" />
          <path d="M 446 512 L 578 512" strokeWidth="46" />
        </svg>
      </div>
      <div className="lock-title">{L.title}</div>
      <div className="lock-sub">{L.sub}</div>
      <div className={`pin-dots${L.err ? ' err' : ''}`} id="pin-dots">
        {[0, 1, 2, 3].map((i: any) => <i key={i} className={i < L.pinLen ? 'f' : ''} />)}
      </div>
      <div className="pad">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n: any) => (
          <button key={n} type="button" className="key" onClick={() => call('pinKey', String(n))}>{n}</button>
        ))}
        <div className="key blank" />
        <button type="button" className="key" onClick={() => call('pinKey', '0')}>0</button>
        <button type="button" className="key act" onClick={() => call('pinDel')}>⌫</button>
      </div>
      {L.bio ? (
        <button type="button" className="lock-bio" onClick={() => call('biometricUnlock')}>
          <Icon name="face" size={18} /> Unlock with Face ID
        </button>
      ) : null}
    </>
  );
}

export function AuthHost(){
  useChromeTick();
  const A = authState;
  const [visible, setVisible] = useState(A.open);

  useEffect(() => {
    if(A.open){ setVisible(true); return; }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setVisible(false), reducedMotion ? 0 : CONTENT_MOTION.duration);
    return () => window.clearTimeout(timer);
  }, [A.open]);

  useEffect(() => {
    const el = document.getElementById('authSheet');
    const app = document.getElementById('app');
    if(el){
      el.classList.toggle('on', A.open);
      el.classList.toggle('leaving', visible && !A.open);
    }
    if(app){
      app.classList.toggle('auth-locked', A.open);
      app.inert = A.open;
    }
  }, [A.open, visible]);

  if(!visible && !A.open) return null;
  return (
    <main className="auth-page" aria-label="Operate account">
      <div className="auth-logo"><img src="icons/icon-192.png" width="28" height="28" alt="" /> <span>Operate</span></div>
      <div className="auth-page-content">
        {A.msg && <p role={A.msgKind === 'err' ? 'alert' : 'status'} className={`auth-msg ${A.msgKind}`}>{A.msg}</p>}
        {A.mode === 'setup' ? <AccountSetup /> : <AccountAuthForm key={A.mode} allowedEmail={A.email} initialMode={A.mode} loading={A.sending} page />}
      </div>
    </main>
  );
}

export function ViewerHost(){
  useChromeTick();
  const V = viewerState;
  useEffect(() => {
    const el = document.getElementById('viewer');
    if(!el) return;
    el.classList.toggle('on', !!V.open);
  }, [V.open]);

  const host = typeof document !== 'undefined' ? document.getElementById('viewer') : null;
  if(!host || !V.open) return null;

  return createPortal(
    <>
      <button type="button" className="close" onClick={() => call('closeViewer')}>✕</button>
      <img id="viewer-img" src={V.src || ''} alt="" />
    </>,
    host
  );
}

export function ShellOverlays(){
  return (
    <>
      <SheetHost />
      <ViewerHost />
    </>
  );
}
