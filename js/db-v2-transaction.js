/* Plan relational writes locally, then commit their preconditions and mutations
   in one server transaction. Planning never sends a table mutation to Supabase. */
// Workspace relations with ON DELETE CASCADE. Check their revisions before
// deleting a parent, and remove acknowledged cascades from the local cache.
const V2_DELETE_CHILDREN = {
    shows: [['show_advances', 'show_id'], ['show_financials', 'show_id'], ['show_expenses', 'show_id'],
        ['schedule_items', 'show_id'], ['checklist_items', 'show_id'], ['show_contacts', 'show_id'],
        ['show_files', 'show_id'], ['hotel_booking_shows', 'show_id']],
    tours: [['schedule_items', 'tour_id'], ['checklist_items', 'tour_id'], ['tour_contacts', 'tour_id']],
    journeys: [['journey_flight_details', 'journey_id'], ['journey_rail_details', 'journey_id'],
        ['journey_ground_details', 'journey_id'], ['journey_ferry_details', 'journey_id'], ['journey_coach_details', 'journey_id'],
        ['journey_passengers', 'journey_id'], ['journey_contacts', 'journey_id'], ['travel_tickets', 'journey_id']],
    hotel_bookings: [['hotel_booking_rooms', 'hotel_booking_id'], ['hotel_booking_shows', 'hotel_booking_id']],
    contacts: [['show_contacts', 'contact_id'], ['tour_contacts', 'contact_id'], ['journey_contacts', 'contact_id']],
    files: [['show_files', 'file_id'], ['travel_tickets', 'file_id'], ['itinerary_submission_files', 'file_id']],
    packing_lists: [['packing_list_items', 'packing_list_id']],
    itinerary_submissions: [['itinerary_submission_files', 'itinerary_submission_id']]
};
function v2CreateTransaction(sb, orgId, source) {
    const initial = JSON.parse(JSON.stringify(source || {}));
    const working = JSON.parse(JSON.stringify(initial));
    const operations = [];
    const checks = new Map();
    const noId = new Set(['organisation_settings', 'organisation_billing_profiles', 'organisation_exchange_rates',
        'user_preferences', 'show_advances', 'show_financials', 'hotel_booking_shows', 'tour_contacts', 'journey_contacts',
        'journey_flight_details', 'journey_rail_details', 'journey_ground_details', 'journey_ferry_details', 'journey_coach_details']);
    const list = (data, table) => Array.isArray(data[table]) ? data[table] : (data[table] ? [data[table]] : []);
    const matches = (row, filters) => filters.every(([op, key, value]) => {
        const val = typeof value === 'string' && /^[\[{]/.test(value) ? (() => { try {
            return JSON.parse(value);
        }
        catch {
            return value;
        } })() : value;
        if (op === 'in')
            return value.includes(row[key]);
        return JSON.stringify(row[key] ?? null) === JSON.stringify(val ?? null);
    });
    const setList = (table, rows) => { working[table] = WORKSPACE_OBJECT_TABLES.has(table) ? (rows[0] || null) : rows; };
    const check = (table, filters) => {
        const key = table + ':' + JSON.stringify(filters);
        if (checks.has(key))
            return;
        // Only rows the server has confirmed carry a timestamp. Exchange rates have no created_at.
        const confirmed = row => row.created_at || (table === 'organisation_exchange_rates' && row.updated_at);
        checks.set(key, { table, filters, rows: list(initial, table).filter(row => matches(row, filters) && confirmed(row))
                .map(row => ({ key: Object.fromEntries(v2RepoRowKeys(table).map(k => [k, row[k]])), version: row.updated_at || null,
                value: row.updated_at ? null : row })) });
    };
    const checkDeletion = (table, rows) => {
        for (const row of rows) {
            for (const [child, key] of V2_DELETE_CHILDREN[table] || []) {
                const filters = [['eq', key, row.id]];
                check(child, filters);
                checkDeletion(child, list(initial, child).filter(r => r[key] === row.id));
            }
        }
    };
    const upsert = (table, input, onConflict = 'id') => {
        const rows = Array.isArray(input) ? input : [input];
        const saved = [];
        for (const inputRow of rows) {
            const row = JSON.parse(JSON.stringify(inputRow));
            for (const managed of ['created_at', 'updated_at', 'client_edited_at'])
                delete row[managed];
            if (row.organisation_id != null && row.organisation_id !== orgId)
                throw new Error('Cannot save a row in another organisation.');
            row.organisation_id = orgId;
            const keys = onConflict.split(',').map(k => k.trim());
            const filters = keys.map(k => ['eq', k, row[k]]);
            check(table, filters);
            const current = list(working, table);
            const existing = current.find(r => matches(r, filters));
            if (!noId.has(table) && !row.id)
                row.id = existing?.id || newUuid();
            operations.push({ kind: 'upsert', table, rows: [row], conflict: keys });
            const merged = Object.assign({}, existing, row);
            setList(table, current.filter(r => !matches(r, filters)).concat(merged));
            saved.push(merged);
        }
        return saved;
    };
    const client = {
        auth: sb.auth,
        checkCollection: check,
        from(table) {
            if (!WORKSPACE_TABLES.includes(table)) {
                if (table === 'organisation_members')
                    return sb.from(table);
                throw new Error('Unsupported workspace table: ' + table);
            }
            let kind = 'read', input, conflict = 'id', single = false, limit = Infinity;
            const filters = [];
            const query = {
                select() { return query; },
                upsert(rows, opts) { kind = 'upsert'; input = rows; conflict = opts?.onConflict || 'id'; return query; },
                insert(rows) { kind = 'insert'; input = rows; return query; },
                update(row) { kind = 'update'; input = row; return query; },
                delete() { kind = 'delete'; return query; },
                eq(key, val) { filters.push(['eq', key, val]); return query; },
                is(key, val) { filters.push(['eq', key, val]); return query; },
                in(key, val) { filters.push(['in', key, val]); return query; },
                order() { return query; },
                limit(n) { limit = n; return query; },
                maybeSingle() { single = true; return query; },
                single() { single = true; return query; },
                then(resolve, reject) {
                    return Promise.resolve().then(() => {
                        let data;
                        if (kind === 'upsert' || kind === 'insert')
                            data = upsert(table, input, kind === 'insert' ? v2RepoRowKeys(table).join(',') : conflict);
                        else {
                            const current = list(working, table);
                            data = current.filter(row => matches(row, filters)).slice(0, limit);
                            if (kind !== 'read') {
                                if (!filters.length)
                                    throw new Error('Refusing an unscoped workspace mutation.');
                                check(table, filters);
                                if (kind === 'delete')
                                    checkDeletion(table, data);
                                operations.push({ kind, table, filters, row: input });
                                setList(table, current.flatMap(row => !matches(row, filters) ? [row] : kind === 'delete' ? [] : [Object.assign({}, row, input)]));
                                if (kind === 'update')
                                    data = data.map(row => Object.assign({}, row, input));
                            }
                        }
                        return { data: single ? (data[0] || null) : data, error: null };
                    }).then(resolve, reject);
                }
            };
            return query;
        },
        async rpc(name, args) {
            if (name === 'replace_organisation_rows_v2') {
                const table = args.p_table, parent = args.p_parent_id;
                const key = table === 'packing_list_items' ? 'packing_list_id' : 'show_id';
                const filters = [['eq', key, parent]];
                check(table, filters);
                const rows = args.p_rows.map(row => Object.assign({}, row, { id: row.id || newUuid(), organisation_id: orgId, [key]: parent }));
                operations.push({ kind: 'replace', table, parent, rows });
                setList(table, list(working, table).filter(row => row[key] !== parent).concat(rows));
                return { data: rows, error: null };
            }
            if (name === 'save_invoice_v2' || name === 'delete_invoice_v2') {
                const id = args.p_invoice?.id || args.p_invoice_id;
                check('invoices', [['eq', 'id', id]]);
                check('invoice_line_items', [['eq', 'invoice_id', id]]);
                operations.push({ kind: name === 'save_invoice_v2' ? 'invoice' : 'delete_invoice', ...args });
                return { data: name === 'save_invoice_v2' ? { invoice: args.p_invoice, lines: [] } : null, error: null };
            }
            throw new Error('Unsupported workspace operation: ' + name);
        }
    };
    return {
        client,
        request() { return { p_organisation_id: orgId, p_request_id: newUuid(), p_checks: [...checks.values()], p_operations: operations }; },
        async commit(request) {
            if (!operations.length)
                return [];
            return v2CommitRequest(sb, request);
        }
    };
}
async function v2CommitRequest(sb, request) {
    const { data, error } = await sb.rpc('commit_organisation_changes_v2', request);
    if (error) {
        if (error.code === 'PT409' || error.code === '40001') {
            const conflict = new Error('This workspace changed on another device. Your edits are kept here. Refresh and review before saving again.');
            Object.assign(conflict, { cause: error, syncConflict: true });
            throw conflict;
        }
        v2RepoThrow(error, 'Atomic workspace save (database update required)');
    }
    if (!Array.isArray(data))
        throw new Error('The server did not confirm the complete save.');
    return data;
}
function v2ApplyCommittedChanges(results) {
    for (const result of results) {
        if (result.kind === 'invoice') {
            const saved = result.data;
            v2RepoPatchLocal('invoices', saved.invoice);
            store.v2.invoice_line_items = (store.v2.invoice_line_items || []).filter(r => r.invoice_id !== saved.invoice.id).concat(saved.lines || []);
            const inv = (store.invoices || []).find(r => r.id === saved.invoice.id);
            if (inv)
                inv.number = saved.invoice.invoice_number;
            continue;
        }
        if (result.kind === 'delete_invoice') {
            v2RepoRemoveLocal('invoices', result.id);
            store.v2.invoice_line_items = (store.v2.invoice_line_items || []).filter(r => r.invoice_id !== result.id);
            continue;
        }
        for (const row of result.deleted || []) {
            v2RemoveCommittedRow(result.table, row);
        }
        for (const row of result.rows || [])
            v2RepoPatchLocal(result.table, row);
    }
}
function v2RemoveCommittedRow(table, row) {
    for (const [child, key] of V2_DELETE_CHILDREN[table] || []) {
        for (const dependent of [...(store.v2[child] || [])].filter(r => r[key] === row.id)) {
            v2RemoveCommittedRow(child, dependent);
        }
    }
    v2RepoRemoveLocal(table, row);
}
