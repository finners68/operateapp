/* Global search — on-device only, structured records with relevance ranking.
   The database still has global_search_v1 for a future "search older records"
   option, but the app no longer calls it: everything it searches is already local. */
var SEARCH_DEBOUNCE_MS = 150;
var SEARCH_FILTER_CHIPS = [
    { id: 'all', label: 'All' },
    { id: 'show', label: 'Shows' },
    { id: 'tour', label: 'Tours' },
    { id: 'flight', label: 'Flights' },
    { id: 'venue', label: 'Venues' },
    { id: 'hotel', label: 'Hotels' },
    { id: 'ground', label: 'Transport' },
    { id: 'contact', label: 'Contacts' },
    { id: 'invoice', label: 'Invoices' }
];
function normalizeSearchQuery(q) {
    return String(q || '').trim().toLowerCase();
}
function searchTokens(q) {
    const s = normalizeSearchQuery(q);
    if (s.length < 2)
        return [];
    return s.split(/\s+/).filter(t => t.length >= 2);
}
function fieldsMatch(tokens, fields) {
    if (!tokens.length)
        return false;
    const blob = fields
        .map(f => String(f == null ? '' : f))
        .join(' ')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    if (!blob)
        return false;
    return tokens.every(t => blob.includes(t));
}
function isUpcomingShowDate(dateStr) {
    if (!dateStr || typeof parseDT !== 'function')
        return false;
    const d = parseDT(dateStr);
    if (!d)
        return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return d >= today;
}
function searchTypeLabel(type) {
    const labels = {
        show: 'Show',
        tour: 'Tour',
        flight: 'Flight',
        venue: 'Venue',
        hotel: 'Hotel',
        stay: 'Hotel',
        ground: 'Transport',
        contact: 'Contact',
        invoice: 'Invoice'
    };
    return labels[type] || 'Record';
}
function searchTypeIcon(type) {
    const icons = {
        show: 'music',
        tour: 'trips',
        flight: 'planeTop',
        venue: 'map',
        hotel: 'bed',
        stay: 'bed',
        ground: 'car',
        contact: 'users',
        invoice: 'receipt'
    };
    return icons[type] || 'clip';
}
function searchOpenResult(hit) {
    if (!hit || !hit.type)
        return;
    if (hit.type === 'tour')
        return openView('trip', hit.id);
    if (hit.type === 'contact') {
        if (typeof contactCard === 'function' && (store.contacts || []).some(c => c.id === hit.id))
            return contactCard(hit.id);
        return openView('contacts');
    }
    if (hit.type === 'invoice')
        return openView('invoice', hit.id);
    const sid = hit.showId || hit.id;
    if (sid)
        return openView('event', sid);
}
function pushRanked(list, seen, row) {
    if (!row || row.score <= 0)
        return;
    const key = row.recordKey;
    if (!key || seen.has(key))
        return;
    seen.add(key);
    list.push(row);
}
function searchShowSlotId(hit) {
    if (!hit)
        return '';
    if (hit.showId)
        return String(hit.showId);
    if (hit.type === 'show' || hit.type === 'venue' || hit.type === 'hotel' || hit.type === 'stay') {
        return String(hit.id || '');
    }
    return '';
}
function flightDedupeKey(hit) {
    const title = String(hit && hit.title || '').toUpperCase().replace(/\s+/g, ' ').trim();
    const codeMatch = title.match(/\b([A-Z]{2}\d{1,4}[A-Z]?)\b/);
    const code = codeMatch ? codeMatch[1] : '';
    const routeMatch = title.match(/([A-Z0-9]{3,})\s*→\s*([A-Z0-9]{3,})/);
    const route = routeMatch ? (routeMatch[1] + '->' + routeMatch[2]) : title.slice(0, 36);
    return (code || '?') + '|' + route;
}
function dedupeSearchResults(results) {
    const sorted = sortSearchResults(results);
    const out = [];
    const seenKey = new Set();
    const seenShowVenue = new Set();
    const seenFlight = new Set();
    const seenHotelShow = new Set();
    sorted.forEach(h => {
        if (!h || h.score <= 0)
            return;
        const key = h.recordKey || (h.type + ':' + h.id);
        if (seenKey.has(key))
            return;
        if (h.type === 'show' || h.type === 'venue') {
            const slot = searchShowSlotId(h);
            if (slot && seenShowVenue.has(slot))
                return;
            if (slot)
                seenShowVenue.add(slot);
        }
        if (h.type === 'flight') {
            const fk = flightDedupeKey(h);
            if (seenFlight.has(fk))
                return;
            seenFlight.add(fk);
        }
        if (h.type === 'hotel' || h.type === 'stay') {
            const slot = searchShowSlotId(h);
            if (slot && seenHotelShow.has(slot))
                return;
            if (slot)
                seenHotelShow.add(slot);
        }
        seenKey.add(key);
        out.push(h);
    });
    return out;
}
const SEARCH_MAX_PER_TYPE = 30;
const SEARCH_GROUP_ORDER = ['show', 'venue', 'tour', 'flight', 'hotel', 'ground', 'contact', 'invoice'];
const SEARCH_GROUP_LABELS = {
    show: 'Shows', venue: 'Venues', tour: 'Tours', flight: 'Flights',
    hotel: 'Hotels', ground: 'Transport', contact: 'Contacts', invoice: 'Invoices'
};
function searchGroupId(type) {
    return type === 'stay' ? 'hotel' : type;
}
/* Results are shown in labelled sections, so weaker matches of another kind are kept
   (searching a city should still list the shows, hotels and contacts there).
   Each kind is capped so one long list cannot bury the others. */
