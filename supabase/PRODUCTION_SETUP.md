# Production setup after the security fixes

The security, invoice and personal setup migrations have been applied to `operate-dev`.
The `automation`, `scan-itinerary` and `send-invite` functions are deployed with JWT verification enabled.
The frontend changes need the normal app deployment; building locally does not update Netlify.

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

Database regressions use an isolated PostgreSQL runtime. They must not run against a live project.
For an optional temporary runtime:

```sh
npm install --prefix /tmp/operate-test-db --no-package-lock --ignore-scripts @electric-sql/pglite
OPERATE_PGLITE_MODULE=/tmp/operate-test-db/node_modules/@electric-sql/pglite/dist/index.js node scripts/database-regressions.mjs
```

The runner loads the repository V2 schema, supplies minimal local Auth/Storage shims,
applies the new migrations and tests invoice numbering, retries, rollback, deletion, payment state,
role restrictions, setup and rate caps. All fixtures are rolled back. It sends no emails or webhooks.
