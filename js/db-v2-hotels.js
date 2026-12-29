/* Hotel booking child rows (rooms) — synced with show.hotel.rooms. */
function v2HotelRoomRowsForDb(orgId, bookingId, rooms) {
    if (!orgId || !bookingId)
        return [];
    return (rooms || []).map((r, i) => {
        const clientId = (r && r.id) ? String(r.id) : '';
        const legacy = clientId ? `hotel_room:${bookingId}:${clientId}` : `hotel_room:${bookingId}:${i}`;
        const rowId = typeof v2IdForLegacy === 'function'
            ? v2IdForLegacy('hotel_booking_rooms', legacy, clientId || undefined)
            : clientId;
        return {
            id: rowId,
            organisation_id: orgId,
            hotel_booking_id: bookingId,
            sort_order: i,
            room_label: String((r && r.room) || '').trim() || null,
            booking_reference: String((r && (r.bookingRef || r.ref)) || '').trim() || null,
            guest_names: String((r && r.guests) || '').trim() || null,
            room_notes: String((r && r.notes) || '').trim() || null
        };
    }).filter(r => r.room_label || r.booking_reference || r.guest_names || r.room_notes);
}
async function v2ReplaceHotelBookingRooms(sb, orgId, bookingId, rooms) {
    if (!sb || !orgId || !bookingId)
        return [];
    if (typeof sb.checkCollection === 'function')
        sb.checkCollection('hotel_booking_rooms', [['eq', 'hotel_booking_id', bookingId]]);
    const rows = v2HotelRoomRowsForDb(orgId, bookingId, rooms);
    const keepIds = new Set(rows.map(r => r.id));
    const existing = (store && store.v2 && Array.isArray(store.v2.hotel_booking_rooms))
        ? store.v2.hotel_booking_rooms.filter(r => r && r.hotel_booking_id === bookingId)
        : [];
    const stale = existing.filter(r => r.id && !keepIds.has(r.id));
    for (const gone of stale) {
        const { error } = await sb.from('hotel_booking_rooms')
            .delete().eq('organisation_id', orgId).eq('id', gone.id);
        if (typeof v2Throw === 'function')
            v2Throw(error, 'hotel_booking_rooms delete');
        else if (error)
            throw error;
    }
    if (store && store.v2 && Array.isArray(store.v2.hotel_booking_rooms)) {
        store.v2.hotel_booking_rooms = store.v2.hotel_booking_rooms.filter(r => !r || r.hotel_booking_id !== bookingId || keepIds.has(r.id));
    }
    if (!rows.length) {
        const { error } = await sb.from('hotel_booking_rooms')
            .delete().eq('organisation_id', orgId).eq('hotel_booking_id', bookingId);
        if (typeof v2Throw === 'function')
            v2Throw(error, 'hotel_booking_rooms delete empty');
        else if (error)
            throw error;
        if (store && store.v2 && Array.isArray(store.v2.hotel_booking_rooms)) {
            store.v2.hotel_booking_rooms = store.v2.hotel_booking_rooms.filter(r => !r || r.hotel_booking_id !== bookingId);
        }
        return [];
    }
    const { data, error } = await sb.from('hotel_booking_rooms')
        .upsert(rows, { onConflict: 'id' }).select('*');
    if (typeof v2Throw === 'function')
        v2Throw(error, 'hotel_booking_rooms upsert');
    else if (error)
        throw error;
    (data || []).forEach(r => {
        if (!r || !store || !store.v2 || !Array.isArray(store.v2.hotel_booking_rooms))
            return;
        const i = store.v2.hotel_booking_rooms.findIndex(x => x && x.id === r.id);
        if (i >= 0)
            store.v2.hotel_booking_rooms[i] = Object.assign({}, store.v2.hotel_booking_rooms[i], r);
        else
            store.v2.hotel_booking_rooms.push(r);
    });
    return data || [];
}
window.v2HotelRoomRowsForDb = v2HotelRoomRowsForDb;
window.v2ReplaceHotelBookingRooms = v2ReplaceHotelBookingRooms;
