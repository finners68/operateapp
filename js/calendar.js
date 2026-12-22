/* Removal of uploaded items is only offered while editing from the Calendar tab,
   never in Trip Mode (day-of view stays clean). */
function passEditable() {
    return store.tab === 'calendar' || (overlay && overlay.type === 'event');
}
function passThumb(itemId, pass, delAction, flightId) {
    const del = delAction ? `<div class="del-badge" onclick="event.stopPropagation();${delAction}">${ICON.x(13)}</div>` : '';
    const open = flightId
        ? `openPassByRef('${itemId}','${pass.id}','${flightId}')`
        : `openPassByRef('${itemId}','${pass.id}')`;
    if (pass.kind === 'image' && !(typeof isPkPass === 'function' && isPkPass(pass))) {
        const src = esc(pass.data || '');
        return `<div class="thumb" onclick="${open}"><img src="${src}" alt="">${del}</div>`;
    }
    const label = (typeof isPkPass === 'function' && isPkPass(pass)) ? (pass.name || 'Wallet pass') : (pass.name || 'Pass');
    return `<div class="thumb" onclick="${open}"><div class="pdf">${ICON.ticket(26)}<span>${esc(label)}</span></div>${del}</div>`;
}
/* ============================================================
   CALENDAR
   ============================================================ */
