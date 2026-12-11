import { useSyncExternalStore, useEffect, useRef, useState, useLayoutEffect, useCallback } from 'react';
import { call, getContentTabState, getIdeaTypes, getPrio, getSel, getSelectedIdeaId, getStore, notifyStore, pad, subscribeStore, timeAgo } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';

function useStoreTick(){
  return useSyncExternalStore(
    subscribeStore,
    () => getStore()?._seq || 0,
    () => 0
  );
}

function contentState(){
  const fn = getContentTabState;
  if(typeof fn === 'function') return fn();
  return { mode: 'ideas', ideaFilter: 'all', noteSearch: '', selectedIdeaId: null };
}

const CONTENT_MODE_CROSSFADE_MS = 130;

/** Fade + slide when flipping Ideas ↔ Notes (header copy and panel body) — same as Shows ↔ Tours. */
function useContentModeCrossfade(mode: 'ideas' | 'notes'){
  const [shown, setShown] = useState(mode);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if(mode === shown) return undefined;
    setVisible(false);
    const swap = window.setTimeout(() => {
      setShown(mode);
      requestAnimationFrame(() => setVisible(true));
    }, CONTENT_MODE_CROSSFADE_MS);
    return () => window.clearTimeout(swap);
  }, [mode, shown]);
  return {
    shown,
    fadeClass: visible ? 'is-visible' : 'is-leaving',
  };
}

