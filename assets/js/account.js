/* Creators sign in and manage their own profile (docs/CREATOR_ACCOUNTS_PRD.md). Runs on /join, the one
   creator page: join.js shows the join form unless this device is signed in or the address ends in
   #signin / #profile / #settings / #card / #signout (RT_JOIN_MODE "account"); then this file draws into #acMain.
   (/account forwards to /join#signin.)
   Talks to Supabase with the creator's own login; every rule lives in the database
   (supabase/migrations/20261219000000_creator_accounts.sql, 20261220000000_account_passwords.sql):
     POST /auth/v1/otp, /auth/v1/verify          first sign-in and "forgot password": a code
     POST /auth/v1/token?grant_type=password     usual sign-in: number (or email) + password
     PUT  /auth/v1/user                          set or change the password
     GET  /auth/v1/reauthenticate                a code to change the password without the old one
     POST /rest/v1/rpc/account_options, account_state, claim_my_profile, my_profile, update_my_profile,
          cancel_my_edit, set_my_listing_hidden, start_ig_check, request_profile_deletion, cancel_profile_deletion
     POST /storage/v1/object/creator-uploads/pending/<uuid>.jpg   a new photo, waiting for review
     POST /functions/v1/instagram {action:"verify"}             reads a fresh bio for the bio-code check
   The navbar on other pages only reads a name + picture this page leaves in localStorage ("rt-creator");
   it never sees the login itself. */