let calCursor = null;
let calGridOpen = true;
function getCalendarState() {
    const now = new Date();
    if (!calCursor)
        calCursor = { y: now.getFullYear(), m: now.getMonth() };
    return { y: calCursor.y, m: calCursor.m, sel: calSel, gridOpen: calGridOpen };
}
function reactCalendarLive() {
    return typeof OperateReact !== 'undefined'
        && OperateReact
        && typeof OperateReact.isCalendarMounted === 'function'
        && OperateReact.isCalendarMounted();
}
function refreshCalendarView() {
    if (reactCalendarLive()) {
        if (typeof OperateReact.refreshCalendar === 'function')
            OperateReact.refreshCalendar();
        return;
    }
    renderView();
}
/* A show counts as "past" 24h after its set finishes (endTime, else setTime, else end of day). */
function showPassed(e) {
    if (e.kind && e.kind !== 'show')
        return false;
    let endMs = typeof showSetEndMs === 'function' ? showSetEndMs(e) : null;
    if (endMs == null) {
        const t = e.endTime || e.setTime;
        let end = t ? parseDT(e.date, t) : parseDT(e.date);
        if (!end)
            return false;
        if (!t)
            end.setHours(23, 59, 0, 0);
        endMs = end.getTime();
    }
    return (Date.now() - endMs) > 24 * 3600 * 1000;
}
function itemTimeKey(e) {
    let hhmm = e.start || e.setTime || e.time || '';
    if (!hhmm && e.kind === 'stay' && e.info) {
        const mt = e.info.match(/(\d{1,2}):(\d{2})/);
        if (mt)
            hhmm = mt[0];
    }
    if (!hhmm)
        return -1;
    const [h, m] = hhmm.split(':').map(Number);
    let mins = h * 60 + (m || 0);
    if (e.dayOffset != null && Number(e.dayOffset) > 0)
        return mins + 1440 * Number(e.dayOffset);
    if (e.trueDate && e.date && e.trueDate > e.date)
        return mins + 1440 * Math.max(1, typeof dateDiffDays === 'function' ? dateDiffDays(e.date, e.trueDate) : 1);
    if (h < 5)
        mins += 1440; // post-midnight items belong to the end of the touring day
    return mins;
}
function itemSort(a, b) {
    const am = a.kind === 'marker' ? 0 : 1, bm = b.kind === 'marker' ? 0 : 1;
    if (am !== bm)
        return am - bm; // all-day markers first
    return itemTimeKey(a) - itemTimeKey(b); // then chronological (late-night last)
}
function legSort(a, b) {
    if (typeof journeyWhenMs === 'function') {
        const ka = journeyWhenMs(a);
        const kb = journeyWhenMs(b);
        if (ka !== kb)
            return ka - kb;
        return String((a && a.id) || '').localeCompare(String((b && b.id) || ''));
    }
    if ((a.date || '') !== (b.date || ''))
        return (a.date || '').localeCompare(b.date || '');
    return itemTimeKey({ start: a.start || a.time || a.info }) - itemTimeKey({ start: b.start || b.time || b.info });
}
function showLegs(eid) {
    const legs = store.events.filter(x => x.showId === eid && (x.kind === 'travel' || x.kind === 'stay'));
    if (typeof sortJourneysChrono === 'function')
        return sortJourneysChrono(legs);
    return legs.slice().sort(legSort);
}
function agendaItem(e) {
    if (e.kind === 'travel')
        return travBlock(e);
    if (e.kind === 'stay')
        return stayBlock(e);
    if (e.kind === 'marker')
        return markBlock(e);
    return showBlock(e);
}
function showBlock(e) {
    const time = e.setTime ? `${e.setTime}${e.endTime ? ' – ' + e.endTime : ''}` : 'TBA';
    const statusColor = typeof showStatusAccent === 'function' ? showStatusAccent(e.status) : 'var(--green)';
    return `<div class="ag-show" style="--ag-show-status:${statusColor}" onclick="openView('event','${e.id}')">
    <div class="ag-show-b"><b>${showListTitleHtml(e)}</b><span>${time}</span></div>
    ${e.city ? `<div class="ag-loc">${esc(e.city)}</div>` : ''}
  </div>`;
}
function blockTimeLabel(e) {
    if (e.allDay || (!e.start && !e.end))
        return 'All day';
    if (e.start && e.end)
        return `${e.start} – ${e.end}`;
    if (e.start)
        return `From ${e.start}`;
    if (e.end)
        return `Until ${e.end}`;
    return 'Blocked';
}
function travBlock(e) {
    normalizeLogisticItem(e);
    const d = logisticDisplayLines(e);
    return `<div class="ag-log" onclick="openItem('${e.id}')">
    <div class="ag-ic">${(ICON[e.icon] || ICON.plane)(18)}</div>
    <div class="ag-log-b">${detailParts(esc(d.title), d.primary ? esc(d.primary) : '', d.meta ? esc(d.meta) : '')}</div>
  </div>`;
}
function stayBlock(e) {
    normalizeLogisticItem(e);
    const d = logisticDisplayLines(e);
    return `<div class="ag-log" onclick="openItem('${e.id}')">
    <div class="ag-ic">${ICON.bed(18)}</div>
    <div class="ag-log-b">${detailParts(esc(d.title), d.primary ? esc(d.primary) : '', d.meta ? esc(d.meta) : '')}</div>
  </div>`;
}
function markBlock(e) {
    const timed = !e.allDay && (e.start || e.end);
    const ic = timed ? (ICON.clock ? ICON.clock(20) : ICON.ban(20)) : ICON.ban(20);
    return `<div class="ag-mark${timed ? ' is-timed' : ' is-allday'}" onclick="openItem('${e.id}')">
    <div class="ag-noent">${ic}</div>
    <div class="ag-mark-b"><b>${esc(e.title || 'Blocked')}</b><span>${esc(blockTimeLabel(e))}</span></div>
  </div>`;
}
function logColor(l) {
    if (l.kind === 'stay')
        return 'var(--orange)';
    const ic = l.icon || 'plane';
    return ic === 'plane' ? 'var(--blue)' : ic === 'ferry' ? 'var(--teal)' : ic === 'car' ? 'var(--green)' : ic === 'train' ? 'var(--orange)' : ic === 'walk' ? 'var(--text-2)' : 'var(--accent-2)';
}
/* Labeled quick-access widgets (logo + text) */
function jbtn(icon, label, onclick, cls) { return `<button class="jbtn ${cls || ''}" onclick="event.stopPropagation();${onclick}">${icon}<span>${esc(label)}</span></button>`; }
function jbtnFile(icon, label, itemId, cls) { return `<label class="jbtn ${cls || ''}">${icon}<span>${esc(label)}</span><input type="file" accept="${PASS_FILE_ACCEPT}" style="display:none" onchange="uploadItemPass('${itemId}',this)"></label>`; }
function isDriverItem(l) { return l && l.kind === 'travel' && ((l.icon || 'plane') === 'car' || /driver|uber|taxi/i.test(l.title || '')); }
function itemButtons(l) {
    const emb = !!l.embedded; // synthesized from a show's embedded flight/hotel/driver — manage on the show page
    const isFlight = l.kind === 'travel' && (l.icon || 'plane') === 'plane';
    const isTicketTravel = l.kind === 'travel' && (l.icon || 'plane') !== 'plane' && (l.icon || 'plane') !== 'car';
    const isDriver = isDriverItem(l);
    const b = [];
    if (isFlight && !emb) {
        const has = l.passes && l.passes.length;
        if (has) {
            b.push(jbtn(ICON.ticket(15), 'Boarding pass', `viewItemPass('${l.id}')`, 'pass'));
            if (passEditable())
                b.push(jbtn(ICON.trash(15), 'Remove', `delItemPass('${l.id}')`, 'danger'));
        }
        else
            b.push(jbtnFile(ICON.ticket(15), 'Add boarding pass', l.id, 'pass'));
    }
    else if (isTicketTravel && !emb) {
        const has = l.passes && l.passes.length;
        if (has) {
            b.push(jbtn(ICON.ticket(15), 'Ticket', `viewItemPass('${l.id}')`, 'pass'));
            if (passEditable())
                b.push(jbtn(ICON.trash(15), 'Remove', `delItemPass('${l.id}')`, 'danger'));
        }
        else
            b.push(jbtnFile(ICON.ticket(15), 'Add ticket', l.id, 'pass'));
    }
    if (isDriver) {
        if (l.noGround) {
            b.push(jbtn(ICON.car(15), 'Uber/taxi', `openExternal('https://m.uber.com/','uber://')`, 'call'));
        }
        else if (l.phone || l.whatsapp) {
            const w = l.whatsapp || l.phone;
            if (l.phone)
                b.push(jbtn(ICON.phone(15), 'Call', `callNumber('${jsAttr(l.phone)}')`, 'call'));
            b.push(jbtn(ICON.chat(15), 'Message', `whatsapp('${jsAttr(w)}')`, 'call'));
        }
        else if (!emb) {
            b.push(jbtn(ICON.user(15), 'Add contact', `openItem('${l.id}')`));
        }
        if (l.showId)
            b.push(jbtn(ICON.users(15), 'Key contacts', `openTourContacts('${l.showId}')`));
    }
    if (emb) {
        const sh2 = l.showId ? sel.event(l.showId) : null;
        if (sh2)
            b.push(jbtn(ICON.music(15), 'Show', `openView('event','${sh2.id}')`));
    }
    if (l.kind === 'stay' && l.bookingRef) {
        b.push(jbtn(ICON.copy(15), 'Ref ' + esc(l.bookingRef), `copyText('${jsAttr(l.bookingRef)}')`, 'pass'));
    }
    // Driver/transfer legs open turn-by-turn directions (origin -> destination); other legs search the destination place.
    if (isDriver) {
        const rt = driverRoute(l);
        if (rt)
            b.push(jbtn(ICON.map(15), 'Route', `openDirections('${jsAttr(rt.origin)}','${jsAttr(rt.dest)}')`));
        else {
            const mq = tlMapsQuery({ kind: l.kind, title: l.title, icon: l.icon, ref: l });
            if (mq)
                b.push(jbtn(ICON.map(15), 'Maps', `openMaps('${jsAttr(mq)}')`));
        }
    }
    else {
        const mq = tlMapsQuery({ kind: l.kind, title: l.title, icon: l.icon, ref: l });
        if (mq)
            b.push(jbtn(ICON.map(15), 'Maps', `openMaps('${jsAttr(mq)}')`));
    }
    return b.join('');
}
function setButtons(s) {
    const sh = sel.event(s.showId);
    const mq = tlMapsQuery(s);
    const b = [];
    if (mq)
        b.push(jbtn(ICON.map(15), 'Venue', `openMaps('${jsAttr(mq)}')`));
    if (sh && sh.promoter && (sh.promoter.phone || sh.promoter.whatsapp))
        b.push(jbtn(ICON.chat(15), 'Artist Liaison', `contactPromoter('${sh.id}')`, 'call'));
    if (sh)
        b.push(jbtn(ICON.music(15), 'Show details', `openView('event','${sh.id}')`));
    return b.join('');
}
function stepButtons(s) { return s.kind === 'set' ? setButtons(s) : itemButtons(s.ref); }
function journeyRow(l) {
    const icon = l.kind === 'stay' ? 'bed' : (l.icon || 'plane');
    const col = logColor(l);
    const btns = itemButtons(l);
    const isFlight = l.kind === 'travel' && (l.icon || 'plane') === 'plane';
    const hasTicketPasses = (l.kind === 'travel' && (l.icon || 'plane') !== 'plane' && (l.icon || 'plane') !== 'car') && l.passes && l.passes.length;
    return `<div class="jitem">
    <div class="jitem-top" onclick="openItem('${l.id}')">
      <div class="jic" style="background:${col}22;color:${col}">${(ICON[icon] || ICON.plane)(24)}</div>
      <div class="body tx">${logisticRowHtml(l)}</div>
      ${ICON.chevR(15)}
    </div>
    ${btns ? `<div class="jitem-actions">${btns}</div>` : ''}
    ${isFlight ? flightInfoWidget(l) : ''}
    ${(isFlight || hasTicketPasses) && l.passes && l.passes.length ? `<div class="jitem-passes"><div class="thumb-row">${l.passes.map(p => passThumb(l.id, p, passEditable() ? `delItemPass('${l.id}','${p.id}')` : null)).join('')}</div></div>` : ''}
  </div>`;
}
function saveLogisticFor(showId) {
    const kind = getSeg('al-kind') || val('al-kind-fixed') || 'travel';
    const date = rawVal('al-date') || sel.event(showId).date;
    const it = { id: uid('evt'), kind, date, showId };
    if (kind === 'travel') {
        const icon = getSeg('al-icon') || val('al-icon-fixed') || 'plane';
        it.icon = icon;
        it.from = (val('al-from') || '').trim();
        it.to = (val('al-to') || '').trim();
        if (/^[A-Za-z]{3}$/.test(it.from))
            it.from = it.from.toUpperCase();
        if (/^[A-Za-z]{3}$/.test(it.to))
            it.to = it.to.toUpperCase();
        const code = (val('al-code') || '').trim();
        if (icon === 'train')
            it.trainNo = code;
        else if (icon === 'ferry')
            it.ferryNo = code;
        else if (icon === 'bus')
            it.coachNo = code;
        else
            it.flightNo = code;
        it.start = rawVal('al-start');
        it.end = rawVal('al-end');
        it.platform = val('al-platform');
        if (icon === 'car') {
            it.driverName = val('al-driver-name');
            it.operator = val('al-operator') || '';
        }
        if (!it.from && !it.to && !it.start && !it.driverName) {
            toast('Add a route, driver name, or time', 'x');
            return;
        }
        it.title = logisticTypeLabel(it);
    }
    else {
        it.place = val('al-place');
        it.addr = val('al-addr');
        it.info = rawVal('al-checkin') ? ('Check-in: ' + rawVal('al-checkin')) : '';
        it.icon = 'bed';
        it.title = 'Accommodation';
        if (!it.place && !it.addr) {
            toast('Add an accommodation name or address', 'x');
            return;
        }
    }
    store.events.push(it);
    const logScope = it.kind === 'stay' ? 'hotel_bookings' : (it.kind === 'marker' ? 'schedule_items' : 'journeys');
    persist(logScope, it.id);
    if (typeof pushLogisticsNow === 'function')
        pushLogisticsNow(it.kind, it.id);
    closeSheet();
    renderView();
    toast('Added to journey', 'check');
}
/* Lightweight editor for travel / stay / marker items */
function openItem(id) {
    const e = store.events.find(x => x.id === id);
    if (!e)
        return;
    if (e.kind === 'marker') {
        openSheetReact('Blocked time', 'calendar.block', { id, item: e });
        return;
    }
    normalizeLogisticItem(e);
    const label = e.kind === 'travel' ? 'Travel' : e.kind === 'stay' ? 'Stay' : 'Note';
    openSheetReact(label, 'calendar.item', { id, item: e });
}
function sheetCalBlock(presetDate) {
    if (typeof chooseOrganisationForEdit === 'function' && chooseOrganisationForEdit(() => sheetCalBlock(presetDate)))
        return;
    const ds = String(presetDate || calSel || '').trim();
    const today = new Date();
    const fallback = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    openSheetReact('Block time', 'calendar.block', { date: ds || fallback });
}
function saveCalendarBlock(id) {
    const existing = id ? store.events.find(x => x.id === id) : null;
    const span = getSeg('cb-span') || 'day';
    const date = rawVal('cb-date');
    if (!date) {
        toast('Choose a date', 'x');
        return;
    }
    const title = (val('cb-title') || '').trim() || 'Blocked';
    const it = existing || { id: uid('evt'), kind: 'marker', markerKind: 'block' };
    it.kind = 'marker';
    it.markerKind = 'block';
    it.title = title;
    it.date = date;
    it.info = val('cb-notes') || '';
    if (span === 'time') {
        it.allDay = false;
        it.start = rawVal('cb-start') || '';
        it.end = rawVal('cb-end') || '';
        if (!it.start && !it.end) {
            toast('Add a start or end time', 'x');
            return;
        }
    }
    else {
        it.allDay = true;
        it.start = '';
        it.end = '';
        it.endDate = '';
    }
    if (!existing)
        store.events.push(it);
    persist('schedule_items', it.id);
    if (typeof pushLogisticsNow === 'function')
        pushLogisticsNow('marker', it.id);
    closeSheet();
    refreshCalendarView();
    toast(span === 'time' ? 'Time blocked' : 'Day blocked', 'check');
}
function saveItem(id) {
    const e = store.events.find(x => x.id === id);
    if (!e)
        return;
    e.date = rawVal('it-date') || e.date;
    if (e.kind === 'travel') {
        e.icon = getSeg('it-icon') || e.icon || 'plane';
        const rawFrom = (val('it-from') || '').trim();
        const rawTo = (val('it-to') || '').trim();
        e.from = /^[A-Za-z]{3}$/.test(rawFrom) ? rawFrom.toUpperCase() : rawFrom;
        e.to = /^[A-Za-z]{3}$/.test(rawTo) ? rawTo.toUpperCase() : rawTo;
        e.flightNo = (val('it-code') || '').trim();
        e.start = rawVal('it-start');
        e.end = rawVal('it-end');
        if ((e.icon || 'plane') === 'car') {
            e.driverName = val('it-driver-name');
            e.operator = val('it-operator') || '';
        }
        else
            e.driverName = '';
        e.title = logisticTypeLabel(e);
        if (isDriverItem(e)) {
            e.phone = val('it-phone');
            e.whatsapp = val('it-wa');
        }
    }
    if (e.kind === 'stay') {
        e.place = val('it-place');
        e.addr = val('it-addr');
        const ci = rawVal('it-info') || val('it-info');
        e.info = ci ? (ci.includes('Check-in') ? ci : 'Check-in: ' + ci) : '';
        e.bookingRef = val('it-ref');
        e.title = 'Accommodation';
    }
    if (e.kind === 'marker') {
        saveCalendarBlock(id);
        return;
    }
    const logScope = e.kind === 'stay' ? 'hotel_bookings' : (e.kind === 'marker' ? 'schedule_items' : 'journeys');
    persist(logScope, e.id);
    if (typeof pushLogisticsNow === 'function')
        pushLogisticsNow(e.kind, e.id);
    closeSheet();
    renderView();
    toast('Saved', 'check');
}
function delItem(id) {
    const gone = store.events.find(x => x.id === id);
    store.events = store.events.filter(x => x.id !== id);
    const logScope = gone && gone.kind === 'stay' ? 'hotel_bookings' : (gone && gone.kind === 'marker' ? 'schedule_items' : 'journeys');
    if (typeof deleteLogisticsNow === 'function')
        deleteLogisticsNow(gone && gone.kind, id);
    persist(logScope, id);
    if (typeof notifyStore === 'function')
        notifyStore();
    closeSheet();
    renderView();
    toast('Deleted', 'trash');
}
let calSel = null;
function calMove(d) {
    if (!calCursor) {
        const n = new Date();
        calCursor = { y: n.getFullYear(), m: n.getMonth() };
    }
    calCursor.m += d;
    if (calCursor.m < 0) {
        calCursor.m = 11;
        calCursor.y--;
    }
    if (calCursor.m > 11) {
        calCursor.m = 0;
        calCursor.y++;
    }
    calSel = null;
    refreshCalendarView();
}
function calGoToMonth(y, m) {
    if (!calCursor) {
        const n = new Date();
        calCursor = { y: n.getFullYear(), m: n.getMonth() };
    }
    const yi = Number(y), mi = Number(m);
    if (!Number.isFinite(yi) || !Number.isFinite(mi))
        return;
    calCursor = { y: yi, m: Math.max(0, Math.min(11, Math.floor(mi))) };
    calSel = null;
    haptic();
    refreshCalendarView();
}
function sheetCalMonth() {
    const st = getCalendarState();
    openSheetReact('Go to month', 'calendar.monthPick', { y: st.y, m: st.m });
}
function calToday() { const n = new Date(); calCursor = { y: n.getFullYear(), m: n.getMonth() }; calSel = null; refreshCalendarView(); }
function selectCalDay(ds) { calSel = (calSel === ds ? null : ds); haptic(); refreshCalendarView(); }
function clearCalSel() { calSel = null; refreshCalendarView(); }
