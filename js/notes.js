/* ============================================================
   NOTES — folders (UUID) + unfiled notes
   ============================================================ */
let noteSearch = '';
function setNoteSearchQuiet(v) {
    noteSearch = String(v == null ? '' : v);
}
function notesSub() {
    const all = (typeof sel !== 'undefined' && sel.notes) ? sel.notes() : [];
    const folders = (typeof sel !== 'undefined' && sel.noteFolders) ? sel.noteFolders() : [];
    return all.length + ' note' + (all.length !== 1 ? 's' : '') + (folders.length ? ' · ' + folders.length + ' folder' + (folders.length !== 1 ? 's' : '') : '') + ' · free-form text';
}
function notesControls() {
    return `
    ${pageIntro('notes', 'Your notepad', 'Set lists, rider reminders, track IDs — anything text-based. Open a folder to browse its notes, or keep notes unfiled below.')}
    ${tabBlurb('Search by title or body. Tap + to add a note or folder.')}
    <div class="searchbar"><span class="ic">${ICON.search(18)}</span><input placeholder="Search notes" value="${esc(noteSearch)}" oninput="noteSearch=this.value;debouncedNotes()"></div>`;
}
function notesListBody() {
    const q = noteSearch.toLowerCase().trim();
    const searching = !!q;
    const folders = sel.noteFolders();
    const unfiled = sel.unfiledNotes();
    if (!searching && !folders.length && !unfiled.length) {
        return `<div class="empty"><div class="ic">${ICON.note(28)}</div><b>No notes yet</b><span>Set notes, rider reminders, track IDs — tap + to add a note or folder.</span>
      <button class="btn secondary" style="margin-top:14px;max-width:220px" onclick="sheetNoteAddChoice()">${ICON.plus(18)} Add</button>
    </div>`;
    }
    const folderItems = searching
        ? folders.filter(f => (f.name || '').toLowerCase().includes(q))
        : folders;
    const noteItems = searching
        ? sel.notes().filter(n => (n.title + ' ' + n.body + ' ' + (n.folder || '')).toLowerCase().includes(q))
        : unfiled;
    const folderRows = folderItems.map(f => {
        const count = sel.notesInFolder(f.id).length;
        return `<div class="row" onclick="openView('noteFolder','${f.id}')">
      <div class="ic" style="background:var(--card-2);color:var(--text-2)">${ICON.folder(17)}</div>
      <div class="body"><b>${esc(f.name || 'Folder')}</b><span>${count} note${count !== 1 ? 's' : ''}</span></div>
      <div class="trail">${ICON.chevR(15)}</div>
    </div>`;
    }).join('');
    const folderSection = (searching || folders.length) ? `
    <div class="section">
      <div class="section-head"><div class="section-title" style="font-size:16px">Folders</div></div>
      ${folderItems.length
        ? `<div class="card flush">${folderRows}</div>`
        : `<div class="hint" style="margin-top:4px">${searching ? 'No matching folders.' : 'No folders yet.'}</div>`}
    </div>` : '';
    const notesBlock = noteItems.length
        ? `<div class="card flush stagger">${noteItems.map(noteRowFull).join('')}</div>`
        : `<div class="hint" style="margin-top:4px">${searching ? 'No matching notes.' : 'No unfiled notes — open a folder or tap +.'}</div>`;
    return `
    ${folderSection}
    <div class="section" style="margin-top:${folderSection ? '12px' : '0'}">
      <div class="section-head"><div class="section-title" style="font-size:16px">Notes</div></div>
      ${notesBlock}
    </div>`;
}
function refreshNotesList() {
    const R = (typeof OperateReact !== 'undefined') ? OperateReact : null;
    const appLive = !!(R && ((typeof R.isAppMounted === 'function' && R.isAppMounted())
        || (typeof R.isShellMounted === 'function' && R.isShellMounted())));
    const viewOwned = !!(document.getElementById('view') && document.getElementById('view').dataset.reactOutlet);
    if (R) {
        const contentLive = (typeof R.isContentTabMounted === 'function' && R.isContentTabMounted())
            || ((appLive || viewOwned) && document.getElementById('content-mode-page'));
        if (contentLive) {
            if (typeof R.refreshContentTab === 'function')
                R.refreshContentTab();
            else if (typeof notifyStore === 'function')
                notifyStore();
            return;
        }
        const folderLive = (typeof R.isNoteFolderMounted === 'function' && R.isNoteFolderMounted())
            || ((appLive || viewOwned) && overlay && overlay.type === 'noteFolder');
        if (folderLive) {
            if (typeof R.refreshNoteFolder === 'function')
                R.refreshNoteFolder();
            else if (typeof notifyStore === 'function')
                notifyStore();
            return;
        }
        if (appLive || viewOwned) {
            if (typeof notifyStore === 'function')
                notifyStore();
            return;
        }
    }
    const list = document.getElementById('notes-list-body');
    if (!list) {
        if (typeof renderView === 'function')
            renderView();
        return;
    }
    const screen = document.getElementById('screen');
    const scrollY = screen ? screen.scrollTop : 0;
    list.innerHTML = notesListBody();
    if (screen)
        screen.scrollTop = scrollY;
}
let notesT;
function debouncedNotes() {
    clearTimeout(notesT);
    notesT = setTimeout(refreshNotesList, 160);
}
function noteRowFull(n, opts = {}) {
    const preview = (n.body || '').split('\n').filter(Boolean)[0] || 'No additional text';
    const showFolderTag = opts.showFolderTag !== false && !opts.inFolder && sel.noteBelongsToFolder(n);
    return `<div class="note-row" onclick="openView('note','${n.id}')">
    <div style="display:flex;align-items:center;gap:8px"><b style="flex:1">${esc(n.title || 'Untitled')}</b>${showFolderTag ? `<span class="tag" style="background:var(--card-2);color:var(--text-3)">${esc(n.folder || '')}</span>` : ''}</div>
    <span class="meta"><span class="dt">${timeAgo(n.updated)}</span> · ${esc(preview.slice(0, 60))}</span>
  </div>`;
}
/* ============================================================
   FOLDERS
   ============================================================ */
