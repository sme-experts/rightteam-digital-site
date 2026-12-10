# Creator onboarding — setup and daily use

This replaces the Google Form. Creators register at `join.html`. The team reviews them on `admin.html` and publishes them to Find a Creator with one click (NocoDB, below, is optional for spreadsheet-style editing).

```
Creator ─► join.html ─► Supabase (Postgres + photo storage) ◄─ admin.html (review team)
                                     │
                                     └─► creators.html (approved creators, public fields only)
```

## Why it won't break like the Sheet did

| Before (Google Form + Sheet) | Now |
|---|---|
| Renaming a column broke the import script | Columns belong to the database. The team edits values, never the structure. |
| Photos were matched by the uploader's name in the Drive file name | The photo is uploaded with the registration itself. |
| The same creator could register twice | Instagram handle is unique. The form warns as soon as the handle is typed. |
| Contact details sat in the same sheet as everything else | Kept in a separate locked table, `creator_private`, that the website can never read. |
| Nobody could tell what was new or approved | Every creator has a `status`. |

## One-time setup (about 30 minutes)

You need a free Supabase account. The free tier covers far more than 1,000 creators.

1. **Create the project.** Go to supabase.com → New project. Choose region **Mumbai (ap-south-1)** and save the database password in your password manager.
2. **Create the tables.** Open the SQL Editor and run every file in `supabase/migrations/` in order of their dates: `20261117000000_creator_onboarding.sql`, then `20261119000000_form_parity.sql`, then `20261119100000_hardening.sql`. Each one is safe to run again.
3. **Connect the website.** Go to Project Settings → API. Copy the **Project URL** and the **anon public** key into `assets/js/content.js` under `onboarding`:
   ```js
   onboarding: { supabaseUrl: "https://xxxx.supabase.co", supabaseAnonKey: "eyJ…", fallbackForm: "" },
   ```
   The anon key is meant to be public. The database only lets it call `submit_creator()` and upload into `pending/`. Never paste the `service_role` key anywhere in the site.
4. **Optional, only for NocoDB: give the ops team their own database login.** Run this in the SQL Editor, replacing the password:
   ```sql
   create role ops_nocodb login password 'CHANGE-ME-long-random' in role ops_team;
   ```
   The team can change status, notes and profile fields. They can't delete creators, alter tables or touch anything outside these tables.
5. **Optional: set up NocoDB.** Either use NocoDB Cloud (free tier, nothing to host) or self-host with `ops/nocodb/docker-compose.yml`. Add a PostgreSQL data source using the `ops_nocodb` login. Then invite the team: **Editor** for reviewers, **Viewer** for everyone else.
6. **Import the Google Form responses.** Run the script below, then paste `supabase/seed/google_form_import.sql` into the SQL Editor and run it.
   ```bash
   python -I tools/import_form_to_supabase.py "path/to/Form responses.csv"
   ```
   The output file is git-ignored because it contains phone numbers. Delete it after importing.
7. **Switch over.** Update the Google Form's confirmation message, and its description, to point to `/join.html`. Close the form to new responses a week later.

## Set up the review page (Phase 2, about 10 minutes)

1. **Run the migration.** In the SQL Editor, run `supabase/migrations/20261127000000_publish_creators.sql`. The last lines print `admins`, `photos_bucket_public` and `creators_on_site`.
2. **Create a login for each reviewer.** Authentication → Users → **Add user** → Create new user. Enter their email and a password, and tick **Auto Confirm User**.
3. **Make them a reviewer.** In the SQL Editor, run this once per person with their email:
   ```sql
   insert into public.admins (user_id, email)
   select id, email from auth.users where email = 'reviewer@example.com';
   ```
   A login that isn't in `admins` can sign in but sees "This account isn't on the review team" and can't read anything.
4. **Stop strangers making accounts.** Authentication → Sign In / Providers → turn off **Allow new users to sign up**.
5. **Remove a reviewer** with `delete from public.admins where email = 'reviewer@example.com';`, and delete their user too.
6. **Turn on two-step sign-in** by running `supabase/migrations/20261204000000_security_fixes.sql` (it also adds the upload cleanup below). From then on each reviewer also needs an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password …). The first time they sign in, `/admin` shows a QR code to scan; after that it asks for the 6-digit code at every sign-in.
   - **Lost phone or new phone:** Authentication → Users → open the reviewer → delete their MFA factor. At their next sign-in they scan a new QR code.

