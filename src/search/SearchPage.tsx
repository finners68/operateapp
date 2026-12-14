import { useSyncExternalStore, useEffect, useMemo, useRef, useState, Fragment } from 'react';
import { call, getSearchQ, subscribeStore, getStore, getCats, iconHtml } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';

const DEBOUNCE_MS = 80;

function useStoreTick(){
  return useSyncExternalStore(
    subscribeStore,
    () => getStore()?._seq || 0,
    () => 0
  );
}

function useDebounced(value: any, ms: any){
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/* Wrap every searched word found in the text, so it is clear why a result matched. */
function Highlight({ text, tokens }: { text: string; tokens: string[] }){
  const value = String(text || '');
  if(!value || !tokens.length) return <>{value}</>;
  const lower = value.toLowerCase();
  const ranges: [number, number][] = [];
  tokens.forEach(t => {
    let from = 0;
    while(t && from < lower.length){
      const i = lower.indexOf(t, from);
      if(i < 0) break;
      ranges.push([i, i + t.length]);
      from = i + t.length;
    }
  });
  if(!ranges.length) return <>{value}</>;
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  ranges.forEach(r => {
    const last = merged[merged.length - 1];
    if(last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  });
  const parts: any[] = [];
  let pos = 0;
  merged.forEach(([a, b], i) => {
    if(a > pos) parts.push(value.slice(pos, a));
    parts.push(<mark key={i} className="search-mark">{value.slice(a, b)}</mark>);
    pos = b;
  });
  if(pos < value.length) parts.push(value.slice(pos));
  return <>{parts}</>;
}

function SearchResultRow({ hit, tokens, active, onHover }: Record<string, any>){
  const CATS = getCats() || {};
  const iconName = call('searchTypeIcon', hit.type) || 'clip';
  const col = hit.color ? (CATS[hit.color] || CATS.purple || '#6E35F7') : null;
  const icStyle = col
    ? { background: `${col}22`, color: col }
    : { background: 'var(--card-2)', color: 'var(--text-2)' };
  const open = () => call('searchOpenResult', hit);
  const whenSub = hit.past ? 'Past' : (hit.rel || '');

  return (
    <div
      className={`search-hit${hit.past ? ' is-past' : ''}${active ? ' is-active' : ''}`}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      data-search-key={hit.recordKey}
      onClick={open}
      onMouseMove={onHover}
    >
      <div className="search-hit-ic" style={icStyle}>
        <span dangerouslySetInnerHTML={{ __html: iconHtml(iconName, 17) }} />
      </div>
      <div className="search-hit-body">
        <div className="search-hit-title"><Highlight text={hit.title} tokens={tokens} /></div>
        {hit.detail ? <div className="search-hit-detail"><Highlight text={hit.detail} tokens={tokens} /></div> : null}
        {hit.context || hit.ref ? (
          <div className="search-hit-context">
            {hit.context ? <span className="search-hit-context-text"><Highlight text={hit.context} tokens={tokens} /></span> : null}
            {hit.ref ? <span className="search-hit-ref">Ref <Highlight text={hit.ref} tokens={tokens} /></span> : null}
          </div>
        ) : null}
      </div>
      {hit.when ? (
        <div className="search-hit-when">
          <b>{hit.when}</b>
          {whenSub ? <span>{whenSub}</span> : null}
        </div>
      ) : null}
      <div className="search-hit-chev"><Icon name="chevR" size={15} /></div>
    </div>
  );
}

export default function SearchPage(){
  const storeTick = useStoreTick();
  const [q, setQ] = useState(() => String(getSearchQ() || ''));
  const [category, setCategory] = useState('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const debouncedQ = useDebounced(q, DEBOUNCE_MS);
  const inputRef = useRef<any>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const chips = (typeof window !== 'undefined' && window.SEARCH_FILTER_CHIPS) || [
    { id: 'all', label: 'All' },
    { id: 'show', label: 'Shows' },
    { id: 'tour', label: 'Tours' },
    { id: 'flight', label: 'Flights' },
    { id: 'venue', label: 'Venues' },
    { id: 'hotel', label: 'Hotels' },
    { id: 'ground', label: 'Transport' },
    { id: 'contact', label: 'Contacts' },
    { id: 'invoice', label: 'Invoices' }
  ];

  useEffect(() => {
    const el = inputRef.current;
    if(el){
      el.focus();
      try{ el.setSelectionRange(el.value.length, el.value.length); }catch(_){}
    }
  }, []);

  const tokens: string[] = call('searchTokens', debouncedQ) || [];
  const hasQ = tokens.length > 0;

  /* Search runs on the device against data already loaded, so results are computed
     directly: no network request, no waiting, and unsynced edits are included.
     One search feeds every filter, so the counts on the filters always agree. */
  const all = useMemo<any[]>(() => {
    if(!hasQ) return [];
    const pack = call('globalSearchWithIndex', debouncedQ, { category: 'all' });
    return (pack && pack.results) || [];
  }, [debouncedQ, storeTick, hasQ]);

  const counts = useMemo(() => call('searchCategoryCounts', all) || { all: all.length }, [all]);
  const groups = useMemo<any[]>(() => {
    const shown = category === 'all'
      ? all
      : all.filter((h: any) => (h.type === 'stay' ? 'hotel' : h.type) === category);
    return call('groupSearchResults', shown) || [];
  }, [all, category]);
  const flat = useMemo(() => groups.flatMap((g: any) => g.hits), [groups]);
  const total = flat.length;

  useEffect(() => { setActiveIndex(0); }, [debouncedQ, category]);

  useEffect(() => {
    const hit = flat[activeIndex];
    if(!hit || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-search-key="${CSS.escape(String(hit.recordKey))}"]`);
    if(el && typeof (el as any).scrollIntoView === 'function') (el as any).scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flat]);

  const onChange = (v: any) => {
    setQ(v);
    if(typeof window !== 'undefined') window.searchQ = v;
  };

  const onKeyDown = (e: any) => {
    if(!total) return;
    if(e.key === 'ArrowDown'){ e.preventDefault(); setActiveIndex(i => Math.min(total - 1, i + 1)); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); setActiveIndex(i => Math.max(0, i - 1)); }
    else if(e.key === 'Enter'){
      const hit = flat[activeIndex];
      if(hit){ e.preventDefault(); call('searchOpenResult', hit); }
    }
  };

  let rowIndex = -1;
  return (
    <>
      <div className="detail-top">
        <div className="detail-bar" style={{ paddingRight: 14 }}>
          <button type="button" className="back-btn" onClick={() => call('back')}>
            <Icon name="chevL" size={20} />
          </button>
          <div className="searchbar" style={{ flex: 1, margin: 0 }}>
            <span className="ic"><Icon name="search" size={18} /></span>
            <input
              id="search-input"
              ref={inputRef}
              placeholder="Search shows, tours, flights, venues…"
              value={q}
              onChange={(e: any) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              autoComplete="off"
              spellCheck={false}
              role="combobox"
              aria-expanded={total > 0}
              aria-controls="search-results"
            />
            {q ? (
              <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { onChange(''); inputRef.current?.focus(); }}>
                <Icon name="x" size={14} />
              </button>
            ) : null}
          </div>
        </div>
      </div>
      <div className="screen-pad">
        <div className="chips shows-filter-chips search-filter-chips" style={{ marginBottom: 14 }}>
          {chips.map((c: any) => {
            const n = hasQ ? (counts[c.id] || 0) : null;
            const empty = hasQ && !n && c.id !== 'all' && category !== c.id;
            return (
              <button
                key={c.id}
                type="button"
                className={`chip cta-filter-chip ${category === c.id ? 'on' : ''}${empty ? ' is-empty' : ''}`}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
                {n ? <span className="search-chip-count">{n}</span> : null}
              </button>
            );
          })}
        </div>
        {!hasQ ? (
          <div className="empty">
            <div className="ic"><Icon name="search" size={26} /></div>
            <b>Search your tour</b>
            <span>Find shows, tours, flights, venues, hotels, transport, contacts and invoices. Notes and long descriptions are not searched.</span>
          </div>
        ) : total === 0 ? (
          <div className="empty">
            <div className="ic"><Icon name="search" size={26} /></div>
            <b>No {category === 'all' ? 'matches' : (chips.find((c: any) => c.id === category)?.label || 'matches').toLowerCase()} for &quot;{debouncedQ.trim()}&quot;</b>
            <span>{category !== 'all' && counts.all
              ? `There ${counts.all === 1 ? 'is 1 match' : `are ${counts.all} matches`} in other categories. Choose All to see them.`
              : 'Try a venue, city, flight number or booking reference.'}</span>
          </div>
        ) : (
          <div id="search-results" ref={listRef} role="listbox" aria-label="Search results" className="search-results">
            <div className="search-summary">
              {total} {total === 1 ? 'result' : 'results'} for &quot;{debouncedQ.trim()}&quot;
            </div>
            {groups.map((g: any) => (
              <Fragment key={g.id}>
                <div className="search-group-head">
                  <span>{g.label}</span>
                  <span className="search-group-count">{g.hits.length}</span>
                </div>
                <div className="card flush search-group">
                  {g.hits.map((h: any) => {
                    rowIndex++;
                    const i = rowIndex;
                    return (
                      <SearchResultRow
                        key={h.recordKey || h.id}
                        hit={h}
                        tokens={tokens}
                        active={i === activeIndex}
                        onHover={() => { if(i !== activeIndex) setActiveIndex(i); }}
                      />
                    );
                  })}
                </div>
              </Fragment>
            ))}
          </div>
        )}
        <div className="spacer" />
      </div>
    </>
  );
}
