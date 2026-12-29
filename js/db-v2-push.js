/* Decompose view projections into V2 relational upserts by primary key (UUID). */
function v2Throw(error, label) {
    if (!error)
        return;
    const msg = error.message || error.error_description || JSON.stringify(error);
    const e = new Error((label || 'v2 push') + ': ' + msg);
    e.cause = error;
    throw e;
}
async function v2DeleteRemovedChildren(sb, orgId, table, parentKey, parentId, keepIds, eligible, keepKey = 'id') {
    const rows = (store.v2?.[table] || []).filter(row => row[parentKey] === parentId && (!eligible || eligible(row)));
    if (typeof sb.checkCollection === 'function')
        sb.checkCollection(table, [['eq', parentKey, parentId]]);
    const gone = rows.filter(row => row.id && !keepIds.has(row[keepKey]));
    if (gone.length) {
        const { error } = await sb.from(table).delete().eq('organisation_id', orgId).in('id', gone.map(row => row.id));
        v2Throw(error, table + ' removal');
        gone.forEach(row => v2RepoRemoveLocal(table, row));
    }
}
async function v2PushOperationalItems(sb, orgId, dirty, events, trips) {
    for (const table of ['checklist_items', 'schedule_items']) {
        if (!isTableDirty(dirty, table) || isFullDirty(dirty))
            continue;
        const ids = dirtyIds(dirty, table);
        const mapped = new Map();
        for (const parent of [...events.filter(e => !e.kind || e.kind === 'show'), ...trips]) {
            const isShow = events.includes(parent);
            const items = table === 'checklist_items' ? parent.checklist : parent.timeline;
            for (const [i, item] of (items || []).entries()) {
                const row = { id: item.id, organisation_id: orgId, show_id: isShow ? parent.id : null, tour_id: isShow ? null : parent.id, sort_order: i, is_done: !!item.done };
                if (table === 'checklist_items')
                    row.item_label = item.label;
                else
                    Object.assign(row, { schedule_item_type: 'custom', item_title: item.title || 'Schedule item', item_notes: item.sub || null,
                        scheduled_date: item.date || parent.date || parent.start, scheduled_time: item.time || null, scheduled_end_date: item.endDate || null, scheduled_end_time: item.endTime || null });
                mapped.set(item.id, row);
            }
        }
        const target = ids || new Set(mapped.keys());
        for (const id of target) {
            if (table === 'schedule_items' && events.some(e => e.id === id && e.kind === 'marker'))
                continue;
            const row = mapped.get(id);
            if (row)
                await v2UpsertById(sb, table, orgId, row);
            else {
                const { error } = await sb.from(table).delete().eq('organisation_id', orgId).eq('id', id);
                v2Throw(error, table + ' removal');
            }
        }
    }
}
function v2Currency(v, fallback) {
    const s = String(v || fallback || 'GBP').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(s) ? s : (fallback || 'GBP');
}
function v2Iata(v) {
    const s = String(v || '').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(s) ? s : null;
}
function v2CountryCode(v) {
    const s = String(v || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(s))
        return s;
    if (typeof countryISO === 'function')
        return countryISO(v);
    return null;
}
function v2SecurityScope(scope) {
    return scope === 'app' || scope === 'off' || scope === 'finance' ? scope : 'finance';
}
function v2HomeHeaderPath(settingsSnap) {
    if (!settingsSnap)
        return null;
    if (settingsSnap._homeHeaderPath)
        return settingsSnap._homeHeaderPath;
    const header = settingsSnap.homeHeader;
    if (typeof header === 'string' && header && !header.startsWith('http') && !header.startsWith('data:') && !header.startsWith('blob:')) {
        return header;
    }
    return null;
}
function v2UserPreferenceColumns(settingsSnap, packingTemplateSnap) {
    const sec = (settingsSnap && settingsSnap.security) || {};
    const pos = settingsSnap && settingsSnap.homeHeaderPos;
    const widgets = settingsSnap && settingsSnap.homeWidgets;
    const row = {
        security_enabled: !!sec.enabled,
        security_pin: sec.pin ? String(sec.pin) : null,
        security_scope: v2SecurityScope(sec.scope),
        security_biometric: !!sec.biometric,
        usb_reminder_enabled: !settingsSnap || settingsSnap.usbReminder !== false,
        home_header_path: v2HomeHeaderPath(settingsSnap),
        home_header_pos_x: pos && Number.isFinite(Number(pos.x)) ? Number(pos.x) : null,
        home_header_pos_y: pos && Number.isFinite(Number(pos.y)) ? Number(pos.y) : null,
        artist_name: settingsSnap && settingsSnap.artistName ? String(settingsSnap.artistName) : null,
        packing_template: Array.isArray(packingTemplateSnap) ? packingTemplateSnap.map(item => String(item)) : [],
        /* Dedicated columns above are the source of truth. Leave the old blob empty. */
        ui_preferences: {}
    };
    if (widgets && typeof widgets === 'object') {
        row.home_widget_cols = Number(widgets.cols) > 0 ? Number(widgets.cols) : 12;
        row.home_widget_layout = Array.isArray(widgets.layout) ? widgets.layout.map(String) : [];
        row.home_widget_grid = Array.isArray(widgets.grid)
            ? widgets.grid.map((g) => ({
                id: g.id, x: g.x, y: g.y, w: g.w, h: g.h, size: g.size
            }))
            : [];
    }
    return row;
}
function v2AppearanceMode(settingsSnap) {
    const candidates = [
        settingsSnap && settingsSnap.appearance,
        store && store.v2 && store.v2.user_preferences && store.v2.user_preferences.appearance_mode,
        typeof getOperateThemePreference === 'function' ? getOperateThemePreference() : null
    ];
    for (const value of candidates) {
        if (value === 'dark' || value === 'light' || value === 'system')
            return value;
    }
    return 'dark';
}
function v2EnsureId(obj) {
    if (!obj)
        return null;
    if (!obj.id || !isUuid(obj.id))
        obj.id = newUuid();
    return obj.id;
}
/** schedule_items need show XOR tour, except org calendar_marker (see migration 20261229193000). */
function v2ScheduleParentsForLogisticsMarker(l, orgId, tripsSnap) {
    const showUuid = (l.showId && isUuid(l.showId)) ? l.showId : null;
    if (showUuid)
        return { show_id: showUuid, tour_id: null };
    const tourUuid = (l.tourId && isUuid(l.tourId)) ? l.tourId : null;
    if (tourUuid)
        return { show_id: null, tour_id: tourUuid };
    const belongs = (t) => {
        const tagged = t && (t.organisationId || t.organisation_id);
        return !tagged || tagged === orgId;
    };
    const trips = (tripsSnap || []).filter(belongs);
    const active = store && store.activeTripId;
    const fallback = trips.find(t => t && t.id === active) || trips[0];
    if (fallback && fallback.id && isUuid(fallback.id)) {
        return { show_id: null, tour_id: fallback.id };
    }
    return { show_id: null, tour_id: null };
}
function v2FindLocalByLegacy(table, legacyId) {
    if (!legacyId || !store?.v2)
        return null;
    const list = store.v2[table];
    if (!Array.isArray(list))
        return null;
    return list.find(r => r.legacy_id === legacyId) || null;
}
function v2IdForLegacy(table, legacyId, preferredId) {
    /* Prefer existing DB row for this classification tag so upsert-by-id
       does not collide with unique (organisation_id, legacy_id). */
    const existing = v2FindLocalByLegacy(table, legacyId);
    if (existing?.id)
        return existing.id;
    if (preferredId && isUuid(preferredId)) {
        const byId = (store?.v2?.[table] || []).find(r => r.id === preferredId);
        if (byId?.id)
            return byId.id;
        return preferredId;
    }
    return newUuid();
}
async function v2ResolveLegacyId(sb, table, orgId, legacyId, preferredId) {
    const local = v2IdForLegacy(table, legacyId, preferredId);
    if (legacyId) {
        const byLocalLegacy = v2FindLocalByLegacy(table, legacyId);
        if (byLocalLegacy?.id)
            return byLocalLegacy.id;
    }
    if (preferredId && isUuid(preferredId)) {
        const byId = (store?.v2?.[table] || []).find(r => r.id === preferredId);
        if (byId?.id)
            return byId.id;
    }
    if (legacyId) {
        const { data } = await sb.from(table).select('id,legacy_id')
            .eq('organisation_id', orgId).eq('legacy_id', legacyId).maybeSingle();
        if (data?.id) {
            v2RepoPatchLocal(table, data);
            return data.id;
        }
    }
    if (preferredId && isUuid(preferredId))
        return preferredId;
    return local || newUuid();
}
function v2PreserveLegacyId(table, row) {
    if (!row || !row.id)
        return row;
    const existing = (store?.v2?.[table] || []).find(r => r.id === row.id);
    if (existing?.legacy_id)
        row.legacy_id = existing.legacy_id;
    return row;
}
function v2FindTravelTicket(journeyId, fileId) {
    return (store?.v2?.travel_tickets || []).find(t => t.journey_id === journeyId && t.file_id === fileId) || null;
}
async function v2UpsertTravelTicket(sb, orgId, pass, journeyId, fileId, pax) {
    const existing = v2FindTravelTicket(journeyId, fileId);
    const row = {
        id: existing?.id || (pass._ticketId && isUuid(pass._ticketId) ? pass._ticketId : newUuid()),
        organisation_id: orgId,
        legacy_id: null,
        journey_id: journeyId,
        file_id: fileId,
        ticket_type: 'boarding_pass',
        passenger_name: (pax && pax.name) || pass._passengerName || null,
        seat_number: (pax && pax.seat) || pass._passengerSeat || null,
        ticket_reference: (pax && pax.id) || pass._passengerId || null,
        sort_order: 0
    };
    const data = await v2UpsertOneByLegacy(sb, 'travel_tickets', orgId, row);
    if (data)
        pass._ticketId = data.id;
    return data;
}
async function v2ReconcileTravelTickets(sb, orgId, journeyId, journey) {
    const passes = [...(journey.passes || []), ...(journey.passengers || []).flatMap(p => p.passes || [])];
    const keepFiles = new Set(passes.map(pass => pass.id).filter(Boolean));
    await v2DeleteRemovedChildren(sb, orgId, 'travel_tickets', 'journey_id', journeyId, keepFiles, undefined, 'file_id');
}
async function v2GetMemberRole(sb, orgId) {
    if (isDevHardwireMode())
        return 'owner';
    const user = await getAuthUser();
    if (!user)
        throw new Error('Sign in before saving changes.');
    const { data, error } = await sb.from('organisation_members')
        .select('member_role')
        .eq('organisation_id', orgId)
        .eq('user_id', user.id)
        .maybeSingle();
    v2Throw(error, 'member permission check');
    if (!data?.member_role)
        throw new Error('You no longer belong to this organisation.');
    return data.member_role;
}
/* UUID-primary upsert. Classification tags may still set legacy_id. */
const _v2IdRemaps = new Map(); /* `${table}:${oldId}` -> newId for this push */
function v2ClearIdRemaps() { _v2IdRemaps.clear(); }
function v2ResolvedId(table, id) {
    if (!id)
        return id;
    return _v2IdRemaps.get(table + ':' + id) || id;
}
/* Drop FKs that don't belong to this org — otherwise PostgREST returns 409. */
async function v2OrgScopedFk(sb, table, orgId, id) {
    if (!id || !isUuid(id))
        return null;
    const resolved = v2ResolvedId(table, id);
    const localList = store?.v2?.[table];
    if (Array.isArray(localList)) {
        const local = localList.find(r => r && r.id === resolved);
        if (local) {
            if (local.organisation_id && local.organisation_id !== orgId)
                return null;
            return resolved;
        }
    }
    try {
        const { data } = await sb.from(table).select('id').eq('id', resolved).eq('organisation_id', orgId).maybeSingle();
        return data ? resolved : null;
    }
    catch (e) {
        return null;
    }
}
async function v2UpsertById(sb, table, orgId, rowOrRows) {
    const rows = (Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows]).filter(Boolean);
    if (!rows.length)
        return [];
    const mapped = [];
    for (const r of rows) {
        const row = Object.assign({}, r, { organisation_id: orgId });
        if (row.legacy_id) {
            row.id = await v2ResolveLegacyId(sb, table, orgId, row.legacy_id, row.id);
        }
        else if (!row.id || !isUuid(row.id)) {
            row.id = newUuid();
        }
        if (table === 'journeys' || table === 'hotel_bookings' || table === 'hotels' || table === 'schedule_items' || table === 'checklist_items') {
            v2PreserveLegacyId(table, row);
        }
        if (table === 'journeys' && typeof v2SlimJourneyParentRow === 'function') {
            const slim = v2SlimJourneyParentRow(row);
            slim.organisation_id = orgId;
            mapped.push(slim);
        }
        else {
            mapped.push(row);
        }
    }
    /* Postgres rejects upsert payloads that touch the same id twice.
       Also collapse duplicate legacy_id tags in one batch. */
    const byId = new Map();
    const byLegacy = new Map();
    mapped.forEach(r => {
        if (r.legacy_id && byLegacy.has(r.legacy_id)) {
            const keep = byLegacy.get(r.legacy_id);
            byId.delete(keep.id);
            r.id = keep.id;
        }
        if (r.legacy_id)
            byLegacy.set(r.legacy_id, r);
        byId.set(r.id, r);
    });
    const payload = [...byId.values()];
    /* Show/venue ids are globally unique. If this id already belongs to another
       organisation, skip it. Never copy it into the org currently being saved. */
    try {
        const ids = payload.map(r => r.id).filter(Boolean);
        if (ids.length) {
            const { data: existing } = await sb.from(table).select('id,organisation_id').in('id', ids);
            const foreign = new Set((existing || [])
                .filter(r => r.organisation_id && r.organisation_id !== orgId)
                .map(r => r.id));
            if (foreign.size) {
                for (let i = payload.length - 1; i >= 0; i--) {
                    if (foreign.has(payload[i].id))
                        payload.splice(i, 1);
                }
            }
        }
    }
    catch (e) {
        console.warn('org id ownership check', table, e);
        throw e;
    }
    if (!payload.length)
        return [];
    try {
        const data = await v2RepoUpsert(sb, table, payload, 'id');
        (data || []).forEach(r => { if (r)
            v2RepoPatchLocal(table, r); });
        return data || [];
    }
    catch (e) {
        const msg = String(e && e.message || e);
        /* A duplicate must fail the save. Giving the row a new id would copy it
           into this organisation, which is how the practice booking landed in FIN. */
        if (!/legacy_id/i.test(msg) || !payload.some(r => r.legacy_id))
            throw e;
        /* Stale local cache: resolve each legacy_id from DB and retry once. */
        for (const row of payload) {
            if (!row.legacy_id)
                continue;
            row.id = await v2ResolveLegacyId(sb, table, orgId, row.legacy_id, row.id);
            v2PreserveLegacyId(table, row);
        }
        const retryMap = new Map();
        payload.forEach(r => retryMap.set(r.id, r));
        const data = await v2RepoUpsert(sb, table, [...retryMap.values()], 'id');
        (data || []).forEach(r => { if (r)
            v2RepoPatchLocal(table, r); });
        return data || [];
    }
}
async function v2UpsertOneByLegacy(sb, table, orgId, row) {
    const rows = await v2UpsertById(sb, table, orgId, row);
    return rows[0] || null;
}
async function v2AfterJourneyWrite(sb, orgId, jRow, extras) {
    extras = extras || {};
    if (!jRow || !jRow.id)
        return jRow;
    if (typeof v2SyncJourneySubtype === 'function') {
        await v2SyncJourneySubtype(sb, orgId, jRow, extras);
    }
    if (extras.passengers && typeof v2ReplaceJourneyPassengers === 'function') {
        await v2ReplaceJourneyPassengers(sb, orgId, jRow.id, extras.passengers);
    }
    return jRow;
}
async function v2SyncJourneyDriverContact(sb, orgId, journeyId, contactId) {
    if (!sb || !orgId || !journeyId)
        return;
    if (!contactId) {
        const { error } = await sb.from('journey_contacts')
            .delete().eq('organisation_id', orgId).eq('journey_id', journeyId).eq('contact_role', 'driver');
        v2Throw(error, 'journey_contacts driver delete');
        if (store?.v2?.journey_contacts) {
            store.v2.journey_contacts = store.v2.journey_contacts.filter(r => !(r && r.journey_id === journeyId && r.contact_role === 'driver'));
        }
        return;
    }
    await v2UpsertPk(sb, 'journey_contacts', {
        organisation_id: orgId,
        journey_id: journeyId,
        contact_id: contactId,
        contact_role: 'driver',
        sort_order: 0
    }, 'journey_id,contact_id,contact_role');
}
function v2UniversalFromTo(fromVal, toVal, extras) {
    if (typeof v2PlacesFromEndpoints === 'function') {
        return v2PlacesFromEndpoints(fromVal, toVal, extras || {});
    }
    const from = (typeof v2PlaceForDb === 'function' ? v2PlaceForDb(fromVal) : (fromVal || null));
    const to = (typeof v2PlaceForDb === 'function' ? v2PlaceForDb(toVal) : (toVal || null));
    return {
        departure_location_name: from,
        arrival_location_name: to
    };
}
async function v2UpsertFile(sb, orgId, att, storagePath, mime) {
    const fileId = (att.id && isUuid(att.id)) ? att.id : newUuid();
    att.id = fileId;
    const row = {
        id: fileId,
        organisation_id: orgId,
        legacy_id: null,
        bucket_name: STORAGE_BUCKET,
        storage_path: storagePath,
        original_filename: att.name || null,
        file_title: att.name || null,
        mime_type: mime || mimeFromPassKind(att.kind),
        uploaded_by_user_id: (await getAuthUser())?.id || null
    };
    const { data: byPath, error: lookupError } = await sb.from('files')
        .select('id').eq('organisation_id', orgId).eq('storage_path', storagePath).maybeSingle();
    v2Throw(lookupError, 'files lookup');
    if (byPath) {
        row.id = byPath.id;
        att.id = byPath.id;
        const { data, error } = await sb.from('files').update(row).eq('id', byPath.id).select('*').single();
        v2Throw(error, 'files update');
        v2RepoPatchLocal('files', data);
        return data.id;
    }
    const upserted = await v2UpsertOneByLegacy(sb, 'files', orgId, row);
    return upserted.id;
}
async function v2EnsureContact(sb, orgId, c, cache) {
    if (!c || !c.name)
        return null;
    const key = (c.email || c.phone || c.name).toLowerCase();
    if (cache.has(key))
        return cache.get(key);
    const list = store?.v2?.contacts || [];
    let existing = null;
    if (c.id && isUuid(c.id))
        existing = list.find(x => x.id === c.id) || null;
    if (!existing && c.email) {
        const em = String(c.email).toLowerCase();
        existing = list.find(x => (x.email_address || '').toLowerCase() === em) || null;
    }
    if (!existing && c.phone) {
        existing = list.find(x => x.phone_number === c.phone) || null;
    }
    if (!existing && !c.id && !c.email && !c.phone) {
        const nm = String(c.name).toLowerCase();
        existing = list.find(x => (x.display_name || '').toLowerCase() === nm) || null;
    }
    const cid = existing?.id || (c.id && isUuid(c.id) ? c.id : newUuid());
    c.id = cid;
    const row = {
        id: cid,
        organisation_id: orgId,
        legacy_id: existing?.legacy_id || null,
        display_name: c.name,
        email_address: Object.hasOwn(c, 'email') ? (c.email || null) : (existing?.email_address ?? null),
        phone_number: Object.hasOwn(c, 'phone') ? (c.phone || null) : (existing?.phone_number ?? null),
        whatsapp_number: Object.hasOwn(c, 'whatsapp') ? (c.whatsapp || null) : (existing?.whatsapp_number ?? c.phone ?? null),
        contact_notes: Object.hasOwn(c, 'notes') ? (c.notes || null) : (existing?.contact_notes ?? null)
    };
    const data = await v2UpsertOneByLegacy(sb, 'contacts', orgId, row);
    cache.set(key, data.id);
    return data.id;
}
/* Map UI / free-text key-contact roles onto show_contacts.contact_role.
   Custom "Other" labels are stored as role=other + contact_notes. */
