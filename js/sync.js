/* Debounced push + Realtime pull */
let syncTimer = null;
let reloadTimer = null;
let localRebuildTimer = null;
let fullReconcileTimer = null;
let realtimeChannel = null;
let realtimeChannels = [];
let mergedOrgRefreshTimers = {};
let syncStatus = 'off';
let syncLastSync = 0;
let lastRemotePullAt = 0;
let focusListenersBound = false;
/* Skip focus cloud pulls when we already synced recently — realtime covers live edits. */
const FOCUS_PULL_MIN_MS = 45000;
function syncAuthOk() {
    if (!isSupabaseConfigured())
        return false;
    if (isDevHardwireMode())
        return true;
    if (!isSyncEnabled())
        return false;
    if (getAllowedUserId() && (!authUser || !isAllowedUser(authUser)))
        return false;
    if (isAuthRequired() && !authUser)
        return false;
    return true;
}
/* Push dirty local edits to cloud — only in a single-org workspace. */
function syncActive() {
    if (store && store.multiOrgView)
        return false;
    if (!syncAuthOk() || !currentOrgId)
        return false;
    return true;
}
/* Pull + realtime — single org or every org in the multi-org view. */
function syncReceiveActive() {
    if (!syncAuthOk())
        return false;
    if (store && store.multiOrgView) {
        return !!(store.viewOrgIds && store.viewOrgIds.length);
    }
    return !!currentOrgId;
}
function syncNoteRemotePull() { lastRemotePullAt = Date.now(); }
function syncStatusLabel() {
    if (store && store.multiOrgView) {
        const n = (store.viewOrgIds && store.viewOrgIds.length) || 0;
        if (!syncReceiveActive())
            return 'Viewing ' + n + ' organisations';
        if (syncStatus === 'syncing')
            return 'Syncing ' + n + ' organisations…';
        if (syncStatus === 'error')
            return 'Sync error · ' + n + ' organisations';
        if (syncStatus === 'offline')
            return 'Offline · will retry';
        if (syncStatus === 'synced' && syncLastSync)
            return n + ' organisations · ' + timeAgo(syncLastSync);
        return n + ' organisations · connected';
    }
    if (!isSupabaseConfigured())
        return 'Local only';
    const orgLabel = (typeof getHardcodedOrgName === 'function' && currentOrgId)
        ? getHardcodedOrgName(currentOrgId)
        : ((store && store.organisationName) || '');
    if (isDevHardwireMode() && !currentOrgId)
        return 'Connecting…';
    if (isDevHardwireMode() && syncStatus === 'synced') {
        return (orgLabel || 'Synced') + (syncLastSync ? ' · ' + timeAgo(syncLastSync) : '');
    }
    if (isDevHardwireMode() && currentOrgId)
        return (orgLabel || 'Connected');
    if (!currentOrgId)
        return (isAuthRequired() || isSyncEnabled()) ? 'Sign in to sync' : 'Local only';
    if (syncStatus === 'syncing')
        return 'Syncing…';
    if (syncStatus === 'error')
        return (typeof syncDirty !== 'undefined' && syncDirty) ? 'Not saved — will retry' : 'Sync error';
    if (typeof syncDirty !== 'undefined' && syncDirty)
        return 'Unsaved changes…';
    if (syncStatus === 'synced')
        return 'Synced' + (syncLastSync ? ' · ' + timeAgo(syncLastSync) : '');
    if (syncStatus === 'offline')
        return 'Offline · will retry';
    return 'Connected';
}
function paintSyncLabels() {
    const label = syncStatusLabel();
    const el = document.getElementById('sync-status');
    if (el)
        el.textContent = label;
    const sub = document.getElementById('sync-row-sub');
    if (sub)
        sub.textContent = label;
    const last = document.getElementById('sync-last-sub');
    if (last)
        last.textContent = syncLastLabel();
}
function syncSetStatus(s) {
    syncStatus = s;
    paintSyncLabels();
}
function syncMarkLastSync() { syncLastSync = Date.now(); paintSyncLabels(); }
function syncLastLabel() {
    if (!syncLastSync)
        return 'Not yet';
    return typeof timeAgo === 'function' ? timeAgo(syncLastSync) : 'Recently';
}
function syncNeedsRetry() {
    return syncStatus === 'error' || syncStatus === 'offline' || !!syncDirty;
}
let syncDirty = false; // local changes not yet confirmed pushed
let syncRetryTimer = null;
let syncRetryDelay = 0;
function queueSync() {
    if (!syncActive())
        return;
    syncDirty = true; // mark dirty even mid-sync so nothing is missed
    if (dbRemoteLoading || dbSyncInProgress) {
        /* In-flight push should loop; also arm a retry so an edit that lands in
           the finish gap (after the loop check, before dbSyncInProgress clears)
           is never left dirty with no timer scheduled. */
        scheduleSyncRetry(600);
        return;
    }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
        if (currentOrgId)
            pushToSupabase(currentOrgId);
    }, 800);
}
/* Retry with backoff when a push fails (offline/flaky signal) or when a change
   arrived while a push was in flight — so local edits are never silently lost. */
