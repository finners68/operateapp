# Operate — Supabase V2 setup

The current app uses the relational V2 schema, authenticated organisation membership and private `operate-documents-v2` storage. Historical V1 and anonymous development migrations are retained for reference; they are not a production install sequence.

## Fresh Supabase projects

Generate the reviewed V2 installation SQL without connecting to a database:

```sh
node scripts/v2-migration-plan.mjs --list
node scripts/v2-migration-plan.mjs --sql > /tmp/operate-fresh-v2.sql
```

Review that output, then run it only against a fresh Supabase project with its standard Auth and Storage schemas. It includes the V2 baseline and ordered upgrades. It excludes V1 migrations `001`–`003`, development seeds/anonymous access `010`–`011`, and the superseded anonymous import policy in `012`. Existing V1 data requires the separate archived-V1 migration process; this installer does not copy or delete that data.

The baseline refuses an existing V2 schema and requires a complete V1 archive if any expected archived tables are present. Its final validation now includes all 42 baseline tables, including note folders.

## Existing V2 projects

Do not rerun the baseline or blindly run `supabase db push`: this repository contains historical manual migrations and development-only SQL. Compare the remote migration records and actual schema with `node scripts/v2-migration-plan.mjs --list`, take a database backup, and review only missing V2 upgrades.

For the priority durability fixes, apply `20261229173552_atomic_workspace_saves_and_access.sql`, `20261229180000_hotel_booking_times_and_rooms.sql` and `20261229193000_schedule_items_org_calendar_markers.sql` after their listed prerequisites, before publishing the updated app. The client deliberately fails closed when the atomic-save RPC or required columns are missing. Migration history on a hosted project must be reconciled separately; generating this plan does not mark remote migrations as applied.

The hotel upgrade retains legacy `booking_notes` as recovery data, copies room notes and times, and skips malformed legacy values. Keep that recovery data until conversion has been checked against real bookings.

On 29 December 2026, the checked-save and hotel-room upgrades were approved and applied to `operate-dev`. The hosted versions are `20261229184149_atomic_workspace_saves_and_access` and `20261229184154_hotel_booking_room_notes_and_safe_upgrade`; they correspond to the local `20261229173552` and `20261229180000` SQL files. Their different version numbers do not indicate missing upgrades. No other hosted environment was updated.

## Authentication and configuration

Configure Supabase Auth email verification, Site URL and redirect URLs for each environment. The current app supports email/password sign-in and verified invitation/setup flows. Organisation roles are `owner`, `manager` (admin) and `crew` (member); management and finance remain restricted, while operational checklist/schedule actions follow their table policies.

Copy `js/config.example.js` to ignored `js/config.js` for local use and provide the project URL and publishable/anon key. Never put a service-role key in browser code. Production configuration is generated from deployment environment variables.

See [PRODUCTION_SETUP.md](PRODUCTION_SETUP.md) for release checks, function secrets and external integrations. Older walkthroughs and planning documents describe historical schemas and must not be used as the current migration order.

## Verification

```sh
npm ci
npm run ci
npm run build:dist
```

`npm run ci` includes application regressions, isolated PostgreSQL migration/RLS/transaction tests, TypeScript checks, engine freshness and the production frontend build. The database tests use pinned PGlite locally, create disposable Auth/Storage shims and never contact a hosted database. They do not replace staging verification of Supabase Auth, Realtime, Storage or independent concurrent database sessions.
