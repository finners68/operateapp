import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../show/ui.jsx';
import { call } from '../api/operate.js';

export type ListDropdownOption = { value: string; label: string };

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: ListDropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  /** No max-height cap — use for short option lists (e.g. content types). */
  showAllOptions?: boolean;
};

export function ListDropdown({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  disabled,
  showAllOptions,
}: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value)
    || options.find((o) => o.value && o.value.toLowerCase() === value.toLowerCase());
  const showPlaceholder = !value;

  /* Extra room when the menu would be clipped (sheet body, driver arrange swap). */
  useLayoutEffect(() => {
    const shell =
      (wrapRef.current?.closest('.driver-arrange-swap') as HTMLElement | null)
      || (wrapRef.current?.closest('.sheet-body') as HTMLElement | null);
    if (!shell) return;
    const isSwap = shell.classList.contains('driver-arrange-swap');
    const clear = () => {
      if (isSwap) shell.classList.remove('has-open-list-dd');
      shell.style.paddingBottom = '';
      if (isSwap) shell.style.overflow = '';
    };
    if (!open) {
      clear();
      return;
    }
    if (isSwap) {
      shell.classList.add('has-open-list-dd');
      shell.style.overflow = 'visible';
    }
    const pad = () => {
      const menu = wrapRef.current?.querySelector('.op-list-dd-menu');
      if (!menu) return;
      const shellRect = shell.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const extra = Math.max(0, Math.ceil(menuRect.bottom - shellRect.bottom));
      shell.style.paddingBottom = extra ? `${extra}px` : '';
    };
    pad();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(pad) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    return () => {
      ro?.disconnect();
      clear();
    };
  }, [open, options.length, showAllOptions]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    call('haptic');
  };

  const toggle = () => {
    if (disabled) return;
    setOpen((o) => !o);
    if (!open) call('haptic');
  };

  return (
    <div ref={wrapRef} className={`op-list-dd${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`}>
      <input type="hidden" id={id} value={value} readOnly />
      <button
        type="button"
        className="op-list-dd-trigger input"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={`${id}-menu`}
        disabled={disabled}
        onClick={toggle}
      >
        <span className={showPlaceholder ? 'op-list-dd-placeholder' : undefined}>
          {showPlaceholder ? placeholder : selected!.label}
        </span>
        <Icon name="chevDown" size={14} />
      </button>
      {open ? (
        <div
          className={`card flush op-list-dd-menu${showAllOptions ? ' is-show-all' : ''}`}
          id={`${id}-menu`}
          role="listbox"
          aria-label="Options"
        >
          {options.map((o) => {
            const on = o.value === value;
            return (
              <button
                type="button"
                key={o.value || '__empty'}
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