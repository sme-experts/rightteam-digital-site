// Instagram check (Supabase Edge Function "instagram").
// Looks up Instagram handles with Meta's Business Discovery API and stores the result
// in public.ig_lookups (migrations 20261202000000_instagram_check.sql, 20261208000000_short_form.sql,
// 20261209000000_join_end.sql, 20261216000000_ig_gate_device.sql).
//
// POST { action: "check", handle, device } anyone (join form). A found profile is reused for a day;
//                                          "not found" is never reused (someone may have just switched
//                                          to a Creator account). Limited per device, per IP and for the
//                                          whole site (ig_check_gate). device = random id the form keeps.
// POST { action: "picture", id }          anyone (join form, right after Join). Saves that creator's
//                                          Instagram picture into our storage; only for a creator who
//                                          joined in the last hour and has no photo yet.
// POST { action: "refresh", handles: [] } reviewers only (Authorization: their login). Max 25.
// POST { action: "verify" }                a signed-in creator (Authorization: their login). Reads a FRESH
//                                          bio for their open bio-code check (start_ig_check) and passes it
//                                          to ig_check_finish. Answers status: passed / missing / expired /
//                                          one_profile / no_profile / not_found / slow_down / unavailable.
// POST { action: "cron" }                  header x-cron-key = IG_CRON_SECRET. Every hour:
//                                          1. deletes lookups of handles that never registered, 30 h old
//                                          2. saves pictures the form's "picture" call missed
//                                          3. refreshes 15 stale handles
//
// "check" answers with status:
//   found       + username, name, followers, media_count, bio, picture (Meta's link, shown on the form)
//   not_found   no Creator/Business account with that name (misspelt, or a personal account)
//   slow_down   + retry_after (seconds): this device or IP checked too often; the form asks them to wait
//   busy / unavailable / invalid    anything else: the form treats these as "Instagram isn't responding"
//
// Nothing is copied at lookup time: the picture is saved only after the creator joins
// (Meta's picture links expire after some days, so we keep our own copy in creator-uploads/pending/).
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets), never in the repo:
//   META_ACCESS_TOKEN   token with instagram_basic + instagram_manage_insights + pages_show_list + pages_read_engagement
//   META_IG_USER_ID     the ID of OUR Instagram professional account (not the creators')
//   META_GRAPH_VERSION  optional, e.g. v24.0
//   IG_CRON_SECRET      optional, any long random string, for the scheduled refresh
// Deploy with JWT verification OFF (the site uses a publishable key, not a JWT):
//   supabase functions deploy instagram --no-verify-jwt

const GRAPH = Deno.env.get("META_GRAPH_VERSION") || "v24.0";
const IG_ID = Deno.env.get("META_IG_USER_ID") || "";
const TOKEN = Deno.env.get("META_ACCESS_TOKEN") || "";
const CRON = Deno.env.get("IG_CRON_SECRET") || "";
const SB = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
const SERVICE = Deno.env.get("RT_SERVICE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const ORIGINS = ["https://rightteam.in", "https://www.rightteam.in", "http://localhost:5510"];
const HANDLE = /^[a-z0-9._]{1,30}$/;
const DEVICE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FRESH_FOUND_MS = 24 * 3600 * 1000;    // follower counts don't need to be fresher than a day
const PURGE_AFTER_HOURS = 30;               // 24 h of reuse by the form + 6 h for tabs left open
const PICTURES_PER_RUN = 10;                // the form saves most pictures itself; the job only catches misses
const META_TIMEOUT_MS = 8000;               // Business Discovery usually answers in 1-2 s
const PIC_TIMEOUT_MS = 8000;                // profile pictures are ~20-60 KB
const PIC_MAX_BYTES = 3 * 1024 * 1024;      // same 3 MB limit as the creator-uploads bucket
const RETRY_WAIT_MS = 1000;                 // one retry for a brief Meta / network failure
const MEDIA_LIMIT = 12;                     // enough recent posts for averages, one page of results

type Post = { url: string; likes: number; comments: number; type: string };
type Result = {
  handle: string; status: string; username?: string; name?: string; followers?: number; media_count?: number;
  bio?: string; picture?: string;
};

const cors = (req: Request) => {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-cron-key",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
};
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });

