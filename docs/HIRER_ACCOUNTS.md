# Hirer accounts (phase 1)

People who hire creators (a brand or an individual) sign up on **/hire** and then see full creator
profiles on **/creators**. Signed-out visitors see a preview only. `/find` forwards to `/hire`.

## What anyone sees, and what a signed-in hirer sees

| | Signed out | Signed-in hirer |
|---|---|---|
| Photo, first name, niche, city, languages | yes | yes |
| Followers | a range (`50K+`) | the exact number (Meta's count when the Instagram check has one) |
| Handle, full name, bio, past brands, reels, average views | no | yes |
| WhatsApp, phone, email, date of birth, gender, rates | **never** | **never** |

The preview comes from `public_creators()`; full profiles from `creator_profiles()`, which refuses
anyone who isn't an active hirer (or a reviewer). The static fallback list
`assets/js/creators-data.js` holds preview fields only (`tools/creators_from_form.py` `preview()`).
Cards are matched by `key` (first 12 hex of sha256 of the handle), not by handle.

Known gap: photo file names still contain the handle (`assets/creators/<handle>.jpg`, and
`<handle>-<time>.jpg` in the `creator-photos` bucket), so a determined visitor can still read a
handle from a photo address. Renaming the photos is a separate step.

## Turning it on

1. Run `supabase/migrations/20261223000000_hirer_accounts.sql` in the Supabase SQL Editor. The last
   result row should show `tables_ready = true`, `hirers_open_false = false` and
   `preview_has_no_handles = true`. From this moment the public list is the preview.
2. Test first: add your own user id to the flag's testers, then sign up on /hire.
   ```sql
   update public.feature_flags set payload = jsonb_build_object('testers', jsonb_build_array('<your auth user id>'))
   where key = 'hirers_open';
   ```
3. Open it to everyone:
   ```sql
   update public.feature_flags set enabled = true where key = 'hirers_open';
   ```
   Turning it off again hides full profiles from every hirer at once.

Codes use the same switches as creator sign-in: `accounts_signin_phone` (WhatsApp, Indian numbers)
and `accounts_signin_email`.

## WhatsApp number AND email (both confirmed)

A hirer confirms both before full profiles open: WhatsApp number → its code → email → its code →
details. Later they can sign in with either one. The rule lives in the database
(`supabase/migrations/20261224000000_hirer_both_verified.sql`: `save_my_hirer` refuses with hint
`verify`, and `_hirer_ok()` refuses full profiles, until the login has a confirmed phone and email).
Hirers therefore need an Indian (+91) WhatsApp number.

The second contact is added to the same login with `PUT /auth/v1/user` and confirmed with
`/auth/v1/verify` type `email_change` (or `phone_change` for someone who signed in by email first).
An email already on another account (for example a creator's) is refused: Supabase allows one
account per email.

Setup, once:
1. Run `20261224000000_hirer_both_verified.sql` in the SQL Editor (after the file above). Both result
   columns should say `true`.
2. Supabase → Authentication → Emails → **Change email address**: paste
   `supabase/email/add-email-code.html` into Source (subject "Your Right Team email code"). The
   default template only has a link; the page needs the 6-digit code (`{{ .Token }}`). The creator
   templates (Confirm signup, Magic Link, Reauthentication) don't cover this email.
3. Only for people who signed in by email first and then add a number: redeploy the `send-sms`
   function (it now sends to `user.new_phone` when Supabase is confirming a new number).

The header reads `rt-hirer` from localStorage (first name or brand only, written by hire.js once the
hirer is fully signed up, removed on sign-out): it hides "Join as a Creator" and "Creator sign in"
and shows a Profile button (My profile, See full profiles, Sign out). /hire is the profile page.

## Credits

`credit_ledger` gets one line per change and lines are never edited (a trigger refuses). Each new
hirer gets 5 free credits once per verified phone number or email (`welcome_grants` keeps a hash,
not the number), so deleting an account and signing up again gives none. Nothing spends credits yet,
and the pages don't show credits for now: that is phase 2 (requests and chat).

## Reviewers

/admin → **Hirers** lists everyone who signed up (contact, credits, last seen) and can pause an
account. A paused hirer can't see full profiles or change their details.
