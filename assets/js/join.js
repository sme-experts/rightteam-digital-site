/* Creator join form (join.html), v3: private details first, Instagram last, in 3 steps.
   Step 0 Welcome: a picture, the promise and one button; skipped when a draft is saved (Back on step 1 returns to it).
   Step 1 Contact: WhatsApp (proved with a 6-digit code while join_code_required is on), optional email,
     country + state/region + city.
   Step 2 Your content: niches, rate band, date of birth.
   Step 3 Instagram: handle, a preview of the profile as brands will see it, consent, Join.
   Next checks only the current step; Back and the phone's back button keep every answer.
   Nothing about the creator is looked up or stored until they reach the Instagram step:
     found      -> "Is this you?"; name, followers, bio and top posts come from Instagram.
                   The picture is saved into our storage right after Join (action "picture").
     not_found  -> short message; joining is blocked
     slow_down  -> too many checks from this device or network: "try again in N"; joining is blocked
     no answer  -> they type name + followers and upload a photo instead
   After Join: optional details, saved with a secret join_creator() returned. The secret lives only
   in this page's memory, for 2 hours: closing the tab ends it.
   Supabase (see supabase/migrations/20261209000000_join_end.sql):
     POST /rest/v1/rpc/handle_available, /rpc/join_creator, /rpc/add_creator_details
     POST /rest/v1/rpc/join_options, /rpc/join_status; /auth/v1/otp, /auth/v1/verify (20261222000000_join_code.sql)
     POST /functions/v1/instagram  { action: "check" | "picture" }
     POST /storage/v1/object/creator-uploads/pending/<uuid>.jpg   (photo)
   Events go through assets/js/rt-core.js: field names and outcomes only, never answers. */
