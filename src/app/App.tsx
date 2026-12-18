import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { HashRouter, Routes, Route, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { StoreProvider } from '../api/StoreProvider.jsx';
import { notifyStore, call, iconHtml } from '../api/operate.js';
import { subscribeChrome, getChromeSeq, authState } from '../shell/chromeState.js';
import {
  setNavigate, setAppMounted, locationToLegacy, bootstrapHashFromNav, clearNavReturn,
} from './nav.js';
import { appRoutes } from './routes.jsx';
import { animateContentChange } from './motion.js';
import { NavBar, ToastHost, LockHost, AuthHost, ShellOverlays } from '../shell/AppShell.jsx';

function LocationSync(){
  const location = useLocation();
  const navigate = useNavigate();

  useLayoutEffect(() => {
    setNavigate((to: any, opts: any = {}) => {
      if(typeof to === 'number'){
        navigate(to);
        return;
      }
      navigate(to, { replace: !!opts.replace });
    });
    return () => setNavigate(null);
  }, [navigate]);

  useLayoutEffect(() => {
    const { tab, overlay } = locationToLegacy(location.pathname);
    if(typeof window !== 'undefined'){
      if(window.store && tab) window.store.tab = tab;
      window.overlay = overlay;
      if(!overlay) clearNavReturn();
      if(typeof window.saveNavState === 'function') window.saveNavState();
      if(typeof window.setFab === 'function') window.setFab();
      if(typeof window.syncScreenChrome === 'function') window.syncScreenChrome();
      notifyStore();
    }
  }, [location.pathname, location.search, location.hash]);

  return null;
}

function readSavedScrollForPath(pathname: string){
  try{
    const ns = JSON.parse(localStorage.getItem('operate_nav') || 'null');
    if(!ns || !ns.scrollY) return null;
    const saved = String(ns.hash || '').replace(/^#/, '').trim();
    const savedPath = saved ? (saved.startsWith('/') ? saved : '/' + saved) : '/';
    const cur = pathname || '/';
    return savedPath === cur ? ns.scrollY : null;
  }catch(_){
    return null;
  }
}

function ViewOutlet(){
  const location = useLocation();
  const prevPath = useRef<string | null>(null);
  useLayoutEffect(() => {
    const view = document.getElementById('view');
    if(view) view.classList.add('quiet-paint');
    const stopMotion = animateContentChange(view);
    const screen = document.getElementById('screen');
    if(!screen) return stopMotion;
    const path = location.pathname || '/';
    const firstPaint = prevPath.current === null;
    const pathChanged = prevPath.current !== null && prevPath.current !== path;
    prevPath.current = path;
    if(pathChanged){
      screen.scrollTop = 0;
      return stopMotion;
    }
    let scrollFrame = 0;
    if(firstPaint){
      const y = readSavedScrollForPath(path);
      if(y != null){
        screen.scrollTop = y;
        scrollFrame = requestAnimationFrame(() => { screen.scrollTop = y; });
      }
    }
    return () => {
      stopMotion();
      cancelAnimationFrame(scrollFrame);
    };
  }, [location.pathname]);
  return <Outlet />;
}

function ReadyWorkspace({ children, placeholder = false }: { children: React.ReactNode; placeholder?: boolean }){
  useSyncExternalStore(subscribeChrome,getChromeSeq,() => 0);
  /* Only block the main view while cloud workspace data is loading — not during sign-in. */
  if(authState.sending){
    return placeholder ? (
      <div className="app-boot-placeholder" aria-busy="true" role="status">
        <span className="app-boot-mark" dangerouslySetInnerHTML={{ __html: iconHtml('loader', 34) }} /><b>Operate</b><span>Loading your workspace…</span>
      </div>
    ) : null;
  }
  if(call('authRequired')){
    return placeholder ? null : null;
  }
  return children;
}

function ChromePortals(){
  const nav = document.getElementById('nav');
  const toast = document.getElementById('toast');
  const lock = document.getElementById('lock');
  const auth = document.getElementById('authSheet');
  const app = document.getElementById('app');
  const view = document.getElementById('view');
  if(view && !view.dataset.reactOutlet){
    view.dataset.reactOutlet = '1';
    const bootPh = view.querySelector('.app-boot-placeholder');
    if(bootPh) bootPh.remove();
  }
  /* boot() paints a vanilla nav before React loads — clear so we don't get double tabs. */
  if(nav && !nav.dataset.reactNav){
    nav.innerHTML = '';
    nav.dataset.reactNav = '1';
  }
  if(toast && !toast.dataset.reactToast){
    toast.innerHTML = '';
    toast.dataset.reactToast = '1';
  }

  let overlaysHost = document.getElementById('react-shell-overlays');
  if(app && !overlaysHost){
    overlaysHost = document.createElement('div');
    overlaysHost.id = 'react-shell-overlays';
    overlaysHost.style.display = 'contents';
    app.appendChild(overlaysHost);
  }

  return (
    <>
      {nav ? createPortal(<ReadyWorkspace><NavBar /></ReadyWorkspace>, nav) : null}
      {toast ? createPortal(<ToastHost />, toast) : null}
      {lock ? createPortal(<LockHost />, lock) : null}
      {auth ? createPortal(<AuthHost />, auth) : null}
      {overlaysHost ? createPortal(<ShellOverlays />, overlaysHost) : null}
      {view ? createPortal(
        <ReadyWorkspace placeholder>
          <LocationSync />
          <Routes>
            <Route element={<ViewOutlet />}>
              {appRoutes.map((r: any) => (
                <Route key={r.path} path={r.path} element={r.element} />
              ))}
            </Route>
          </Routes>
        </ReadyWorkspace>,
        view
      ) : null}
    </>
  );
}

export default function App(){
  useEffect(() => {
    setAppMounted(true);
    return () => setAppMounted(false);
  }, []);

  return (
    <StoreProvider>
      <HashRouter>
        <ChromePortals />
      </HashRouter>
    </StoreProvider>
  );
}

export function prepareAppBoot(){
  bootstrapHashFromNav();
}