const keyHeaders = (key: string, bearer?: string): Record<string, string> => {
  const h: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (bearer) h.Authorization = `Bearer ${bearer}`;
  else if (!key.startsWith("sb_")) h.Authorization = `Bearer ${key}`; // legacy JWT keys
  return h;
};
async function rpc(fn: string, body: unknown, key = SERVICE, bearer?: string) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: "POST", headers: keyHeaders(key, bearer), body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${(j && j.message) || ""}`);
  return j;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const timed = (url: string | URL, ms: number, init: RequestInit = {}) => {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { ...init, signal: ctl.signal }).finally(() => clearTimeout(t));
};

export const normHandle = (v: unknown) => {
  let s = String(v ?? "").trim().replace(/\s+/g, "");
  const m = s.match(/(?:instagram\.com|instagr\.am)\/(?:stories\/)?([^/?#]+)/i);
  if (m) s = /^(p|reel|reels|tv|explore|accounts)$/i.test(m[1]) ? "" : m[1]; // a post link has no handle in it
  return s.replace(/^@+/, "").replace(/[/?#].*$/, "").toLowerCase();
};

// IPs and device ids are only ever stored hashed (with a secret, so the hash can't be reversed by guessing)
async function hash(kind: string, value: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${kind}:${CRON}:${value}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
const hashIp = (req: Request) =>
  hash("rt-ig", (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim());
// the form's random device id; anything else (an old cached form, a made-up value) counts as no device
const hashDevice = (v: unknown) => (typeof v === "string" && DEVICE.test(v) ? hash("rt-ig-dev", v.toLowerCase()) : Promise.resolve(null));

// Averages from the latest posts. Likes can be hidden by the owner: those posts are left out.
export function stats(followers: number, media: Array<Record<string, unknown>>) {
  const posts: Post[] = media
    .filter((m) => typeof m.permalink === "string" && /^https:\/\/www\.instagram\.com\//.test(m.permalink as string))
    .map((m) => ({ url: m.permalink as string, likes: Number(m.like_count ?? NaN), comments: Number(m.comments_count ?? 0), type: String(m.media_type || "") }));
  const counted = posts.filter((p) => Number.isFinite(p.likes));
  const avg = (k: "likes" | "comments") => (counted.length ? Math.round(counted.reduce((s, p) => s + p[k], 0) / counted.length) : null);
  const avg_likes = avg("likes"), avg_comments = avg("comments");
  const engagement = followers > 0 && avg_likes !== null ? Math.round(((avg_likes + (avg_comments || 0)) / followers) * 10000) / 100 : null;
  const times = media.map((m) => Date.parse(String(m.timestamp || ""))).filter(Number.isFinite).sort((a, b) => a - b);
  const weeks = times.length > 1 ? (times[times.length - 1] - times[0]) / (7 * 864e5) : 0;
  const posts_per_week = weeks > 0 ? Math.round(((times.length - 1) / weeks) * 10) / 10 : null;
  const top_posts = [...counted].sort((a, b) => b.likes + b.comments - (a.likes + a.comments)).slice(0, 3);
  return { avg_likes, avg_comments, engagement, posts_per_week, top_posts };
}

// Copy Meta's profile picture into our private bucket. Returns the path, or null on any failure
// (the hourly job tries again, with a fresh link from Meta if the old one expired).
async function copyPicture(url: string): Promise<string | null> {
  try {
    const r = await timed(url, PIC_TIMEOUT_MS);
    const type = (r.headers.get("content-type") || "").split(";")[0];
    const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string, string>)[type];
    if (!r.ok || !ext) return null;
    const body = new Uint8Array(await r.arrayBuffer());
    if (!body.length || body.length > PIC_MAX_BYTES) return null;
    const path = `pending/${crypto.randomUUID()}.${ext}`;
    const h = keyHeaders(SERVICE);
    const up = await fetch(`${SB}/storage/v1/object/creator-uploads/${path}`, {
      method: "POST", headers: { ...h, "Content-Type": type, "x-upsert": "false" }, body,
    });
    return up.ok ? path : null;
  } catch (err) {
    console.error("picture copy failed", err);
    return null;
  }
}

// one Business Discovery call (retried once if Meta or the network has a brief problem).
// Returns found / not_found, or throws for anything else.
async function lookup(handle: string): Promise<Result> {
  const u = new URL(`https://graph.facebook.com/${GRAPH}/${IG_ID}`);
  u.searchParams.set("fields", `business_discovery.username(${handle}){username,name,biography,website,profile_picture_url,` +
    `followers_count,follows_count,media_count,media.limit(${MEDIA_LIMIT}){like_count,comments_count,timestamp,permalink,media_type}}`);
  u.searchParams.set("access_token", TOKEN);

  let r: Response | null = null, j: Record<string, any> = {};
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      r = await timed(u, META_TIMEOUT_MS);
      j = await r.json().catch(() => ({}));
      const e = j.error || {};
      const transient = r.status >= 500 || e.is_transient === true || [1, 2].includes(e.code);
      if (!transient) break;
    } catch (err) {
      if (attempt === 1) throw Object.assign(new Error(`Meta unreachable: ${err}`), { kind: "meta" });
    }
    if (attempt === 0) await sleep(RETRY_WAIT_MS);
  }

  const bd = j && j.business_discovery;
  if (r && r.ok && bd) {
    const followers = bd.followers_count ?? 0;
    const s = stats(followers, (bd.media && bd.media.data) || []);
    const rec = {
      username: bd.username, name: bd.name || "", followers: bd.followers_count ?? null, follows: bd.follows_count ?? null,
      media_count: bd.media_count ?? null, bio: bd.biography || "", website: bd.website || "",
      pic_url: bd.profile_picture_url || "", ...s,
    };
    await rpc("ig_record", { p_handle: handle, p_status: "found", p: rec });
    return { handle, status: "found", username: bd.username, name: bd.name || "", followers: bd.followers_count,
             media_count: bd.media_count, bio: bd.biography || "", picture: bd.profile_picture_url || "" };
  }
  const e = (j && j.error) || {};
  // 110 / 2207013 = no Business or Creator account with that username (wrong handle, or a personal account)
  if (e.code === 110 || e.error_subcode === 2207013 || /cannot find|invalid user|does not exist/i.test(e.message || "")) {
    await rpc("ig_record", { p_handle: handle, p_status: "not_found", p: {} });
    return { handle, status: "not_found" };
  }
  if ([4, 17, 32, 613, 80002].includes(e.code)) throw Object.assign(new Error("Meta rate limit"), { kind: "busy" });
  if (e.code === 190) throw Object.assign(new Error("Meta token expired or invalid"), { kind: "config" });
  throw Object.assign(new Error(`Meta error ${e.code || (r && r.status)}: ${e.message || ""}`), { kind: "meta" });
}