function scheduleSyncRetry(delay) {
    if (delay == null) {
        syncRetryDelay = Math.min((syncRetryDelay || 2000) * 2, 60000);
    }
    else {
        syncRetryDelay = delay;
    }
    clearTimeout(syncRetryTimer);
    syncRetryTimer = setTimeout(() => {
        if (!syncDirty || !syncActive() || !currentOrgId)
            return;
        if (dbSyncInProgress || dbRemoteLoading) {
            /* Still busy — keep trying so a key-contact save during reload is not lost. */
            scheduleSyncRetry(Math.max(300, syncRetryDelay));
            return;
        }
        pushToSupabase(currentOrgId);
    }, syncRetryDelay);
}
let syncRetryBound = false;
function bindSyncRetry() {
    if (syncRetryBound)
        return;
    syncRetryBound = true;
    /* Reconnect / focus: flush the dirty set only — never force a full tour sync. */
    const kick = () => {
        if (!syncActive() || !currentOrgId)
            return;
        const hasDirty = (typeof isEmptyDirty === 'function')
            ? !isEmptyDirty(store && store._dirty)
            : !!syncDirty;
        if (!hasDirty && !syncDirty)
            return;
        if (typeof flushDirtyNow === 'function')
            flushDirtyNow();
        else
            scheduleSyncRetry(500);
    };
    window.addEventListener('online', kick);
    window.addEventListener('focus', kick);
    document.addEventListener('visibilitychange', () => { if (!document.hidden)
        kick(); });
}
function stopRealtime() {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (sb) {
        realtimeChannels.forEach(ch => {
            try {
                sb.removeChannel(ch);
            }
            catch (_) { }
        });
        if (realtimeChannel) {
            try {
                sb.removeChannel(realtimeChannel);
            }
            catch (_) { }
        }
    }
    realtimeChannels = [];
    realtimeChannel = null;
    Object.keys(mergedOrgRefreshTimers).forEach(k => {
        clearTimeout(mergedOrgRefreshTimers[k]);
        delete mergedOrgRefreshTimers[k];
    });
}
function editingInline() {
    const el = document.activeElement;
    return !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
}
function uiBusyForQuietSync() {
    return !!((typeof itineraryReviewActiveId !== 'undefined' && itineraryReviewActiveId) ||
        (typeof document !== 'undefined' && document.querySelector('#app .sheet')) ||
        (typeof sheetEl !== 'undefined' && sheetEl) ||
        (typeof dtPickerEl !== 'undefined' && dtPickerEl) ||
        editingInline());
}
function captureQuietUi() {
    const screen = document.getElementById('screen');
    return {
        scrollY: screen ? screen.scrollTop : 0,
        tab: store && store.tab,
        overlay: (typeof overlay !== 'undefined' && overlay)
            ? { type: overlay.type, id: overlay.id }
            : null
    };
}
/* Update on-screen data without resetting tab/detail/scroll when avoidable. */
function renderAfterQuietSync(ui) {
    if (typeof applySavedNavToStore === 'function')
        applySavedNavToStore();
    /* Overlay is module state (survives store replace). Re-assert if cleared mid-flight. */
    if (ui && ui.overlay && typeof overlay !== 'undefined' && !overlay) {
        overlay = { type: ui.overlay.type, id: ui.overlay.id };
    }
    if (typeof renderView === 'function') {
        renderView({ quiet: true, scrollY: ui ? ui.scrollY : undefined });
    }
    else if (typeof renderNav === 'function') {
        renderNav();
    }
}
function hasPendingDirtySync() {
    if (typeof isEmptyDirty === 'function')
        return !isEmptyDirty(store && store._dirty);
    return !!syncDirty;
}
function retryLocalRealtimeSoon() {
    clearTimeout(localRebuildTimer);
    localRebuildTimer = setTimeout(() => scheduleLocalRealtimeRefresh(), 700);
}
function scheduleMergedOrgRefresh(orgId) {
    if (!store?.multiOrgView || !orgId)
        return;
    const key = String(orgId);
    clearTimeout(mergedOrgRefreshTimers[key]);
    mergedOrgRefreshTimers[key] = setTimeout(() => {
        delete mergedOrgRefreshTimers[key];
        if (typeof refreshOrgInMergedView === 'function')
            refreshOrgInMergedView(key);
    }, 650);
}
function cancelScheduledReloads() {
    clearTimeout(reloadTimer);
    clearTimeout(localRebuildTimer);
    clearTimeout(fullReconcileTimer);
    reloadTimer = null;
    localRebuildTimer = null;
    fullReconcileTimer = null;
}
function focusPullTooSoon() {
    const sincePull = Date.now() - (lastRemotePullAt || 0);
    const sinceSync = Date.now() - (syncLastSync || 0);
    return sincePull < FOCUS_PULL_MIN_MS && sinceSync < FOCUS_PULL_MIN_MS;
}
function scheduleMergedRemoteReload(opts) {
    opts = opts || {};
    if (!store?.multiOrgView || !(store.viewOrgIds && store.viewOrgIds.length))
        return;
    if (Date.now() - lastPushAt < PUSH_ECHO_MS)
        return;
    if (opts.reason === 'focus' && focusPullTooSoon())
        return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(async () => {
        if (!store?.multiOrgView || !store.viewOrgIds?.length)
            return;
        if (dbRemoteLoading || dbSyncInProgress || uiBusyForQuietSync()) {
            scheduleMergedRemoteReload(opts);
            return;
        }
        if (Date.now() - lastPushAt < PUSH_ECHO_MS)
            return;
        if (opts.reason === 'focus' && focusPullTooSoon())
            return;
        const ui = captureQuietUi();
        const before = storeSnapshot();
        syncSetStatus('syncing');
        try {
            const ok = typeof reloadMergedOrganisationsQuiet === 'function'
                ? await reloadMergedOrganisationsQuiet(store.viewOrgIds, store._orgNames)
                : false;
            if (ok)
                syncNoteRemotePull();
            if (uiBusyForQuietSync()) {
                if (typeof applySavedNavToStore === 'function')
                    applySavedNavToStore();
                return;
            }
            if (ok && storeSnapshot() !== before)
                renderAfterQuietSync(ui);
            else if (typeof applySavedNavToStore === 'function')
                applySavedNavToStore();
            syncSetStatus('synced');
            syncMarkLastSync();
        }
        catch (e) {
            syncSetStatus('error');
        }
    }, 1400);
}
/* Full network pull — used on focus (throttled) and when a local rebuild is unsafe. */
function scheduleRemoteReload(opts) {
    opts = opts || {};
    if (store && store.multiOrgView) {
        scheduleMergedRemoteReload(opts);
        return;
    }
    if (Date.now() - lastPushAt < PUSH_ECHO_MS)
        return;
    if (opts.reason === 'focus' && focusPullTooSoon())
        return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(async () => {
        if (store && store.multiOrgView)
            return;
        if (!currentOrgId)
            return;
        if (dbRemoteLoading || dbSyncInProgress || uiBusyForQuietSync()) {
            scheduleRemoteReload(opts);
            return;
        }
        if (Date.now() - lastPushAt < PUSH_ECHO_MS)
            return;
        if (store && store.multiOrgView)
            return;
        if (opts.reason === 'focus' && focusPullTooSoon())
            return;
        const ui = captureQuietUi();
        const before = storeSnapshot();
        try {
            await loadFromSupabase(currentOrgId);
            lastRemotePullAt = Date.now();
            if (uiBusyForQuietSync()) {
                if (typeof applySavedNavToStore === 'function')
                    applySavedNavToStore();
                return;
            }
            if (storeSnapshot() !== before)
                renderAfterQuietSync(ui);
            else if (typeof applySavedNavToStore === 'function')
                applySavedNavToStore();
            syncSetStatus('synced');
            syncMarkLastSync();
        }
        catch (e) {
            syncSetStatus('error');
        }
    }, 1400);
}
/* Realtime: patch is already applied — rebuild from memory first (no store replace,
   so the current tab/detail cannot jump). Fall back to full pull if dirty or rebuild fails.
   A slower full reconcile catches any patch drift. */
