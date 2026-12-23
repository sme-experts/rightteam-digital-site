# PRD: Creator accounts and profile editing (web + native app)

Status: decided 2026-12-15, revised after the security and UX audit, ready to build · Owner: Right Team product
Extends Phase 2 and Phase 5 of `docs/PLATFORM_PLAN.md`. One Supabase backend serves rightteam.in and the native app.

> **Update 2026-12-23: one creator page.** Joining, signing in and the profile all live on **/join** now;
> /account forwards to /join#signin (`.htaccess`). Step 1 of joining asks for a password right after the
> WhatsApp (or email) code, so joining creates the login creators sign in with. A number that has already
> joined is signed in and sent to its profile. On /join, `assets/js/join.js` shows the form, or hands the page to
> `assets/js/account.js` (#acMain) when the device is signed in or the address ends in #signin, #profile,
> #settings, #card or #signout. Needs `accounts_open` on for the profile to load. 21 niches:
> `supabase/migrations/20261224100000_more_niches.sql`.

## 1. Summary

Creators sign in with the WhatsApp number they joined with, see where their profile stands, prove they own their Instagram account, and keep their profile up to date. Public text and photos go through a quick review; low-risk details go live instantly; sign-in details change only after a fresh code. Creators are told by message when something changes. The same sign-in and the same backend functions work in the browser and in the iOS/Android app.

To creators this is **"Manage your profile"**, never "your account": they never created one.

## 2. Why now

- **Creators can't fix their own details.** Changes come by DM and are made by hand in /admin. With 22–30 registrations a day and 260+ creators listed, this doesn't scale.
- **"Handle already registered" cases** (for example Devika, 8 Dec) have no self-serve path, and a handle can be registered by someone who doesn't own it.
- **Profiles go stale.** Follower counts, rates and niches change; brands lose trust in old numbers.
- **The native app needs accounts** for anything personal and for campaign notifications.

## 3. Goals and non-goals

**Goals**
1. A creator signs in within 60 seconds on a phone, with no password.
2. Every existing registration can be claimed by its owner, and only by its owner, without a support ticket in the normal case.
3. A creator updates any field in under 30 seconds and always knows whether a change is live, waiting for review, or waiting for a code.
4. Personal data stays private: contact details, date of birth, gender and rates are never public.
5. One API for web and app: same functions, same errors, same rules.

**Non-goals (this release)**
- Campaign marketplace, applications, payments or invoicing.
- Messaging between creators and brands; brand accounts.
- Instagram analytics through Instagram Login (needs Meta App Review; a later phase).

## 4. Users

| User | Situation | What they need |
|---|---|---|
| New creator | Arrives from an Instagram DM on a phone | Join, then come back later without re-registering |
| Existing creator | Gave WhatsApp; email optional, often empty | Claim the profile with the number on file, then prove the Instagram account is theirs |
| Real owner of a handle someone else registered | Gets "handle already registered" | A way to prove ownership and take the profile back |
| Live creator | Listed on /creators | Update photo, rates, niches, numbers; hide the listing for a while |
| Reviewer (Right Team) | /admin with password + authenticator | Review edits and ownership disputes |

## 5. Sign-in method (decided)

| Option | Who can claim today | Cost | Risk | Effort |
|---|---|---|---|---|
| **A. WhatsApp / SMS code** (Supabase Auth phone OTP through a provider) | Everyone (all have WhatsApp on file) | Paid per message; check the provider's India pricing | Delivery depends on the provider; abuse must be capped | Medium |
| **B. Email code** (Supabase Auth email OTP) | Only creators who added an email | Free with a custom SMTP sender | Most existing creators can't use it alone | Low |
| **C. Instagram Login** | Creator/Business accounts | Free | Needs Meta App Review first | High |

**Decision:** A is the main sign-in, B the backup, C later. Ownership of the Instagram account is proven separately by the bio code (6.3), which works now.

Provider setup (the team's task): SMS to Indian numbers needs DLT registration of the sender and template; WhatsApp codes need an approved authentication template with the provider.

## 6. Scope and requirements

### 6.1 Sign in (web and app)
- R1. Entry points: **Manage your profile** in the site footer, on the join thank-you screen, and on the /join "handle already registered" message ("Is this you? Sign in to manage it").
- R2. Screen asks for "the WhatsApp number you joined with" (country picker, India default, format hint) or, via a link, an email.
- R3. The code screen says where it went ("Sent on WhatsApp to +91 ••••• 1887 · Change number"), uses one paste-friendly field with `autocomplete="one-time-code"` (Android SMS Retriever and iOS autofill in the app), and after 30 seconds offers **Resend** and **Send by SMS instead**.
- R4. Abuse limits on sending codes, all server-side:
  - only the country codes we serve;
  - per number: 5 an hour, 10 a day; per network and a global daily cap, with an alert at 80 % of the cap;
  - Turnstile on the web; app attestation (Play Integrity / App Attest) in the app;
  - kill switches `accounts_signin_phone` and `accounts_signin_email`.
- R5. Sessions: short access tokens with refresh; the web stays signed in up to 30 days; "Signed in as +91 ••••1887 · Sign out" is always visible; **Sign out of all devices** in settings.
- R6. Reviewer rights never come from a creator sign-in (reviewers keep password + authenticator, `aal2`).
- R7. A number that hasn't signed in for 90 days, or is signing in for the first time on a profile with an email on file, needs a second check (email code, or the Instagram bio code) before contact or public fields can change. This protects against recycled phone numbers.

### 6.2 Claim an existing profile
- R8. After the first sign-in, a registration with the same WhatsApp number (or email) is linked to the account. The creator sees their handle and **"Is this your Instagram?"** with Yes / No.
- R9. Claiming gives access to the registration but **not** proof of the handle. Until the Instagram ownership check (6.3) passes, the creator can view the profile, edit private details and answer reviewer questions, but public fields stay locked and the profile shows "Not verified" to reviewers.
- R10. If two registrations match, nothing is linked automatically; the team is notified and the creator sees "We found more than one profile; we'll sort it out and message you."
- R11. No match: "We couldn't find a profile for this number" with **Join now** and **I joined with another number**. The second opens the Instagram ownership check for the handle they give; the team re-links only after that check passes, never on a number typed in a form.
- R12. One person, one account: while signed in, **Add email** (or **Add WhatsApp**) links the second method to the same account after its own code. If a sign-in finds the profile linked to a different account, the screen says so and offers the ownership check to recover it.

### 6.3 Instagram ownership check (bio code)
- R13. The page shows a short code (for example `RT-4821`) and says: "Add this to your Instagram bio, then tap Check. You can remove it afterwards."
- R14. **Check** calls the existing Instagram lookup, which already reads the bio; if the code is there, the account is marked verified with a date. Codes expire after 30 minutes; 5 checks an hour per account; the lookup respects Meta's hourly quota.
- R15. Disputes: if the handle is already linked to another account, a passed check from the new person moves the profile to them, notifies the previous account, and logs it for the team.
- R16. Verified profiles show a "Verified Instagram" badge to brands. Later, Instagram Login replaces the bio code as the main check.

### 6.4 Profile home (first screen after sign-in)
- R17. **Status card** in plain words:
  - Waiting for review: "We're reviewing your profile. We'll message you when it's done." (A time estimate appears only once measured from real review times.)
  - Waiting for info: the reviewer's question and **Answer**.
  - On the site: "You're listed on rightteam.in/creators" + **View my listing**.
  - Hidden by you: "Your listing is hidden. Brands can't see it." + **Show my listing**.
  - Paused by our team: the reason and how to reach us. The creator can't unpause it.
  - Not accepted: the reason and "You can update your profile and ask for another review after {date}" (once, 30 days after the decision).
- R18. **Verify your Instagram** card while not verified (6.3).
- R19. **Profile strength**: counts only what brands use (photo, bio, niches, rates, numbers, verified), with the next missing item as one button.
- R20. **Preview**: the exact public card; before approval, labelled "How your profile will look once it's approved".

### 6.5 Editing (intuitive, phone-first)
- R21. Section cards: Photo, About, Niches & languages, Location, Instagram & YouTube numbers, Rates, Contact, Availability. Each shows its values and **Edit**.
- R22. Edit opens a bottom sheet (phone) or the card in place (desktop) with the join form's controls and rules, **Save** and **Cancel**. One section saves at a time; errors sit next to their field.
- R23. Every card states its state in words: **Saved**, **Waiting for review**, or **Waiting for your code**. If a change is already waiting, the card says "Your earlier change is waiting for review"; saving again replaces it; **Cancel change** withdraws it.
- R24. Unsaved changes ask before leaving. On a failed save the typed values stay, with **Retry**.
- R25. Photo: choose, crop square, re-encoded before upload (location and other metadata removed), JPEG/WebP up to 5 MB; the current public photo stays live until the new one is approved.
- R26. Instagram numbers come only from **Refresh from Instagram** (once a day per creator, within Meta's quota).
- R27. **Hide my listing** / **Show my listing** (instant). This is separate from the team's review status; creators never change that status.
- R28. **Delete my profile and data**: offers "Hide instead" first, lists what will be deleted, confirms with a fresh code, can be cancelled for 30 days, then everything in 7.3 is removed and the creator is told.
- R29. Accessibility: 44px targets; labels on every field; the sheet moves focus in and back to its Edit button, closes on Escape, stays above the phone keyboard; saves are announced (`aria-live`); text scales to 200 %; status never by colour alone.

### 6.6 What changes how

| Field | Public? | On save |
|---|---|---|
| WhatsApp, email | No | Code to the **new** value, notice to the old one; applies only after the code |
| Rates/rate band, gender | No | Live instantly (private) |
| Date of birth | No | Live instantly before the first approval (18+ rule checked); after approval, waits for review |
| Languages, niches, city/state/country, open to travel, availability | Yes | Live instantly, with the join form's rules (allowed characters, lengths, lists) |
| Name, bio, photo, links, best posts | Yes | Waits for review; the old version stays public meanwhile. Links must be https |
| Instagram handle | Yes | Not editable; change by request after the ownership check |
| Follower numbers | Yes | Only through Refresh from Instagram |

Public fields are editable only after the ownership check (R9). A profile never approved sends all changes straight to the reviewer.

### 6.6b Passwords (added 2026-12-15)
- R36. Password required: after their first code sign-in, a creator sets a password before seeing their profile. The server refuses profile calls (hint `set_password`) until a password exists, so the app and the web behave the same.
- R37. Later sign-ins: WhatsApp number (or email) + password. Codes are only needed for the first sign-in, "Forgot password" and sensitive actions, which keeps message costs low.
- R38. Password rules: at least 10 characters; refused if it's a common or leaked password (Supabase setting) or contains the creator's handle or number; a strength hint while typing; show/hide toggle; works with password managers (`autocomplete="new-password"` / `current-password`).
- R39. Change password (Settings): the current password, or, if forgotten, a code to their WhatsApp/email (Supabase reauthentication). All other sessions are signed out and a security notice is sent.
- R40. Forgot password: "Send me a code" → code → set a new password. Same rules as R38.
- R41. Brute-force protection: Supabase's sign-in rate limits per network; Turnstile on the web sign-in after 3 failed tries; messages never say whether the number or the password was wrong ("Number or password is incorrect").

### 6.6c Navigation (added 2026-12-15)
- R42. Signed-in creators see a round profile icon (their photo, or initials) at the right of the navbar on every page; it opens a small menu: My profile, Settings, Sign out.
- R43. Signed-out visitors see a small "Creator sign in" link next to "Join as a Creator" (in the mobile menu, at the bottom), so the brand-facing nav stays uncluttered.
- R44. Marketing pages never load the sign-in library or tokens: /account stores only a display marker (first name, avatar link) that the navbar reads. Signing out clears it.

### 6.7 Notifications
- R30. Messages on WhatsApp (or email if that's the only contact) for: profile live; edit approved; edit sent back (with the note); the team asked a question; a sign-in detail changed; a deletion requested; the profile moved to another account after a dispute.
- R31. Creators can turn off everything except security messages (sign-in detail changes, deletion, disputes).
- R32. Messages contain no personal data beyond the first name and link to /account; never a sign-in link that works without a code.

### 6.8 Review in /admin
- R33. **Edits** tab: old → new per field (all text escaped), **Approve** or **Send back with a note**; ownership status shown on each row.
- R34. **Disputes** tab: handles with a passed ownership check from a new person, and duplicate matches from R10.
- R35. Every reviewer decision is logged with who and when.

## 7. Backend

### 7.1 API contract (shared by web and app)
All calls are Postgres functions behind RLS, versioned by name, returning the join form's `hint` codes. Clients never read tables.

| Function | Who | Does |
|---|---|---|
| `my_account_state()` | signed-in creator | Has a password? Linked? Verified? (drives the first-time screens) |
| `claim_my_profile()` | signed-in creator, password set | Links a single matching registration; returns profile, `none`, `multiple` or `linked_elsewhere` |
| `my_profile()` | signed-in creator | Public + private fields, status, hidden flag, verified, reviewer note, pending edits, strength |
| `start_ig_check()` / `finish_ig_check()` | signed-in creator | Issues the bio code; checks it through the Instagram lookup |
| `update_my_profile(section, data)` | signed-in, verified for public sections | Validates one section; saves live, as a pending edit, or as waiting for a code |
| `confirm_contact_change(code)` | signed-in creator | Applies a WhatsApp/email change after the new code |
| `cancel_my_edit(id)` | signed-in creator | Withdraws a pending edit |
| `refresh_my_instagram()` | signed-in creator | Re-runs the lookup (daily limit) |
| `set_my_listing_hidden(bool)` | signed-in creator | Sets `hidden_by_creator` only |
| `request_profile_deletion()` / `cancel_profile_deletion()` | signed-in creator, fresh code | Starts or cancels deletion |
| `admin_pending_edits()`, `admin_review_edit()`, `admin_disputes()` | reviewer (`aal2`) | Review queues |

### 7.2 Data model
- `creators.user_id` (unique), `creators.hidden_by_creator` (public list = status `live` and not hidden), `creators.ig_verified_at`.
- `profile_edits` (creator, section, old, new, status, reviewer, note, timestamps).
- `ig_ownership_checks` (account, handle, code hash, expires, result).
- `account_events` (sign-ins, claims, contact changes, disputes, deletions; no personal data).
- The 18+ rule runs on insert **and** update of date of birth.

### 7.3 Deletion removes everything
Creator row, `creator_private`, pending edits, ownership checks, Instagram lookup and watch rows for the handle, every file in `creator-uploads` and `creator-photos` (portrait and square), and the auth user. A nightly job checks nothing remains for deleted profiles and alerts if it finds any.

## 8. Design

- The site's brand system: navy `#0b2e56` sheets, lime `#d4f36b` for the single primary action, Bricolage Grotesque headings, Manrope body, rounded sheets, 44px controls.
- Web page `/account`; the app uses the same screens natively.
- Plain words as on /join; never internal status names.
- Phone first: single column, sticky Save in the sheet, numeric keyboard for codes and numbers.
- `/account` loads no third-party scripts and keeps the site's strict CSP.

## 9. Privacy and security summary

- Personal data stays in `creator_private`; `my_profile()` returns it only to its owner.
- Every edit is validated server-side by the join form's rules; nothing trusts the client.
- Ownership of the Instagram account is proven before public fields can change (6.3).
- Sign-in details change only with a code to the new value (6.6).
- Code sending is capped and monitored (R4); kill switches `accounts_open`, `accounts_signin_phone`, `accounts_signin_email`, `profile_edits`, `ig_ownership_check`.
- Photos are stripped of metadata (R25); deletion is complete and checked (7.3).
- DPDP: creators can see, correct and delete their data (export later). The privacy policy gets a "Your profile and sign-in" section before launch, covering codes, the bio check and notifications.

## 10. Success metrics

| Metric | Target after 30 days | Source |
|---|---|---|
| Sign-in completion (code requested → signed in) | ≥ 85 % | `events` |
| Codes sent per successful sign-in | ≤ 1.3 | provider report + `events` |
| Live creators who claim their profile | ≥ 40 % | `creators.user_id` |
| Claimed profiles with Instagram verified | ≥ 60 % | `ig_verified_at` |
| Profiles updated by their owner | ≥ 25 % of live creators | `profile_edits` |
| Edits reviewed within 48 hours | ≥ 90 % | `profile_edits` timestamps |
| Change requests by DM | baseline counted by hand for 2 weeks before launch; target −70 % | team count |
| Sign-in or save errors | ≤ 1 % of attempts | `events` |

## 11. Rollout

1. Backend functions with all flags off; tested with test accounts only.
2. Provider set up (DLT / WhatsApp template); email codes work meanwhile.
3. Web `/account` for the team and 10 invited creators (flag rollout).
4. All creators on the web; entry points from R1 switched on; notifications on.
5. Native app on the same functions, release gated by `app_versions`.
6. Later: Instagram Login replaces the bio code.

## 12. Risks

| Risk | Mitigation |
|---|---|
| Someone registered a handle they don't own | Claim doesn't unlock public fields; bio-code check; dispute path (6.3) |
| Stolen session changes the sign-in number | Code to the new value, notice to the old one (6.6) |
| Recycled phone numbers | Second check after 90 days without sign-in (R7) |
| Code abuse runs up costs | Country allowlist, caps, attestation, alerts, kill switch (R4) |
| Code delivery fails | SMS fallback, email backup, switchable provider |
| Review queue grows | Low-risk fields instant; old → new view |
| Creators confuse "saved" with "live" | Every card states its state in words (R23) |
| Deleted data lingers in storage | Full deletion list and nightly check (7.3) |

## 13. Decisions (2026-12-15)

1. Sign-in: WhatsApp/SMS code first, email code as backup; Instagram Login later.
2. Review: name, bio, photo, links and best posts wait for review; low-risk public details go live instantly; sign-in details need a code; date of birth needs review after approval.
3. Account after joining: the join form stays as it is.
4. Instagram ownership is proven with a bio code before public fields can be edited (added after the audit).
5. Passwords are required after the first code sign-in; changing one needs the current password or a code (R36–R41).
6. Navbar: profile icon when signed in, a small "Creator sign in" link otherwise (R42–R44).
