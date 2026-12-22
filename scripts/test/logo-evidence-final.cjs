// Final-correction evidence (LOCAL fixtures only): transparent-space Off messaging and lifecycle, Automatic after reopening, separate
// standard and dark settings, the narrow-logo warning, an animated logo, and the mixed showcase at desktop and mobile.
// Run after: db-reset, seed-users, app restart, node scripts/test/logo-setup.cjs.   Usage: node scripts/test/logo-evidence-final.cjs <outdir>
const { chromium } = require("playwright");
const fs = require("fs");
const L = require("./logo-fixtures.cjs");
const { publishInEditor } = require("./lib-phase5.cjs");
const BASE = process.env.BASE || "http://localhost:3300", OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(BASE + "/admin/login"); await p.fill("#email", "editor@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin(?!\/login)/);
  const open = async (slug) => { await p.goto(`${BASE}/admin/content/client/${L.sql(`select id from content_items where type='client' and slug='${slug}'`)}`, { waitUntil: "load" }); await p.waitForSelector("[data-logo-manager]"); await sleep(2200); };
  const adv = async () => { if (!(await p.locator("[data-logo-advanced]").evaluate((d) => d.open))) await p.locator("[data-logo-advanced] summary").click(); await sleep(150); };
  const shot = (name) => p.locator("[data-logo-manager]").screenshot({ path: `${OUT}/${name}.png` });
  const trim = (n) => p.locator("[data-logo-trim]").getByRole("radio", { name: n, exact: true }).click();
  const save = async () => { await p.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1600); };

  await open("american-hospital"); await adv(); await shot("01-automatic-before-saving-message-shown");
  await trim("Off"); await sleep(300); await p.locator("[data-logo-info] summary").click(); await shot("02-transparent-space-OFF-whole-picture-no-claim");
  await save(); await open("american-hospital"); await adv(); await p.locator("[data-logo-info] summary").click(); await shot("03-OFF-after-saving-and-reopening-unmodified");
  await p.screenshot({ path: `${OUT}/03b-OFF-reopened-full-page-save-disabled.png` });
  await trim("Automatic"); await sleep(300); await shot("04-back-to-automatic-message-returns"); await save();
  await open("american-hospital"); await adv(); await p.locator("[data-logo-info] summary").click(); await shot("05-automatic-after-saving-and-reopening-no-message");

  await open("tamkeen"); await adv();
  const sep = p.getByLabel(/Use separate display settings/); if (!(await sep.isChecked())) await sep.check();
  await p.getByRole("radio", { name: "Dark-background logo" }).click(); await trim("Off"); await p.locator('input[type="range"][aria-label="Logo size"]').fill("125"); await sleep(250); await shot("06-dark-logo-own-settings-OFF-125");
  await p.getByRole("radio", { name: "Standard logo" }).click(); await sleep(250); await shot("07-standard-logo-own-settings-automatic-100"); await save();
  await open("tamkeen"); await adv(); await p.getByRole("radio", { name: "Dark-background logo" }).click(); await sleep(250); await shot("08-dark-logo-settings-after-reopening");

  await open("aldar"); await adv(); await shot("09-extremely-narrow-logo-warning");
  await open("etihad"); await shot("10-extra-wide-readable-no-warning");

  const anim = await L.upload(p, BASE, "fixture-animated.webp", await L.animatedFixture(), "Fixture animated logo (generic test artwork)", "image/webp");
  L.merge("client", "tawuniya", { logo: anim, _display_approved: true, _logo_approved: true });
  await open("tawuniya"); await adv(); await p.locator("[data-logo-info] summary").click(); await shot("11-animated-logo-shown-whole");

  for (const s of ["american-hospital", "tamkeen", "aldar", "tawuniya"]) { await open(s); const b2 = p.getByRole("button", { name: /Save draft/ }); if (await b2.isEnabled()) await save(); await publishInEditor(p, BASE, "client", s); }
  for (const [w, name] of [[1440, "desktop"], [390, "mobile"]]) {
    const c = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: w < 800 ? 2 : 1, hasTouch: w < 800 }); const pg = await c.newPage();
    await pg.goto(BASE + "/", { waitUntil: "load" }); await pg.waitForSelector(".cl-node"); await pg.locator(".cl").first().scrollIntoViewIfNeeded();
    await pg.evaluate(() => document.querySelectorAll(".cl-node img").forEach((i) => { i.loading = "eager"; })); await pg.waitForFunction(() => [...document.querySelectorAll(".cl-node img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 }); await sleep(700);
    await pg.locator(".cl").first().screenshot({ path: `${OUT}/12-mixed-showcase-${name}.png` });
    if (w < 800) { await pg.evaluate(() => { const s = document.querySelector(".cl-nodes"); s.scrollLeft = s.scrollWidth * 0.35; }); await sleep(400); await pg.locator(".cl-nodes").screenshot({ path: `${OUT}/12b-mixed-showcase-mobile-strip-scrolled.png` }); }
    await c.close();
  }
  await b.close(); console.log("written " + OUT);
})().catch((e) => { console.error(e); process.exit(1); });
