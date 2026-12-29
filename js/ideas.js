/* ============================================================
   IDEAS
   ============================================================ */
let ideaFilter = 'all';
let selectedIdeaId = null;
var ideasStale = false; // true once the tab has rendered — suppresses the entrance animation on re-render so nothing jumps
let contentMode = 'ideas'; // 'ideas' | 'notes' — the two views under the merged Ideas / Notes section
Object.defineProperty(window, 'contentMode', {
    get() { return contentMode; },
    set(v) { contentMode = v; },
    configurable: true
});
Object.defineProperty(window, 'selectedIdeaId', {
    get() { return selectedIdeaId; },
    set(v) { selectedIdeaId = v; },
    configurable: true
});
function getContentTabState() {
    return {
        mode: contentMode,
        ideaFilter,
        noteSearch: (typeof noteSearch !== 'undefined' ? noteSearch : ''),
        selectedIdeaId
    };
}
function reactAppLive() {
    return typeof OperateReact !== 'undefined'
        && OperateReact
        && ((typeof OperateReact.isAppMounted === 'function' && OperateReact.isAppMounted())
            || (typeof OperateReact.isShellMounted === 'function' && OperateReact.isShellMounted()));
}
function reactOwnsView() {
    const view = document.getElementById('view');
    return !!(view && view.dataset && view.dataset.reactOutlet);
}
function reactContentLive() {
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.isContentTabMounted === 'function') {
        return !!OperateReact.isContentTabMounted();
    }
    const onIdeasTab = !!(document.getElementById('content-mode-page')
        || (typeof store !== 'undefined' && store.tab === 'ideas' && !overlay));
    return (reactAppLive() || reactOwnsView()) && onIdeasTab;
}
function refreshContentTabView() {
    if (reactContentLive() || reactAppLive() || reactOwnsView()) {
        if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.refreshContentTab === 'function') {
            OperateReact.refreshContentTab();
        }
        else if (typeof notifyStore === 'function') {
            notifyStore();
        }
        if (typeof setFab === 'function')
            setFab();
        return true;
    }
    return false;
}
function flipContentMode() {
    setContentMode(contentMode === 'notes' ? 'ideas' : 'notes');
}
function setContentMode(m) {
    if (contentMode === m)
        return;
    contentMode = m;
    ideasStale = false;
    haptic();
    if (typeof saveNavState === 'function')
        saveNavState();
    deselectIdea();
    if (refreshContentTabView())
        return;
    if (typeof swapContentModePanel === 'function' && swapContentModePanel())
        return;
    renderView();
}
function contentModeMeta() {
    const isNotes = contentMode === 'notes';
    const inFolder = !!(overlay && overlay.type === 'noteFolder' && overlay.id);
    const addAction = isNotes
        ? (inFolder ? `sheetNoteAddChoice('${overlay.id}')` : 'sheetNoteAddChoice()')
        : 'sheetIdea()';
    return {
        title: isNotes ? 'Notes' : 'Content',
        sub: isNotes ? notesSub() : ideasSub(),
        headBtn: `<button type="button" class="btn cta shows-header-add shows-header-add-icon" aria-label="${isNotes ? 'Add note' : 'Add idea'}" onclick="${addAction}">${ICON.plus(22)}</button>`
    };
}
function contentModePanelInner() {
    const isNotes = contentMode === 'notes';
    if (isNotes) {
        return `${notesControls()}<div id="notes-list-body" style="margin-top:8px">${notesListBody()}</div>`;
    }
    return `${ideasControls()}<div class="section" style="margin-top:8px">${ideasListBody()}</div>`;
}
function syncContentModeSegThumb() {
    const seg = document.getElementById('content-mode-seg');
    if (!seg || !seg.classList.contains('tour-mode-seg'))
        return;
    const isNotes = contentMode === 'notes';
    const opts = seg.querySelectorAll('.tour-mode-seg-opt');
    opts.forEach((el, i) => { el.classList.toggle('active', isNotes ? i === 1 : i === 0); });
    const active = opts[isNotes ? 1 : 0];
    let thumb = seg.querySelector('.tour-mode-seg-thumb');
    if (!thumb) {
        thumb = document.createElement('span');
        thumb.className = 'tour-mode-seg-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        seg.insertBefore(thumb, seg.firstChild);
    }
    if (active && thumb) {
        thumb.style.transform = `translateX(${active.offsetLeft}px)`;
        thumb.style.width = `${active.offsetWidth}px`;
    }
    seg.classList.add('is-ready');
    seg.setAttribute('aria-label', isNotes ? 'Notes — tap for content' : 'Content — tap for notes');
}
function contentModeSegHtml() {
    const isNotes = contentMode === 'notes';
    return `<button type="button" class="tour-mode-seg shows-mode-seg-icons" id="content-mode-seg" aria-label="${isNotes ? 'Notes — tap for content' : 'Content — tap for notes'}" onclick="flipContentMode()">
    <span class="tour-mode-seg-opt ${isNotes ? '' : 'active'}">${ICON.idea(15)}</span>
    <span class="tour-mode-seg-opt ${isNotes ? 'active' : ''}">${ICON.note(15)}</span>
  </button>`;
}
function contentHeaderActionsHtml() {
    return `<div class="shows-header-actions">${contentModeSegHtml()}${contentModeMeta().headBtn}</div>`;
}
function refreshContentModeChrome() {
    const meta = contentModeMeta();
    const title = document.getElementById('content-mode-title');
    const sub = document.getElementById('content-mode-sub');
    const actions = document.getElementById('content-mode-actions');
    if (title)
        title.textContent = meta.title;
    if (sub)
        sub.textContent = meta.sub;
    if (actions)
        actions.innerHTML = contentHeaderActionsHtml();
    requestAnimationFrame(() => { if (typeof syncContentModeSegThumb === 'function')
        syncContentModeSegThumb(); });
}
function swapContentModePanel() {
    if (reactOwnsView() || reactAppLive())
        return false;
    const panel = document.getElementById('content-mode-panel');
    if (!panel || store.tab !== 'ideas' || overlay)
        return false;
    deselectIdea();
    panel.innerHTML = contentModePanelInner();
    refreshContentModeChrome();
    setFab();
    return true;
}
function ideasSub() { const toUse = sel.ideas().filter(i => !i.done).length; return 'Content to shoot · ' + toUse + ' waiting'; }
function ideaChips() {
    const all = sel.ideas();
    const typesPresent = [...new Set(all.map(i => i.type).filter(Boolean))];
    const chips = [{ k: 'all', l: 'All ' + all.length }, { k: 'active', l: 'To use' }, { k: 'done', l: 'Done' }, ...typesPresent.map(t => ({ k: t, l: (IDEA_TYPES[t] || IDEA_TYPES.other || { label: t }).label }))];
    return chips.map(c => `<button type="button" class="chip cta-filter-chip ${ideaFilter === c.k ? 'on' : ''}" onclick="setIdeaFilter('${c.k}')">${esc(c.l)}</button>`).join('');
}
function ideasControls() {
    return `
    ${pageIntro('ideas', 'Capture content ideas', 'Reels, hooks and captions live here. Tap ＋ to add one, then open it to link it to a show.')}
    <div class="chips shows-filter-chips" style="margin-top:2px">${ideaChips()}</div>`;
}
function ideasListBody() {
    deselectIdea();
    const SA = ideasStale ? '' : ' stagger';
    ideasStale = true;
    const all = sel.ideas();
    let list = all;
    if (ideaFilter === 'active')
        list = all.filter(i => !i.done);
    else if (ideaFilter === 'done')
        list = all.filter(i => i.done);
    else if (ideaFilter !== 'all')
        list = all.filter(i => i.type === ideaFilter);
    const grouped = (ideaFilter === 'all' || ideaFilter === 'active');
    const typeKey = i => IDEA_TYPES[i.type] ? i.type : 'other';
    const PRIO_RANK = { high: 0, med: 1, low: 2 };
    if (!list.length) {
        return `<div class="empty"><div class="ic">${ICON.idea(28)}</div><b>No ideas yet</b><span>Type above to capture a reel hook, caption or content plan — link it to a show later.</span><button class="btn secondary" style="margin-top:14px;max-width:240px" onclick="sheetIdea()">${ICON.plus(18)} New idea</button></div>`;
    }
    else if (grouped) {
        const active = list.filter(i => !i.done);
        const done = ideaFilter === 'all' ? list.filter(i => i.done) : [];
        const byType = t => active.filter(i => typeKey(i) === t).sort((a, b) => (PRIO_RANK[a.prio] ?? 1) - (PRIO_RANK[b.prio] ?? 1));
        return Object.entries(IDEA_TYPES).map(([t, def]) => {
            const g = byType(t);
            if (!g.length)
                return '';
            return `<div class="prio-head"><span class="pd" style="background:${def.color}"></span>${def.label} · ${g.length}</div><div class="idea-grid${SA}">${g.map(ideaCard).join('')}</div>`;
        }).join('') + (done.length ? `<div class="prio-head"><span class="pd" style="background:var(--text-3)"></span>Done · ${done.length}</div><div class="idea-grid">${done.map(ideaCard).join('')}</div>` : '');
    }
    else {
        return `<div class="idea-grid${SA}">${list.map(ideaCard).join('')}</div>`;
    }
}
function setIdeaFilter(k) { ideaFilter = k; haptic(); if (refreshContentTabView())
    return; renderView(); }
