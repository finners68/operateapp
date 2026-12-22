import { useEffect, useRef, useState } from 'react';
import { call } from '../api/operate.js';
import { Icon } from './ui.jsx';

const OPTIONS = [
  { value: 'not_started', label: 'Not started' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
] as const;

type Props = {
  showId: string;
  value: string;
  label: string;
};

export function ShowAdvancingPicker({ showId, value, label }: Props){
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if(!open) return;
    const onDoc = (e: MouseEvent) => {
      if(wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if(e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (next: string) => {
    call('setShowAdvancingState', showId, next);
    setOpen(false);
    call('haptic');
  };

  const stateClass = value === 'completed' ? 'completed' : value === 'in_progress' ? 'in_progress' : 'not_started';

  return (
    <div
      ref={wrapRef}
      className={`show-hero-advancing show-hero-advancing-dd is-${stateClass}${open ? ' is-open' : ''}`}
    >
      <button
        type="button"
        className="show-hero-advancing-btn"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`Show advancing: ${label}. Tap to change.`}
        onClick={() => {
          setOpen((o) => !o);
          if(!open) call('haptic');
        }}
      >
        <span className="show-hero-advancing-k">Show advancing</span>
        <span className="show-hero-advancing-v">{label}</span>
      </button>
      {open ? (
        <div className="card flush show-hero-advancing-menu" role="listbox" aria-label="Show advancing status">
          {OPTIONS.map((o) => {
            const on = o.value === value;
            return (
              <button
                type="button"
                key={o.value}
                role="option"
                aria-selected={on}
                className={`op-list-dd-row${on ? ' is-selected' : ''}`}
                onClick={() => pick(o.value)}
              >
                <span className="op-list-dd-row-label">{o.label}</span>
                {on ? <Icon name="check" size={16} /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}