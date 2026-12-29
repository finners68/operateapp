/* Load V2 entity collections, then compose look-identical view projections. */
function _dirtyIdSet(table) {
    const d = store && store._dirty;
    if (!d)
        return new Set();
    if (d['*'] === '*' || d[table] === '*')
        return null; /* null = keep all */
    if (d[table] instanceof Set)
        return new Set(d[table]);
    return new Set();
}
function _mergeDirtyById(cloudRows, prevRows, dirtyIds, patchFn) {
    if (!prevRows || !prevRows.length)
        return cloudRows || [];
    const byId = new Map((cloudRows || []).map(r => [r.id, r]));
    prevRows.forEach(local => {
        if (!local || !local.id)
            return;
        const cloud = byId.get(local.id);
        if (dirtyIds == null) {
            /* Full dirty: only override existing cloud ids — never append extras. */
            if (!cloud)
                return;
        }
        else if (!dirtyIds.has(local.id)) {
            return;
        }
        byId.set(local.id, local);
        if (typeof patchFn === 'function')
            patchFn(local);
    });
    return [...byId.values()];
}
/* Keep an in-progress itinerary review if a cloud pull arrives before prefs sync. */
/* Venue address/name on a show comes from the linked venues row after compose.
   Dirty local shows kept their whole old copy on refresh — hiding Supabase venue edits. */
