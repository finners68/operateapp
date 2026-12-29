const V2_ICON_TO_JOURNEY = {
    plane: 'flight', train: 'rail', car: 'ground_transfer', ferry: 'ferry',
    bus: 'coach', walk: 'walk', cycle: 'cycle', bike: 'cycle'
};
const V2_JOURNEY_TO_ICON = {
    flight: 'plane', rail: 'train', ground_transfer: 'car', ferry: 'ferry',
    coach: 'bus', walk: 'walk', cycle: 'cycle', other: 'plane'
};
function v2JourneyTypeFromEvent(e) {
    const icon = (e.icon || 'plane').toLowerCase();
    if (icon === 'bed')
        return null;
    return V2_ICON_TO_JOURNEY[icon] || 'other';
}
function v2IconFromJourneyType(t) { return V2_JOURNEY_TO_ICON[t] || 'plane'; }
const V2_PRIO_TO_STORE = { low: 'low', medium: 'med', high: 'high' };
const V2_PRIO_FROM_STORE = { low: 'low', med: 'medium', medium: 'medium', high: 'high' };
const V2_ACCT_TO_STORE = {
    dj: 'dj', manager: 'manager', tour_manager: 'tm', agent: 'agent', other: 'other'
};
const V2_ACCT_FROM_STORE = {
    dj: 'dj', manager: 'manager', tm: 'tour_manager', tour_manager: 'tour_manager',
    agent: 'agent', other: 'other'
};
const V2_SHOW_STATUS_TO_STORE = {
    draft: 'draft', hold: 'hold', confirmed: 'confirmed', cancelled: 'cancelled'
};
const V2_SHOW_STATUS_FROM_STORE = {
    draft: 'draft', hold: 'hold', pending: 'hold', tentative: 'hold',
    confirmed: 'confirmed', cancelled: 'cancelled', canceled: 'cancelled'
};
function v2TimeFromTs(ts) {
    if (!ts)
        return null;
    const d = new Date(ts);
    if (isNaN(d.getTime()))
        return null;
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
function v2ClockForDb(timeStr) {
    const s = String(timeStr || '').trim();
    if (!s)
        return null;
    const m = s.match(/^(\d{1,2}):(\d{2})/);
    if (!m)
        return null;
    return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}:00`;
}
function v2ClockFromDb(timeVal) {
    if (timeVal == null || timeVal === '')
        return '';
    const s = String(timeVal);
    const m = s.match(/^(\d{1,2}):(\d{2})/);
    if (m)
        return `${String(m[1]).padStart(2, '0')}:${m[2]}`;
    return s.slice(0, 5);
}
window.v2ClockForDb = v2ClockForDb;
window.v2ClockFromDb = v2ClockFromDb;
function v2DateFromTs(ts) {
    if (!ts)
        return null;
    const d = new Date(ts);
    if (isNaN(d.getTime()))
        return null;
    return d.toISOString().slice(0, 10);
}
function v2ParseTs(dateStr, timeStr) {
    if (!dateStr)
        return null;
    const t = timeStr || '00:00';
    const iso = `${dateStr}T${t.length === 5 ? t + ':00' : t}Z`;
    const d = new Date(iso);
    return isNaN(d.getTime()) ? null : d.toISOString();
}
function v2CombineDateTime(dateStr, timeVal) {
    if (typeof timeVal === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(timeVal.trim())) {
        const instant = new Date(timeVal.trim());
        if (isNaN(instant.getTime()))
            throw new Error('Invalid travel timestamp.');
        return instant.toISOString();
    }
    /* Flight dep/arr may already be "YYYY-MM-DD HH:MM". Prefer that over
       combining with the show date so other-day flights keep their real day. */
    if (typeof timeVal === 'string') {
        const raw = timeVal.trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
            const parts = raw.replace('T', ' ').split(/\s+/);
            const d = parts[0].slice(0, 10);
            const t = (parts[1] || '00:00').slice(0, 8);
            return v2ParseTs(d, t.length >= 5 ? t : '00:00');
        }
    }
    if (!dateStr)
        return null;
    if (!timeVal)
        return `${dateStr}T00:00:00.000Z`;
    const t = typeof timeVal === 'string' ? timeVal : v2TimeFromTs(timeVal);
    return v2ParseTs(dateStr, t);
}
/* Overnight travel often stores arrival time on the same calendar date
   as departure (e.g. depart 23:50, arrive 06:25). The V2 journeys table
   requires arrival_at >= departure_at — bump arrival by one day when needed. */
function v2NormalizeJourneyTimes(departureAt, arrivalAt) {
    if (!departureAt || !arrivalAt)
        return { departure_at: departureAt || null, arrival_at: arrivalAt || null };
    if (arrivalAt >= departureAt)
        return { departure_at: departureAt, arrival_at: arrivalAt };
    const next = new Date(arrivalAt);
    if (isNaN(next.getTime()))
        return { departure_at: departureAt, arrival_at: null };
    next.setUTCDate(next.getUTCDate() + 1);
    const bumped = next.toISOString();
    return {
        departure_at: departureAt,
        arrival_at: bumped >= departureAt ? bumped : null
    };
}
function v2CanManageFinance(role) {
    return role === 'owner' || role === 'manager';
}
function v2StoragePathShow(orgId, showLegacyId, fileLegacyId, ext) {
    return `${orgId}/shows/${showLegacyId}/documents/${fileLegacyId}.${ext}`;
}
/* Dedicated folder for boarding passes (images, PDFs, .pkpass).
   Parent is the journey/item id or show-flight id. Org-first prefix keeps
   existing storage RLS (first path segment = organisation_id). */
function v2StoragePathBoardingPass(orgId, parentLegacyId, fileLegacyId, ext) {
    return `${orgId}/boarding-passes/${parentLegacyId || 'general'}/${fileLegacyId}.${ext}`;
}
function v2StoragePathOrg(orgId, fileLegacyId, ext) {
    return `${orgId}/organisation/${fileLegacyId}.${ext}`;
}
