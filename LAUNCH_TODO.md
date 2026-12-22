# Operate — launch checklist (do later)

Plain list of work to do before (or just after) a real public launch. Tick items off as you go.  
**Not for day-to-day feature work** — only launch, hosting, keys, and polish.

For detailed Supabase / Netlify steps, also read:

- [`supabase/NETLIFY.md`](supabase/NETLIFY.md)
- [`supabase/PRODUCTION_SETUP.md`](supabase/PRODUCTION_SETUP.md)
- [`supabase/SETUP_WALKTHROUGH.md`](supabase/SETUP_WALKTHROUGH.md)

---

## 1. Must-have before real users

### Sign-in and organisations

- [ ] Turn on **real login** for production: Netlify build sets `REQUIRE_AUTH: true` (see [`scripts/generate-config.mjs`](scripts/generate-config.mjs)); users should not rely on hardcoded **FIN / JAKE** dev orgs ([`js/config.example.js`](js/config.example.js)).
- [ ] Configure Supabase **Site URL** and **Redirect URLs** for the live app domain ([`supabase/NETLIFY.md`](supabase/NETLIFY.md)).
- [ ] Decide production org model: single org per deploy (`OPERATE_ORG_ID`) vs full multi-org membership — and remove or disable **dev hardwire** (`OPERATE_DEV_MODE`) on the public site.
- [ ] Smoke-test: sign up / magic link, invite teammate, switch org (if used), sync on two devices.

### Cloud sync and database

- [ ] Production Supabase project with V2 migrations applied (not only `operate-dev`).
- [ ] Netlify env: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SYNC_ENABLED=true` (anon key only — never `service_role` in the browser).
- [ ] Deploy edge functions with JWT verification: at least `scan-itinerary`, automation / Make proxy functions referenced in [`supabase/PRODUCTION_SETUP.md`](supabase/PRODUCTION_SETUP.md).
- [ ] Run `npm run ci` before each release.

### Google address search (Add show)

The **Add show** sheet uses Google Places when a key is present ([`src/components/google-places.ts`](src/components/google-places.ts)). Without it, address is manual typing only.

- [ ] Create a **Google Cloud** project (or use an existing one).
- [ ] Enable APIs: **Maps JavaScript API** and **Places API** (Places is required for autocomplete).
- [ ] Create an API key; restrict it:
  - **Application**: HTTP referrers — your production URL(s), e.g. `https://your-app.netlify.app/*`, plus local dev (`http://localhost:*` if you test locally).
  - **API restrictions**: limit to Maps JavaScript API + Places API.
- [ ] Add billing on the GCP project and set a budget alert (Places usage is metered).
- [ ] Add the key to **`js/config.js`** locally:

  ```javascript
  GOOGLE_MAPS_API_KEY: 'your-key-here',
  ```

- [ ] **Production deploy:** `generate-config.mjs` does not inject this key yet — extend the build to pass e.g. `GOOGLE_MAPS_API_KEY` from Netlify env into `window.OPERATE_CONFIG`, or document a safe manual step if keys must stay out of the repo.
- [ ] Test on phone: open Add show → type address → pick a suggestion → save → open show / maps and confirm city & country saved correctly.
- [ ] (Follow-up) Apply the same **basic / advanced + Google address** pattern to **itinerary review** ([`src/sheets/itinerary/ItinerarySheets.tsx`](src/sheets/itinerary/ItinerarySheets.tsx)) — still the old full form today.

### Itinerary & AI scan

- [ ] Set Supabase secret `OPENAI_API_KEY` for `scan-itinerary` ([`supabase/functions/README.md`](supabase/functions/README.md)).
- [ ] Configure **Make** webhooks + `MAKE_WEBHOOK_API_KEY` per [`supabase/PRODUCTION_SETUP.md`](supabase/PRODUCTION_SETUP.md); retire old public webhook URLs.
- [ ] End-to-end test: upload itinerary → review fields → create show → data appears on calendar and syncs.

### Invitations

- [ ] Configure **Resend** (or change provider): `RESEND_API_KEY`, `INVITE_FROM_EMAIL`, `APP_URL` in Supabase secrets — until then, invites rely on copy-link / draft email ([`supabase/PRODUCTION_SETUP.md`](supabase/PRODUCTION_SETUP.md)).

### Flight tracking (if you ship it at launch)

- [ ] Set `FLIGHT_API_KEY` for `flight-status` edge function ([`supabase/functions/README.md`](supabase/functions/README.md)).

---

## 2. Product polish before launch

- [ ] Remove or hide the floating **theme test toggle** (`#theme-test-toggle` in [`index.html`](index.html)) on production — it is a dev convenience, not for end users.
- [ ] Confirm **light and dark** themes across main flows (Add show, show detail, sheets, calendar) per [`DESIGN.md`](DESIGN.md).
- [ ] PWA: check [`manifest.json`](manifest.json) name, icons, and “Add to Home Screen” on iOS/Android.
- [ ] Error copy when offline / sync fails — quick pass so messages are understandable on the road.
- [ ] **Delete organisation / all cloud data** — UI still says full org deletion is not available in V2 ([`src/engine/auth.ts`](src/engine/auth.ts)); decide support process or implement before promising it in Settings.

---

## 3. Optional at launch (can ship later)

- [ ] Home screen **To-dos** widget — marked “optional at launch” in [`src/engine/home-widgets.ts`](src/engine/home-widgets.ts).
- [ ] Require picking a **Google Places** result before saving a show (stricter data quality; more friction).
- [ ] Store **lat/lng** or `place_id` on shows for maps — not persisted today; only address text fields are saved.
- [ ] Live **FX rates** — app defaults to manual / cached rates ([`src/engine/currency.ts`](src/engine/currency.ts)).
- [ ] Organisation deletion and advanced account cleanup in the V2 schema.

---

## 4. Release routine (each production deploy)

1. Run `npm run ci` locally (or in CI).
2. Merge to the branch Netlify builds from.
3. Confirm Netlify env vars and Supabase secrets unchanged or intentionally updated.
4. After deploy: hard refresh or new PWA session; spot-check Add show, one synced edit, and sign-in.
5. Watch Supabase logs and (once enabled) Google Cloud billing for Places for the first week.

---

## 5. Quick reference — secrets & config

| What | Where | Used for |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Netlify → generated `js/config.js` | App sync & auth |
| `SYNC_ENABLED` | Netlify env | Turn cloud sync on |
| `OPERATE_ORG_ID`, `OPERATE_DEV_MODE`, etc. | Netlify env | Dev / single-org modes only |
| `GOOGLE_MAPS_API_KEY` | `js/config.js` (+ Netlify later) | Venue address search in Add show |
| `OPENAI_API_KEY` | Supabase function secrets | Itinerary scan |
| `MAKE_*_WEBHOOK_URL`, `MAKE_WEBHOOK_API_KEY` | Supabase function secrets | Itinerary / calendar automation |
| `RESEND_API_KEY`, `INVITE_FROM_EMAIL`, `APP_URL` | Supabase function secrets | Invite emails |
| `FLIGHT_API_KEY` | Supabase function secrets | Live flight status |

---

*Last updated: December 2025 — add rows here as new launch blockers appear.*