/* Tap a card to select it in place — no navigation. A floating bar with
   Edit / Done / Delete appears; tap the same card (or ✕) to deselect. */
function toggleIdeaSelect(ev, id) {
    if (ev && ev.target && ev.target.closest && ev.target.closest('.idea-sel-btn'))
        return;
    if (ev && typeof ev.stopPropagation === 'function')
        ev.stopPropagation();
    if (selectedIdeaId === id) {
        deselectIdea();
        return;
    }
    selectedIdeaId = id;
    if (reactContentLive()) {
        if (typeof notifyStore === 'function')
            notifyStore();
        showIdeaActionBar(id);
        haptic();
        return;
    }
    document.querySelectorAll('.idea.sel').forEach(c => c.classList.remove('sel'));
    const card = document.querySelector(`.idea[data-idea="${id}"]`);
    if (card)
        card.classList.add('sel');
    showIdeaActionBar(id);
    haptic();
}
function deselectIdea() {
    const had = selectedIdeaId;
    selectedIdeaId = null;
    document.querySelectorAll('.idea.sel').forEach(c => c.classList.remove('sel'));
    const bar = document.getElementById('idea-actionbar');
    if (bar)
        bar.remove();
    if (had && reactContentLive() && typeof notifyStore === 'function')
        notifyStore();
}
function showIdeaActionBar(id) {
    const i = store.ideas.find(x => x.id === id);
    if (!i)
        return;
    let bar = document.getElementById('idea-actionbar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'idea-actionbar';
        (document.getElementById('app') || document.body).appendChild(bar);
    }
    bar.innerHTML = `
    <button onclick="deselectIdea();sheetIdea('${id}')">${ICON.edit(18)}<span>Edit</span></button>
    <button onclick="toggleIdeaDone('${id}')">${ICON.check(19)}<span>${i.done ? 'To use' : 'Done'}</span></button>
    <button class="danger" onclick="confirmDeleteIdeaInline('${id}')">${ICON.trash(18)}<span>Delete</span></button>
    <button class="close" onclick="deselectIdea()">${ICON.x(17)}</button>`;
    requestAnimationFrame(() => bar.classList.add('on'));
}
function confirmDeleteIdeaInline(iid) {
    confirmSheet('Delete idea?', 'This can\'t be undone.', 'Delete', () => {
        store.ideas = store.ideas.filter(x => x.id !== iid);
        if (typeof deleteIdeaNow === 'function')
            deleteIdeaNow(iid);
        else
            persist('ideas', iid);
        deselectIdea();
        renderView();
        toast('Idea deleted', 'trash');
    }, true);
}
/* Show picker for linking ideas — search + dropdown grouped by month. */
let ideaShowPickSearch = '';
let ideaShowPickCtx = null;
let ideaShowPickT;
function ideaShowSelectOptionsHtml(q, selectedId) {
    let list = sel.events().slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const query = (q || '').toLowerCase().trim();
    if (query) {
        list = list.filter(e => `${e.venue || ''} ${e.city || ''} ${e.country || ''} ${e.date || ''} ${fmtDate(e.date)} ${fmtDayDate(e.date)}`.toLowerCase().includes(query));
    }
    if (!list.length) {
        return `<option value="">${query ? 'No matching shows' : 'No shows yet'}</option>`;
    }
    const groups = groupShowsByMonth(list);
    let html = `<option value="">Not linked</option>`;
    groups.forEach(g => {
        html += `<optgroup label="${esc(g.label)}">`;
        g.items.forEach(e => {
            const show = esc(e.venue || 'Untitled show');
            const location = esc([e.city, e.country].filter(Boolean).join(', ') || '—');
            const when = esc(fmtDayDate(e.date) || '—');
            const label = `${show} · ${location} · ${when}`;
            html += `<option value="${e.id}"${selectedId === e.id ? ' selected' : ''}>${label}</option>`;
        });
        html += `</optgroup>`;
    });
    return html;
}
function openIdeaShowPicker(iid) {
    ideaShowPickSearch = '';
    ideaShowPickCtx = { iid };
    const i = store.ideas.find(x => x.id === iid);
    openSheetReact('Link to a show', 'idea.showPicker', { iid, selectedId: i?.eventId || null });
    setTimeout(() => { const el = document.getElementById('idea-show-pick-search'); if (el)
        el.focus(); }, 320);
}
function debouncedIdeaShowPick() {
    clearTimeout(ideaShowPickT);
    ideaShowPickT = setTimeout(refreshIdeaShowPicker, 160);
}
function refreshIdeaShowPicker() {
    const ctx = ideaShowPickCtx;
    const selEl = document.getElementById('idea-show-pick-select');
    if (!selEl || !ctx)
        return;
    const searchEl = document.getElementById('idea-show-pick-search');
    const pos = searchEl ? searchEl.selectionStart : 0;
    const selected = selEl.value || null;
    selEl.innerHTML = ideaShowSelectOptionsHtml(ideaShowPickSearch, selected);
    if (searchEl) {
        searchEl.focus();
        try {
            searchEl.setSelectionRange(pos, pos);
        }
        catch (e) { }
    }
}
function confirmIdeaShowPick() {
    const ctx = ideaShowPickCtx;
    const eventId = document.getElementById('idea-show-pick-select')?.value || null;
    if (!ctx || !eventId) {
        toast('Choose a show', 'x');
        return;
    }
    pickIdeaShow(ctx.iid, eventId);
}
function pickIdeaShow(iid, eventId) {
    doAttachIdea(iid, 'event', eventId);
}
function debouncedIdeaEventSelect() {
    clearTimeout(ideaShowPickT);
    ideaShowPickT = setTimeout(refreshIdeaEventSelect, 160);
}
function refreshIdeaEventSelect() {
    const selEl = document.getElementById('id-event');
    if (!selEl)
        return;
    const searchEl = document.getElementById('id-event-search');
    const pos = searchEl ? searchEl.selectionStart : 0;
    const selected = selEl.value || null;
    const q = searchEl?.value || '';
    selEl.innerHTML = ideaShowSelectOptionsHtml(q, selected);
    if (searchEl) {
        searchEl.focus();
        try {
            searchEl.setSelectionRange(pos, pos);
        }
        catch (e) { }
    }
}
function attachIdeaTo(iid, kind) {
    if (kind === 'event') {
        const evs = sel.events();
        if (!evs.length) {
            toast('No shows yet', 'x');
            return;
        }
        openIdeaShowPicker(iid);
    }
    else {
        const trips = sel.trips().filter(t => !t.archived);
        if (!trips.length) {
            toast('No trips yet', 'x');
            return;
        }
        openSheetReact('Use on which trip?', 'idea.tripPicker', { iid, trips });
    }
}
function doAttachIdea(iid, kind, id) {
    const i = store.ideas.find(x => x.id === iid);
    if (kind === 'event') {
        i.eventId = id;
        i.tripId = null;
    }
    else {
        i.tripId = id;
        i.eventId = null;
    }
    persist('ideas', iid);
    closeSheet();
    renderView();
    toast('Linked', 'check');
}
function detachIdea(iid) { const i = store.ideas.find(x => x.id === iid); i.eventId = null; i.tripId = null; persist('ideas', iid); renderView(); toast('Unlinked', 'check'); }
function attachIdeaPickForEvent(eid) {
    const avail = sel.ideas().filter(i => i.eventId !== eid);
    openSheetReact('Add a content idea', 'idea.attach', { eid, ideas: avail });
}
/* ============================================================
   IDEA — create / edit
   ============================================================ */
