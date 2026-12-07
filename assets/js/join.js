/* Creator join form (join.html), v3: private details first, Instagram last, in 3 steps.
   Step 1 Contact: WhatsApp, country + state/region + city.
   Step 2 Your content: niches, rate band, date of birth.
   Step 3 Instagram: handle, a preview of the profile as brands will see it, consent, Join.
   Next checks only the current step; Back and the phone's back button keep every answer.
   Nothing about the creator is looked up or stored until they reach the Instagram step:
     found      -> "Is this you?"; name, followers, bio and top posts come from Instagram.
                   The picture is saved into our storage right after Join (action "picture").
     not_found  -> short message; joining is blocked
     no answer  -> they type name + followers and upload a photo instead
   After Join: optional details, saved with a secret join_creator() returned. The secret lives only
   in this page's memory, for 2 hours: closing the tab ends it.
   Supabase (see supabase/migrations/20261209000000_join_end.sql):
     POST /rest/v1/rpc/handle_available, /rpc/join_creator, /rpc/add_creator_details
     POST /functions/v1/instagram  { action: "check" | "picture" }
     POST /storage/v1/object/creator-uploads/pending/<uuid>.jpg   (photo / screenshots)
   Events go through assets/js/rt-core.js: field names and outcomes only, never answers. */
