/* Creator join form (join.html), v3: private details first, Instagram last, in 3 steps.
   Step 0 Welcome: a picture, the promise and one button; skipped when a draft is saved (Back on step 1 returns to it).
   Step 1 Contact: WhatsApp, country + state/region + city.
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
     POST /functions/v1/instagram  { action: "check" | "picture" }
     POST /storage/v1/object/creator-uploads/pending/<uuid>.jpg   (photo)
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
  const nfmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, "") + "K" : String(n));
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
    if (/instagram\.com|instagr\.am|\//i.test(v)) { const h = normHandle(v); keepCaret(el, v, h ? "@" + h : ""); return; }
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
  // the creator's profile as brands will see it: Instagram's data plus their own answers from steps 1-2
  const renderCard = () => {
    drawCard();
    if (ig.state !== "found" || !ig.data) { card.hidden = true; card.innerHTML = ""; return; }
    // on a phone the card at the top has scrolled away by step 3, so "Is this you?" shows the same card again
    // (a copy of it; desktop hides the copy, the card sits beside the form)
    const j = ig.data, hasPic = (photoBlob && !preview.hidden) || /^https:\/\//.test(j.picture || "");
    const copy = profile.cloneNode(true);
    copy.removeAttribute("id"); copy.classList.add("join__card-box"); copy.removeAttribute("role"); copy.removeAttribute("aria-label");
    $$(".is-new", copy).forEach((x) => x.classList.remove("is-new"));
    const ask = document.createElement("p"); ask.className = "join__card-ask"; ask.textContent = "Is this you?";
    const note = document.createElement("p"); note.className = "join__card-note";
    note.textContent = (hasPic ? (matchMedia("(min-width: 861px)").matches ? "Your card on the left is how brands will see you." : "This is how brands will see you.")
      : "Instagram has no profile picture for you. Add a photo below.") + " Not you? Change the handle above.";
    card.replaceChildren(ask, copy, note);
    card.hidden = false;
    // no inline onerror (the CSP blocks it): a broken picture falls back to the initial
    const img = $("img", copy);
    if (img) img.addEventListener("error", () => { img.parentNode.textContent = $(".join__profile-name", copy).textContent.charAt(0).toUpperCase() || "@"; }, { once: true });
  };
  // the creator card at the top: drawn from the answers so far; step 3 (Instagram, or the manual
  // name/followers/photo when Instagram doesn't answer) completes it. Never WhatsApp, birth date or rate.
  const profile = $("#creatorCard");
  const PERSON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="3.5"/><path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5"/></svg>';
  const drawCard = () => {
    const india = country.value === "India";
    const place = [form.city.value.trim(), india ? "" : country.value].filter(Boolean).join(", ");
    const niches = $$("input[name=niches]:checked", form).map((x) => x.value);
    const j = ig.state === "found" ? ig.data : null, manualOn = ig.state === "error";
    const name = j ? (j.name || j.username || ig.handle) : manualOn ? form.elements.name.value.trim() : "";
    const handle = j ? (j.username || ig.handle) : manualOn ? ig.handle : "";
    const count = j && typeof j.followers === "number" ? j.followers : manualOn ? parseCount(form.elements.ig_followers.value) : 0;
    const pic = photoBlob && !preview.hidden ? preview.src : j && /^https:\/\//.test(j.picture || "") ? j.picture : "";
    const stat = (key, value, empty) => {
      const dd = $(`[data-profile="${key}"]`, profile), was = dd.classList.contains("is-empty");
      dd.textContent = value || empty; dd.classList.toggle("is-empty", !value);
      if (value && was) { dd.classList.remove("is-new"); void dd.offsetWidth; dd.classList.add("is-new"); }   // a small "filled in" moment
    };
    stat("place", place, "Your city");
    stat("niche", niches.length ? niches[0] + (niches.length > 1 ? ` +${niches.length - 1}` : "") : "", "Step 2");
    stat("followers", count ? nfmt(count) : "", "Step 3");
    const nameEl = $(".join__profile-name", profile);
    if (name) { nameEl.textContent = name; nameEl.classList.remove("is-empty"); }
    else if (!nameEl.classList.contains("is-empty")) { nameEl.innerHTML = '<span class="join__profile-slot"></span><span class="sr-only">Your name</span>'; nameEl.classList.add("is-empty"); }
    $(".join__profile-handle", profile).textContent = handle ? "@" + handle : "From your Instagram, in step 3";
    const picEl = $(".join__profile-pic", profile), key = pic || (name ? "initial:" + name.charAt(0) : "");
    if (picEl.dataset.key !== key) {
      picEl.dataset.key = key;
      picEl.classList.toggle("is-empty", !name && !pic);
      if (pic) {
        picEl.textContent = "";
        const img = new Image(); img.alt = ""; img.referrerPolicy = "no-referrer"; img.src = pic;
        // a broken picture falls back to the initial (no inline onerror: the CSP blocks it)
        img.addEventListener("error", () => { picEl.textContent = name.charAt(0).toUpperCase() || "@"; }, { once: true });
        picEl.append(img);
      } else if (name) picEl.textContent = name.charAt(0).toUpperCase();
      else picEl.innerHTML = PERSON;
    }
  };
  form.addEventListener("input", drawCard);
  form.addEventListener("change", drawCard);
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
    const help = $("#switchHelp"); help.open = true; help.scrollIntoView({ block: "center" }); $("summary", help).focus();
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
  syncCountry(); syncNiches(); drawCard();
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
    sections.forEach((sec) => { sec.hidden = +sec.dataset.step !== n; });
    $("#stepCount").textContent = `Step ${n} of ${STEPS}`;
    bar.forEach((li, i) => { li.classList.toggle("is-on", i < n); if (i === n - 1) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
    back.hidden = n === 1;
    $("#joinNextLabel").textContent = nextLabel(n);
    say(status, "");
    if (push) history.pushState({ joinStep: n }, "", n > 1 ? `#step-${n}` : location.pathname + location.search);
    // bring the top of the form into view if it has scrolled away (the first screen is long on phones)
    // (from the welcome screen: start at the top, with the headline and the card, as a first visit always did)
    const top = form.getBoundingClientRect().top;
    if (fromWelcome) toTop();
    else if (top < 70 || top > innerHeight * 0.6) scrollTo({ top: scrollY + top - 90, behavior: reduceMotion ? "auto" : "smooth" });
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
    const n = e.state && Number.isInteger(e.state.joinStep) ? e.state.joinStep : 1;
    showStep(Math.min(n, reached), { push: false });
  });
  history.replaceState({ joinStep: atWelcome ? 0 : 1 }, "", location.pathname + location.search);
  if (welcome) $("#welcomeGo").addEventListener("click", () => showStep(1));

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
      try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
      core.log("form.submit.ok", { ms: Date.now() - t0, variant: VARIANT, status: ig.state });
      core.log("form.step.view", { step: STEPS + 1, variant: VARIANT });   // the "You're in" screen
      core.flush();
      form.hidden = true;
      $(".join__intro").hidden = true; $(".join").classList.add("is-done");   // no sign-up pitch above "You're in."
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
