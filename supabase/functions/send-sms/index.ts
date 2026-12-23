// Sign-in codes on WhatsApp (Supabase Edge Function "send-sms").
// Supabase Auth calls this through its "Send SMS hook" instead of an SMS company whenever it
// sends a phone code (rightteam.in/join, /hire). We pass the code to Interakt, which sends our
// approved WhatsApp authentication template (copy-code button) from the Right Team number.
// Setup and switch-on steps: docs/WHATSAPP_LOGIN.md.
//
// Request (from Supabase Auth, signed per the Standard Webhooks spec):
//   headers webhook-id, webhook-timestamp, webhook-signature ("v1,<base64>", space-separated list)
//   body    { user: { phone: "919876543210", ... }, sms: { otp: "123456" } }
// Answer: 200 {} when Interakt accepted the message; otherwise { error: { http_code, message } },
// which Supabase passes on, so the page says the code couldn't be sent instead of waiting.
//
// Only Indian numbers (+91, 10 digits starting 6-9) are sent to: codes to other countries are a
// known way to run up a messaging bill. Phone numbers and codes are never written to the logs.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets), never in the repo:
//   SEND_SMS_HOOK_SECRET  from Authentication -> Auth Hooks -> Send SMS hook ("v1,whsec_...")
//   INTERAKT_API_KEY      Interakt -> Settings -> Developer Setting
//   WA_TEMPLATE           optional, default "rtlogin" (the approved authentication template)
//   WA_TEMPLATE_LANG      optional, default "en"
// Deploy with JWT verification OFF (Supabase Auth signs the request itself):
//   supabase functions deploy send-sms --no-verify-jwt

const INTERAKT_URL = "https://api.interakt.ai/v1/public/message/";
const MAX_SKEW_S = 5 * 60;          // Standard Webhooks: refuse requests older or newer than 5 minutes
const INTERAKT_TIMEOUT_MS = 8000;   // the whole Interakt call, including any part that finishes in the background
const ANSWER_BY_MS = 2500;          // Supabase holds the creator's "Send code" tap open while it waits for this hook
                                    // (and gives up at about 5 s): after 2.5 s we answer OK and let Interakt finish
                                    // in the background. Quick refusals (no credit, bad number) still come back as errors.

const env = (k: string) => (Deno.env.get(k) || "").trim();

const reply = (status: number, message?: string) =>
  new Response(JSON.stringify(message ? { error: { http_code: status, message } } : {}), {
    status, headers: { "Content-Type": "application/json" },
  });

const b64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function sameText(a: string, b: string) {   // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Standard Webhooks: HMAC-SHA256 over "{id}.{timestamp}.{raw body}" with the base64 secret
export async function verify(secret: string, headers: Headers, body: string, now = Date.now()) {
  const id = headers.get("webhook-id") || "", ts = headers.get("webhook-timestamp") || "";
  const sigs = (headers.get("webhook-signature") || "").split(" ").filter(Boolean);
  if (!secret || !id || !ts || !sigs.length) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > MAX_SKEW_S) return false;
  let raw: Uint8Array;
  try { raw = unb64(secret.replace(/^v1,/, "").replace(/^whsec_/, "")); } catch { return false; }
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return sigs.some((s) => { const [v, sig] = s.split(","); return v === "v1" && !!sig && sameText(sig, want); });
}

// "919876543210" / "+91 98765 43210" -> "9876543210"; anything that isn't an Indian mobile -> ""
export function indianMobile(phone: unknown) {
  const d = String(phone || "").replace(/\D/g, "");
  const m = d.match(/^(?:91)?([6-9]\d{9})$/);
  return m ? m[1] : "";
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return reply(405, "Method not allowed");
  const body = await req.text();
  if (!(await verify(env("SEND_SMS_HOOK_SECRET"), req.headers, body))) return reply(401, "Invalid signature");

  let p: { user?: { phone?: string; new_phone?: string }; sms?: { otp?: string } };
  try { p = JSON.parse(body); } catch { return reply(400, "Invalid request"); }
  const otp = String(p.sms?.otp || "");
  if (!/^\d{4,10}$/.test(otp)) return reply(400, "Invalid request");
  // adding a number to a login that signed in by email (rightteam.in/hire): Supabase sends the code
  // for the NEW number, which the hook gets as user.new_phone while user.phone is still empty or old
  const mobile = indianMobile(p.user?.new_phone || p.user?.phone);
  if (!mobile) return reply(400, "Codes on WhatsApp work for Indian numbers (+91) only.");

  const apiKey = env("INTERAKT_API_KEY").replace(/^Basic\s+/i, "");
  if (!apiKey) { console.error("send-sms: INTERAKT_API_KEY is not set"); return reply(500, "Couldn't send the code."); }

  const sending = sendTemplate(apiKey, mobile, otp);
  const slow = new Promise<"slow">((res) => setTimeout(() => res("slow"), ANSWER_BY_MS));
  const first = await Promise.race([sending, slow]);
  if (first === "slow") {
    // keep the function alive until Interakt answers; its result is logged there
    const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    rt?.waitUntil?.(sending);
    return reply(200);
  }
  return first;
}

// Interakt's Send Template API; resolves to the answer for Supabase (never throws)
async function sendTemplate(apiKey: string, mobile: string, otp: string): Promise<Response> {
  const t0 = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), INTERAKT_TIMEOUT_MS);
  try {
    const r = await fetch(INTERAKT_URL, {
      method: "POST", signal: ctrl.signal,
      headers: { Authorization: `Basic ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        countryCode: "+91", phoneNumber: mobile, type: "Template", callbackData: "rt-login",
        // an authentication template needs the same code in the body and in the copy-code button
        template: { name: env("WA_TEMPLATE") || "rtlogin", languageCode: env("WA_TEMPLATE_LANG") || "en",
          bodyValues: [otp], buttonValues: { "0": [otp] } },
      }),
    });
    const d = await r.json().catch(() => ({}));
    const ms = Date.now() - t0;
    if (ms > ANSWER_BY_MS) console.log("send-sms: Interakt slow", ms, "ms", r.ok && d && d.result === true ? "sent" : "refused");
    if (r.ok && d && d.result === true) return reply(200);
    // log what Interakt said (no number, no code) so a missing wallet balance or template is visible
    console.error("send-sms: Interakt refused", r.status, String((d && d.message) || "").slice(0, 200));
    return reply(r.status === 429 ? 429 : 502, "Couldn't send the code on WhatsApp. Please try again in a minute.");
  } catch (err) {
    console.error("send-sms: Interakt unreachable", (err as Error).name);
    return reply(504, "Couldn't send the code on WhatsApp. Please try again in a minute.");
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(handler);
