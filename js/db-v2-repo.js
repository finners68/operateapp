/* Targeted V2 table access — load org slice, upsert/delete by primary key. */
function v2RepoThrow(error, label) {
    if (!error)
        return;
    const msg = error.message || error.error_description || JSON.stringify(error);
    const e = new Error((label || 'v2 repo') + ': ' + msg);
    e.cause = error;
    throw e;
}
/* PostgREST PGRST204: payload includes a column that no longer exists. */
function v2UnknownColumnFromError(error, table) {
    const msg = String((error && (error.message || error.details || error.hint || error.error_description)) || error || '');
    const tableBit = table ? (" of '" + table + "'") : '';
    const patterns = [
        new RegExp("Could not find the '([^']+)' column" + tableBit, 'i'),
        /Could not find the '([^']+)' column/i,
        /column "([^"]+)" of relation/i,
        /column ([a-z_][a-z0-9_]*) does not exist/i
    ];
    for (let i = 0; i < patterns.length; i++) {
        const m = msg.match(patterns[i]);
        if (m && m[1])
            return m[1];
    }
    return null;
}
function v2StripUnknownColumn(rows, col) {
    if (!col)
        return false;
    let stripped = false;
    (rows || []).forEach(r => {
        if (r && Object.prototype.hasOwnProperty.call(r, col)) {
            delete r[col];
            stripped = true;
        }
    });
    return stripped;
}
const workspaceReadPromises = new WeakMap();
const WORKSPACE_OBJECT_TABLES = new Set(['organisation_settings', 'organisation_billing_profiles', 'user_preferences']);
/* Optional until Supabase migration 20261229180000_hotel_booking_times_and_rooms is applied. */
const WORKSPACE_OPTIONAL_TABLES = new Set(['hotel_booking_rooms']);
const WORKSPACE_TABLES = ["organisation_settings", "organisation_billing_profiles", "organisation_exchange_rates", "user_preferences", "artists", "tours", "venues", "shows", "show_advances", "show_financials", "show_expenses", "journeys", "journey_flight_details", "journey_rail_details", "journey_ground_details", "journey_ferry_details", "journey_coach_details", "journey_passengers", "hotels", "hotel_bookings", "hotel_booking_shows", "hotel_booking_rooms", "schedule_items", "checklist_items", "contacts", "show_contacts", "tour_contacts", "journey_contacts", "files", "show_files", "travel_tickets", "invoices", "invoice_line_items", "packing_lists", "packing_list_items", "itinerary_submissions", "itinerary_submission_files", "ideas", "note_folders", "notes"];
function v2MissingRelationError(error) {
    if (!error)
        return false;
    const msg = String(error.message || error.details || error.hint || '');
    const code = String(error.code || '');
    return code === '42P01' || code === 'PGRST205'
        || /relation .* does not exist/i.test(msg)
        || /Could not find the table/i.test(msg);
}
function v2NormalizeWorkspaceSnapshot(data) {
    const out = data && typeof data === 'object' ? data : {};
    WORKSPACE_OPTIONAL_TABLES.forEach(table => {
        if (!Object.prototype.hasOwnProperty.call(out, table) || !Array.isArray(out[table]))
            out[table] = [];
    });
    return out;
}
async function v2RepoFetchOrg(sb, orgId) {
    let reads = workspaceReadPromises.get(sb);
    if (!reads) {
        reads = new Map();
        workspaceReadPromises.set(sb, reads);
    }
    if (reads.has(orgId))
        return reads.get(orgId);
    const pending = (async () => {
        if (typeof sb.rpc !== 'function')
            return v2RepoFetchOrgLegacy(sb, orgId);
        const { data, error } = await sb.rpc('get_organisation_snapshot_v2', { p_organisation_id: orgId });
        if (error) {
            if (error.code === 'PGRST202')
                return v2RepoFetchOrgLegacy(sb, orgId);
            v2RepoThrow(error, 'workspace snapshot');
        }
        const normalized = v2NormalizeWorkspaceSnapshot(data);
        for (const table of WORKSPACE_TABLES) {
            const valid = Object.prototype.hasOwnProperty.call(normalized, table) &&
                (WORKSPACE_OBJECT_TABLES.has(table) ? (normalized[table] === null || (typeof normalized[table] === 'object' && !Array.isArray(normalized[table]))) : Array.isArray(normalized[table]));
            if (!valid)
                throw new Error('The server returned an incomplete workspace. Please retry.');
        }
        return normalized;
    })().finally(() => reads.delete(orgId));
    reads.set(orgId, pending);
    return pending;
}
async function v2RepoFetchOrgLegacy(sb, orgId) {
    const q = (table, opts) => {
        let chain = sb.from(table).select('*').eq('organisation_id', orgId);
        if (opts?.isNull)
            chain = chain.is(opts.isNull, null);
        if (opts?.order)
            chain = chain.order(opts.order);
        return chain;
    };
    const [{ data: organisation_settings, error: e0 }, { data: organisation_billing_profiles, error: e1 }, { data: organisation_exchange_rates, error: e2 }, { data: user_preferences, error: e3 }, { data: artists, error: e4 }, { data: tours, error: e5 }, { data: venues, error: e6 }, { data: shows, error: e7 }, { data: show_advances, error: e8 }, { data: show_financials, error: e9 }, { data: show_expenses, error: e10 }, { data: journeys, error: e11 }, { data: journey_flight_details, error: e11a }, { data: journey_rail_details, error: e11b }, { data: journey_ground_details, error: e11c }, { data: journey_ferry_details, error: e11d }, { data: journey_coach_details, error: e11e }, { data: journey_passengers, error: e11f }, { data: hotels, error: e12 }, { data: hotel_bookings, error: e13 }, { data: hotel_booking_shows, error: e14 }, { data: hotel_booking_rooms, error: e14a }, { data: schedule_items, error: e15 }, { data: checklist_items, error: e16 }, { data: contacts, error: e17 }, { data: show_contacts, error: e18 }, { data: tour_contacts, error: e19 }, { data: journey_contacts, error: e20 }, { data: files, error: e21 }, { data: show_files, error: e22 }, { data: travel_tickets, error: e23 }, { data: invoices, error: e24 }, { data: invoice_line_items, error: e25 }, { data: packing_lists, error: e26 }, { data: packing_list_items, error: e27 }, { data: itinerary_submissions, error: e28 }, { data: itinerary_submission_files, error: e29 }, { data: ideas, error: e30 }, { data: note_folders, error: e31 }, { data: notes, error: e32 }] = await Promise.all([
        q('organisation_settings').maybeSingle(),
        q('organisation_billing_profiles').maybeSingle(),
        q('organisation_exchange_rates'),
        sb.from('user_preferences').select('*').eq('organisation_id', orgId).maybeSingle(),
        q('artists'),
        q('tours', { order: 'start_date' }),
        q('venues'),
        q('shows', { order: 'show_date' }),
        q('show_advances'),
        q('show_financials'),
        q('show_expenses', { order: 'sort_order' }),
        q('journeys', { order: 'sort_order' }),
        q('journey_flight_details'),
        q('journey_rail_details'),
        q('journey_ground_details'),
        q('journey_ferry_details'),
        q('journey_coach_details'),
        q('journey_passengers'),
        q('hotels'),
        q('hotel_bookings'),
        q('hotel_booking_shows'),
        q('hotel_booking_rooms', { order: 'sort_order' }),
        q('schedule_items', { order: 'sort_order' }),
        q('checklist_items', { order: 'sort_order' }),
        q('contacts'),
        q('show_contacts', { order: 'sort_order' }),
        q('tour_contacts', { order: 'sort_order' }),
        q('journey_contacts', { order: 'sort_order' }),
        q('files'),
        q('show_files', { order: 'sort_order' }),
        q('travel_tickets', { order: 'sort_order' }),
        q('invoices'),
        q('invoice_line_items', { order: 'sort_order' }),
        sb.from('packing_lists').select('*').eq('organisation_id', orgId).eq('is_organisation_template', true),
        q('packing_list_items', { order: 'sort_order' }),
        q('itinerary_submissions', { order: 'created_at' }),
        q('itinerary_submission_files'),
        q('ideas', { order: 'sort_order' }),
        q('note_folders', { order: 'sort_order' }),
        q('notes', { order: 'sort_order' })
    ]);
    const errs = [e0, e1, e2, e3, e4, e5, e6, e7, e8, e9, e10, e11, e11a, e11b, e11c, e11d, e11e, e11f, e12, e13, e14, e14a, e15, e16, e17, e18, e19, e20, e21, e22, e23, e24, e25, e26, e27, e28, e29, e30, e31, e32];
    const roomsMissing = e14a && v2MissingRelationError(e14a);
    const first = errs.find(err => err && !(err === e14a && roomsMissing));
    if (first)
        v2RepoThrow(first, 'v2RepoFetchOrg');
    const safeRooms = roomsMissing ? [] : (hotel_booking_rooms || []);
    return {
        organisation_settings: organisation_settings || null,
        organisation_billing_profiles: organisation_billing_profiles || null,
        organisation_exchange_rates: organisation_exchange_rates || [],
        user_preferences: user_preferences || null,
        artists: artists || [],
        tours: tours || [],
        venues: venues || [],
        shows: shows || [],
        show_advances: show_advances || [],
        show_financials: show_financials || [],
        show_expenses: show_expenses || [],
        journeys: journeys || [],
        journey_flight_details: journey_flight_details || [],
        journey_rail_details: journey_rail_details || [],
        journey_ground_details: journey_ground_details || [],
        journey_ferry_details: journey_ferry_details || [],
        journey_coach_details: journey_coach_details || [],
        journey_passengers: journey_passengers || [],
        hotels: hotels || [],
        hotel_bookings: hotel_bookings || [],
        hotel_booking_shows: hotel_booking_shows || [],
        hotel_booking_rooms: safeRooms,
        schedule_items: schedule_items || [],
        checklist_items: checklist_items || [],
        contacts: contacts || [],
        show_contacts: show_contacts || [],
        tour_contacts: tour_contacts || [],
        journey_contacts: journey_contacts || [],
        files: files || [],
        show_files: show_files || [],
        travel_tickets: travel_tickets || [],
        invoices: invoices || [],
        invoice_line_items: invoice_line_items || [],
        packing_lists: packing_lists || [],
        packing_list_items: packing_list_items || [],
        itinerary_submissions: itinerary_submissions || [],
        itinerary_submission_files: itinerary_submission_files || [],
        ideas: ideas || [],
        note_folders: note_folders || [],
        notes: notes || []
    };
}
async function v2RepoUpsert(sb, table, rowOrRows, onConflict) {
    const rows = (Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows]).filter(Boolean);
    if (!rows.length)
        return [];
    const conflict = onConflict || 'id';
    // A schema mismatch must leave the edit pending, never discard its fields.
    const { data, error } = await sb.from(table).upsert(rows, { onConflict: conflict }).select('*');
    v2RepoThrow(error, table + ' upsert');
    return data || [];
}
/* Patch a row into the in-memory v2 collection by id. */
function v2RepoPatchLocal(table, row) {
    if (!store || !store.v2 || !row)
        return;
    const list = store.v2[table];
    if (!Array.isArray(list)) {
        store.v2[table] = row;
        return;
    }
    const keys = v2RepoRowKeys(table);
    if (keys.some(key => row[key] == null))
        return;
    const i = list.findIndex(r => r && keys.every(key => r[key] === row[key]));
    if (i >= 0)
        list[i] = Object.assign({}, list[i], row);
    else
        list.push(row);
}
function v2RepoRowKeys(table) {
    if (['show_advances', 'show_financials'].includes(table))
        return ['show_id'];
    if (['organisation_settings', 'organisation_billing_profiles', 'venue_workspaces'].includes(table))
        return ['organisation_id'];
    if (table === 'user_preferences')
        return ['organisation_id', 'user_id'];
    if (table === 'organisation_exchange_rates')
        return ['organisation_id', 'currency_code'];
    if (table === 'hotel_booking_shows')
        return ['hotel_booking_id', 'show_id'];
    if (table === 'tour_contacts')
        return ['tour_id', 'contact_id', 'contact_role'];
    if (table === 'journey_contacts')
        return ['journey_id', 'contact_id', 'contact_role'];
    if (/^journey_(flight|rail|ground|ferry|coach)_details$/.test(table))
        return ['journey_id'];
    return ['id'];
}
function v2RepoRemoveLocal(table, id) {
    if (!store || !store.v2 || !id)
        return;
    const list = store.v2[table];
    if (!Array.isArray(list))
        return;
    const row = typeof id === 'object' ? id : { [v2RepoRowKeys(table)[0]]: id };
    const keys = v2RepoRowKeys(table);
    if (keys.some(key => row[key] == null))
        return;
    store.v2[table] = list.filter(r => !keys.every(key => r[key] === row[key]));
}
