/* Appearance: dark (default), light, or match system.
   Durable copy is user_preferences.appearance_mode. localStorage is only
   a cache so the first paint is not wrong before cloud data arrives. */
const THEME_PREF_KEY = 'operate.appearance';
function getOperateThemePreference() {
    try {
        const raw = localStorage.getItem(THEME_PREF_KEY);
        if (raw === 'light' || raw === 'dark' || raw === 'system')
            return raw;
    }
    catch (_) { /* private mode */ }
    return 'dark';
}
function resolveOperateTheme(pref) {
    const p = pref || getOperateThemePreference();
    if (p === 'light')
        return 'light';
    if (p === 'dark')
        return 'dark';
    try {
        if (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches) {
            return 'light';
        }
    }
    catch (_) { }
    return 'dark';
}
const THEME_CROSSFADE_MS = 520;
function prefersReducedMotion() {
    try {
        return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    catch (_) {
        return false;
    }
}
function applyOperateTheme(pref) {
    if (typeof document === 'undefined')
        return;
    const resolved = resolveOperateTheme(pref);
    const root = document.documentElement;
    const meta = document.querySelector('meta[name="theme-color"]');
    const apply = () => {
        root.setAttribute('data-theme', resolved);
        root.style.colorScheme = resolved;
        if (meta)
            meta.setAttribute('content', resolved === 'light' ? '#F7F7FA' : '#0a0a0c');
    };
    const reduced = prefersReducedMotion();
    const doc = document;
    /* A hidden tab cannot animate: the browser aborts the transition, so just apply the theme. */
    if (!reduced && !document.hidden && typeof doc.startViewTransition === 'function') {
        try {
            const transition = doc.startViewTransition(apply);
            // An aborted transition rejects these promises; the theme is still applied.
            const ignore = () => { };
            transition?.ready?.catch(ignore);
            transition?.finished?.catch(ignore);
            transition?.updateCallbackDone?.catch(ignore);
        }
        catch (e) {
            apply();
        }
        return;
    }
    if (!reduced) {
        root.classList.add('theme-crossfade');
        apply();
        window.setTimeout(() => root.classList.remove('theme-crossfade'), THEME_CROSSFADE_MS);
        return;
    }
    apply();
}
/* Set when the user picks a theme this session, so a cloud reload cannot
   put the old value back over a tap that happened mid-fetch. */
let appearanceChosenThisSession = null;
function appearanceModeOrNull(value) {
    return value === 'dark' || value === 'light' || value === 'system' ? value : null;
}
function writeAppearanceOnStore(pref) {
    if (typeof store === 'undefined' || !store)
        return;
    if (store.settings)
        store.settings.appearance = pref;
    if (!store.v2)
        return;
    if (!store.v2.user_preferences || typeof store.v2.user_preferences !== 'object') {
        store.v2.user_preferences = {};
    }
    store.v2.user_preferences.appearance_mode = pref;
}
function setOperateThemePreference(pref) {
    if (pref !== 'dark' && pref !== 'light' && pref !== 'system')
        return;
    appearanceChosenThisSession = pref;
    try {
        localStorage.setItem(THEME_PREF_KEY, pref);
    }
    catch (_) { }
    applyOperateTheme(pref);
    writeAppearanceOnStore(pref);
    if (typeof persist === 'function')
        persist('user_preferences');
    else if (typeof notifyStore === 'function')
        notifyStore();
}
/* After a cloud load: use the saved column when it exists. If the column is
   still empty, upload this device's current choice once. */
function adoptAppearanceFromCloud(opts) {
    if (typeof store === 'undefined' || !store)
        return;
    const chosen = appearanceChosenThisSession;
    if (chosen) {
        writeAppearanceOnStore(chosen);
        applyOperateTheme(chosen);
        if (typeof markDirty === 'function') {
            markDirty('user_preferences', '*');
            if (typeof queueSync === 'function')
                queueSync();
        }
        return;
    }
    const cloud = appearanceModeOrNull(store.v2 && store.v2.user_preferences && store.v2.user_preferences.appearance_mode)
        || appearanceModeOrNull(store.settings && store.settings.appearance);
    if (cloud) {
        try {
            localStorage.setItem(THEME_PREF_KEY, cloud);
        }
        catch (_) { }
        writeAppearanceOnStore(cloud);
        applyOperateTheme(cloud);
        if (typeof notifyStore === 'function')
            notifyStore();
        return;
    }
    const local = getOperateThemePreference();
    writeAppearanceOnStore(local);
    applyOperateTheme(local);
    if (opts && opts.uploadIfMissing && typeof markDirty === 'function') {
        markDirty('user_preferences', '*');
        if (typeof queueSync === 'function')
            queueSync();
    }
}
function operateThemeLabel(pref) {
    const p = pref || getOperateThemePreference();
    if (p === 'light')
        return 'Light';
    if (p === 'dark')
        return 'Dark';
    return 'System';
}
let themeMedia = null;
function bindOperateThemeMedia() {
    if (themeMedia || typeof matchMedia !== 'function')
        return;
    themeMedia = matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
        if (getOperateThemePreference() === 'system')
            applyOperateTheme('system');
    };
    try {
        if (typeof themeMedia.addEventListener === 'function') {
            themeMedia.addEventListener('change', onChange);
        }
        else if (typeof themeMedia.addListener === 'function') {
            themeMedia.addListener(onChange);
        }
    }
    catch (_) { }
}
applyOperateTheme();
bindOperateThemeMedia();
window.getOperateThemePreference = getOperateThemePreference;
window.setOperateThemePreference = setOperateThemePreference;
window.applyOperateTheme = applyOperateTheme;
window.resolveOperateTheme = resolveOperateTheme;
window.operateThemeLabel = operateThemeLabel;
window.adoptAppearanceFromCloud = adoptAppearanceFromCloud;