const V2_SHOW_CONTACT_ROLE_MAP = {
    artist_liaison: 'artist_liaison',
    'artist liaison': 'artist_liaison',
    promoter: 'promoter',
    production: 'production',
    venue_manager: 'venue_manager',
    'venue manager': 'venue_manager',
    driver: 'driver',
    emergency: 'emergency',
    other: 'other'
};
function v2MapShowContactRole(role) {
    const raw = role == null ? '' : String(role).trim();
    if (!raw)
        return { role: 'other', notes: null };
    const underscored = raw.toLowerCase().replace(/\s+/g, '_');
    const spaced = raw.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');
    const mapped = V2_SHOW_CONTACT_ROLE_MAP[underscored] || V2_SHOW_CONTACT_ROLE_MAP[spaced];
    if (mapped)
        return { role: mapped, notes: null };
    return { role: 'other', notes: raw };
}
/* Client-minted UUIDs are authoritative — never rewrite them to another row.
   Date+venue collapse only applies when the local show has no real UUID yet
   (legacy / incomplete rows), so we do not invent a second backend id. */
function v2ResolveShowId(s) {
    if (!s)
        return newUuid();
    if (s.id && isUuid(s.id)) {
        const byId = (store?.v2?.shows || []).find(sh => sh.id === s.id);
        if (byId?.id)
            return byId.id;
        return s.id;
    }
    const name = String(s.venue || '').trim().toLowerCase();
    const date = s.date;
    if (date && name) {
        const match = (store?.v2?.shows || []).find(sh => {
            if (String(sh.show_date || '') !== String(date))
                return false;
            const v = (store?.v2?.venues || []).find(x => x.id === sh.venue_id);
            return !!v && String(v.venue_name || '').trim().toLowerCase() === name;
        });
        if (match?.id) {
            s.id = match.id;
            return match.id;
        }
    }
    return v2EnsureId(s);
}
/* Reuse the show's current venue row. Minting a new venue UUID on every
   save was creating duplicate venue rows and leaving old ones behind. */
