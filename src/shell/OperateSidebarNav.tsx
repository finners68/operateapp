import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Icon } from '../show/ui.jsx';
import type { SidebarNavItem } from './navDesktopItems.js';
import './operateSidebarNav.css';

export type OperateSidebarNavProps = {
  items: SidebarNavItem[];
  footer?: SidebarNavItem[];
  activeId: string;
  onNavigate: (id: string) => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  className?: string;
};

const Chevron = ({ cls = '' }: { cls?: string }) => (
  <svg className={cls} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function OperateSidebarNav({
  items,
  footer = [],
  activeId,
  onNavigate,
  collapsed,
  onCollapsedChange,
  className,
}: OperateSidebarNavProps) {
  const uid = useId();
  const rail = collapsed;
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    const o: Record<string, boolean> = {};
    items.forEach((i) => {
      if(i.children?.some((c) => c.id === activeId)) o[i.id] = true;
    });
    return o;
  });
  const [tip, setTip] = useState<{ label: string; y: number; badge?: string | number } | null>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const indRef = useRef<HTMLSpanElement>(null);
  const asideRef = useRef<HTMLElement>(null);

  const parentOf = useCallback(
    (id: string) => items.find((i) => i.children?.some((c) => c.id === id)),
    [items],
  );

  const place = useCallback(() => {
    const nav = navRef.current;
    const ind = indRef.current;
    if(!nav || !ind) return;
    if(rail){
      ind.style.opacity = '0';
      return;
    }
    const par = parentOf(activeId);
    const targetId = par && (!open[par.id] || rail) ? par.id : activeId;
    const el = nav.querySelector<HTMLElement>(`[data-id="${targetId}"]`);
    if(!el){
      ind.style.opacity = '0';
      return;
    }
    const n = nav.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    ind.style.opacity = '1';
    ind.style.transform = `translateY(${r.top - n.top + nav.scrollTop}px)`;
    ind.style.height = `${r.height}px`;
    if(par && targetId === activeId) ind.dataset.child = '';
    else delete ind.dataset.child;
  }, [activeId, open, rail, parentOf]);

  useLayoutEffect(() => {
    place();
    let raf = 0;
    const t0 = performance.now();
    const loop = () => {
      place();
      if(performance.now() - t0 < 460) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const ro = new ResizeObserver(place);
    if(navRef.current) ro.observe(navRef.current);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [place]);

  const go = (id: string) => {
    onNavigate(id);
    setTip(null);
  };

  const toggleRail = () => {
    onCollapsedChange(!rail);
    setTip(null);
  };

  useEffect(() => {
    items.forEach((i) => {
      if(i.children?.some((c) => c.id === activeId)){
        setOpen((o) => ({ ...o, [i.id]: true }));
      }
    });
  }, [activeId, items]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if(e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
      if(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if(!matchMedia('(min-width: 900px)').matches) return;
      onCollapsedChange(!rail);
      setTip(null);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onCollapsedChange, rail]);

  const onNavKey = (e: ReactKeyboardEvent<HTMLElement>) => {
    const root = asideRef.current;
    if(!root) return;
    const list = Array.from(root.querySelectorAll<HTMLElement>('[data-nav]')).filter(
      (el) => el.offsetParent !== null && !el.closest('[inert]'),
    );
    const cur = document.activeElement as HTMLElement;
    const i = list.indexOf(cur);
    if(i < 0) return;
    const id = cur.dataset.id ?? '';
    const group = items.find((x) => x.id === id && x.children);
    if(e.key === 'ArrowDown'){ e.preventDefault(); list[Math.min(list.length - 1, i + 1)]?.focus(); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); list[Math.max(0, i - 1)]?.focus(); }
    else if(e.key === 'Home'){ e.preventDefault(); list[0]?.focus(); }
    else if(e.key === 'End'){ e.preventDefault(); list[list.length - 1]?.focus(); }
    else if(e.key === 'ArrowRight' && group && !rail){
      e.preventDefault();
      if(!open[id]) setOpen((o) => ({ ...o, [id]: true }));
      else list[i + 1]?.focus();
    }else if(e.key === 'ArrowLeft' && !rail){
      e.preventDefault();
      if(group && open[id]) setOpen((o) => ({ ...o, [id]: false }));
      else{
        const par = parentOf(id);
        if(par) root.querySelector<HTMLElement>(`[data-id="${par.id}"]`)?.focus();
      }
    }
  };

  const showTip = (el: HTMLElement, it: SidebarNavItem) => {
    if(!rail || !asideRef.current) return;
    const a = asideRef.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setTip({ label: it.label, y: r.top - a.top + r.height / 2, badge: it.badge });
  };

  const row = (it: SidebarNavItem, depth: number) => {
    const isGroup = !!it.children?.length;
    const isOpen = !!open[it.id] && !rail;
    const childActive = it.children?.some((c) => c.id === activeId);
    const current = it.id === activeId;
    return (
      <li key={`${depth}-${it.id}-${it.label}`} className="fd-asn-li">
        <button
          type="button"
          data-nav=""
          data-id={it.id}
          className={`fd-asn-row${depth ? ' fd-asn-sub' : ''}`}
          aria-current={current ? 'page' : undefined}
          aria-expanded={isGroup && !rail ? isOpen : undefined}
          aria-controls={isGroup ? `${uid}-${it.id}` : undefined}
          data-on={current || (childActive && (!isOpen || rail)) ? '' : undefined}
          data-within={childActive ? '' : undefined}
          onClick={() => {
            if(isGroup){
              if(rail) go(it.children!.find((c) => c.id === activeId)?.id ?? it.children![0].id);
              else setOpen((o) => ({ ...o, [it.id]: !o[it.id] }));
            }else go(it.id);
          }}
          onPointerEnter={(e) => showTip(e.currentTarget, it)}
          onPointerLeave={() => setTip(null)}
          onFocus={(e) => showTip(e.currentTarget, it)}
          onBlur={() => setTip(null)}
        >
          {depth === 0 && it.icon && (
            <span className="fd-asn-ico-wrap">
              <Icon name={it.icon} size={20} />
            </span>
          )}
          {depth > 0 && <span className="fd-asn-tick" aria-hidden="true" />}
          <span className="fd-asn-label">{it.label}</span>
          {it.meta && <span className="fd-asn-meta">{it.meta}</span>}
          {it.badge !== undefined && !(isGroup && isOpen) && (
            <span className="fd-asn-badge" data-tone={it.badgeTone ?? 'quiet'}>
              {it.badge}
            </span>
          )}
          {isGroup && <Chevron cls="fd-asn-chev" />}
        </button>
        {isGroup && (
          <div id={`${uid}-${it.id}`} className="fd-asn-group" data-open={isOpen ? '' : undefined} inert={!isOpen ? true : undefined}>
            <ul className="fd-asn-ul">{it.children!.map((c) => row(c, depth + 1))}</ul>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className={`fd-asn operate-asn${className ? ` ${className}` : ''}`} data-rail={rail ? '' : undefined}>
      <aside ref={asideRef} className="fd-asn-side" aria-label="Sidebar" onKeyDown={onNavKey}>
        <div className="operate-asn-brand">
          <span className="nav-brand-mark" aria-hidden="true">
            <img src="icons/icon-192.png" width="26" height="26" alt="" decoding="async" />
          </span>
          <button
            type="button"
            className="nav-collapse nav-collapse-inline nav-sidebar-toggle operate-asn-brand-toggle"
            data-nav=""
            data-id="__brand-toggle"
            aria-pressed={!rail}
            aria-label={rail ? 'Show names' : 'Icons only'}
            onClick={toggleRail}
            onPointerEnter={(e) => rail && showTip(e.currentTarget, { id: 'expand', label: 'Show names' })}
            onPointerLeave={() => setTip(null)}
          >
            <Icon name={rail ? 'chevR' : 'chevL'} size={14} />
          </button>
          <span className="fd-asn-label operate-asn-brand-name">Operate</span>
        </div>

        <nav className="fd-asn-nav" aria-label="Main">
          <div ref={navRef} className="fd-asn-scroll">
            <span ref={indRef} className="fd-asn-ind" aria-hidden="true" />
            <ul className="fd-asn-ul">{items.map((it) => row(it, 0))}</ul>
          </div>
        </nav>

        <div className="fd-asn-foot">
          <ul className="fd-asn-ul">{footer.map((it) => row(it, 0))}</ul>
        </div>

        {tip && rail && (
          <span className="fd-asn-tip" role="tooltip" style={{ top: tip.y }}>
            {tip.label}
            {tip.badge !== undefined && <i>{tip.badge}</i>}
          </span>
        )}
      </aside>
    </div>
  );
}