function promptCreateNoteFolder() {
    promptSheet('New folder', 'e.g. Riders', function (v) {
        createNoteFolder(v);
    });
}
function createNoteFolder(name) {
    if (chooseOrganisationForEdit(() => createNoteFolder(name)))
        return;
    const trimmed = (name || '').trim();
    if (!trimmed) {
        toast('Type a folder name', 'x');
        return null;
    }
    const existing = (store.noteFolders || []).find(f => (f.name || '').toLowerCase() === trimmed.toLowerCase());
    if (existing) {
        toast('Folder already exists', 'folder');
        return existing;
    }
    const f = { id: uid('nf'), name: trimmed, sortOrder: (store.noteFolders || []).length };
    if (typeof persistNoteFolderLocal === 'function')
        persistNoteFolderLocal(f);
    else {
        if (!store.noteFolders)
            store.noteFolders = [];
        store.noteFolders.push(f);
        db.write(store);
    }
    if (typeof pushNoteFolderNow === 'function')
        pushNoteFolderNow(f);
    toast('Folder created', 'folder');
    if (typeof refreshNotesList === 'function')
        refreshNotesList();
    else if (typeof renderView === 'function')
        renderView();
    return f;
}
/* ============================================================
   NOTE — create + live edit (instant cloud write when online)
   ============================================================ */
