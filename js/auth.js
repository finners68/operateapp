/* Email and password authentication for Supabase sync. */
let authUser = null;
let authProfile = null;
Object.defineProperty(window, 'authUser', {
    get() { return authUser; },
    set(v) { authUser = v; },
    configurable: true
});
let authBootDone = false;
let authSessionResolved = false;
let authLoadingTimer = null;
function setAuthLoading(loading) {
    clearTimeout(authLoadingTimer);
    authLoadingTimer = null;
    if (typeof OperateReact !== 'undefined' && typeof OperateReact.chromeSetAuthLoading === 'function') {
        OperateReact.chromeSetAuthLoading(loading);
        if (loading) {
            authLoadingTimer = setTimeout(() => {
                showAccountLoadFailure('Loading your account took too long. Check your connection and retry. Your pending edits are kept on this device.');
            }, 15000);
            authLoadingTimer?.unref?.();
        }
    }
}
function showAccountLoadFailure(message) {
    authSessionResolved = true;
    setAuthLoading(false);
    bootApp();
    if (typeof OperateReact !== 'undefined') {
        OperateReact.chromeShowAuth?.({ mode: 'load-error', msg: message, msgKind: 'err', sending: false });
    }
}
function authRequired() {
    return isAuthRequired() && !authUser;
}
function accountSetupPreview() {
    return new URLSearchParams(location.search).get('setup') === '1';
}
function showAccountSetupPreview() {
    if (!accountSetupPreview() || !authUser)
        return;
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.chromeShowAuth === 'function') {
        OperateReact.chromeShowAuth({ mode: 'setup', msg: '', msgKind: '' });
        return;
    }
    showAuthSheet();
}
function closeAccountSetupPreview() {
    const url = new URL(location.href);
    url.searchParams.delete('setup');
    history.replaceState({}, '', url.pathname + url.search + url.hash);
    hideAuthSheet();
}
function presentAuthChrome() {
    const allowed = typeof getAllowedEmail === 'function' ? getAllowedEmail() : '';
    if (typeof OperateReact === 'undefined' || !OperateReact || typeof OperateReact.chromeShowAuth !== 'function'
        || typeof OperateReact.isShellMounted !== 'function' || !OperateReact.isShellMounted()) {
        return false;
    }
    OperateReact.chromeShowAuth({
        email: allowed || '',
        emailReadOnly: !!allowed,
        msg: '',
        msgKind: '',
        mode: new URLSearchParams(location.search).has('recover') ? 'update' : 'signin',
    });
    return true;
}
function showAuthSheet() {
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.mountShell === 'function') {
        OperateReact.mountShell();
    }
    if (presentAuthChrome())
        return;
    /* Auth UI lives in React — if we only toggle CSS before mountApp, the sheet stays empty. */
    prefillAuthEmail();
    const el = document.getElementById('authSheet');
    if (el)
        el.classList.add('on');
    document.getElementById('app')?.classList.add('auth-locked');
    let tries = 0;
    const retry = () => {
        if (presentAuthChrome() || ++tries > 160)
            return;
        requestAnimationFrame(retry);
    };
    requestAnimationFrame(retry);
}
function syncAuthChromeAfterMount() {
    // A refresh starts before Supabase has restored sessionStorage/localStorage.
    // Keep the workspace placeholder until we know whether sign-in is needed.
    if (isAuthRequired() && !authSessionResolved) {
        setAuthLoading(true);
        return;
    }
    if (authUser) {
        hideAuthSheet();
        return;
    }
    if (!isAuthRequired())
        return;
    presentAuthChrome();
}
window.syncAuthChromeAfterMount = syncAuthChromeAfterMount;
function hideAuthSheet() {
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.chromeHideAuth === 'function'
        && typeof OperateReact.isShellMounted === 'function' && OperateReact.isShellMounted()) {
        OperateReact.chromeHideAuth();
        return;
    }
    document.getElementById('authSheet')?.classList.remove('on');
    document.getElementById('app')?.classList.remove('auth-locked');
}
function setAuthMsg(msg, isErr) {
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.chromeSetAuthMsg === 'function'
        && typeof OperateReact.isShellMounted === 'function' && OperateReact.isShellMounted()) {
        OperateReact.chromeSetAuthMsg(msg, !!isErr);
        return;
    }
    const m = document.getElementById('auth-msg');
    if (!m)
        return;
    m.textContent = msg || '';
    m.className = 'auth-msg' + (isErr ? ' err' : msg ? ' ok' : '');
}
function wrongUserMessage() {
    const email = getAllowedEmail();
    return email ? `Only ${email} can sync this app.` : 'This account cannot sync this app.';
}
function prefillAuthEmail() {
    const el = document.getElementById('auth-email');
    const allowed = getAllowedEmail();
    if (!el || !allowed)
        return;
    el.value = allowed;
    el.readOnly = true;
}
async function rejectWrongUser(user) {
    if (isAllowedUser(user))
        return false;
    const sb = getSupabase();
    syncTeardown();
    authUser = null;
    if (sb)
        await sb.auth.signOut();
    const msg = wrongUserMessage();
    setAuthMsg(msg, true);
    toast(msg, 'x');
    return true;
}
const PENDING_INVITE_KEY = 'operate_pending_invite';
function stashInviteFromUrl() {
    const p = new URLSearchParams(location.search);
    const ref = p.get('invite') || p.get('code');
    if (!ref)
        return;
    try {
        sessionStorage.setItem(PENDING_INVITE_KEY, ref.trim());
    }
    catch (_) { }
    p.delete('invite');
    p.delete('code');
    const q = p.toString();
    history.replaceState({}, '', location.pathname + (q ? '?' + q : '') + location.hash);
}
function peekPendingInviteRef() {
    try {
        const v = sessionStorage.getItem(PENDING_INVITE_KEY);
        return v ? v.trim() : '';
    }
    catch (_) {
        return '';
    }
}
function clearPendingInviteRef() {
    try {
        sessionStorage.removeItem(PENDING_INVITE_KEY);
    }
    catch (_) { }
}
function inviteAppUrl(param, value) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set(param, value);
    return url.toString();
}
function authRedirectUrl(recovery = false) {
    const url = new URL(location.pathname, location.origin);
    const invite = new URLSearchParams(location.search).get('invite') || peekPendingInviteRef();
    const code = new URLSearchParams(location.search).get('code');
    if (invite && !recovery)
        url.searchParams.set('invite', invite);
    if (code && !recovery)
        url.searchParams.set('code', code);
    if (recovery)
        url.searchParams.set('recover', '1');
    return url.toString();
}
async function submitAccountAuth(mode, email, password, remember) {
    const sb = getSupabase();
    if (!sb)
        throw new Error('Supabase is not configured.');
    email = String(email || '').trim();
    const allowed = getAllowedEmail();
    if (mode !== 'update' && allowed && email.toLowerCase() !== allowed)
        throw new Error(wrongUserMessage());
    if (mode === 'reset') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl(true) });
        if (error)
            throw error;
        return 'If that email has an account, you’ll receive a reset link.';
    }
    if (mode === 'update') {
        if (!new URLSearchParams(location.search).has('recover'))
            throw new Error('Open a password reset link first.');
        const { error } = await sb.auth.updateUser({ password });
        if (error)
            throw error;
        history.replaceState({}, '', location.pathname);
        await signOut();
        return 'Password updated. Sign in with your new password.';
    }
    setRememberAuthSession(mode === 'signin' && remember);
    if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: authRedirectUrl() } });
        if (error)
            throw error;
        if (!data.session)
            return 'Check your email to confirm your account.';
        return '';
    }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error)
        throw error;
    return '';
}
function readSavedDashboardOrgIds() {
    try {
        const parsed = JSON.parse(localStorage.getItem('operate_dashboard_orgs') || 'null');
        return Array.isArray(parsed) ? parsed.map(id => String(id || '').trim()).filter(Boolean) : [];
    }
    catch (e) {
        return [];
    }
}
/* One cloud load for the organisations the user last chose to view. */
async function bootCloudWorkspace(orgsIn) {
    const orgs = orgsIn || await listOrganisationsForUser(true);
    if (!orgs.length)
        throw new Error('No organisation is linked to your account.');
    const names = Object.fromEntries(orgs.map(org => [org.id, org.name]));
    const saved = readSavedDashboardOrgIds().filter(id => names[id]);
    const preferred = [getStoredOrgId(), authUser?.id ? getLastOrgIdForUser(authUser.id) : null, saved[0], orgs[0].id]
        .find(id => id && names[id]);
    setStoredOrgId(preferred);
    noteOrgChoicePersisted(preferred);
    if (saved.length > 1) {
        await loadMergedOrganisations(saved, names);
        return;
    }
    await bootstrapRemoteData({ orgId: preferred, name: names[preferred] });
    if (typeof startRealtime === 'function')
        startRealtime(currentOrgId);
    // Opening a preserved local workspace does not acknowledge its pending save.
    if (store?._syncConflict || store?._pendingCommit || !isEmptyDirty(store?._dirty))
        return;
    if (typeof syncSetStatus === 'function')
        syncSetStatus('synced');
    if (typeof syncMarkLastSync === 'function')
        syncMarkLastSync();
}
async function devHardwireBoot() {
    hideAuthSheet();
    authUser = null;
    if (typeof ensureDevHardwireAnonSession === 'function') {
        await ensureDevHardwireAnonSession();
    }
    try {
        await bootCloudWorkspace();
        if (!store) {
            const saved = db.read();
            if (saved && saved.events) {
                store = saved;
                if (store.tab == null)
                    store.tab = 'home';
                migrate();
            }
            else
                seed();
        }
        bootApp();
    }
    catch (e) {
        console.error('dev bootstrap', e);
        toast('Could not connect to dev cloud', 'x');
        bootApp();
    }
}
async function completeAccountSetup(input) {
    if (input.pin && (!/^\d{4}$/.test(input.pin) || input.pin !== input.pinConfirm))
        throw new Error('Enter and confirm the same 4-digit PIN.');
    const sb = getSupabase();
    const action = input.action;
    const airportRaw = String(input.airport || '').trim().toUpperCase();
    const { data, error } = await sb.rpc('complete_account_setup', {
        p_name: String(input.name || '').trim(),
        p_artist_name: String(input.artistName || '').trim(),
        p_action: action,
        p_organisation_name: String(input.organisation || '').trim(),
        p_account_type: input.accountType || 'dj',
        p_airport: airportRaw || null,
        p_currency: String(input.currency || '').toUpperCase(),
        p_invite_ref: action === 'join' ? String(input.code || '').trim() : null
    });
    if (error)
        throw new Error(error.message || 'Could not complete setup.');
    if (action === 'join')
        clearPendingInviteRef();
    setStoredOrgId(data);
    await onSignedIn(authUser, { setupPin: input.pin || '' });
    if (accountSetupPreview() && authUser) {
        OperateReact?.chromeShowAuth?.({
            mode: 'setup',
            msg: 'Saved for this login. If it already has an organisation, that one is kept. You can try the form again.',
            msgKind: 'ok',
        });
    }
}
async function onSignedIn(user, opts) {
    const sessionRestored = opts?.sessionRestored === true;
    if (await rejectWrongUser(user)) {
        bootApp();
        if (isAuthRequired())
            showAuthSheet();
        return;
    }
    authUser = user;
    setAuthLoading(true);
    try {
        const [profile, initialOrgs] = await Promise.all([
            getSupabase().from('profiles').select('display_name,account_type,setup_completed_at').eq('id', user.id).maybeSingle(),
            peekPendingInviteRef() ? Promise.resolve(null) : listOrganisationsForUser(true)
        ]);
        if (profile.error)
            throw profile.error;
        authProfile = profile.data;
        if (!authProfile?.setup_completed_at) {
            bootApp();
            OperateReact?.chromeShowAuth?.({ mode: 'setup', msg: '' });
            return;
        }
        // Accept an invite link (?invite=token) before loading data so the joined
        // org is picked up. Never let this break sign-in.
        try {
            const inviteRef = peekPendingInviteRef();
            if (inviteRef) {
                await ensureWorkspaceSaved();
                const joined = await acceptInvite(inviteRef);
                if (joined)
                    setStoredOrgId(joined);
            }
        }
        catch (e) { }
        const orgs = initialOrgs || await listOrganisationsForUser(true);
        if (!orgs.length) {
            bootApp();
            OperateReact?.chromeShowAuth?.({ mode: 'setup', msg: '' });
            return;
        }
        await bootCloudWorkspace(orgs);
        if (opts?.setupPin) {
            store.settings.security = { ...(store.settings.security || {}), enabled: true, pin: await securePinHash(opts.setupPin), scope: 'app' };
            session.appUnlocked = true;
            session.financeUnlocked = true;
            persist('user_preferences');
        }
        if (!store) {
            const saved = db.read();
            if (saved && saved.events) {
                store = saved;
                if (store.tab == null)
                    store.tab = 'home';
                migrate();
            }
            else
                seed();
        }
        bootApp();
        hideAuthSheet();
        if (!sessionRestored && !accountSetupPreview())
            OperateReact?.nav?.goTab?.('home', { replace: true });
        if (!sessionRestored) {
            const welcome = () => {
                const name = String(authProfile?.display_name || store?.settings?.artistName || '').trim();
                const label = name && name !== 'You' ? ', ' + name : '';
                toast('Welcome back' + label + '!', 'check');
            };
            if (appLockActive())
                requireUnlock('app', () => { render(); welcome(); });
            else
                setTimeout(welcome, 320);
        }
        else if (appLockActive()) {
            requireUnlock('app', () => render());
        }
        showAccountSetupPreview();
    }
    catch (e) {
        console.error('bootstrap', e);
        if (e.message === 'not_linked_to_dev_org')
            toast('Not linked to dev org — run seed SQL', 'x');
        else if (e.message === 'wrong_user')
            toast(wrongUserMessage(), 'x');
        else
            toast('Could not load cloud data', 'x');
        bootApp();
        showAccountLoadFailure('Your workspace could not load. Check your connection and retry. Your session and pending edits are kept.');
    }
    finally {
        setAuthLoading(false);
    }
}
function bootApp() {
    if (typeof boot === 'function')
        boot();
}
/* ---- Crew invites (migration 003) ---- */
async function acceptInvite(token) {
    const sb = getSupabase();
    if (!sb || !token)
        return null;
    const { data, error } = await sb.rpc(V2_RPC.acceptInvite, { p_invite_ref: token });
    if (error) {
        const msg = error.message || '';
        toast(msg.includes('different email') ? 'That invite is for a different email' : 'Invite invalid or already used', 'x');
        return null;
    }
    clearPendingInviteRef();
    toast('Joined the organisation', 'check');
    return data;
}
async function createOrganisationInvite(email, role, orgIdIn) {
    const sb = getSupabase();
    const orgId = String(orgIdIn || manageOrgId || currentOrgId || '').trim();
    if (!sb || !orgId)
        throw new Error('Sign in and choose an organisation first.');
    const { data, error } = await sb.rpc(V2_RPC.createInvite, {
        p_organisation_id: orgId,
        p_email: String(email || '').trim().toLowerCase(),
        p_role: 'crew'
    });
    if (error) {
        const msg = error.message || '';
        if (/create_organisation_invite_v2/i.test(msg) && /could not find|does not exist/i.test(msg)) {
            throw new Error('Invites are not set up on this database yet. Run supabase/migrations/033_organisation_invite_codes.sql in the Supabase SQL editor, then try again.');
        }
        throw new Error(msg || 'Could not create invite (owner or admin only).');
    }
    const token = data.invite_token;
    const code = data.invite_code;
    return {
        invite_token: token,
        organisationId: orgId,
        invite_code: code,
        email_address: data.email_address,
        invited_role: data.invited_role,
        expires_at: data.expires_at,
        link: inviteAppUrl('invite', token),
        codeLink: inviteAppUrl('code', code)
    };
}
function inviteEmailDraft(payload) {
    const to = String(payload && payload.to || '').trim();
    const code = String(payload && payload.inviteCode || '').trim().toUpperCase();
    const link = String(payload && payload.inviteLink || '').trim();
    const org = String(payload && payload.organisationName || 'your organisation').trim() || 'your organisation';
    const subject = `You're invited to ${org} on Operate`;
    const lines = [
        `You've been invited to join ${org} on Operate.`,
        '',
        `Sign in with ${to}.`,
        `Invite code: ${code}`
    ];
    if (link && !/localhost|127\.0\.0\.1/i.test(link)) {
        lines.push('', `Or open this link: ${link}`);
    }
    lines.push('', 'This invite expires in 7 days.');
    const text = lines.join('\n');
    return {
        to,
        code,
        mailto: `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`
    };
}
function openMailto(url) {
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
}
async function sendOrganisationInviteEmail(payload) {
    if (!payload?.inviteToken || !payload?.organisationId)
        throw new Error('Create the invite first.');
    const token = await getAccessToken();
    if (!token)
        throw new Error('Sign in to send an invitation.');
    const base = String(OPERATE_CONFIG.SUPABASE_URL).replace(/\/$/, '');
    const res = await fetch(`${base}/functions/v1/send-invite`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, apikey: OPERATE_CONFIG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteToken: payload.inviteToken, organisationId: payload.organisationId })
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || result.sent !== true) {
        if (result.error === 'email_not_configured')
            throw new Error('Automatic email is not configured yet. Copy the invite or draft it in your email app.');
        throw new Error(result.error === 'rate_limited' ? 'Too many invitations today. Try again tomorrow.' : 'The invite email was not sent. Please retry.');
    }
    return 'Invite email sent.';
}
function draftOrganisationInviteEmail(payload) { openMailto(inviteEmailDraft(payload).mailto); }
function orgRoleLabel(role) {
    if (role === 'owner')
        return 'Owner';
    if (role === 'manager' || role === 'admin')
        return 'Admin';
    return 'Member';
}
function activeOrganisationId() {
    const id = (store && store.organisationId) || currentOrgId || '';
    return String(id || '').trim();
}
let manageOrgId = '';
let manageOrgName = '';
function rememberManageOrg(orgId, orgName) {
    manageOrgId = String(orgId || '').trim();
    manageOrgName = String(orgName || '').trim();
}
async function listOrganisationPeople(orgIdIn) {
    const sb = getSupabase();
    const orgId = String(orgIdIn || manageOrgId || activeOrganisationId() || '').trim();
    if (!sb || !orgId)
        return { people: [], organisationName: '' };
    let orgName = manageOrgName;
    if (!orgName || manageOrgId !== orgId) {
        const orgs = await listOrganisationsForUser();
        const match = orgs.find(o => o.id === orgId);
        orgName = (match && match.name) || orgName || '';
    }
    const membersRes = await sb.from('organisation_members')
        .select('organisation_id, user_id, member_role, joined_at')
        .eq('organisation_id', orgId);
    if (membersRes.error)
        throw new Error(membersRes.error.message || 'Could not load people.');
    const members = (membersRes.data || []).filter(m => String(m.organisation_id) === orgId);
    const ids = members.map(m => m.user_id).filter(Boolean);
    let profiles = [];
    if (ids.length) {
        const profileRes = await sb.from('profiles').select('id, display_name, email_address').in('id', ids);
        if (!profileRes.error)
            profiles = profileRes.data || [];
    }
    const byId = {};
    profiles.forEach(p => { if (ids.includes(p.id))
        byId[p.id] = p; });
    const people = members.map(m => {
        const profile = byId[m.user_id] || {};
        return {
            kind: 'member',
            id: m.user_id,
            name: profile.display_name || profile.email_address || 'Joined teammate',
            email: profile.email_address || '',
            role: orgRoleLabel(m.member_role),
            status: 'Joined'
        };
    });
    let inviteRes = await sb.from('organisation_invites')
        .select('id, organisation_id, email_address, invited_role, invite_token, invite_code, expires_at, accepted_at, revoked_at')
        .eq('organisation_id', orgId)
        .order('created_at', { ascending: false });
    if (inviteRes.error && /invite_code/i.test(inviteRes.error.message || '')) {
        inviteRes = await sb.from('organisation_invites')
            .select('id, organisation_id, email_address, invited_role, invite_token, expires_at, accepted_at, revoked_at')
            .eq('organisation_id', orgId)
            .order('created_at', { ascending: false });
    }
    const now = Date.now();
    const invites = (inviteRes.error ? [] : (inviteRes.data || []))
        .filter(row => String(row.organisation_id) === orgId && !row.accepted_at && !row.revoked_at)
        .filter(row => !row.expires_at || new Date(row.expires_at).getTime() >= now)
        .map(row => ({
        kind: 'invite',
        id: row.id,
        name: row.email_address,
        email: row.email_address,
        role: orgRoleLabel(row.invited_role),
        status: 'Invited',
        code: row.invite_code || '',
        link: row.invite_token ? inviteAppUrl('invite', row.invite_token) : ''
    }));
    const rank = { Joined: 0, Invited: 1 };
    const me = members.find(m => m.user_id === authUser?.id);
    return {
        organisationName: orgName,
        canManage: !!(me && (me.member_role === 'owner' || me.member_role === 'manager')),
        isOwner: me?.member_role === 'owner',
        currentUserId: authUser?.id || '',
        people: people.concat(invites).sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9))
    };
}
function normalizeInviteRef(raw) {
    const s = String(raw || '').trim();
    if (!s)
        return '';
    try {
        const u = new URL(s);
        return (u.searchParams.get('invite') || u.searchParams.get('code') || s).trim();
    }
    catch (_) {
        return s;
    }
}
function sheetOrganisation() {
    openSheetReact('Organisation management', 'auth.organisation', {});
}
function sheetOrganisationPeople(orgId, orgName) {
    const id = String(orgId || manageOrgId || '').trim();
    const name = String(orgName || (id && id === manageOrgId ? manageOrgName : '') || '').trim();
    if (id)
        rememberManageOrg(id, name);
    openSheetReact(name || 'People', 'auth.people', { orgId: id, orgName: name });
}
function sheetInviteCrew(orgId, orgName) {
    const id = String(orgId || manageOrgId || '').trim();
    const name = String(orgName || (id && id === manageOrgId ? manageOrgName : '') || '').trim();
    if (id)
        rememberManageOrg(id, name);
    openSheetReact(name ? 'Invite to ' + name : 'Invite teammate', 'auth.invite', { orgId: id, orgName: name });
}
async function revokeOrganisationInvite(inviteId) {
    const sb = getSupabase();
    if (!sb)
        throw new Error('Supabase is not configured.');
    const { error } = await sb.rpc('revoke_organisation_invite_v2', { p_invite_id: inviteId });
    if (error)
        throw new Error(error.message || 'Could not cancel that invite.');
    toast('Invite cancelled', 'check');
    sheetOrganisationPeople();
}
async function removeOrganisationMember(userId, orgIdIn) {
    const sb = getSupabase();
    const orgId = String(orgIdIn || manageOrgId || activeOrganisationId() || '').trim();
    if (!sb || !orgId)
        throw new Error('Choose an organisation first.');
    const { error } = await sb.rpc('remove_organisation_member_v2', {
        p_organisation_id: orgId,
        p_user_id: userId
    });
    if (error)
        throw new Error(error.message || 'Could not remove that person.');
    toast('Removed from the organisation', 'check');
    sheetOrganisationPeople();
}
async function setOrganisationMemberRole(userId, role, orgIdIn) {
    const orgId = String(orgIdIn || manageOrgId || currentOrgId || '');
    const { error } = await getSupabase().rpc('set_organisation_member_role', {
        p_organisation_id: orgId, p_user_id: userId, p_role: role
    });
    if (error)
        throw new Error(error.message || 'Could not update this role.');
    sheetOrganisationPeople(orgId);
}
function confirmDeleteCloudData() {
    confirmSheet('Delete all cloud data?', 'Organisation deletion is not yet available in the V2 schema. Sign out to stop syncing, or contact support to remove cloud data.', 'OK', () => { }, false);
}
function clearSignedInView() {
    authSessionResolved = true;
    setAuthLoading(false);
    const wasSignedIn = !!authUser;
    authUser = null;
    authProfile = null;
    if (typeof window.clearVenueSession === 'function')
        window.clearVenueSession();
    syncTeardown();
    signedUrlCache.clear();
    try {
        localStorage.removeItem(ORG_KEY);
    }
    catch (e) { }
    if (wasSignedIn) {
        closeSheet();
        closeLock();
        overlay = null;
        session.appUnlocked = false;
        session.financeUnlocked = false;
        store = emptyOperateState();
        render();
        if (typeof notifyStore === 'function')
            notifyStore();
    }
    if (isAuthRequired())
        showAuthSheet();
}
/* Remove this account's workspace copy from the device, so the next person
   using this browser cannot read it before or after they sign in. */