(() => {
  const form = document.getElementById("joinForm");
  if (!form) return;
  /* One page for creators: someone signed in on this device, or who asked to sign in (join#signin), gets
     account.js's sign-in and profile screens (#acMain) instead of this form. */
  const ACCT_HASH = /^#(signin|profile|settings|card|signout)$/;
  const hasLogin = () => { try { const s = JSON.parse(localStorage.getItem("rt-acct-session") || "null"); return !!(s && s.refresh); } catch { return false; } };
  window.addEventListener("hashchange", () => { if (ACCT_HASH.test(location.hash) && window.RT_JOIN_MODE !== "account") location.reload(); });
  if (hasLogin() || ACCT_HASH.test(location.hash)) {
    window.RT_JOIN_MODE = "account";
    const m = document.getElementById("main"); if (m) m.hidden = true;
    return;
  }
  window.RT_JOIN_MODE = "join";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CFG = (window.RT && RT.site && RT.site.onboarding) || {};
  const API = (CFG.supabaseUrl || "").replace(/\/$/, "");
  const KEY = CFG.supabaseAnonKey || "";
  const READY = !!(API && KEY);
  const DRAFT = "rt-join-draft-v3";
  const CONSENT_VERSION = "2026-12b";
  const VARIANT = "welcome1";   // form version on every event; Form health counts only the current one (20261217000000_form_health_welcome1.sql)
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
    // WhatsApp country codes. Countries that share +1 (US, Canada, the Caribbean) type their 10-digit number with the area code.
    dial: { "India": 91, "Afghanistan": 93, "Albania": 355, "Algeria": 213, "Andorra": 376, "Angola": 244, "Antigua and Barbuda": 1,
      "Argentina": 54, "Armenia": 374, "Australia": 61, "Austria": 43, "Azerbaijan": 994, "Bahamas": 1, "Bahrain": 973, "Bangladesh": 880,
      "Barbados": 1, "Belarus": 375, "Belgium": 32, "Belize": 501, "Benin": 229, "Bhutan": 975, "Bolivia": 591, "Bosnia and Herzegovina": 387,
      "Botswana": 267, "Brazil": 55, "Brunei": 673, "Bulgaria": 359, "Burkina Faso": 226, "Burundi": 257, "Cambodia": 855, "Cameroon": 237,
      "Canada": 1, "Cape Verde": 238, "Central African Republic": 236, "Chad": 235, "Chile": 56, "China": 86, "Colombia": 57, "Comoros": 269,
      "Congo": 242, "Costa Rica": 506, "Côte d'Ivoire": 225, "Croatia": 385, "Cuba": 53, "Cyprus": 357, "Czechia": 420,
      "Democratic Republic of the Congo": 243, "Denmark": 45, "Djibouti": 253, "Dominica": 1, "Dominican Republic": 1, "Ecuador": 593,
      "Egypt": 20, "El Salvador": 503, "Equatorial Guinea": 240, "Eritrea": 291, "Estonia": 372, "Eswatini": 268, "Ethiopia": 251, "Fiji": 679,
      "Finland": 358, "France": 33, "Gabon": 241, "Gambia": 220, "Georgia": 995, "Germany": 49, "Ghana": 233, "Greece": 30, "Grenada": 1,
      "Guatemala": 502, "Guinea": 224, "Guinea-Bissau": 245, "Guyana": 592, "Haiti": 509, "Honduras": 504, "Hong Kong": 852, "Hungary": 36,
      "Iceland": 354, "Indonesia": 62, "Iran": 98, "Iraq": 964, "Ireland": 353, "Israel": 972, "Italy": 39, "Jamaica": 1, "Japan": 81,
      "Jordan": 962, "Kazakhstan": 7, "Kenya": 254, "Kiribati": 686, "Kuwait": 965, "Kyrgyzstan": 996, "Laos": 856, "Latvia": 371,
      "Lebanon": 961, "Lesotho": 266, "Liberia": 231, "Libya": 218, "Liechtenstein": 423, "Lithuania": 370, "Luxembourg": 352, "Macao": 853,
      "Madagascar": 261, "Malawi": 265, "Malaysia": 60, "Maldives": 960, "Mali": 223, "Malta": 356, "Marshall Islands": 692, "Mauritania": 222,
      "Mauritius": 230, "Mexico": 52, "Micronesia": 691, "Moldova": 373, "Monaco": 377, "Mongolia": 976, "Montenegro": 382, "Morocco": 212,
      "Mozambique": 258, "Myanmar": 95, "Namibia": 264, "Nauru": 674, "Nepal": 977, "Netherlands": 31, "New Zealand": 64, "Nicaragua": 505,
      "Niger": 227, "Nigeria": 234, "North Korea": 850, "North Macedonia": 389, "Norway": 47, "Oman": 968, "Pakistan": 92, "Palau": 680,
      "Palestine": 970, "Panama": 507, "Papua New Guinea": 675, "Paraguay": 595, "Peru": 51, "Philippines": 63, "Poland": 48, "Portugal": 351,
      "Qatar": 974, "Romania": 40, "Russia": 7, "Rwanda": 250, "Saint Kitts and Nevis": 1, "Saint Lucia": 1, "Saint Vincent and the Grenadines": 1,
      "Samoa": 685, "San Marino": 378, "São Tomé and Príncipe": 239, "Saudi Arabia": 966, "Senegal": 221, "Serbia": 381, "Seychelles": 248,
      "Sierra Leone": 232, "Singapore": 65, "Slovakia": 421, "Slovenia": 386, "Solomon Islands": 677, "Somalia": 252, "South Africa": 27,
      "South Korea": 82, "South Sudan": 211, "Spain": 34, "Sri Lanka": 94, "Sudan": 249, "Suriname": 597, "Sweden": 46, "Switzerland": 41,
      "Syria": 963, "Taiwan": 886, "Tajikistan": 992, "Tanzania": 255, "Thailand": 66, "Timor-Leste": 670, "Togo": 228, "Tonga": 676,
      "Trinidad and Tobago": 1, "Tunisia": 216, "Turkey": 90, "Turkmenistan": 993, "Tuvalu": 688, "Uganda": 256, "Ukraine": 380,
      "United Arab Emirates": 971, "United Kingdom": 44, "United States": 1, "Uruguay": 598, "Uzbekistan": 998, "Vanuatu": 678,
      "Vatican City": 39, "Venezuela": 58, "Vietnam": 84, "Yemen": 967, "Zambia": 260, "Zimbabwe": 263 },
    dial_top: ["India", "United Arab Emirates", "United Kingdom", "United States"],   // most creators: no scrolling needed
    // digits after the country code: [fewest, most], never more than 10 (team rule; same table on the server)
    walen: {"1": [10, 10], "7": [10, 10], "20": [10, 10], "27": [9, 9], "30": [10, 10], "31": [9, 9], "32": [9, 9], "33": [9, 9], "34": [9, 9], "36": [9, 9], "39": [9, 10], "40": [9, 9], "41": [9, 9], "43": [10, 10], "44": [10, 10], "45": [8, 8], "46": [7, 9], "47": [8, 8], "48": [9, 9], "49": [10, 10], "51": [9, 9], "52": [10, 10], "53": [8, 8], "54": [10, 10], "55": [10, 10], "56": [9, 9], "57": [10, 10], "58": [10, 10], "60": [9, 10], "61": [9, 9], "62": [9, 10], "63": [10, 10], "64": [8, 10], "65": [8, 8], "66": [9, 9], "81": [10, 10], "82": [9, 10], "84": [9, 9], "86": [10, 10], "90": [10, 10], "91": [10, 10], "92": [10, 10], "93": [9, 9], "94": [9, 9], "95": [8, 10], "98": [10, 10], "211": [9, 9], "212": [9, 9], "213": [9, 9], "216": [8, 8], "218": [9, 9], "220": [7, 7], "221": [9, 9], "222": [8, 8], "223": [8, 8], "224": [9, 9], "225": [10, 10], "226": [8, 8], "227": [8, 8], "228": [8, 8], "229": [8, 10], "230": [8, 8], "231": [7, 9], "232": [8, 8], "233": [9, 9], "234": [10, 10], "235": [8, 8], "236": [8, 8], "237": [9, 9], "238": [7, 7], "239": [7, 7], "240": [9, 9], "241": [7, 8], "242": [9, 9], "243": [9, 9], "244": [9, 9], "245": [9, 9], "248": [7, 7], "249": [9, 9], "250": [9, 9], "251": [9, 9], "252": [7, 9], "253": [8, 8], "254": [9, 9], "255": [9, 9], "256": [9, 9], "257": [8, 8], "258": [9, 9], "260": [9, 9], "261": [9, 9], "263": [9, 9], "264": [9, 9], "265": [9, 9], "266": [8, 8], "267": [8, 8], "268": [8, 8], "269": [7, 7], "291": [7, 7], "351": [9, 9], "352": [9, 9], "353": [9, 9], "354": [7, 7], "355": [9, 9], "356": [8, 8], "357": [8, 8], "358": [9, 10], "359": [8, 9], "370": [8, 8], "371": [8, 8], "372": [7, 8], "373": [8, 8], "374": [8, 8], "375": [9, 9], "376": [6, 6], "377": [8, 9], "378": [8, 10], "380": [9, 9], "381": [8, 9], "382": [8, 8], "385": [8, 9], "386": [8, 8], "387": [8, 9], "389": [8, 8], "420": [9, 9], "421": [9, 9], "423": [7, 9], "501": [7, 7], "502": [8, 8], "503": [8, 8], "504": [8, 8], "505": [8, 8], "506": [8, 8], "507": [8, 8], "509": [8, 8], "591": [8, 8], "592": [7, 7], "593": [9, 9], "595": [9, 9], "597": [7, 7], "598": [8, 8], "670": [8, 8], "673": [7, 7], "674": [7, 7], "675": [8, 8], "676": [7, 7], "677": [7, 7], "678": [7, 7], "679": [7, 7], "680": [7, 7], "685": [7, 7], "686": [8, 8], "688": [6, 7], "691": [7, 7], "692": [7, 7], "850": [8, 10], "852": [8, 8], "853": [8, 8], "855": [8, 9], "856": [10, 10], "880": [10, 10], "886": [9, 9], "960": [7, 7], "961": [7, 8], "962": [9, 9], "963": [9, 9], "964": [10, 10], "965": [8, 8], "966": [9, 9], "967": [9, 9], "968": [8, 8], "970": [9, 9], "971": [9, 9], "972": [9, 9], "973": [8, 8], "974": [8, 8], "975": [8, 8], "976": [8, 8], "977": [10, 10], "992": [9, 9], "993": [8, 8], "994": [9, 9], "995": [9, 9], "996": [9, 9], "998": [9, 9]},
    states: ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
      "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
      "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
      "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir",
      "Ladakh", "Lakshadweep", "Puducherry"],
    niches: ["Fashion & Beauty", "Lifestyle", "Food", "Travel", "Health & Fitness", "Tech", "Business", "Finance & Education", "Parenting", "Comedy", "Gaming", "City & Local",
      "Pets & Animals", "Music & Dance", "Art & DIY", "Sports", "Cars & Bikes", "Home & Decor", "Photography", "Movies & Entertainment", "Spiritual & Devotional"],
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
    whatsapp: "#waField", whatsapp_code: "#waField", already_joined: "#waField", country: "#countryField", state: "#stateField", city: "#cityField", niches: "[data-required=niches]",
    rates: "[data-required=rates]", date_of_birth: "#dobField", consent: "[data-required=consent]",
    email: "#emailField", yt_subscribers: "#ytSubsField", region: "#regionField",
    langs: "#langsField", gender: "#m-gender", brands: "#brandsField", style: "#m-style", audience_in: "#m-aud",
    yt_link: "#ytLinkField", portfolio_link: "#portField", other_link: "#otherField" };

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
  // WhatsApp country code: the phone's own dropdown, India first. The box shows just "+91";
  // the list shows "India +91". It is not linked to the Country question (a creator abroad may keep an Indian number).
  const cc = $("#j-cc"), ccShow = $("#ccShow");
  const ccOpt = (n) => `<option value="${OPT.dial[n]}">${n} +${OPT.dial[n]}</option>`;
  cc.innerHTML = `<optgroup label="Most used">${OPT.dial_top.map(ccOpt).join("")}</optgroup>`
    + `<optgroup label="All countries">${Object.keys(OPT.dial).filter((n) => n !== "India").sort((a, b) => a.localeCompare(b)).map(ccOpt).join("")}</optgroup>`;
  const LEAD0 = ["225", "229"];   // Côte d'Ivoire and Benin numbers really start with 0
  const waLen = () => OPT.walen[cc.value] || [10, 10];
  const syncCc = () => {
    ccShow.textContent = `+${cc.value}`;
    const [lo, hi] = waLen();
    form.whatsapp.placeholder = cc.value === "91" ? "98765 43210" : `${lo === hi ? hi : `${lo} to ${hi}`} digits`;
  };
  cc.addEventListener("change", syncCc); syncCc();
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
  const countryField = $("#countryField"), countryNote = $("#countryNote"), countryOpen = $("#countryOpen");
  const syncCountry = () => {
    const india = country.value === "India";
    stateField.hidden = !india; regionField.hidden = india;
    // India is assumed and the list stays folded; anyone else (or a draft from elsewhere) sees it
    if (!india) countryField.hidden = false;
    countryNote.hidden = !countryField.hidden;
    countryOpen.setAttribute("aria-expanded", String(!countryField.hidden));
  };
  country.addEventListener("change", syncCountry);
  countryOpen.addEventListener("click", () => { countryField.hidden = false; syncCountry(); country.focus(); });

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
  // The number box takes only the digits after the country code (the code comes from the dropdown),
  // as many as that country uses and never more than 10.
  const waDigits = (v) => String(v || "").replace(/\D/g, "");
  const waFull = () => `+${cc.value}${waDigits(form.whatsapp.value)}`;
  const waMsg = () => {
    const v = waDigits(form.whatsapp.value), [lo, hi] = waLen(), want = lo === hi ? `${hi}` : `${lo} to ${hi}`;
    if (!v) return "Enter your WhatsApp number.";
    if (v.length > hi) return `That's ${v.length} digits. Leave out the country code: pick it on the left, then type the ${want}-digit number.`;
    if (v.length < lo) return cc.value === "91" ? "Enter all 10 digits of your number." : `Numbers for +${cc.value} have ${want} digits.`;
    if (v[0] === "0" && !LEAD0.includes(cc.value)) return "Leave out the 0 at the start.";
    return "";
  };
  const escT = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fieldOf = (sel) => { const el = $(sel); return el && (el.classList.contains("field") ? el : el.closest(".field")); };
  // Every hint and error gets an id, so a screen reader reads them with the box (aria-describedby).
  let uid = 0;
  const idOf = (el) => el && (el.id || (el.id = `jf-${++uid}`));
  const setErr = (field, bad, msg) => {
    if (!field) return;
    field.classList.toggle("has-error", bad);
    const e = field.querySelector(".form-error");
    if (e && msg) e.textContent = msg; else if (e && e.dataset.msg) e.textContent = e.dataset.msg;
    // "not found" is explained by the amber box under the handle: don't say it twice
    const box = field.id === "handleField" && $("#handleIg");
    const quiet = bad && box && !box.hidden;
    field.classList.toggle("is-quiet", !!quiet);
    const ids = [...field.querySelectorAll(":scope > .hint")].map(idOf);
    if (bad) ids.push(quiet ? idOf(box) : idOf(e));
    const targets = $$("input:not([type=hidden]),textarea,select", field);
    if (field.tagName === "FIELDSET") targets.push(field);
    targets.forEach((x) => {
      if (x !== field) x.setAttribute("aria-invalid", bad);
      if (ids.filter(Boolean).length) x.setAttribute("aria-describedby", ids.filter(Boolean).join(" ")); else x.removeAttribute("aria-describedby");
    });
  };
  const visible = (el) => !el.closest("[hidden]");

  /* ---------- every box takes only the characters it needs (the server checks the same rules) ---------- */
  const LETTERS = "A-Za-zÀ-ÖØ-öø-ÿĀ-ſ";   // English letters and accented ones (é, ô, ã)
  const NOT_ALLOWED = {
    digits: /[^0-9]/g,
    name:   new RegExp(`[^${LETTERS} .'-]`, "g"),             // names, cities, regions
    places: new RegExp(`[^${LETTERS} .',-]`, "g"),            // lists of cities or languages
    text:   new RegExp(`[^${LETTERS}0-9 ,.!\n]`, "g"),       // content style, brands
    count:  /[^0-9.kKlLmM]/g,                                 // 12500, 12.5K, 1.2L
    rate:   /[^0-9.kKlL]/g,                                   // 5000, 5K, 1.5L
    email:  /[^A-Za-z0-9._%+@-]/g,
    url:    /[^A-Za-z0-9\-._~:/?#[\]@!$&()*+,;=%]/g,          // no spaces, quotes or < >
  };
  const keepCaret = (el, before, after) => {
    if (before === after) return;
    const pos = Math.max(0, (el.selectionStart ?? after.length) - (before.length - after.length));
    el.value = after;
    try { el.setSelectionRange(pos, pos); } catch { /* not a text box */ }
  };
  document.addEventListener("input", (e) => {
    const el = e.target, kind = el.dataset && el.dataset.allow;
    if (!kind || !NOT_ALLOWED[kind]) return;
    keepCaret(el, el.value, el.value.replace(NOT_ALLOWED[kind], "").replace(/^ +/, "").replace(/ {2,}/g, " "));
  }, true);

  // WhatsApp: digits only, no 0 at the start, and typing stops at the country's length.
  // A pasted number that's too long stays as it is with a message, so it's never silently cut into a wrong number.
  form.whatsapp.addEventListener("input", (e) => {
    const el = form.whatsapp, before = el.value, [, hi] = waLen();
    let v = waDigits(before);
    if (!LEAD0.includes(cc.value)) v = v.replace(/^0+/, "");
    // Only one digit typed on the keyboard is dropped. Anything inserted in one go (paste, autofill,
    // a phone keyboard's clipboard chip, dictation) stays whole, so it's never cut into a wrong number.
    if (v.length > hi && /^\d$/.test(e.data || "")) v = v.slice(0, hi);
    keepCaret(el, before, v);
    if (v.length > hi) setTimeout(() => setErr($("#waField"), true, waMsg()));   // after the form clears old errors
  });
  cc.addEventListener("change", () => { if (form.whatsapp.value && waMsg()) setErr($("#waField"), true, waMsg()); });

  // Instagram handle: a pasted profile link becomes the handle; otherwise only a-z, 0-9, "." and "_".
  form.handle.addEventListener("input", () => {
    const el = form.handle, v = el.value;
    if (/instagram\.com|instagr\.am|\//i.test(v)) { const h = normHandle(v); keepCaret(el, v, h); return; }
    keepCaret(el, v, ("@".repeat(/^\s*@/.test(v) ? 1 : 0) + v.replace(/[^A-Za-z0-9._]/g, "")).toLowerCase().slice(0, 31));
  });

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
    if (age < 18) return "You need to be 18 or older to join.";   // also refused by the database (20261218000000_adults_only.sql)
    if (age > 100) return "Check the year of your date of birth.";
    return "";
  };

  /* ---------- API ---------- */
  const headers = (extra) => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra });
  // bearer: the creator's own sign-in after the step 1 code check; otherwise the site's public key
  async function rpc(fn, body, bearer) {
    const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...headers({ "Content-Type": "application/json" }), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error((j && j.message) || "Request failed"); e.hint = j && j.hint; throw e; }
    return j;
  }
  // a random id for this browser, so the Instagram check can limit each device fairly (many phones can
  // share one IP on mobile networks). Not linked to the person; the server only keeps it hashed.
  const DEVICE_KEY = "rt-device";
  const deviceId = (() => {
    try {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!/^[0-9a-f-]{36}$/i.test(id || "")) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id); }
      return id;
    } catch { return null; }   // private mode: the IP limit still applies
  })();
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
  // ig.state: "" (not checked) | "found" | "not_found" | "error" | "taken" | "wait" (too many checks: try later)
  let ig = { state: "", handle: "", data: null }, igSeq = 0, photoBlob = null;
  const igSay = (cls, html) => { handleIg.className = `join__ig ${cls}`; handleIg.innerHTML = html; handleIg.hidden = !html; };
  const card = $("#profileCard");
  // "Is this you?": the profile Instagram found, laid out like an Instagram profile header (so they recognise it),
  // with their own niche and city as the bio. Never WhatsApp, birth date or rate. textContent only (names come from Instagram).
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  // counts as Instagram writes them: 9,820 / 48.2K / 1.2M
  const igfmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e4 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : n.toLocaleString("en-US"));
  const renderCard = () => {
    if (ig.state !== "found" || !ig.data) { card.hidden = true; card.replaceChildren(); return; }
    const j = ig.data, handle = j.username || ig.handle, name = j.name || "";
    const pic = photoBlob && !preview.hidden ? preview.src : /^https:\/\//.test(j.picture || "") ? j.picture : "";
    const india = country.value === "India";
    const place = (india ? [form.city.value, form.state.value] : [form.city.value, form.region.value, country.value]).map((x) => (x || "").trim()).filter(Boolean).join(", ");
    const niches = $$("input[name=niches]:checked", form).map((x) => x.value).join(", ");

    const picEl = el("span", "join__igc-pic"), initial = ((name || handle).charAt(0) || "@").toUpperCase();
    if (pic) {
      const img = new Image(); img.alt = ""; img.referrerPolicy = "no-referrer"; img.src = pic;
      // a broken picture falls back to the initial (no inline onerror: the CSP blocks it)
      img.addEventListener("error", () => { picEl.textContent = initial; }, { once: true });
      picEl.append(img);
    } else picEl.textContent = initial;
    const ring = el("span", "join__igc-ring"); ring.append(picEl);
    const stats = el("dl", "join__igc-stats");
    [["posts", j.media_count], ["followers", j.followers]].forEach(([k, v]) => {
      if (typeof v !== "number") return;
      const row = el("div"); row.append(el("dt", "", k), el("dd", "", igfmt(v))); stats.append(row);
    });
    const top = el("div", "join__igc-top"); top.append(ring, stats);
    const bio = el("div", "join__igc-bio");
    if (name) bio.append(el("b", "", name));
    if (niches) bio.append(el("span", "join__igc-cat", niches));
    if (place) bio.append(el("span", "", place));
    const box = el("div", "join__igc"); box.append(el("p", "join__igc-user", handle), top);
    if (bio.children.length) box.append(bio);
    const note = el("p", "join__card-note", (pic ? "Brands will see your name, photo and followers like this." : "Instagram has no profile picture for you. Add a photo below.") + " Not you? Change the username above.");
    card.replaceChildren(el("p", "join__card-ask", "Is this you?"), box, note);
    card.hidden = false;
  };
  const syncManual = () => {
    manual.hidden = ig.state !== "error";
    photoField.hidden = !(ig.state === "error" || (ig.state === "found" && !(ig.data && ig.data.picture)));
    renderCard();
  };
  const NOT_FOUND = (h) => `<div>We couldn't find <b>@${escT(h)}</b>. Check the spelling, or switch to a Creator or Business account
    (<button type="button" class="join__link" data-show-switch>how</button>), then press <b>Check</b>. Your other answers are saved.</div>`;
  const SERVER_DOWN = `<div><b>Instagram isn't responding right now.</b> Add your name, follower count and a photo below, and carry on.</div>`;
  const waitText = (sec) => (sec < 60 ? `${sec} seconds` : `${Math.ceil(sec / 60)} minute${Math.ceil(sec / 60) > 1 ? "s" : ""}`);
  const SLOW_DOWN = (sec) => `<div><b>You've checked a lot just now.</b> Try again in ${waitText(sec)}. Your other answers are saved.</div>`;

  async function lookupHandle() {
    const raw = form.handle.value, h = normHandle(raw), seq = ++igSeq;
    ig = { state: "", handle: h, data: null }; igSay("", ""); syncManual();
    if (!/^[a-z0-9._]{1,30}$/.test(h)) {
      if (raw.trim()) setErr(handleField, true, isPostLink(raw) ? "That's a link to a post. Paste your profile link, or type your handle." : null);
      return;
    }
    if (raw.trim() !== h) form.handle.value = h; // show exactly what we'll use (no "@": the box asks for the username)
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
      try { j = await (await igCall({ action: "check", handle: h, device: deviceId })).json().catch(() => null); }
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
    } else if (j && j.status === "slow_down") {
      // too many checks from this device or network: wait, then Check again (joining stays blocked until then)
      ig = { state: "wait", handle: h, data: null };
      igSay("is-warn", SLOW_DOWN(Math.max(1, Math.round(Number(j.retry_after) || 60))));
      setErr(handleField, true, "Wait a moment, then press Check.");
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
    const help = $("#switchHelp"); help.open = true; $("summary", help).focus({ preventScroll: true }); help.scrollIntoView({ block: "center", behavior: "smooth" });
  });

  /* ---------- photo (only when Instagram can't give us one) ---------- */
  const photoIn = $("#j-photo"), preview = $("#photoPreview"), photoLabel = $("#photoLabel"), photoIcon = $("#photoIcon");
  photoIn.addEventListener("change", track(async () => {
    const f = photoIn.files[0];
    if (!f) return;
    try {
      const r = await shrink(f);
      if (Math.min(r.w, r.h) < 300) throw new Error("small");
      photoBlob = r.blob;
      preview.src = URL.createObjectURL(r.blob); preview.hidden = false; photoIcon.hidden = true;
      photoLabel.textContent = "Change photo";
      setErr(photoField, false);
      renderCard();
    } catch (e) {
      core.log("upload.photo.reject", { kind: e.message });
      photoBlob = null; preview.hidden = true; photoIcon.hidden = false; photoLabel.textContent = "Add a photo of your face";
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
  $$(".field", form).concat($$(".field", $("#moreForm"))).forEach((f) => setErr(f, false));   // link hints to their boxes
  /* ---------- code check (step 1): while the database's join_code_required switch is on, the number is proved
     with a 6-digit code. +91: on WhatsApp (Supabase phone sign-in; supabase/functions/send-sms sends it).
     Other countries: by email, and that email becomes theirs. The sign-in stays in this page's memory and goes
     with join_creator, which only accepts a matching one (20261222000000_join_code.sql). ---------- */
  const TS_KEY = CFG.turnstileSiteKey || "", ACCT_SESSION = "rt-acct-session", WAIT_MS = 60000;
  const vf = { on: false, sending: false, auth: null, forKey: "", sentKey: "", lastSent: 0, joined: null, pwFor: "" };
  const vbox = $("#verifyBox"), sendBtn = $("#sendCode"), codeField = $("#codeField"), codeIn = $("#j-code"), resendBtn = $("#resendCode"),
    vEmailField = $("#vEmailField"), vEmail = $("#j-vemail"), codeOk = $("#codeOk"), codeJoined = $("#codeJoined"), email1Field = $("#email1Field");
  const emailOk = (v) => /^[a-z0-9][^@\s]*@[^@\s]+\.[^@\s]+$/i.test(v) && v.length <= 254;
  const isIndia = () => cc.value === "91";
  const vEmailVal = () => vEmail.value.trim().toLowerCase();
  const vKey = () => (isIndia() ? waFull() : `${waFull()}|${vEmailVal()}`);
  const verified = () => !!vf.auth && vf.forKey === vKey() && !vf.joined;
  /* the password, right after the code: same rules as the sign-in page (account.js), saved to this login on Next */
  const pwBox = $("#pwField"), pwIn = $("#j-pw"), pwList = $("#pwRules");
  const PW_COMMON = /^(password|123456|qwerty|india|iloveyou|welcome|admin|abc123|111111|letmein)/i;
  const pwRules = (pw) => {
    const digits = (waFull() || "").replace(/\D/g, "").slice(-10);
    return [
      ["At least 10 characters", pw.length >= 10],
      ["Not your number", !!pw && !(digits.length >= 6 && pw.replace(/\D/g, "").includes(digits))],
      ["Not a common password", !!pw && !PW_COMMON.test(pw) && new Set(pw).size > 3],
    ];
  };
  const pwGood = () => pwRules(pwIn.value).every((r) => r[1]);
  const pwSaved = () => !!vf.auth && vf.pwFor === vf.forKey;
  const pwNeeded = () => vf.on && verified() && !pwSaved();
  const paintPw = () => { if (pwList) pwList.innerHTML = pwRules(pwIn.value).map(([t, ok]) => `<li class="${ok ? "ok" : ""}">${t}</li>`).join(""); };
  if (pwIn) {
    pwIn.addEventListener("input", () => { paintPw(); if (pwGood()) setErr(pwBox, false); });
    $("#pwEye").addEventListener("click", (e) => {
      const on = pwIn.type === "password"; pwIn.type = on ? "text" : "password";
      e.currentTarget.textContent = on ? "Hide" : "Show"; e.currentTarget.setAttribute("aria-pressed", on); e.currentTarget.setAttribute("aria-label", on ? "Hide password" : "Show password");
    });
    paintPw();
  }
  async function savePassword() {
    const r = await fetch(`${API}/auth/v1/user`, { method: "PUT", headers: { apikey: KEY, "Content-Type": "application/json", Authorization: `Bearer ${await freshToken()}` }, body: JSON.stringify({ password: pwIn.value }) });
    const d = await r.json().catch(() => ({}));
    // the same password again (a reload after saving it) is fine
    if (!r.ok && !/same_password|different from the old/i.test(`${d.error_code || d.code || ""} ${d.msg || d.message || ""}`)) {
      throw Object.assign(new Error(/weak|pwned|leak/i.test(`${d.error_code || ""} ${d.msg || d.message || ""}`) ? "This password has appeared in a data leak. Choose a different one." : "Couldn't save your password. Please try again."), { status: r.status });
    }
    vf.pwFor = vf.forKey;
  }
  function paintVerify() {
    if (vbox) vbox.hidden = !vf.on;
    if (!vf.on || !vbox) { email1Field.hidden = false; return; }
    const india = isIndia(), done = !!vf.auth && vf.forKey === vKey(), waiting = !done && vf.sentKey === vKey();
    vEmailField.hidden = india;
    email1Field.hidden = !india;   // outside India the code's email is their email
    if (!sendBtn.disabled) sendBtn.textContent = india ? "Send code on WhatsApp" : "Send code by email";
    $("#codeHint").textContent = vf.sending ? (india ? "Sending your code on WhatsApp…" : "Sending your code by email…")
      : india ? "Sent on WhatsApp from Right Team. Tap Copy code, then paste it here. It works for 10 minutes."
      : "Sent by email from Right Team. Check spam too. It works for 10 minutes.";
    sendBtn.hidden = done || waiting;
    codeField.hidden = !waiting;
    codeOk.hidden = !done || !!vf.joined;
    codeJoined.hidden = !(done && vf.joined);
    if (pwBox) pwBox.hidden = !(done && !vf.joined);
  }
  // CAPTCHA (Cloudflare Turnstile) before a code is sent: Supabase checks the token (Attack Protection)
  let tsLoad = null, tsWidget = null, tsWait = null;
  const capErr = (m) => Object.assign(new Error(m), { code: "captcha" });
  const loadTurnstile = () => tsLoad || (tsLoad = new Promise((res, rej) => {
    if (window.turnstile) return res();
    const sc = document.createElement("script");
    sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; sc.async = true;
    sc.onload = () => res();
    sc.onerror = () => { tsLoad = null; rej(capErr("Couldn't load the security check. Check your connection and try again.")); };
    document.head.appendChild(sc);
  }));
  const capAsk = (on) => {
    const box = $("#joinCaptcha"), ask = $("#captchaAsk");
    box.classList.toggle("is-asking", on); if (ask) ask.hidden = !on;
    if (on) box.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  async function captcha() {
    await loadTurnstile();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => finish(reject, capErr("The security check took too long. Please try again.")), 90000);
      const finish = (fn, v) => { clearTimeout(t); tsWait = null; fn(v); };
      tsWait = { ok: (v) => finish(resolve, v), bad: (e) => finish(reject, e) };
      if (tsWidget === null) {
        tsWidget = window.turnstile.render("#joinCaptcha", {
          sitekey: TS_KEY, execution: "execute", appearance: "interaction-only", action: "join",
          callback: (tok) => tsWait && tsWait.ok(tok),
          "error-callback": () => { tsWait && tsWait.bad(capErr("The security check didn't pass. Please try again.")); return true; },
          "timeout-callback": () => tsWait && tsWait.bad(capErr("The security check timed out. Please try again.")),
          // Cloudflare is unsure and shows its box: give it room and say what it is
          "before-interactive-callback": () => capAsk(true),
          "after-interactive-callback": () => capAsk(false),
        });
      } else window.turnstile.reset(tsWidget);
      window.turnstile.execute(tsWidget);
    });
  }
  // The check is solved in the background as soon as the code box can be used, so "Send code" doesn't wait for it.
  // A token is good for 300 s and works once (Cloudflare's rules).
  const TOKEN_FRESH_MS = 240000;   // renew a minute before Cloudflare's 300 s expiry
  const MAX_RENEWALS = 4;          // an idle tab stops renewing after ~20 minutes; a tap then solves one on demand
  let tsToken = null, tsAt = 0, tsPending = null, tsRenewals = 0, tsRenewTimer = null;
  const prefetchToken = () => {
    if (!TS_KEY || tsPending || (tsToken && Date.now() - tsAt < TOKEN_FRESH_MS)) return tsPending;
    // not while the welcome screen shows: if Cloudflare asks for a tap, its box must be on screen (showStep(1) starts it)
    const flowEl = document.getElementById("joinFlow"); if (flowEl && flowEl.hidden) return tsPending;
    tsPending = captcha()
      .then((t) => { tsToken = t; tsAt = Date.now(); })
      .catch(() => { tsToken = null; })            // a tap tries again and shows the reason
      .finally(() => { tsPending = null; });
    clearTimeout(tsRenewTimer);
    tsRenewTimer = setTimeout(() => {
      if (tsRenewals++ < MAX_RENEWALS && !document.hidden) { tsToken = null; prefetchToken(); }
    }, TOKEN_FRESH_MS);
    return tsPending;
  };
  async function takeToken() {
    if (tsPending) await tsPending;
    let t = tsToken && Date.now() - tsAt < TOKEN_FRESH_MS ? tsToken : null;
    tsToken = null;
    if (!t) {   // none ready: solve one now, marked as in progress so a renewal doesn't start a second one
      const now = captcha();
      tsPending = now.then(() => {}, () => {}).finally(() => { tsPending = null; });
      t = await now;
    }
    setTimeout(prefetchToken, 1500);   // ready for "Send a new code"
    return t;
  }
  // wake the send-sms function (it sleeps when idle and takes ~0.6 s to start); answers 405, costs nothing
  let warmed = false;
  const warmUp = () => {
    if (warmed || !READY) return; warmed = true;
    fetch(`${API}/functions/v1/send-sms`, { mode: "no-cors", cache: "no-store" }).catch(() => {});
  };
  async function authCall(path, body) {
    if (TS_KEY && path === "otp") body = { ...body, gotrue_meta_security: { captcha_token: await takeToken() } };
    const r = await fetch(`${API}/auth/v1/${path}`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.msg || d.error_description || d.message || ""), { status: r.status, code: d.error_code || d.code || "" });
    return d;
  }
  const asSession = (d) => ({ access: d.access_token, refresh: d.refresh_token, expires: Date.now() + (d.expires_in || 3600) * 1000,
    phone: d.user && d.user.phone ? "+" + String(d.user.phone).replace(/^\+/, "") : "", email: (d.user && d.user.email) || "" });
  // a form can stay open for over an hour: renew the sign-in before joining
  async function freshToken() {
    if (Date.now() < vf.auth.expires - 60000) return vf.auth.access;
    try { const keep = vf.auth; vf.auth = { ...asSession(await authCall("token?grant_type=refresh_token", { refresh_token: keep.refresh })), phone: keep.phone, email: keep.email }; return vf.auth.access; }
    catch { vf.auth = null; paintVerify(); throw Object.assign(new Error("Please verify your number again."), { hint: "whatsapp_code" }); }
  }
  // the account page (rightteam.in/account) picks this sign-in up, so it only asks for a password
  const handOver = () => { try { if (vf.auth) localStorage.setItem(ACCT_SESSION, JSON.stringify(vf.auth)); } catch { /* private mode */ } };
  let cdTimer = null;
  function cooldown() {
    clearInterval(cdTimer);
    const tick = () => {
      const left = Math.ceil((vf.lastSent + WAIT_MS - Date.now()) / 1000);
      resendBtn.disabled = left > 0;
      resendBtn.textContent = left > 0 ? `Send a new code in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Send a new code";
      if (left <= 0) clearInterval(cdTimer);
    };
    tick(); cdTimer = setInterval(tick, 1000);
  }
  async function sendCode(btn) {
    const india = isIndia(), wm = waMsg();
    if (wm) { setErr($("#waField"), true, wm); form.whatsapp.focus(); return; }
    if (!india && !emailOk(vEmailVal())) { setErr(vEmailField, true); vEmail.focus(); return; }
    if (!READY || btn.disabled) return;
    if (vf.sending || (vf.sentKey === vKey() && Date.now() - vf.lastSent < WAIT_MS)) return;
    setErr($("#waField"), false); setErr(vEmailField, false); setErr(codeField, false);
    // open the code box at once; the code arrives on its own time. A failure puts the button back.
    const before = { sentKey: vf.sentKey, lastSent: vf.lastSent }, t0 = Date.now(), key = vKey();
    vf.sending = true; vf.sentKey = key; vf.lastSent = t0; vf.auth = null; vf.joined = null;
    paintVerify(); codeIn.value = ""; codeIn.focus(); cooldown();
    try {
      await authCall("otp", india ? { phone: waFull(), create_user: true } : { email: vEmailVal(), create_user: true });
      vf.sending = false; paintVerify();
      core.log("form.code.sent", { kind: india ? "whatsapp" : "email", ms: Date.now() - t0, variant: VARIANT });
    } catch (err) {
      vf.sending = false; vf.sentKey = btn === resendBtn ? key : before.sentKey; vf.lastSent = btn === resendBtn ? before.lastSent : 0;
      paintVerify(); cooldown();
      const msg = /captcha/i.test(`${err.code} ${err.message}`) ? (err.code === "captcha" ? err.message : "The security check didn't pass. Please try again.")
        : err.status === 429 ? "Too many codes asked for. Please wait a few minutes."
        : india ? "Couldn't send the code on WhatsApp. Check the number and try again." : "Couldn't send the code. Check the email and try again.";
      setErr(btn === resendBtn ? codeField : india ? $("#waField") : vEmailField, true, msg);
      core.log("form.code.fail", { kind: `${india ? "whatsapp" : "email"}_send`, status: err.status || 0, code: String(err.code || "").slice(0, 40), ms: Date.now() - t0, variant: VARIANT }, "warn");
    }
  }
  let checking = false;
  async function checkCode() {
    const code = codeIn.value.replace(/\D/g, "");
    if (checking) return;
    if (code.length !== 6) { setErr(codeField, true); return; }
    checking = true; codeIn.readOnly = true; setErr(codeField, false);
    const india = isIndia(), key = vKey();
    $("#codeHint").textContent = "Checking…";
    try {
      vf.auth = asSession(await authCall("verify", india ? { type: "sms", phone: waFull(), token: code } : { type: "email", email: vEmailVal(), token: code }));
      vf.forKey = key; vf.joined = null;
      core.log("form.code.ok", { kind: india ? "whatsapp" : "email", variant: VARIANT });
      try {
        const st = await rpc("join_status", {}, vf.auth.access);
        if (st && st.joined) {
          // already in the network: this code signs them in, and the same page shows their profile
          vf.joined = st; handOver();
          codeJoined.innerHTML = `This number has already joined${st.handle ? ` as <b>@${escT(st.handle)}</b>` : ""}. Opening your profile…`;
          core.log("form.code.already", { variant: VARIANT });
          try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
          setTimeout(() => location.replace(location.pathname + "#profile"), 900);
        }
      } catch { /* the join itself refuses a second profile */ }
      setErr($("#waField"), false);
    } catch (err) {
      vf.auth = null;
      setErr(codeField, true, err.status === 429 ? "Too many tries. Please wait a few minutes." : "That code didn't work or has expired. Check it, or send a new one.");
      core.log("form.code.fail", { kind: `${india ? "whatsapp" : "email"}_verify`, status: err.status || 0, code: String(err.code || "").slice(0, 40), variant: VARIANT }, "warn");
    } finally {
      checking = false; codeIn.readOnly = false; paintVerify();
      if (!codeField.hidden) codeIn.select(); else if (!codeOk.hidden) codeOk.scrollIntoView({ block: "nearest" });
    }
  }
  // step 1's check: shown on the code box when it's open, else on the number
  const vSel = () => (vf.joined ? "#waField" : !codeField.hidden ? "#codeField" : !isIndia() && !emailOk(vEmailVal()) ? "#vEmailField" : "#waField");
  const vMsg = () => (vf.joined ? "This number has already joined. Opening your profile…"
    : !codeField.hidden ? "Enter the 6-digit code we sent."
    : !isIndia() && !emailOk(vEmailVal()) ? "Enter your email: we'll send your code there."
    : `Verify your number: tap “${isIndia() ? "Send code on WhatsApp" : "Send code by email"}”.`);
  if (vbox) {
    sendBtn.addEventListener("click", () => sendCode(sendBtn));
    resendBtn.addEventListener("click", () => sendCode(resendBtn));
    codeIn.addEventListener("input", () => {
      const d = codeIn.value.replace(/\D/g, "").slice(0, 6);
      if (codeIn.value !== d) codeIn.value = d;
      if (d.length === 6) checkCode();
    });
    codeIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); checkCode(); } });
    vEmail.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sendCode(sendBtn); } });
    [form.whatsapp, vEmail].forEach((el) => el.addEventListener("input", paintVerify));
    cc.addEventListener("change", paintVerify);
    paintVerify();
    if (READY) rpc("join_options", {}).then((o) => {
      vf.on = !!(o && o.code_required); paintVerify();
      if (vf.on) { warmUp(); prefetchToken(); }
    }).catch(() => { /* off: joins as before */ });
  }

  /* ---------- welcome screen (step 0): new visitors see it first; someone with a saved draft already said yes once,
     so they go straight to the form. join.html shows the welcome and hides the form until this runs. ---------- */
  const welcome = $("#joinWelcome"), flow = $("#joinFlow");
  const atWelcome = !!welcome && !restored;
  const showWelcome = (on) => { if (welcome) welcome.hidden = !on; if (flow) flow.hidden = on; };
  showWelcome(atWelcome);
  core.log("form.view", { restored, variant: VARIANT });
  core.log("form.step.view", { step: atWelcome ? 0 : 1, variant: VARIANT });

  /* ---------- validation ---------- */
  const checks = () => {
    const f = form.elements, india = country.value === "India";
    return [
      ["whatsapp", "#waField", () => waMsg() === "", () => waMsg()],
      ["whatsapp_code", vSel(), () => !vf.on || waMsg() !== "" || verified(), vMsg],
      ["password", "#pwField", () => !pwNeeded() || pwGood()],
      ["email", "#email1Field", () => email1Field.hidden || !f.email.value.trim() || emailOk(f.email.value.trim())],
      ["country", "#countryField", () => OPT.countries.includes(country.value)],
      ["state", "#stateField", () => !india || OPT.states.includes(f.state.value)],
      ["city", "#cityField", () => f.city.value.trim().length >= 2],
      ["niches", "[data-required=niches]", () => $$("input[name=niches]:checked", form).length > 0],
      ["rates", "[data-required=rates]", () => !!$("input[name=rate_band]:checked", form)],
      ["date_of_birth", "#dobField", () => dobMsg() === "", () => dobMsg()],
      ["handle", "#handleField", () => /^[a-z0-9._]{1,30}$/.test(normHandle(f.handle.value)) && !["not_found", "taken", "wait"].includes(ig.state),
        () => (ig.state === "not_found" ? "We couldn't find this account on Instagram." : ig.state === "taken" ? "This handle is already registered. Message us on Instagram to update your profile."
          : ig.state === "wait" ? "Wait a moment, then press Check." : null)],
      ["name", "#nameField", () => !visible(f.name) || f.name.value.trim().length >= 2],
      ["ig_followers", "#igFollowersField", () => !visible(f.ig_followers) || parseCount(f.ig_followers.value) > 0],
      ["photo", "#photoField", () => !visible(photoIn) || !!photoBlob],
      ["consent", "[data-required=consent]", () => f.consent.checked],
    ];
  };
  const stepOf = (el) => +((el && el.closest(".join-step")) || { dataset: { step: 3 } }).dataset.step;
  // the typing box first (the WhatsApp field also holds the country-code dropdown), then any other control
  const focusField = (field) => ($("input:not([type=checkbox]):not([type=radio]):not(.sr-only)", field) || $("select,textarea,input", field) || field).focus();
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
  // tone: "busy" (working on it), "error" (something to fix), "" (good news, the lime highlighter)
  const say = (el, msg, tone = "") => {
    el.textContent = msg; el.classList.toggle("is-shown", !!msg);
    el.classList.toggle("is-busy", tone === "busy"); el.classList.toggle("is-error", tone === "error");
  };
  // buttons show they're working, so nobody taps twice
  const busyBtn = (btn, labelEl, on, text) => {
    btn.disabled = on; btn.setAttribute("aria-busy", on);
    if (on) { labelEl.dataset.idle = labelEl.textContent; labelEl.textContent = text; } else if (labelEl.dataset.idle) labelEl.textContent = labelEl.dataset.idle;
  };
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
  let step = atWelcome ? 0 : 1, reached = 1;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nextLabel = (n) => (n === STEPS ? "Join" : n === 1 ? "Continue to your content" : "Continue to Instagram");
  // the steps place the page themselves: the browser's own scroll memory would leave Back halfway down
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const toTop = () => { if (window.RT_lenis) RT_lenis.scrollTo(0, { immediate: true }); else scrollTo(0, 0); };
  function showStep(n, { push = true, focus = true } = {}) {
    const fromWelcome = step === 0;
    showWelcome(n === 0);
    if (n === 0) {   // back to the welcome screen (the phone's back button from step 1)
      step = 0;
      if (push) history.pushState({ joinStep: 0 }, "", location.pathname + location.search);
      toTop();
      if (focus) $("#welcomeTitle").focus({ preventScroll: true });
      core.log("form.step.view", { step: 0, variant: VARIANT });
      return;
    }
    step = n; reached = Math.max(reached, n);
    if (n === 1 && vf.on) prefetchToken();   // the security check starts once the form is on screen
    sections.forEach((sec) => { sec.hidden = +sec.dataset.step !== n; });
    $("#stepCount").textContent = `Step ${n} of ${STEPS}`;
    bar.forEach((li, i) => { li.classList.toggle("is-on", i < n); if (i === n - 1) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
    back.hidden = n === 1 && !welcome;   // step 1 goes back to the welcome screen
    $("#joinNextLabel").textContent = nextLabel(n);
    say(status, "");
    if (push) history.pushState({ joinStep: n }, "", n > 1 ? `#step-${n}` : location.pathname + location.search);
    if (flow) flow.dataset.step = n;   // phones: the picture behind the form is a thinner band on the long Instagram step
    // each step starts at the top of the page, with the picture (from the welcome screen: at once)
    if (fromWelcome) toTop();
    else if (scrollY > 0) scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    if (focus) $(`#st${n}`).focus({ preventScroll: true });
    if (n === STEPS) {
      renderCard();   // city and niches may have changed since the lookup (they show on "Is this you?")
      if (normHandle(form.handle.value) && !ig.state) lookupHandle();   // a handle restored from the draft
    }
    core.log("form.step.view", { step: n, variant: VARIANT });
  }
  back.addEventListener("click", () => history.back());
  // the phone's back button moves between steps instead of leaving the page
  addEventListener("popstate", (e) => {
    if (form.hidden) return;
    const n = e.state && Number.isInteger(e.state.joinStep) ? e.state.joinStep : 1;
    showStep(Math.min(n, reached), { push: false });
  });
  // a saved draft opens on step 1: put the welcome screen under it, so Back (ours or the phone's) has somewhere to go
  if (welcome && !atWelcome) {
    history.replaceState({ joinStep: 0 }, "", location.pathname + location.search);
    history.pushState({ joinStep: 1 }, "", location.pathname + location.search);
  } else history.replaceState({ joinStep: atWelcome ? 0 : 1 }, "", location.pathname + location.search);
  if (welcome) $("#welcomeGo").addEventListener("click", () => showStep(1));

  /* ---------- phones: the on-screen keyboard ---------- */
  // While a text box has the keyboard open, Continue stops floating at the bottom (it would sit behind the keyboard or
  // over the box being typed in) and the box is kept in view above the keyboard. Touch screens only.
  const TEXTY = "input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]), textarea";
  const touch = matchMedia("(pointer: coarse)").matches;
  const vv = window.visualViewport;
  const typingIn = (el) => !!(el && el.matches && el.matches(TEXTY) && form.contains(el));
  const keepInView = () => {
    const el = document.activeElement;
    if (!typingIn(el)) return;
    const r = el.getBoundingClientRect(), top = vv ? vv.offsetTop : 0, h = vv ? vv.height : innerHeight;
    if (r.top < top + 70 || r.bottom > top + h - 16) el.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
  };
  let kbTimer = null;
  if (touch) {
    form.addEventListener("focusin", (e) => {
      if (!typingIn(e.target)) return;
      clearTimeout(kbTimer); document.documentElement.classList.add("kb-open");
      setTimeout(keepInView, 350);   // after the keyboard has slid up
    });
    // moving to the next box is a focusout then a focusin: close only when no text box has focus
    form.addEventListener("focusout", () => {
      clearTimeout(kbTimer);
      kbTimer = setTimeout(() => { if (!typingIn(document.activeElement)) document.documentElement.classList.remove("kb-open"); }, 120);
    });
    if (vv) vv.addEventListener("resize", () => { if (document.documentElement.classList.contains("kb-open")) keepInView(); });
  }
  // Enter / "Next" on the keyboard: on to the next box of this step (or "Send code"); after the last one, Continue.
  // The username, code and code-email boxes keep their own Enter.
  const OWN_ENTER = new Set(["j-handle", "j-code", "j-vemail"]);
  form.addEventListener("keydown", (e) => {
    const el = e.target;
    if (e.key !== "Enter" || e.isComposing || !el.matches || !el.matches("input") || OWN_ENTER.has(el.id) || /checkbox|radio|file/.test(el.type)) return;
    const sec = el.closest(".join-step"); if (!sec) return;
    const items = $$("input, select, button.join__send", sec).filter((x) =>
      !x.disabled && x.type !== "hidden" && !/checkbox|radio|file/.test(x.type) && x.tabIndex !== -1 && !x.closest("[hidden]") && x.getClientRects().length);
    const nextEl = items[items.indexOf(el) + 1];
    e.preventDefault();
    if (!nextEl) { if (form.requestSubmit) form.requestSubmit(); else $("#joinNext").click(); return; }
    if (nextEl.matches("button")) nextEl.click(); else nextEl.focus();
  });

  addEventListener("pagehide", () => {
    if (touched && !finished) { core.log("form.abandon", { step, ms: Date.now() - t0, variant: VARIANT }); core.flush(true); }
  });

  /* ---------- join ---------- */
  let busy = false, joined = null; // joined = { id, token } from join_creator, kept in memory only
  const payload = (photoPath) => {
    const f = form.elements, v = (n) => f[n].value.trim(), india = country.value === "India";
    const p = {
      website: v("website"), handle: normHandle(v("handle")), whatsapp: waFull(),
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
    if (err.hint === "whatsapp_code" || err.hint === "already_joined") {   // the switch went on while the page was open, or a stale sign-in
      vf.on = true; if (err.hint === "whatsapp_code") vf.auth = null; paintVerify(); warmUp(); prefetchToken();
    }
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
      const fold = field.closest("details"); if (fold) fold.open = true;
      setErr(field, true, err.message);
      say(statusEl, err.message, "error");
      focusField(field);
    } else if (err.hint) {
      say(statusEl, err.message, "error"); // e.g. rate limit or an expired page: the server's own wording is the clearest
    } else {
      say(statusEl, navigator.onLine === false
        ? "You seem to be offline. Your answers are still here; press the button again when you're back online."
        : `Something went wrong on our side. Please try again in a minute${email ? " or email " + email : ""}.`, "error");
    }
  };
  // The lookup can be cleaned up while a tab stays open for many hours: the server then asks for a typed
  // name. If the page was showing "Is this you?", look the handle up again and retry once, quietly.
  async function joinOnce(photoPath) {
    const bearer = vf.auth && verified() ? await freshToken() : undefined;
    try { return await rpc("join_creator", { p: payload(photoPath) }, bearer); }
    catch (err) {
      if (ig.state !== "found" || !["name", "ig_followers"].includes(err.hint)) throw err;
      core.log("form.submit.retry", { hint: err.hint, variant: VARIANT });
      await lookupHandle();
      if (ig.state !== "found") throw err;   // Instagram didn't answer this time: the manual boxes are now shown
      return rpc("join_creator", { p: payload(photoPath) }, bearer);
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
    if (step < STEPS) {
      if (!validate(step)) return;
      // step 1: the password goes onto this login before moving on
      if (step === 1 && pwNeeded()) {
        busy = true; busyBtn(next, $("#joinNextLabel"), true, "Saving…");
        try { await savePassword(); core.log("form.password.ok", { variant: VARIANT }); }
        catch (err) {
          setErr(pwBox, true, err.message); pwIn.focus();
          core.log("form.password.fail", { status: err.status || 0, variant: VARIANT }, "warn");
          return;
        } finally { busy = false; busyBtn(next, $("#joinNextLabel"), false); }
      }
      showStep(step + 1); return;
    }
    busy = true; busyBtn(next, $("#joinNextLabel"), true, "Joining…");
    try {
      if (pending.size) { say(status, "Getting your photo ready…", "busy"); await settle(); }
      // make sure the handle has been looked up before deciding what's required
      if (normHandle(form.handle.value) && (normHandle(form.handle.value) !== ig.handle || !ig.state || ig.state === "wait")) { say(status, "Checking your Instagram…", "busy"); await lookupHandle(); }
      say(status, "");
      if (!validate()) return;
      if (!READY) { say(status, "Registration isn't connected yet. Please try again later.", "error"); return; }
      core.log("form.submit.start", { variant: VARIANT, status: ig.state });
      let photoPath = null;
      if (visible(photoIn) && photoBlob) { say(status, "Uploading your photo…", "busy"); photoPath = await upload(photoBlob); }
      say(status, "Saving…", "busy");
      joined = await joinOnce(photoPath);
      finished = true;
      if (joined && joined.picture_pending) savePicture(joined.id);
      // the email from step 1 (India; outside India the code's email is already saved), and the sign-in for /account
      const em = !email1Field.hidden && form.elements.email.value.trim();
      if (em && emailOk(em) && joined && joined.token) rpc("add_creator_details", { p_id: joined.id, p_token: joined.token, p: { email: em } })
        .catch(() => core.log("form.details.fail", { hint: "email_step1", variant: VARIANT }, "warn"));
      if (em || (vf.auth && vf.auth.email)) saved.email = true;
      const signedIn = !!(vf.auth && verified());
      if (signedIn) handOver();
      try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
      core.log("form.submit.ok", { ms: Date.now() - t0, variant: VARIANT, status: ig.state });
      if (signedIn) {
        const o = await rpc("account_options", {}).catch(() => null);
        if (o && o.open) {
          core.flush();
          try { sessionStorage.setItem("rt-acct-welcome", "1"); } catch { /* ignore */ }
          location.replace(location.pathname + "#profile");
          return;
        }
      }
      core.log("form.step.view", { step: STEPS + 1, variant: VARIANT });   // the "You're in" screen
      core.flush();
      form.hidden = true;
      $(".join__art").hidden = true; $(".join").classList.add("is-done");   // "You're in." gets the whole width
      const done = $("#joinDone"); done.hidden = false; done.focus();
      done.scrollIntoView({ block: "start" });
      paintStrength();
    } catch (err) {
      showServerError(err, status, 1);
    } finally {
      busy = false; busyBtn(next, $("#joinNextLabel"), false);
      $("#joinNextLabel").textContent = nextLabel(step);   // a server error may have moved back a step
    }
  });

  /* ---------- after Join: "Stand out to brands" ---------- */
  const more = $("#moreForm"), moreStatus = $("#moreStatus"), moreSave = $("#moreSave");
  const RATE_KEYS = ["reel", "story", "post", "collab", "yt_short", "yt_long"];
  const langInputs = () => $$("input[name=langs]", more);
  const otherLangs = () => more.elements.lang_other.value.split(/[,;/]/).map((x) => x.trim()).filter((x) => x.length > 1).slice(0, 5);
  const syncLangs = limit(langInputs, MAX_LANGS, $("#langCount"), "Pick all that apply");
  more.addEventListener("change", (e) => { if (e.target.name === "langs") syncLangs(); });
  more.addEventListener("input", clearOnEdit);

  const syncBrands = () => { $("#brandsField").hidden = more.elements.worked_with_brands.value === "false"; };
  more.addEventListener("change", syncBrands); syncBrands();

  // Profile strength: what brands look for, in the order they look. Updates as the creator fills it in.
  let saved = {};
  const has = {
    rates: () => RATE_KEYS.some((k) => parseCount(more.elements[`rate_${k}`].value) > 0) || !!saved.rates,
    langs: () => langInputs().some((x) => x.checked) || otherLangs().length > 0 || !!saved.langs,
    email: () => !!more.elements.email.value.trim() || !!saved.email,
    more: () => ["yt_link", "portfolio_link", "style", "audience_in"].some((n) => more.elements[n].value.trim()) || !!saved.more,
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
    busy = true; busyBtn(moreSave, $("#moreSaveLabel"), true, "Saving…");
    try {
      // No insight screenshots any more: audience proof is asked for on WhatsApp when a brand pitch needs it,
      // and Instagram Login will read it from Instagram later (20261211000000_quality_v2.sql).
      const p = morePayload();
      if (!Object.keys(p).length) { say(moreStatus, "Add something first, or just close this page: you're already registered.", "busy"); return; }
      say(moreStatus, "Saving…", "busy");
      const n = await rpc("add_creator_details", { p_id: joined.id, p_token: joined.token, p });
      saved = { rates: saved.rates || !!p.rates, langs: saved.langs || !!p.langs, email: saved.email || !!p.email,
        more: saved.more || !!(p.yt_link || p.portfolio_link || p.style || p.audience_in) };
      $$(".field.has-error", more).forEach((f) => setErr(f, false));   // the server took it: old errors no longer apply
      core.log("form.details.ok", { count: n, variant: VARIANT });
      paintStrength();
      say(moreStatus, "Saved ✓ You can add more, or close this page.");
    } catch (err) {
      showServerError(err, moreStatus, 2);
    } finally { busy = false; busyBtn(moreSave, $("#moreSaveLabel"), false); }
  });
})();
