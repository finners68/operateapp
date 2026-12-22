import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api/operate.js';

type AirportHit = { code: string; name: string };

function lookupName(code: string){
  if(code.length !== 3) return '';
  return String(call('airportName', code) || '');
}

function search(q: string): AirportHit[]{
  const fn = (globalThis as any).searchAirports;
  if(typeof fn === 'function') return fn(q, 12) || [];
  const query = q.trim().toLowerCase();
  if(!query) return [];
  const name = lookupName(query.toUpperCase());
  if(name && query.length === 3) return [{ code: query.toUpperCase(), name }];
  return [];
}

type Props = {
  id: string;
  label: string;
  initialCode?: string;
};

export function AirportSearchField({ id, label, initialCode = '' }: Props){
  const init = String(initialCode || '').trim().toUpperCase().slice(0, 3);
  const initName = lookupName(init);
  const [code, setCode] = useState(init);
  const [name, setName] = useState(initName);
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const ok = code.length === 3 && !!name;
  const hits = useMemo(() => (draft.trim() ? search(draft) : []), [draft]);
  const picking = open && focused && draft.trim().length > 0 && hits.length > 0;
  const display = focused ? draft : (ok ? name : draft);

  useEffect(() => {
    if(!open) return;
    const onDoc = (e: MouseEvent) => {
      if(wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const settle = (nextCode: string, nextName: string) => {
    setCode(nextCode);
    setName(nextName);
    setDraft('');
    setOpen(false);
    requestAnimationFrame(() => inputRef.current?.blur());
  };

  const select = (hit: AirportHit) => {
    settle(hit.code, hit.name);
    call('haptic');
  };

  const onChange = (raw: string) => {
    const v = raw.trimStart();
    setDraft(v);
    if(!v){
      setCode('');
      setName('');
      setOpen(false);
      return;
    }
    if(ok && v !== name) {
      setCode('');
      setName('');
    }
    setOpen(true);
  };

  const showCodeHint = ok && !focused;
  const hintMain = showCodeHint
    ? code
    : focused && draft.trim() && !hits.length
      ? 'No matching airports'
      : !focused && ok
        ? code
        : (!focused && !ok && !draft ? 'Enter code or airport name' : '');

  const hintColor = 'var(--text-3)';

  return (
    <div className="field airport-search-field" ref={wrapRef}>
      <label htmlFor={`${id}-search`}>{label}</label>
      <input type="hidden" id={id} value={code} readOnly />
      <input
        ref={inputRef}
        id={`${id}-search`}
        className="input"
        value={display}
        placeholder="Code or airport name"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => {
          setFocused(true);
          setOpen(true);
          setDraft((prev) => prev || (ok ? name : ''));
        }}
        onBlur={() => {
          setFocused(false);
          if(ok) setDraft('');
          else if(!draft.trim()) setDraft('');
        }}
      />
      {picking ? (
        <div className="card flush airport-search-menu" role="listbox">
          {hits.map((hit) => (
            <button
              type="button"
              key={hit.code}
              role="option"
              className="airport-search-row"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(hit)}
            >
              <span className="airport-search-end">
                <span className="airport-search-end-name">{hit.name}</span>
                <span className="airport-search-end-code">{hit.code}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {hintMain ? (
        <div
          className="hint"
          style={{
            textAlign: 'left',
            padding: '6px 2px 0',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: hintColor,
            fontVariantNumeric: showCodeHint || (!focused && ok) ? 'tabular-nums' : undefined,
            letterSpacing: showCodeHint || (!focused && ok) ? '0.04em' : undefined,
            textTransform: showCodeHint || (!focused && ok) ? 'uppercase' : undefined,
          }}
        >
          {hintMain}
        </div>
      ) : null}
    </div>
  );
}