async function clearLocalAccountData() {
    const keys = [DB_KEY, DB_BACKUP_KEY, 'operate_errlog', 'operate.itineraryFullUpload'];
    for (const key of keys) {
        try {
            localStorage.removeItem(key);
        }
        catch (e) { }
    }
    if (typeof idbClearAll === 'function')
        await idbClearAll();
}
function hasUnsavedWorkspaceChanges() {
    if (!store)
        return false;
    if (typeof isEmptyDirty === 'function' && !isEmptyDirty(store._dirty))
        return true;
    return typeof goneEntries === 'function' && goneEntries().length > 0;
}
async function signOut(opts = {}) {
    const sb = getSupabase();
    if (!opts.force && authUser && hasUnsavedWorkspaceChanges()) {
        try {
            if (typeof ensureWorkspaceSaved === 'function')
                await ensureWorkspaceSaved();
        }
        catch (e) {
            confirmHoldSheet('Sign out without saving?', 'Some changes on this device have not reached the server yet. Signing out removes them from this device. Reconnect and wait for sync to keep them.', { label: 'Hold to sign out and discard', holdingLabel: 'Keep holding…', doneLabel: 'Signed out' }, () => { signOut({ force: true }); });
            return;
        }
    }
    if (sb) {
        const { error } = await sb.auth.signOut({ scope: 'local' });
        if (error) {
            toast('Could not sign out. Try again.', 'x');
            return;
        }
    }
    clearSignedInView();
    await clearLocalAccountData();
    toast('Signed out', 'check');
}
async function authBoot() {
    if (authBootDone)
        return;
    authBootDone = true;
    stashInviteFromUrl();
    const sb = getSupabase();
    if (sb && /^#(?:access_token=|error=)/.test(location.hash))
        await sb.auth.getSession();
    if (!sb) {
        authSessionResolved = true;
        setAuthLoading(false);
        bootApp();
        return;
    }
    if (isAuthRequired())
        setAuthLoading(true);
    const savedOrgView = readSavedDashboardOrgIds();
    let cachedMatchesOrgView = false;
    try {
        const cached = typeof db !== 'undefined' && db.read ? db.read() : null;
        const cachedIds = (cached && cached.viewOrgIds || []).map(id => String(id));
        cachedMatchesOrgView = !!(cached && cached.multiOrgView && savedOrgView.length > 1
            && cachedIds.length === savedOrgView.length
            && savedOrgView.every(id => cachedIds.includes(id)));
    }
    catch (e) { }
    const holdUntilOrgView = savedOrgView.length > 1 && !cachedMatchesOrgView;
    if (isDevHardwireMode()) {
        authSessionResolved = true;
        setAuthLoading(false);
        if (!holdUntilOrgView)
            bootApp();
        await devHardwireBoot();
        return;
    }
    let openingUser = null;
    let authGateResolved = false;
    const recoveryMode = () => new URLSearchParams(location.search).has('recover');
    const tryOpenSignedIn = async (user, sessionRestored = false) => {
        if (!user || openingUser === user.id || authUser?.id === user.id)
            return;
        openingUser = user.id;
        try {
            // Supabase broadcasts sign-in events across tabs, including tabs whose
            // sessionStorage has no token. Only open the account this client can use.
            const { data, error } = await sb.auth.getSession();
            if (error || data.session?.user?.id !== user.id)
                return;
            await onSignedIn(data.session.user, { sessionRestored });
        }
        finally {
            openingUser = null;
        }
    };
    sb.auth.onAuthStateChange((event, currentSession) => {
        // Let Supabase release its session lock before making further auth calls.
        setTimeout(async () => {
            if (event === 'SIGNED_OUT') {
                // A separate tab's local session may have ended while ours is valid.
                const { data, error } = await sb.auth.getSession();
                if (error || data.session)
                    return;
                clearSignedInView();
                return;
            }
            if (event === 'INITIAL_SESSION') {
                authGateResolved = true;
                authSessionResolved = true;
                if (recoveryMode()) {
                    setAuthLoading(false);
                    showAuthSheet();
                    return;
                }
                const user = currentSession?.user;
                if (user)
                    await tryOpenSignedIn(user, true);
                else {
                    setAuthLoading(false);
                    if (holdUntilOrgView)
                        bootApp();
                    if (isAuthRequired())
                        showAuthSheet();
                }
                return;
            }
            if (event !== 'SIGNED_IN' && event !== 'PASSWORD_RECOVERY')
                return;
            if (recoveryMode()) {
                showAuthSheet();
                return;
            }
            await tryOpenSignedIn(currentSession?.user, false);
        }, 0);
    });
    if (!holdUntilOrgView)
        bootApp();
    const { data: { session } } = await sb.auth.getSession();
    if (!authGateResolved) {
        authGateResolved = true;
        authSessionResolved = true;
        if (recoveryMode()) {
            setAuthLoading(false);
            showAuthSheet();
        }
        else if (session?.user)
            await tryOpenSignedIn(session.user, true);
        else {
            setAuthLoading(false);
            if (holdUntilOrgView)
                bootApp();
            if (isAuthRequired())
                showAuthSheet();
        }
    }
}
async function listOrganisationsForUser(throwOnError = false) {
    if (typeof isDevHardwireMode === 'function' && isDevHardwireMode()
        && typeof getHardcodedOrgs === 'function') {
        return getHardcodedOrgs();
    }
    const sb = getSupabase();
    const user = authUser || (typeof getAuthUser === 'function' ? await getAuthUser() : null);
    if (!sb || !user)
        return [];
    const { data, error } = await sb.from(V2_TABLES.members)
        .select('organisation_id, member_role, organisations(organisation_name)')
        .eq('user_id', user.id);
    if (error && throwOnError)
        throw new Error(error.message || 'Could not load your organisations.');
    if (error || !data)
        return [];
    return data.map(row => ({
        id: row.organisation_id,
        name: (row.organisations && row.organisations.organisation_name) || 'Organisation',
        role: orgRoleLabel(row.member_role)
    })).filter(o => o.id).sort((a, b) => a.name.localeCompare(b.name));
}
let quietOrgLoad = false;
function orgLoadShouldStayQuiet() { return quietOrgLoad; }
let pendingOrganisationAction = null;
function chooseOrganisationForEdit(action, entity) {
    if (!store?.multiOrgView)
        return false;
    pendingOrganisationAction = action;
    const names = store._orgNames || {};
    openSheetReact('Choose an organisation', 'auth.chooseOrg', {
        organisations: (store.viewOrgIds || []).filter(id => !entity?.organisationId || entity.organisationId === id)
            .map(id => ({ id, name: names[id] || 'Organisation' }))
    });
    return true;
}
async function selectOrganisationForEdit(id) {
    if (!pendingOrganisationAction || !store?.viewOrgIds?.includes(id))
        throw new Error('Choose an available organisation.');
    const action = pendingOrganisationAction;
    const name = store._orgNames?.[id] || '';
    await loadOrganisationWorkspace(id, name);
    store.viewOrgIds = [id];
    dashboardViewRestore = null;
    pendingOrganisationAction = null;
    closeSheet(true);
    await action();
}
async function prepareEntityWorkspace(type, id) {
    if (!store?.multiOrgView || !id)
        return;
    if (type === 'event')
        return prepareShowEditWorkspace(id);
    const collection = { trip: 'trips', idea: 'ideas', note: 'notes', noteFolder: 'noteFolders', invoice: 'invoices' }[type];
    const row = collection && (store[collection] || []).find(item => item.id === id);
    if (!row?.organisationId)
        return;
    const names = store._orgNames || {};
    await loadOrganisationWorkspace(row.organisationId, row.organisationName || names[row.organisationId]);
    store.viewOrgIds = [row.organisationId];
}
async function loadOrganisationWorkspace(nextId, name, opts) {
    await ensureWorkspaceSaved();
    const previousStore = store;
    const previousOrgId = currentOrgId;
    if (typeof syncTeardown === 'function')
        syncTeardown();
    if (typeof clearDirty === 'function')
        clearDirty();
    if (typeof syncDirty !== 'undefined')
        syncDirty = false;
    if (store)
        store._forceFullSync = false;
    setStoredOrgId(nextId);
    if (typeof noteOrgChoicePersisted === 'function')
        noteOrgChoicePersisted(nextId);
    try {
        await loadFromSupabase(nextId);
    }
    catch (e) {
        store = previousStore;
        setStoredOrgId(previousOrgId);
        if (previousStore?.multiOrgView)
            startRealtimeMulti(previousStore.viewOrgIds);
        else if (previousOrgId)
            startRealtime(previousOrgId);
        throw e;
    }
    if (store) {
        store.multiOrgView = false;
        if (name)
            store.organisationName = name;
    }
    if (typeof clearDirty === 'function')
        clearDirty();
    if (typeof syncDirty !== 'undefined')
        syncDirty = false;
    if (typeof startRealtime === 'function')
        startRealtime(nextId);
    if (typeof syncSetStatus === 'function')
        syncSetStatus('synced');
    if (typeof syncMarkLastSync === 'function')
        syncMarkLastSync();
    if (opts && opts.quiet)
        return;
    if (typeof renderView === 'function')
        renderView();
    if (typeof notifyStore === 'function')
        notifyStore();
}
async function joinOrganisationWithCode(raw) {
    await ensureWorkspaceSaved();
    const ref = normalizeInviteRef(raw);
    if (!ref)
        throw new Error('Enter an invite code or link.');
    const orgId = await acceptInvite(ref);
    if (!orgId)
        return false;
    const orgs = await listOrganisationsForUser();
    const match = orgs.find(o => o.id === orgId);
    await loadOrganisationWorkspace(orgId, match && match.name);
    sheetOrganisation();
    return true;
}
async function switchOrganisation(orgId, opts) {
    const nextId = String(orgId || '').trim();
    if (!nextId)
        return;
    if (nextId === String(currentOrgId || '') && !(store && store.multiOrgView))
        return;
    const quiet = !!(opts && opts.quiet);
    const orgs = await listOrganisationsForUser();
    const match = orgs.find(o => o.id === nextId);
    if (!match) {
        toast('That organisation is not available', 'x');
        return;
    }
    try {
        if (!quiet)
            toast('Switching to ' + match.name + '…', 'loader');
        await loadOrganisationWorkspace(nextId, match.name);
        if (!quiet) {
            if (typeof isDevHardwireMode === 'function' && isDevHardwireMode())
                sheetAccount();
            else
                sheetOrganisation();
        }
        toast('Showing ' + match.name, 'check');
    }
    catch (e) {
        console.error('switchOrganisation', e);
        toast('Could not switch organisation', 'x');
    }
}
/* Survives store replacement when a show opens one organisation for editing. */
let dashboardViewRestore = null;
let showEditGeneration = 0;
function snapshotMergedLists() {
    if (!store)
        return null;
    return {
        viewOrgIds: (store.viewOrgIds || []).slice(),
        names: Object.assign({}, store._orgNames || {}),
        organisationId: store.organisationId,
        settings: store.settings,
        events: (store.events || []).slice(),
        trips: (store.trips || []).slice(),
        ideas: (store.ideas || []).slice(),
        notes: (store.notes || []).slice(),
        noteFolders: (store.noteFolders || []).slice(),
        contacts: (store.contacts || []).slice(),
        invoices: (store.invoices || []).slice(),
        itineraries: (store.itineraries || []).slice(),
        artists: (store.artists || []).slice()
    };
}
function paintMergedSnapshot(snap) {
    if (!store || !snap)
        return;
    if (typeof hasPendingDirtySync === 'function' && hasPendingDirtySync())
        return false;
    const ids = snap.viewOrgIds || [];
    store.multiOrgView = true;
    store.viewOrgIds = ids.slice();
    store._orgNames = Object.assign({}, snap.names || {});
    store.organisationId = snap.organisationId;
    store.organisationName = ids.length + ' organisations';
    store.settings = snap.settings || store.settings;
    store.events = snap.events || [];
    store.trips = snap.trips || [];
    store.ideas = snap.ideas || [];
    store.notes = snap.notes || [];
    store.noteFolders = snap.noteFolders || [];
    store.contacts = snap.contacts || [];
    store.invoices = snap.invoices || [];
    store.itineraries = snap.itineraries || [];
    store.artists = snap.artists || [];
    store.v2 = null;
    store._forceFullSync = false;
    store._seq = (store._seq || 0) + 1;
    if (typeof clearDirty === 'function')
        clearDirty();
    if (typeof syncDirty !== 'undefined')
        syncDirty = false;
    if (typeof startRealtimeMulti === 'function')
        startRealtimeMulti(ids.slice());
    if (typeof notifyStore === 'function')
        notifyStore();
}
function stitchShowIntoSnapshot(snap, showId) {
    if (!snap || !showId || !store)
        return;
    const live = (store.events || []).find(e => e && e.id === showId);
    if (!live)
        return;
    const idx = (snap.events || []).findIndex(e => e && e.id === showId);
    if (idx < 0)
        return;
    const prev = snap.events[idx];
    snap.events = snap.events.slice();
    snap.events[idx] = Object.assign({}, live, {
        organisationId: prev.organisationId,
        organisationName: prev.organisationName
    });
}
let dashboardOrgQueued = null;
let dashboardOrgPump = null;
async function applyDashboardOrganisations(ids) {
    dashboardOrgQueued = Array.isArray(ids) ? ids.slice() : ids;
    if (!dashboardOrgPump)
        dashboardOrgPump = pumpDashboardOrganisations();
    const run = dashboardOrgPump;
    await run;
    if (dashboardOrgQueued)
        return applyDashboardOrganisations(dashboardOrgQueued);
}
async function pumpDashboardOrganisations() {
    try {
        while (dashboardOrgQueued) {
            const batch = dashboardOrgQueued;
            dashboardOrgQueued = null;
            await runDashboardOrganisations(batch);
        }
    }
    finally {
        dashboardOrgPump = null;
    }
}
async function runDashboardOrganisations(ids) {
    await ensureWorkspaceSaved();
    dashboardViewRestore = null;
    showEditGeneration++;
    if (store && store._dashboardViewRestore)
        delete store._dashboardViewRestore;
    const orgs = await listOrganisationsForUser();
    const names = {};
    orgs.forEach(o => { names[o.id] = o.name; });
    const next = [];
    (Array.isArray(ids) ? ids : []).forEach(id => {
        const key = String(id || '').trim();
        if (names[key] && !next.includes(key))
            next.push(key);
    });
    if (!next.length)
        return;
    const wasMulti = !!(store && store.multiOrgView);
    const currentView = (store && store.viewOrgIds) || [];
    const same = currentView.length === next.length && next.every(id => currentView.includes(id));
    if (same && (next.length > 1 ? wasMulti : !wasMulti))
        return;
    if (next.length === 1) {
        const only = next[0];
        if (String(currentOrgId || '') === only && !wasMulti) {
            if (store)
                store.viewOrgIds = next.slice();
            return;
        }
        if (String(currentOrgId || '') === only && wasMulti) {
            await loadFromSupabase(only);
            if (store) {
                store.viewOrgIds = next.slice();
                store.multiOrgView = false;
                store.organisationName = names[only] || store.organisationName;
            }
            if (typeof startRealtime === 'function')
                startRealtime(only);
            if (typeof notifyStore === 'function')
                notifyStore();
            if (typeof renderView === 'function')
                renderView();
            return;
        }
        await switchOrganisation(only, { quiet: true });
        if (store) {
            store.viewOrgIds = next.slice();
            store.multiOrgView = false;
        }
        return;
    }
    await loadMergedOrganisations(next, names);
}
function queueShowEditWorkspace(showId) {
    void prepareShowEditWorkspace(showId).catch(e => toast(e.message || 'Could not open this organisation.', 'x'));
}
async function prepareShowEditWorkspace(showId) {
    const sid = String(showId || '').trim();
    if (!sid || !store)
        return;
    if (dashboardViewRestore && dashboardViewRestore.showId === sid)
        return;
    if (!store.multiOrgView)
        return;
    const ev = typeof sel !== 'undefined' && sel.event ? sel.event(sid) : null;
    const orgId = String((ev && ev.organisationId) || store.organisationId || currentOrgId || '').trim();
    if (!orgId)
        return;
    const gen = ++showEditGeneration;
    const savedView = (store.viewOrgIds || []).slice();
    const showBefore = ev ? JSON.stringify(ev) : '';
    const snap = snapshotMergedLists();
    dashboardViewRestore = {
        viewOrgIds: savedView.length ? savedView : [orgId],
        multi: true,
        showId: sid,
        names: Object.assign({}, store._orgNames || {}),
        snap
    };
    const orgName = (ev && ev.organisationName) || (store._orgNames && store._orgNames[orgId]) || '';
    quietOrgLoad = true;
    try {
        await loadOrganisationWorkspace(orgId, orgName, { quiet: true });
    }
    finally {
        quietOrgLoad = false;
    }
    if (gen !== showEditGeneration) {
        stitchShowIntoSnapshot(snap, sid);
        paintMergedSnapshot(snap);
        return;
    }
    const loaded = store && (store.events || []).find(e => e && e.id === sid);
    const remembered = snap && (snap.events || []).find(e => e && e.id === sid);
    if (loaded && remembered && showBefore && JSON.stringify(remembered) !== showBefore) {
        Object.assign(loaded, remembered, {
            organisationId: loaded.organisationId || remembered.organisationId,
            organisationName: remembered.organisationName
        });
        if (typeof markDirty === 'function')
            markDirty('shows', sid);
        if (typeof flushDirtyNow === 'function')
            flushDirtyNow();
    }
    if (store && dashboardViewRestore) {
        store.viewOrgIds = dashboardViewRestore.viewOrgIds.slice();
        store.multiOrgView = false;
        store._seq = (store._seq || 0) + 1;
        if (typeof notifyStore === 'function')
            notifyStore();
    }
}
async function restoreDashboardViewIfNeeded() {
    const pending = dashboardViewRestore;
    if (!pending || !pending.multi)
        return;
    try {
        await ensureWorkspaceSaved();
    }
    catch (e) {
        toast(e.message || 'Your edits are still waiting to save.', 'x');
        return;
    }
    if (dashboardViewRestore !== pending)
        return;
    const ids = (pending.viewOrgIds || []).slice();
    const names = pending.names || (store && store._orgNames) || {};
    const snap = pending.snap;
    showEditGeneration++;
    dashboardViewRestore = null;
    if (snap && ids.length > 1) {
        stitchShowIntoSnapshot(snap, pending.showId);
        paintMergedSnapshot(snap);
        if (typeof reloadMergedOrganisationsQuiet === 'function') {
            void reloadMergedOrganisationsQuiet(ids, names);
        }
        return;
    }
    if (ids.length > 1)
        void loadMergedOrganisations(ids, names);
}
function sheetAccount() {
    if (!isSupabaseConfigured()) {
        openSheetReact('Account', 'auth.account', { mode: 'unconfigured', message: 'Cloud sync is not configured. Copy js/config.example.js to js/config.js and add your Supabase credentials.' });
        return;
    }
    if (isDevHardwireMode()) {
        const orgs = typeof getHardcodedOrgs === 'function' ? getHardcodedOrgs() : [];
        const fallback = typeof getDefaultHardcodedOrg === 'function' ? getDefaultHardcodedOrg() : orgs[0];
        const orgId = currentOrgId || (store && store.organisationId) || (fallback && fallback.id) || '';
        const orgName = (store && store.organisationName)
            || (typeof getHardcodedOrgName === 'function' ? getHardcodedOrgName(orgId) : '')
            || '';
        openSheetReact('Organisation', 'auth.account', {
            mode: 'orgSwitch',
            orgId,
            orgName,
            orgs,
            statusLabel: syncStatusLabel()
        });
        return;
    }
    if (!isAuthRequired() && !authUser) {
        if (isSyncEnabled()) {
            const emailVal = getAllowedEmail() || '';
            openSheetReact('Account & sync', 'auth.account', {
                mode: 'signin',
                allowedEmail: emailVal,
                singleAccount: isSingleAccountMode(),
                message: isSingleAccountMode()
                    ? `This app syncs to one account only${emailVal ? ` (${emailVal})` : ''}. Sign in to load and save tour data.`
                    : 'Sign in with your email, then pick an organisation.'
            });
            return;
        }
        openSheetReact('Account', 'auth.account', { mode: 'disabled' });
        return;
    }
    const email = authUser?.email || 'Not signed in';
    const orgId = currentOrgId || (store && store.organisationId) || null;
    const cachedName = (store && store.organisationName) || '';
    const openSignedIn = (orgName, orgs) => {
        openSheetReact('Account & sync', 'auth.account', {
            mode: 'signedIn',
            email,
            orgName: orgName || '',
            orgId: orgId || '',
            orgs: orgs || [],
            statusLabel: syncStatusLabel(),
            singleAccount: isSingleAccountMode()
        });
    };
    openSignedIn(cachedName, []);
    Promise.all([
        cachedName || !orgId ? Promise.resolve(cachedName) : fetchOrganisationName(orgId),
        listOrganisationsForUser()
    ]).then(([name, orgs]) => {
        if (name && store)
            store.organisationName = name;
        openSignedIn(name || cachedName, orgs);
    }).catch(() => { });
}