(() => {
  const form = document.getElementById("joinForm");
  if (!form) return;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CFG = (window.RT && RT.site && RT.site.onboarding) || {};
  const API = (CFG.supabaseUrl || "").replace(/\/$/, "");
  const KEY = CFG.supabaseAnonKey || "";
  const READY = !!(API && KEY);
  const DRAFT = "rt-join-draft-v3";
  const CONSENT_VERSION = "2026-12b";
  const VARIANT = "end";
  const MAX_LANGS = 20;            // the server keeps up to 20
  const core = window.RTCore || { flags: Promise.resolve({}), log() {}, flush() {} };
  const t0 = Date.now();
  let touched = false, finished = false;
  try { localStorage.removeItem("rt-join-draft-v1"); localStorage.removeItem("rt-join-draft-v2"); } catch { /* older drafts */ }

  const OPT = {
    countries: ["India", "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia", "Australia", "Austria",
      "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia",
      "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cambodia", "Cameroon", "Canada",
      "Cape Verde", "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros", "Congo", "Costa Rica", "Côte d'Ivoire",
      "Croatia", "Cuba", "Cyprus", "Czechia", "Democratic Republic of the Congo", "Denmark", "Djibouti", "Dominica", "Dominican Republic",
      "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji", "Finland", "France",
      "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti",
      "Honduras", "Hong Kong", "Hungary", "Iceland", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy", "Jamaica", "Japan", "Jordan",
      "Kazakhstan", "Kenya", "Kiribati", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein",
      "Lithuania", "Luxembourg", "Macao", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania",
      "Mauritius", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar", "Namibia",
      "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman",
      "Pakistan", "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Qatar",
      "Romania", "Russia", "Rwanda", "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino",
      "São Tomé and Príncipe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia",
      "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden",
      "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago",
      "Tunisia", "Turkey", "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States",
      "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"],
    states: ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
      "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
      "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
      "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir",
      "Ladakh", "Lakshadweep", "Puducherry"],
    niches: ["Fashion & Beauty", "Lifestyle", "Food", "Travel", "Health & Fitness", "Tech", "Business", "Finance & Education", "Parenting", "Comedy", "Gaming", "City & Local"],
    bands: [["not_yet", "Haven't charged yet"], ["under_2k", "Under ₹2K"], ["2k_5k", "₹2K–5K"], ["5k_10k", "₹5K–10K"], ["10k_25k", "₹10K–25K"], ["25k_50k", "₹25K–50K"], ["50k_plus", "₹50K+"]],
    langs_top: ["Hindi", "English", "Bengali", "Marathi", "Telugu", "Tamil", "Gujarati", "Kannada", "Malayalam", "Odia", "Punjabi", "Urdu", "Assamese", "Bhojpuri"],
    langs_more: ["Maithili", "Konkani", "Kashmiri", "Sindhi", "Nepali", "Manipuri", "Dogri", "Bodo", "Santali", "Sanskrit", "Rajasthani", "Haryanvi", "Tulu", "Chhattisgarhi",
      "Arabic", "Spanish", "French", "Portuguese", "German", "Indonesian", "Malay", "Russian", "Japanese", "Korean", "Mandarin", "Turkish", "Thai", "Sinhala"],
    platforms: ["YouTube", "Facebook", "Snapchat", "X", "LinkedIn", "Podcasts"],
    roles: ["Influencer / content creator", "YouTube videos", "UGC", "Shoots & edits", "Podcasts", "AI content", "Blogging"],
    collabs: ["Paid collabs", "Long-term partnerships", "Influencer campaigns", "Events", "UGC without posting", "Podcasts", "Barter", "Affiliate"],
  };
  // which field each server-side hint belongs to
  const HINT_FIELD = { handle: "#handleField", name: "#nameField", ig_followers: "#igFollowersField", photo: "#photoField",
    whatsapp: "#waField", country: "#countryField", state: "#stateField", city: "#cityField", niches: "[data-required=niches]",
    rates: "[data-required=rates]", date_of_birth: "#dobField", consent: "[data-required=consent]",
    email: "#emailField", yt_subscribers: "#ytSubsField", insights: "#m-ins" };

  /* ---------- build chips, radios, selects ---------- */
  $$("[data-chips]").forEach((box) => {
    const key = box.dataset.chips, pre = box.closest("#moreForm") ? "m" : "c";
    const name = key.startsWith("langs") ? "langs" : key;
    box.innerHTML = OPT[key].map((v, i) => `<input type="checkbox" name="${name}" id="${pre}-${key}-${i}" value="${v}"><label for="${pre}-${key}-${i}">${v}</label>`).join("");
  });
  $$("[data-radios]").forEach((box) => {
    const key = box.dataset.radios;
    box.innerHTML = OPT[key].map(([v, t], i) => `<input type="radio" name="rate_band" id="r-${key}-${i}" value="${v}"><label for="r-${key}-${i}">${t}</label>`).join("");
  });
  $$("select[data-options]").forEach((sel) => {
    const key = sel.dataset.options;
    sel.innerHTML = (key === "countries" ? "" : `<option value="">Choose…</option>`) + OPT[key].map((v) => `<option>${v}</option>`).join("");
  });
  // a limit across one or more chip groups: greys out the rest and says how many are picked
  const limit = (inputs, max, countEl, word) => {
    const sync = () => {
      const on = inputs().filter((x) => x.checked).length;
      inputs().forEach((x) => { x.disabled = !x.checked && on >= max; });
      if (countEl) countEl.textContent = on ? `${on} of ${max} picked${on >= max ? " (that's the most)" : ""}` : word;
    };
    return sync;
  };
  const syncNiches = limit(() => $$("input[name=niches]", form), 3, $("#nicheCount"), "Pick up to 3");
  form.addEventListener("change", (e) => { if (e.target.name === "niches") syncNiches(); });

  /* ---------- country: India picks a state, everyone else types a region ---------- */
  const country = form.elements.country, stateField = $("#stateField"), regionField = $("#regionField");
  const syncCountry = () => {
    const india = country.value === "India";
    stateField.hidden = !india; regionField.hidden = india;
  };
  country.addEventListener("change", syncCountry);

  /* ---------- small helpers ---------- */
  // counts: 12500 / 12.5k / 1.2L / 1.5M
  const parseCount = (s) => {
    s = String(s || "").toLowerCase().replace(/[,\s+₹$€£]/g, "");
    if (!s) return 0;
    const m = s.match(/^(\d+(?:\.\d+)?)(k|l|lakh|m)?$/);
    if (!m) return NaN;
    return Math.round(parseFloat(m[1]) * ({ k: 1e3, l: 1e5, lakh: 1e5, m: 1e6 }[m[2]] || 1));
  };
  $$("[data-count]").forEach((el) => el.addEventListener("input", () => {
    const n = parseCount(el.value), out = el.parentElement.querySelector(".join__num");
    out.textContent = el.value && !isNaN(n) && /[a-z]/i.test(el.value) ? `= ${n.toLocaleString("en-IN")}` : "";
  }));
  const isUrl = (v) => !v || /^https?:\/\/\S{3,}$/i.test(v);
  // "@Name", "instagram.com/name/?igsh=..", "https://www.instagram.com/stories/name/123" -> "name".
  // A link to a post or reel has no handle in it, so it gives "" (and an error).
  const isPostLink = (v) => /(?:instagram\.com|instagr\.am)\/(p|reels?|tv|explore)\//i.test(v);
  const normHandle = (v) => {
    let s = String(v || "").trim().replace(/\s+/g, "");
    const m = s.match(/(?:instagram\.com|instagr\.am)\/(?:stories\/)?([^/?#]+)/i);
    if (m) s = /^(p|reel|reels|tv|explore|accounts)$/i.test(m[1]) ? "" : m[1];
    return s.replace(/^@+/, "").replace(/[/?#].*$/, "").toLowerCase();
  };
  const waDigits = (v) => String(v || "").replace(/[\s().-]/g, "");
  const waOk = (v) => /^\+?\d{10,15}$/.test(waDigits(v));
  const escT = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const nfmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, "") + "K" : String(n));
  const fieldOf = (sel) => { const el = $(sel); return el && (el.classList.contains("field") ? el : el.closest(".field")); };
  const setErr = (field, bad, msg) => {
    if (!field) return;
    field.classList.toggle("has-error", bad);
    const e = field.querySelector(".form-error");
    if (e && msg) e.textContent = msg; else if (e && e.dataset.msg) e.textContent = e.dataset.msg;
    $$("input,textarea,select", field).forEach((x) => x.setAttribute("aria-invalid", bad));
  };
  const visible = (el) => !el.closest("[hidden]");

  /* ---------- date of birth: three boxes ---------- */
  const dob = { d: $("#j-dob-d"), m: $("#j-dob-m"), y: $("#j-dob-y") };
  [dob.d, dob.m].forEach((el, i) => el.addEventListener("input", () => {
    el.value = el.value.replace(/\D/g, "");
    if (el.value.length === 2) [dob.m, dob.y][i].focus();   // move on once two digits are in
  }));
  dob.y.addEventListener("input", () => { dob.y.value = dob.y.value.replace(/\D/g, ""); });
  const dobValue = () => {
    const d = +dob.d.value, m = +dob.m.value, y = +dob.y.value;
    if (!d || !m || dob.y.value.length !== 4) return "";
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";   // e.g. 31/02
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };
  const dobMsg = () => {
    const v = dobValue();
    if (!dob.d.value && !dob.m.value && !dob.y.value) return "Enter your date of birth.";
    if (!v) return "Check the date: day, month and a 4-digit year.";
    const [y, m, d] = v.split("-").map(Number), t = new Date();
    let age = t.getFullYear() - y;
    if (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d)) age--;
    if (age < 13) return "You need to be at least 13 to join.";
    if (age > 100) return "Check the year of your date of birth.";
    return "";
  };

  /* ---------- API ---------- */
  const headers = (extra) => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra });
  async function rpc(fn, body) {
    const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error((j && j.message) || "Request failed"); e.hint = j && j.hint; throw e; }
    return j;
  }
  const igCall = (body, opts = {}) => fetch(`${API}/functions/v1/instagram`,
    { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body), ...opts });
  async function upload(blob, hint = "photo") {
    const path = `pending/${crypto.randomUUID()}.jpg`;
    const r = await fetch(`${API}/storage/v1/object/creator-uploads/${path}`, { method: "POST", headers: headers({ "Content-Type": "image/jpeg", "x-upsert": "false" }), body: blob });
    if (!r.ok) throw Object.assign(new Error("A photo didn't upload. Please try again."), { hint, kind: `upload_${r.status}` });
    return path;
  }

  /* ---------- images: downscale + re-encode (drops EXIF / GPS) ---------- */
  const shrink = (file, max = 1600) => new Promise((res, rej) => {
    // some Android pickers report no type at all: let the browser try to decode it instead of refusing
    if (file.type && !file.type.startsWith("image/")) return rej(new Error("type"));
    if (file.size > 30 * 1024 * 1024) return rej(new Error("huge"));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? res({ blob: b, w: img.naturalWidth, h: img.naturalHeight }) : rej(new Error("encode"))), "image/jpeg", 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("decode")); };
    img.src = url;
  });
  // images still being resized; Join / Save wait for these so nothing is silently dropped
  const pending = new Set();
  const track = (fn) => () => { const p = fn(); pending.add(p); p.finally(() => pending.delete(p)); };
  const settle = () => Promise.allSettled([...pending]);

  /* ---------- Instagram lookup (the last section) ---------- */
  const handleField = $("#handleField"), handleIg = $("#handleIg"), manual = $("#igManual"), photoField = $("#photoField");
  // ig.state: "" (not checked) | "found" | "not_found" | "error" | "taken"
  let ig = { state: "", handle: "", data: null }, igSeq = 0, photoBlob = null;
  const igSay = (cls, html) => { handleIg.className = `join__ig ${cls}`; handleIg.innerHTML = html; handleIg.hidden = !html; };
  const card = $("#profileCard");
  // the creator's profile as brands will see it: Instagram's data plus their own answers from steps 1-2
  const renderCard = () => {
    if (ig.state !== "found" || !ig.data) { card.hidden = true; card.innerHTML = ""; return; }
    const j = ig.data, name = j.name || j.username || ig.handle;
    const pic = photoBlob && !preview.hidden ? preview.src : /^https:\/\//.test(j.picture || "") ? j.picture : "";
    const india = country.value === "India";
    const place = [form.city.value.trim(), india ? "" : country.value].filter(Boolean).join(", ");
    const niches = $$("input[name=niches]:checked", form).map((x) => x.value);
    card.innerHTML = `<p class="join__card-ask">Is this you?</p>
      <div class="join__card-box">
        <div class="join__card-who">
          ${pic ? `<img class="join__card-pic" src="${escT(pic)}" alt="" referrerpolicy="no-referrer">` : ""}
          <span class="join__card-pic join__card-initial" aria-hidden="true"${pic ? " hidden" : ""}>${escT(name.trim().charAt(0).toUpperCase() || "@")}</span>
          <div><b class="join__card-name">${escT(name)}</b><span class="join__card-handle">@${escT(j.username || ig.handle)}</span></div>
        </div>
        <dl class="join__card-stats">
          ${typeof j.followers === "number" ? `<div><dt>Followers</dt><dd>${nfmt(j.followers)}</dd></div>` : ""}
          ${place ? `<div><dt>Based in</dt><dd>${escT(place)}</dd></div>` : ""}
        </dl>
        ${niches.length ? `<ul class="join__card-tags">${niches.map((n) => `<li>${escT(n)}</li>`).join("")}</ul>` : ""}
      </div>
      <p class="join__card-note">${pic ? "This is how brands will see you." : "Instagram has no profile picture for you. Add a photo below."} Not you? Change the handle above.</p>`;
    card.hidden = false;
    // no inline onerror (the CSP blocks it): a broken picture falls back to the initial
    const img = $("img.join__card-pic", card);
    if (img) img.addEventListener("error", () => { img.remove(); $(".join__card-initial", card).hidden = false; }, { once: true });
  };
  const syncManual = () => {
    manual.hidden = ig.state !== "error";
    photoField.hidden = !(ig.state === "error" || (ig.state === "found" && !(ig.data && ig.data.picture)));
    renderCard();
  };
  const NOT_FOUND = (h) => `<div>We couldn't find <b>@${escT(h)}</b>. Check the spelling, or switch to a Creator or Business account
    (<button type="button" class="join__link" data-show-switch>how</button>), then press <b>Check</b>.</div>`;
  const SERVER_DOWN = `<div><b>Instagram isn't responding right now.</b> Add your name, follower count and a photo below, and carry on.</div>`;

  async function lookupHandle() {
    const raw = form.handle.value, h = normHandle(raw), seq = ++igSeq;
    ig = { state: "", handle: h, data: null }; igSay("", ""); syncManual();
    if (!/^[a-z0-9._]{1,30}$/.test(h)) {
      if (raw.trim()) setErr(handleField, true, isPostLink(raw) ? "That's a link to a post. Paste your profile link, or type your handle." : null);
      return;
    }
    if (raw.trim() !== "@" + h) form.handle.value = "@" + h; // show exactly what we'll use
    setErr(handleField, false, null);
    if (!READY) { ig.state = "error"; syncManual(); return; }
    try {
      const free = await rpc("handle_available", { p_handle: h });
      if (seq !== igSeq) return;
      if (free === false) {
        ig.state = "taken"; core.log("ig.handle.taken", { variant: VARIANT });
        setErr(handleField, true, "This handle is already registered. Message us on Instagram to update your profile.");
        return;
      }
    } catch { /* offline: the server re-checks on join */ }

    let j = null;
    if ((await core.flags).join_ig_lookup !== false) {
      igSay("is-wait", "Looking you up on Instagram…");
      const igT = Date.now();
      try { j = await (await igCall({ action: "check", handle: h })).json().catch(() => null); }
      catch { /* network: handled as "Instagram isn't responding" */ }
      if (seq !== igSeq) return;
      core.log("ig.lookup.result", { status: (j && j.status) || "error", ms: Date.now() - igT, variant: VARIANT });
    }

    if (j && j.status === "found") {
      ig = { state: "found", handle: h, data: j };
      igSay("", "");   // the profile card below says "Is this you?" (drawn by syncManual -> renderCard)
    } else if (j && j.status === "not_found") {
      ig = { state: "not_found", handle: h, data: null };
      igSay("is-warn", NOT_FOUND(h));
      setErr(handleField, true, "We couldn't find this account on Instagram.");
    } else {
      ig = { state: "error", handle: h, data: null };
      igSay("is-warn", SERVER_DOWN);
    }
    syncManual();
  }
  form.handle.addEventListener("blur", () => { if (normHandle(form.handle.value) !== ig.handle || !ig.state) lookupHandle(); });
  $("#handleCheck").addEventListener("click", lookupHandle);
  form.handle.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); lookupHandle(); } });
  form.handle.addEventListener("input", () => { if (normHandle(form.handle.value) !== ig.handle) { ig = { state: "", handle: "", data: null }; igSay("", ""); syncManual(); } });
  handleIg.addEventListener("click", (e) => {
    if (!e.target.closest("[data-show-switch]")) return;
    const help = $("#switchHelp"); help.open = true; help.scrollIntoView({ block: "center" }); $("summary", help).focus();
  });

  /* ---------- photo (only when Instagram can't give us one) ---------- */
  const photoIn = $("#j-photo"), preview = $("#photoPreview"), photoLabel = $("#photoLabel");
  photoIn.addEventListener("change", track(async () => {
    const f = photoIn.files[0];
    if (!f) return;
    try {
      const r = await shrink(f);
      if (Math.min(r.w, r.h) < 300) throw new Error("small");
      photoBlob = r.blob;
      preview.src = URL.createObjectURL(r.blob); preview.hidden = false;
      photoLabel.textContent = "Change photo";
      setErr(photoField, false);
      renderCard();
    } catch (e) {
      core.log("upload.photo.reject", { kind: e.message });
      photoBlob = null; preview.hidden = true; photoLabel.textContent = "Choose a photo";
      setErr(photoField, true, e.message === "small" ? "That photo is too small. Use one at least 300 px wide."
        : e.message === "huge" ? "That file is too large. Choose a normal photo from your gallery."
        : "We couldn't open that photo. Use a JPG or PNG. On iPhone, a screenshot of the photo works.");
    }
  }));

  /* ---------- draft: survives a refresh (never WhatsApp, birth date or rate) ---------- */
  const KEEP = ["country", "state", "region", "city", "handle"];
  const saveDraft = () => {
    const d = { niches: $$("input[name=niches]:checked", form).map((x) => x.value) };
    KEEP.forEach((n) => { d[n] = form.elements[n].value; });
    try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* private mode */ }
  };
  let restored = false;
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) || "null");
    if (d) {
      restored = true;
      KEEP.forEach((n) => { if (typeof d[n] === "string" && d[n]) form.elements[n].value = d[n]; });
      $$("input[name=niches]", form).forEach((x) => { x.checked = (d.niches || []).includes(x.value); });
    }
  } catch { /* ignore a broken draft */ }
  syncCountry(); syncNiches();
  // a restored handle is NOT looked up now: lookups happen only when the creator reaches the Instagram step
  form.addEventListener("input", saveDraft);
  form.addEventListener("change", saveDraft);
  form.addEventListener("input", () => { touched = true; }, { once: true });
  // a field's error goes away as soon as it's being fixed (the handle's is managed by the lookup)
  const clearOnEdit = (e) => {
    const field = e.target.closest(".field");
    if (field && field.classList.contains("has-error") && field.id !== "handleField") setErr(field, false);
  };
  form.addEventListener("input", clearOnEdit);
  form.addEventListener("change", clearOnEdit);
  core.log("form.view", { restored, variant: VARIANT });
  core.log("form.step.view", { step: 1, variant: VARIANT });

  /* ---------- validation ---------- */
  const checks = () => {
    const f = form.elements, india = country.value === "India";
    return [
      ["whatsapp", "#waField", () => waOk(f.whatsapp.value)],
      ["country", "#countryField", () => OPT.countries.includes(country.value)],
      ["state", "#stateField", () => !india || OPT.states.includes(f.state.value)],
      ["city", "#cityField", () => f.city.value.trim().length >= 2],
      ["niches", "[data-required=niches]", () => $$("input[name=niches]:checked", form).length > 0],
      ["rates", "[data-required=rates]", () => !!$("input[name=rate_band]:checked", form)],
      ["date_of_birth", "#dobField", () => dobMsg() === "", () => dobMsg()],
      ["handle", "#handleField", () => /^[a-z0-9._]{1,30}$/.test(normHandle(f.handle.value)) && ig.state !== "not_found" && ig.state !== "taken",
        () => (ig.state === "not_found" ? "We couldn't find this account on Instagram." : ig.state === "taken" ? "This handle is already registered. Message us on Instagram to update your profile." : null)],
      ["name", "#nameField", () => !visible(f.name) || f.name.value.trim().length >= 2],
      ["ig_followers", "#igFollowersField", () => !visible(f.ig_followers) || parseCount(f.ig_followers.value) > 0],
      ["photo", "#photoField", () => !visible(photoIn) || !!photoBlob],
      ["consent", "[data-required=consent]", () => f.consent.checked],
    ];
  };
  const stepOf = (el) => +((el && el.closest(".join-step")) || { dataset: { step: 3 } }).dataset.step;
  const focusField = (field) => ($("input:not([type=checkbox]):not([type=radio]):not(.sr-only),select,textarea,input", field) || field).focus();
  // only = a step number: check just that step (Next). No number: check everything (Join), and go back
  // to the first step that still has a problem.
  const validate = (only) => {
    let first = null; const bad = [];
    checks().forEach(([key, sel, ok, msg]) => {
      const field = fieldOf(sel);
      if (only && stepOf(field) !== only) return;
      const isBad = !ok();
      setErr(field, isBad, isBad && msg ? msg() : null);
      if (isBad) { bad.push(key); if (!first) first = field; }
    });
    if (bad.length) core.log("form.step.invalid", { step: only || stepOf(first), fields: bad, variant: VARIANT });
    if (first) {
      if (stepOf(first) !== step) showStep(stepOf(first), { focus: false });
      focusField(first);
    }
    return !first;
  };

  /* ---------- status ---------- */
  const status = $("#joinStatus"), next = $("#joinNext");
  const say = (el, msg) => { el.textContent = msg; el.classList.toggle("is-shown", !!msg); };
  const email = (window.RT && RT.site && RT.site.email) || "";
  if (!READY) {
    const box = $("#joinSetup");
    box.hidden = false; box.classList.add("is-shown");
    box.textContent = "Online registration opens soon. Your answers are saved on this device until then.";
  }
  // kill switch: registrations paused (flag join_open)
  core.flags.then((f) => {
    if (f.join_open !== false) return;
    const box = $("#joinSetup");
    box.hidden = false; box.classList.add("is-shown");
    box.textContent = `New registrations are paused for a short while. Please come back later${email ? " or email us at " + email : ""}.`;
    next.disabled = true;
    core.log("form.closed.view");
  });
  /* ---------- steps ---------- */
  const STEPS = 3, sections = $$(".join-step", form), bar = $$(".join__steps-bar li", form), back = $("#joinBack");
  let step = 1, reached = 1;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function showStep(n, { push = true, focus = true } = {}) {
    step = n; reached = Math.max(reached, n);
    sections.forEach((sec) => { sec.hidden = +sec.dataset.step !== n; });
    $("#stepCount").textContent = `Step ${n} of ${STEPS}`;
    bar.forEach((li, i) => { li.classList.toggle("is-on", i < n); if (i === n - 1) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
    back.hidden = n === 1;
    $("#joinNextLabel").textContent = n === STEPS ? "Join" : "Next";
    say(status, "");
    if (push) history.pushState({ joinStep: n }, "", n > 1 ? `#step-${n}` : location.pathname + location.search);
    // bring the top of the form into view if it has scrolled away (the first screen is long on phones)
    const top = form.getBoundingClientRect().top;
    if (top < 70 || top > innerHeight * 0.6) scrollTo({ top: scrollY + top - 90, behavior: reduceMotion ? "auto" : "smooth" });
    if (focus) $(`#st${n}`).focus({ preventScroll: true });
    if (n === STEPS) {
      renderCard();   // city and niches may have changed since the lookup
      if (normHandle(form.handle.value) && !ig.state) lookupHandle();   // a handle restored from the draft
    }
    core.log("form.step.view", { step: n, variant: VARIANT });
  }
  back.addEventListener("click", () => history.back());
  // the phone's back button moves between steps instead of leaving the page
  addEventListener("popstate", (e) => {
    if (form.hidden) return;
    const n = (e.state && e.state.joinStep) || 1;
    showStep(Math.min(n, reached), { push: false });
  });
  history.replaceState({ joinStep: 1 }, "", location.pathname + location.search);

  addEventListener("pagehide", () => {
    if (touched && !finished) { core.log("form.abandon", { step, ms: Date.now() - t0, variant: VARIANT }); core.flush(true); }
  });

  /* ---------- join ---------- */
  let busy = false, joined = null; // joined = { id, token } from join_creator, kept in memory only
  const payload = (photoPath) => {
    const f = form.elements, v = (n) => f[n].value.trim(), india = country.value === "India";
    const p = {
      website: v("website"), handle: normHandle(v("handle")), whatsapp: waDigits(v("whatsapp")),
      country: country.value, state: india ? v("state") : v("region"), city: v("city"),
      niches: $$("input[name=niches]:checked", form).map((x) => x.value),
      rate_band: ($("input[name=rate_band]:checked", form) || {}).value || "",
      date_of_birth: dobValue(), consent: f.consent.checked, consent_version: CONSENT_VERSION,
    };
    if (ig.state !== "found") { p.name = v("name"); p.ig_followers = parseCount(v("ig_followers")); }
    if (photoPath) p.photo_path = photoPath;
    return p;
  };
  const showServerError = (err, statusEl, stage) => {
    const sel = HINT_FIELD[err.hint];
    core.log(stage === 1 ? "form.submit.fail" : "form.details.fail",
      { hint: err.hint || (navigator.onLine === false ? "offline" : "network"), kind: err.kind || "", variant: VARIANT },
      err.hint && err.hint !== "rate" && !err.kind ? "warn" : "error");
    if (sel && $(sel)) {
      const field = fieldOf(sel);
      if (stage === 1 && stepOf(field) !== step) showStep(stepOf(field), { focus: false });
      if (err.hint === "handle" && /couldn't find/.test(err.message)) { ig.state = "not_found"; igSay("is-warn", NOT_FOUND(ig.handle)); syncManual(); }
      if (err.hint === "handle" && /already/.test(err.message)) ig.state = "taken";
      if (err.hint === "photo") photoField.hidden = false;
      setErr(field, true, err.message);
      say(statusEl, err.message);
      ($("input,select,textarea", field) || field).focus();
    } else if (err.hint) {
      say(statusEl, err.message); // e.g. rate limit or an expired page: the server's own wording is the clearest
    } else {
      say(statusEl, navigator.onLine === false
        ? "You seem to be offline. Your answers are still here; press the button again when you're back online."
        : `Something went wrong on our side. Please try again in a minute${email ? " or email " + email : ""}.`);
    }
  };
  // The lookup can be cleaned up while a tab stays open for many hours: the server then asks for a typed
  // name. If the page was showing "Is this you?", look the handle up again and retry once, quietly.
  async function joinOnce(photoPath) {
    try { return await rpc("join_creator", { p: payload(photoPath) }); }
    catch (err) {
      if (ig.state !== "found" || !["name", "ig_followers"].includes(err.hint)) throw err;
      core.log("form.submit.retry", { hint: err.hint, variant: VARIANT });
      await lookupHandle();
      if (ig.state !== "found") throw err;   // Instagram didn't answer this time: the manual boxes are now shown
      return rpc("join_creator", { p: payload(photoPath) });
    }
  }
  // Save the Instagram picture into our storage right away. If this fails, the hourly job does it.
  const savePicture = (id) => {
    const t = Date.now();
    igCall({ action: "picture", id }, { keepalive: true })
      .then((r) => r.json()).then((j) => core.log("ig.picture.result", { status: (j && j.status) || "error", ms: Date.now() - t, variant: VARIANT }))
      .catch(() => core.log("ig.picture.result", { status: "network", variant: VARIANT }));
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    say(status, "");
    // steps 1-2: Next checks only this step's questions, then moves on
    if (step < STEPS) { if (validate(step)) showStep(step + 1); return; }
    busy = true; next.disabled = true;
    try {
      if (pending.size) { say(status, "Getting your photo ready…"); await settle(); }
      // make sure the handle has been looked up before deciding what's required
      if (normHandle(form.handle.value) && (normHandle(form.handle.value) !== ig.handle || !ig.state)) { say(status, "Checking your Instagram…"); await lookupHandle(); }
      say(status, "");
      if (!validate()) return;
      if (!READY) { say(status, "Registration isn't connected yet. Please try again later."); return; }
      core.log("form.submit.start", { variant: VARIANT, status: ig.state });
      let photoPath = null;
      if (visible(photoIn) && photoBlob) { say(status, "Uploading your photo…"); photoPath = await upload(photoBlob); }
      say(status, "Saving…");
      joined = await joinOnce(photoPath);
      finished = true;
      if (joined && joined.picture_pending) savePicture(joined.id);
      try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
      core.log("form.submit.ok", { ms: Date.now() - t0, variant: VARIANT, status: ig.state });
      core.log("form.step.view", { step: STEPS + 1, variant: VARIANT });   // the "You're in" screen
      core.flush();
      form.hidden = true;
      const done = $("#joinDone"); done.hidden = false; done.focus();
      done.scrollIntoView({ block: "start" });
      paintStrength();
    } catch (err) {
      showServerError(err, status, 1);
    } finally { busy = false; next.disabled = false; }
  });

  /* ---------- after Join: "Stand out to brands" ---------- */
  const more = $("#moreForm"), moreStatus = $("#moreStatus"), moreSave = $("#moreSave");
  const RATE_KEYS = ["reel", "story", "post", "collab", "yt_short", "yt_long"];
  let insBlobs = [], ytInsBlobs = [];
  const langInputs = () => $$("input[name=langs]", more);
  const otherLangs = () => more.elements.lang_other.value.split(/[,;/]/).map((x) => x.trim()).filter((x) => x.length > 1).slice(0, 5);
  const syncLangs = limit(langInputs, MAX_LANGS, $("#langCount"), "Pick all that apply");
  more.addEventListener("change", (e) => { if (e.target.name === "langs") syncLangs(); });
  more.addEventListener("input", clearOnEdit);

  const shots = (input, max, countEl, set) => input.addEventListener("change", track(async () => {
    const out = [];
    for (const f of [...input.files].slice(0, max)) { try { out.push((await shrink(f, 2000)).blob); } catch { /* skip unreadable */ } }
    set(out);
    countEl.textContent = out.length ? `${out.length} screenshot${out.length > 1 ? "s" : ""} ready${input.files.length > max ? ` (first ${max} kept)` : ""}` : "";
  }));
  shots($("#m-ins"), 3, $("#insCount"), (b) => { insBlobs = b; });
  shots($("#m-ytins"), 2, $("#ytInsCount"), (b) => { ytInsBlobs = b; });
  const syncBrands = () => { $("#brandsField").hidden = more.elements.worked_with_brands.value === "false"; };
  more.addEventListener("change", syncBrands); syncBrands();

  // Profile strength: what brands look for, in the order they look. Updates as the creator fills it in.
  let saved = {};
  const has = {
    rates: () => RATE_KEYS.some((k) => parseCount(more.elements[`rate_${k}`].value) > 0) || !!saved.rates,
    langs: () => langInputs().some((x) => x.checked) || otherLangs().length > 0 || !!saved.langs,
    email: () => !!more.elements.email.value.trim() || !!saved.email,
    more: () => ["yt_link", "portfolio_link", "style", "audience_in"].some((n) => more.elements[n].value.trim()) || insBlobs.length > 0 || !!saved.more,
  };
  const paintStrength = () => {
    const pts = 40 + (has.rates() ? 25 : 0) + (has.langs() ? 15 : 0) + (has.email() ? 5 : 0) + (has.more() ? 15 : 0);
    $("#strengthBar").style.width = pts + "%";
    $(".join__bar").setAttribute("aria-valuenow", pts);
    $("#strengthLabel").textContent = pts >= 90 ? "Strong" : pts >= 65 ? "Good" : "Basic";
    $("#strengthTip").textContent = !has.rates() ? "Add your exact rates: brands filter by budget first."
      : !has.langs() ? "Add the languages you create in."
      : !has.more() ? "A portfolio link or a few lines on your style helps brands pick you."
      : "Looking good. Save to keep it.";
  };
  more.addEventListener("input", paintStrength);
  more.addEventListener("change", paintStrength);

  // the extras stay hidden until the creator asks for them: someone who is done just sees "You're in"
  $("#moreOpen").addEventListener("click", () => {
    $("#moreAsk").hidden = true;
    $("#moreWrap").hidden = false;
    $("#moreOpen").setAttribute("aria-expanded", "true");
    paintStrength();
    const title = $(".join-step__title", more);
    title.setAttribute("tabindex", "-1"); title.focus(); title.scrollIntoView({ block: "start", behavior: "smooth" });
    core.log("form.details.open", { variant: VARIANT });
  });

  // only what the creator filled in is sent, so blank boxes never wipe anything
  const morePayload = () => {
    const f = more.elements, v = (n) => f[n].value.trim();
    const on = (n) => $$(`input[name=${n}]:checked`, more).map((x) => x.value);
    const p = {};
    if (v("email")) p.email = v("email");
    const langs = [...new Set([...on("langs"), ...otherLangs()])].slice(0, MAX_LANGS);
    if (langs.length) p.langs = langs;
    ["platforms", "roles", "collabs"].forEach((n) => { if (on(n).length) p[n] = on(n); });
    const rates = {};
    RATE_KEYS.forEach((k) => { const n = parseCount(v(`rate_${k}`)); if (n > 0) rates[k] = String(n); });
    if (Object.keys(rates).length) p.rates = rates;
    ["yt_link", "portfolio_link", "other_link", "brands", "style", "audience_in", "gender", "open_to_travel", "worked_with_brands"]
      .forEach((n) => { if (v(n)) p[n] = v(n); });
    if (v("yt_subscribers")) p.yt_subscribers = parseCount(v("yt_subscribers"));
    if (p.worked_with_brands === "false") delete p.brands;
    return p;
  };
  const validateMore = () => {
    const f = more.elements, v = (n) => f[n].value.trim();
    const rules = [
      ["#ratesField", RATE_KEYS.every((k) => !isNaN(parseCount(v(`rate_${k}`))))],
      ["#emailField", !v("email") || /^[a-z0-9][^@\s]*@[^@\s]+\.[^@\s]+$/i.test(v("email"))],
      ["#ytLinkField", isUrl(v("yt_link"))],
      ["#ytSubsField", !isNaN(parseCount(v("yt_subscribers")))],
      ["#portField", isUrl(v("portfolio_link"))],
      ["#otherField", isUrl(v("other_link"))],
    ];
    let first = null;
    rules.forEach(([sel, ok]) => { setErr($(sel), !ok); if (!ok && !first) first = $(sel); });
    if (first) {
      const fold = first.closest("details"); if (fold) fold.open = true;
      ($("input", first) || first).focus();
    }
    return !first;
  };
  more.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy || !joined) return;
    say(moreStatus, "");
    if (!validateMore()) return;
    busy = true; moreSave.disabled = true;
    try {
      if (pending.size) { say(moreStatus, "Getting your screenshots ready…"); await settle(); }
      const p = morePayload();
      if (insBlobs.length) { say(moreStatus, "Uploading screenshots…"); p.insights_paths = []; for (const b of insBlobs) p.insights_paths.push(await upload(b, "insights")); }
      if (ytInsBlobs.length) { p.yt_insights_paths = []; for (const b of ytInsBlobs) p.yt_insights_paths.push(await upload(b, "insights")); }
      if (!Object.keys(p).length) { say(moreStatus, "Add something first, or just close this page: you're already registered."); return; }
      say(moreStatus, "Saving…");
      const n = await rpc("add_creator_details", { p_id: joined.id, p_token: joined.token, p });
      saved = { rates: saved.rates || !!p.rates, langs: saved.langs || !!p.langs, email: saved.email || !!p.email,
        more: saved.more || !!(p.yt_link || p.portfolio_link || p.style || p.audience_in || p.insights_paths) };
      insBlobs = []; ytInsBlobs = []; $("#m-ins").value = ""; $("#m-ytins").value = ""; $("#insCount").textContent = ""; $("#ytInsCount").textContent = "";
      core.log("form.details.ok", { count: n, variant: VARIANT });
      paintStrength();
      say(moreStatus, "Saved ✓ You can add more, or close this page.");
    } catch (err) {
      showServerError(err, moreStatus, 2);
    } finally { busy = false; moreSave.disabled = false; }
  });
})();