function v2ResolveVenueIdForShow(s) {
    if (!s)
        return newUuid();
    const existingShow = (store?.v2?.shows || []).find(sh => sh.id === s.id);
    if (existingShow?.venue_id)
        return existingShow.venue_id;
    const name = String(s.venue || '').trim().toLowerCase();
    const city = String(s.city || '').trim().toLowerCase();
    if (name) {
        const match = (store?.v2?.venues || []).find(v => String(v.venue_name || '').trim().toLowerCase() === name &&
            String(v.city || '').trim().toLowerCase() === city);
        if (match?.id)
            return match.id;
    }
    return newUuid();
}
async function v2UpsertPk(sb, table, row, onConflict) {
    const { data, error } = await sb.from(table).upsert(row, { onConflict }).select('*').maybeSingle();
    v2Throw(error, table + ' upsert');
    if (data)
        v2RepoPatchLocal(table, data);
    return data;
}
function itineraryPayloadForDb(it) {
    const copy = Object.assign({}, it || {});
    copy.imgs = (it && it.imgs || []).map(im => ({
        id: im && im.id || null,
        name: im && im.name || '',
        kind: im && im.kind || '',
        mime: im && im.mime || null,
        _storagePath: im && im._storagePath || null
    }));
    return copy;
}
async function deleteDirtyMissing(sb, orgId, dirty, table, localIds) {
    const ids = dirtyIds(dirty, table);
    const gone = goneEntries().filter(g => g.table === table && (!ids || ids.has(g.id))
        && isUuid(g.id) && !localIds.has(g.id)).map(g => g.id);
    if (!gone.length)
        return;
    const { error } = await sb.from(table).delete().eq('organisation_id', orgId).in('id', gone);
    v2Throw(error, table + ' targeted delete');
    if (store?.v2 && Array.isArray(store.v2[table])) {
        const drop = new Set(gone);
        store.v2[table] = store.v2[table].filter(r => r && !drop.has(r.id));
    }
    gone.forEach(id => { if (typeof forgetGone === 'function')
        forgetGone(table, id); });
}
/* Legacy inbox IDs can predate UUIDs. A stable mapping keeps retries idempotent. */
async function itinerarySubmissionId(orgId, id) {
    if (isUuid(id))
        return id;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(orgId + ':itinerary:' + id));
    const bytes = Array.from(new Uint8Array(hash).slice(0, 16), n => n.toString(16).padStart(2, '0')).join('');
    return bytes.slice(0, 8) + '-' + bytes.slice(8, 12) + '-8' + bytes.slice(13, 16)
        + '-8' + bytes.slice(17, 20) + '-' + bytes.slice(20);
}
async function removeSyncedLegacyItineraries(sb, orgId, ids) {
    const prefs = store?.v2?.user_preferences;
    const inbox = prefs?.itinerary_inbox;
    if (!Array.isArray(inbox) || !inbox.some(it => it && ids.has(it.id)))
        return;
    const remaining = inbox.filter(it => !it || !ids.has(it.id));
    const { data, error } = await sb.from('user_preferences').update({ itinerary_inbox: remaining })
        .eq('organisation_id', orgId).eq('user_id', prefs.user_id)
        .eq('itinerary_inbox', JSON.stringify(inbox)).select('itinerary_inbox').maybeSingle();
    v2Throw(error, 'legacy itinerary inbox');
    if (!data) {
        const latest = await sb.from('user_preferences').select('itinerary_inbox')
            .eq('organisation_id', orgId).eq('user_id', prefs.user_id).maybeSingle();
        v2Throw(latest.error, 'legacy itinerary inbox');
        prefs.itinerary_inbox = latest.data?.itinerary_inbox || null;
        if (prefs.itinerary_inbox?.some(it => it && ids.has(it.id))) {
            throw new Error('Itinerary inbox changed during sync; retrying');
        }
        return;
    }
    prefs.itinerary_inbox = data.itinerary_inbox;
}
async function pushItinerarySubmissions(sb, orgId, itineraries, deletedIds) {
    const userId = (await getAuthUser())?.id || null;
    const cache = store?.v2;
    const syncedIds = new Set();
    for (const it of itineraries) {
        const existing = cache?.itinerary_submissions?.find(sub => (sub.raw_scan_response?.id || sub.id) === it.id);
        const id = existing?.id || await itinerarySubmissionId(orgId, it.id);
        const linked = [];
        for (const im of (it.imgs || [])) {
            if (!im)
                continue;
            if (!im._storagePath && typeof im.data === 'string' && !/^(data:|https?:|blob:)/.test(im.data)) {
                im._storagePath = im.data;
            }
            if (!im._storagePath) {
                if (!im.id || !isUuid(im.id))
                    im.id = newUuid();
                const data = im.data?.startsWith('data:') ? im.data : (im._idb ? await idbGet(im.id) : null);
                if (!data)
                    throw new Error('Itinerary attachment is unavailable: ' + (im.name || im.id));
                const uploaded = await uploadFileDataUrl(data, 'itineraries', 'itinerary', im.id);
                im._storagePath = uploaded.path;
                im.mime = uploaded.mime;
            }
            const fileId = await v2UpsertFile(sb, orgId, im, im._storagePath, im.mime || null);
            linked.push(fileId);
        }
        const row = {
            id,
            organisation_id: orgId,
            submission_status: it.fullUploadDone ? 'processed' : (existing?.submission_status || 'pending'),
            source_filename: it.imgs?.[0]?.name || it.source || null,
            raw_scan_response: itineraryPayloadForDb(it)
        };
        if (!existing)
            row.submitted_by_user_id = userId;
        const { data: saved, error } = await sb.from('itinerary_submissions').upsert(row, { onConflict: 'id' }).select('*').single();
        v2Throw(error, 'itinerary_submissions');
        const links = [...new Set(linked)].map(fileId => ({
            organisation_id: orgId,
            itinerary_submission_id: id,
            file_id: fileId
        }));
        if (links.length) {
            const { error } = await sb.from('itinerary_submission_files').upsert(links, { onConflict: 'itinerary_submission_id,file_id' });
            v2Throw(error, 'itinerary_submission_files');
        }
        const { data: priorLinks, error: linkReadError } = await sb.from('itinerary_submission_files').select('file_id')
            .eq('organisation_id', orgId).eq('itinerary_submission_id', id);
        v2Throw(linkReadError, 'itinerary_submission_files');
        const stale = (priorLinks || []).map(link => link.file_id).filter(fileId => !linked.includes(fileId));
        if (stale.length) {
            const { error } = await sb.from('itinerary_submission_files').delete()
                .eq('organisation_id', orgId).eq('itinerary_submission_id', id).in('file_id', stale);
            v2Throw(error, 'itinerary_submission_files delete');
        }
        if (cache) {
            cache.itinerary_submissions = (cache.itinerary_submissions || []).filter(sub => sub.id !== id).concat(saved);
            cache.itinerary_submission_files = (cache.itinerary_submission_files || [])
                .filter(link => link.itinerary_submission_id !== id).concat(links);
        }
        syncedIds.add(it.id);
    }
    if (deletedIds.length) {
        const dropIds = await Promise.all(deletedIds.map(id => {
            const existing = cache?.itinerary_submissions?.find(sub => sub.raw_scan_response?.id === id);
            return existing?.id || itinerarySubmissionId(orgId, id);
        }));
        const { error } = await sb.from('itinerary_submissions').delete().eq('organisation_id', orgId).in('id', dropIds);
        v2Throw(error, 'itinerary_submissions delete');
        if (cache) {
            cache.itinerary_submissions = (cache.itinerary_submissions || []).filter(sub => !dropIds.includes(sub.id));
            cache.itinerary_submission_files = (cache.itinerary_submission_files || [])
                .filter(link => !dropIds.includes(link.itinerary_submission_id));
        }
        deletedIds.forEach(id => syncedIds.add(id));
    }
    if (syncedIds.size)
        await removeSyncedLegacyItineraries(sb, orgId, syncedIds);
    deletedIds.forEach(id => forgetGone('itinerary_submissions', id));
}
/* ---------- Atomic checked saves ----------
   Plan against the last acknowledged revisions. Keep local edits intact if
   the server rejects any revision or operation in the complete transaction. */