function sheetNoteAddChoice(folderId) {
    const noteAction = folderId ? `sheetNote('${folderId}')` : 'sheetNote()';
    openSheetReact('Add', 'note.addChoice', { folderId });
}
function sheetNote(folderId) {
    if (chooseOrganisationForEdit(() => sheetNote(folderId), folderId ? sel.noteFolder(folderId) : null))
        return;
    const folder = folderId ? sel.noteFolder(folderId) : null;
    const n = {
        id: uid('note'),
        title: '',
        folderId: folder ? folder.id : null,
        folder: folder ? folder.name : '',
        body: '',
        updated: nowMs(),
        created: nowMs()
    };
    store.notes.push(n);
    if (typeof persistNoteLocal === 'function')
        persistNoteLocal(n);
    else
        db.write(store);
    openView('note', n.id);
    if (typeof pushNoteNow === 'function')
        pushNoteNow(n);
    setTimeout(() => { const el = $('#note-title'); if (el)
        el.focus(); }, 80);
}
function liveNoteTitle(id, v) {
    const n = store.notes.find(x => x.id === id);
    if (!n)
        return;
    n.title = v;
    n.updated = nowMs();
    if (typeof persistNoteLocal === 'function')
        persistNoteLocal(n);
    else
        db.write(store);
    if (typeof pushNoteNow === 'function')
        pushNoteNow(n);
}
function assignNoteFolder(noteId, folderId) {
    const n = store.notes.find(x => x.id === noteId);
    if (!n)
        return;
    if (!folderId) {
        n.folderId = null;
        n.folder = '';
    }
    else {
        const f = sel.noteFolder(folderId);
        if (!f)
            return;
        n.folderId = f.id;
        n.folder = f.name || '';
    }
    n.updated = nowMs();
    if (typeof persistNoteLocal === 'function')
        persistNoteLocal(n);
    else
        db.write(store);
    if (typeof pushNoteNow === 'function')
        pushNoteNow(n);
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.isNoteDetailMounted === 'function' && OperateReact.isNoteDetailMounted()) {
        if (typeof OperateReact.refreshNoteDetail === 'function')
            OperateReact.refreshNoteDetail();
        else if (typeof notifyStore === 'function')
            notifyStore();
        return;
    }
    if (typeof refreshNotesList === 'function')
        refreshNotesList();
    else if (typeof renderView === 'function')
        renderView();
}
function normalizeNotesFolderIds() {
    if (!store?.notes?.length)
        return;
    let changed = false;
    store.notes.forEach(n => {
        if (!n || n.folderId)
            return;
        const f = sel.noteFolderByName(n.folder);
        if (!f)
            return;
        n.folderId = f.id;
        n.folder = f.name || n.folder || '';
        changed = true;
    });
    if (changed)
        db.write(store);
}
function sheetMoveNoteToFolder(noteId) {
    const n = store.notes.find(x => x.id === noteId);
    if (!n)
        return;
    const folders = sel.noteFolders();
    const rows = [
        `<div class="row" onclick="closeSheet();assignNoteFolder('${noteId}',null)">
      <div class="ic" style="background:var(--card-2);color:var(--text-3)">${ICON.note(17)}</div>
      <div class="body"><b>No folder</b><span>Keep this note unfiled</span></div>
      ${!n.folderId ? '<span class="tag">Current</span>' : ICON.chevR(15)}
    </div>`
    ].concat(folders.map(f => `<div class="row" onclick="closeSheet();assignNoteFolder('${noteId}','${f.id}')">
      <div class="ic" style="background:var(--card-2);color:var(--text-2)">${ICON.folder(17)}</div>
      <div class="body"><b>${esc(f.name || 'Folder')}</b><span>${sel.notesInFolder(f.id).length} notes</span></div>
      ${n.folderId === f.id ? '<span class="tag">Current</span>' : ICON.chevR(15)}
    </div>`));
    openSheetReact('Move to folder', 'note.moveFolder', { noteId, folders });
}
function promptNewFolderForNote(noteId) {
    promptSheet('New folder', 'e.g. Riders', function (v) {
        const f = createNoteFolder(v);
        if (f)
            assignNoteFolder(noteId, f.id);
    });
}
function liveNoteBody(id, v) {
    const n = store.notes.find(x => x.id === id);
    if (!n)
        return;
    n.body = v;
    n.updated = nowMs();
    if (typeof persistNoteLocal === 'function')
        persistNoteLocal(n);
    else
        db.write(store);
    if (typeof pushNoteNow === 'function')
        pushNoteNow(n);
}
function saveNoteAndBack(id) {
    const n = store.notes.find(x => x.id === id);
    if (n && !n.title.trim() && !n.body.trim()) {
        store.notes = store.notes.filter(x => x.id !== id);
        db.write(store);
        if (typeof deleteNoteNow === 'function')
            deleteNoteNow(id);
    }
    else if (n && typeof pushNoteNow === 'function') {
        pushNoteNow(n);
    }
    back();
}
function confirmDeleteNote(id) {
    confirmSheet('Delete note?', 'This can\'t be undone.', 'Delete note', () => {
        store.notes = store.notes.filter(x => x.id !== id);
        db.write(store);
        if (typeof deleteNoteNow === 'function')
            deleteNoteNow(id);
        back();
        toast('Note deleted', 'trash');
    }, true);
}