const VENUE_VIEW_KEYS = ['venue', 'city', 'country', 'venueAddr', 'venueAddr2', 'venueRegion', 'venuePostcode'];
function v2ApplyCloudVenueFields(local, cloud) {
    if (!local || !cloud)
        return;
    if ((local.kind || 'show') !== 'show' || (cloud.kind || 'show') !== 'show')
        return;
    VENUE_VIEW_KEYS.forEach(k => {
        if (cloud[k] != null && cloud[k] !== '')
            local[k] = cloud[k];
        else if (cloud[k] === '')
            local[k] = '';
    });
}
function v2MergeDirtyShow(local, cloud) {
    if (!local)
        return cloud;
    if (!cloud)
        return local;
    const merged = { ...local };
    v2ApplyCloudVenueFields(merged, cloud);
    return merged;
}
function mergePendingItineraries(cloud, local, dirtyIds, goneIds = new Set()) {
    const byId = new Map((cloud || []).filter(it => !goneIds.has(it.id)).map(it => [it.id, it]));
    const activeId = (typeof itineraryReviewActiveId !== 'undefined') ? itineraryReviewActiveId : null;
    (local || []).forEach(it => {
        if (!it?.id || goneIds.has(it.id))
            return;
        if (dirtyIds == null || dirtyIds.has(it.id) || it.id === activeId)
            byId.set(it.id, it);
    });
    return [...byId.values()].sort((a, b) => (Number(b.created) || 0) - (Number(a.created) || 0));
}
async function loadFromSupabaseV2(orgId, sb, preparedSnapshot) {
    const loadingWorkspace = store;
    const prevOrgId = store?.organisationId || null;
    const orgChanged = !!(prevOrgId && orgId && prevOrgId !== orgId);
    /* Switching JAKE ↔ FIN must not carry the other org's dirty rows — that
       caused repeated cloud sync 409s when old show IDs already belonged to
       the previous organisation. */
    if (orgChanged) {
        if (!isEmptyDirty(store?._dirty))
            throw new Error('Save your changes before loading another organisation.');
        clearDirty();
        if (typeof syncDirty !== 'undefined')
            syncDirty = false;
    }
    const prevEvents = orgChanged ? [] : (store?.events || []).slice();
    const prevTab = store?.tab;
    const prevActiveTrip = orgChanged ? null : store?.activeTripId;
    const prevPacking = orgChanged ? [] : (store?.packing || []);
    const prevReminders = orgChanged ? [] : (store?.reminders || []);
    const prevHeaderData = (!orgChanged && typeof store?.settings?.homeHeader === 'string' && store.settings.homeHeader.startsWith('data:'))
        ? store.settings.homeHeader : null;
    const prevHeaderPos = orgChanged ? null : (store?.settings?.homeHeaderPos || null);
    const prevHomeWidgets = orgChanged || !store?.settings?.homeWidgets
        ? null
        : JSON.parse(JSON.stringify(store.settings.homeWidgets));
    /* Keep dirty local rows across cloud reload so mid-edit work is not wiped
       — but only within the same organisation. */
    const prevNotes = orgChanged ? [] : (store?.notes || []).slice();
    const prevNoteFolders = orgChanged ? [] : (store?.noteFolders || []).slice();
    const prevIdeas = orgChanged ? [] : (store?.ideas || []).slice();
    const prevContacts = orgChanged ? [] : (store?.contacts || []).slice();
    const prevDirtyNotes = orgChanged ? new Set() : _dirtyIdSet('notes');
    const prevDirtyNoteFolders = orgChanged ? new Set() : _dirtyIdSet('note_folders');
    const prevDirtyIdeas = orgChanged ? new Set() : _dirtyIdSet('ideas');
    const prevDirtyContacts = orgChanged ? new Set() : _dirtyIdSet('contacts');
    const prevDirtyShows = orgChanged ? new Set() : _dirtyIdSet('shows');
    const prevDirtyJourneys = orgChanged ? new Set() : _dirtyIdSet('journeys');
    const prevDirtyHotels = orgChanged ? new Set() : _dirtyIdSet('hotel_bookings');
    const prevDirtyMarkers = orgChanged ? new Set() : _dirtyIdSet('schedule_items');
    const prevDirtyTours = orgChanged ? new Set() : _dirtyIdSet('tours');
    const prevTrips = orgChanged ? [] : (store?.trips || []).slice();
    const keepDirtySnap = orgChanged ? null : ((typeof cloneDirty === 'function') ? cloneDirty(store?._dirty) : null);
    const v2 = preparedSnapshot || await v2RepoFetchOrg(sb, orgId);
    stripGoneFromV2(v2, orgChanged ? [] : store?._gone);
    const view = await composeViewFromV2(v2, { prevEvents, goneIds: orgChanged ? new Set() : goneIdSet() });
    if (typeof applyHomeHeaderDisplay === 'function')
        await applyHomeHeaderDisplay(view.settings);
    if (prevHeaderData && !view.settings._homeHeaderPath) {
        view.settings.homeHeader = prevHeaderData;
        if (prevHeaderPos)
            view.settings.homeHeaderPos = prevHeaderPos;
    }
    // A pull can start while clean and finish after the user edits. Do not
    // replace either their view or the revisions against which it must save.
    if (store !== loadingWorkspace)
        throw new Error('The workspace changed during refresh.');
    if (!isEmptyDirty(store._dirty) || store._pendingCommit || store._syncConflict) {
        store._remoteRefreshPending = true;
        throw new Error('Edits were made during refresh. The local copy is kept.');
    }
    /* Edits that landed while we fetched and composed the snapshot must still win over cloud. */
    const midDirtyShows = orgChanged ? new Set() : _dirtyIdSet('shows');
    const midDirtyJourneys = orgChanged ? new Set() : _dirtyIdSet('journeys');
    const midDirtyHotels = orgChanged ? new Set() : _dirtyIdSet('hotel_bookings');
    const midDirtyMarkers = orgChanged ? new Set() : _dirtyIdSet('schedule_items');
    const midDirtyTours = orgChanged ? new Set() : _dirtyIdSet('tours');
    const midDirtyNotes = orgChanged ? new Set() : _dirtyIdSet('notes');
    const midDirtyNoteFolders = orgChanged ? new Set() : _dirtyIdSet('note_folders');
    const midDirtyIdeas = orgChanged ? new Set() : _dirtyIdSet('ideas');
    const midDirtyContacts = orgChanged ? new Set() : _dirtyIdSet('contacts');
    const localEvents = orgChanged ? [] : (store?.events || []).slice();
    const goneStill = orgChanged ? [] : copyGoneList(store?._gone);
    const goneIds = new Set(goneStill.map(g => g.id));
    stripGoneFromV2(v2, goneStill);
    const midDirtySnap = orgChanged ? null : cloneDirty(store?._dirty);
    const dirtyItineraries = dirtyIds(midDirtySnap, 'itinerary_submissions');
    const localItineraries = orgChanged ? [] : (store?.itineraries || []);
    const localSettings = orgChanged ? null : store?.settings;
    const lastSeq = store?._seq || 0;
    // Previous builds marked every itinerary edit as a preference edit.
    if (dirtyItineraries && isTableDirty(midDirtySnap, 'user_preferences')) {
        const cloudIds = new Set(view.itineraries.map(it => it.id));
        localItineraries.forEach(it => { if (it?.id && !cloudIds.has(it.id))
            dirtyItineraries.add(it.id); });
    }
    if (orgChanged && !isEmptyDirty(store?._dirty))
        throw new Error('An edit was made while switching organisations. Save it and try again.');
    store = emptyOperateState();
    store.organisationId = orgId;
    store._forceFullSync = false;
    store.v2 = v2;
    store._seq = Math.max(lastSeq, v2.organisation_settings?.store_sequence || 1);
    store.activeTripId = prevActiveTrip || null;
    store.activeShowId = null;
    store.tab = prevTab || 'home';
    /* Prefer the tab the user navigated to while this fetch was in flight. */
    if (typeof applySavedNavToStore === 'function')
        applySavedNavToStore();
    store.settings = view.settings;
    if (localSettings && isTableDirty(midDirtySnap, 'user_preferences')) {
        for (const key of ['appearance', 'artistName', 'homeHeader', '_homeHeaderPath', 'homeHeaderPos',
            'homeWidgets', 'packingTemplate', 'security', 'usbReminder']) {
            if (Object.prototype.hasOwnProperty.call(localSettings, key))
                store.settings[key] = localSettings[key];
        }
    }
    if (prevHomeWidgets) {
        const prefsDirty = keepDirtySnap
            && (isTableDirty(keepDirtySnap, 'user_preferences') || isTableDirty(keepDirtySnap, 'settings'));
        if (prefsDirty || !store.settings.homeWidgets) {
            store.settings.homeWidgets = prevHomeWidgets;
        }
    }
    store.artists = view.artists.length ? view.artists : store.artists;
    store.events = view.events;
    store.trips = view.trips;
    store.ideas = view.ideas;
    store.notes = view.notes;
    store.noteFolders = view.noteFolders || [];
    store.contacts = view.contacts;
    store.invoices = view.invoices;
    store.itineraries = mergePendingItineraries(view.itineraries, localItineraries, dirtyItineraries, goneIds);
    store._gone = goneStill;
    store.packing = prevPacking;
    store.reminders = prevReminders;
    const unionDirty = (a, b) => {
        if (a == null || b == null)
            return null; /* null = keep all */
        const out = new Set(a || []);
        (b || []).forEach(id => out.add(id));
        return out;
    };
    const dirtyShows = unionDirty(prevDirtyShows, midDirtyShows);
    const dirtyJourneys = unionDirty(prevDirtyJourneys, midDirtyJourneys);
    const dirtyHotels = unionDirty(prevDirtyHotels, midDirtyHotels);
    const dirtyMarkers = unionDirty(prevDirtyMarkers, midDirtyMarkers);
    const dirtyTours = unionDirty(prevDirtyTours, midDirtyTours);
    const dirtyNotes = unionDirty(prevDirtyNotes, midDirtyNotes);
    const dirtyNoteFolders = unionDirty(prevDirtyNoteFolders, midDirtyNoteFolders);
    const dirtyIdeas = unionDirty(prevDirtyIdeas, midDirtyIdeas);
    const dirtyContacts = unionDirty(prevDirtyContacts, midDirtyContacts);
    /* Note folders */
    if (prevNoteFolders.length) {
        store.noteFolders = _mergeDirtyById(store.noteFolders, prevNoteFolders, dirtyNoteFolders, (local) => {
            if (typeof v2RepoPatchLocal === 'function') {
                v2RepoPatchLocal('note_folders', {
                    id: local.id,
                    organisation_id: orgId,
                    folder_name: local.name || '',
                    sort_order: local.sortOrder || 0
                });
            }
        });
    }
    /* Notes */
    if (prevNotes.length) {
        store.notes = _mergeDirtyById(store.notes, prevNotes, dirtyNotes, (local) => {
            if (typeof v2RepoPatchLocal === 'function') {
                v2RepoPatchLocal('notes', {
                    id: local.id,
                    organisation_id: orgId,
                    note_title: local.title || '',
                    note_body: local.body || '',
                    folder_id: local.folderId || null,
                    folder_name: local.folder || null,
                    updated_at: local.updated ? new Date(local.updated).toISOString() : null
                });
            }
        });
    }
    /* Ideas */
    if (prevIdeas.length) {
        store.ideas = _mergeDirtyById(store.ideas, prevIdeas, dirtyIdeas);
    }
    /* Contacts */
    if (prevContacts.length) {
        store.contacts = _mergeDirtyById(store.contacts, prevContacts, dirtyContacts);
    }
    /* Trips / tours */
    if (prevTrips.length) {
        store.trips = _mergeDirtyById(store.trips, prevTrips, dirtyTours);
    }
    /* Shows + logistics: keep in-progress dirty locals without inventing duplicates.
       Scoped dirty (Set of ids): keep those locals even if not in cloud yet (new rows).
       Full dirty ('*'): only override matching ids — never re-add old local rows with
       different UUIDs (that was doubling shows/venues on every reload+flush). */
    if (prevEvents.length) {
        const byId = new Map((store.events || []).map(e => [e.id, e]));
        const dirtySetFor = (ev) => {
            if (!ev || !ev.id)
                return { full: false, set: new Set() };
            const kind = ev.kind || 'show';
            if (kind === 'travel')
                return { full: dirtyJourneys == null, set: dirtyJourneys || new Set() };
            if (kind === 'stay')
                return { full: dirtyHotels == null, set: dirtyHotels || new Set() };
            if (kind === 'marker')
                return { full: dirtyMarkers == null, set: dirtyMarkers || new Set() };
            return { full: dirtyShows == null, set: dirtyShows || new Set() };
        };
        localEvents.forEach(local => {
            if (!local || goneIds.has(local.id)) {
                if (local && local.id)
                    byId.delete(local.id);
                return;
            }
            if (goneIds.size && Array.isArray(local.flights)) {
                local.flights = local.flights.filter(f => f && !goneIds.has(f.id));
            }
            const { full, set } = dirtySetFor(local);
            const cloud = byId.get(local.id);
            if (full) {
                if (cloud)
                    byId.set(local.id, v2MergeDirtyShow(local, cloud));
                return;
            }
            if (!set.has(local.id))
                return;
            byId.set(local.id, v2MergeDirtyShow(local, cloud));
        });
        store.events = [...byId.values()].filter((e) => e && !goneIds.has(e.id));
    }
    store.events = (store.events || []).filter(e => e && !goneIds.has(e.id));
    /* A fetch that started before a flight save can come back without that
       journey. Keep locally added flights on the show so they do not vanish. */
    v2KeepLocalShowFlights(localEvents, store.events, goneIds, dirtyShows, dirtyJourneys);
    const knownIds = [];
    store.events.forEach(e => {
        knownIds.push(e.id);
        (e.attachments || []).forEach(a => a.id && knownIds.push(a.id));
        (e.flights || []).forEach(f => {
            if (f.id)
                knownIds.push(f.id);
            if (typeof flightAllPasses === 'function') {
                flightAllPasses(f).forEach(p => p.id && knownIds.push(p.id));
            }
            else {
                (f.passes || []).forEach(p => p.id && knownIds.push(p.id));
                (f.passengers || []).forEach(pax => (pax.passes || []).forEach(p => p.id && knownIds.push(p.id)));
            }
        });
        (e.passes || []).forEach(p => p.id && knownIds.push(p.id));
        (e.passengers || []).forEach(pax => (pax.passes || []).forEach(p => p.id && knownIds.push(p.id)));
    });
    (store.trips || []).forEach(t => knownIds.push(t.id));
    (store.ideas || []).forEach(x => knownIds.push(x.id));
    (store.notes || []).forEach(x => knownIds.push(x.id));
    store._known = knownIds;
    clearDirty();
    store._forceFullSync = false;
    /* Restore scoped dirty only. Never restore a full-tour dirty snap after
       cloud load — that re-uploaded every local row and duplicated the tour.
       Union start-of-load + mid-load dirty so a key-contact save during fetch
       is still pushed after reload. */
    {
        let restore = keepDirtySnap;
        if (typeof mergeDirty === 'function')
            restore = mergeDirty(keepDirtySnap, midDirtySnap);
        else if (midDirtySnap && (!keepDirtySnap || isEmptyDirty(keepDirtySnap)))
            restore = midDirtySnap;
        if (restore &&
            typeof isEmptyDirty === 'function' &&
            !isEmptyDirty(restore) &&
            typeof isFullDirty === 'function' &&
            !isFullDirty(restore)) {
            store._dirty = restore;
        }
    }
    if (dirtyItineraries) {
        dirtyItineraries.forEach(id => markDirty('itinerary_submissions', id));
    }
    if (goneStill.length && typeof markDirty === 'function') {
        goneStill.forEach(g => markDirty(g.table, g.id));
    }
    if (typeof migrate === 'function')
        migrate();
    if (typeof normalizeNotesFolderIds === 'function')
        normalizeNotesFolderIds();
    if (typeof adoptAppearanceFromCloud === 'function')
        adoptAppearanceFromCloud({ uploadIfMissing: true });
    db.write(store);
    if (typeof retryPendingHomeHeader === 'function')
        retryPendingHomeHeader();
    if (typeof notifyStore === 'function')
        notifyStore();
}
/* Hide pending local deletes even when a cloud read started before them. */
function stripGoneFromV2(v2, goneList) {
    for (const { table, id } of copyGoneList(goneList)) {
        // Composition hides itinerary tombstones. Keep rows to resolve legacy submission IDs.
        if (table === 'itinerary_submissions' || !Array.isArray(v2?.[table]))
            continue;
        v2[table] = v2[table].filter(row => row && row.id !== id);
    }
}
/* Keep show flights the user just added if a stale compose missed them. */
function v2KeepLocalShowFlights(prevEvents, events, goneIds, dirtyShows, dirtyJourneys) {
    if (!Array.isArray(prevEvents) || !Array.isArray(events))
        return events;
    const gone = goneIds;
    const prevById = new Map();
    prevEvents.forEach(e => { if (e && e.id)
        prevById.set(e.id, e); });
    events.forEach(cloud => {
        if (!cloud || (cloud.kind && cloud.kind !== 'show'))
            return;
        if (Array.isArray(cloud.flights) && gone.size) {
            cloud.flights = cloud.flights.filter(f => f && !gone.has(f.id));
        }
        const local = prevById.get(cloud.id);
        if (!local || !Array.isArray(local.flights) || !local.flights.length)
            return;
        const cloudFlights = Array.isArray(cloud.flights) ? cloud.flights.slice() : [];
        const seen = new Set(cloudFlights.map(f => f && f.id).filter(Boolean));
        local.flights.forEach(f => {
            if (!f || !f.id || seen.has(f.id) || gone.has(f.id))
                return;
            if (dirtyShows != null && !dirtyShows.has(cloud.id) && dirtyJourneys != null && !dirtyJourneys.has(f.id))
                return;
            if (typeof flightHasDetails === 'function' && !flightHasDetails(f))
                return;
            cloudFlights.push(f);
            seen.add(f.id);
        });
        cloud.flights = cloudFlights;
    });
    return events;
}
/* Rebuild view projection from current store.v2 without hitting the network. */
async function rebuildViewFromLocalV2() {
    if (!store?.v2)
        return;
    const rebuildingWorkspace = store;
    const prevItineraries = (store.itineraries || []).slice();
    const prevEvents = (store.events || []).slice();
    const view = await composeViewFromV2(store.v2, { prevEvents });
    const localHeader = store.settings?.homeHeader;
    const keepLocalPhoto = typeof localHeader === 'string' && localHeader.startsWith('data:');
    const nextSettings = Object.assign({}, store.settings, view.settings, {
        homeHeader: keepLocalPhoto ? localHeader : (view.settings.homeHeader || localHeader || null),
        homeHeaderPos: view.settings.homeHeaderPos || store.settings?.homeHeaderPos || null,
        _homeHeaderPath: keepLocalPhoto ? (store.settings?._homeHeaderPath || null) : (view.settings._homeHeaderPath || store.settings?._homeHeaderPath || null),
        _homeHeaderFileId: view.settings._homeHeaderFileId || store.settings?._homeHeaderFileId || null
    });
    if (!keepLocalPhoto && typeof applyHomeHeaderDisplay === 'function')
        await applyHomeHeaderDisplay(nextSettings);
    if (store !== rebuildingWorkspace)
        throw new Error('The workspace changed during refresh.');
    if (!isEmptyDirty(store._dirty) || store._pendingCommit || store._syncConflict) {
        store._remoteRefreshPending = true;
        throw new Error('Edits were made during refresh. The local copy is kept.');
    }
    store.settings = nextSettings;
    store.artists = view.artists;
    store.events = (view.events || []).filter(e => e && !goneIdSet().has(e.id));
    v2KeepLocalShowFlights(prevEvents, store.events, goneIdSet(), _dirtyIdSet('shows'), _dirtyIdSet('journeys'));
    store.trips = view.trips;
    store.ideas = view.ideas;
    store.notes = view.notes;
    store.noteFolders = view.noteFolders || [];
    store.contacts = view.contacts;
    store.invoices = view.invoices;
    store.itineraries = mergePendingItineraries(view.itineraries, prevItineraries, _dirtyIdSet('itinerary_submissions'), goneIdSet());
    if (typeof normalizeNotesFolderIds === 'function')
        normalizeNotesFolderIds();
    if (typeof adoptAppearanceFromCloud === 'function')
        adoptAppearanceFromCloud({ uploadIfMissing: false });
    if (!(typeof orgLoadShouldStayQuiet === 'function' && orgLoadShouldStayQuiet()) && typeof notifyStore === 'function')
        notifyStore();
}
function tagWithOrganisation(rows, orgId, orgName) {
    return (rows || []).map(row => {
        if (!row || typeof row !== 'object')
            return row;
        return Object.assign(row, { organisationId: orgId, organisationName: orgName });
    });
}
function sortMergedEvents(events) {
    return (events || []).slice().sort((a, b) => (a.date + (a.setTime || '')).localeCompare(b.date + (b.setTime || '')));
}
function replaceOrgRows(rows, orgId, nextTagged) {
    const rest = (rows || []).filter(r => r && r.organisationId !== orgId);
    return rest.concat(nextTagged || []);
}
async function fetchMergedPayload(sb, ids, names) {
    const merged = {
        events: [], trips: [], ideas: [], notes: [], noteFolders: [],
        contacts: [], invoices: [], itineraries: [], artists: []
    };
    let primaryView = null;
    const primary = (typeof currentOrgId !== 'undefined' && ids.includes(currentOrgId)) ? currentOrgId : ids[0];
    // Two workspaces at a time keeps latency from adding up without flooding
    // the server when a user has access to many organisations.
    const views = new Map();
    let cursor = 0;
    await Promise.all(ids.slice(0, 2).map(async () => {
        while (cursor < ids.length) {
            const id = ids[cursor++];
            const v2 = await v2RepoFetchOrg(sb, id);
            views.set(id, await composeViewFromV2(v2, {}));
        }
    }));
    for (const id of ids) {
        const view = views.get(id);
        const name = (names && names[id]) || '';
        merged.events.push(...tagWithOrganisation(view.events, id, name));
        merged.trips.push(...tagWithOrganisation(view.trips, id, name));
        merged.ideas.push(...tagWithOrganisation(view.ideas, id, name));
        merged.notes.push(...tagWithOrganisation(view.notes, id, name));
        merged.noteFolders.push(...tagWithOrganisation(view.noteFolders, id, name));
        merged.contacts.push(...tagWithOrganisation(view.contacts, id, name));
        merged.invoices.push(...tagWithOrganisation(view.invoices, id, name));
        merged.itineraries.push(...tagWithOrganisation(view.itineraries, id, name));
        merged.artists.push(...tagWithOrganisation(view.artists, id, name));
        if (id === primary)
            primaryView = view;
    }
    merged.events = sortMergedEvents(merged.events);
    return { merged, primaryView, primary };
}
function applyMergedPayloadToStore(merged, primaryView, ids, names, primary, opts) {
    opts = opts || {};
    if (typeof hasPendingDirtySync === 'function' && hasPendingDirtySync())
        throw new Error('Save your changes before refreshing the combined view.');
    const prevTab = store?.tab;
    const lastSeq = store?._seq || 0;
    if (opts.fullReset)
        store = emptyOperateState();
    store.organisationId = primary;
    store.organisationName = ids.length + ' organisations';
    store.multiOrgView = true;
    store.viewOrgIds = ids.slice();
    store._orgNames = Object.assign({}, names || {});
    store._forceFullSync = false;
    store._seq = lastSeq + 1;
    if (opts.fullReset)
        store.tab = prevTab || 'home';
    if (typeof applySavedNavToStore === 'function')
        applySavedNavToStore();
    store.settings = (primaryView && primaryView.settings) || store.settings;
    store.artists = merged.artists.length ? merged.artists : store.artists;
    store.events = merged.events;
    store.trips = merged.trips;
    store.ideas = merged.ideas;
    store.notes = merged.notes;
    store.noteFolders = merged.noteFolders;
    store.contacts = merged.contacts;
    store.invoices = merged.invoices;
    store.itineraries = merged.itineraries;
}
/* Combined browse view — cloud pull + realtime on; push stays off until a single-org workspace. */
async function loadMergedOrganisations(ids, names) {
    const sb = getSupabase();
    if (!sb || !ids || !ids.length)
        return;
    await ensureWorkspaceSaved();
    if (typeof cancelScheduledReloads === 'function')
        cancelScheduledReloads();
    if (typeof stopRealtime === 'function')
        stopRealtime();
    if (typeof clearDirty === 'function')
        clearDirty();
    if (typeof syncDirty !== 'undefined')
        syncDirty = false;
    dbRemoteLoading = true;
    try {
        const { merged, primaryView, primary } = await fetchMergedPayload(sb, ids, names);
        applyMergedPayloadToStore(merged, primaryView, ids, names, primary, { fullReset: true });
        if (typeof setStoredOrgId === 'function')
            setStoredOrgId(primary);
        if (typeof db !== 'undefined' && typeof db.write === 'function')
            db.write(store);
        if (typeof startRealtimeMulti === 'function')
            startRealtimeMulti(ids.slice());
        else if (typeof startRealtime === 'function')
            startRealtime(ids.slice());
        if (typeof notifyStore === 'function')
            notifyStore();
        if (typeof renderView === 'function')
            renderView();
        if (typeof syncSetStatus === 'function')
            syncSetStatus('synced');
        if (typeof syncMarkLastSync === 'function')
            syncMarkLastSync();
        if (typeof syncNoteRemotePull === 'function')
            syncNoteRemotePull();
    }
    finally {
        dbRemoteLoading = false;
    }
}
async function reloadMergedOrganisationsQuiet(ids, namesIn) {
    const sb = getSupabase();
    const idsNext = (Array.isArray(ids) ? ids : store?.viewOrgIds || []).filter(Boolean);
    if (!sb || !idsNext.length || !store?.multiOrgView)
        return false;
    const names = namesIn || store._orgNames || {};
    const ui = typeof captureQuietUi === 'function' ? captureQuietUi() : null;
    const before = typeof storeSnapshot === 'function' ? storeSnapshot() : '';
    dbRemoteLoading = true;
    try {
        const { merged, primaryView, primary } = await fetchMergedPayload(sb, idsNext, names);
        applyMergedPayloadToStore(merged, primaryView, idsNext, names, primary, { fullReset: false });
        if (typeof setStoredOrgId === 'function')
            setStoredOrgId(primary);
        store._seq = (store._seq || 0) + 1;
        if (typeof notifyStore === 'function')
            notifyStore();
        if (typeof storeSnapshot === 'function' && storeSnapshot() !== before && typeof renderAfterQuietSync === 'function') {
            renderAfterQuietSync(ui);
        }
        else if (typeof applySavedNavToStore === 'function') {
            applySavedNavToStore();
        }
        return true;
    }
    finally {
        dbRemoteLoading = false;
    }
}
async function refreshOrgInMergedView(orgId) {
    const oid = String(orgId || '').trim();
    if (!oid || !store?.multiOrgView)
        return;
    const ids = store.viewOrgIds || [];
    if (!ids.includes(oid))
        return;
    const sb = getSupabase();
    if (!sb)
        return;
    if (dbRemoteLoading || dbSyncInProgress) {
        if (typeof scheduleMergedOrgRefresh === 'function')
            scheduleMergedOrgRefresh(oid);
        return;
    }
    let orgName = (store._orgNames && store._orgNames[oid]) || '';
    if (!orgName) {
        const row = (store.events || []).find(e => e.organisationId === oid);
        orgName = row?.organisationName || '';
    }
    const ui = typeof captureQuietUi === 'function' ? captureQuietUi() : null;
    const before = typeof storeSnapshot === 'function' ? storeSnapshot() : '';
    dbRemoteLoading = true;
    try {
        const v2 = await v2RepoFetchOrg(sb, oid);
        const view = await composeViewFromV2(v2, {});
        store.events = sortMergedEvents(replaceOrgRows(store.events, oid, tagWithOrganisation(view.events, oid, orgName)));
        store.trips = replaceOrgRows(store.trips, oid, tagWithOrganisation(view.trips, oid, orgName));
        store.ideas = replaceOrgRows(store.ideas, oid, tagWithOrganisation(view.ideas, oid, orgName));
        store.notes = replaceOrgRows(store.notes, oid, tagWithOrganisation(view.notes, oid, orgName));
        store.noteFolders = replaceOrgRows(store.noteFolders, oid, tagWithOrganisation(view.noteFolders, oid, orgName));
        store.contacts = replaceOrgRows(store.contacts, oid, tagWithOrganisation(view.contacts, oid, orgName));
        store.invoices = replaceOrgRows(store.invoices, oid, tagWithOrganisation(view.invoices, oid, orgName));
        store.itineraries = replaceOrgRows(store.itineraries, oid, tagWithOrganisation(view.itineraries, oid, orgName));
        store.artists = replaceOrgRows(store.artists, oid, tagWithOrganisation(view.artists, oid, orgName));
        store._seq = (store._seq || 0) + 1;
        if (typeof notifyStore === 'function')
            notifyStore();
        if (typeof storeSnapshot === 'function' && storeSnapshot() !== before && typeof renderAfterQuietSync === 'function') {
            renderAfterQuietSync(ui);
        }
        if (typeof syncSetStatus === 'function')
            syncSetStatus('synced');
        if (typeof syncMarkLastSync === 'function')
            syncMarkLastSync();
        if (typeof syncNoteRemotePull === 'function')
            syncNoteRemotePull();
    }
    catch (e) {
        console.warn('refreshOrgInMergedView', e);
        if (typeof scheduleMergedRemoteReload === 'function')
            scheduleMergedRemoteReload();
    }
    finally {
        dbRemoteLoading = false;
    }
}
let membershipArtistsLoadGen = 0;
/** Artists roster from every organisation the signed-in user belongs to (for agent/manager show edit). */
async function ensureMembershipArtistsLoaded() {
    const accountType = store?.settings?.accountType;
    if (!accountType || accountType === 'dj')
        return;
    if (typeof listOrganisationsForUser !== 'function')
        return;
    const orgs = await listOrganisationsForUser();
    if (!orgs.length)
        return;
    const key = orgs.map(o => o.id).sort().join(',');
    if (store._membershipArtistsKey === key && (store._membershipArtists || []).length)
        return;
    const sb = getSupabase();
    if (!sb)
        return;
    const gen = ++membershipArtistsLoadGen;
    const names = Object.fromEntries(orgs.map(o => [o.id, o.name]));
    const ids = orgs.map(o => o.id);
    const all = [];
    let cursor = 0;
    await Promise.all(ids.slice(0, 2).map(async () => {
        while (cursor < ids.length) {
            const id = ids[cursor++];
            try {
                const v2 = await v2RepoFetchOrg(sb, id);
                const view = await composeViewFromV2(v2, {});
                all.push(...tagWithOrganisation(view.artists || [], id, names[id] || ''));
            }
            catch (e) {
                console.warn('ensureMembershipArtistsLoaded', id, e);
            }
        }
    }));
    if (gen !== membershipArtistsLoadGen || !store)
        return;
    store._membershipArtists = all;
    store._membershipArtistsKey = key;
    store._seq = (store._seq || 0) + 1;
    if (typeof notifyStore === 'function')
        notifyStore();
}
window.ensureMembershipArtistsLoaded = ensureMembershipArtistsLoaded;
