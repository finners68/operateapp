# Production setup after the security fixes

The security, invoice and personal setup migrations have been applied to `operate-dev`.
The `automation`, `scan-itinerary` and `send-invite` functions are deployed with JWT verification enabled.
The frontend changes need the normal app deployment; building locally does not update Netlify.

## Priority data-durability release

On 29 December 2026, after explicit approval, this task applied the checked-save and safe hotel-room upgrades to `operate-dev` (`tudcrrkhlkhxnoisvzpk`). The recorded hosted migrations are `20261229184149_atomic_workspace_saves_and_access` and `20261229184154_hotel_booking_room_notes_and_safe_upgrade`. Their source SQL is in the local `20261229173552` and `20261229180000` migration files respectively. The save endpoint is available, anonymous execution is denied, receipt RLS is enabled, and the hotel room-notes column exists. No other hosted project was changed.

Follow the [V2 migration instructions](README.md) for other environments. Compare hosted migration history with the generated plan and back up the target database first; source filenames and historical hosted versions differ. Apply missing prerequisites before deploying the frontend. Keep existing clients out of write workflows during the staged rollout: older clients can still call legacy write APIs without revision checks. Frontend publishing is separate from these approved database updates.

Checked saves now commit related rows together, validate original revisions under locks, and replay a request receipt after a lost response. A revision conflict retains pending device edits and offers explicit local/cloud choices. Choosing cloud keeps a device recovery copy until local account data is cleared; it is not a remote backup or a substitute for exporting important unsynced work.

Before production, verify in staging with two signed-in devices: conflicting edits preserve both copies; an upload failure leaves edits pending; a crew checklist/custom step saves without a show rewrite; switching users/organisations exposes no prior venue cache; removing attachments, passengers and accommodation survives reload. Confirm Realtime publication membership and import-job read policies. Browser service-worker updates and existing offline clients need a coordinated release.

Venue workspaces are still device-local. Their new keys isolate the authenticated user and organisation; they do not add cloud backup or real artist/venue sharing. The unscoped `operate_venue_v1` payload is retained untouched for manual ownership review and recovery, and is never assigned to the next signed-in account automatically.

## Make webhooks

The old webhook addresses were public. Delete or disable those old webhooks in Make after replacing them.
A server proxy cannot revoke an old Make address by itself.

For each replacement custom webhook, enable **API Key authentication** in Make.
Use a strong secret shared by these Operate webhooks and store that value as `MAKE_WEBHOOK_API_KEY`
in Supabase **Edge Functions → Secrets**. Make validates the `x-make-apikey` header sent by the proxy.
See [Make's webhook authentication instructions](https://apps.make.com/gateway).

Add the replacement addresses as Supabase Edge Function secrets:

| Secret | Scenario |
| --- | --- |
| `MAKE_ITINERARY_WEBHOOK_URL` | New show: basic scan |
| `MAKE_ITINERARY_EXISTING_WEBHOOK_URL` | Existing show scan |
| `MAKE_ITINERARY_DECISION_WEBHOOK_URL` | New show decision |
| `MAKE_ITINERARY_EXISTING_DECISION_WEBHOOK_URL` | Existing show decision |
| `MAKE_CALENDAR_WEBHOOK_URL` | Calendar screenshots |

The app no longer uses a separate full-scan webhook. For a new show, creating the show is the
confirmation: the app sends the decision (with the new show's id) to the decision webhook, and the
backend applies the stored scan, marking the `pending_show_imports` row `applied` (or `failed`).
Closing or discarding the review sends a cancellation instead. `MAKE_ITINERARY_FULL_WEBHOOK_URL`
is not needed.

Only HTTPS Make webhook URLs are accepted. Keep secrets out of `js/config.js`, frontend source, and chat.
The proxy refuses requests until both its address and `MAKE_WEBHOOK_API_KEY` are configured.
It checks the signed-in user, organisation membership, show ownership, a daily usage cap and request size.
Make accepts at most 5 MB per webhook request, so uploads must fit that limit.

## Organisation invitation emails

No sending provider was configured when these changes were made.
Create a Resend account, verify a sending domain, then add these Supabase Edge Function secrets:

- `RESEND_API_KEY`: the Resend sending key.
- `INVITE_FROM_EMAIL`: a verified sender, e.g. `Operate <invites@your-domain.example>`.
- `APP_URL`: the HTTPS base address of the deployed Operate app.

The endpoint only sends existing, unexpired invitations for organisations managed by the caller.
Recipients, codes and organisation names come from the database; clients cannot supply arbitrary email content.
Until configured, the app explains that automatic sending is unavailable. Copy link/code and **Draft in my email app** remain available.
This provider is for organisation invites. Supabase Auth signup verification and password-reset emails use Supabase Auth's own SMTP settings.

## Verification

`npm run ci` checks the generated engine, TypeScript, application regressions and production React build.

Database regressions use the pinned development dependency `@electric-sql/pglite` and must not run against a live project:

```sh
npm run test:db
```

The runner shares the fresh-install SQL plan, supplies minimal local Auth/Storage shims, and tests invoice numbering, retries, rollback, deletion, payment state, tenant/role restrictions, setup and rate caps. SQL fixtures are rolled back. Application regressions also exercise the production sync planner against isolated PostgreSQL, and test migration reruns, legacy hotel recovery, IndexedDB failures and venue account isolation. No test sends emails or webhooks.

Remaining limits: independent-session lock races, Supabase infrastructure behaviour and deployment history need staging checks. Travel inputs with explicit UTC offsets retain their instant; time-only values still use the existing naive-time convention and need a separately reviewed IANA timezone migration. Removed file links retain potentially shared file objects; safe orphan cleanup is a separate maintenance task.
