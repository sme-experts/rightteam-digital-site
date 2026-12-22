/* creators.html: the creator list from Supabase.
   Signed out (or not a hirer): public_creators(), a PREVIEW of approved / live creators
     (photo, first name, niche, city, follower range; no handle, bio, brands, reels or exact numbers).
   Signed in on /hire as an active hirer: creator_profiles(), the full public profiles, with the
     Instagram followers Meta reported (the Instagram check). RT.hirer is then true and the page unlocks.
   Neither ever includes contact details, birth dates, gender or rates.
   The static list (creators-data.js, preview fields only) fills in if Supabase is slow or down:
   the page carries on with it after 2.5 seconds. Rows are matched by "key", not by handle. */
(() => {
  const RT = (window.RT = window.RT || {});
  const CFG = (RT.site && RT.site.onboarding) || (RT.onboarding) || {};
  const API = (CFG.supabaseUrl || "").replace(/\/$/, "");
  const KEY = CFG.supabaseAnonKey || "";
  RT.hirer = false;
  if (!API || !KEY) { RT.creatorsReady = Promise.resolve(); return; }

  // labels the directory filters on; the form's extra choices are left out
  const ROLES = new Set(["UGC", "Podcasts", "YouTube videos", "AI content", "Shoots & edits", "Blogging"]);
  const photoUrl = (name) => (!name ? "" : /^(https?:|assets\/)/.test(name) ? name
    : `${API}/storage/v1/object/public/creator-photos/${encodeURIComponent(name)}`);
  const staticByKey = Object.fromEntries((RT.creators || []).filter((c) => c && c.key).map((c) => [c.key, c]));
  const toCard = (c) => {
    const st = staticByKey[c.key] || {};
    return {
      ...c,
      niches: (c.niches || []).filter((n) => n && n !== "Other").length ? c.niches.filter((n) => n !== "Other") : ["Lifestyle"],
      roles: (c.roles || []).filter((r) => ROLES.has(r)),
      platforms: (c.platforms || []).length ? c.platforms : ["Instagram"],
      langs: c.langs || [], collabs: c.collabs || [],
      // a creator imported from the Google Form keeps the photo the site already had
      photo: photoUrl(c.photo) || st.photo || "",
      avatar: photoUrl(c.avatar) || st.avatar || "",
      live: true,
    };
  };

  /* the hirer's login, left by hire.html; refreshed here when it is about to run out */
  const SKEY = "rt-hire-session";
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) {}
  const ctrl = "AbortController" in window ? new AbortController() : null;
  const timer = setTimeout(() => ctrl && ctrl.abort(), 2500);
  const signal = ctrl ? ctrl.signal : undefined;
  async function hirerToken() {
    if (!session || !session.access) return "";
    if (Date.now() < session.expires - 60000) return session.access;
    try {
      const r = await fetch(`${API}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh }), signal,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.access_token) { if (r.status === 400 || r.status === 401) { localStorage.removeItem(SKEY); localStorage.removeItem("rt-hirer"); } return ""; }
      session = { ...session, access: d.access_token, refresh: d.refresh_token, expires: Date.now() + (d.expires_in || 3600) * 1000 };
      try { localStorage.setItem(SKEY, JSON.stringify(session)); } catch (e) {}
      return session.access;
    } catch (e) { return ""; }
  }
  const call = (fn, bearer) => fetch(`${API}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: KEY, Authorization: `Bearer ${bearer || KEY}`, "Content-Type": "application/json" },
    body: "{}", signal,
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  RT.creatorsReady = (async () => {
    const tok = await hirerToken();
    const full = tok ? await call("creator_profiles", tok) : null;
    if (Array.isArray(full)) {
      // a signed-in hirer: only rows with full details (a static preview row has none to show)
      RT.hirer = true;
      RT.creators = full.filter((c) => c && c.key && /^[a-z0-9._]{1,30}$/.test(c.handle || "") && c.name).map(toCard);
      return;
    }
    const rows = await call("public_creators");
    if (Array.isArray(rows) && rows.length) {
      const live = rows.filter((c) => c && /^[0-9a-f]{12}$/.test(c.key || "") && c.name).map(toCard);
      const seen = new Set(live.map((c) => c.key));
      RT.creators = live.concat((RT.creators || []).filter((c) => !seen.has(c.key)));
    }
  })().catch(() => {}).finally(() => clearTimeout(timer));
})();