function PageIntro({ id, title, body }: Record<string, any>){
  const html = call('pageIntro', id, title, body);
  if(!html) return null;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

function IdeaCard({ idea }: Record<string, any>){
  const types = getIdeaTypes() || {};
  const PRIO = getPrio() || {};
  const t = types[idea.type] || types.other || { label: 'Idea', color: 'var(--accent-2)', icon: 'idea' };
  const link = call('ideaLinkLabel', idea) || '';
  const selected = getSelectedIdeaId() === idea.id;
  return (
    <div
      className={`idea ${idea.done ? 'is-done' : ''}${selected ? ' sel' : ''}`}
      data-idea={idea.id}
      style={{ background: `linear-gradient(160deg, ${t.color}22, var(--card))`, borderColor: `${t.color}33` }}
      onClick={(e: any) => call('toggleIdeaSelect', e.nativeEvent || e, idea.id)}
    >
      <button
        type="button"
        className="idea-sel-btn"
        aria-label={idea.done ? 'Mark as to use' : 'Mark as done'}
        onClick={(e: any) => call('toggleIdeaDoneFromCard', e.nativeEvent || e, idea.id)}
      >
        <Icon name="check" size={15} />
      </button>
      <div className="type" style={{ color: t.color }}><Icon name={t.icon} size={13} /> {t.label}</div>
      <div className="ttl">{idea.title}</div>
      <div className="foot">
        <span className="prio" style={{ background: PRIO[idea.prio] }} />
        {idea.prio}
      </div>
      {link ? (
        <div className="link-tag"><Icon name="chevR" size={11} /> {link}</div>
      ) : null}
    </div>
  );
}

function IdeasBody({ filter }: Record<string, any>){
  const sel = getSel();
  const all = sel?.ideas ? sel.ideas() : [];
  const types = getIdeaTypes() || {};
  let list = all;
  if(filter === 'active') list = all.filter((i: any) => !i.done);
  else if(filter === 'done') list = all.filter((i: any) => i.done);
  else if(filter !== 'all') list = all.filter((i: any) => i.type === filter);

  const grouped = filter === 'all' || filter === 'active';
  const typeKey = (i: any) => (types[i.type] ? i.type : 'other');
  const PRIO_RANK = { high: 0, med: 1, low: 2 };

  if(!list.length){
    return (
      <div className="empty">
        <div className="ic"><Icon name="idea" size={28} /></div>
        <b>No ideas yet</b>
        <span>Type above to capture a reel hook, caption or content plan — link it to a show later.</span>
        <button type="button" className="btn secondary" style={{ marginTop: 14, maxWidth: 240 }} onClick={() => call('sheetIdea')}>
          <Icon name="plus" size={18} /> New idea
        </button>
      </div>
    );
  }

  if(grouped){
    const active = list.filter((i: any) => !i.done);
    const done = filter === 'all' ? list.filter((i: any) => i.done) : [];
    const byType = (t: any) => active.filter((i: any) => typeKey(i) === t).sort((a: any, b: any) => (PRIO_RANK[a.prio] ?? 1) - (PRIO_RANK[b.prio] ?? 1));
    return (
      <>
        {Object.entries(types).map(([t, def]: any) => {
          const group = byType(t);
          if(!group.length) return null;
          return (
            <div key={t}>
              <div className="prio-head">
                <span className="pd" style={{ background: def.color }} />
                {def.label} · {group.length}
              </div>
              <div className="idea-grid">
                {group.map((i: any) => <IdeaCard key={i.id} idea={i} />)}
              </div>
            </div>
          );
        })}
        {done.length ? (
          <div>
            <div className="prio-head">
              <span className="pd" style={{ background: 'var(--text-3)' }} />
              Done · {done.length}
            </div>
            <div className="idea-grid">
              {done.map((i: any) => <IdeaCard key={i.id} idea={i} />)}
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className="idea-grid">
      {list.map((i: any) => <IdeaCard key={i.id} idea={i} />)}
    </div>
  );
}

function IdeasControls({ filter }: Record<string, any>){
  const sel = getSel();
  const all = sel?.ideas ? sel.ideas() : [];
  const types = getIdeaTypes() || {};
  const typesPresent = [...new Set(all.map((i: any) => i.type))];
  const chips = [
    { k: 'all', l: `All ${all.length}` },
    { k: 'active', l: 'To use' },
    { k: 'done', l: 'Done' },
    ...typesPresent.map((t: any) => ({ k: t, l: (types[t] || types.other || {}).label || t })),
  ];
  return (
    <>
      <PageIntro
        id="ideas"
        title="Capture content ideas"
        body="Reels, hooks and captions live here. Tap ＋ to add one, then open it to link it to a show."
      />
      <div className="chips shows-filter-chips" style={{ marginTop: 2 }}>
        {chips.map((c: any) => (
          <button
            key={c.k}
            type="button"
            className={`chip cta-filter-chip ${filter === c.k ? 'on' : ''}`}
            onClick={() => call('setIdeaFilter', c.k)}
          >
            {c.l}
          </button>
        ))}
      </div>
    </>
  );
}

function NoteRow({ note, inFolder = false }: Record<string, any>){
  const sel = getSel();
  const preview = (note.body || '').split('\n').filter(Boolean)[0] || 'No additional text';
  const showFolderTag = !inFolder && sel?.noteBelongsToFolder && sel.noteBelongsToFolder(note);
  return (
    <div className="note-row" onClick={() => call('openView', 'note', note.id)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ flex: 1 }}>{note.title || 'Untitled'}</b>
        {showFolderTag ? (
          <span className="tag" style={{ background: 'var(--card-2)', color: 'var(--text-3)' }}>{note.folder || ''}</span>
        ) : null}
      </div>
      <span className="meta">
        <span className="dt">{timeAgo ? timeAgo(note.updated) : ''}</span> · {preview.slice(0, 60)}
      </span>
    </div>
  );
}

function NotesBody({ search }: Record<string, any>){
  const sel = getSel();
  const q = String(search || '').toLowerCase().trim();
  const searching = !!q;
  const folders = sel?.noteFolders ? sel.noteFolders() : [];
  const unfiled = sel?.unfiledNotes ? sel.unfiledNotes() : [];

  if(!searching && !folders.length && !unfiled.length){
    return (
      <div className="empty">
        <div className="ic"><Icon name="note" size={28} /></div>
        <b>No notes yet</b>
        <span>Set notes, rider reminders, track IDs — tap + to add a note or folder.</span>
        <button type="button" className="btn secondary" style={{ marginTop: 14, maxWidth: 220 }} onClick={() => call('sheetNoteAddChoice')}>
          <Icon name="plus" size={18} /> Add
        </button>
      </div>
    );
  }

  const folderItems = searching
    ? folders.filter((f: any) => (f.name || '').toLowerCase().includes(q))
    : folders;
  const noteItems = searching
    ? (sel?.notes ? sel.notes() : []).filter((n: any) => `${n.title || ''} ${n.body || ''} ${n.folder || ''}`.toLowerCase().includes(q))
    : unfiled;

  const folderSection = (searching || folders.length) ? (
    <div className="section">
      <div className="section-head"><div className="section-title" style={{ fontSize: 16 }}>Folders</div></div>
      {folderItems.length ? (
        <div className="card flush">
          {folderItems.map((f: any) => {
            const count = sel?.notesInFolder ? sel.notesInFolder(f.id).length : 0;
            return (
              <div key={f.id} className="row" onClick={() => call('openView', 'noteFolder', f.id)}>
                <div className="ic" style={{ background: 'var(--card-2)', color: 'var(--text-2)' }}><Icon name="folder" size={17} /></div>
                <div className="body">
                  <b>{f.name || 'Folder'}</b>
                  <span>{count} note{count !== 1 ? 's' : ''}</span>
                </div>
                <div className="trail"><Icon name="chevR" size={15} /></div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="hint" style={{ marginTop: 4 }}>{searching ? 'No matching folders.' : 'No folders yet.'}</div>
      )}
    </div>
  ) : null;

  return (
    <>
      {folderSection}
      <div className="section" style={{ marginTop: folderSection ? 12 : 0 }}>
        <div className="section-head"><div className="section-title" style={{ fontSize: 16 }}>Notes</div></div>
        {noteItems.length ? (
          <div className="card flush">
            {noteItems.map((n: any) => <NoteRow key={n.id} note={n} />)}
          </div>
        ) : (
          <div className="hint" style={{ marginTop: 4 }}>
            {searching ? 'No matching notes.' : 'No unfiled notes — open a folder or tap +.'}
          </div>
        )}
      </div>
    </>
  );
}

function NotesControls({ search, onSearch }: Record<string, any>){
  const [localSearch, setLocalSearch] = useState(search);
  useEffect(() => { setLocalSearch(search); }, [search]);
  return (
    <>
      <PageIntro
        id="notes"
        title="Your notepad"
        body="Set lists, rider reminders, track IDs — anything text-based. Open a folder to browse its notes, or keep notes unfiled below."
      />
      <div className="tab-blurb">Search by title or body. Tap + to add a note or folder.</div>
      <div className="searchbar">
        <span className="ic"><Icon name="search" size={18} /></span>
        <input
          placeholder="Search notes"
          value={localSearch}
          onChange={(e: any) => {
            const v = e.target.value;
            setLocalSearch(v);
            onSearch(v);
          }}
        />
      </div>
    </>
  );
}

/** Same sliding outline toggle as Shows / Tours — tap anywhere to flip. */
function ContentModeToggle({ mode }: { mode: 'ideas' | 'notes' }){
  const value = mode === 'notes' ? 'notes' : 'ideas';
  const trackRef = useRef<HTMLButtonElement>(null);
  const optRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const [thumbReady, setThumbReady] = useState(false);

  const measure = useCallback(() => {
    const el = optRefs.current[value];
    if(el) setThumb({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value]);

  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const t = window.setTimeout(() => setThumbReady(true), 32);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if(ro && trackRef.current) ro.observe(trackRef.current);
    return () => {
      window.clearTimeout(t);
      ro?.disconnect();
    };
  }, [measure]);

  const flip = () => call('setContentMode', value === 'notes' ? 'ideas' : 'notes');

  return (
    <button
      ref={trackRef}
      type="button"
      id="content-mode-seg"
      className={`tour-mode-seg shows-mode-seg-icons${thumbReady ? ' is-ready' : ''}`}
      aria-label={value === 'notes' ? 'Notes — tap for ideas' : 'Ideas — tap for notes'}
      onClick={flip}
    >
      {thumb ? (
        <span
          className="tour-mode-seg-thumb"
          aria-hidden="true"
          style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }}
        />
      ) : null}
      <span
        ref={(n) => { optRefs.current.ideas = n; }}
        className={`tour-mode-seg-opt${value === 'ideas' ? ' active' : ''}`}
        aria-hidden="true"
      >
        <Icon name="idea" size={15} />
      </span>
      <span
        ref={(n) => { optRefs.current.notes = n; }}
        className={`tour-mode-seg-opt${value === 'notes' ? ' active' : ''}`}
        aria-hidden="true"
      >
        <Icon name="note" size={15} />
      </span>
    </button>
  );
}

export default function ContentTabPage(){
  useStoreTick();
  const { mode, ideaFilter, noteSearch } = contentState();
  const isNotes = mode === 'notes';
  const modeKey = isNotes ? 'notes' : 'ideas';
  const { shown: shownMode, fadeClass } = useContentModeCrossfade(modeKey);
  const shownNotes = shownMode === 'notes';
  const title = shownNotes ? 'Notes' : 'Ideas';
  let sub = '';
  try{
    sub = shownNotes ? (call('notesSub') || '') : (call('ideasSub') || '');
  }catch(err){
    console.error('content tab subtitle', err);
  }
  const searchTimer = useRef<any>(null);

  useEffect(() => () => {
    clearTimeout(searchTimer.current);
    call('deselectIdea');
  }, []);

  const onSearch = (v: any) => {
    call('setNoteSearchQuiet', v);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      const n = notifyStore;
      if(typeof n === 'function') n();
      else if(typeof window !== 'undefined' && window.OperateReact?.refreshContentTab) window.OperateReact.refreshContentTab();
    }, 120);
  };

  return (
    <div className="tab-page" id="content-mode-page">
      <div className="tab-page-sticky">
        <div className="lg-header">
          <div className={`shows-mode-crossfade ${fadeClass}`}>
            <div className="lg-title" id="content-mode-title">{title}</div>
            <div className="lg-sub" id="content-mode-sub">{sub}</div>
          </div>
          <div id="content-mode-actions" className="shows-header-actions">
            <ContentModeToggle mode={isNotes ? 'notes' : 'ideas'} />
            <button
              type="button"
              className="btn cta shows-header-add shows-header-add-icon"
              aria-label={isNotes ? 'Add note' : 'Add idea'}
              onClick={() => isNotes ? call('sheetNoteAddChoice') : call('sheetIdea')}
            >
              <Icon name="plus" size={22} />
            </button>
          </div>
        </div>
      </div>
      <div className="screen-pad tab-page-body" id="content-mode-panel">
        <div className={`shows-mode-crossfade ${fadeClass}`}>
          {shownNotes ? (
            <>
              <NotesControls search={noteSearch} onSearch={onSearch} />
              <div id="notes-list-body" style={{ marginTop: 8 }}>
                <NotesBody search={noteSearch} />
              </div>
            </>
          ) : (
            <>
              <IdeasControls filter={ideaFilter} />
              <div className="section" style={{ marginTop: 8 }}>
                <IdeasBody filter={ideaFilter} />
              </div>
            </>
          )}
        </div>
        <div className="spacer" />
      </div>
    </div>
  );
}
