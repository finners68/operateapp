/* Shared building blocks for home widgets.
   Every widget uses the same header, fact rows, date tile and action row,
   so they read as one family; the body of each one is laid out for its own
   information (a ticket for travel, a stay strip for hotels, and so on). */
import type { ReactNode } from 'react';
import { Icon } from '../show/ui.jsx';
import './widgets.css';

/** Colour of a widget's icon tile. Status colours are only used where they
 *  mean something (blue = travel); others use the accent or neutral fills. */
export type WidgetTone = 'accent' | 'blue' | 'teal' | 'orange' | 'neutral';

export function WidgetHead({ icon, tone = 'accent', label, meta, action }: {
  icon: string;
  tone?: WidgetTone;
  label: string;
  meta?: ReactNode;
  action?: ReactNode;
}){
  return (
    <div className="wg-head show-cta-head">
      <span className={`wg-head-ic is-${tone}`} aria-hidden><Icon name={icon} size={14} /></span>
      <span className="wg-head-label">{label}</span>
      {meta ? <span className="wg-head-meta">{meta}</span> : null}
      {action || null}
    </div>
  );
}

export function WidgetLink({ children, onClick }: { children: ReactNode; onClick: () => void }){
  return (
    <button
      type="button"
      className="wg-link"
      onClick={(e: any) => { e.stopPropagation(); onClick(); }}
    >
      {children}
    </button>
  );
}

/** Small status / countdown pill. tone maps to the status colours. */
export function WidgetPill({ tone = 'neutral', children }: { tone?: 'green' | 'orange' | 'red' | 'blue' | 'accent' | 'neutral'; children: ReactNode }){
  return <span className={`wg-pill is-${tone}`}>{children}</span>;
}

/** Label/value pairs. Values are tabular so times and refs line up. */
export function WidgetFacts({ rows, columns = 1 }: { rows: { key: string; label: string; value: ReactNode }[]; columns?: 1 | 2 }){
  const list = rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== '');
  if(!list.length) return null;
  return (
    <dl className={`wg-facts${columns === 2 ? ' is-2col' : ''}`}>
      {list.map((r) => (
        <div key={r.key} className="wg-fact">
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function WidgetActions({ children }: { children: ReactNode }){
  return (
    <div className="wg-actions" onClick={(e: any) => e.stopPropagation()}>
      {children}
    </div>
  );
}

export function WidgetAction({ icon, children, onClick, primary }: { icon: string; children: ReactNode; onClick: () => void; primary?: boolean }){
  return (
    <button type="button" className={`wg-action${primary ? ' is-primary' : ''}`} onClick={onClick}>
      <Icon name={icon} size={14} /> {children}
    </button>
  );
}

/** Calendar tile: month above a large day number. */
export function DateTile({ ymd, size = 'md' }: { ymd: string; size?: 'sm' | 'md' }){
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  if(!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const month = d.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'short' });
  return (
    <span className={`wg-date is-${size}`} aria-label={d.toDateString()}>
      <span className="wg-date-m">{month}</span>
      <span className="wg-date-d">{Number(m[3])}</span>
      {size === 'md' ? <span className="wg-date-w">{weekday}</span> : null}
    </span>
  );
}

export function WidgetEmpty({ icon, title, sub, action }: { icon: string; title: string; sub?: string; action?: ReactNode }){
  return (
    <div className="wg-empty">
      <span className="wg-empty-ic" aria-hidden><Icon name={icon} size={18} /></span>
      <span className="wg-empty-copy">
        <b>{title}</b>
        {sub ? <span>{sub}</span> : null}
      </span>
      {action || null}
    </div>
  );
}

export function initialsOf(name: string){
  const parts = String(name || '').replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  if(!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Whole nights between two YYYY-MM-DD dates. */
export function nightsBetween(a: string, b: string){
  const pa = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(a || ''));
  const pb = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(b || ''));
  if(!pa || !pb) return 0;
  const da = Date.UTC(+pa[1], +pa[2] - 1, +pa[3]);
  const db = Date.UTC(+pb[1], +pb[2] - 1, +pb[3]);
  return Math.max(0, Math.round((db - da) / 86400000));
}