async function pushToSupabaseV2(orgId, dirtyIn) {
    const sb = getSupabase();
    if (!sb || !orgId || !store)
        return null;
    const dirty = cloneDirty(dirtyIn || store._dirty);
    if (isEmptyDirty(dirty))
        return null;
    const workspace = store;
    const original = store.v2 || {};
    // A response may be lost after the database committed. Replay the identical
    // request id, then plan any newer edits against its acknowledged revisions.
    if (store._pendingCommit) {
        if (store._pendingCommit.p_organisation_id !== orgId)
            throw new Error('Finish saving the original organisation first.');
        try {
            const result = await v2CommitRequest(sb, store._pendingCommit);
            if (store !== workspace || String(currentOrgId || orgId) !== String(orgId))
                throw new Error('Workspace changed while saving.');
            v2ApplyCommittedChanges(result);
            delete store._pendingCommit;
            return {};
        }
        catch (error) {
            if (error?.cause?.code)
                delete workspace._pendingCommit;
            throw error;
        }
    }
    const staged = JSON.parse(JSON.stringify(original));
    for (const gone of goneEntries()) {
        if (gone.before && Array.isArray(staged[gone.table]) && !staged[gone.table].some(row => row.id === gone.id))
            staged[gone.table].push(gone.before);
    }
    const transaction = v2CreateTransaction(sb, orgId, staged);
    store.v2 = staged;
    try {
        await pushToSupabaseV2Rows(orgId, dirty, transaction.client);
        if (store !== workspace || String(currentOrgId || orgId) !== String(orgId))
            throw new Error('Workspace changed before saving. Retry in the original organisation.');
        const request = transaction.request();
        store._pendingCommit = request;
        if (typeof db !== 'undefined')
            db.write(store);
        const committed = await transaction.commit(request);
        delete store._pendingCommit;
        store.v2 = original;
        v2ApplyCommittedChanges(committed);
        return dirty;
    }
    catch (error) {
        // PostgreSQL errors roll back the whole request. Network errors have an
        // unknown outcome, so retain the request for idempotent replay.
        if (error?.cause?.code)
            delete workspace._pendingCommit;
        throw error;
    }
    finally {
        if (store === workspace && store.v2 === staged)
            store.v2 = original;
    }
}
async function pushToSupabaseV2Rows(orgId, dirtyIn, client) {
    const sb = client || getSupabase();
    if (!sb || !orgId || !store)
        return null;
    v2ClearIdRemaps();
    let dirty = dirtyIn ? cloneDirty(dirtyIn) : cloneDirty(store._dirty);
    /* Empty dirty = no-op (never invent a full-tour rewrite here). Full sync is
       only via persistAll / _forceFullSync which passes { '*': '*' }. */
    if (isEmptyDirty(dirty))
        return null;
    const full = isFullDirty(dirty);
    const needSettings = full || isTableDirty(dirty, 'settings') || isTableDirty(dirty, 'organisation_settings');
    const needPrefs = full || needSettings || isTableDirty(dirty, 'user_preferences');
    const needContacts = full || isTableDirty(dirty, 'contacts');
    const needArtists = full || isTableDirty(dirty, 'artists');
    const needTours = full || isTableDirty(dirty, 'tours');
    const needShows = full || isTableDirty(dirty, 'shows');
    const needIdeas = full || isTableDirty(dirty, 'ideas');
    const needNoteFolders = full || isTableDirty(dirty, 'note_folders');
    const needNotes = full || isTableDirty(dirty, 'notes');
    const needLogistics = full || isTableDirty(dirty, 'journeys')
        || isTableDirty(dirty, 'hotel_bookings') || isTableDirty(dirty, 'schedule_items');
    const needInvoices = full || isTableDirty(dirty, 'invoices');
    const needShowNested = needShows; /* dirty shows still push nested rows for those shows */
    const needTripNested = full || needTours;
    /* Snapshot view data BEFORE any await. Concurrent cloud reloads can replace
       store.events mid-push; reading after awaits would upload stale notes. */
    const eventsSnap = (store.events || []).slice();
    const tripsSnap = (store.trips || []).slice();
    const artistsSnap = (store.artists || []).slice();
    const contactsSnap = (store.contacts || []).slice();
    const ideasSnap = (store.ideas || []).slice();
    const noteFoldersSnap = (store.noteFolders || []).slice();
    const notesSnap = (store.notes || []).slice();
    const invoicesSnap = (store.invoices || []).slice();
    const settingsSnap = store.settings ? Object.assign({}, store.settings) : {};
    const packingTemplateSnap = (settingsSnap.packingTemplate || []).slice();
    const knownSnap = new Set(store._known || []);
    const itineraryDirty = dirtyIds(dirty, 'itinerary_submissions');
    const itinerariesSnap = (store.itineraries || []).filter(it => it?.id)
        .map(it => ({ ...it, imgs: (it.imgs || []).slice() }));
    const itineraryDeletes = goneEntries().filter(g => g.table === 'itinerary_submissions').map(g => g.id);
    const itineraryWrites = itinerariesSnap.filter(it => itineraryDirty?.has(it.id)
        || (itineraryDirty == null && !store.v2?.itinerary_submissions?.some(sub => (sub.raw_scan_response?.id || sub.id) === it.id)
            && !store.v2?.user_preferences?.itinerary_inbox?.some(legacy => legacy?.id === it.id)));
    const memberRole = (needInvoices || needShowNested || full) ? await v2GetMemberRole(sb, orgId) : 'owner';
    const canFinance = v2CanManageFinance(memberRole);
    const contactCache = new Map();
    await v2PushOperationalItems(sb, orgId, dirty, eventsSnap, tripsSnap);
    const belongsHere = (row) => {
        const tagged = row && (row.organisationId || row.organisation_id);
        return !tagged || tagged === orgId;
    };
    const showsAll = eventsSnap.filter(e => (e.kind || 'show') === 'show' && belongsHere(e));
    const logisticsAll = eventsSnap.filter(e => ['travel', 'stay', 'marker'].includes(e.kind) && belongsHere(e));
    /* Freeze nested contact fields so a concurrent cloud reload cannot empty
       s.contacts on the live store object before we upload them. */
    const shows = needShows
        ? filterByDirtyIds(showsAll, dirty, 'shows').map(s => {
            const copy = Object.assign({}, s);
            copy.contacts = Array.isArray(s.contacts)
                ? s.contacts.map(c => (c && typeof c === 'object') ? Object.assign({}, c) : c)
                : [];
            if (s.promoter && typeof s.promoter === 'object')
                copy.promoter = Object.assign({}, s.promoter);
            if (Array.isArray(s.drivers)) {
                copy.drivers = s.drivers.map(d => (d && typeof d === 'object') ? Object.assign({}, d) : d);
            }
            if (Array.isArray(s.flights)) {
                copy.flights = s.flights.map(f => {
                    if (!f || typeof f !== 'object')
                        return f;
                    const row = Object.assign({}, f);
                    row.passengers = Array.isArray(f.passengers)
                        ? f.passengers.map(p => (p && typeof p === 'object')
                            ? Object.assign({}, p, { passes: Array.isArray(p.passes) ? p.passes.slice() : [] })
                            : p)
                        : [];
                    row.passes = Array.isArray(f.passes) ? f.passes.slice() : [];
                    return row;
                });
            }
            return copy;
        })
        : [];
    const logistics = (() => {
        if (!needLogistics)
            return [];
        if (full)
            return logisticsAll;
        const seen = new Set();
        const out = [];
        const add = (row) => { if (row && row.id && !seen.has(row.id)) {
            seen.add(row.id);
            out.push(row);
        } };
        const jIds = dirtyIds(dirty, 'journeys');
        const hIds = dirtyIds(dirty, 'hotel_bookings');
        const mIds = dirtyIds(dirty, 'schedule_items');
        if (isTableDirty(dirty, 'journeys')) {
            logisticsAll.filter(l => l.kind === 'travel' && (jIds == null || jIds.has(l.id))).forEach(add);
        }
        if (isTableDirty(dirty, 'hotel_bookings')) {
            logisticsAll.filter(l => l.kind === 'stay' && (hIds == null || hIds.has(l.id))).forEach(add);
        }
        if (isTableDirty(dirty, 'schedule_items')) {
            logisticsAll.filter(l => l.kind === 'marker' && (mIds == null || mIds.has(l.id))).forEach(add);
        }
        return out;
    })();
    const tripsPush = needTours ? filterByDirtyIds(tripsSnap, dirty, 'tours') : [];
    const contactsPush = needContacts ? filterByDirtyIds(contactsSnap, dirty, 'contacts') : [];
    const ideasPush = needIdeas ? filterByDirtyIds(ideasSnap, dirty, 'ideas') : [];
    const noteFoldersPush = (needNoteFolders || needNotes)
        ? filterByDirtyIds(noteFoldersSnap, dirty, 'note_folders')
        : [];
    /* Notes need their folder rows first — also push any folders those notes reference. */
    const notesPush = needNotes ? filterByDirtyIds(notesSnap, dirty, 'notes') : [];
    if (needNotes && notesPush.length) {
        const folderIds = new Set(noteFoldersPush.map(f => f.id));
        notesPush.forEach(n => {
            if (!n.folderId)
                return;
            if (folderIds.has(n.folderId))
                return;
            const f = noteFoldersSnap.find(x => x.id === n.folderId);
            if (f) {
                noteFoldersPush.push(f);
                folderIds.add(f.id);
            }
        });
    }
    const invoicesPush = needInvoices ? filterByDirtyIds(invoicesSnap, dirty, 'invoices') : [];
    if (needSettings) {
        const settingsRow = {
            organisation_id: orgId,
            base_currency_code: v2Currency(settingsSnap.baseCurrency, 'GBP'),
            home_airport_iata: v2Iata(settingsSnap.homeAirport),
            account_type: V2_ACCT_FROM_STORE[settingsSnap.accountType] || null,
            invoice_prefix: settingsSnap.invoicePrefix || 'INV',
            invoice_default_terms_days: Math.max(0, settingsSnap.invoiceTerms || 30),
            store_sequence: Math.max(1, store._seq || 1)
        };
        {
            const { error } = await sb.from('organisation_settings').upsert(settingsRow, { onConflict: 'organisation_id' });
            if (error && /store_sequence/i.test(error.message || '')) {
                delete settingsRow.store_sequence;
                const retry = await sb.from('organisation_settings').upsert(settingsRow, { onConflict: 'organisation_id' });
                v2Throw(retry.error, 'organisation_settings');
            }
            else {
                v2Throw(error, 'organisation_settings');
            }
        }
        const bill = settingsSnap.billing || {};
        await v2UpsertPk(sb, 'organisation_billing_profiles', {
            organisation_id: orgId,
            billing_name: bill.name || null,
            billing_email_address: bill.email || null,
            billing_phone_number: bill.phone || null,
            address_line_1: bill.address || null,
            address_line_2: bill.addressLine2 || null,
            city: bill.city || null,
            region: bill.region || null,
            postal_code: bill.postcode || null,
            country_code: v2CountryCode(bill.countryCode || bill.country),
            tax_identifier: bill.vatNumber || null,
            bank_account_name: bill.bankAccountName || null,
            bank_account_number: bill.bankAccountNumber || null,
            bank_sort_code: bill.sortCode || null,
            bank_iban: bill.iban || null,
            bank_swift_bic: bill.swift || null,
            payment_notes: bill.paymentNotes || null
        }, 'organisation_id');
        const fx = settingsSnap.fx || {};
        const fxRows = Object.keys(fx).filter(k => /^[A-Z]{3}$/i.test(k)).map(k => ({
            organisation_id: orgId,
            currency_code: k.toUpperCase(),
            rate_to_base: Number(fx[k]) || 1
        }));
        if (fxRows.length) {
            const { error } = await sb.from('organisation_exchange_rates').upsert(fxRows, { onConflict: 'organisation_id,currency_code' });
            v2Throw(error, 'organisation_exchange_rates');
        }
    }
    if (needPrefs) {
        const prefsUserId = await resolvePrefsUserId(sb, orgId);
        if (prefsUserId) {
            const { data, error } = await sb.from('user_preferences').upsert(Object.assign({
                organisation_id: orgId,
                user_id: prefsUserId,
                appearance_mode: v2AppearanceMode(settingsSnap)
            }, v2UserPreferenceColumns(settingsSnap, packingTemplateSnap)), { onConflict: 'organisation_id,user_id' }).select('*').single();
            v2Throw(error, 'user_preferences');
            if (store?.v2)
                store.v2.user_preferences = data;
        }
        else {
            delete dirty.user_preferences;
        }
    }
    if (needContacts) {
        for (const c of contactsPush) {
            await v2EnsureContact(sb, orgId, c, contactCache);
        }
    }
    let defaultArtistId = artistsSnap.find(a => a.default)?.id || artistsSnap[0]?.id || null;
    if (needArtists || needShows) {
        const artistRows = (needArtists ? artistsSnap : artistsSnap.slice(0, 0)).map(a => {
            const id = v2EnsureId(a);
            return {
                id,
                organisation_id: orgId,
                legacy_id: null,
                display_name: a.name || a.display_name || 'Artist',
                is_default: !!a.default
            };
        });
        if (needArtists) {
            if (!artistRows.length && settingsSnap.artistName) {
                const id = newUuid();
                artistRows.push({
                    id,
                    organisation_id: orgId,
                    legacy_id: null,
                    display_name: settingsSnap.artistName,
                    is_default: true
                });
                artistsSnap.push({ id, name: settingsSnap.artistName, default: true });
                if (store)
                    store.artists = artistsSnap.slice();
            }
            if (artistRows.length)
                await v2UpsertById(sb, 'artists', orgId, artistRows);
        }
        defaultArtistId = artistsSnap.find(a => a.default)?.id || artistsSnap[0]?.id || null;
    }
    if (needTours) {
        const tripRows = tripsPush.map(t => ({
            id: v2EnsureId(t),
            organisation_id: orgId,
            legacy_id: null,
            tour_name: t.name,
            color_key: t.color,
            start_date: t.start || null,
            end_date: t.end || null,
            is_archived: !!t.archived
        }));
        if (tripRows.length)
            await v2UpsertById(sb, 'tours', orgId, tripRows);
    }
    const venueIdByShow = {};
    if (needShows) {
        const venueRows = [];
        for (const s of shows) {
            /* Resolve/collapse show id before venue lookup so keys stay stable. */
            v2ResolveShowId(s);
            const hasVenue = !!(String(s.venue || '').trim() || s.city || s.venueAddr);
            if (!hasVenue)
                continue;
            const vid = v2ResolveVenueIdForShow(s);
            venueIdByShow[s.id] = vid;
            const existingVenue = (store.v2?.venues || []).find(v => v.id === vid);
            venueRows.push({
                id: vid,
                organisation_id: orgId,
                legacy_id: existingVenue?.legacy_id || null,
                venue_name: s.venue || 'Venue',
                address_line_1: s.venueAddr || null,
                address_line_2: s.venueAddr2 || null,
                city: s.city || null,
                region: s.venueRegion || null,
                postal_code: s.venuePostcode || null,
                country_code: v2CountryCode(s.country)
            });
        }
        if (venueRows.length)
            await v2UpsertById(sb, 'venues', orgId, venueRows);
        const showRows = [];
        for (const s of shows) {
            const sid = v2ResolveShowId(s);
            const cached = (store.v2?.shows || []).find(sh => sh.id === sid);
            const rawVenueId = v2ResolvedId('venues', venueIdByShow[sid] || cached?.venue_id || null);
            const rawTourId = (s.tripId && isUuid(s.tripId)) ? v2ResolvedId('tours', s.tripId) : null;
            const selectedArtist = artistsSnap.find(a => a.id === s.artistId)
                || artistsSnap.find(a => String(a.name || a.display_name || '').trim().toLowerCase() === String(s.artist || '').trim().toLowerCase());
            const rawArtistId = v2ResolvedId('artists', selectedArtist?.id || (!s.artist ? (s.artistId || cached?.primary_artist_id || defaultArtistId) : null));
            if (s.artist && !rawArtistId)
                throw new Error('The selected artist is not in this organisation. Choose an artist before saving.');
            const venueId = await v2OrgScopedFk(sb, 'venues', orgId, rawVenueId);
            const tourId = await v2OrgScopedFk(sb, 'tours', orgId, rawTourId);
            const artistId = await v2OrgScopedFk(sb, 'artists', orgId, rawArtistId);
            showRows.push({
                id: sid,
                organisation_id: orgId,
                legacy_id: cached?.legacy_id || null,
                tour_id: tourId,
                primary_artist_id: artistId,
                venue_id: venueId,
                venue_name: s.venue || null,
                event_name: s.eventName || null,
                show_date: s.date,
                show_status: V2_SHOW_STATUS_FROM_STORE[s.status] || 'confirmed',
                color_key: s.color || null,
                text_color_key: s.textColor || null,
                venue_arrival_time: s.arrival || null,
                set_start_time: s.setTime || null,
                set_end_time: s.endTime || null,
                set_start_date: (typeof resolveSetStartDate === 'function' ? resolveSetStartDate(s) : (s.setStartDate || s.date)) || s.date || null,
                set_end_date: (typeof resolveSetEndDate === 'function' ? resolveSetEndDate(s) : (s.setEndDate || s.date)) || s.date || null,
                internal_notes: (typeof noteItemsForDb === 'function' ? noteItemsForDb(s.notes) : (s.notes || null)),
                content_plan: s.content || null,
                is_set_done: !!s.setDone,
                no_accommodation: !!s.noAccommodation && !(s.hotel && (s.hotel.name || s.hotel.address || s.hotel.city)),
                readiness: { checks: s.readiness || {}, advancing: s.advancingState || '' }
            });
        }
        if (showRows.length)
            await v2UpsertById(sb, 'shows', orgId, showRows);
    }
    /* Notes + ideas early: small and user-facing. Folders before notes (FK). */
    if (needIdeas) {
        const ideaRows = ideasPush.map((x, i) => ({
            id: v2EnsureId(x),
            organisation_id: orgId,
            legacy_id: null,
            show_id: (x.eventId && isUuid(x.eventId)) ? x.eventId : null,
            tour_id: (x.tripId && isUuid(x.tripId)) ? x.tripId : null,
            idea_type: ['reel', 'caption', 'hook', 'youtube', 'podcast', 'interview', 'location'].includes(x.type) ? x.type : 'other',
            idea_title: x.title,
            idea_note: x.note,
            priority_level: V2_PRIO_FROM_STORE[x.prio] || null,
            is_done: !!x.done,
            sort_order: i
        }));
        if (ideaRows.length)
            await v2UpsertById(sb, 'ideas', orgId, ideaRows);
        const ideaDirty = dirtyIds(dirty, 'ideas');
        if (ideaDirty) {
            const local = new Set(ideasSnap.map(x => x.id));
            const gone = [...ideaDirty].filter(id => id && !local.has(id));
            if (gone.length) {
                const { error } = await sb.from('ideas').delete().eq('organisation_id', orgId).in('id', gone);
                v2Throw(error, 'ideas targeted delete');
            }
        }
    }
    if (needNoteFolders || noteFoldersPush.length) {
        const folderRows = noteFoldersPush.map((x, i) => ({
            id: v2EnsureId(x),
            organisation_id: orgId,
            legacy_id: null,
            folder_name: (x.name || '').trim() || 'Folder',
            sort_order: x.sortOrder != null ? x.sortOrder : i
        }));
        if (folderRows.length)
            await v2UpsertById(sb, 'note_folders', orgId, folderRows);
        const folderDirty = dirtyIds(dirty, 'note_folders');
        if (folderDirty) {
            const local = new Set(noteFoldersSnap.map(x => x.id));
            const gone = [...folderDirty].filter(id => id && !local.has(id));
            if (gone.length) {
                const { error } = await sb.from('note_folders').delete().eq('organisation_id', orgId).in('id', gone);
                v2Throw(error, 'note_folders targeted delete');
            }
        }
    }
    if (needNotes) {
        const noteRows = notesPush.map((x, i) => ({
            id: v2EnsureId(x),
            organisation_id: orgId,
            legacy_id: null,
            note_title: x.title,
            note_body: x.body,
            folder_id: x.folderId || null,
            folder_name: x.folder || null,
            sort_order: i,
            updated_at: x.updated ? new Date(x.updated).toISOString() : undefined
        }));
        if (noteRows.length)
            await v2UpsertById(sb, 'notes', orgId, noteRows);
        const noteDirty = dirtyIds(dirty, 'notes');
        if (noteDirty) {
            const local = new Set(notesSnap.map(x => x.id));
            const gone = [...noteDirty].filter(id => id && !local.has(id));
            if (gone.length) {
                const { error } = await sb.from('notes').delete().eq('organisation_id', orgId).in('id', gone);
                v2Throw(error, 'notes targeted delete');
            }
        }
    }
    const showUuidMap = {};
    showsAll.forEach(s => { showUuidMap[s.id] = s.id; });
    const tourUuidMap = {};
    tripsSnap.forEach(t => { tourUuidMap[t.id] = t.id; });
    for (const s of (needShowNested ? shows : [])) {
        const sid = s.id;
        if (!sid)
            continue;
        if (s.advance) {
            const a = s.advance;
            const runningOrder = (a.schedule || []).map(item => {
                if (!item.id || !isUuid(item.id))
                    item.id = newUuid();
                return {
                    id: item.id,
                    time: item.time || '',
                    label: (item.label || item.title || '').trim()
                };
            }).filter(item => item.time || item.label);
            await v2UpsertPk(sb, 'show_advances', {
                show_id: sid,
                organisation_id: orgId,
                stage_name: a.stage || null,
                access_notes: a.access || null,
                soundcheck_notes: a.soundcheck || null,
                curfew_notes: a.curfew || null,
                dressing_room_notes: a.dressingRoom || null,
                guestlist_notes: a.guestlist || null,
                catering_notes: a.catering || null,
                parking_notes: a.parking || null,
                wifi_notes: a.wifi || null,
                navigation_address: a.navAddr || null,
                general_remarks: a.remarks || null,
                running_order: runningOrder
            }, 'show_id');
        }
        if (canFinance && s.finance) {
            const f = s.finance;
            await v2UpsertPk(sb, 'show_financials', {
                show_id: sid,
                organisation_id: orgId,
                agreed_fee_amount: f.fee,
                currency_code: v2Currency(f.currency, settingsSnap.baseCurrency),
                deal_type: f.dealType || null,
                commission_percent: f.commission,
                per_diem_amount: f.perDiem,
                is_paid: !!f.paid,
                is_estimated: !!f.estimated,
                is_not_disclosed: !!f.notDisclosed
            }, 'show_id');
            const expRows = (f.expenses || []).map((x, i) => ({
                organisation_id: orgId,
                show_id: sid,
                expense_label: x.label || 'Expense',
                expense_amount: Math.max(0, Number(x.amount) || 0),
                currency_code: v2Currency(f.currency, settingsSnap.baseCurrency),
                sort_order: i
            }));
            await v2ReplaceRows(sb, orgId, 'show_expenses', sid, expRows);
        }
        /* Show contacts: primary Artist Liaison (e.promoter) + key contacts (e.contacts).
           Build rows first, then replace-all — never delete before we know inserts work. */
        {
            const scRows = [];
            let scSort = 0;
            const scSeen = new Set();
            if (s.promoter && s.promoter.name) {
                const cid = await v2EnsureContact(sb, orgId, s.promoter, contactCache);
                if (cid) {
                    scSeen.add(cid + '|artist_liaison');
                    scRows.push({
                        organisation_id: orgId,
                        show_id: sid,
                        contact_id: cid,
                        contact_role: 'artist_liaison',
                        is_primary: true,
                        contact_notes: null,
                        sort_order: scSort++
                    });
                }
            }
            for (const ct of (s.contacts || [])) {
                if (!ct || !ct.name)
                    continue;
                const mapped = v2MapShowContactRole(ct.role);
                const cid = await v2EnsureContact(sb, orgId, ct, contactCache);
                if (!cid)
                    continue;
                const dedupe = cid + '|' + mapped.role;
                if (scSeen.has(dedupe))
                    continue;
                scSeen.add(dedupe);
                scRows.push({
                    organisation_id: orgId,
                    show_id: sid,
                    contact_id: cid,
                    contact_role: mapped.role,
                    is_primary: false,
                    contact_notes: mapped.role === 'other' ? (mapped.notes || null) : null,
                    sort_order: scSort++
                });
            }
            await v2ReplaceRows(sb, orgId, 'show_contacts', sid, scRows);
        }
        for (const [i, d] of showDrivers(s).entries()) {
            if (!(d.noGround || d.name || d.phone || d.from || d.to || d.time || d.vehicle || d.arrangement))
                continue;
            if (typeof ensureDriverLocations === 'function')
                ensureDriverLocations(d);
            const arrangeAtTime = d.noGround || d.arrangement === 'arrange_at_time';
            const cid = (!arrangeAtTime && (d.name || d.phone || d.whatsapp))
                ? await v2EnsureContact(sb, orgId, { id: d.id, name: d.name || 'Driver', phone: d.phone, whatsapp: d.whatsapp }, contactCache)
                : null;
            const driverLegacy = 'show_driver_journey:' + (d.id || (sid + ':' + i));
            const title = (typeof driverJourneyLabel === 'function' ? driverJourneyLabel(d) : d.journey) || 'Transfer';
            const places = v2UniversalFromTo(d.fromName || d.from, d.toName || d.to, {
                fromKind: d.fromKind,
                toKind: d.toKind,
                fromName: d.fromName || d.from,
                toName: d.toName || d.to,
                fromAddress: d.fromAddress,
                toAddress: d.toAddress,
                journeyType: 'ground_transfer'
            });
            const groundType = arrangeAtTime
                ? (d.preferredMethod === 'uber' || d.preferredMethod === 'taxi' ? d.preferredMethod : (d.groundType === 'uber' || d.groundType === 'taxi' ? d.groundType : null))
                : (d.groundType || null);
            const jPayload = {
                id: v2IdForLegacy('journeys', driverLegacy, d.id),
                organisation_id: orgId,
                legacy_id: driverLegacy,
                related_show_id: sid,
                tour_id: s.tripId && tourUuidMap[s.tripId] ? tourUuidMap[s.tripId] : null,
                journey_type: 'ground_transfer',
                journey_title: title,
                departure_location_kind: places.departure_location_kind,
                departure_location_name: places.departure_location_name,
                departure_location_address: places.departure_location_address,
                arrival_location_kind: places.arrival_location_kind,
                arrival_location_name: places.arrival_location_name,
                arrival_location_address: places.arrival_location_address,
                departure_at: v2CombineDateTime(d.date || (typeof groundTrueDate === 'function' ? groundTrueDate(s, d) : s.date), d.time),
                note_items: (typeof noteItemsForDb === 'function' ? noteItemsForDb(d.notes) : (d.notes || null)),
                sort_order: i
            };
            if (d.operator)
                jPayload.operator_name = d.operator;
            else if (arrangeAtTime)
                jPayload.operator_name = null;
            const jRow = await v2UpsertOneByLegacy(sb, 'journeys', orgId, jPayload);
            await v2AfterJourneyWrite(sb, orgId, jRow, {
                pickup_instructions: (d.pickup || '').trim() || null,
                vehicle_details: arrangeAtTime ? null : (d.vehicle || null),
                ground_transport_type: groundType,
                arrangement: arrangeAtTime ? 'arrange_at_time' : 'pre_arranged',
                preferred_method: arrangeAtTime ? (d.preferredMethod || d.preferred_method || null) : null
            });
            if (jRow)
                await v2SyncJourneyDriverContact(sb, orgId, jRow.id, arrangeAtTime ? null : cid);
        }
        if (!s.hotel || !(s.hotel.name || s.hotel.address || s.hotel.city)) {
            const bookings = new Set((store.v2?.hotel_booking_shows || []).filter(link => link.show_id === sid).map(link => link.hotel_booking_id));
            const { error } = await sb.from('hotel_booking_shows').delete().eq('organisation_id', orgId).eq('show_id', sid);
            v2Throw(error, 'Accommodation unlink');
            const owned = (store.v2?.hotel_bookings || []).filter(row => bookings.has(row.id) && row.legacy_id === 'show_hotel:' + sid);
            if (owned.length) {
                const { error: removeError } = await sb.from('hotel_bookings').delete().eq('organisation_id', orgId).in('id', owned.map(row => row.id));
                v2Throw(removeError, 'Accommodation removal');
            }
        }
        if (s.hotel && (s.hotel.name || s.hotel.address || s.hotel.city)) {
            const h = s.hotel;
            const hotelLegacy = 'hotel:' + sid;
            const bookingRef = (h.bookingRef || h.conf || '').trim() || null;
            const roomNotes = (typeof noteItemsForDb === 'function' ? noteItemsForDb(h.notes) : ((h.notes || '').trim() || null));
            const hotelRow = await v2UpsertOneByLegacy(sb, 'hotels', orgId, {
                id: v2IdForLegacy('hotels', hotelLegacy, h._hotelId),
                organisation_id: orgId,
                legacy_id: hotelLegacy,
                hotel_name: h.name || 'Hotel',
                address_line_1: h.address || null,
                address_line_2: h.address2 || null,
                city: h.city || null,
                region: h.region || null,
                postal_code: h.postcode || null,
                country_code: v2CountryCode(h.country),
                phone_number: h.phone || null,
                email_address: h.email || null,
                hotel_notes: roomNotes
            });
            if (hotelRow) {
                h._hotelId = hotelRow.id;
                const checkIn = h.checkin || s.date;
                const checkOut = h.checkout || h.checkin || s.date;
                const bookingLegacy = 'show_hotel:' + sid;
                const roomRows = Array.isArray(h.rooms) ? h.rooms : [];
                const refFromRooms = roomRows.map(r => String((r && r.bookingRef) || '').trim()).find(Boolean) || '';
                const primaryRef = bookingRef || refFromRooms || null;
                const checkInTime = typeof v2ClockForDb === 'function' ? v2ClockForDb(h.checkInTime || h.checkIn) : null;
                const checkOutTime = typeof v2ClockForDb === 'function' ? v2ClockForDb(h.checkOutTime || h.checkOut) : null;
                const bkPayload = {
                    id: v2IdForLegacy('hotel_bookings', bookingLegacy, h._bookingId),
                    organisation_id: orgId,
                    legacy_id: bookingLegacy,
                    hotel_id: hotelRow.id,
                    tour_id: s.tripId && tourUuidMap[s.tripId] ? tourUuidMap[s.tripId] : null,
                    check_in_date: checkIn,
                    check_out_date: checkOut >= checkIn ? checkOut : checkIn,
                    check_in_time: checkInTime,
                    check_out_time: checkOutTime,
                    booking_reference: primaryRef,
                    room_notes: roomNotes,
                    is_done: !!h.done
                };
                const bk = await v2UpsertOneByLegacy(sb, 'hotel_bookings', orgId, bkPayload);
                if (bk) {
                    h._bookingId = bk.id;
                    await v2UpsertPk(sb, 'hotel_booking_shows', {
                        organisation_id: orgId,
                        hotel_booking_id: bk.id,
                        show_id: sid
                    }, 'hotel_booking_id,show_id');
                    await v2ReplaceHotelBookingRooms(sb, orgId, bk.id, roomRows);
                }
            }
        }
        if (s.flightNo && !(s.flights || []).length) {
            const primaryLegacy = 'show_primary_flight:' + sid;
            const primaryRow = await v2UpsertOneByLegacy(sb, 'journeys', orgId, {
                id: v2IdForLegacy('journeys', primaryLegacy, s._primaryFlightId),
                organisation_id: orgId,
                legacy_id: primaryLegacy,
                related_show_id: sid,
                tour_id: s.tripId && tourUuidMap[s.tripId] ? tourUuidMap[s.tripId] : null,
                journey_type: 'flight',
                journey_title: s.flightNo,
                journey_status: s.fstatus || null,
                delay_description: s.delay || null,
                status_updated_at: s.fiUpdated ? new Date(s.fiUpdated).toISOString() : null,
                is_live_status: !!s.fiLive,
                sort_order: -1
            });
            await v2AfterJourneyWrite(sb, orgId, primaryRow, {
                flight_number: s.flightNo,
                departure_terminal: s.terminal || null,
                departure_gate: s.gate || null
            });
        }
        for (const [i, f] of (s.flights || []).entries()) {
            if (typeof ensureFlightPassengers === 'function')
                ensureFlightPassengers(f);
            const flightTimes = v2NormalizeJourneyTimes(v2CombineDateTime(s.date, f.dep), v2CombineDateTime(s.date, f.arr));
            const flightLegacy = 'show_flight:' + f.id;
            const paxMeta = (f.passengers || []).map(p => {
                if (!p.id)
                    p.id = newUuid();
                const booking_reference = String(p.booking_reference || p.bookingRef || '').trim();
                const row = { id: p.id, name: p.name || '', seat: p.seat || '' };
                if (booking_reference)
                    row.booking_reference = booking_reference;
                return row;
            });
            const places = v2UniversalFromTo(f.fromName || f.from, f.toName || f.to, {
                fromKind: f.fromKind || 'airport',
                toKind: f.toKind || 'airport',
                fromAddress: f.fromAddress,
                toAddress: f.toAddress,
                journeyType: 'flight'
            });
            const fromIata = v2Iata(f.fromCode || f.from);
            const toIata = v2Iata(f.toCode || f.to);
            const jRow = await v2UpsertOneByLegacy(sb, 'journeys', orgId, {
                id: v2IdForLegacy('journeys', flightLegacy, f.id),
                organisation_id: orgId,
                legacy_id: flightLegacy,
                related_show_id: sid,
                tour_id: s.tripId && tourUuidMap[s.tripId] ? tourUuidMap[s.tripId] : null,
                journey_type: 'flight',
                journey_title: f.code || 'Flight',
                operator_name: f.operator || null,
                booking_reference: f.bookingRef || null,
                departure_location_kind: places.departure_location_kind || 'airport',
                departure_location_name: places.departure_location_name,
                departure_location_address: places.departure_location_address,
                arrival_location_kind: places.arrival_location_kind || 'airport',
                arrival_location_name: places.arrival_location_name,
                arrival_location_address: places.arrival_location_address,
                departure_at: flightTimes.departure_at,
                arrival_at: flightTimes.arrival_at,
                note_items: (typeof noteItemsForDb === 'function' ? noteItemsForDb(f.notes) : ((f.notes && String(f.notes).trim()) ? String(f.notes).trim() : null)),
                journey_status: f.fstatus || null,
                delay_description: f.delay || null,
                status_updated_at: f.fiUpdated ? new Date(f.fiUpdated).toISOString() : null,
                sort_order: i
            });
            await v2AfterJourneyWrite(sb, orgId, jRow, {
                flight_number: f.code || null,
                departure_airport_iata: fromIata,
                arrival_airport_iata: toIata,
                departure_terminal: f.terminal || null,
                departure_gate: f.gate || null,
                from: f.from,
                to: f.to,
                passengers: f.passengers || paxMeta
            });
            for (const pax of (f.passengers || [])) {
                for (const pp of (pax.passes || [])) {
                    const path = await ensurePassUploaded(pp, s.id, f.id);
                    if (!path || !jRow)
                        continue;
                    const fileId = await v2UpsertFile(sb, orgId, pp, path, mimeFromPassKind(pp.kind));
                    await v2UpsertTravelTicket(sb, orgId, pp, jRow.id, fileId, pax);
                }
            }
            /* Legacy top-level passes (pre-passenger model) attach to first passenger.
               Skip any pass already owned by a passenger so we never double-upload. */
            const claimedPassIds = new Set();
            (f.passengers || []).forEach(pax => (pax.passes || []).forEach(pp => {
                if (pp && pp.id)
                    claimedPassIds.add(pp.id);
            }));
            const legacyPasses = (f.passes || []).filter(pp => pp && pp.id && !claimedPassIds.has(pp.id));
            if (legacyPasses.length && jRow) {
                const fallbackPax = (f.passengers && f.passengers[0]) || { id: null, name: '', seat: f.seat || '' };
                for (const pp of legacyPasses) {
                    const path = await ensurePassUploaded(pp, s.id, f.id);
                    if (!path)
                        continue;
                    const fileId = await v2UpsertFile(sb, orgId, pp, path, mimeFromPassKind(pp.kind));
                    await v2UpsertTravelTicket(sb, orgId, pp, jRow.id, fileId, fallbackPax);
                }
            }
            if (jRow)
                await v2ReconcileTravelTickets(sb, orgId, jRow.id, f);
        }
        const chkBatch = (s.checklist || []).map((c, i) => {
            v2EnsureId(c);
            const leg = 'show_checklist:' + c.id;
            const id = v2IdForLegacy('checklist_items', leg, c.id);
            c.id = id;
            return {
                id,
                organisation_id: orgId,
                legacy_id: leg,
                show_id: sid,
                item_label: c.label,
                is_done: !!c.done,
                sort_order: i
            };
        });
        if (chkBatch.length)
            await v2UpsertById(sb, 'checklist_items', orgId, chkBatch);
        const tlBatch = (s.timeline || []).map((t, i) => {
            v2EnsureId(t);
            const leg = 'show_timeline:' + t.id;
            const id = v2IdForLegacy('schedule_items', leg, t.id);
            t.id = id;
            return {
                id,
                organisation_id: orgId,
                legacy_id: leg,
                show_id: sid,
                schedule_item_type: 'custom',
                item_title: t.title || 'Schedule item',
                item_notes: t.sub || null,
                scheduled_date: t.date || (typeof showItemTrueDate === 'function' ? showItemTrueDate(s, t.time) : s.date),
                scheduled_end_date: t.endDate || null,
                scheduled_time: t.time || null,
                is_done: !!t.done,
                sort_order: i
            };
        });
        if (tlBatch.length)
            await v2UpsertById(sb, 'schedule_items', orgId, tlBatch);
        await v2DeleteRemovedChildren(sb, orgId, 'checklist_items', 'show_id', sid, new Set(chkBatch.map(row => row.id)));
        await v2DeleteRemovedChildren(sb, orgId, 'schedule_items', 'show_id', sid, new Set(tlBatch.map(row => row.id)), row => row.schedule_item_type === 'custom');
        const keepJourneys = new Set([
            ...showDrivers(s).map(row => v2FindLocalByLegacy('journeys', 'show_driver_journey:' + row.id)?.id || row.id),
            ...(s.flights || []).map(row => v2FindLocalByLegacy('journeys', 'show_flight:' + row.id)?.id || row.id),
            ...(s.flightNo ? [v2FindLocalByLegacy('journeys', 'show_primary_flight:' + sid)?.id || s._primaryFlightId] : [])
        ].filter(Boolean));
        await v2DeleteRemovedChildren(sb, orgId, 'journeys', 'related_show_id', sid, keepJourneys, row => ['show_driver', 'show_flight', 'show_primary_flight'].includes(v2ClassifyJourney(row)));
        for (const att of (s.attachments || [])) {
            let path = att._storagePath || null;
            if (!path) {
                try {
                    const bytes = att.data?.startsWith('data:') ? att.data : (att._idb ? await idbGet(att.id) : null);
                    if (!bytes)
                        throw new Error('Attachment bytes are unavailable');
                    const up = await uploadFileDataUrl(bytes, s.id, 'attachment', att.id);
                    path = up.path;
                    att._storagePath = path;
                    att.data = up.url;
                }
                catch (e) {
                    throw new Error('An attachment has not reached cloud storage. Your local copy is kept; retry syncing.', { cause: e });
                }
            }
            if (!path)
                continue;
            const fileId = await v2UpsertFile(sb, orgId, att, path, att.mime || att.kind);
            const showFile = {
                organisation_id: orgId,
                show_id: sid,
                file_id: fileId,
                file_type: att.fromItinerary ? 'schedule' : 'other',
                file_title: att.name || null,
                sort_order: att.fromItinerary ? 0 : 1
            };
            if (att.fromItinerary)
                showFile.file_description = 'original_itinerary';
            await v2UpsertPk(sb, 'show_files', showFile, 'show_id,file_id');
        }
        await v2DeleteRemovedChildren(sb, orgId, 'show_files', 'show_id', sid, new Set((s.attachments || []).map(att => att.id)), undefined, 'file_id');
    }
    for (const l of (needLogistics ? logistics : [])) {
        if (l.kind === 'travel') {
            const jType = v2JourneyTypeFromEvent(l) || 'other';
            const showUuid = (l.showId && isUuid(l.showId)) ? l.showId : null;
            const travelTimes = v2NormalizeJourneyTimes(v2CombineDateTime(l.date, l.start), v2CombineDateTime(l.endDate || l.date, l.end));
            const travelLegacy = 'logistics:' + l.id;
            const places = v2UniversalFromTo(l.fromName || l.from, l.toName || l.to, {
                fromKind: l.fromKind,
                toKind: l.toKind,
                fromAddress: l.fromAddress,
                toAddress: l.toAddress,
                journeyType: jType
            });
            const serviceNo = l.flightNo || l.trainNo || l.ferryNo || l.coachNo || null;
            const jPayload = {
                id: v2IdForLegacy('journeys', travelLegacy, l.id),
                organisation_id: orgId,
                legacy_id: travelLegacy,
                related_show_id: showUuid,
                journey_type: jType,
                journey_title: l.title || logisticTypeLabel(l),
                booking_reference: l.bookingRef || null,
                departure_at: travelTimes.departure_at,
                arrival_at: travelTimes.arrival_at,
                departure_location_kind: places.departure_location_kind,
                departure_location_name: places.departure_location_name,
                departure_location_address: places.departure_location_address,
                arrival_location_kind: places.arrival_location_kind,
                arrival_location_name: places.arrival_location_name,
                arrival_location_address: places.arrival_location_address,
                journey_status: l.fstatus || null,
                delay_description: l.delay || null,
                note_items: (typeof noteItemsForDb === 'function' ? noteItemsForDb(l.info) : null),
                is_done: !!l.done,
                sort_order: 0
            };
            const routeTotal = Number(l.routeTotal) || 0;
            if (routeTotal > 1 && l.routeGroupId && typeof isUuid === 'function' && isUuid(l.routeGroupId)) {
                jPayload.route_group_id = l.routeGroupId;
                jPayload.route_index = Number(l.routeIndex) || 0;
                jPayload.route_total = routeTotal;
            }
            else {
                jPayload.route_group_id = null;
                jPayload.route_index = null;
                jPayload.route_total = null;
            }
            if (jType === 'ground_transfer') {
                if (l.operator && l.operator !== l.driverName)
                    jPayload.operator_name = l.operator;
                else if (l.arrangement === 'arrange_at_time' || l.noGround)
                    jPayload.operator_name = null;
            }
            else {
                jPayload.operator_name = l.operator || null;
            }
            let jRow;
            try {
                jRow = await v2UpsertOneByLegacy(sb, 'journeys', orgId, jPayload);
            }
            catch (err) {
                const msg = String(err && err.message || err);
                if (!/route_group_id|route_index|route_total/i.test(msg))
                    throw err;
                delete jPayload.route_group_id;
                delete jPayload.route_index;
                delete jPayload.route_total;
                jRow = await v2UpsertOneByLegacy(sb, 'journeys', orgId, jPayload);
            }
            await v2AfterJourneyWrite(sb, orgId, jRow, {
                flight_number: jType === 'flight' ? serviceNo : null,
                train_number: jType === 'rail' ? serviceNo : null,
                ferry_service_number: jType === 'ferry' ? serviceNo : null,
                coach_service_number: jType === 'coach' ? serviceNo : null,
                departure_terminal: l.terminal || null,
                departure_gate: l.gate || null,
                pickup_instructions: l.pickup || null,
                vehicle_details: l.vehicle || null,
                ground_transport_type: l.groundType || null,
                arrangement: l.arrangement || (jType === 'ground_transfer' && (l.noGround ? 'arrange_at_time' : (l.driverName || l.vehicle ? 'pre_arranged' : null))) || null,
                preferred_method: l.preferredMethod || l.preferred_method || null,
                platform: l.platform || null,
                from: l.from,
                to: l.to,
                passengers: jType === 'rail' ? (l.passengers || []) : undefined
            });
            if (jType === 'ground_transfer' && jRow) {
                const driverCid = (l.driverName || l.phone || l.whatsapp)
                    ? await v2EnsureContact(sb, orgId, { name: l.driverName || 'Driver', phone: l.phone, whatsapp: l.whatsapp }, contactCache)
                    : null;
                await v2SyncJourneyDriverContact(sb, orgId, jRow.id, driverCid);
            }
            if (jType === 'rail') {
                for (const pax of (l.passengers || [])) {
                    for (const pp of (pax.passes || [])) {
                        const path = await ensurePassUploaded(pp, l.showId || l.id, l.id);
                        if (!path || !jRow)
                            continue;
                        const fileId = await v2UpsertFile(sb, orgId, pp, path, mimeFromPassKind(pp.kind));
                        await v2UpsertTravelTicket(sb, orgId, pp, jRow.id, fileId, pax);
                    }
                }
            }
            const claimedPassIds = new Set();
            if (jType === 'rail') {
                (l.passengers || []).forEach(pax => (pax.passes || []).forEach(pp => {
                    if (pp && pp.id)
                        claimedPassIds.add(pp.id);
                }));
            }
            for (const pp of (l.passes || [])) {
                if (pp && pp.id && claimedPassIds.has(pp.id))
                    continue;
                const path = await ensurePassUploaded(pp, l.showId || l.id, l.id);
                if (!path || !jRow)
                    continue;
                const fileId = await v2UpsertFile(sb, orgId, pp, path, mimeFromPassKind(pp.kind));
                await v2UpsertTravelTicket(sb, orgId, pp, jRow.id, fileId);
            }
            if (jRow)
                await v2ReconcileTravelTickets(sb, orgId, jRow.id, l);
        }
        else if (l.kind === 'stay') {
            const stayHotelLegacy = 'hotel:stay:' + l.id;
            const hotelRow = await v2UpsertOneByLegacy(sb, 'hotels', orgId, {
                id: v2IdForLegacy('hotels', stayHotelLegacy, l._hotelId),
                organisation_id: orgId,
                legacy_id: stayHotelLegacy,
                hotel_name: l.place || l.title || 'Hotel',
                address_line_1: l.addr || null
            });
            if (hotelRow) {
                l._hotelId = hotelRow.id;
                const showUuid = (l.showId && isUuid(l.showId)) ? l.showId : null;
                const stayLegacy = 'logistics_stay:' + l.id;
                const bk = await v2UpsertOneByLegacy(sb, 'hotel_bookings', orgId, {
                    id: v2IdForLegacy('hotel_bookings', stayLegacy, l.id),
                    organisation_id: orgId,
                    legacy_id: stayLegacy,
                    hotel_id: hotelRow.id,
                    check_in_date: l.date,
                    check_out_date: l.endDate || l.date,
                    check_in_time: v2ClockForDb(l.start),
                    check_out_time: v2ClockForDb(l.end),
                    booking_reference: l.bookingRef || null,
                    is_done: !!l.done,
                    room_notes: typeof noteItemsForDb === 'function' ? noteItemsForDb(l.info) : (l.info || null)
                });
                if (showUuid && bk) {
                    await v2UpsertPk(sb, 'hotel_booking_shows', {
                        organisation_id: orgId,
                        hotel_booking_id: bk.id,
                        show_id: showUuid
                    }, 'hotel_booking_id,show_id');
                }
            }
        }
        else if (l.kind === 'marker') {
            const parents = v2ScheduleParentsForLogisticsMarker(l, orgId, tripsSnap);
            {
                const markerLegacy = 'logistics_marker:' + l.id;
                await v2UpsertOneByLegacy(sb, 'schedule_items', orgId, {
                    id: v2IdForLegacy('schedule_items', markerLegacy, l.id),
                    organisation_id: orgId,
                    legacy_id: markerLegacy,
                    show_id: parents.show_id,
                    tour_id: parents.tour_id,
                    schedule_item_type: 'calendar_marker',
                    item_title: l.title || 'Calendar marker',
                    item_notes: l.info || null,
                    scheduled_date: l.date,
                    scheduled_time: l.start || null,
                    scheduled_end_date: l.endDate || null,
                    scheduled_end_time: l.end || null,
                    is_all_day: !!l.allDay,
                    is_done: !!l.done,
                    sort_order: 0
                });
            }
        }
    }
    for (const t of (needTripNested ? (full ? tripsSnap : tripsPush) : [])) {
        const tid = t.id;
        if (!tid)
            continue;
        for (const [i, c] of (t.checklist || []).entries()) {
            await v2UpsertOneByLegacy(sb, 'checklist_items', orgId, {
                id: v2EnsureId(c),
                organisation_id: orgId,
                legacy_id: 'tour_checklist:' + c.id,
                tour_id: tid,
                item_label: c.label,
                is_done: !!c.done,
                sort_order: i
            });
        }
        for (const [i, tl] of (t.timeline || []).entries()) {
            await v2UpsertOneByLegacy(sb, 'schedule_items', orgId, {
                id: v2EnsureId(tl),
                organisation_id: orgId,
                legacy_id: 'tour_timeline:' + tl.id,
                tour_id: tid,
                schedule_item_type: tl.type === 'deadline' ? 'deadline' : (tl.type === 'marker' ? 'calendar_marker' : 'custom'),
                item_title: tl.title || 'Tour schedule item',
                item_notes: tl.sub || null,
                scheduled_date: tl.date || t.start,
                scheduled_time: tl.time || null,
                scheduled_end_date: tl.endDate || null,
                scheduled_end_time: tl.endTime || null,
                is_all_day: !!tl.allDay,
                is_done: !!tl.done,
                sort_order: i
            });
        }
        for (const [i, em] of (t.emergency || []).entries()) {
            const cid = await v2EnsureContact(sb, orgId, em, contactCache);
            if (cid) {
                await v2UpsertPk(sb, 'tour_contacts', {
                    organisation_id: orgId,
                    tour_id: tid,
                    contact_id: cid,
                    contact_role: 'emergency',
                    sort_order: i
                }, 'tour_id,contact_id,contact_role');
            }
        }
    }
    const packingTemplate = packingTemplateSnap;
    if (needSettings && packingTemplate.length) {
        let pl = null;
        const { data: existing } = await sb.from('packing_lists')
            .select('id')
            .eq('organisation_id', orgId)
            .eq('is_organisation_template', true)
            .limit(1)
            .maybeSingle();
        pl = existing;
        if (!pl) {
            const { data: inserted, error } = await sb.from('packing_lists').insert({
                organisation_id: orgId,
                list_name: 'Default packing list',
                is_organisation_template: true,
                is_archived: false
            }).select('id').single();
            v2Throw(error, 'packing_lists');
            pl = inserted;
        }
        if (pl) {
            const itemRows = packingTemplate.map((label, i) => ({
                organisation_id: orgId,
                packing_list_id: pl.id,
                item_label: label,
                is_done: false,
                sort_order: i
            }));
            await v2ReplaceRows(sb, orgId, 'packing_list_items', pl.id, itemRows);
        }
    }
    if (needInvoices && !canFinance)
        throw new Error('Only owners and admins can save invoices.');
    if (canFinance && needInvoices) {
        for (const inv of invoicesPush) {
            if (!isUuid(inv.id))
                throw new Error('Invoice ID is invalid.');
            const lines = (inv.lines || []).map(l => ({
                line_label: l.label || 'Item', line_description: l.description || null,
                quantity: 1, unit_amount: Number(l.amount) || 0
            }));
            const { data, error } = await sb.rpc('save_invoice_v2', {
                p_organisation_id: orgId,
                p_invoice: {
                    id: inv.id, show_id: inv.eventId || null, invoice_date: inv.date || todayISO(),
                    due_date: inv.dueDate || null, client_name: inv.client || 'Unknown client',
                    client_email_address: inv.clientEmail || null, client_address: inv.clientAddr || null,
                    currency_code: v2Currency(inv.currency, settingsSnap.baseCurrency),
                    invoice_status: inv.status || 'draft', payment_terms_days: inv.terms ?? 30,
                    invoice_notes: inv.notes || null
                },
                p_lines: lines
            });
            v2Throw(error, 'invoice save');
            if (!data?.invoice?.id)
                throw new Error('The server did not confirm the invoice save.');
            if (data.invoice.invoice_number)
                inv.number = data.invoice.invoice_number;
            const live = (store.invoices || []).find(row => row.id === inv.id);
            if (live)
                live.number = inv.number;
            v2RepoPatchLocal('invoices', data.invoice);
            if (store.v2) {
                store.v2.invoice_line_items = (store.v2.invoice_line_items || []).filter(row => row.invoice_id !== inv.id)
                    .concat(data.lines || []);
            }
            if (typeof notifyStore === 'function')
                notifyStore();
        }
        const invoiceDirty = dirtyIds(dirty, 'invoices');
        if (invoiceDirty) {
            const present = new Set(invoicesSnap.map(inv => inv.id));
            for (const id of invoiceDirty) {
                if (present.has(id))
                    continue;
                const { error } = await sb.rpc('delete_invoice_v2', { p_organisation_id: orgId, p_invoice_id: id });
                v2Throw(error, 'invoice delete');
                v2RepoRemoveLocal('invoices', id);
            }
        }
    }
    /* Targeted deletes for dirty show/tour ids removed locally. */
    if (needShows) {
        const showDirty = dirtyIds(dirty, 'shows');
        if (showDirty) {
            const local = new Set(showsAll.map(s => s.id));
            const gone = [...showDirty].filter(id => id && !local.has(id));
            if (gone.length) {
                const { error } = await sb.from('shows').delete().eq('organisation_id', orgId).in('id', gone);
                v2Throw(error, 'shows targeted delete');
            }
        }
    }
    if (needLogistics) {
        const localJourneyIds = new Set(logisticsAll.filter(l => l.kind === 'travel').map(l => l.id));
        const localHotelIds = new Set(logisticsAll.filter(l => l.kind === 'stay').map(l => l.id));
        const localMarkerIds = new Set(logisticsAll.filter(l => l.kind === 'marker').map(l => l.id));
        for (const parent of [...showsAll, ...tripsSnap]) {
            (parent.timeline || []).forEach(item => { if (item.id)
                localMarkerIds.add(item.id); });
        }
        showsAll.forEach(s => {
            (s.flights || []).forEach(f => { if (f && f.id)
                localJourneyIds.add(f.id); });
        });
        await deleteDirtyMissing(sb, orgId, dirty, 'journeys', localJourneyIds);
        await deleteDirtyMissing(sb, orgId, dirty, 'hotel_bookings', localHotelIds);
        await deleteDirtyMissing(sb, orgId, dirty, 'schedule_items', localMarkerIds);
    }
    if (needTours) {
        const tourDirty = dirtyIds(dirty, 'tours');
        if (tourDirty) {
            const local = new Set(tripsSnap.map(t => t.id));
            const gone = [...tourDirty].filter(id => id && !local.has(id));
            if (gone.length) {
                const { error } = await sb.from('tours').delete().eq('organisation_id', orgId).in('id', gone);
                v2Throw(error, 'tours targeted delete');
            }
        }
    }
    if (itineraryWrites.length || itineraryDeletes.length) {
        await pushItinerarySubmissions(sb, orgId, itineraryWrites, itineraryDeletes);
    }
    if (full) {
        const localShowIds = new Set(showsAll.map(s => s.id));
        const localLogIds = new Set(logisticsAll.map(l => l.id));
        const localTripIds = new Set(tripsSnap.map(t => t.id));
        const localIdeaIds = new Set(ideasSnap.map(x => x.id));
        const localNoteFolderIds = new Set(noteFoldersSnap.map(x => x.id));
        const localNoteIds = new Set(notesSnap.map(x => x.id));
        const localFileIds = new Set((store.v2?.itinerary_submission_files || []).map(link => link.file_id));
        showsAll.forEach(s => {
            (s.attachments || []).forEach(a => { if (a.id)
                localFileIds.add(a.id); });
            (s.flights || []).forEach(f => {
                if (typeof flightAllPasses === 'function') {
                    flightAllPasses(f).forEach(p => { if (p.id)
                        localFileIds.add(p.id); });
                }
                else {
                    (f.passes || []).forEach(p => { if (p.id)
                        localFileIds.add(p.id); });
                    (f.passengers || []).forEach(pax => (pax.passes || []).forEach(p => { if (p.id)
                        localFileIds.add(p.id); }));
                }
            });
        });
        logisticsAll.forEach(l => {
            (l.passes || []).forEach(p => { if (p.id)
                localFileIds.add(p.id); });
            (l.passengers || []).forEach(pax => (pax.passes || []).forEach(p => { if (p.id)
                localFileIds.add(p.id); }));
        });
        const known = knownSnap;
        async function deleteOrphansById(table, localSet) {
            const { data: rows } = await sb.from(table).select('id').eq('organisation_id', orgId);
            const orphans = (rows || [])
                .map(r => r.id)
                .filter(id => id && !localSet.has(id) && known.has(id));
            if (orphans.length) {
                const { error } = await sb.from(table).delete().eq('organisation_id', orgId).in('id', orphans);
                v2Throw(error, table + ' orphan delete');
            }
        }
        const journeyLocalIds = new Set([
            ...localLogIds,
            ...showsAll.flatMap(s => (s.flights || []).map(f => f.id)),
            ...showsAll.flatMap(s => showDrivers(s).map(d => d.id)),
            ...showsAll.map(s => s._primaryFlightId).filter(Boolean)
        ]);
        await deleteOrphansById('shows', localShowIds);
        await deleteOrphansById('journeys', journeyLocalIds);
        await deleteOrphansById('tours', localTripIds);
        await deleteOrphansById('ideas', localIdeaIds);
        await deleteOrphansById('notes', localNoteIds);
        await deleteOrphansById('note_folders', localNoteFolderIds);
        await deleteOrphansById('files', localFileIds);
        store._known = [
            ...localShowIds, ...localLogIds, ...localTripIds, ...localIdeaIds,
            ...localNoteFolderIds, ...localNoteIds, ...localFileIds,
            ...showsAll.flatMap(s => (s.flights || []).map(f => f.id))
        ];
    }
    return dirty;
}
async function v2ReplaceRows(sb, orgId, table, parentId, rows) {
    const { data, error } = await sb.rpc('replace_organisation_rows_v2', {
        p_organisation_id: orgId, p_table: table, p_parent_id: parentId, p_rows: rows
    });
    v2Throw(error, table + ' replacement');
    if (!Array.isArray(data))
        throw new Error('The server did not confirm ' + table + '.');
    if (store?.v2) {
        const key = table === 'packing_list_items' ? 'packing_list_id' : 'show_id';
        store.v2[table] = (store.v2[table] || []).filter(row => row[key] !== parentId).concat(data);
    }
    return data;
}