## Housekeeping: delete unused uploads (once, about 5 minutes)

The join form uploads photos before the registration is sent, so abandoned forms (and abuse) leave unused files in `creator-uploads/pending/`. The Edge Function `cleanup-uploads` deletes those that are more than 24 hours old and not used by any creator. It never touches anything outside `pending/`.

1. Run `20261204000000_security_fixes.sql` (step 6 above), if you haven't.
2. Deploy the function: Edge Functions → Deploy a new function → Via Editor, name it **`cleanup-uploads`**, paste `supabase/functions/cleanup-uploads/index.ts`, deploy, then turn **Verify JWT off**. It checks the secret header itself.
3. It uses the same `IG_CRON_SECRET` as the Instagram refresh (Edge Functions → Secrets). Add one if you haven't.
4. Run it every night at 03:30 (India time) with `pg_cron` and `pg_net` (Database → Extensions):
   ```sql
   select cron.schedule('cleanup-uploads', '0 22 * * *', $$
     select net.http_post(
       url := 'https://yucjszatcjmobpyetqjg.supabase.co/functions/v1/cleanup-uploads',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', 'PUT-IG_CRON_SECRET-HERE'),
       body := '{}'::jsonb)
   $$);
   ```
   To stop it: `select cron.unschedule('cleanup-uploads');`

## Short join form (one screen, December 2026)

`/join` asks for only what the team needs to get in touch: **Instagram handle, WhatsApp, state and city or town, up to 3 niches, a usual rate range for one reel, date of birth and consent.** Name, follower count, bio, profile picture and best posts come from Instagram. Everything else (email, languages, exact rates, YouTube, screenshots …) is optional, on the thank-you screen.

**Set it up (in this order):**

1. Run `supabase/migrations/20261208000000_short_form.sql` in the SQL Editor (after `20261205000000_observability.sql`; it stops with "Run … first. Nothing was changed." otherwise). The last line should show `join_ready`, `details_ready` true and `new_ig_columns` 3.
2. Redeploy the **`instagram`** Edge Function with the new `supabase/functions/instagram/index.ts` (Edge Functions → instagram → Code → paste → Deploy). Keep **Verify JWT off**. Secrets stay the same: `META_ACCESS_TOKEN` (the never-expiring Page token), `META_IG_USER_ID` (`17841442680302870`), `IG_CRON_SECRET`. Put the token only in Supabase secrets, never in a file or a chat.
3. Push the site. Until step 2 is done every lookup fails, so every creator gets the "Instagram isn't responding" path (they type their name and followers and upload a photo). It still works, just slower for them.

**What the form does with the handle:**

| Instagram says | The creator sees | Can they join? |
|---|---|---|
| Found | "Is this you?" with their picture, name and followers | Yes. Name, followers, bio, picture and top 3 posts are taken from Instagram, and the profile is marked **verified** |
| Not found | One message for both causes: the handle is spelt differently, or it's a personal account (with how to switch for free) | **No.** The database refuses it too |
| No answer (Meta down, our limit reached, lookups switched off with `join_ig_lookup`) | "Instagram isn't responding right now", then boxes for name, followers and a photo | Yes, marked **Not verified on Instagram** on `/admin` |
| Already registered | "Message us on Instagram to update your profile" | No |

**The thank-you screen** saves extra details with a one-time secret that only that browser tab holds, for 2 hours, and only while the profile is still waiting for review. Closing the tab ends it. To change anything later, the creator messages the team on Instagram.

**Known gap until Instagram Login ships:** the form proves the handle exists, not that the person typing owns it. Anyone with the link could register someone else's handle. The team checks each profile before approving, and the WhatsApp number is the person to contact.

## Join form v3: Instagram last (December 2026)

The form now asks for the private details first and the Instagram handle **last**, so nothing is looked up or stored for people who give up halfway.

