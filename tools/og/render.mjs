// Renders tools/og/join.html to the /join link preview image.
// Run from the repo root:  node tools/og/render.mjs [version]
// Needs Playwright once: npm i --no-save playwright && npx playwright install chromium (node_modules is git-ignored). Writes assets/img/og-join-v<version>.jpg (default 1).
// Fails if the fonts don't load or the file is too big for chat apps.
import { createRequire } from "node:module";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); }
catch { ({ chromium } = require("playwright-core")); }   // with an explicit CHROME path below

const version = process.argv[2] || "1";
const out = resolve(`assets/img/og-join-v${version}.jpg`);
const MAX_BYTES = 300 * 1024;   // WhatsApp skips preview images much above ~300 KB

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(resolve("tools/og/join.html")).href, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family));
  for (const f of ["Bricolage Grotesque", "Manrope"]) {
    if (!fonts.includes(f)) throw new Error(`font did not load: ${f} (no network?)`);
  }
  await page.locator("#og").screenshot({ path: out, type: "jpeg", quality: 86 });
} finally {
  await browser.close();
}
const size = statSync(out).size;
if (size > MAX_BYTES) { console.error(`${out} is ${Math.round(size / 1024)} KB, over ${MAX_BYTES / 1024} KB`); process.exit(1); }
console.log(`wrote ${out} (${Math.round(size / 1024)} KB)`);