(() => {
  const CFG = (window.RT && RT.site && RT.site.onboarding) || {};
  const API = (CFG.supabaseUrl || "").replace(/\/$/, "");
  const KEY = CFG.supabaseAnonKey || "";
  const TS_KEY = CFG.turnstileSiteKey || "";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s = "") => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : String(n || 0));
  const day = (t) => (t ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
  const view = $("#acView"), loading = $("#acLoading");

  /* ---------------- lists (same as the join form and the database's _join_lists) ---------------- */
  const L = {
    niches: ["Fashion & Beauty", "Lifestyle", "Food", "Travel", "Health & Fitness", "Tech", "Business", "Finance & Education", "Parenting", "Comedy", "Gaming", "City & Local",
      "Pets & Animals", "Music & Dance", "Art & DIY", "Sports", "Cars & Bikes", "Home & Decor", "Photography", "Movies & Entertainment", "Spiritual & Devotional"],
    platforms: ["YouTube", "Facebook", "Snapchat", "X", "LinkedIn", "Podcasts"],
    roles: ["Influencer / content creator", "YouTube videos", "UGC", "Shoots & edits", "Podcasts", "AI content", "Blogging"],
    collabs: ["Paid collabs", "Long-term partnerships", "Influencer campaigns", "Events", "UGC without posting", "Podcasts", "Barter", "Affiliate"],
    genders: ["Female", "Male", "Non-binary", "Prefer not to say"],
    bands: [["not_yet", "Haven't charged yet"], ["under_2k", "Under ₹2K"], ["2k_5k", "₹2K–5K"], ["5k_10k", "₹5K–10K"], ["10k_25k", "₹10K–25K"], ["25k_50k", "₹25K–50K"], ["50k_plus", "₹50K+"]],
    states: ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"],
    countries: ["India", "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cambodia", "Cameroon", "Canada", "Cape Verde", "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros", "Congo", "Costa Rica", "Côte d'Ivoire", "Croatia", "Cuba", "Cyprus", "Czechia", "Democratic Republic of the Congo", "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji", "Finland", "France", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras", "Hong Kong", "Hungary", "Iceland", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg", "Macao", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan", "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Qatar", "Romania", "Russia", "Rwanda", "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino", "São Tomé and Príncipe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"],
  };
  const bandText = (v) => (L.bands.find((b) => b[0] === v) || [, ""])[1];

  const I = {
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
    card: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 15h8M8 11h8"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="M12 2l3 7h7l-6 4 2 8-6-5-6 5 2-8-6-4h7z"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M4 12h16M12 4v16"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  };

  // on /join: wait in the background while the join form is showing
  const EMBED = !!document.getElementById("joinForm");
  if (EMBED && window.RT_JOIN_MODE !== "account") {
    // just signed out: say so over the join form
    try {
      if (sessionStorage.getItem("rt-acct-out")) {
        sessionStorage.removeItem("rt-acct-out");
        const t = document.getElementById("toast");
        if (t) { t.textContent = "Signed out."; t.hidden = false; setTimeout(() => { t.hidden = true; }, 3200); }
      }
    } catch (e) {}
    return;
  }
  if (EMBED) {
    document.body.dataset.page = "account"; document.body.classList.add("ac-body");
    const m = document.getElementById("acMain"); if (m) m.hidden = false;
  }
  // a fresh page (with the header redrawn) instead of swapping screens, once the sign-in state changes on /join
  // (a change of #hash alone doesn't reload a page, so set the address first, then reload)
  const freshPage = (hash = "") => { history.replaceState(null, "", location.pathname + hash); location.reload(); };
  if (!API || !KEY) { loading.innerHTML = "<span>Profile management isn't set up on this site yet.</span>"; return; }

  /* ---------------- session (kept on this device until they sign out) ---------------- */
  const SKEY = "rt-acct-session", MKEY = "rt-creator";
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) {}
  const saveSession = (s) => { session = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) {} };
  const fromAuth = (d) => ({ access: d.access_token, refresh: d.refresh_token, expires: Date.now() + (d.expires_in || 3600) * 1000,
    phone: d.user && d.user.phone ? "+" + String(d.user.phone).replace(/^\+/, "") : "", email: (d.user && d.user.email) || "" });
  // the navbar marker: a first name and a picture link, nothing that signs anyone in
  const mark = (p) => { try { p ? localStorage.setItem(MKEY, JSON.stringify({ name: p.name || "", avatar: p.avatar || "" })) : localStorage.removeItem(MKEY); } catch (e) {} };

  class ApiError extends Error { constructor(msg, hint, status) { super(msg); this.hint = hint || ""; this.status = status || 0; } }
  const authMsg = (d) => d.error_description || d.msg || d.message || "";
  /* ---------------- CAPTCHA (Cloudflare Turnstile): sending codes, signing in and signing up ----------------
     Supabase checks the token itself (Attack Protection), so a bot can't skip it by calling the API directly.
     Invisible for most people; a small check appears only when Cloudflare wants one. Each token works once. */
  let tsLoad = null, tsWidget = null, tsWait = null;
  const capErr = (m) => new ApiError(m, "captcha", 0);
  const loadTurnstile = () => tsLoad || (tsLoad = new Promise((res, rej) => {
    if (window.turnstile) return res();
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true;
    s.onload = () => res();
    s.onerror = () => { tsLoad = null; rej(capErr("Couldn't load the security check. Check your connection and try again.")); };
    document.head.appendChild(s);
  }));
  async function captcha() {
    await loadTurnstile();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => finish(reject, capErr("The security check took too long. Please try again.")), 90000);
      const finish = (fn, v) => { clearTimeout(t); tsWait = null; fn(v); };
      tsWait = { ok: (v) => finish(resolve, v), bad: (e) => finish(reject, e) };
      if (tsWidget === null) {
        tsWidget = window.turnstile.render("#acCaptcha", {
          sitekey: TS_KEY, execution: "execute", appearance: "interaction-only", action: "account",
          callback: (tok) => tsWait && tsWait.ok(tok),
          "error-callback": () => { tsWait && tsWait.bad(capErr("The security check didn't pass. Please try again.")); return true; },
          "timeout-callback": () => tsWait && tsWait.bad(capErr("The security check timed out. Please try again.")),
        });
      } else window.turnstile.reset(tsWidget);
      window.turnstile.execute(tsWidget);
    });
  }
  const NEEDS_CAPTCHA = /^(otp|signup|token\?grant_type=password)/;
  // a refused or failed check gets its own message instead of "wrong password"
  const capMsg = (err) => err.code === "captcha" ? err.message
    : /captcha/i.test(err.code + " " + err.message) ? "The security check didn't pass. Please try again." : "";

  async function authCall(method, path, body, bearer) {
    if (TS_KEY && body && NEEDS_CAPTCHA.test(path)) body = { ...body, gotrue_meta_security: { captcha_token: await captcha() } };
    const h = { apikey: KEY };
    if (body) h["Content-Type"] = "application/json";
    if (bearer) h.Authorization = `Bearer ${bearer}`;
    const r = await fetch(`${API}/auth/v1/${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(authMsg(d) || `Request failed (${r.status})`, d.error_code || d.code || "", r.status);
    return d;
  }
  async function token() {
    if (!session) throw new ApiError("signed-out", "signin");
    if (Date.now() > session.expires - 60000) {
      try { const keep = { phone: session.phone, email: session.email }; const n = fromAuth(await authCall("POST", "token?grant_type=refresh_token", { refresh_token: session.refresh })); saveSession({ ...n, phone: n.phone || keep.phone, email: n.email || keep.email }); }
      catch (e) { signedOut("Your session ended. Please sign in again."); throw new ApiError("signed-out", "signin"); }
    }
    return session.access;
  }
  async function rpc(fn, body = {}, anon = false) {
    const h = { apikey: KEY, "Content-Type": "application/json" };
    if (!anon && session) h.Authorization = `Bearer ${await token()}`;
    const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    if (r.status === 401) { signedOut("Your session ended. Please sign in again."); throw new ApiError("signed-out", "signin", 401); }
    if (!r.ok) {
      const hint = (d && d.hint) || "";
      if (hint === "signin") { signedOut("Please sign in again."); }
      throw new ApiError((d && d.message) || `Request failed (${r.status})`, hint, r.status);
    }
    return d;
  }

  /* ---------------- toast + sheet ---------------- */
  let toastT;
  function toast(msg, bad = false) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false; t.classList.toggle("is-bad", bad);
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 3200);
  }
  const sheet = $("#sheet"), sheetOv = $("#sheetOv");
  let lastFocus = null;
  function openSheet(html, onReady) {
    lastFocus = document.activeElement;
    sheet.innerHTML = `<div class="ac-grab" aria-hidden="true"></div>${html}`;
    sheet.hidden = false; sheetOv.hidden = false;
    requestAnimationFrame(() => { sheet.classList.add("is-open"); sheetOv.classList.add("is-open"); });
    document.body.classList.add("ac-noscroll");
    onReady && onReady(sheet);
    const f = sheet.querySelector("input, textarea, select, button"); f && f.focus({ preventScroll: true });
  }
  function closeSheet() {
    sheet.classList.remove("is-open"); sheetOv.classList.remove("is-open");
    document.body.classList.remove("ac-noscroll");
    setTimeout(() => { sheet.hidden = true; sheetOv.hidden = true; sheet.innerHTML = ""; }, 220);
    lastFocus && lastFocus.focus && lastFocus.focus({ preventScroll: true });
  }
  sheetOv.addEventListener("click", closeSheet);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) closeSheet(); });
  sheet.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeSheet(); });

  const show = (html) => { loading.hidden = true; view.hidden = false; view.innerHTML = html; window.scrollTo(0, 0); };
  const busy = (btn, on, text) => { if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.textContent = text || "Please wait…"; btn.disabled = true; } else { btn.textContent = btn.dataset.t || btn.textContent; btn.disabled = false; } };
  const errBox = (form, msg) => { const e = $(".ac-err", form); if (e) { e.textContent = msg; e.hidden = !msg; } };

  /* ---------------- passwords (R38): checked here, length also enforced by Supabase ---------------- */
  const COMMON = /^(password|123456|qwerty|india|iloveyou|welcome|admin|abc123|111111|letmein)/i;
  function pwRules(pw, who) {
    const digits = (who.phone || "").replace(/\D/g, "").slice(-10);
    const handle = (who.handle || "").toLowerCase();
    const low = pw.toLowerCase();
    return [
      ["At least 10 characters", pw.length >= 10],
      ["Not your username or number", !!pw && !(handle && handle.length > 2 && low.includes(handle)) && !(digits && pw.replace(/\D/g, "").includes(digits))],
      ["Not a common password", !!pw && !COMMON.test(pw) && new Set(pw).size > 3],
    ];
  }
  const pwScore = (pw) => Math.min(4, (pw.length >= 10) + (pw.length >= 14) + (/[a-z]/.test(pw) && /[A-Z0-9]/.test(pw)) + (/[^A-Za-z0-9]/.test(pw)));
  function pwField(id, label, auto = "new-password") {
    return `<label class="ac-label" for="${id}">${label}</label>
      <div class="ac-field ac-field--pw"><input id="${id}" name="${id}" type="password" autocomplete="${auto}" required minlength="${auto === "new-password" ? 10 : 1}">
      <button type="button" class="ac-eye" data-eye="${id}" aria-label="Show password" aria-pressed="false">Show</button></div>`;
  }
  view.addEventListener("click", eyeToggle); sheet.addEventListener("click", eyeToggle);
  function eyeToggle(e) {
    const b = e.target.closest("[data-eye]"); if (!b) return;
    const i = document.getElementById(b.dataset.eye); const on = i.type === "password";
    i.type = on ? "text" : "password"; b.textContent = on ? "Hide" : "Show"; b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? "Hide password" : "Show password");
  }
  function wireMeter(root, who) {
    const i = $("#newPw", root), m = $(".ac-meter", root), r = $(".ac-rules", root);
    const paint = () => {
      const pw = i.value, s = pwScore(pw);
      m.innerHTML = [0, 1, 2, 3].map((k) => `<i class="${k < s ? "on" : ""}"></i>`).join("");
      r.innerHTML = pwRules(pw, who).map(([t, ok]) => `<li class="${ok ? "ok" : ""}"><span aria-hidden="true">${ok ? I.check : ""}</span>${t}</li>`).join("");
    };
    i.addEventListener("input", paint); paint();
  }
  const pwOk = (pw, who) => pwRules(pw, who).every((x) => x[1]);
  const pwServerMsg = (e) => /weak|pwned|leak|known/i.test(e.message) ? "This password has appeared in a data leak. Choose a different one."
    : /same|different from the old/i.test(e.message) ? "Choose a password you haven't used here before."
    : /reauth|nonce|recent/i.test(e.message) ? "For your safety, confirm with a code first." : e.message;

  /* ---------------- state ---------------- */
  let OPTS = { open: false, phone: false, email: true };
  let ME = null;          // my_profile()
  let TAB = "profile";

  function signedOut(msg) { saveSession(null); mark(null); ME = null; renderSignin(msg); }

  /* ---------------- sign in ---------------- */
  const asIdentity = (raw) => {
    const v = String(raw || "").trim();
    if (v.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? { email: v.toLowerCase() } : null;
    let d = v.replace(/[^\d+]/g, "");
    if (/^\d{10}$/.test(d)) d = "+91" + d;                       // an Indian number typed without the code
    else if (/^0\d{10}$/.test(d)) d = "+91" + d.slice(1);
    else if (/^91\d{10}$/.test(d)) d = "+" + d;
    return /^\+\d{8,15}$/.test(d) ? { phone: d } : null;
  };

  function renderSignin(msg = "") {
    TAB = "profile";
    show(`
      <section class="ac-auth">
        <h1 class="ac-h1">${EMBED ? "Sign in" : "Manage your profile"}</h1>
        <p class="ac-sub">For creators in the Right Team network. Use the WhatsApp number${OPTS.email ? " or email" : ""} you joined with.</p>
        <form class="ac-form" id="pwForm" novalidate>
          <label class="ac-label" for="who">WhatsApp number${OPTS.email ? " or email" : ""}</label>
          <div class="ac-field"><input id="who" name="who" inputmode="${OPTS.email ? "email" : "tel"}" autocomplete="username" placeholder="98765 43210" required></div>
          ${pwField("pw", "Password", "current-password")}
          <p class="ac-err" role="alert" ${msg ? "" : "hidden"}>${esc(msg)}</p>
          <button class="ac-btn ac-btn--ink" type="submit">Sign in</button>
          <button class="ac-btn ac-btn--plain" type="button" data-code="forgot">Forgot password?</button>
        </form>
        <div class="ac-or"><span>First time here</span></div>
        <button class="ac-btn ac-btn--line" type="button" data-code="first">Get a sign-in code</button>
        <p class="ac-fine">Not in the network yet? <a href="join">Join as a creator</a></p>
      </section>`);
    $("#pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.currentTarget, btn = $("button[type=submit]", f);
      const id = asIdentity($("#who").value), pw = $("#pw").value;
      if (!id) return errBox(f, "Enter the WhatsApp number or email you joined with.");
      if (!pw) return errBox(f, "Enter your password.");
      busy(btn, true, "Signing in…"); errBox(f, "");
      try {
        saveSession(fromAuth(await authCall("POST", "token?grant_type=password", { ...id, password: pw })));
        await route();
      } catch (err) {
        busy(btn, false);
        errBox(f, capMsg(err) || (err.status === 429 ? "Too many tries. Please wait a few minutes and try again."
          : err.status === 400 ? "Number or password is incorrect. First time here? Use “Get a sign-in code”." : "Couldn't sign in. Check your connection and try again."));
      }
    });
    view.querySelectorAll("[data-code]").forEach((b) => b.addEventListener("click", () => renderCode(b.dataset.code)));
  }

  // first sign-in and "forgot password": a code on WhatsApp (Indian numbers, when switched on) or by email.
  // Phone codes go through Supabase's Send SMS hook to supabase/functions/send-sms, which sends them on WhatsApp.
  function renderCode(mode, step = "ask", id = null) {
    const forgot = mode === "forgot";
    const channels = [OPTS.phone && "phone", OPTS.email && "email"].filter(Boolean);
    if (!channels.length) return show(`<section class="ac-auth"><h1 class="ac-h1">Codes are paused</h1><p class="ac-sub">Sign-in codes are switched off for a short while. Please try again later.</p><button class="ac-btn ac-btn--line" data-back>Back</button></section>`), $("[data-back]").addEventListener("click", () => renderSignin());
    if (step === "ask") {
      const label = channels.length === 2 ? "WhatsApp number or email" : channels[0] === "phone" ? "WhatsApp number" : "Email";
      show(`
        <section class="ac-auth">
          <button class="ac-back" type="button" data-back>${I.back}<span>Back</span></button>
          <h1 class="ac-h1">${forgot ? "Reset your password" : "Get a sign-in code"}</h1>
          <p class="ac-sub">${channels.includes("phone") ? "We'll send a 6-digit code on WhatsApp, from Right Team, to the number you joined with." : "We'll email you a 6-digit code. Use the email you added when you joined."}</p>
          <form class="ac-form" id="askForm" novalidate>
            <label class="ac-label" for="cwho">${label}</label>
            <div class="ac-field"><input id="cwho" inputmode="${channels.includes("phone") ? "tel" : "email"}" autocomplete="username" required></div>
            <p class="ac-err" role="alert" hidden></p>
            <button class="ac-btn ac-btn--ink" type="submit">Send code</button>
          </form>
          ${!channels.includes("phone") ? `<p class="ac-fine">Joined with only a WhatsApp number? Codes on WhatsApp are coming soon. We'll message you when they're ready.</p>` : ""}
        </section>`);
      $("[data-back]").addEventListener("click", () => renderSignin());
      $("#askForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const f = e.currentTarget, btn = $("button", f), v = asIdentity($("#cwho").value);
        if (!v || (v.phone && !OPTS.phone) || (v.email && !OPTS.email)) return errBox(f, channels.includes("phone") && !OPTS.email ? "Enter your WhatsApp number." : !OPTS.phone ? "Enter your email address." : "Enter your WhatsApp number or email.");
        if (v.phone && !/^\+91[6-9]\d{9}$/.test(v.phone)) return errBox(f, OPTS.email ? "Codes on WhatsApp work for Indian (+91) numbers only. Use your email instead." : "Codes on WhatsApp work for Indian (+91) numbers only.");
        busy(btn, true, "Sending…"); errBox(f, "");
        try {
          await authCall("POST", "otp", v.phone ? { phone: v.phone, create_user: true } : { email: v.email, create_user: true });
          lastSent = Date.now();
          renderCode(mode, "enter", v);
        } catch (err) {
          busy(btn, false);
          errBox(f, capMsg(err) || (err.status === 429 ? "Too many codes asked for. Please wait a few minutes." : "Couldn't send the code. Check the number or email and try again."));
        }
      });
      return;
    }
    show(`
      <section class="ac-auth">
        <button class="ac-back" type="button" data-back>${I.back}<span>Back</span></button>
        <h1 class="ac-h1">Enter the code</h1>
        <p class="ac-sub">We sent a 6-digit code ${id.phone ? `on WhatsApp to <b>${esc(id.phone)}</b>. Look for the message from Right Team and tap Copy code` : `to <b>${esc(id.email)}</b>. Check spam too`}. It works for 10 minutes.</p>
        <form class="ac-form" id="codeForm" novalidate>
          <label class="ac-label" for="code">6-digit code</label>
          <div class="ac-field ac-field--code"><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></div>
          <p class="ac-err" role="alert" hidden></p>
          <button class="ac-btn ac-btn--ink" type="submit">Continue</button>
          <button class="ac-btn ac-btn--plain" type="button" data-again>Send a new code</button>
        </form>
      </section>`);
    $("[data-back]").addEventListener("click", () => renderCode(mode));
    const resendBtns = () => view.querySelectorAll("[data-again]");
    const resend = async (btn) => {
      busy(btn, true, "Sending…");
      try {
        await authCall("POST", "otp", id.phone ? { phone: id.phone, create_user: true } : { email: id.email, create_user: true });
        lastSent = Date.now(); toast("New code sent.");
      } catch (err) { toast(capMsg(err) || (err.status === 429 ? "Please wait a minute before asking for another code." : "Couldn't send the code."), true); }
      busy(btn, false);
      cooldown(resendBtns());
    };
    cooldown(resendBtns());
    $("[data-again]").addEventListener("click", (e) => resend(e.currentTarget));
    $("#codeForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.currentTarget, btn = $("button[type=submit]", f), code = $("#code").value.replace(/\D/g, "");
      if (code.length !== 6) return errBox(f, "Enter the 6 digits from the message.");
      busy(btn, true, "Checking…"); errBox(f, "");
      try {
        const d = await authCall("POST", "verify", id.phone ? { type: "sms", phone: id.phone, token: code } : { type: "email", email: id.email, token: code });
        saveSession(fromAuth(d));
        await route(forgot ? "reset" : "");
      } catch (err) {
        busy(btn, false);
        errBox(f, err.status === 429 ? "Too many tries. Please wait a few minutes." : "That code didn't work or has expired. Check it, or send a new one.");
      }
    });
  }

  // Supabase allows one code a minute per person: show the wait instead of letting people hit the limit
  const WAIT_MS = 60000;
  let lastSent = 0, cdTimer = null;
  function cooldown(btns) {
    clearInterval(cdTimer);
    btns.forEach((b) => { if (!b.dataset.label) b.dataset.label = b.textContent; });
    const tick = () => {
      const left = Math.ceil((lastSent + WAIT_MS - Date.now()) / 1000);
      btns.forEach((b) => { if (!b.isConnected) return; b.disabled = left > 0; b.textContent = left > 0 ? `${b.dataset.label} in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : b.dataset.label; });
      if (left <= 0 || ![...btns].some((b) => b.isConnected)) clearInterval(cdTimer);
    };
    tick(); cdTimer = setInterval(tick, 1000);
  }

  function renderSetPassword(reset = false) {
    const who = { phone: session.phone, handle: "" };
    show(`
      <section class="ac-auth">
        <p class="ac-step">${reset ? "" : "Step 1 of 2"}</p>
        <h1 class="ac-h1">${reset ? "Set a new password" : "Create a password"}</h1>
        <p class="ac-sub">Next time you can sign in with your number and this password. No code needed.</p>
        <form class="ac-form" id="setForm" novalidate>
          ${pwField("newPw", reset ? "New password" : "Password")}
          <div class="ac-meter" aria-hidden="true"></div>
          <ul class="ac-rules"></ul>
          <p class="ac-err" role="alert" hidden></p>
          <button class="ac-btn ac-btn--ink" type="submit">Save password</button>
          <p class="ac-fine">Your phone can remember it for you.</p>
        </form>
      </section>`);
    const f = $("#setForm"); wireMeter(f, who);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = $("#newPw").value, btn = $("button[type=submit]", f);
      if (!pwOk(pw, who)) return errBox(f, "Your password doesn't meet the rules above yet.");
      busy(btn, true, "Saving…"); errBox(f, "");
      try {
        await authCall("PUT", "user", { password: pw }, await token());
        if (reset) await authCall("POST", "logout?scope=others", null, await token()).catch(() => {});
        toast(reset ? "Password changed. Other devices are signed out." : "Password saved.");
        await route();
      } catch (err) { busy(btn, false); errBox(f, pwServerMsg(err)); }
    });
  }

  /* ---------------- routing: what this login needs next ---------------- */
  async function route(after = "") {
    loading.hidden = false; view.hidden = true;
    try {
      OPTS = await rpc("account_options", {}, !session).catch(() => OPTS);
      if (!session) return renderSignin();
      const st = await rpc("account_state");
      if (!st.signed_in) return signedOut();
      if (!st.open) return renderClosed();
      if (after === "reset" || !st.has_password) return renderSetPassword(after === "reset");
      if (!st.linked) {
        const c = await rpc("claim_my_profile");
        if (c.result !== "linked") return renderUnlinked(c.result);
      }
      await loadProfile();
      if (EMBED && ME && ME.linked && !document.getElementById("meBtn")) {
        let again = false; try { again = !!sessionStorage.getItem("rt-acct-redrawn"); sessionStorage.setItem("rt-acct-redrawn", "1"); } catch (e) { again = true; }
        if (!again) return freshPage(location.hash === "#signin" || !location.hash ? "#profile" : location.hash);
      }
      try { sessionStorage.removeItem("rt-acct-redrawn"); } catch (e) {}
      const h = location.hash.replace("#", "");
      if (h === "signout") { history.replaceState(null, "", location.pathname); return signOut(); }
      renderHome(["card", "settings"].includes(h) ? h : "profile");
    } catch (err) {
      if (err.hint === "signin" || err.message === "signed-out") return;
      if (err.hint === "set_password") return renderSetPassword(false);
      if (err.hint === "closed") return renderClosed();
      show(`<section class="ac-auth"><h1 class="ac-h1">Something went wrong</h1><p class="ac-sub">${esc(err.message)}</p><button class="ac-btn ac-btn--ink" data-retry>Try again</button></section>`);
      $("[data-retry]").addEventListener("click", () => route());
    }
  }
  async function loadProfile() {
    ME = await rpc("my_profile");
    if (ME && ME.linked) mark({ name: (ME.profile.name || ME.handle).split(" ")[0], avatar: ME.profile.avatar || ME.profile.photo });
  }

  function renderClosed() {
    show(`<section class="ac-auth"><h1 class="ac-h1">Opening soon</h1><p class="ac-sub">Profile management for creators isn't open yet. We'll message you on WhatsApp when it is.</p>
      <button class="ac-btn ac-btn--line" data-out>Sign out</button></section>`);
    $("[data-out]").addEventListener("click", signOut);
  }

  // signed in, but no registration matched this number or email
  function renderUnlinked(result) {
    if (EMBED && result === "none") {
      show(`<section class="ac-auth"><h1 class="ac-h1">Finish joining</h1>
        <p class="ac-sub">You're signed in, but your creator profile isn't complete yet. Finish the 3 short steps to join the network.</p>
        <button class="ac-btn ac-btn--ink" type="button" data-finish>Finish joining</button>
        <button class="ac-btn ac-btn--plain" type="button" data-out>Sign out</button></section>`);
      $("[data-out]").addEventListener("click", signOut);
      $("[data-finish]").addEventListener("click", () => { saveSession(null); mark(null); freshPage(); });
      return;
    }
    const txt = {
      none: ["We couldn't find your profile", "No registration uses this number or email. Joined with a different number? Prove the Instagram account is yours and we'll connect it."],
      multiple: ["We found more than one profile", "More than one registration uses this number. Our team has been told and will message you. You can also prove which Instagram account is yours now."],
      linked_elsewhere: ["This profile is managed from another login", "If the Instagram account is yours, prove it below. The profile will move to this login and the other login will be told."],
    }[result] || ["We couldn't find your profile", ""];
    show(`
      <section class="ac-auth">
        <h1 class="ac-h1">${txt[0]}</h1>
        <p class="ac-sub">${txt[1]}</p>
        <form class="ac-form" id="handleForm" novalidate>
          <label class="ac-label" for="igh">Your Instagram username</label>
          <div class="ac-field"><span class="ac-at">@</span><input id="igh" autocomplete="off" autocapitalize="none" spellcheck="false" required></div>
          <p class="ac-err" role="alert" hidden></p>
          <button class="ac-btn ac-btn--ink" type="submit">Continue</button>
        </form>
        <p class="ac-fine">Not in the network yet? <a href="join">Join as a creator</a> · <button class="ac-link" data-out>Sign out</button></p>
      </section>`);
    $("[data-out]").addEventListener("click", signOut);
    $("#handleForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.currentTarget, btn = $("button", f);
      busy(btn, true); errBox(f, "");
      try { renderBioCheck(await rpc("start_ig_check", { p_handle: $("#igh").value })); }
      catch (err) { busy(btn, false); errBox(f, err.message); }
    });
  }

  /* ---------------- Instagram bio-code check (R13-R16) ---------------- */
  function renderBioCheck(ck, inSheet = false) {
    const mins = Math.max(1, Math.round((new Date(ck.expires_at) - Date.now()) / 60000));
    const html = `
      <h2 class="ac-h2" id="sheetTitle">Verify your Instagram</h2>
      <p class="ac-sub">This proves @${esc(ck.handle)} is yours. It takes a minute and unlocks editing your public profile.</p>
      <ol class="ac-steps">
        <li><span>Copy this code</span><button class="ac-code" type="button" data-copy="${esc(ck.code)}">${esc(ck.code)}<small>Tap to copy</small></button></li>
        <li><span>Open Instagram, tap <b>Edit profile</b> and add the code anywhere in your bio. Save.</span></li>
        <li><span>Come back and tap <b>Check my bio</b>. You can remove the code afterwards.</span></li>
      </ol>
      <p class="ac-err" role="alert" hidden></p>
      <button class="ac-btn ac-btn--ink" type="button" data-checkbio>Check my bio</button>
      <a class="ac-btn ac-btn--plain" href="https://www.instagram.com/accounts/edit/" target="_blank" rel="noopener">Open Instagram</a>
      <p class="ac-fine">The code works for ${mins} more minute${mins === 1 ? "" : "s"}.</p>`;
    const wire = (root) => {
      $("[data-copy]", root).addEventListener("click", (e) => { navigator.clipboard && navigator.clipboard.writeText(e.currentTarget.dataset.copy).then(() => toast("Code copied.")); });
      $("[data-checkbio]", root).addEventListener("click", async (e) => {
        const btn = e.currentTarget, box = $(".ac-err", root);
        busy(btn, true, "Checking your bio…"); box.hidden = true;
        try {
          const r = await fetch(`${API}/functions/v1/instagram`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify" }) });
          const d = await r.json().catch(() => ({}));
          const msg = {
            missing: "We couldn't see the code in your bio yet. Check it's saved, then try again.",
            expired: "This code has expired. Start again for a new one.",
            one_profile: "This login already manages a different profile.",
            no_profile: "We couldn't find a profile for this account.",
            not_found: "Instagram didn't show this account. It needs to be a Creator or Business account.",
            slow_down: "Too many checks. Please wait a minute and try again.",
            unavailable: "Instagram isn't responding right now. Please try again in a few minutes.",
          }[d.status];
          if (d.status === "passed") {
            toast("Instagram verified.");
            inSheet && closeSheet();
            await loadProfile(); return renderHome("profile");
          }
          busy(btn, false); box.textContent = msg || "Couldn't check right now. Please try again."; box.hidden = false;
        } catch (err) { busy(btn, false); box.textContent = "Couldn't check right now. Please try again."; box.hidden = false; }
      });
    };
    if (inSheet) openSheet(html, wire);
    else { show(`<section class="ac-auth">${html.replace('id="sheetTitle"', "")}</section>`); wire(view); }
  }

  /* ---------------- home ---------------- */
  function statusLine(p) {
    const s = p.status;
    if (p.deletion_requested_at) return { dot: "red", t: `<b>Deleting</b> on ${day(new Date(new Date(p.deletion_requested_at).getTime() + 30 * 864e5))}`, a: `<button class="ac-link" data-act="undelete">Keep my profile</button>` };
    if (s === "paused") return { dot: "grey", t: "<b>Paused</b> by our team", sub: "Message us on WhatsApp if you have questions." };
    if (s === "rejected") return { dot: "grey", t: "<b>Not accepted</b> this time", sub: "You can update your profile and ask us to look again after 30 days." };
    if (s === "needs_info") return { dot: "amber", t: "<b>We need a little more</b>", sub: p.note || "Please check your details and update them." };
    if (["approved", "live"].includes(s) && p.published && p.hidden) return { dot: "grey", t: "<b>Hidden</b> by you", a: `<button class="ac-link" data-act="unhide">Show it</button>` };
    if (["approved", "live"].includes(s) && p.published) return { dot: "green", t: "<b>Live</b> on Find a Creator", a: `<a class="ac-link" href="creators?c=${encodeURIComponent(p.handle)}">View</a>` };
    return { dot: "amber", t: "<b>Waiting for review</b>", sub: "Our team reviews new profiles, usually within a few days." };
  }
  const daysLive = (p) => (p.published_at ? Math.max(0, Math.floor((Date.now() - new Date(p.published_at)) / 864e5)) : null);
  const photoOf = (p) => p.profile.photo || p.profile.avatar || "";
  const initials = (n) => String(n || "").split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  const ph = (p, cls) => photoOf(p) ? `<img class="${cls}" src="${esc(photoOf(p))}" alt="">` : `<span class="${cls} ac-mono" aria-hidden="true">${esc(initials(p.profile.name || p.handle))}</span>`;
  const pend = (sec) => ME.pending && ME.pending[sec];

  function rowsDetails(p) {
    const pr = p.profile, pv = p.private;
    const wait = (sec) => (pend(sec) ? `<span class="ac-tag">In review</span>` : "");
    return [
      ["about", "Name and bio", pend("about") ? pend("about").new.name : pr.name, wait("about")],
      ["niches", "Niches", (pr.niches || []).join(", ")],
      ["niches", "Languages", (pr.langs || []).join(", ")],
      ["location", "Location", [pr.city, pr.state || pr.country].filter(Boolean).join(", ") + (pr.open_to_travel ? " · open to travel" : "")],
      ["availability", "Open to", (pr.collabs || []).slice(0, 2).join(", ") + ((pr.collabs || []).length > 2 ? ` +${pr.collabs.length - 2}` : "")],
      ["rates", "Usual rate", pv.rate_band ? `${bandText(pv.rate_band)} · private` : ""],
      ["personal", "Gender", pv.gender ? `${pv.gender} · private` : ""],
      ["birthday", "Date of birth", pv.date_of_birth ? `${day(pv.date_of_birth)} · private` : "", wait("birthday")],
    ].map(([sec, label, val, tag = ""]) => `
      <button class="ac-kv" type="button" data-edit="${sec}"><span>${label}</span><b>${val ? esc(val) : `<em>Add</em>`}${tag}</b></button>`).join("");
  }

  function milestones(p) {
    const complete = p.strength && p.strength.done >= p.strength.total;
    const ms = [
      ["Joined", true, I.check], ["Verified", p.verified, I.star], ["Live", !!p.published_at, I.clock], ["Profile complete", complete, I.plus],
    ];
    const next = !p.verified ? "Verify your Instagram to unlock editing." : !p.published_at ? "Our team will review your profile." : !complete ? nextText(p.strength.next) : "Your profile is complete.";
    return `<div class="ac-miles">${ms.map(([t, on, ic]) => `<div class="ac-m ${on ? "" : "is-off"}"><i>${on ? ic : I.plus}</i>${t}</div>`).join("")}</div><p class="ac-fine ac-fine--left">${next}</p>`;
  }
  const nextText = (k) => ({ verify: "Verify your Instagram.", photo: "Add a photo.", about: "Add a short bio.", niches: "Pick your niches.", rates: "Add your usual rate. Brands filter by it.", numbers: "Your follower count updates from Instagram." }[k] || "");

  function previewCard(p) {
    const pr = p.profile;
    return `<article class="ac-prev">
      <div class="ac-prev__img">${photoOf(p) ? `<img src="${esc(photoOf(p))}" alt="">` : `<span class="ac-mono">${esc(initials(pr.name))}</span>`}${(pr.niches || [])[0] ? `<span class="ac-prev__niche">${esc(pr.niches[0])}</span>` : ""}</div>
      <div class="ac-prev__in"><h3>${esc(pr.name)}</h3><p class="ac-fine ac-fine--left">@${esc(p.handle)} · ${esc(pr.city || "")}${pr.followers ? ` · ${fmt(pr.followers)} followers` : ""}</p>
      ${pr.bio ? `<p class="ac-prev__bio">${esc(pr.bio)}</p>` : ""}
      <div class="ac-chips">${[...(pr.niches || []), ...(pr.langs || []).slice(0, 2)].map((x) => `<span>${esc(x)}</span>`).join("")}</div></div>
    </article>
    <p class="ac-fine ac-fine--left">Your card on Find a Creator. Anyone sees your photo, first name, niches, city and follower range. Signed-in brands and people hiring see your full profile. Never your number, birth date or rates.</p>`;
  }

  function renderHome(tab = TAB) {
    TAB = tab;
    const p = ME, pr = p.profile, st = statusLine(p), dl = daysLive(p);
    history.replaceState(null, "", location.pathname + (tab === "profile" ? "" : "#" + tab));
    const profileTab = `
      <div class="ac-top">
        <button class="ac-ib" type="button" data-tab="card" aria-label="See your card as brands do">${I.eye}</button>
        <button class="ac-ib" type="button" data-act="share" aria-label="Share my profile">${I.send}</button>
      </div>
      <h1 class="ac-title">Profile</h1>
      <p class="ac-since">Member since ${day(p.joined_at)}</p>
      <div class="ac-grid">
        <div class="ac-col ac-col--card" aria-hidden="true">${previewCard(p)}<p class="ac-fine ac-fine--left">Your card on Find a Creator.</p></div>
        <div class="ac-col">
          <section class="ac-id">
            ${ph(p, "ac-ph")}
            <div><h2>${esc(pr.name || p.handle)}</h2><p>@${esc(p.handle)}${pr.city ? ` · ${esc(pr.city)}` : ""}</p>
              <div class="ac-pills">${p.verified ? `<span class="ac-pill">${I.check}Verified Instagram</span>` : ""}${p.featured ? `<span class="ac-pill ac-pill--g">Featured</span>` : ""}</div></div>
          </section>
          <section class="ac-status"><i class="ac-dot ac-dot--${st.dot}"></i><span>${st.t}${st.sub ? `<small>${esc(st.sub)}</small>` : ""}</span>${st.a || ""}</section>
          ${!p.verified ? `<section class="ac-verify"><div><b>Verify your Instagram</b><span>Add a short code to your bio once. It unlocks editing your public profile.</span></div><button class="ac-btn ac-btn--ink ac-btn--sm" data-act="verify">Start</button></section>` : ""}
          ${p.sent_back && p.sent_back.length ? `<section class="ac-note"><b>Changes sent back</b>${p.sent_back.map((s) => `<p>${esc(secName(s.section))}: ${esc(s.note || "")}</p>`).join("")}</section>` : ""}
          <div class="ac-stats">
            <div><b>${pr.followers ? fmt(pr.followers) : "—"}</b><span>followers</span></div><i></i>
            <div><b>${esc(pr.avg_views ? pr.avg_views.replace(/\s*views?/i, "") : "—")}</b><span>avg views</span></div><i></i>
            <div><b>${dl === null ? "—" : dl}</b><span>days live</span></div>
          </div>
          <section class="ac-box"><div class="ac-bh"><span>Milestones</span></div>${milestones(p)}</section>
          <section class="ac-box ac-box--soon"><div class="ac-bh"><span>Brand views</span><span class="ac-pill ac-pill--g">Coming soon</span></div><p class="ac-fine ac-fine--left">How many brands opened your card this week.</p></section>
        </div>
        <div class="ac-col">
          <section class="ac-box"><div class="ac-bh"><span>Your details</span><button class="ac-link" data-act="sections">Edit</button></div>${rowsDetails(p)}</section>
          <section class="ac-box"><div class="ac-bh"><span>Your links</span><button class="ac-link" data-edit="links">${pr.yt_link || pr.portfolio_link || pr.other_link ? "Edit" : "Add link"}</button></div>
            <div class="ac-kv ac-kv--static"><span>Instagram</span><b>@${esc(p.handle)}</b></div>
            ${pr.yt_link ? `<div class="ac-kv ac-kv--static"><span>YouTube</span><b>${esc(pr.yt_link.replace(/^https?:\/\/(www\.)?/, ""))}</b></div>` : ""}
            ${pr.portfolio_link ? `<div class="ac-kv ac-kv--static"><span>Portfolio</span><b>${esc(pr.portfolio_link.replace(/^https?:\/\/(www\.)?/, ""))}</b></div>` : ""}
            <div class="ac-kv ac-kv--static"><span>Best posts</span><b>${(pr.best_posts || []).length ? `${pr.best_posts.length} link${pr.best_posts.length === 1 ? "" : "s"}` : "<em>Add</em>"}</b></div>
            ${pend("links") ? `<p class="ac-fine ac-fine--left"><span class="ac-tag">In review</span> New links are waiting for our team.</p>` : ""}</section>
          <section class="ac-box"><div class="ac-bh"><span>Your photo</span><button class="ac-link" data-edit="photo">Change</button></div>
            <div class="ac-photo">${ph(p, "ac-ph ac-ph--sm")}<span class="ac-fine ac-fine--left">${pend("photo") ? `<span class="ac-tag">In review</span> Your new photo is waiting for our team.` : "From your Instagram. Upload your own if you want a different one."}</span></div></section>
        </div>
      </div>`;
    const cardTab = `<h1 class="ac-title">My card</h1><p class="ac-since">How brands see you</p><div class="ac-cardwrap">${previewCard(p)}</div>`;
    const settingsTab = `
      <div class="ac-narrow">
      <h1 class="ac-title">Settings</h1><p class="ac-since">Signed in as ${esc(session.phone || session.email || "")}</p>
      <section class="ac-box">
        <button class="ac-kv" data-act="password"><span>Password</span><b>Change</b></button>
        <div class="ac-kv ac-kv--static"><span>WhatsApp</span><b>${esc(p.private.whatsapp || "")}</b></div>
        <div class="ac-kv ac-kv--static"><span>Email</span><b>${esc(p.private.email || "") || "<em>None</em>"}</b></div>
      </section>
      <section class="ac-box">
        <label class="ac-switch"><span><b>Show my listing</b><small>Turn off to hide your card from Find a Creator. Our review isn't affected.</small></span>
          <input type="checkbox" data-act="hidden" ${p.hidden ? "" : "checked"} ${p.deletion_requested_at ? "disabled" : ""}></label>
      </section>
      <section class="ac-box">
        <button class="ac-kv" data-act="signout"><span>Sign out</span><b></b></button>
        ${p.deletion_requested_at ? `<button class="ac-kv" data-act="undelete"><span>Keep my profile</span><b>Cancel deletion</b></button>` : `<button class="ac-kv ac-kv--danger" data-act="delete"><span>Delete my profile</span><b></b></button>`}
      </section>
      <p class="ac-fine"><a href="privacy">Privacy policy</a> · <a href="terms">Terms</a></p>
      </div>`;
    show(`
      <div class="ac-home">
        <div class="ac-glow" aria-hidden="true"></div>
        ${tab === "card" ? cardTab : tab === "settings" ? settingsTab : profileTab}
      </div>
      <nav class="ac-nav" aria-label="Profile sections">
        <button data-tab="profile" ${tab === "profile" ? 'aria-current="page"' : ""}>${I.user}<span>Profile</span></button>
        <button data-tab="card" ${tab === "card" ? 'aria-current="page"' : ""}>${I.card}<span>My card</span></button>
        <button data-tab="settings" ${tab === "settings" ? 'aria-current="page"' : ""}>${I.gear}<span>Settings</span></button>
      </nav>`);
  }

  /* ---------------- actions on the home screen ---------------- */
  view.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-tab]"); if (t && ME) return renderHome(t.dataset.tab);
    const ed = e.target.closest("[data-edit]"); if (ed) return editSection(ed.dataset.edit);
    const a = e.target.closest("[data-act]"); if (!a || a.tagName === "INPUT") return;
    const act = a.dataset.act;
    if (act === "share") return share();
    if (act === "sections") return sectionsMenu();
    if (act === "verify") { try { renderBioCheck(await rpc("start_ig_check", {}), true); } catch (err) { toast(err.message, true); } return; }
    if (act === "unhide") return setHidden(false);
    if (act === "undelete") { try { await rpc("cancel_profile_deletion"); toast("Deletion cancelled. Your profile stays."); await loadProfile(); renderHome(); } catch (err) { toast(err.message, true); } return; }
    if (act === "password") return changePassword();
    if (act === "signout") return signOut();
    if (act === "delete") return deleteFlow();
  });
  view.addEventListener("change", (e) => { const a = e.target.closest("[data-act=hidden]"); if (a) setHidden(!a.checked); });

  async function setHidden(hide) {
    try { await rpc("set_my_listing_hidden", { p_hidden: hide }); toast(hide ? "Your listing is hidden." : "Your listing is visible again."); await loadProfile(); renderHome(); }
    catch (err) { toast(err.message, true); renderHome(); }
  }
  async function share() {
    const url = `${location.origin}/creators?c=${encodeURIComponent(ME.handle)}`;
    const data = { title: `${ME.profile.name} on Right Team`, text: "My creator profile on Right Team", url };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(url); toast("Link copied."); }
    } catch (e) { /* cancelled */ }
  }
  async function signOut() {
    try { if (session) await authCall("POST", "logout", null, session.access); } catch (e) {}
    saveSession(null); mark(null); ME = null;
    if (EMBED) { try { sessionStorage.setItem("rt-acct-out", "1"); } catch (e) {} return freshPage(); }
    toast("Signed out."); renderSignin();
  }

  function changePassword() {
    const who = { phone: session.phone, handle: ME.handle };
    openSheet(`
      <h2 class="ac-h2" id="sheetTitle">Change password</h2>
      <form class="ac-form" id="chg" novalidate>
        ${pwField("curPw", "Current password", "current-password")}
        <button class="ac-btn ac-btn--plain ac-btn--left" type="button" data-forgotcur>Forgot it? Get a code instead</button>
        <div class="ac-nonce" hidden><label class="ac-label" for="nonce">Code we sent you</label><div class="ac-field ac-field--code"><input id="nonce" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div></div>
        ${pwField("newPw", "New password")}
        <div class="ac-meter" aria-hidden="true"></div><ul class="ac-rules"></ul>
        <p class="ac-err" role="alert" hidden></p>
        <button class="ac-btn ac-btn--ink" type="submit">Change password</button>
        <button class="ac-btn ac-btn--plain" type="button" data-close>Cancel</button>
        <p class="ac-fine">Other devices will be signed out.</p>
      </form>`, (root) => {
      const f = $("#chg", root); wireMeter(f, who);
      let useCode = false;
      $("[data-forgotcur]", f).addEventListener("click", async (e) => {
        busy(e.currentTarget, true, "Sending…");
        try { await authCall("GET", "reauthenticate", null, await token()); useCode = true; $(".ac-nonce", f).hidden = false; $("#curPw").closest(".ac-field").hidden = true; $("label[for=curPw]", f).hidden = true; e.currentTarget.hidden = true; toast("Code sent."); }
        catch (err) { busy(e.currentTarget, false); errBox(f, "Couldn't send a code. Please try again."); }
      });
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = $("button[type=submit]", f), pw = $("#newPw").value;
        if (!pwOk(pw, who)) return errBox(f, "Your new password doesn't meet the rules yet.");
        busy(btn, true, "Saving…"); errBox(f, "");
        try {
          const body = { password: pw };
          if (useCode) body.nonce = $("#nonce").value.trim();
          else {
            const id = session.phone ? { phone: session.phone } : { email: session.email };
            try { saveSession(fromAuth(await authCall("POST", "token?grant_type=password", { ...id, password: $("#curPw").value }))); }
            catch (err) { busy(btn, false); return errBox(f, capMsg(err) || (err.status === 429 ? "Too many tries. Please wait a few minutes." : "Your current password isn't right.")); }
          }
          await authCall("PUT", "user", body, await token());
          await authCall("POST", "logout?scope=others", null, await token()).catch(() => {});
          closeSheet(); toast("Password changed. Other devices are signed out.");
        } catch (err) { busy(btn, false); errBox(f, pwServerMsg(err)); }
      });
    });
  }

  function deleteFlow() {
    openSheet(`
      <h2 class="ac-h2" id="sheetTitle">Delete your profile?</h2>
      <p class="ac-sub">Your card leaves Find a Creator straight away. After 30 days we delete your profile, photos and details for good. You can cancel any time before then.</p>
      <div class="ac-note"><b>Just want a break?</b><p>Hiding your listing keeps everything and you can show it again any time.</p></div>
      <p class="ac-err" role="alert" hidden></p>
      <button class="ac-btn ac-btn--ink" type="button" data-hide>Hide my listing instead</button>
      <button class="ac-btn ac-btn--danger" type="button" data-del>Delete my profile</button>
      <button class="ac-btn ac-btn--plain" type="button" data-close>Cancel</button>`, (root) => {
      $("[data-hide]", root).addEventListener("click", () => { closeSheet(); setHidden(true); });
      $("[data-del]", root).addEventListener("click", async (e) => {
        busy(e.currentTarget, true);
        try { const r = await rpc("request_profile_deletion"); closeSheet(); toast(`Your profile will be deleted on ${day(r.deletes_on)}.`); await loadProfile(); renderHome("settings"); }
        catch (err) {
          busy(e.currentTarget, false);
          const box = $(".ac-err", root); box.hidden = false;
          box.textContent = err.hint === "fresh_signin" ? "For your safety, sign out and sign in again, then delete within 15 minutes." : err.message;
        }
      });
    });
  }

  /* ---------------- editing sections (bottom sheet) ---------------- */
  const SECTIONS = {
    about: "Name and bio", niches: "Niches and languages", location: "Location", availability: "What you're open to",
    links: "Links and best posts", photo: "Photo", rates: "Usual rate", personal: "Gender", birthday: "Date of birth",
  };
  const secName = (s) => SECTIONS[s] || s;
  const REVIEW = ["about", "links", "photo"];
  const PUBLIC = ["about", "links", "photo", "niches", "location", "availability"];

  function sectionsMenu() {
    openSheet(`<h2 class="ac-h2" id="sheetTitle">What do you want to change?</h2>
      <div class="ac-box ac-box--flat">${Object.entries(SECTIONS).map(([k, v]) => `<button class="ac-kv" type="button" data-pick="${k}"><span>${v}</span><b>${pend(k) ? '<span class="ac-tag">In review</span>' : ""}›</b></button>`).join("")}</div>
      <button class="ac-btn ac-btn--plain" type="button" data-close>Close</button>`,
      (root) => $$("[data-pick]", root).forEach((b) => b.addEventListener("click", () => { closeSheet(); setTimeout(() => editSection(b.dataset.pick), 240); })));
  }

  const chips = (name, list, sel) => `<div class="ac-chipset" data-chips="${name}">${list.map((v) => `<button type="button" class="ac-chip" aria-pressed="${sel.includes(v)}" data-v="${esc(v)}">${esc(v)}</button>`).join("")}</div>`;
  const picked = (root, name) => $$(`[data-chips="${name}"] [aria-pressed=true]`, root).map((b) => b.dataset.v);
  const opt = (list, cur) => list.map((v) => `<option ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join("");

  function editSection(sec) {
    if (!ME) return;
    if (PUBLIC.includes(sec) && !ME.verified) return toast("Verify your Instagram first. It unlocks editing your public profile.", true);
    if (ME.deletion_requested_at) return toast("Your profile is being deleted. Cancel the deletion to make changes.", true);
    const pr = ME.profile, pv = ME.private, pe = pend(sec), cur = pe ? pe.new : null;
    const reviewed = (REVIEW.includes(sec) || (sec === "birthday")) && ME.published;
    let body = "";
    if (sec === "about") body = `
      <label class="ac-label" for="fName">Name brands see</label><div class="ac-field"><input id="fName" maxlength="80" value="${esc(cur ? cur.name : pr.name)}"></div>
      <label class="ac-label" for="fBio">Bio</label><textarea class="ac-area" id="fBio" maxlength="600" rows="5">${esc(cur ? cur.bio || "" : pr.bio || "")}</textarea><p class="ac-count"><span id="bioN">0</span> of 600</p>`;
    if (sec === "niches") body = `<p class="ac-label">Niches <small>up to 5</small></p>${chips("niches", L.niches, pr.niches || [])}
      <label class="ac-label" for="fLangs">Languages you create in</label><div class="ac-field"><input id="fLangs" value="${esc((pr.langs || []).join(", "))}" placeholder="Hindi, English"></div><p class="ac-fine ac-fine--left">Separate them with commas.</p>`;
    if (sec === "location") body = `
      <label class="ac-label" for="fCountry">Country</label><div class="ac-field"><select id="fCountry">${opt(L.countries, pr.country || "India")}</select></div>
      <label class="ac-label" for="fState">State or region</label><div class="ac-field" id="stateBox">${(pr.country || "India") === "India" ? `<select id="fState"><option value="">Choose…</option>${opt(L.states, pr.state)}</select>` : `<input id="fState" value="${esc(pr.state || "")}">`}</div>
      <label class="ac-label" for="fCity">City or town</label><div class="ac-field"><input id="fCity" maxlength="60" value="${esc(pr.city || "")}"></div>
      <label class="ac-switch"><span><b>Open to travel for shoots</b></span><input type="checkbox" id="fTravel" ${pr.open_to_travel ? "checked" : ""}></label>`;
    if (sec === "availability") body = `<p class="ac-label">Open to</p>${chips("collabs", L.collabs, pr.collabs || [])}
      <p class="ac-label">What you do</p>${chips("roles", L.roles, pr.roles || [])}<p class="ac-label">Also on</p>${chips("platforms", L.platforms, pr.platforms || [])}`;
    if (sec === "links") { const c = cur || pr; const bp = c.best_posts || []; body = `
      <label class="ac-label" for="fYt">YouTube channel</label><div class="ac-field"><input id="fYt" type="url" inputmode="url" placeholder="https://youtube.com/@you" value="${esc(c.yt_link || "")}"></div>
      <label class="ac-label" for="fPf">Portfolio or website</label><div class="ac-field"><input id="fPf" type="url" inputmode="url" placeholder="https://" value="${esc(c.portfolio_link || "")}"></div>
      <label class="ac-label" for="fOt">Another link</label><div class="ac-field"><input id="fOt" type="url" inputmode="url" placeholder="https://" value="${esc(c.other_link || "")}"></div>
      <p class="ac-label">Best posts <small>up to 3 Instagram post or reel links</small></p>
      ${[0, 1, 2].map((i) => `<div class="ac-field ac-field--tight"><input class="fBp" type="url" inputmode="url" placeholder="https://www.instagram.com/reel/…" value="${esc(bp[i] || "")}" aria-label="Best post ${i + 1}"></div>`).join("")}`; }
    if (sec === "photo") body = `<div class="ac-photo ac-photo--edit">${ph(ME, "ac-ph")}<div><input type="file" id="fPhoto" accept="image/jpeg,image/png,image/webp" class="ac-file"><label for="fPhoto" class="ac-btn ac-btn--line ac-btn--sm">Choose a photo</label><p class="ac-fine ac-fine--left">A clear photo of your face. JPEG, PNG or WebP, up to 5 MB.</p></div></div>`;
    if (sec === "rates") body = `<p class="ac-label">Your usual rate for one reel</p><div class="ac-radios">${L.bands.map(([v, t]) => `<label><input type="radio" name="band" value="${v}" ${pv.rate_band === v ? "checked" : ""}><span>${t}</span></label>`).join("")}</div><p class="ac-fine ac-fine--left">Private. Only our team sees it.</p>`;
    if (sec === "personal") body = `<label class="ac-label" for="fGender">Gender</label><div class="ac-field"><select id="fGender"><option value="">Prefer not to choose</option>${opt(L.genders, pv.gender)}</select></div><p class="ac-fine ac-fine--left">Private. Only our team sees it.</p>`;
    if (sec === "birthday") body = `<label class="ac-label" for="fDob">Date of birth</label><div class="ac-field"><input id="fDob" type="date" value="${esc(cur ? cur.date_of_birth : pv.date_of_birth || "")}"></div><p class="ac-fine ac-fine--left">Private. You need to be 18 or older.</p>`;

    openSheet(`
      <h2 class="ac-h2" id="sheetTitle">${secName(sec)}</h2>
      ${pe ? `<div class="ac-note ac-note--wait"><b>Waiting for review</b><p>You saved a change on ${day(pe.at)}. Saving again replaces it.</p><button class="ac-link" type="button" data-cancel="${esc(pe.id)}">Cancel this change</button></div>` : ""}
      <form class="ac-form" id="edit" novalidate>${body}
        ${reviewed ? `<div class="ac-note ac-note--wait"><p>Our team checks ${sec === "birthday" ? "this change" : `${secName(sec).toLowerCase()} changes`}, usually within a day. What brands see now stays until then.</p></div>` : ""}
        <p class="ac-err" role="alert" hidden></p>
        <button class="ac-btn ac-btn--ink" type="submit">${reviewed ? "Save for review" : "Save"}</button>
        <button class="ac-btn ac-btn--plain" type="button" data-close>Cancel</button>
      </form>`, (root) => {
      const f = $("#edit", root);
      $$(".ac-chip", root).forEach((b) => b.addEventListener("click", () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        if (on && b.parentElement.dataset.chips === "niches" && picked(root, "niches").length >= 5) return toast("Pick up to 5 niches.", true);
        b.setAttribute("aria-pressed", on);
      }));
      const bio = $("#fBio", root); if (bio) { const n = () => { $("#bioN", root).textContent = bio.value.length; }; bio.addEventListener("input", n); n(); }
      const cty = $("#fCountry", root); if (cty) cty.addEventListener("change", () => {
        $("#stateBox", root).innerHTML = cty.value === "India" ? `<select id="fState"><option value="">Choose…</option>${opt(L.states, "")}</select>` : `<input id="fState">`;
      });
      const cancel = $("[data-cancel]", root); if (cancel) cancel.addEventListener("click", async () => {
        try { await rpc("cancel_my_edit", { p_id: cancel.dataset.cancel }); closeSheet(); toast("Change cancelled."); await loadProfile(); renderHome(); } catch (err) { toast(err.message, true); }
      });
      let photoPath = null;
      const file = $("#fPhoto", root); if (file) file.addEventListener("change", async () => {
        const fl = file.files[0]; if (!fl) return;
        if (!/^image\/(jpeg|png|webp)$/.test(fl.type) || fl.size > 5 * 1024 * 1024) { errBox(f, "Choose a JPEG, PNG or WebP photo up to 5 MB."); file.value = ""; return; }
        errBox(f, ""); const lab = $("label[for=fPhoto]", root); lab.textContent = "Uploading…";
        try { photoPath = await uploadPhoto(fl); lab.textContent = "Photo ready"; const img = $(".ac-ph", root); const u = URL.createObjectURL(fl); if (img.tagName === "IMG") img.src = u; else img.outerHTML = `<img class="ac-ph" src="${u}" alt="">`; }
        catch (err) { lab.textContent = "Choose a photo"; errBox(f, "The photo didn't upload. Please try again."); }
      });
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = $("button[type=submit]", f); let data = {};
        if (sec === "about") data = { name: $("#fName", root).value, bio: $("#fBio", root).value };
        if (sec === "niches") data = { niches: picked(root, "niches"), langs: $("#fLangs", root).value.split(",").map((s) => s.trim()).filter(Boolean) };
        if (sec === "location") data = { country: $("#fCountry", root).value, state: $("#fState", root).value, city: $("#fCity", root).value, open_to_travel: $("#fTravel", root).checked };
        if (sec === "availability") data = { collabs: picked(root, "collabs"), roles: picked(root, "roles"), platforms: picked(root, "platforms") };
        if (sec === "links") data = { yt_link: $("#fYt", root).value.trim(), portfolio_link: $("#fPf", root).value.trim(), other_link: $("#fOt", root).value.trim(), best_posts: $$(".fBp", root).map((i) => i.value.trim()).filter(Boolean) };
        if (sec === "photo") { if (!photoPath) return errBox(f, "Choose a photo first."); data = { photo_path: photoPath }; }
        if (sec === "rates") { const r = $("input[name=band]:checked", root); if (!r) return errBox(f, "Choose your usual rate."); data = { rate_band: r.value }; }
        if (sec === "personal") data = { gender: $("#fGender", root).value };
        if (sec === "birthday") data = { date_of_birth: $("#fDob", root).value };
        busy(btn, true, "Saving…"); errBox(f, "");
        try {
          const r = await rpc("update_my_profile", { p_section: sec, p: data });
          closeSheet();
          toast(r.unchanged ? "Nothing changed." : r.pending ? "Saved. Our team will review it." : "Saved.");
          await loadProfile(); renderHome("profile");
        } catch (err) {
          busy(btn, false);
          if (err.hint === "verify") { closeSheet(); return toast("Verify your Instagram first.", true); }
          if (err.hint === "recheck") { closeSheet(); return recheck(); }
          errBox(f, err.message);
        }
      });
    });
  }

  // a phone sign-in on a profile that also has an email, or 90 days away: prove it again with the bio code
  async function recheck() {
    toast("For your safety, confirm it's you with your Instagram bio first.", true);
    try { renderBioCheck(await rpc("start_ig_check", {}), true); } catch (err) { toast(err.message, true); }
  }

  // re-encode through a canvas: strips location and camera data from the file, max 1600 px
  async function uploadPhoto(file) {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    const path = `pending/${crypto.randomUUID()}.jpg`;
    const r = await fetch(`${API}/storage/v1/object/creator-uploads/${path}`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${await token()}`, "Content-Type": "image/jpeg", "x-upsert": "false" }, body: blob });
    if (!r.ok) throw new Error("upload");
    return path;
  }

  // the header's menu on /join itself (join#profile, #settings, #signout) only changes the address
  if (EMBED) window.addEventListener("hashchange", () => {
    const h = location.hash.replace("#", "");
    if (!session || !ME) return;
    if (h === "signout") return signOut();
    if (["profile", "card", "settings"].includes(h)) renderHome(h);
  });
  // notes left by the page before a reload: a finished join, a sign-out
  try {
    if (sessionStorage.getItem("rt-acct-welcome")) setTimeout(() => toast("You're in. Welcome to the Right Team network."), 400);
    if (sessionStorage.getItem("rt-acct-out")) setTimeout(() => toast("Signed out."), 400);
    sessionStorage.removeItem("rt-acct-welcome"); sessionStorage.removeItem("rt-acct-out");
  } catch (e) {}
  route();
})();
