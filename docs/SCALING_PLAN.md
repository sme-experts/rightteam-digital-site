# Scaling plan: web app and native app on one backend

Written 2026-12-15. Companion to `docs/CREATOR_ACCOUNTS_PRD.md` and `docs/PLATFORM_PLAN.md`.

## Where we are (measured, December 2026)

- Static site on Hostinger (auto-deploys `main`), one Supabase project for data, auth, storage and two Edge Functions (`instagram`, `cleanup-uploads`).
- 260+ creators listed, 22–30 registrations a day, about 100 form visitors a day.
- The tightest limit today is Meta's Instagram lookup quota (about 200 an hour), already covered by a 24-hour lookup cache.
- The creator directory loads the whole public list in one call.

Nothing here is under strain. The plan below says **what to change at each size**, so we change things when a number tells us to, not before.

## Principles

1. **One API for every client.** Web and app call the same versioned Postgres functions; no client reads tables. A breaking change gets a new function name (`my_profile_v2`) and the old one stays until `app_versions.min_supported` passes it.
2. **Switch off without a release.** Every feature has a flag in `feature_flags`; the app reads `client_config()` at start and when it comes back to the foreground.
3. **Measure first.** Each stage has a trigger number from `events`, Supabase reports or Meta's usage headers.
4. **Personal data stays in one place** (Supabase, India-relevant DPDP duties), never in logs or analytics.

## Stages

### Stage 1: launch accounts (up to ~2,000 creators, ~200 sign-ins a day)
Change now, with the accounts release:
- Supabase Auth phone/email OTP with a paid SMS/WhatsApp provider and a custom SMTP sender (the built-in email sender is only for testing).
- Turnstile on the web code request; per-number and per-network limits in Postgres.
- Indexes on `creators.user_id`, `profile_edits(status, created_at)`.
- Paginated directory: `public_creators_page(cursor, filters)` (20 per page) instead of one big list.
- Images: serve the 240px avatar in lists and the full portrait only on the detail view; set long cache headers on `creator-photos`.
- Error tracking for the web (and the app from its first build), with personal data scrubbed.
- Uptime canary: an hourly test sign-in on a test number and a test registration, alerting on failure.

### Stage 2: growth (~10,000 creators, ~2,000 daily active users)
Trigger: database CPU over 60 % at peak for a week, or p95 function time over 300 ms.
- Move to a larger Supabase compute size; turn on connection pooling for any server code.
- Cache the public directory at the edge (an Edge Function or CDN in front of `public_creators_page`, 60-second cache) so traffic spikes from Instagram posts don't hit Postgres.
- Search: Postgres full-text and trigram indexes on name, city, niche (no separate search service yet).
- Instagram refresh becomes a queued job (a table + a scheduled function) that respects Meta's hourly quota instead of calling on click.
- Push notifications (FCM for Android, APNs for iOS) with device tokens in a `devices` table linked to the account.
- Nightly backups tested by a monthly restore into a staging project.

### Stage 3: scale (~100,000 creators, ~20,000 daily active users)
Trigger: sustained Stage 2 limits after compute upgrades, or brand accounts launching.
- Read replica for directory and search reads; writes stay on the primary.
- Dedicated search (for example Typesense or Meilisearch) fed from Postgres changes.
- Image CDN with on-the-fly resizing (Supabase image transformations or a CDN), WebP/AVIF.
- Separate staging and production projects with migrations applied by CI, not by hand.
- Partner API for brands through an Edge Function gateway with its own keys and rate limits.
- Formal on-call: alert routing, incident notes, a status page.

## Native app specifics

| Topic | Plan |
|---|---|
| Auth | Same Supabase Auth; tokens in the platform's secure storage (Keychain / Keystore); refresh on foreground |
| Code autofill | Android SMS Retriever / iOS one-time-code; WhatsApp codes need the provider's app-link flow |
| Versions | `app_versions` forces an update when an API is retired; `client_config()` sends flags per platform and version |
| Offline | Profile cached on the device; edits queue and send when online, with the server as the final judge |
| Uploads | Resize and crop on the device before upload; resumable uploads for slow networks |
| Deep links | `rightteam.in/account/...` opens the app when installed (Universal Links / App Links), the web otherwise |
| Store review | Account deletion available inside the app (required by both stores); privacy labels match the privacy policy |
| Crash and performance | Crash reporting from build one; startup time and API latency tracked per release |

## Cost watch (check monthly)

- Supabase plan and compute size, database size, storage and egress.
- SMS/WhatsApp messages sent per sign-in (target ≤ 1.3 codes per successful sign-in).
- Meta lookup usage vs quota.
- Error-tracking event volume.

## What we deliberately don't add yet

Kubernetes, Redis, microservices, a separate backend server. Supabase functions, Postgres and a CDN cover every stage above; each extra system is added only when a trigger number says so.