function scheduleLocalRealtimeRefresh() {
    if (store && store.multiOrgView)
        return;
    if (Date.now() - lastPushAt < PUSH_ECHO_MS)
        return;
    clearTimeout(localRebuildTimer);
    localRebuildTimer = setTimeout(async () => {
        if (!currentOrgId)
            return;
        if (dbRemoteLoading || dbSyncInProgress || uiBusyForQuietSync()) {
            /* Wait and retry locally — do not escalate every collision into a cloud pull. */
            retryLocalRealtimeSoon();
            return;
        }
        if (Date.now() - lastPushAt < PUSH_ECHO_MS)
            return;
        if (hasPendingDirtySync() || !store?.v2 || typeof rebuildViewFromLocalV2 !== 'function') {
            scheduleRemoteReload();
            return;
        }
        const ui = captureQuietUi();
        const before = storeSnapshot();
        dbRemoteLoading = true;
        try {
            await rebuildViewFromLocalV2();
            if (typeof db !== 'undefined' && typeof db.write === 'function')
                db.write(store);
            if (uiBusyForQuietSync())
                return;
            if (storeSnapshot() !== before)
                renderAfterQuietSync(ui);
            syncSetStatus('synced');
            syncMarkLastSync();
            scheduleFullReconcile();
        }
        catch (e) {
            scheduleRemoteReload();
        }
        finally {
            dbRemoteLoading = false;
            /* A save during rebuild is still dirty — push once the quiet path is done. */
            if (hasPendingDirtySync() && typeof scheduleSyncRetry === 'function')
                scheduleSyncRetry(200);
        }
    }, 450);
}
function scheduleFullReconcile() {
    clearTimeout(fullReconcileTimer);
    fullReconcileTimer = setTimeout(() => {
        if (!syncReceiveActive())
            return;
        if (!store?.multiOrgView && !currentOrgId)
            return;
        /* Skip if a cloud pull already landed recently. */
        if (Date.now() - (lastRemotePullAt || 0) < 30000)
            return;
        scheduleRemoteReload();
    }, 60000);
}
function bindFocusReload() {
    if (focusListenersBound)
        return;
    focusListenersBound = true;
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && syncReceiveActive())
            scheduleRemoteReload({ reason: 'focus' });
    });
    window.addEventListener('focus', () => {
        if (syncReceiveActive())
            scheduleRemoteReload({ reason: 'focus' });
    });
}
const REALTIME_TABLES = [
    'shows', 'journeys', 'schedule_items', 'checklist_items', 'tours',
    'organisation_settings', 'files', 'travel_tickets', 'show_files',
    'hotel_bookings', 'ideas', 'notes', 'contacts', 'venues', 'hotels',
    'show_advances', 'show_contacts', 'hotel_booking_shows', 'pending_show_imports',
    'itinerary_submissions', 'itinerary_submission_files',
    'journey_flight_details', 'journey_rail_details', 'journey_ground_details',
    'journey_ferry_details', 'journey_coach_details', 'journey_passengers'
];
function onRealtimePostgresChange(orgId, table, payload) {
    if (store?.multiOrgView) {
        scheduleMergedOrgRefresh(orgId);
        return;
    }
    if (String(store?.organisationId || currentOrgId || '') !== String(orgId || ''))
        return;
    try {
        if (table === 'pending_show_imports') {
            const row = payload.new || payload.old;
            if (row && row.show_id && typeof onPendingShowImportRealtime === 'function') {
                onPendingShowImportRealtime(row);
            }
        }
        else {
            const row = payload.new || payload.old;
            if (payload.eventType === 'DELETE') {
                const gone = payload.old || row;
                if (gone?.id)
                    v2RepoRemoveLocal(table, gone.id);
                else if (gone?.journey_id && store?.v2 && Array.isArray(store.v2[table])) {
                    store.v2[table] = store.v2[table].filter(r => r && r.journey_id !== gone.journey_id);
                }
            }
            else if (row) {
                v2RepoPatchLocal(table, row);
            }
        }
    }
    catch (e) { }
    scheduleLocalRealtimeRefresh();
}
function subscribeOrgRealtime(sb, orgId) {
    const channel = sb.channel('operate:' + orgId);
    REALTIME_TABLES.forEach(table => {
        channel.on('postgres_changes', {
            event: '*', schema: 'public', table,
            filter: `organisation_id=eq.${orgId}`
        }, (payload) => onRealtimePostgresChange(orgId, table, payload));
    });
    channel.subscribe();
    realtimeChannels.push(channel);
}
function startRealtimeMulti(orgIds) {
    stopRealtime();
    const sb = getSupabase();
    const ids = (Array.isArray(orgIds) ? orgIds : []).map(id => String(id || '').trim()).filter(Boolean);
    if (!sb || !ids.length || !syncReceiveActive())
        return;
    ids.forEach(orgId => subscribeOrgRealtime(sb, orgId));
    bindFocusReload();
    bindSyncRetry();
    if (typeof resumeItineraryUploadWatchers === 'function') {
        setTimeout(() => { try {
            resumeItineraryUploadWatchers();
        }
        catch (_) { } }, 800);
    }
}
function startRealtime(orgId) {
    if (Array.isArray(orgId))
        return startRealtimeMulti(orgId);
    startRealtimeMulti(orgId ? [orgId] : []);
}
async function syncPullNow(opts) {
    opts = opts || {};
    if (typeof syncReceiveActive === 'function' && !syncReceiveActive()) {
        if (!opts.quiet)
            toast('Cloud sync isn’t available right now', 'x');
        return false;
    }
    if (store?.multiOrgView) {
        const ui = captureQuietUi();
        syncSetStatus('syncing');
        try {
            const ok = typeof reloadMergedOrganisationsQuiet === 'function'
                ? await reloadMergedOrganisationsQuiet(store.viewOrgIds, store._orgNames)
                : false;
            if (!ok)
                throw new Error('merge reload failed');
            syncNoteRemotePull();
            if (typeof applySavedNavToStore === 'function')
                applySavedNavToStore();
            renderAfterQuietSync(ui);
            syncSetStatus('synced');
            syncMarkLastSync();
            if (!opts.quiet)
                toast('Updated from cloud', 'check');
            return true;
        }
        catch (e) {
            console.error('syncPullNow multi', e);
            syncSetStatus('error');
            if (!opts.quiet)
                toast('Cloud refresh failed — try again', 'x');
            return false;
        }
    }
    if (!currentOrgId) {
        if (!opts.quiet)
            toast('Nothing to refresh — pick an organisation first', 'x');
        return false;
    }
    const ui = captureQuietUi();
    syncSetStatus('syncing');
    try {
        await loadFromSupabase(currentOrgId);
        syncNoteRemotePull();
        if (typeof applySavedNavToStore === 'function')
            applySavedNavToStore();
        renderAfterQuietSync(ui);
        syncSetStatus('synced');
        syncMarkLastSync();
        if (!opts.quiet)
            toast('Updated from cloud', 'check');
        return true;
    }
    catch (e) {
        console.error('syncPullNow', e);
        syncSetStatus('error');
        if (!opts.quiet)
            toast('Cloud refresh failed — try again', 'x');
        return false;
    }
}
let syncRefreshInFlight = false;
/* Manual refresh: save any pending edits, then pull the latest cloud data. */
async function refreshFromCloud(opts) {
    opts = opts || {};
    if (syncRefreshInFlight)
        return false;
    if (typeof syncReceiveActive === 'function' && !syncReceiveActive()) {
        if (!opts.quiet)
            toast('Cloud sync isn’t available right now', 'x');
        return false;
    }
    if (!store?.multiOrgView && !currentOrgId) {
        if (!opts.quiet)
            toast('Nothing to refresh — pick an organisation first', 'x');
        return false;
    }
    syncRefreshInFlight = true;
    document.documentElement.classList.add('is-refreshing');
    document.querySelectorAll('.nav-refresh').forEach(el => el.classList.add('spinning'));
    syncSetStatus('syncing');
    try {
        if (typeof syncActive === 'function' && syncActive() && typeof flushDirtyNow === 'function') {
            try {
                await flushDirtyNow();
            }
            catch (e) {
                console.warn('refresh push', e);
            }
        }
        await syncPullNow({ quiet: !!opts.quiet });
        if (typeof haptic === 'function')
            haptic();
        return true;
    }
    catch (e) {
        console.error('refreshFromCloud', e);
        syncSetStatus('error');
        if (!opts.quiet)
            toast('Refresh failed — try again', 'x');
        return false;
    }
    finally {
        syncRefreshInFlight = false;
        document.documentElement.classList.remove('is-refreshing');
        document.querySelectorAll('.nav-refresh').forEach(el => el.classList.remove('spinning'));
    }
}
window.refreshFromCloud = refreshFromCloud;
window.syncPullNow = syncPullNow;
function syncTeardown() {
    stopRealtime();
    currentOrgId = null;
    clearTimeout(syncTimer);
    clearTimeout(reloadTimer);
    clearTimeout(localRebuildTimer);
    clearTimeout(fullReconcileTimer);
    syncSetStatus('off');
}
