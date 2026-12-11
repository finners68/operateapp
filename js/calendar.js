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
let calCursor = null; // {y,m}
let lastCalRenderKey = '';
function calAgendaDayTitle(ds) {
    if (typeof fmtCalAgendaDayTitle === 'function')
        return fmtCalAgendaDayTitle(ds);
    const d = parseDT(ds);
    if (!d)
        return ds || '';
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
function viewCalendar() {
    const now = new Date();
    if (!calCursor)
        calCursor = { y: now.getFullYear(), m: now.getMonth() };
    const { y, m } = calCursor;
    const renderKey = `${y}-${m}-${calSel}-${calGridOpen}`;
    const fadeClass = renderKey !== lastCalRenderKey ? ' fade-in' : '';
    lastCalRenderKey = renderKey;
    const first = new Date(y, m, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevDays = new Date(y, m, 0).getDate();
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const byDate = {};
    sel.events().forEach(e => { (byDate[e.date] = byDate[e.date] || []).push(e); });
    let cells = '';
    for (let i = 0; i < startDow; i++) {
        const d = prevDays - startDow + i + 1;
        cells += `<div class="cal-cell other">${d}</div>`;
    }
    for (let d = 1; d <= daysInMonth; d++) {
        const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
        const evs = byDate[ds] || [];
        const sel_ = calSel === ds;
        cells += `<div class="cal-cell tap ${ds === todayStr ? 'today' : ''} ${evs.length ? 'has' : ''} ${sel_ ? 'sel' : ''}" onclick="selectCalDay('${ds}')" title="View shows on ${ds}">
      ${d}${evs.length ? `<div class="evt-dots">${evs.slice(0, 3).map(e => `<i style="background:${CATS[e.color] || CATS.purple}"></i>`).join('')}</div>` : ''}
    </div>`;
    }
    const total = startDow + daysInMonth;
    for (let i = total; i % 7 !== 0; i++) {
        cells += `<div class="cal-cell other">${i - total + 1}</div>`;
    }
    // Event list — selected day, else whole visible month sorted
    let listEvents;
    if (calSel) {
        listEvents = (byDate[calSel] || []).slice().sort((a, b) => (a.setTime || '').localeCompare(b.setTime || ''));
    }
    else {
        listEvents = store.events.filter(e => { const d = parseDT(e.date); return d && d.getFullYear() === y && d.getMonth() === m; }).sort((a, b) => a.date.localeCompare(b.date));
    }
    const calGridCard = `<div class="card${fadeClass} cal-grid-expanded" style="padding:16px 14px 14px">
      <div class="cal-head">
        <div class="cal-head-left">
          <button type="button" class="cal-month cal-month-btn" onclick="sheetCalMonth()" aria-label="Choose month">${MONTHS[m]} ${y}<span class="cal-month-chev" aria-hidden="true">${ICON.chevDown(16)}</span></button>
          ${calSel ? `<button type="button" class="chip cta-filter-chip cal-view-whole-month-btn" onclick="clearCalSel()">View whole month</button>` : ''}
        </div>
        <div class="cal-nav cal-nav-arrows">
          <button onclick="calMove(-1)" aria-label="Previous month">${ICON.chevL(18)}</button>
          <button onclick="calMove(1)" aria-label="Next month">${ICON.chevR(18)}</button>
        </div>
      </div>
      <div class="cal-grid">${DOW.map(d => `<div class="cal-dow">${d[0]}</div>`).join('')}${cells}</div>
    </div>`;
    return `
  <div class="tab-page tab-page-cal">
    <div class="tab-page-sticky">
      <div class="lg-header lg-header-cal">
        <div class="lg-title">Calendar</div>
        <button type="button" class="cta-outline cal-header-add" onclick="sheetEvent()">${ICON.plus(18)} Add show</button>
      </div>
    </div>
    <div class="screen-pad tab-page-body">
      ${pageIntro('calendar', 'Your master schedule', 'Tap the month name to jump to another month. Tap a day for that day only, or View whole month to see the full month again.')}
      <div class="desktop-cal-split">
        <div class="desktop-cal-grid-col">
          ${calGridCard}
        </div>
        <div class="desktop-cal-agenda-col">
          <div class="section" style="margin-top:8px">
            <div class="section-head"><div class="section-title">${calSel ? calAgendaDayTitle(calSel) : `${MONTHS[m]} ${y}`}</div></div>
            ${monthAgenda(y, m, todayStr)}
          </div>
        </div>
      </div>
      <div class="spacer"></div>
    </div>
  </div>`;
}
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
function toggleCalGrid() { calGridOpen = !calGridOpen; haptic(); refreshCalendarView(); }
/* Past shows — everything that finished more than 24h ago, newest first. */
function viewPastShows() {
    const past = store.events.filter(showPassed).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return `
  <div class="detail-top"><div class="detail-bar">
    <button class="back-btn" onclick="back()">${ICON.chevL(20)} ${overlayBackLabel()}</button>
    <div style="font-size:15px;font-weight:700">Past shows</div>
    <div style="width:36px"></div>
  </div></div>
  <div class="screen-pad stagger">
    <div class="hint" style="text-align:left;padding:12px 2px 6px">${past.length} show${past.length !== 1 ? 's' : ''} that have wrapped. They move here automatically 24h after the set finishes.</div>
    ${past.length ? `<div class="card flush">${past.map(eventRow).join('')}</div>` : `<div class="empty" style="margin-top:12px"><div class="ic">${ICON.calendar(26)}</div><b>No past shows yet</b><span>Shows land here 24h after they finish.</span></div>`}
    <div class="spacer"></div>
  </div>`;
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
/* Day-by-day agenda for a single month (ABOSS-style). Wrapped shows hide from the current month rollup only. */
function monthAgenda(y, m, todayStr) {
    const days = {};
    const now = new Date();
    const hidePassedInMonthRollup = !calSel && y === now.getFullYear() && m === now.getMonth();
    store.events.forEach(e => {
        if (e.kind === 'travel' || e.kind === 'stay')
            return; // logistics live inside the show
        if (hidePassedInMonthRollup && showPassed(e))
            return;
        const d = parseDT(e.date);
        if (d && d.getFullYear() === y && d.getMonth() === m) {
            if (calSel && e.date !== calSel)
                return;
            (days[e.date] = days[e.date] || []).push(e);
        }
    });
    const dates = Object.keys(days).sort();
    if (!dates.length)
        return `<div class="empty"><div class="ic">${ICON.calendar(26)}</div><b>Nothing ${calSel ? 'this day' : 'this month'}</b><span>Use Add show above to create one, then tap its day on the calendar.</span></div>`;
    return `<div class="stagger">` + dates.map(ds => {
        const d = parseDT(ds);
        const items = days[ds].slice().sort(itemSort);
        return `<div class="agenda-day">
      <div class="agenda-date ${ds === todayStr ? 'today' : ''}"><span class="ad-dow">${DOW[d.getDay()]}</span><span class="ad-num">${d.getDate()}</span></div>
      <div class="agenda-list">${items.map(agendaItem).join('')}</div>
    </div>`;
    }).join('') + `</div>`;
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
    const tone = e.color === 'orange' ? ' is-orange' : '';
    return `<div class="ag-show${tone}" onclick="openView('event','${e.id}')">
    <div class="ag-show-b"><b>${showListTitleHtml(e)}</b><span>${time}</span></div>
    <div class="ag-loc">LOC</div>
  </div>`;
}
function travBlock(e) {
    normalizeLogisticItem(e);
    const d = logisticDisplayLines(e);
    return `<div class="ag-log" onclick="openItem('${e.id}')">
    <div class="ag-ic">${(ICON[e.icon] || ICON.plane)(18)}</div>
    <div class="ag-log-b">${detailParts(esc(d.title), d.primary ? esc(d.primary) : '', d.meta ? esc(d.meta) : '')}</div>
    <div class="ag-loc2">LOC</div>
  </div>`;
}
function stayBlock(e) {
    normalizeLogisticItem(e);
    const d = logisticDisplayLines(e);
    return `<div class="ag-log" onclick="openItem('${e.id}')">
    <div class="ag-ic">${ICON.bed(18)}</div>
    <div class="ag-log-b">${detailParts(esc(d.title), d.primary ? esc(d.primary) : '', d.meta ? esc(d.meta) : '')}</div>
    <div class="ag-loc2">LOC</div>
  </div>`;
}
function markBlock(e) {
    return `<div class="ag-mark" onclick="openItem('${e.id}')">
    <div class="ag-noent">${ICON.ban(20)}</div>
    <div class="ag-mark-b"><b>${esc(e.title)}</b><span>All Day</span></div>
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
/* Journey grouped by day, chronological, each day collapsible */
function journeyByDay(e) {
    const items = store.events.filter(x => x.showId === e.id && (x.kind === 'travel' || x.kind === 'stay'));
    items.sort((a, b) => { if (a.date !== b.date)
        return a.date.localeCompare(b.date); return itemTimeKey({ start: a.start || a.info }) - itemTimeKey({ start: b.start || b.info }); });
    const byDay = {};
    items.forEach(it => { (byDay[it.date] = byDay[it.date] || []).push(it); });
    const dates = Object.keys(byDay).sort();
    if (!dates.length)
        return `<div class="card tap" onclick="addLogisticFor('${e.id}')" style="text-align:center;color:var(--text-3);padding:18px;font-weight:600">${ICON.plane(20)} Add flights, hotels & transfers</div>`;
    return dates.map(ds => {
        const d = parseDT(ds);
        return foldSection('jd' + e.id + ds, ICON.calendar(16), DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()], byDay[ds].length + ' item' + (byDay[ds].length > 1 ? 's' : ''), byDay[ds].map(journeyRow).join(''), true);
    }).join('<div style="height:10px"></div>');
}
/* Adaptive quick-access grid under the show header — 2-4 tiles based on what's inputted */
function showQuickLinks(e) {
    const items = store.events.filter(x => x.showId === e.id);
    const flights = items.filter(x => x.kind === 'travel' && (x.icon || 'plane') === 'plane');
    const hotelItem = items.find(x => x.kind === 'stay');
    const drivers = items.filter(x => x.kind === 'travel' && isDriverItem(x));
    const tile = (icon, color, label, onclick) => `<button class="act" onclick="${onclick}"><div class="ic" style="background:${color}22;color:${color}">${icon}</div><span>${label}</span></button>`;
    const tileFile = (icon, color, label, itemId) => `<label class="act"><div class="ic" style="background:${color}22;color:${color}">${icon}</div><span>${label}</span><input type="file" accept="${PASS_FILE_ACCEPT}" style="display:none" onchange="uploadItemPass('${itemId}',this)"></label>`;
    const tiles = [];
    tiles.push(tile(ICON.map(20), 'var(--blue)', 'Directions to venue', `openMaps('${jsAttr(venueMapQuery(e) || formatVenueAddress(e) || ([e.city, e.country].filter(Boolean).join(', ')))}')`));
    tiles.push(tile(ICON.users(20), 'var(--show-color, var(--accent-2))', 'Key contacts', `sheetKeyContacts('${e.id}')`));
    if (flights.length) {
        const wp = flights.find(f => f.passes && f.passes.length);
        tiles.push(wp ? tile(ICON.ticket(20), 'var(--show-color, var(--accent-2))', 'Boarding', `viewItemPass('${wp.id}')`) : tileFile(ICON.ticket(20), 'var(--show-color, var(--accent-2))', 'Boarding', flights[0].id));
    }
    if (hotelItem || e.hotel) {
        const q = e.hotel ? hotelMapQuery(e) : ((hotelItem.place || hotelItem.title || '').replace(/^hotel\s*[-–:]?\s*/i, '').trim() + ' ' + (e.city || ''));
        tiles.push(tile(ICON.bed(20), 'var(--orange)', 'Directions to accommodation', `openMaps('${jsAttr(q)}')`));
    }
    const drvPhone = e.driver && e.driver.phone;
    if (drvPhone)
        tiles.push(tile(ICON.car(20), 'var(--green)', 'Contact driver', `contactDriver('${e.id}')`));
    else if (drivers.length)
        tiles.push(tile(ICON.car(20), 'var(--green)', 'Contact driver', `sheetDriver('${e.id}')`));
    const shown = tiles.slice(0, 4);
    return `<div class="act-grid" style="grid-template-columns:repeat(${shown.length},1fr)">${shown.join('')}</div>`;
}
function toggleLogisticAddFields() {
    const kind = getSeg('al-kind') || 'travel';
    const tr = document.getElementById('al-travel-fields');
    const st = document.getElementById('al-stay-fields');
    const icon = getSeg('al-icon') || 'plane';
    const dr = document.getElementById('al-driver-name-wrap');
    if (tr)
        tr.style.display = kind === 'travel' ? '' : 'none';
    if (st)
        st.style.display = kind === 'stay' ? '' : 'none';
    if (dr)
        dr.style.display = (kind === 'travel' && icon === 'car') ? '' : 'none';
}
function addLogisticFor(showId) {
    if (chooseOrganisationForEdit(() => addLogisticFor(showId), sel.event(showId)))
        return;
    const e = sel.event(showId);
    openSheetReact('Add to journey', 'calendar.addLogistic', { showId, event: e });
    setTimeout(toggleLogisticAddFields, 30);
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
    normalizeLogisticItem(e);
    const label = e.kind === 'travel' ? 'Travel' : e.kind === 'stay' ? 'Stay' : 'Note';
    const iconOpts = ['plane', 'car', 'ferry', 'train', 'bus', 'walk', 'cycle', 'bed'];
    openSheetReact(label, 'calendar.item', { id, item: e });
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
function eventRow(e) {
    const st = e.status === 'confirmed' ? 'confirmed' : e.status === 'hold' ? 'hold' : e.status === 'cancelled' ? 'cancelled' : 'past';
    const past = Number(parseDT(e.date)) < new Date().setHours(0, 0, 0, 0);
    return `<div class="row" onclick="openView('event','${e.id}')">
    <div class="ic" style="background:${CATS[e.color] || CATS.purple}22;color:${CATS[e.color] || CATS.purple}">${ICON.music(18)}</div>
    <div class="body"><b>${showListTitleHtml(e)}</b><span>${esc(e.city)}${e.country ? ', ' + esc(e.country) : ''} · ${e.setTime ? esc(e.setTime) : '—'}</span></div>
    <div class="trail"><span class="dot" style="width:0"></span><span style="font-size:12px">${esc(relDay(e.date))}</span>${ICON.chevR(15)}</div>
  </div>`;
}
