/* hire.html: people who hire creators (a brand or an individual) sign up or sign in, then see
   full profiles on /creators. Every rule lives in the database
   (supabase/migrations/20261223000000_hirer_accounts.sql):
     POST /auth/v1/otp, /auth/v1/verify       a 6-digit code on WhatsApp (Indian numbers) or by email
     POST /rest/v1/rpc/hire_options, my_hirer, save_my_hirer
   The login is kept on this device in localStorage ("rt-hire-session"); /creators reads it to ask
   for full profiles. Steps: who you are (Brand / Individual) → your number or email → the code → your
   details → done. Each step is a history entry, so the phone's own Back button works too. */
(() => {
  const CFG = (window.RT && RT.site && RT.site.onboarding) || {};
  const API = (CFG.supabaseUrl || "").replace(/\/$/, "");
  const KEY = CFG.supabaseAnonKey || "";
  const TS_KEY = CFG.turnstileSiteKey || "";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s = "") => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const view = $("#acView"), loading = $("#acLoading");
  const HIRING_FOR = ["Reels / posts", "UGC (videos without posting)", "Event or shoot", "Long-term ambassador", "Not sure yet"];
  const I = {
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    brand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/></svg>',
    person: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
  };

  if (!API || !KEY) { loading.innerHTML = "<span>Sign-up isn't set up on this site yet.</span>"; return; }

  /* ---------------- session (kept on this device until they sign out) ---------------- */
  const SKEY = "rt-hire-session", DKEY = "rt-hire-draft";
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) {}
  const saveSession = (s) => { session = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) {} };
  const fromAuth = (d) => ({ access: d.access_token, refresh: d.refresh_token, expires: Date.now() + (d.expires_in || 3600) * 1000,
    phone: d.user && d.user.phone ? "+" + String(d.user.phone).replace(/^\+/, "") : "", email: (d.user && d.user.email) || "" });
  // what they typed, so a reload or the phone's Back button doesn't lose it (no contact details are kept)
  let draft = {};
  try { draft = JSON.parse(sessionStorage.getItem(DKEY) || "{}") || {}; } catch (e) {}
  const saveDraft = () => { try { sessionStorage.setItem(DKEY, JSON.stringify(draft)); } catch (e) {} };

  class ApiError extends Error { constructor(msg, hint, status) { super(msg); this.hint = hint || ""; this.status = status || 0; } }
  const authMsg = (d) => d.error_description || d.msg || d.message || "";

  /* ---------------- security check (Cloudflare Turnstile), same as /account ---------------- */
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
          sitekey: TS_KEY, execution: "execute", appearance: "interaction-only", action: "hire",
          callback: (tok) => tsWait && tsWait.ok(tok),
          "error-callback": () => { tsWait && tsWait.bad(capErr("The security check didn't pass. Please try again.")); return true; },
          "timeout-callback": () => tsWait && tsWait.bad(capErr("The security check timed out. Please try again.")),
          "before-interactive-callback": () => document.body.classList.add("hr-asking"),
          "after-interactive-callback": () => document.body.classList.remove("hr-asking"),
        });
      } else window.turnstile.reset(tsWidget);
      window.turnstile.execute(tsWidget);
    });
  }
  const capMsg = (err) => err.hint === "captcha" ? err.message
    : /captcha/i.test(err.hint + " " + err.message) ? "The security check didn't pass. Please try again." : "";

  async function authCall(method, path, body) {
    if (TS_KEY && body && /^otp/.test(path)) body = { ...body, gotrue_meta_security: { captcha_token: await captcha() } };
    const h = { apikey: KEY };
    if (body) h["Content-Type"] = "application/json";
    const r = await fetch(`${API}/auth/v1/${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(authMsg(d) || `Request failed (${r.status})`, d.error_code || d.code || "", r.status);
    return d;
  }
  async function token() {
    if (!session) throw new ApiError("signed-out", "signin");
    if (Date.now() > session.expires - 60000) {
      try { const keep = { phone: session.phone, email: session.email }; const n = fromAuth(await authCall("POST", "token?grant_type=refresh_token", { refresh_token: session.refresh })); saveSession({ ...n, phone: n.phone || keep.phone, email: n.email || keep.email }); }
      catch (e) { saveSession(null); throw new ApiError("signed-out", "signin"); }
    }
    return session.access;
  }
  async function rpc(fn, body = {}) {
    const h = { apikey: KEY, "Content-Type": "application/json", Authorization: `Bearer ${session ? await token() : KEY}` };
    const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    if (r.status === 401) { saveSession(null); throw new ApiError("signed-out", "signin", 401); }
    if (!r.ok) throw new ApiError((d && d.message) || `Request failed (${r.status})`, (d && d.hint) || "", r.status);
    return d;
  }

  /* ---------------- screens ---------------- */
  let toastT;
  const toast = (msg, bad = false) => { const t = $("#toast"); t.textContent = msg; t.hidden = false; t.classList.toggle("is-bad", bad); clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 3200); };
  const show = (html, focus = true) => {
    loading.hidden = true; view.hidden = false; view.innerHTML = html; window.scrollTo(0, 0);
    const h = $("h1", view); if (focus && h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  };
  const busy = (btn, on, text) => { if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.textContent = text || "Please wait…"; btn.disabled = true; } else { btn.textContent = btn.dataset.t || btn.textContent; btn.disabled = false; } };
  const errBox = (form, msg) => { const e = $(".ac-err", form); if (e) { e.textContent = msg; e.hidden = !msg; if (msg) e.scrollIntoView({ block: "nearest" }); } };
  const backBtn = `<button class="ac-back" type="button" data-back>${I.back}<span>Back</span></button>`;
  const stepLine = (n) => `<p class="ac-step">Step ${n} of 3</p>`;

  let OPTS = { open: false, phone: false, email: true };
  let ME = null;          // my_hirer()

  /* history: every screen is an entry, so the phone's Back button (and ours) walks back through them */
  const go = (name, push = true) => {
    if (push) history.pushState({ hire: name }, "", location.pathname + location.search);
    render(name);
  };
  // the code screen takes the place of the number screen in history, so after sign-up Back never lands on a code
  const swap = (name) => { history.replaceState({ hire: name }, "", location.pathname + location.search); render(name); };
  window.addEventListener("popstate", (e) => render((e.state && e.state.hire) || "start"));
  view.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-swap]"); if (sw) return swap(sw.dataset.swap);
    if (e.target.closest("[data-back]")) history.back();
  });

  function render(name) {
    // once signed in, the code screens are behind them; Back from details goes to the choice, never to the code
    if (session && (name === "contact" || name === "code")) name = ME && ME.hirer ? "done" : "details";
    if (!session && (name === "details" || name === "done")) name = "start";
    if (name === "start") return renderStart();
    if (name === "contact") return renderContact();
    if (name === "code") return renderCode();
    if (name === "details") return renderDetails();
    if (name === "done") return renderDone();
    renderStart();
  }

  // 1. who is hiring: two doors
  function renderStart() {
    if (!OPTS.open && !session) return renderClosed();
    show(`
      <section class="ac-auth hr">
        <h1 class="ac-h1">Hire creators</h1>
        <p class="ac-sub">See full profiles of creators across India and contact the ones who fit. Free to sign up.</p>
        <p class="ac-label" id="kindQ">Who's hiring?</p>
        <div class="hr-doors" role="group" aria-labelledby="kindQ">
          <button class="hr-door" type="button" data-kind="brand" aria-pressed="${draft.kind === "brand"}">
            <span class="hr-door__ic">${I.brand}</span><span><b>A brand or business</b><small>A company, shop, agency or startup</small></span>
          </button>
          <button class="hr-door" type="button" data-kind="individual" aria-pressed="${draft.kind === "individual"}">
            <span class="hr-door__ic">${I.person}</span><span><b>Just me</b><small>A wedding, an event, a personal project</small></span>
          </button>
        </div>
        <ul class="hr-gets">
          <li>${I.check}<span>Full profiles: handle, bio, past brand work and reels</span></li>
          <li>${I.check}<span>5 free credits to contact creators (opening soon)</span></li>
          <li>${I.check}<span>Creators' numbers stay private until they choose to share</span></li>
        </ul>
        ${session ? `<button class="ac-btn ac-btn--plain" type="button" data-out>Sign out</button>`
          : `<p class="ac-fine">Already signed up? Pick one and use the same number or email.</p>`}
        <p class="ac-fine">A creator? <a href="join">Join the network</a> instead.</p>
      </section>`);
    $$("[data-kind]", view).forEach((b) => b.addEventListener("click", () => {
      draft.kind = b.dataset.kind; saveDraft();
      go(session ? "details" : "contact");
    }));
    const out = $("[data-out]", view); out && out.addEventListener("click", signOut);
  }

  function renderClosed() {
    show(`
      <section class="ac-auth hr">
        <h1 class="ac-h1">Opening soon</h1>
        <p class="ac-sub">Sign-up for brands and people who hire creators opens shortly. Until then, tell us what you need and we'll pick the creators for you.</p>
        <a class="ac-btn ac-btn--ink" href="start?service=social-creators">Get a shortlist from us</a>
        <a class="ac-btn ac-btn--line" href="creators">Browse creators</a>
        <button class="ac-btn ac-btn--plain" type="button" data-invited>Invited early? Sign in</button>
      </section>`);
    $("[data-invited]", view).addEventListener("click", () => { draft.kind = draft.kind || "brand"; saveDraft(); go("contact"); });
  }

  const asIdentity = (raw) => {
    const v = String(raw || "").trim();
    if (v.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? { email: v.toLowerCase() } : null;
    let d = v.replace(/[^\d+]/g, "");
    if (/^\d{10}$/.test(d)) d = "+91" + d;                        // an Indian number typed without the code
    else if (/^0\d{10}$/.test(d)) d = "+91" + d.slice(1);
    else if (/^91\d{10}$/.test(d)) d = "+" + d;
    return /^\+\d{8,15}$/.test(d) ? { phone: d } : null;
  };
  let pendingId = null;   // the number or email the code went to (memory only)

  // 2. number or email
  function renderContact() {
    const both = OPTS.phone && OPTS.email;
    if (!OPTS.phone && !OPTS.email) return show(`<section class="ac-auth hr">${backBtn}<h1 class="ac-h1">Codes are paused</h1><p class="ac-sub">Sign-in codes are switched off for a short while. Please try again later.</p></section>`);
    const label = both ? "WhatsApp number or email" : OPTS.phone ? "WhatsApp number" : "Email";
    show(`
      <section class="ac-auth hr">
        ${backBtn}${stepLine(1)}
        <h1 class="ac-h1">Where should we send your code?</h1>
        <p class="ac-sub">${OPTS.phone ? "Indian numbers get a 6-digit code on WhatsApp from Right Team." : "We'll email you a 6-digit code."}${both ? " Outside India? Use your email." : ""}</p>
        <form class="ac-form" id="askForm" novalidate>
          <label class="ac-label" for="cwho">${label}</label>
          <div class="ac-field"><input id="cwho" inputmode="${OPTS.phone ? "tel" : "email"}" autocomplete="${OPTS.phone ? "tel" : "email"}" enterkeyhint="send" placeholder="${OPTS.phone ? "98765 43210" : "you@brand.com"}" required></div>
          <p class="ac-err" role="alert" hidden></p>
          <button class="ac-btn ac-btn--ink" type="submit">Send code</button>
        </form>
        <p class="ac-fine">By continuing you agree to our <a href="terms">Terms</a> and <a href="privacy">Privacy Policy</a>.</p>
      </section>`);
    $("#askForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.currentTarget, btn = $("button", f), v = asIdentity($("#cwho").value);
      if (!v || (v.phone && !OPTS.phone) || (v.email && !OPTS.email)) return errBox(f, !OPTS.email ? "Enter your WhatsApp number." : !OPTS.phone ? "Enter your email address." : "Enter your WhatsApp number or email.");
      if (v.phone && !/^\+91[6-9]\d{9}$/.test(v.phone)) return errBox(f, OPTS.email ? "Codes on WhatsApp work for Indian (+91) numbers only. Use your email instead." : "Codes on WhatsApp work for Indian (+91) numbers only.");
      busy(btn, true, "Sending…"); errBox(f, "");
      try {
        await authCall("POST", "otp", v.phone ? { phone: v.phone, create_user: true } : { email: v.email, create_user: true });
        pendingId = v; lastSent = Date.now();
        swap("code");
      } catch (err) {
        busy(btn, false);
        errBox(f, capMsg(err) || (err.status === 429 ? "Too many codes asked for. Please wait a few minutes." : "Couldn't send the code. Check the number or email and try again."));
      }
    });
  }

  // 3. the code
  function renderCode() {
    if (!pendingId) return render("contact");
    const id = pendingId;
    show(`
      <section class="ac-auth hr">
        <button class="ac-back" type="button" data-swap="contact">${I.back}<span>Back</span></button>${stepLine(2)}
        <h1 class="ac-h1">Enter the code</h1>
        <p class="ac-sub">We sent a 6-digit code ${id.phone ? `on WhatsApp to <b>${esc(id.phone)}</b>. Look for the message from Right Team` : `to <b>${esc(id.email)}</b>. Check spam too`}. It works for 10 minutes.</p>
        <form class="ac-form" id="codeForm" novalidate>
          <label class="ac-label" for="code">6-digit code</label>
          <div class="ac-field ac-field--code"><input id="code" inputmode="numeric" autocomplete="one-time-code" enterkeyhint="done" maxlength="6" pattern="[0-9]{6}" required></div>
          <p class="ac-err" role="alert" hidden></p>
          <button class="ac-btn ac-btn--ink" type="submit">Continue</button>
          <button class="ac-btn ac-btn--plain" type="button" data-again>Send a new code</button>
        </form>
      </section>`);
    const codeIn = $("#code");
    codeIn.focus({ preventScroll: true });
    codeIn.addEventListener("input", () => { codeIn.value = codeIn.value.replace(/\D/g, "").slice(0, 6); if (codeIn.value.length === 6) $("#codeForm").requestSubmit(); });
    const again = $("[data-again]", view);
    cooldown(again);
    again.addEventListener("click", async () => {
      busy(again, true, "Sending…");
      try { await authCall("POST", "otp", id.phone ? { phone: id.phone, create_user: true } : { email: id.email, create_user: true }); lastSent = Date.now(); toast("New code sent."); }
      catch (err) { toast(capMsg(err) || (err.status === 429 ? "Please wait a minute before asking for another code." : "Couldn't send the code."), true); }
      busy(again, false); cooldown(again);
    });
    let checking = false;
    $("#codeForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (checking) return;
      const f = e.currentTarget, btn = $("button[type=submit]", f), code = codeIn.value.replace(/\D/g, "");
      if (code.length !== 6) return errBox(f, "Enter the 6 digits from the message.");
      checking = true; busy(btn, true, "Checking…"); errBox(f, "");
      try {
        const d = await authCall("POST", "verify", id.phone ? { type: "sms", phone: id.phone, token: code } : { type: "email", email: id.email, token: code });
        saveSession(fromAuth(d)); pendingId = null;
        await afterSignIn();
      } catch (err) {
        checking = false; busy(btn, false);
        errBox(f, err.status === 429 ? "Too many tries. Please wait a few minutes." : "That code didn't work or has expired. Check it, or send a new one.");
      }
    });
  }
  // Supabase allows one code a minute per person: show the wait instead of letting people hit the limit
  const WAIT_MS = 60000;
  let lastSent = 0, cdTimer = null;
  function cooldown(btn) {
    clearInterval(cdTimer);
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    const tick = () => {
      const left = Math.ceil((lastSent + WAIT_MS - Date.now()) / 1000);
      if (left <= 0 || !btn.isConnected) { clearInterval(cdTimer); btn.disabled = false; btn.textContent = btn.dataset.label; return; }
      btn.disabled = true; btn.textContent = `Send a new code in ${left}s`;
    };
    tick(); cdTimer = setInterval(tick, 1000);
  }

  // after the code: a returning hirer goes straight to "done", a new one fills in details.
  // replaceState: Back from the next screen skips the code screen.
  async function afterSignIn() {
    OPTS = await rpc("hire_options").catch(() => OPTS);
    ME = await rpc("my_hirer");
    if (!ME.open) { history.replaceState({ hire: "start" }, "", location.pathname); return renderClosedSignedIn(); }
    const next = ME.hirer ? "done" : "details";
    history.replaceState({ hire: next }, "", location.pathname + location.search);
    render(next);
  }
  function renderClosedSignedIn() {
    show(`<section class="ac-auth hr"><h1 class="ac-h1">Opening soon</h1><p class="ac-sub">You're signed in, but sign-up for hiring isn't open yet. We'll let you know when it is.</p>
      <a class="ac-btn ac-btn--ink" href="start?service=social-creators">Get a shortlist from us</a>
      <button class="ac-btn ac-btn--plain" type="button" data-out>Sign out</button></section>`);
    $("[data-out]", view).addEventListener("click", signOut);
  }

  // 4. details
  function renderDetails() {
    const h = (ME && ME.hirer) || {};
    const kind = draft.kind || h.kind || "brand";
    const v = { name: draft.name ?? h.name ?? "", brand: draft.brand_name ?? h.brand_name ?? "", city: draft.city ?? h.city ?? "",
      hiring: draft.hiring_for || h.hiring_for || [] };
    const brand = kind === "brand";
    show(`
      <section class="ac-auth hr">
        ${backBtn}${ME && ME.hirer ? `<p class="ac-step">Your details</p>` : stepLine(3)}
        <h1 class="ac-h1">${ME && ME.hirer ? "Edit your details" : "About you"}</h1>
        <p class="ac-sub">Creators see this when you contact them, so they know who's asking.</p>
        <form class="ac-form" id="detForm" novalidate>
          <label class="ac-label" for="dName">Your name</label>
          <div class="ac-field"><input id="dName" autocomplete="name" enterkeyhint="next" maxlength="80" value="${esc(v.name)}" required></div>
          ${brand ? `<label class="ac-label" for="dBrand">Brand or company name</label>
          <div class="ac-field"><input id="dBrand" autocomplete="organization" enterkeyhint="next" maxlength="80" value="${esc(v.brand)}" required></div>` : ""}
          <label class="ac-label" for="dCity">City</label>
          <div class="ac-field"><input id="dCity" autocomplete="address-level2" enterkeyhint="next" maxlength="60" value="${esc(v.city)}" required></div>
          <p class="ac-label" id="forQ">What are you hiring for? <small>Pick any</small></p>
          <div class="ac-chipset" role="group" aria-labelledby="forQ">
            ${HIRING_FOR.map((x) => `<button class="ac-chip" type="button" data-for="${esc(x)}" aria-pressed="${v.hiring.includes(x)}">${esc(x)}</button>`).join("")}
          </div>
          <p class="ac-err" role="alert" hidden></p>
          <button class="ac-btn ac-btn--ink" type="submit">${ME && ME.hirer ? "Save" : "Finish sign-up"}</button>
          <p class="ac-fine">Signing up as ${brand ? "a brand" : "an individual"}. <button class="ac-link" type="button" data-back>Change</button></p>
        </form>
      </section>`, false);
    const f = $("#detForm");
    const keep = () => {
      draft.name = $("#dName").value; draft.city = $("#dCity").value;
      if ($("#dBrand")) draft.brand_name = $("#dBrand").value;
      draft.hiring_for = $$("[data-for]", f).filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.for);
      saveDraft();
    };
    f.addEventListener("input", () => { keep(); errBox(f, ""); });
    $$("[data-for]", f).forEach((b) => b.addEventListener("click", () => {
      const on = b.getAttribute("aria-pressed") !== "true";
      // "Not sure yet" and the rest don't go together
      if (on && b.dataset.for === "Not sure yet") $$("[data-for]", f).forEach((o) => o.setAttribute("aria-pressed", "false"));
      if (on && b.dataset.for !== "Not sure yet") { const ns = $('[data-for="Not sure yet"]', f); ns && ns.setAttribute("aria-pressed", "false"); }
      b.setAttribute("aria-pressed", on); keep();
    }));
    // Enter moves to the next box instead of sending the form half-filled
    const order = ["dName", "dBrand", "dCity"].map((id) => document.getElementById(id)).filter(Boolean);
    order.forEach((el, i) => el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const n = order[i + 1]; n ? n.focus() : $("[data-for]", f).focus();
    }));
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); keep();
      const btn = $("button[type=submit]", f);
      const body = { kind, name: draft.name.trim(), brand_name: brand ? (draft.brand_name || "").trim() : "", city: draft.city.trim(), hiring_for: draft.hiring_for };
      if (body.name.length < 2) return errBox(f, "Enter your name."), $("#dName").focus();
      if (brand && body.brand_name.length < 2) return errBox(f, "Enter your brand or company name."), $("#dBrand").focus();
      if (body.city.length < 2) return errBox(f, "Enter your city."), $("#dCity").focus();
      if (!body.hiring_for.length) return errBox(f, "Pick what you're hiring for.");
      busy(btn, true, "Saving…"); errBox(f, "");
      try {
        const first = !(ME && ME.hirer);
        ME = await rpc("save_my_hirer", { p: body });
        draft = {}; saveDraft();
        if (first) { history.replaceState({ hire: "done" }, "", location.pathname + location.search); renderDone(true); }
        else { toast("Details saved."); history.back(); }
      } catch (err) {
        busy(btn, false);
        if (err.hint === "signin") { toast("Please sign in again.", true); return go("start"); }
        errBox(f, err.message || "Couldn't save. Check your connection and try again.");
      }
    });
  }

  // 5. done
  function renderDone(fresh = false) {
    if (!ME || !ME.hirer) return render("details");
    const h = ME.hirer;
    if (h.status === "blocked") return show(`<section class="ac-auth hr"><h1 class="ac-h1">Account paused</h1><p class="ac-sub">This account can't see full profiles right now. Write to us if you think it's a mistake.</p><button class="ac-btn ac-btn--plain" type="button" data-out>Sign out</button></section>`), $("[data-out]", view).addEventListener("click", signOut);
    const who = h.kind === "brand" && h.brand_name ? h.brand_name : h.name.split(" ")[0];
    show(`
      <section class="ac-auth hr">
        <p class="hr-badge">${I.check}<span>${fresh ? "You're signed up" : "Signed in"}</span></p>
        <h1 class="ac-h1">${fresh ? `Welcome, ${esc(who)}` : `Hi, ${esc(who)}`}</h1>
        <p class="ac-sub">Full creator profiles are open to you now: handles, bios, past brand work and reels.</p>
        <a class="ac-btn ac-btn--ink" href="creators#directory">See full profiles</a>
        <div class="hr-credits">
          <p><b>${Number(ME.credits) || 0}</b><span>free credit${Number(ME.credits) === 1 ? "" : "s"}</span></p>
          <small>Coming soon: spend a credit to send a creator your request. If they don't reply within 5 days, you get it back.</small>
        </div>
        <button class="ac-btn ac-btn--line" type="button" data-edit>Edit your details</button>
        <button class="ac-btn ac-btn--plain" type="button" data-out>Sign out</button>
        <p class="ac-fine">Signed in as ${esc(session.phone || session.email || "")}</p>
      </section>`);
    $("[data-edit]", view).addEventListener("click", () => { draft = { kind: h.kind }; saveDraft(); go("details"); });
    $("[data-out]", view).addEventListener("click", signOut);
  }

  async function signOut() {
    const s = session; saveSession(null); ME = null; draft = {}; saveDraft();
    if (s) fetch(`${API}/auth/v1/logout`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${s.access}` } }).catch(() => {});
    history.replaceState({ hire: "start" }, "", location.pathname);
    renderStart(); toast("Signed out.");
  }

  /* ---------------- boot ---------------- */
  (async () => {
    try {
      OPTS = await rpc("hire_options").catch(() => OPTS);
      if (session) {
        try { ME = await rpc("my_hirer"); } catch (err) { if (err.hint !== "signin") throw err; }
        if (ME && ME.signed_in && !ME.open) { history.replaceState({ hire: "start" }, "", location.pathname); return renderClosedSignedIn(); }
      }
      const start = session && ME && ME.hirer ? "done" : session && ME ? (draft.kind ? "details" : "start") : "start";
      history.replaceState({ hire: start }, "", location.pathname + location.search);
      render(start);
    } catch (err) {
      show(`<section class="ac-auth hr"><h1 class="ac-h1">Something went wrong</h1><p class="ac-sub">${esc(err.message)}</p><button class="ac-btn ac-btn--ink" data-retry>Try again</button></section>`);
      $("[data-retry]", view).addEventListener("click", () => location.reload());
    }
  })();
})();