const pub = (row: Record<string, unknown>, handle: string): Result => ({
  handle, status: String(row.status), username: row.username as string, name: row.name as string,
  followers: row.followers as number, media_count: row.media_count as number,
  bio: (row.bio as string) || "", picture: (row.pic_url as string) || "",
});

// a found profile is reused for a day; "not found" is always asked again (they may have just switched)
export const fresh = (row: Record<string, unknown> | null, now = Date.now()) => {
  if (!row || row.status !== "found") return false;
  return now - Date.parse(String(row.checked_at)) < FRESH_FOUND_MS;
};

// Save one creator's Instagram picture and attach it. If Meta's link has expired and we may
// look the handle up again (the hourly job, not the public form), fetch a fresh link and retry once.
type Due = { id: string; handle: string; pic_url: string };
async function savePicture(d: Due, mayRelookup: boolean): Promise<string> {
  let path = await copyPicture(d.pic_url);
  if (!path && mayRelookup) {
    const res = await refreshMany([d.handle], "cron");
    if (res[0] && res[0].status === "found" && res[0].picture) path = await copyPicture(res[0].picture);
  }
  if (!path) return "failed";
  return (await rpc("set_creator_photo", { p_id: d.id, p_path: path })) === true ? "saved" : "skipped";
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// several handles in a row, stopping politely at Meta's limits
async function refreshMany(handles: string[], who: string) {
  const out: Result[] = [];
  for (const h of handles) {
    if (!HANDLE.test(h)) { out.push({ handle: h, status: "invalid" }); continue; }
    const gate = await rpc("ig_check_gate", { p_ip_hash: who, p_device_hash: null, p_public: false });
    if (!gate || gate.result !== "ok") { out.push({ handle: h, status: "busy" }); break; }
    try { out.push(await lookup(h)); }
    catch (err) {
      const kind = (err as { kind?: string }).kind || "error";
      out.push({ handle: h, status: kind });
      if (kind === "busy" || kind === "config") break;
    }
  }
  return out;
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "POST only" }, 405);
  if (!IG_ID || !TOKEN || !SB || !SERVICE) return json(req, { status: "unavailable" }, 503);
  const body = await req.json().catch(() => ({}));

  try {
    if (body.action === "check") {
      const handle = normHandle(body.handle);
      if (!HANDLE.test(handle)) return json(req, { handle, status: "invalid" }, 400);
      const cached = await rpc("ig_get", { p_handle: handle });
      if (fresh(cached)) return json(req, pub(cached, handle));
      const gate = await rpc("ig_check_gate", { p_ip_hash: await hashIp(req), p_device_hash: await hashDevice(body.device), p_public: true });
      if (gate && (gate.result === "device" || gate.result === "ip")) {
        return json(req, { handle, status: "slow_down", retry_after: Number(gate.wait) || 60 }, 429);
      }
      if (!gate || gate.result !== "ok") return json(req, { handle, status: "busy" }, 429);
      try { return json(req, await lookup(handle)); }
      catch (err) { console.error(err); return json(req, { handle, status: "unavailable" }, 503); }
    }

    if (body.action === "picture") {
      const id = String(body.id || "");
      if (!UUID.test(id)) return json(req, { status: "invalid" }, 400);
      const due: Due[] = await rpc("ig_pictures_due", { p_id: id, p_limit: 1 });
      if (!due.length) return json(req, { status: "skipped" });      // already saved, too old, or not ours to save
      return json(req, { status: await savePicture(due[0], false) });
    }

    if (body.action === "refresh") {
      const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const key = req.headers.get("apikey") || ANON;
      const ok = auth && key ? await rpc("is_admin", {}, key, auth).catch(() => false) : false;
      if (ok !== true) return json(req, { error: "Reviewers only" }, 403);
      const list = (Array.isArray(body.handles) ? body.handles : []).map(normHandle).slice(0, 25);
      return json(req, { results: await refreshMany(list, "admin") });
    }

    if (body.action === "verify") {
      const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const key = req.headers.get("apikey") || ANON;
      if (!auth || !key) return json(req, { status: "signin" }, 401);
      // the open check belongs to whoever this login is; the database decides, not the request body
      const ck = await rpc("ig_check_pending", {}, key, auth).catch(() => null);
      if (!ck || !ck.id) return json(req, { status: "expired" });
      const gate = await rpc("ig_check_gate", { p_ip_hash: await hashIp(req), p_device_hash: null, p_public: true });
      if (gate && (gate.result === "device" || gate.result === "ip")) {
        return json(req, { status: "slow_down", retry_after: Number(gate.wait) || 60 }, 429);
      }
      if (!gate || gate.result !== "ok") return json(req, { status: "slow_down", retry_after: 60 }, 429);
      let found: Result;
      try { found = await lookup(String(ck.handle)); }               // never the day-old cache: the code was just added
      catch (err) { console.error(err); return json(req, { status: "unavailable" }, 503); }
      if (found.status !== "found") return json(req, { status: "not_found" });
      return json(req, { status: await rpc("ig_check_finish", { p_id: ck.id, p_bio: found.bio || "" }) });
    }

    if (body.action === "cron") {
      if (!CRON || req.headers.get("x-cron-key") !== CRON) return json(req, { error: "Forbidden" }, 403);
      // each part runs even if an earlier one fails, so one problem doesn't stop the others
      const out: Record<string, unknown> = {};
      try { out.purged = await rpc("purge_stale_lookups", { p_hours: PURGE_AFTER_HOURS }); }
      catch (err) { console.error(err); out.purged = "error"; }
      try {
        const due: Due[] = await rpc("ig_pictures_due", { p_limit: PICTURES_PER_RUN });
        const pics: string[] = [];
        for (const d of due) pics.push(await savePicture(d, true));
        out.pictures = pics;
      } catch (err) { console.error(err); out.pictures = "error"; }
      try {
        const stale: string[] = await rpc("ig_stale", { p_limit: 15 });
        out.results = await refreshMany(stale, "cron");
      } catch (err) { console.error(err); out.results = "error"; }
      return json(req, out);
    }

    return json(req, { error: "Unknown action" }, 400);
  } catch (err) {
    console.error(err);
    return json(req, { error: "Something went wrong" }, 500);
  }
});
