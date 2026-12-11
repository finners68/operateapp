/* Email and password authentication for Supabase sync. */
let authUser = null;
Object.defineProperty(window, 'authUser', {
    get() { return authUser; },
    set(v) { authUser = v; },
    configurable: true
});
let authBootDone = false;
function authRequired() {
    return isAuthRequired() && !authUser;
}
function showAuthSheet() {
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.mountShell === 'function') {
        OperateReact.mountShell();
    }
    const allowed = typeof getAllowedEmail === 'function' ? getAllowedEmail() : '';
    if (typeof OperateReact !== 'undefined' && OperateReact && typeof OperateReact.chromeShowAuth === 'function'
        && typeof OperateReact.isShellMounted === 'function' && OperateReact.isShellMounted()) {
        OperateReact.chromeShowAuth({
            email: allowed || '',
            emailReadOnly: !!allowed,
            msg: '',
            msgKind: '',
            mode: new URLSearchParams(location.search).has('recover') ? 'update' : 'signin',
        });
        return;
    }
    prefillAuthEmail();
    const el = document.getElementById('authSheet');
    if (el)
        el.classList.add('on');
    document.getElementById('app')?.classList.add('auth-locked');
}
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
function authRedirectUrl(recovery = false) {
    const url = new URL(location.pathname, location.origin);
    const invite = new URLSearchParams(location.search).get('invite');
    if (invite && !recovery)
        url.searchParams.set('invite', invite);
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
async function devHardwireBoot() {
    hideAuthSheet();
    authUser = null;
    if (typeof ensureDevHardwireAnonSession === 'function') {
        await ensureDevHardwireAnonSession();
    }
    try {
        await bootstrapRemoteData();
        startRealtime(currentOrgId);
        syncSetStatus('synced');
        syncMarkLastSync();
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
    const sb = getSupabase();
    const action = input.action;
    const { data, error } = await sb.rpc('complete_account_setup', {
        p_name: String(input.name || '').trim(),
        p_action: action,
        p_organisation_name: String(input.organisation || '').trim(),
        p_account_type: input.accountType || 'dj',
        p_airport: String(input.airport || '').toUpperCase(),
        p_currency: String(input.currency || '').toUpperCase(),
        p_invite_token: action === 'join' ? String(input.code || '').trim() : null
    });
    if (error)
        throw new Error(error.message || 'Could not complete setup.');
    setStoredOrgId(data);
    await onSignedIn(authUser);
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
    if (typeof OperateReact?.chromeSetAuthLoading === 'function')
        OperateReact.chromeSetAuthLoading(true);
    try {
        // Accept an invite link (?invite=token) before loading data so the joined
        // org is picked up. Never let this break sign-in.
        try {
            const inviteToken = new URLSearchParams(location.search).get('invite');
            if (inviteToken) {
                await acceptInvite(inviteToken);
                history.replaceState({}, '', location.pathname);
            }
        }
        catch (e) { }
        const membership = await getSupabase().from('organisation_members').select('organisation_id')
            .eq('user_id', user.id).limit(1);
        if (membership.error)
            throw membership.error;
        if (!membership.data?.length) {
            OperateReact?.chromeShowAuth?.({ mode: 'setup', msg: '' });
            return;
        }
        await bootstrapRemoteData();
        startRealtime(currentOrgId);
        syncSetStatus('synced');
        syncMarkLastSync();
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
        if (!sessionRestored) {
            const welcome = () => {
                const name = String(store?.settings?.artistName || '').trim();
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
    }
    catch (e) {
        console.error('bootstrap', e);
        if (e.message === 'not_linked_to_dev_org')
            toast('Not linked to dev org — run seed SQL', 'x');
        else if (e.message === 'wrong_user')
            toast(wrongUserMessage(), 'x');
        else
            toast('Could not load cloud data', 'x');
        setAuthMsg('Could not load your account. Please try again.', true);
        authUser = null;
        bootApp();
    }
    finally {
        if (typeof OperateReact?.chromeSetAuthLoading === 'function')
            OperateReact.chromeSetAuthLoading(false);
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
    const { data, error } = await sb.rpc(V2_RPC.acceptInvite, { p_invite_token: token });
    if (error) {
        const msg = error.message || '';
        toast(msg.includes('different email') ? 'That invite is for a different email' : 'Invite invalid or already used', 'x');
        return null;
    }
    setStoredOrgId(data);
    if (typeof noteOrgChoicePersisted === 'function')
        noteOrgChoicePersisted(data);
    toast('Joined the tour', 'check');
    return data;
}
async function createInvite(email, role) {
    const sb = getSupabase();
    if (!sb || !currentOrgId) {
        toast('Sign in first', 'x');
        return null;
    }
    const { data, error } = await sb.from(V2_TABLES.invites)
        .insert({
        organisation_id: currentOrgId,
        email_address: (email || '').trim().toLowerCase(),
        invited_role: role === 'manager' ? 'manager' : 'crew',
        created_by_user_id: authUser?.id
    })
        .select('invite_token').single();
    if (error) {
        toast('Could not create invite (owner/manager only)', 'x');
        return null;
    }
    return location.origin + location.pathname + '?invite=' + data.invite_token;
}
function sheetInviteCrew() {
    openSheetReact('Invite crew', 'auth.invite', {});
}
function confirmDeleteCloudData() {
    confirmSheet('Delete all cloud data?', 'Organisation deletion is not yet available in the V2 schema. Sign out to stop syncing, or contact support to remove cloud data.', 'OK', () => { }, false);
}
async function doCreateInvite() {
    const email = val('inv-email');
    if (!email) {
        toast('Enter an email', 'x');
        return;
    }
    const role = getSeg('inv-role') || 'crew';
    const link = await createInvite(email, role);
    if (!link)
        return;
    const out = document.getElementById('inv-out');
    if (out)
        out.innerHTML = `<div class="hint" style="text-align:left;padding:0 2px 8px">Send this link to ${esc(email)} — they sign in with this email to join:</div>
    <div class="card" style="word-break:break-all;font-size:12.5px;color:var(--text-2);padding:12px">${esc(link)}</div>
    <button class="btn secondary" style="margin-top:10px" onclick="copyText('${jsAttr(link)}');toast('Link copied','check')">${ICON.copy(16)} Copy link</button>`;
}
function clearSignedInView() {
    const wasSignedIn = !!authUser;
    authUser = null;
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
async function signOut() {
    const sb = getSupabase();
    if (sb) {
        const { error } = await sb.auth.signOut({ scope: 'local' });
        if (error) {
            toast('Could not sign out. Try again.', 'x');
            return;
        }
    }
    clearSignedInView();
    toast('Signed out', 'check');
}
async function authBoot() {
    if (authBootDone)
        return;
    authBootDone = true;
    const sb = getSupabase();
    if (sb && /^#(?:access_token=|error=)/.test(location.hash))
        await sb.auth.getSession();
    if (!sb) {
        bootApp();
        return;
    }
    if (isDevHardwireMode()) {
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
            await onSignedIn(user, { sessionRestored });
        }
        finally {
            openingUser = null;
        }
    };
    sb.auth.onAuthStateChange((event, currentSession) => {
        // Let Supabase release its session lock before making further auth calls.
        setTimeout(async () => {
            if (event === 'SIGNED_OUT') {
                clearSignedInView();
                return;
            }
            if (event === 'INITIAL_SESSION') {
                authGateResolved = true;
                if (recoveryMode()) {
                    showAuthSheet();
                    return;
                }
                const user = currentSession?.user;
                if (user)
                    await tryOpenSignedIn(user, true);
                else if (isAuthRequired())
                    showAuthSheet();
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
    bootApp();
    const { data: { session } } = await sb.auth.getSession();
    if (!authGateResolved) {
        authGateResolved = true;
        if (recoveryMode())
            showAuthSheet();
        else if (session?.user)
            await tryOpenSignedIn(session.user, true);
        else if (isAuthRequired())
            showAuthSheet();
    }
}
async function listOrganisationsForUser() {
    if (typeof isDevHardwireMode === 'function' && isDevHardwireMode()
        && typeof getHardcodedOrgs === 'function') {
        return getHardcodedOrgs();
    }
    const sb = getSupabase();
    const user = authUser || (typeof getAuthUser === 'function' ? await getAuthUser() : null);
    if (!sb || !user)
        return [];
    const { data, error } = await sb.from(V2_TABLES.members)
        .select('organisation_id, organisations(organisation_name)')
        .eq('user_id', user.id);
    if (error || !data)
        return [];
    return data.map(row => ({
        id: row.organisation_id,
        name: (row.organisations && row.organisations.organisation_name) || 'Organisation'
    })).filter(o => o.id).sort((a, b) => a.name.localeCompare(b.name));
}
async function switchOrganisation(orgId) {
    const nextId = String(orgId || '').trim();
    if (!nextId)
        return;
    if (nextId === String(currentOrgId || ''))
        return;
    const orgs = await listOrganisationsForUser();
    const match = orgs.find(o => o.id === nextId);
    if (!match) {
        toast('That organisation is not available', 'x');
        return;
    }
    try {
        if (typeof flushDirtyNow === 'function' && typeof syncActive === 'function' && syncActive()) {
            await flushDirtyNow();
        }
    }
    catch (e) {
        console.warn('flush before org switch', e);
    }
    if (typeof syncTeardown === 'function')
        syncTeardown();
    /* Drop any leftover dirty from the previous org before loading the next. */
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
        toast('Switching to ' + match.name + '…');
        await loadFromSupabase(nextId);
        if (store)
            store.organisationName = match.name;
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
        if (typeof renderView === 'function')
            renderView();
        sheetAccount();
        toast('Showing ' + match.name, 'check');
    }
    catch (e) {
        console.error('switchOrganisation', e);
        toast('Could not switch organisation', 'x');
    }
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
