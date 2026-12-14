import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { call, getPassFileAccept, getStore, iconHtml, isOpen as foldIsOpen, notifyStore, subscribeStore } from '../api/operate.js';
import { useContentTransition } from '../app/useContentTransition.js';

import { clickableProps } from '../components/clickable.js';
/** Bumps when the shared store changes so lists can refresh even if the show object reference is unchanged. */
export function useStoreRevision(){
  return useSyncExternalStore(
    subscribeStore,
    () => {
      const st = getStore();
      return st && (st as any)._seq ? (st as any)._seq : 0;
    },
    () => 0,
  );
}

export function Icon({ name, size = 16 }: Record<string, any>){
  return <span dangerouslySetInnerHTML={{ __html: iconHtml(name, size) }} />;
}

export function LegacyHtml({ html, className }: Record<string, any>){
  if(!html) return null;
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function isOpen(id: any, def: any){
  return !!foldIsOpen(id, def);
}

export function setFold(id: any, open: any){
  if(typeof window === 'undefined') return;
  if(typeof window.setFoldOpen === 'function') window.setFoldOpen(id, open);
  else if(window.folds) window.folds[id] = open;
  notifyStore();
}

function layoutShowSectionIndicator(ind: HTMLSpanElement, track: HTMLElement, btn: HTMLElement){
  const underlineH = 1;
  const y = track.clientHeight - underlineH;
  ind.style.opacity = '1';
  ind.style.width = `${btn.offsetWidth}px`;
  ind.style.height = `${underlineH}px`;
  ind.style.transform = `translate(${btn.offsetLeft}px, ${y}px)`;
}

export function ShowSectionNav({ sections }: { sections: { id: string; title: string; icon: string }[] }){
  const foldTick = useSyncExternalStore(subscribeStore, getShowNavFoldTick, () => 0 as const);
  void foldTick;
  const trackRef = useRef<HTMLDivElement>(null);
  const indRef = useRef<HTMLSpanElement>(null);
  const activeId = sections.find((s) => isOpen(s.id, false))?.id ?? sections[0]?.id ?? '';

  const place = useCallback(() => {
    const track = trackRef.current;
    const ind = indRef.current;
    if(!track || !ind) return;
    const el = track.querySelector<HTMLElement>(`[data-section-id="${activeId}"]`);
    if(!el) ind.style.opacity = '0';
    else layoutShowSectionIndicator(ind, track, el);
  }, [activeId]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const activeBtn = track?.querySelector<HTMLElement>(`[data-section-id="${activeId}"]`);
    if(activeBtn){
      try{
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        activeBtn.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'nearest', inline: 'nearest' });
      }catch{
        activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  }, [activeId]);

  useLayoutEffect(() => {
    place();
    const ro = new ResizeObserver(place);
    const track = trackRef.current;
    if(track){
      ro.observe(track);
      track.querySelectorAll<HTMLElement>('[data-section-id]').forEach((button) => ro.observe(button));
    }
    return () => {
      ro.disconnect();
    };
  }, [place]);

  const openSection = (id: string) => {
    sections.forEach((s) => setFold(s.id, s.id === id));
    call('haptic');
  };
  return (
    <nav className="show-section-nav" aria-label="Show sections">
      <div ref={trackRef} className="show-section-nav-track" role="tablist">
        <span ref={indRef} className="show-section-nav-ind" aria-hidden="true" />
        {sections.map((s) => {
          const on = isOpen(s.id, false);
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              data-section-id={s.id}
              aria-selected={on ? 'true' : 'false'}
              className={`show-section-nav-btn${on ? ' on' : ''}`}
              onClick={() => openSection(s.id)}
            >
              <span className="show-section-nav-ic" dangerouslySetInnerHTML={{ __html: iconHtml(s.icon, 18) }} />
              <span className="show-section-nav-title">{s.title}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function getShowNavFoldTick(){
  if(typeof window === 'undefined') return 0;
  const folds = (window as any).folds;
  if(!folds || typeof folds !== 'object') return 0;
  return Object.keys(folds).filter((k) => folds[k]).join('|');
}

export function Group({ id, title, icon, summary, defaultOpen = false, className, children }: Record<string, any>){
  const open = isOpen(id, defaultOpen);
  const panelMotion = useContentTransition(open);
  return (
    <section className={`show-group ${open ? 'open' : ''}${className ? ` ${className}` : ''}`} id={`fold-${id}`}>
      <div
        className="show-group-head"
        role="button"
        aria-expanded={open ? 'true' : 'false'}
        onClick={() => setFold(id, !open)}
      >
        <div className="show-group-ic" dangerouslySetInnerHTML={{ __html: icon }} />
        <div className="show-group-titles">
          <b>{title}</b>
          {summary ? <span>{summary}</span> : null}
        </div>
        <span
          className="fold-chev show-group-chev"
          dangerouslySetInnerHTML={{ __html: iconHtml('chevDown', 20) || iconHtml('chevR', 20) }}
        />
      </div>
      {open ? <div ref={panelMotion} className="show-group-body">{children}</div> : null}
    </section>
  );
}

/** Purple header + body always visible (Day prep cards). */
export function PrepBlock({ title, addLabel, onAdd, className, children }: Record<string, any>){
  return (
    <div className={`show-subsection show-subsection--flat open${className ? ` ${className}` : ''}`}>
      <div className="show-subsection-head show-subsection-head--static">
        <span>{title}</span>
        <div className="show-subsection-actions">
          {onAdd ? (
            <button type="button" className="add" onClick={onAdd}>{addLabel || 'Add'}</button>
          ) : null}
        </div>
      </div>
      <div className="show-subsection-body">{children}</div>
    </div>
  );
}

export function Subsection({ id, title, addLabel, onAdd, defaultOpen = false, className, travelHead, children }: Record<string, any>){
  const open = isOpen(id, defaultOpen);
  const toggle = () => setFold(id, !open);
  const addClass = travelHead ? 'chip cta-filter-chip cal-view-whole-month-btn show-subsection-add-chip' : 'add';
  return (
    <div className={`show-subsection ${open ? 'open' : ''}${className ? ` ${className}` : ''}`} id={`fold-${id}`}>
      <div
        className={`show-subsection-head${travelHead ? ' show-subsection-head--travel' : ''}`}
        role="button"
        aria-expanded={open ? 'true' : 'false'}
        onClick={toggle}
      >
        <span className={travelHead ? 'show-subsection-title' : undefined}>{title}</span>
        <div className="show-subsection-actions" onClick={(e: any) => e.stopPropagation()}>
          {onAdd ? (
            <button type="button" className={addClass} onClick={onAdd}>{addLabel || 'Add'}</button>
          ) : null}
          <span
            className="fold-chev show-subsection-chev"
            onClick={(e: any) => { e.stopPropagation(); toggle(); }}
            dangerouslySetInnerHTML={{ __html: iconHtml('chevDown', 16) || iconHtml('chevR', 16) }}
          />
        </div>
      </div>
      {open ? <div className="show-subsection-body">{children}</div> : null}
    </div>
  );
}

export function EmptyTap({ icon, title, sub, onClick }: Record<string, any>){
  return (
    <div {...clickableProps}
      className="card tap"
      style={{ textAlign: 'center', color: 'var(--text-3)', padding: 20, fontWeight: 400 }}
      onClick={onClick}
    >
      <Icon name={icon} size={22} />
      {title ? <div style={{ marginTop: 6, fontWeight: 600 }}>{title}</div> : null}
      {sub ? <div style={{ marginTop: 4, fontSize: 12, fontWeight: 400 }}>{sub}</div> : null}
    </div>
  );
}

export function CompactAddRow({ label, onAdd, addLabel = 'Add' }: Record<string, any>){
  return (
    <div {...clickableProps} className="show-compact-row" onClick={onAdd || undefined}>
      <span>{label}</span>
      {onAdd ? (
        <button type="button" className="add" onClick={(e: any) => { e.stopPropagation(); onAdd(); }}>{addLabel}</button>
      ) : null}
    </div>
  );
}

export function SourceLabel({ text }: Record<string, any>){
  if(!text) return null;
  return <div className="show-source-label">{text}</div>;
}

export function FieldTx({ label, value, children }: Record<string, any>){
  return (
    <div className="tx">
      <div className="k">{label}</div>
      <div className="v">{children != null ? children : value}</div>
    </div>
  );
}

export function DetailTx({ title, primary, meta }: Record<string, any>){
  return (
    <div className="tx" style={{ flex: 1, minWidth: 0 }}>
      <div className="detail-title">{title}</div>
      {primary ? <div className="detail-primary">{primary}</div> : null}
      {meta ? <div className="detail-meta">{meta}</div> : null}
    </div>
  );
}

export function passAccept(){
  return getPassFileAccept() || 'image/*,application/pdf';
}
