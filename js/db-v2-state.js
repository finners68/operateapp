/* V2-native in-memory state. View projections (events/trips/…) are composed
   for existing screens; entity collections under store.v2 are source of truth. */
const DB_KEY = 'operate.v2.state';
const DB_KEY_LEGACY = 'artisthq.v2';
const DB_BACKUP_KEY = DB_KEY + '.backup';
function newUuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID)
        return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
}
function emptyV2Collections() {
    return {
        organisation_settings: null,
        organisation_billing_profiles: null,
        organisation_exchange_rates: [],
        user_preferences: null,
        artists: [],
        tours: [],
        venues: [],
        shows: [],
        show_advances: [],
        show_financials: [],
        show_expenses: [],
        journeys: [],
        journey_flight_details: [],
        journey_rail_details: [],
        journey_ground_details: [],
        journey_ferry_details: [],
        journey_coach_details: [],
        journey_passengers: [],
        hotels: [],
        hotel_bookings: [],
        hotel_booking_shows: [],
        hotel_booking_rooms: [],
        schedule_items: [],
        checklist_items: [],
        contacts: [],
        show_contacts: [],
        tour_contacts: [],
        journey_contacts: [],
        files: [],
        show_files: [],
        travel_tickets: [],
        invoices: [],
        invoice_line_items: [],
        packing_lists: [],
        packing_list_items: [],
        itinerary_submissions: [],
        itinerary_submission_files: [],
        ideas: [],
        note_folders: [],
        notes: []
    };
}
function emptyOperateState() {
    return {
        _seq: 1,
        organisationId: null,
        activeTripId: null,
        activeShowId: null,
        tab: 'home',
        v2: emptyV2Collections(),
        _dirty: Object.create(null), // table -> Set of ids (or '*' for full table)
        settings: {
            artistName: 'You',
            packingTemplate: ['Passport', 'USBs', 'Headphones', 'Power Bank', 'Chargers', 'Camera', 'SD Cards', 'Laptop', 'IEMs'],
            baseCurrency: 'GBP',
            baseCurrencyAuto: true,
            fx: { GBP: 1, EUR: 0.86 },
            billing: { name: '', address: '', taxId: '', iban: '', email: '' },
            invoicePrefix: 'INV', invoiceSeq: 1, invoiceTerms: 14,
            accountType: 'dj', homeAirport: 'AMS',
            security: { enabled: false, pin: '', scope: 'finance', biometric: false }
        },
        artists: [{ id: newUuid(), name: 'You', default: true }],
        events: [],
        trips: [],
        ideas: [],
        notes: [],
        noteFolders: [],
        drivers: [],
        hotels: [],
        contacts: [],
        invoices: [],
        itineraries: [],
        packing: [],
        reminders: [],
        _known: []
    };
}
function clearLegacyLocalStore() {
    try {
        localStorage.removeItem(DB_KEY_LEGACY);
    }
    catch (e) { }
    try {
        localStorage.removeItem(DB_KEY_LEGACY + '.prelogistics');
    }
    catch (e) { }
}
function _dirtyEpochKey(table, id) {
    return String(table) + ':' + String(id == null ? '*' : id);
}
function _bumpDirtyEpoch(table, id) {
    if (!store)
        return 0;
    if (!store._dirtyEpoch)
        store._dirtyEpoch = Object.create(null);
    const key = _dirtyEpochKey(table, id);
    store._dirtyEpoch[key] = (store._dirtyEpoch[key] || 0) + 1;
    return store._dirtyEpoch[key];
}
function _dirtyEpoch(table, id) {
    if (!store || !store._dirtyEpoch)
        return 0;
    return store._dirtyEpoch[_dirtyEpochKey(table, id)] || 0;
}
function markDirty(table, id) {
    if (!store)
        return;
    if (!store._dirty)
        store._dirty = Object.create(null);
    if (id == null || id === '*') {
        store._dirty[table] = '*';
        _bumpDirtyEpoch(table, '*');
        return;
    }
    if (store._dirty[table] === '*') {
        _bumpDirtyEpoch(table, id);
        noteEditTime(table, id);
        return;
    }
    if (!(store._dirty[table] instanceof Set))
        store._dirty[table] = new Set();
    store._dirty[table].add(id);
    _bumpDirtyEpoch(table, id);
    noteEditTime(table, id);
}
/* When a person last edited each item, for "newest wins" sync. Saved with
   the rest of the store, so edits made offline keep their real time. */