function finalizeSearchResults(results, query, opts) {
    const perType = Object.create(null);
    return dedupeSearchResults(results || []).filter(h => {
        const g = searchGroupId(h.type);
        perType[g] = (perType[g] || 0) + 1;
        return perType[g] <= SEARCH_MAX_PER_TYPE;
    });
}
/* Sections for display: the kind with the best match comes first, then the usual order. */
function groupSearchResults(results) {
    const groups = Object.create(null);
    (results || []).forEach(h => {
        const id = searchGroupId(h.type);
        if (!groups[id])
            groups[id] = { id, label: SEARCH_GROUP_LABELS[id] || searchTypeLabel(h.type), best: 0, hits: [] };
        groups[id].hits.push(h);
        groups[id].best = Math.max(groups[id].best, h.score || 0);
    });
    return Object.values(groups).sort((a, b) => {
        if (b.best !== a.best)
            return b.best - a.best;
        return SEARCH_GROUP_ORDER.indexOf(a.id) - SEARCH_GROUP_ORDER.indexOf(b.id);
    });
}
function searchCategoryCounts(results) {
    const counts = { all: 0 };
    (results || []).forEach(h => {
        const id = searchGroupId(h.type);
        counts[id] = (counts[id] || 0) + 1;
        counts.all++;
    });
    return counts;
}
/* ---------- On-device search index ----------
   The whole workspace is already on the device, so search never asks the server:
   results are instant, work offline and include changes that have not synced yet.
   The text for every record is prepared once per data change; each keystroke only matches. */
const SEARCH_INDEX_MAX_AGE_MS = 10000;
let __searchIndex = null;
function searchText(v) {
    return String(v == null ? '' : v).trim().toLowerCase();
}
function searchBlob(fields) {
    return fields
        .map(f => String(f == null ? '' : f))
        .join(' ')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}
/* Relevance tiers: exact > starts with > contains > every word present.
   Secondary fields (city, booking ref…) score lower. Text is already trimmed and lower-cased. */
