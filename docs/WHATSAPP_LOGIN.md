# Sign-in codes on WhatsApp

Creators can sign in at rightteam.in/account with a 6-digit code sent to their WhatsApp. The code comes from our Right Team business number through Interakt.

## How it works

1. A creator types their WhatsApp number on /account.
2. The page asks Supabase Auth for a phone code (`POST /auth/v1/otp`, with a CAPTCHA token).
3. Supabase makes the code and calls its **Send SMS hook**, which is our Edge Function `send-sms`, instead of an SMS company.
4. `send-sms` checks that Supabase signed the request (Standard Webhooks), then asks Interakt to send the approved authentication template `rtlogin`. The code goes in the message and in its **Copy code** button.
5. The creator pastes the code, and the page checks it with `POST /auth/v1/verify` (`type: "sms"`; Supabase uses "sms" for every phone code).

## Protections

- **Indian numbers only.** Only +91 mobiles (10 digits, starting 6 to 9) are sent to, both on the page and in the function. Codes sent to foreign numbers are a known way to run up a messaging bill.
- **Before a code is sent:**
  - a Cloudflare Turnstile CAPTCHA;
  - a 60-second wait before the page lets you resend;
  - Supabase's own SMS rate limit.
- **The function refuses requests Supabase didn't sign,** including requests more than 5 minutes old, which blocks replays.
- **Phone numbers and codes are never written to the function's logs.** Only Interakt's error text is logged, so problems such as an empty wallet show up.
- **If Interakt refuses, Supabase gets a clear error,** so the page says the code couldn't be sent instead of waiting for nothing.

## One-time setup

### Interakt (done)
- The number and the business profile are set up.
- The template `rtlogin` is approved:
  - category Authentication, English;
  - copy-code button, security line, 10-minute expiry.
- Keep a little balance in the Interakt wallet. Each login message is charged.

### Supabase
1. **Edge Functions → Secrets.** Add these. Never put them in the repo or in chat.

   | Name | Value |
   |---|---|
   | `INTERAKT_API_KEY` | Interakt → Settings → Developer Setting |
   | `SEND_SMS_HOOK_SECRET` | from step 3 below (`v1,whsec_…`) |
   | `WA_TEMPLATE` | optional; default `rtlogin` |
   | `WA_TEMPLATE_LANG` | optional; default `en` |

2. **Deploy `send-sms` with JWT verification OFF.** Supabase Auth signs the request itself.
   - Dashboard: Edge Functions → Deploy a new function → name `send-sms` → paste `supabase/functions/send-sms/index.ts` → turn off "Verify JWT".
   - Or CLI: `supabase functions deploy send-sms --no-verify-jwt`
3. **Authentication → Auth Hooks → Add hook → Send SMS hook.**
   - Type: **HTTPS**
   - URL: `https://yucjszatcjmobpyetqjg.supabase.co/functions/v1/send-sms`
   - Click **Generate secret**, copy it into the `SEND_SMS_HOOK_SECRET` secret, then save the hook.
4. **Authentication → Sign In / Providers → Phone → Enable.**
   - Set OTP expiry to `600` and length to `6`.
   - The hook replaces the SMS provider. If the form still asks for provider keys, it doesn't use them while the hook is on.
5. **Authentication → Rate Limits:** set SMS sent per hour to about `100`.
6. **Switch phone codes on for the page.** In the SQL Editor:

   ```sql
   update public.feature_flags set enabled = true
   where key = 'accounts_signin_phone';
   ```

   To switch them off again, run the same line with `false`. The page then offers email codes only.

## Testing it live

While `accounts_open` is still false, only testers can get past sign-in. Codes are still sent to anyone who asks.

1. Open rightteam.in/account → **Get a sign-in code** → your own WhatsApp number.
2. A WhatsApp message from Right Team should arrive within a few seconds. Tap **Copy code**, paste it, and continue.
3. If nothing arrives:
   - **Edge Functions → send-sms → Logs** shows the reason: `Interakt refused 4xx …` or `INTERAKT_API_KEY is not set`.
   - **Authentication → Logs** shows hook errors, for example a wrong secret.
   - Interakt's inbox also shows whether the message went out.

## Offline tests

The function only uses web-standard APIs, so it runs in Node with a stand-in for `Deno`. Tested cases:
- a valid send (exact Interakt body: the code in both the body and the button);
- a forged signature, an old timestamp, a missing signature, a changed body;
- a GET request;
- US and UK numbers;
- a code that isn't digits;
- Interakt answers: refused, rate-limited, unreachable;
- missing secrets;
- template override from secrets.

## The join form (rightteam.in/join, step 1)

New creators prove their number on step 1 while the switch `join_code_required` is on (`supabase/migrations/20261222000000_join_code.sql`):
- **+91 numbers:** a code on WhatsApp. This uses the same Send SMS hook and template as above.
- **Other countries:** a code by email. That email becomes theirs.
- **Email box:** step 1 has an optional email box ("We'll send sign-in codes here too"). The thank-you screen no longer asks for an email.
- **Server check:** the join only goes through with a matching sign-in. A trigger on `creator_private` refuses anything else, and refuses a number that has already joined.
- **Account link:** the new profile is linked to that sign-in at once, so /account only asks them to set a password.
- **Already joined:** if the number has already joined, step 1 says so and links to /account.

Switch it on and off:

```sql
update public.feature_flags set enabled = true  where key = 'join_code_required';   -- on
update public.feature_flags set enabled = false where key = 'join_code_required';   -- off: joins work as before
```

Compare Form health for a week before and after switching on. A code adds a step, so some people may leave step 1.