function noteEditTime(table, id) {
    if (!store || id == null || id === '*')
        return;
    if (!store._editedAt || typeof store._editedAt !== 'object')
        store._editedAt = Object.create(null);
    store._editedAt[String(table) + ':' + String(id)] = Date.now();
}
function editTimeOf(table, id) {
    const map = store && store._editedAt;
    const t = map && map[String(table) + ':' + String(id)];
    return Number.isFinite(t) ? t : null;
}
function forgetEditTime(table, id) {
    if (store && store._editedAt)
        delete store._editedAt[String(table) + ':' + String(id)];
}
function markDirtyAll() {
    if (!store)
        return;
    store._dirty = { '*': '*' };
    store._dirtyEpoch = Object.create(null);
    _bumpDirtyEpoch('*', '*');
}
function clearDirty() {
    if (store) {
        store._dirty = Object.create(null);
        store._dirtyEpoch = Object.create(null);
    }
}
function isDirty(table, id) {
    if (!store || !store._dirty)
        return false;
    if (store._dirty['*'] === '*')
        return true;
    const d = store._dirty[table];
    if (d === '*')
        return true;
    if (d instanceof Set)
        return d.has(id);
    return false;
}
function isFullDirty(dirty) {
    return !!(dirty && dirty['*'] === '*');
}
function isEmptyDirty(dirty) {
    if (!dirty)
        return true;
    if (dirty['*'] === '*')
        return false;
    return !Object.keys(dirty).some(k => {
        const d = dirty[k];
        return d === '*' || (d instanceof Set && d.size > 0);
    });
}
function isTableDirty(dirty, table) {
    if (!dirty)
        return false;
    if (dirty['*'] === '*')
        return true;
    const d = dirty[table];
    if (d === '*')
        return true;
    return d instanceof Set && d.size > 0;
}
/* null => whole table; Set => only those ids. */
function dirtyIds(dirty, table) {
    if (!dirty)
        return new Set();
    if (dirty['*'] === '*')
        return null;
    const d = dirty[table];
    if (d === '*')
        return null;
    if (d instanceof Set)
        return d;
    return new Set();
}
/* Ids the user deleted. A cloud reload must not put these rows back on screen. */
function rememberGone(table, id) {
    if (!store || !table || !id)
        return;
    if (!Array.isArray(store._gone))
        store._gone = [];
    if (store._gone.some(g => g && g.table === table && g.id === id))
        return;
    const before = Array.isArray(store.v2?.[table]) ? store.v2[table].find(row => row?.id === id) : null;
    store._gone.push({ table, id, ...(before ? { before: JSON.parse(JSON.stringify(before)) } : {}) });
}
function goneEntries() {
    return (store && Array.isArray(store._gone)) ? store._gone.filter(g => g && g.id && g.table) : [];
}
function goneIdSet() {
    return new Set(goneEntries().map(g => g.id));
}
function forgetGone(table, id) {
    if (!store || !Array.isArray(store._gone))
        return;
    store._gone = store._gone.filter(g => !(g && g.table === table && g.id === id));
}
function copyGoneList(list) {
    return (Array.isArray(list) ? list : []).filter(g => g && g.id && g.table).map(g => ({ table: g.table, id: g.id, ...(g.before ? { before: g.before } : {}) }));
}
function cloneDirty(dirty) {
    const out = Object.create(null);
    if (!dirty)
        return out;
    const epochs = Object.create(null);
    Object.keys(dirty).forEach(k => {
        if (k === '_epochs')
            return;
        const d = dirty[k];
        if (d === '*') {
            out[k] = '*';
            epochs[_dirtyEpochKey(k, '*')] = _dirtyEpoch(k, '*');
        }
        else if (d instanceof Set) {
            out[k] = new Set(d);
            d.forEach(id => { epochs[_dirtyEpochKey(k, id)] = _dirtyEpoch(k, id); });
        }
    });
    out._epochs = epochs;
    return out;
}
/* Union two dirty snapshots (edits during cloud load must not be dropped). */
function mergeDirty(a, b) {
    const out = cloneDirty(a);
    if (!b)
        return out;
    if (b['*'] === '*' || out['*'] === '*') {
        out['*'] = '*';
        return out;
    }
    Object.keys(b).forEach(table => {
        if (table === '_epochs')
            return;
        const d = b[table];
        if (d === '*') {
            out[table] = '*';
            return;
        }
        if (!(d instanceof Set))
            return;
        if (out[table] === '*')
            return;
        if (!(out[table] instanceof Set))
            out[table] = new Set();
        d.forEach(id => out[table].add(id));
    });
    const epochs = Object.create(null);
    const collect = (snap) => {
        if (!snap || !snap._epochs)
            return;
        Object.keys(snap._epochs).forEach(k => {
            epochs[k] = Math.max(epochs[k] || 0, snap._epochs[k] || 0);
        });
    };
    collect(a);
    collect(b);
    out._epochs = epochs;
    return out;
}
/* Remove snapshot entries from live dirty; keep ids re-marked after the snapshot. */
function subtractDirty(live, snapshot) {
    if (!live || !snapshot)
        return;
    const snapEpochs = snapshot._epochs || Object.create(null);
    if (snapshot['*'] === '*') {
        const snapEp = snapEpochs[_dirtyEpochKey('*', '*')] || 0;
        if (_dirtyEpoch('*', '*') > snapEp)
            return;
        if (live['*'] === '*')
            delete live['*'];
        return;
    }
    Object.keys(snapshot).forEach(table => {
        if (table === '_epochs')
            return;
        const snap = snapshot[table];
        const cur = live[table];
        if (cur == null)
            return;
        if (snap === '*') {
            const snapEp = snapEpochs[_dirtyEpochKey(table, '*')] || 0;
            if (_dirtyEpoch(table, '*') > snapEp)
                return;
            delete live[table];
            return;
        }
        if (!(snap instanceof Set))
            return;
        if (cur === '*')
            return; /* live was widened to full table — keep it */
        if (!(cur instanceof Set))
            return;
        snap.forEach(id => {
            const snapEp = snapEpochs[_dirtyEpochKey(table, id)] || 0;
            if (_dirtyEpoch(table, id) > snapEp)
                return; /* re-dirtied during push — keep */
            cur.delete(id);
        });
        if (!cur.size)
            delete live[table];
    });
}
function filterByDirtyIds(rows, dirty, table, idKey) {
    const key = idKey || 'id';
    const ids = dirtyIds(dirty, table);
    if (ids == null)
        return rows || [];
    return (rows || []).filter(r => r && ids.has(r[key]));
}
/* JSON cannot store Set — persist dirty ids as arrays and revive on read. */
function serializeDirty(dirty) {
    const out = Object.create(null);
    if (!dirty)
        return out;
    Object.keys(dirty).forEach(k => {
        const d = dirty[k];
        if (d === '*')
            out[k] = '*';
        else if (d instanceof Set)
            out[k] = Array.from(d);
    });
    return out;
}
function reviveDirty(raw) {
    const out = Object.create(null);
    if (!raw || typeof raw !== 'object')
        return out;
    Object.keys(raw).forEach(k => {
        const d = raw[k];
        if (d === '*')
            out[k] = '*';
        else if (Array.isArray(d))
            out[k] = new Set(d.filter(Boolean));
    });
    return out;
}
function isUuid(v) {
    /* Accept any UUID-shaped id. A strict RFC variant check rejected many
       already-stored journey ids, so each push minted a new row and duplicates exploded. */
    return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