function scorePrepared(q, tokens, primary, secondary) {
    if (!q)
        return 0;
    let best = 0;
    const consider = (t, tiers) => {
        if (!t)
            return;
        if (t === q)
            best = Math.max(best, tiers[0]);
        else if (q.length >= 2 && t.startsWith(q))
            best = Math.max(best, tiers[1]);
        else if (q.length >= 2 && t.includes(q))
            best = Math.max(best, tiers[2]);
        else if (tokens.length && tokens.every(tok => t.includes(tok)))
            best = Math.max(best, tiers[3]);
    };
    consider(primary, [1000, 850, 650, 450]);
    for (let i = 0; i < secondary.length; i++)
        consider(secondary[i], [380, 350, 380, 280]);
    return best;
}
function blobMatches(tokens, blob) {
    return !!blob && tokens.every(t => blob.includes(t));
}
const prep = list => list.map(searchText);
/* ---------- Display details for each result ---------- */
function searchDatePart(v) {
    const m = String(v || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
}
function searchTimePart(v) {
    const m = String(v || '').match(/(\d{1,2}:\d{2})/);
    return m ? m[1] : '';
}
/* "Sun 20 Jun", with the year added when it is not this year. */
function searchWhen(dateStr) {
    const d = searchDatePart(dateStr);
    if (!d)
        return '';
    const base = typeof fmtDate === 'function' ? fmtDate(d) : d;
    const year = d.slice(0, 4);
    return year !== String(new Date().getFullYear()) ? base + ' ' + year : base;
}
function searchIsPast(dateStr) {
    const d = searchDatePart(dateStr);
    return !!d && !isUpcomingShowDate(d);
}
function searchJoin(parts, sep) {
    return parts.map(p => String(p == null ? '' : p).trim()).filter(Boolean).join(sep || ' · ');
}
function searchPlace(name, code) {
    const n = String(name || '').trim(), c = String(code || '').trim();
    if (n && c && n.toUpperCase() !== c.toUpperCase())
        return n + ' (' + c + ')';
    return n || c;
}
function searchShowLabel(sh) {
    if (!sh)
        return '';
    return typeof showTitle === 'function' ? showTitle(sh) : (sh.eventName || sh.venue || 'Show');
}
function searchIndexKey() {
    const s = typeof store !== 'undefined' ? store : null;
    const today = new Date();
    return [
        s, s && s._seq, s && s.events, s && s.events && s.events.length,
        s && s.contacts, s && s.contacts && s.contacts.length,
        s && s.invoices, s && s.invoices && s.invoices.length,
        today.getFullYear() + '-' + today.getMonth() + '-' + today.getDate()
    ];
}
function sameSearchIndexKey(a, b) {
    return !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
}
function buildSearchIndex() {
    const fmt = typeof fmtDate === 'function' ? fmtDate : d => d || '';
    const events = typeof sel !== 'undefined' && sel.events ? sel.events() : [];
    const index = { shows: [], tours: [], travelFlights: [], linked: [], contacts: [], invoices: [] };
    events.forEach(e => {
        const title = typeof showTitle === 'function' ? showTitle(e) : (e.eventName || e.venue || 'Show');
        const venue = typeof cleanVenue === 'function' ? cleanVenue(e.venue) : String(e.venue || '').trim();
        const ctx = [e.city, e.country, fmt(e.date), typeof relDay === 'function' ? relDay(e.date) : ''].filter(Boolean).join(' · ');
        const upcoming = isUpcomingShowDate(e.date);
        const place = searchJoin([e.city, e.country], ', ');
        const row = {
            e, title, venue, ctx, upcoming, place,
            when: searchWhen(e.date),
            past: searchIsPast(e.date),
            rel: typeof relDay === 'function' && e.date ? relDay(e.date) : '',
            showPrimary: searchText(title),
            showSecondary: prep([e.eventName, venue, e.venue, e.city, e.country, e.promoter && e.promoter.name, e.date, fmt(e.date)]),
            showBlob: searchBlob([title, e.eventName, venue, e.venue, e.city, e.country, e.date, fmt(e.date)]),
            venuePrimary: searchText(venue),
            venueSecondary: prep([e.city, e.country, e.venue, e.eventName]),
            venueBlob: venue ? searchBlob([venue, e.city, e.country, e.eventName]) : '',
            hotel: null,
            flights: []
        };
        const h = e.hotel;
        if (h) {
            row.hotel = {
                h,
                primary: searchText(h.name),
                secondary: prep([h.addr, h.bookingRef, h.confirmation, e.city])
            };
        }
        (e.flights || []).forEach(f => {
            if (typeof flightHasDetails === 'function' && !flightHasDetails(f))
                return;
            const codes = typeof flightEndpointCodes === 'function' ? flightEndpointCodes(f) : { from: f.from, to: f.to };
            const code = String(f.code || f.flightNo || '').trim();
            const route = [codes.from || f.from || '?', codes.to || f.to || '?'].join(' → ');
            const depDate = searchDatePart(f.dep) || e.date;
            row.flights.push({
                f, code, route,
                path: searchJoin([searchPlace(f.fromName, codes.from || f.from), searchPlace(f.toName, codes.to || f.to)], ' → '),
                date: searchDatePart(depDate),
                when: searchJoin([searchWhen(depDate), searchTimePart(f.dep)], ' '),
                past: searchIsPast(depDate),
                primary: searchText(code || route),
                secondary: prep([codes.from, codes.to, f.from, f.to, f.fromName, f.toName, f.bookingRef])
            });
        });
        index.shows.push(row);
    });
    const runsList = typeof runs === 'function' ? runs() : [];
    runsList.forEach(r => {
        const dest = typeof runDestinationsSummary === 'function' ? runDestinationsSummary(r) : (r.title || 'Tour');
        const dates = typeof runDateLabel === 'function' ? runDateLabel(r) : '';
        const showNames = (r.shows || []).map(searchShowLabel).filter(Boolean);
        const count = (r.shows || []).length;
        index.tours.push({
            r, dest, dates,
            detail: searchJoin([
                count ? count + (count === 1 ? ' show' : ' shows') : '',
                r.end && r.end !== r.start ? dates : '',
                (r.cities || []).length > 1 ? r.cities.join(', ') : ''
            ]),
            date: searchDatePart(r.start),
            context: showNames.slice(0, 3).join(' · ') + (showNames.length > 3 ? ' +' + (showNames.length - 3) + ' more' : ''),
            when: searchWhen(r.start),
            past: searchIsPast(r.end || r.start),
            upcoming: isUpcomingShowDate(r.end || r.start),
            primary: searchText(dest),
            secondary: prep([dates, r.start, r.end].concat(r.cities || []))
        });
    });
    (store.events || []).forEach(e => {
        if (!e)
            return;
        if (e.kind === 'travel' && (e.icon || 'plane') === 'plane') {
            const codes = typeof travelFlightCodes === 'function' ? travelFlightCodes(e) : {};
            const code = String(e.flightNo || e.code || '').trim();
            const route = [codes.from || e.from || '?', codes.to || e.to || '?'].join(' → ');
            const sh = e.showId && sel.event ? sel.event(e.showId) : null;
            const depDate = searchDatePart(e.dep) || e.date || (sh && sh.date);
            index.travelFlights.push({
                e, code, route, sh,
                path: searchJoin([searchPlace(e.fromName, codes.from || e.from), searchPlace(e.toName, codes.to || e.to)], ' → '),
                date: searchDatePart(depDate),
                when: searchJoin([searchWhen(depDate), e.start || searchTimePart(e.dep)], ' '),
                past: searchIsPast(depDate),
                subtitleTail: sh ? showTitle(sh) : fmt(e.date),
                upcoming: sh ? isUpcomingShowDate(sh.date) : false,
                primary: searchText(code || route),
                secondary: prep([codes.from, codes.to, e.from, e.to, e.fromName, e.toName, e.bookingRef])
            });
        }
    });
    (store.events || []).forEach(e => {
        if (!e || !e.showId)
            return;
        const sh = sel.event ? sel.event(e.showId) : null;
        const upcoming = !!(sh && isUpcomingShowDate(sh.date));
        if (e.kind === 'stay') {
            const title = e.title || e.place || 'Accommodation';
            index.linked.push({ type: 'stay', e, sh, title, upcoming,
                detail: searchJoin([e.place && e.place !== title ? e.place : '', e.addr]),
                when: searchWhen(e.date || (sh && sh.date)), date: searchDatePart(e.date || (sh && sh.date)), past: searchIsPast(e.date || (sh && sh.date)),
                primary: searchText(title), secondary: prep([e.place, e.addr, e.bookingRef]) });
        }
        else if (e.kind === 'travel' && (e.icon || 'plane') !== 'plane') {
            const title = e.title || [e.from, e.to].filter(Boolean).join(' → ') || 'Travel';
            index.linked.push({ type: 'ground', e, sh, title, upcoming,
                detail: searchJoin([e.operator, e.from && e.to && title.indexOf(e.to) === -1 ? e.from + ' → ' + e.to : '']),
                when: searchJoin([searchWhen(e.date || (sh && sh.date)), e.start], ' '), date: searchDatePart(e.date || (sh && sh.date)), past: searchIsPast(e.date || (sh && sh.date)),
                primary: searchText(title), secondary: prep([e.from, e.to, e.fromName, e.toName, e.operator, e.bookingRef]) });
        }
    });
    (store.contacts || []).forEach(c => {
        const name = c.name || c.display_name || '';
        index.contacts.push({ c, name,
            primary: searchText(name), secondary: prep([c.role, c.company, c.phone, c.phone_number, c.email]) });
    });
    (store.invoices || []).forEach(inv => {
        index.invoices.push({ inv, primary: searchText(inv.number), secondary: prep([inv.client]) });
    });
    return index;
}
function getSearchIndex() {
    const key = searchIndexKey();
    const now = Date.now();
    if (__searchIndex && sameSearchIndexKey(__searchIndex.key, key) && now - __searchIndex.builtAt < SEARCH_INDEX_MAX_AGE_MS) {
        return __searchIndex.index;
    }
    const index = buildSearchIndex();
    __searchIndex = { key, builtAt: now, index };
    return index;
}
function searchCategoryWants(category, type) {
    if (category === 'all')
        return true;
    if (category === 'hotel')
        return type === 'hotel' || type === 'stay';
    return type === category;
}
function globalSearch(q, opts) {
    const query = normalizeSearchQuery(q);
    const tokens = searchTokens(q);
    if (!tokens.length)
        return { query, results: [] };
    const category = (opts && opts.category) || 'all';
    const wants = type => searchCategoryWants(category, type);
    const index = getSearchIndex();
    const results = [];
    const seen = new Set();
    index.shows.forEach(row => {
        const e = row.e;
        const bonus = row.upcoming ? 40 : 0;
        if (wants('show') || wants('venue')) {
            let showScore = scorePrepared(query, tokens, row.showPrimary, row.showSecondary);
            if (showScore < 450 && blobMatches(tokens, row.showBlob))
                showScore = Math.max(showScore, 450);
            let venueScore = row.venue ? scorePrepared(query, tokens, row.venuePrimary, row.venueSecondary) : 0;
            if (venueScore < 450 && row.venue && blobMatches(tokens, row.venueBlob))
                venueScore = Math.max(venueScore, 450);
            if (showScore > 0 && showScore >= venueScore) {
                if (wants('show'))
                    pushRanked(results, seen, {
                        type: 'show', recordKey: 'show:' + e.id, id: e.id, showId: e.id,
                        title: row.title, subtitle: row.ctx, score: showScore + bonus, upcoming: row.upcoming, color: e.color,
                        detail: searchJoin([row.venue && row.title.toLowerCase().indexOf(row.venue.toLowerCase()) === -1 ? row.venue : '', row.place]),
                        context: e.promoter && e.promoter.name ? 'Promoter: ' + e.promoter.name : '',
                        when: row.when, rel: row.rel, past: row.past
                    });
            }
            else if (venueScore > 0) {
                if (wants('venue'))
                    pushRanked(results, seen, {
                        type: 'venue', recordKey: 'venue:' + e.id, id: e.id, showId: e.id,
                        title: row.venue, subtitle: row.ctx, score: venueScore + bonus, upcoming: row.upcoming, color: e.color,
                        detail: row.place,
                        context: row.title && row.title !== row.venue ? 'Show: ' + row.title : 'Show',
                        when: row.when, rel: row.rel, past: row.past
                    });
            }
        }
        if (row.hotel && wants('hotel')) {
            const hScore = scorePrepared(query, tokens, row.hotel.primary, row.hotel.secondary);
            if (hScore > 0) {
                const h = row.hotel.h;
                pushRanked(results, seen, {
                    type: 'hotel', recordKey: 'hotel:' + e.id, id: e.id, showId: e.id,
                    title: h.name || 'Hotel',
                    subtitle: [searchTypeLabel('hotel'), e.city, h.bookingRef].filter(Boolean).join(' · '),
                    score: hScore + bonus, upcoming: row.upcoming, color: e.color,
                    detail: h.checkin || h.checkout
                        ? searchJoin([searchWhen(h.checkin), searchWhen(h.checkout)], ' → ')
                        : searchJoin([h.addr || h.address, h.city || e.city]),
                    context: 'For ' + searchJoin([row.title, e.city]),
                    ref: h.bookingRef || h.confirmation || h.conf || '',
                    when: h.checkin ? searchWhen(h.checkin) : row.when,
                    date: searchDatePart(h.checkin) || searchDatePart(e.date),
                    past: h.checkout ? searchIsPast(h.checkout) : row.past
                });
            }
        }
        if (wants('flight')) {
            row.flights.forEach(fl => {
                const fScore = scorePrepared(query, tokens, fl.primary, fl.secondary);
                if (fScore <= 0)
                    return;
                const fid = fl.f.id || (e.id + ':' + fl.route);
                const hit = {
                    type: 'flight', recordKey: 'flight:' + fid, id: fid, flightId: fl.f.id, showId: e.id,
                    title: fl.code ? (fl.code + ' · ' + fl.route) : fl.route,
                    subtitle: [searchTypeLabel('flight'), row.title, row.ctx].filter(Boolean).join(' · '),
                    score: fScore + bonus, upcoming: row.upcoming, color: e.color,
                    detail: fl.code ? fl.path : '',
                    context: 'For ' + row.title,
                    ref: fl.f.bookingRef || '',
                    when: fl.when, date: fl.date, past: fl.past
                };
                const fk = flightDedupeKey(hit);
                if (seen.has('flight-dedupe:' + fk))
                    return;
                seen.add('flight-dedupe:' + fk);
                pushRanked(results, seen, hit);
            });
        }
    });
    if (wants('tour')) {
        index.tours.forEach(t => {
            const tScore = scorePrepared(query, tokens, t.primary, t.secondary);
            if (tScore <= 0)
                return;
            pushRanked(results, seen, {
                type: 'tour', recordKey: 'tour:' + t.r.key, id: t.r.key, title: t.dest,
                subtitle: [searchTypeLabel('tour'), t.dates].filter(Boolean).join(' · '),
                score: tScore + (t.upcoming ? 40 : 0), upcoming: t.upcoming, color: t.r.color,
                detail: t.detail, context: t.context, when: t.when, date: t.date, past: t.past
            });
        });
    }
    if (wants('flight')) {
        index.travelFlights.forEach(t => {
            const e = t.e;
            if (e.showId && seen.has('flight:' + e.id))
                return;
            const fScore = scorePrepared(query, tokens, t.primary, t.secondary);
            if (fScore <= 0)
                return;
            const hit = {
                type: 'flight', recordKey: 'flight:' + e.id, id: e.id, showId: e.showId || null,
                title: t.code ? (t.code + ' · ' + t.route) : t.route,
                subtitle: [searchTypeLabel('flight'), t.subtitleTail].filter(Boolean).join(' · '),
                score: fScore, upcoming: t.upcoming, color: t.sh && t.sh.color,
                detail: t.code ? t.path : '',
                context: t.sh ? 'For ' + searchShowLabel(t.sh) : '',
                ref: e.bookingRef || '',
                when: t.when, date: t.date, past: t.past
            };
            const fk = flightDedupeKey(hit);
            if (seen.has('flight-dedupe:' + fk))
                return;
            seen.add('flight-dedupe:' + fk);
            pushRanked(results, seen, hit);
        });
    }
    index.linked.forEach(l => {
        if (!wants(l.type))
            return;
        const score = scorePrepared(query, tokens, l.primary, l.secondary);
        if (score <= 0)
            return;
        const e = l.e;
        const tail = l.type === 'stay' ? e.bookingRef : (e.bookingRef || e.operator);
        pushRanked(results, seen, {
            type: l.type, recordKey: l.type + ':' + e.id, id: e.id, showId: e.showId, title: l.title,
            subtitle: [searchTypeLabel(l.type), tail, l.sh && l.sh.city].filter(Boolean).join(' · '),
            score: score + (l.upcoming ? 40 : 0), upcoming: l.upcoming, color: l.sh && l.sh.color,
            detail: l.detail,
            context: l.sh ? 'For ' + searchJoin([searchShowLabel(l.sh), l.sh.city]) : '',
            ref: e.bookingRef || '',
            when: l.when, date: l.date, past: l.past
        });
    });
    if (wants('contact')) {
        index.contacts.forEach(ct => {
            const cScore = scorePrepared(query, tokens, ct.primary, ct.secondary);
            if (cScore <= 0)
                return;
            const c = ct.c;
            pushRanked(results, seen, {
                type: 'contact', recordKey: 'contact:' + c.id, id: c.id, contactId: c.id,
                title: ct.name || 'Contact',
                subtitle: [searchTypeLabel('contact'), c.role, c.company].filter(Boolean).join(' · '),
                score: cScore, upcoming: false,
                detail: searchJoin([c.role, c.company]),
                context: searchJoin([c.phone || c.phone_number, c.email])
            });
        });
    }
    if (wants('invoice')) {
        index.invoices.forEach(iv => {
            const iScore = scorePrepared(query, tokens, iv.primary, iv.secondary);
            if (iScore <= 0)
                return;
            const inv = iv.inv;
            pushRanked(results, seen, {
                type: 'invoice', recordKey: 'invoice:' + inv.id, id: inv.id, invoiceId: inv.id,
                title: inv.number || 'Invoice',
                subtitle: [searchTypeLabel('invoice'), inv.client].filter(Boolean).join(' · '),
                score: iScore, upcoming: false,
                detail: inv.client || '',
                context: searchJoin([
                    inv.status ? String(inv.status).charAt(0).toUpperCase() + String(inv.status).slice(1) : '',
                    typeof invTotal === 'function' && typeof fmtMoney === 'function' && (inv.lines || []).length ? fmtMoney(invTotal(inv), inv.currency) : ''
                ]),
                when: searchWhen(inv.date),
                rel: inv.date ? 'Issued' : ''
            });
        });
    }
    const finalized = finalizeSearchResults(results, q, opts);
    finalized.forEach(h => {
        if (!h.rel && !h.past && h.date && typeof relDay === 'function')
            h.rel = relDay(h.date);
    });
    return { query, results: finalized, total: finalized.length };
}
/* Legacy grouped buckets (HTML fallbacks) */
function globalSearchResults(q) {
    const { results } = globalSearch(q, { category: 'all' });
    if (!results.length)
        return null;
    const out = { shows: [], tours: [], flights: [], venues: [], bookings: [] };
    results.forEach(r => {
        const ev = r.showId && sel.event ? sel.event(r.showId) : null;
        if (r.type === 'show' && ev)
            out.shows.push(ev);
        else if (r.type === 'venue' && ev)
            out.venues.push(ev);
        else if (r.type === 'tour') {
            const run = (typeof runs === 'function' ? runs() : []).find(x => x.key === r.id);
            if (run)
                out.tours.push(run);
        }
        else if (r.type === 'flight') {
            out.flights.push({
                showId: r.showId,
                flightId: r.flightId,
                route: r.title,
                code: '',
                show: ev
            });
        }
        else if (r.type === 'hotel' || r.type === 'stay' || r.type === 'ground' || r.type === 'contact' || r.type === 'invoice') {
            out.bookings.push({
                kind: r.type === 'stay' ? 'stay' : r.type,
                id: r.id,
                showId: r.showId,
                contactId: r.contactId,
                invoiceId: r.invoiceId,
                title: r.title,
                sub: r.subtitle
            });
        }
    });
    return out;
}
function globalSearchTotal(res) {
    if (Array.isArray(res && res.results))
        return res.results.length;
    if (!res)
        return 0;
    return (res.shows || []).length + (res.tours || []).length + (res.flights || []).length
        + (res.venues || []).length + (res.bookings || []).length;
}
function searchResultRow(hit) {
    if (!hit)
        return '';
    const typeLabel = searchTypeLabel(hit.type);
    const iconName = searchTypeIcon(hit.type);
    const icFn = ICON && ICON[iconName];
    const ic = icFn ? icFn(17) : '';
    const col = hit.color && typeof CATS !== 'undefined' ? (CATS[hit.color] || CATS.purple) : null;
    const icStyle = col
        ? `background:${col}22;color:${col}`
        : 'background:var(--card-2);color:var(--text)';
    const rawKey = hit.recordKey || hit.id || '';
    const attrKey = typeof jsAttr === 'function' ? jsAttr(rawKey) : esc(rawKey);
    return `<div class="row search-hit-row" data-search-key="${esc(rawKey)}" onclick="searchOpenResult(searchHitByKey('${attrKey}'))">`
        + `<div class="ic" style="${icStyle}">${ic}</div>`
        + `<div class="body"><b>${esc(hit.title)}</b><span><span class="tag" style="margin-right:6px;font-size:10px;padding:2px 7px">${esc(typeLabel)}</span>${esc(hit.subtitle || '')}</span></div>`
        + `<div class="trail">${ICON.chevR(15)}</div></div>`;
}
var __searchHitIndex = {};
function indexSearchHits(pack) {
    __searchHitIndex = {};
    (pack.results || []).forEach(h => {
        if (h.recordKey)
            __searchHitIndex[h.recordKey] = h;
    });
    return pack;
}
function sortSearchResults(results) {
    return (results || []).slice().sort((a, b) => {
        if (b.score !== a.score)
            return b.score - a.score;
        if (b.upcoming !== a.upcoming)
            return (b.upcoming ? 1 : 0) - (a.upcoming ? 1 : 0);
        return String(a.title || '').localeCompare(String(b.title || ''));
    });
}
function globalSearchWithIndex(q, opts) {
    return indexSearchHits(globalSearch(q, opts));
}
/* Kept for callers that still await search: it is on-device and returns at once. */
async function globalSearchWithIndexAsync(q, opts) {
    return globalSearchWithIndex(q, opts);
}
function searchHitByKey(key) {
    return __searchHitIndex[key] || null;
}
function searchFlightRow(hit) { return searchResultRow(hit); }
function searchVenueRow(e) {
    const hit = {
        type: 'venue',
        recordKey: 'venue:' + e.id,
        id: e.id,
        showId: e.id,
        title: typeof cleanVenue === 'function' ? cleanVenue(e.venue) : e.venue,
        subtitle: [e.city, typeof relDay === 'function' ? relDay(e.date) : e.date].filter(Boolean).join(' · '),
        color: e.color
    };
    return searchResultRow(hit);
}
function searchBookingRow(row) {
    const hit = {
        type: row.kind || 'hotel',
        recordKey: (row.kind || 'hotel') + ':' + (row.id || row.showId),
        id: row.id,
        showId: row.showId,
        contactId: row.contactId,
        invoiceId: row.invoiceId,
        title: row.title,
        subtitle: row.sub
    };
    return searchResultRow(hit);
}
function filterShowsList(list, q) {
    const tokens = searchTokens(q);
    if (!tokens.length)
        return list || [];
    const fmt = typeof fmtDate === 'function' ? fmtDate : d => d || '';
    return (list || []).filter(e => fieldsMatch(tokens, [
        e.eventName, e.venue, e.city, e.country, e.date, fmt(e.date)
    ]));
}