function sheetIdea(iid) {
    if (chooseOrganisationForEdit(() => sheetIdea(iid), (store.ideas || []).find(row => row.id === iid)))
        return;
    const i = iid ? store.ideas.find(x => x.id === iid) : null;
    openSheetReact(iid ? 'Edit idea' : 'New idea', 'idea.edit', { iid, idea: i });
}
function chipPick(el) { el.parentElement.querySelectorAll('.chip').forEach(c => { c.classList.remove('on'); c.style.cssText = ''; }); el.classList.add('on'); const col = IDEA_TYPES[el.dataset.v].color; el.style.cssText = `background:${col};color:#fff;border-color:${col}`; haptic(); }
function getChip(id) { const el = document.querySelector('#' + id + ' .chip.on'); return el ? el.dataset.v : 'reel'; }
function saveIdea(iid) {
    const title = val('id-title');
    if (!title) {
        toast('Describe the idea', 'x');
        return;
    }
    const evSel = document.getElementById('id-event');
    const eventId = evSel ? (evSel.value || null) : null;
    const data = { title, type: getChip('id-type'), prio: getSeg('id-prio') || 'med', note: rawVal('id-note') };
    withButton($('#id-save'), () => {
        let ideaId = iid;
        if (iid) {
            const idea = store.ideas.find(x => x.id === iid);
            Object.assign(idea, data);
            // Linking to a show clears any trip link; "Not linked" only clears a show link
            if (eventId) {
                idea.eventId = eventId;
                idea.tripId = null;
            }
            else {
                idea.eventId = null;
            }
        }
        else {
            ideaId = uid('idea');
            store.ideas.push(Object.assign({ id: ideaId, done: false, created: nowMs(), eventId, tripId: null }, data));
        }
        persist('ideas', ideaId);
        if (typeof pushIdeaNow === 'function') {
            const idea = store.ideas.find(x => x.id === ideaId);
            if (idea)
                pushIdeaNow(idea);
        }
        closeSheet();
        renderView();
    }, iid ? 'Idea updated' : 'Idea saved');
}
function editIdea(iid) { back(); setTimeout(() => sheetIdea(iid), 60); }
function toggleIdeaDoneFromCard(ev, iid) {
    if (ev) {
        ev.stopPropagation();
        ev.preventDefault();
    }
    toggleIdeaDone(iid);
}
function toggleIdeaDone(iid) {
    const i = store.ideas.find(x => x.id === iid);
    if (!i)
        return;
    i.done = !i.done;
    persist('ideas', iid);
    if (typeof pushIdeaNow === 'function')
        pushIdeaNow(i);
    const hideAfterToggle = (ideaFilter === 'active' && i.done) || (ideaFilter === 'done' && !i.done);
    if (hideAfterToggle) {
        const keepSel = selectedIdeaId;
        softRender();
        if (keepSel === iid) {
            const card = document.querySelector(`.idea[data-idea="${iid}"]`);
            if (card) {
                card.classList.add('sel');
                showIdeaActionBar(iid);
            }
            else
                deselectIdea();
        }
    }
    else {
        const card = document.querySelector(`.idea[data-idea="${iid}"]`);
        if (card)
            card.classList.toggle('is-done', !!i.done);
        if (selectedIdeaId === iid)
            showIdeaActionBar(iid);
    }
    toast(i.done ? 'Marked done' : 'Back in the list', i.done ? 'check' : 'arrowUp');
}
function saveIdeaNote(iid, v) {
    const i = store.ideas.find(x => x.id === iid);
    if (i) {
        i.note = v;
        persist('ideas', iid);
        if (typeof pushIdeaNow === 'function')
            pushIdeaNow(i);
    }
}