**Order on screen:** "Get paid brand campaigns" and the **creator card** (below) → WhatsApp with country code → "Where are you based?": city and state in one row (India is assumed; "Live elsewhere?" opens the country list, and other countries type an optional region) → "Free to join. Our team replies within 3 working days." → up to 3 niches → usual reel rate (₹ bands, "or the equivalent in your currency", plus **Haven't charged yet**) → date of birth as Day / Month / Year → Instagram handle and "Is this you?" → short consent with "What this means" → Join. The "You need a Creator or Business account" line with how to switch sits under the card (on a short phone screen it waits until step 3's "how" link opens it). The menu and the marketing footer are hidden on `/join`.

**The creator card** is the card brands will see, on screen from step 1. It fills in as people answer: their city, then their niches, then name, picture and followers from Instagram (or what they type when Instagram doesn't answer). It never shows WhatsApp, date of birth or rate. On a phone it sits under the headline and step 3 shows it again for "Is this you?"; on a computer it stays beside the form. The buttons name where they go: "Continue to your content", "Continue to Instagram", "Join".

**Link preview** (what WhatsApp and Instagram DMs show for the /join link): `assets/img/og-join-v2.jpg` (v2: the welcome screen's crowd under the headline), made from `tools/og/join.html` with `node tools/og/render.mjs <N>`. To change it, edit that page, render a new number and point the `og:image`/`twitter:image` tags in join.html at it: chat apps keep the old picture for a file name they have seen. Keep the headline and crowd in the centre square (Instagram DMs crop to it) and every line on it true.

The questions come in **3 steps** with a "Step 2 of 3" bar: **Contact** (WhatsApp, city, state or region, country only if not India), **Your content** (niches, rate, date of birth) and **Instagram** (handle, then "Is this you?" with the finished creator card, consent, Join). Continue checks only that step; Back and the phone's back button keep every answer; a server error on an earlier step jumps back to it. Each step logs `form.step.view` (step 4 is the "You're in" screen), so Form health shows where people stop. After Join, the optional extras stay hidden behind "Add more details (optional)".

**Set it up (in this order):**

1. Run `supabase/migrations/20261209000000_join_end.sql` in the SQL Editor (after `20261208000000_short_form.sql`; it stops with "Nothing was changed" otherwise). The last line should show `cleanup_ready` and `pictures_ready` true and `country_column` 1. Running it twice is safe.
2. Redeploy the **`instagram`** Edge Function with the new `supabase/functions/instagram/index.ts`. Keep **Verify JWT off**; secrets stay the same.
3. Push the site. No new cron job: the hourly `instagram-refresh` job now also saves missing pictures and deletes old lookups.

**What happens to the data:**

| When | What is stored |
|---|---|
| Creator fills in "About you" | Nothing. Answers stay in the browser; only country, region, city, niches and handle are kept as a draft on that device |
| Creator presses Check | One `ig_lookups` row for that handle (name, followers, bio, picture link, recent posts). No picture copy |
| Creator presses Join | The creator row and private row together, or nothing (one transaction) |
| Seconds after Join | The form asks the `instagram` function to copy the Instagram picture into storage. If that fails, the hourly job does it (it re-looks up the handle if the picture link has expired) |
| 30 hours after a lookup, if the handle never registered | The lookup row is deleted by the hourly job. 30 = the form's 24-hour reuse window + 6 hours buffer. Handles on the watch list are kept |

If a creator leaves the tab open long enough for their lookup to be deleted, the server asks for a typed name; the form then looks the handle up again and retries once, without showing an error.

## Input rules (December 2026)

Every box on `/join` takes only the characters it needs. The form removes anything else as it's typed, and the server refuses it too, so a hand-made request can't get past.

1. Run `supabase/migrations/20261210000000_input_rules.sql` in the SQL Editor (after `20261209000000_join_end.sql`; it stops with "Nothing was changed" otherwise). Running it twice is safe.
2. Run `supabase/migrations/20261211000000_quality_v2.sql` too ([why](#insight-screenshots-removed-december-2026)).
3. Then push the site (`join.js` v16). Pages already open on the old version keep working: only answers that break the rules are refused, with a message on the box.

| Box | Allowed |
|---|---|
| WhatsApp | the country code from the list + that country's digits (India 10, UAE 9, Singapore 8, never more than 10); no 0 at the start except Côte d'Ivoire and Benin. A pasted number that's too long is kept with a message, never cut |
| Name, city, state/region | English letters, accented letters (é, ô, ã), spaces and `. ' -` |
| Audience cities, other languages | the same, plus commas |
| Brands, content style | letters, digits, spaces and only `, . !` |
| Country, niches, platforms, roles, collaborations, gender | only the form's own lists |
| Email | letters, digits and `. _ % + -` around one `@` |
| Links | must start with `http://` or `https://`; no spaces, quotes or `< >` |

Numbers with more than 10 digits after the code (China, Brazil, Argentina 11) can't register: that's the team's 10-digit cap. To change a country's length, edit the `wa_codes` row in the Table Editor and `OPT.walen` in `assets/js/join.js` together.

## Insight screenshots removed (December 2026)

The details form no longer asks for Instagram insights or YouTube Studio screenshots. The Instagram lookup only sees public numbers (followers, likes and comments, posts per week). Reach and audience age or cities are private to the creator, and screenshots of them were easy to edit and went out of date quickly.

- **When a brand pitch needs audience proof**, ask the creator on WhatsApp for a fresh screenshot. Their typed "where most of your audience lives" answer gives a rough idea before that.
- **Later**, Instagram Login (the ownership check) can read audience cities, age and gender straight from Instagram, for accounts with 100+ followers.
- `20261211000000_quality_v2.sql` drops the screenshot check from the quality score and scales the rest to 100 (see below). Screenshots sent before stay in storage and still show in `/admin`. A page still open on the old form can still send them, so nobody gets an error.

## Feature flags, logs and form health

Run `supabase/migrations/20261205000000_observability.sql` once (after `20261204000000_security_fixes.sql`). The website and the mobile app read the same flags and write to the same log. The plan behind it is in `docs/PLATFORM_PLAN.md`.

**Switch something off without a deploy.** In the SQL Editor (or NocoDB), change a row in `feature_flags`. Clients pick it up on their next page load.

| Flag | On means | Turn it off when |
|---|---|---|
| `join_open` | The join form accepts registrations | Spam wave, or the database is being changed. The form shows "paused" and keeps answers on the device |
| `join_ig_lookup` | The form looks the handle up on Instagram | Meta is down or the token expired. The form asks for name, follower count and a photo instead, and marks the profile "Not verified" |
| `client_events` | Browsers and the app send events | The log grows too fast |
| `join_requires_login`, `join_ig_autofill` | Phase 2 and 3 features | Off until those phases ship |

```sql
update public.feature_flags set enabled = false, updated_at = now() where key = 'join_ig_lookup';
-- show a new feature to 10 % of devices first, then raise it
update public.feature_flags set enabled = true, rollout = 10 where key = 'join_ig_autofill';
-- mobile: make app versions older than 1.4 update
update public.app_versions set min_supported = '1.4', latest = '1.6', message = 'Please update the app', store_url = 'https://…' where platform = 'android';
```

**Form health.** On `/admin`, press **Form health**. It counts **only the join form that is live now** (from when it went live, at most 14 days back), except **Daily registrations**, which counts every website registration. It shows:
- summary numbers: registered today, the last 7 days compared with the 7 before, visitors, how many joined, typical time to finish; the four checks (registrations that go through, visitors who finish, Instagram lookups that work, page errors) and their score, which passes at 0.7, are under **Checks**
- daily registrations for 30 days as columns (hover or tab to a column for its number), with the full table one click away
- **Where people stop**: a bar per step (Contact → Your content → Instagram → You're in), how many stopped after each step, and how many of those we saw **type** before leaving versus **left without typing**. Many leaving without typing means people look and go (fix the invitation or the first question); many typing then leaving means the step itself is hard. Phones don't always report leaving, so "typed" is a lower bound.
- **Fields people get wrong**, as **People** (each visitor once) and **Times shown** (every press that showed the error), Instagram lookup results and failed submits
- the average quality score and, per quality band, how many were approved and rejected
- **Page errors**, grouped: one row per message and page, with how often and when it was last seen

Why only the current form: every form event carries the form's tag (`VARIANT` in `assets/js/join.js`, now `steps3b`; `steps3` was the same three steps before the redesign with the creator card (December 2026)). Four forms were live between 4 and 7 December 2026 and their "Step 2" or "Step 3" meant different things, so adding them up gave a funnel that described none of them (`20261212000000_form_health_current.sql`). Registrations, quality and page errors carry no tag, so they are counted from the same date.

**When you change the join form's steps:** give `VARIANT` in `join.js` a new name, then edit the four lines marked "current form" at the top of the newest Form health migration (now `20261215000000_form_health_steps3b.sql`: tags, label, step names; live since is worked out from the first visit with the new tag) and run it again in the SQL Editor. Until you do, the new form's events don't show in Form health.

Each creator also shows a **quality score** (0–100) with what's missing, from checks we can verify: found on Instagram (25), follower count matches Instagram (15), photo, bio, best posts (10 each), niches, languages, city and state, links (5 each). Those add up to 90; the score is the points out of 90, scaled to 100 (72 points shows as 80). If high scores aren't approved more often than low ones, change the weights in `_creator_quality()`.

**What the log holds.** Step numbers, field names, outcomes, timings and error messages, plus a random ID per visit and per device. Never names, handles, emails, phone numbers or anything the creator typed: the database drops unknown property names and anything that looks like an email or a phone number. Rows are deleted after 90 days. Each network can write 600 events per 10 minutes.

## Daily use: rightteam.in/admin

Sign in with the email and password from step 2, then the 6-digit code from your authenticator app. The session ends when the browser tab closes.

The tabs are **To review**, **Waiting for info**, **On the site**, **Paused** and **Rejected**, with a count on each. The review queue shows the oldest registration first. For each creator:

1. **Check they're real.** Open their Instagram (and YouTube) from the buttons, and compare the follower counts they typed in. Creators who joined before December 2026 may have insight screenshots underneath; newer ones don't. Ask on WhatsApp when a brand needs audience proof.
2. **Photo for the site.** Drag and zoom their uploaded photo so the face sits in the upper half, then press **Use this crop**. This saves a 600×660 portrait and a round 240×240 version. Without one, their card shows initials.
3. **Profile shown to brands.** Fix spelling, city, niches or numbers, then press **Save profile**. Tick **Feature** to pin them to the top of Find a Creator.
4. **Decide.** Type a short note if useful, then:
   - **Approve & publish**: they appear on Find a Creator within seconds.
   - **Ask for more info**: message them using the WhatsApp or email link in the private box, then move them back to review when they reply.
   - **Reject**: too small, not a fit, or spam.
   - **Take off the site** (for live creators): hides them without deleting anything. Approve again to bring them back.

Notes are saved with the date in **Team notes**. The private box (email, phone, WhatsApp, age, gender, rates) is only ever shown on this page. A creator under 18 is flagged: get a parent's or guardian's consent before any collaboration.

## Statuses

`submitted` → `in_review` → `live` (on the site). Side paths: `needs_info`, `rejected` and `paused`. `approved` (if set in NocoDB) also shows on the site.

## How publishing works

- `creators.html` loads the 61 creators from the old Google Form (`assets/js/creators-data.js`), then asks Supabase for `public_creators()`: the public fields of every `live` or `approved` creator, with no contact details, birth dates, gender, rates or notes. A handle in both lists shows the database version.
- If Supabase doesn't answer within 2.5 seconds, the page shows the static list alone.
- Cropped photos live in the public `creator-photos` bucket. The original uploads stay private in `creator-uploads`. Reviewers see them through links that expire after an hour.
- Every admin action is a database function that checks the login is in `admins` and passed the authenticator code. The page itself holds no extra power.

## What visitors can and can't do

- **Can:** call `submit_creator(jsonb)`, which validates every field and writes both rows; call `handle_available(text)`; upload a JPG, PNG or WebP of up to 3 MB to `creator-uploads/pending/<uuid>.<ext>` (200 uploads per 10 minutes site-wide; unused ones are deleted after 24 hours).
- **Can't:** read any table, list or download any upload, or overwrite or delete anything.
- **Bots:** the form has a hidden field that real people never fill. Phase 2 adds Cloudflare Turnstile if spam appears.

The form shrinks photos in the browser (longest side 1,600 px) and re-encodes them, which removes location data from phone photos.

## Later

- Stage counts on a small dashboard.
- A Turnstile captcha if spam appears.
- Brand logins, so the directory can be unlocked for signed-in brands.
