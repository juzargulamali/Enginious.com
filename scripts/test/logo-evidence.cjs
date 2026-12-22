// Evidence capture for the Client Logo Display Manager (LOCAL fixtures only): CMS and website screenshots, a recording of the full editor
// journey, and the "after" measurements. Run after: bash scripts/test/db-reset.sh; node scripts/test/logo-setup.cjs  (app on :3300 built).
// Usage: node scripts/test/logo-evidence.cjs <outdir>
const { chromium } = require("playwright");
const fs = require("fs");
const L = require("./logo-fixtures.cjs");
const { publishInEditor } = require("./lib-phase5.cjs");
const BASE = process.env.BASE || "http://localhost:3300";
const OUT = process.argv[2]; const CMS = OUT + "/cms", PUB = OUT + "/public", VID = OUT + "/video";
for (const d of [CMS, PUB, VID]) fs.mkdirSync(d, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const eid = (slug) => L.sql(`select id from content_items where type='client' and slug='${slug}'`);
const login = async (p) => { await p.goto(BASE + "/admin/login"); await p.fill("#email", "editor@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin(?!\/login)/); };
const open = async (p, slug) => { await p.goto(`${BASE}/admin/content/client/${eid(slug)}`, { waitUntil: "load" }); await p.waitForSelector("[data-logo-manager]"); await sleep(1500); };
const size = async (p, v) => p.locator('input[type="range"][aria-label="Logo size"]').fill(String(v));
const save = async (p) => { const b = p.getByRole("button", { name: "Save draft", exact: true }); if (await b.isEnabled()) { await b.click(); await sleep(1500); } };
const mgr = (p, name) => p.locator("[data-logo-manager]").screenshot({ path: `${CMS}/${name}.png` });
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); await login(p);

  // A. CMS screenshots
  await open(p, "stc"); await p.screenshot({ path: `${CMS}/01-full-editor.png`, fullPage: true });
  await mgr(p, "02-automatic-fitting-transparent-margin-ignored");
  await p.locator("[data-logo-info] summary").click(); await mgr(p, "03-details-open"); await p.locator("[data-logo-info] summary").click();
  await size(p, 135); await sleep(300); await mgr(p, "04-manual-size-135");
  await size(p, 70); await sleep(300); await mgr(p, "04b-manual-size-70"); await size(p, 100);
  await p.locator("[data-logo-advanced] summary").click(); await sleep(200);
  await p.locator('[data-pos="top-left"]').click(); await sleep(250); await mgr(p, "05-alignment-top-left"); await p.getByRole("button", { name: "Reset alignment" }).click();
  for (const [k, n] of [["Transparent", "transparent"], ["White", "white"], ["Light grey", "light-grey"], ["Dark", "dark"]]) { await p.getByRole("radio", { name: k, exact: true }).click(); await sleep(250); await mgr(p, `06-background-${n}`); }
  await p.getByRole("radio", { name: "Automatic", exact: true }).first().click();
  await p.locator("[data-logo-trim]").getByRole("radio", { name: "Off", exact: true }).click(); await sleep(300); await mgr(p, "07-transparent-space-OFF-whole-picture");
  await p.locator("[data-logo-trim]").getByRole("radio", { name: "Automatic", exact: true }).click();
  for (const m of ["desktop", "tablet", "mobile"]) { await p.locator(`[data-preview-mode="${m}"]`).click(); await sleep(250); await p.locator(".adm-logo-preview").screenshot({ path: `${CMS}/08-preview-${m}.png` }); }
  await p.locator('[data-preview-mode="desktop"]').click();
  for (const s of ["normal", "hover", "selected"]) { await p.bringToFront(); await p.locator(`[data-preview-state="${s}"]`).click(); await sleep(700); await p.locator(".adm-logo-preview").screenshot({ path: `${CMS}/09-preview-state-${s}.png` }); }
  await p.locator('[data-preview-state="normal"]').click();
  await p.getByLabel("With neighbouring logos").check(); await sleep(300); await p.locator(".adm-logo-preview").screenshot({ path: `${CMS}/10-with-neighbouring-logos.png` }); await p.getByLabel("With neighbouring logos").uncheck();
  // standard and dark variants (client with two proportions)
  await open(p, "tamkeen"); await mgr(p, "11-dark-variant-shown-by-default");
  await p.getByRole("radio", { name: "White", exact: true }).click(); await sleep(300); await mgr(p, "12-standard-variant-on-white");
  await p.getByRole("radio", { name: "Automatic", exact: true }).first().click();
  await p.locator("[data-logo-advanced] summary").click(); await p.getByLabel(/Use separate display settings/).check(); await sleep(300);
  await size(p, 125); await sleep(250); await mgr(p, "13-separate-settings-dark-125");
  await p.getByRole("radio", { name: "Standard logo" }).click(); await sleep(250); await mgr(p, "14-separate-settings-standard-100");
  // mobile editor view
  const mp = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }); const m = await mp.newPage(); await login(m);
  await open(m, "stc"); await m.locator("[data-logo-manager]").screenshot({ path: `${CMS}/15-editor-on-phone.png` });
  await m.locator('[data-preview-mode="mobile"]').click(); await sleep(250); await m.locator(".adm-logo-preview").screenshot({ path: `${CMS}/16-phone-editor-mobile-preview.png` });
  const ov = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); fs.writeFileSync(`${CMS}/phone-editor-overflow-px.txt`, String(ov));
  await mp.close();

  // B. the owner pass: Save draft + publish every fixture client through the real editor (measures and stores the artwork areas)
  const prep = await ctx.newPage();
  for (const f of L.F) if (f.slug) {
    await open(prep, f.slug);
    if (f.slug === "visit-saudi") await prep.getByRole("radio", { name: "White", exact: true }).click(); // black artwork needs a light backing
    if (f.slug === "tamkeen") { await prep.locator("[data-logo-advanced] summary").click(); await prep.getByLabel(/Use separate display settings/).check(); await size(prep, 110); }
    if (f.slug === "ejada") await size(prep, 100);
    await save(prep); await publishInEditor(prep, BASE, "client", f.slug);
  }
  await prep.close();

  // C. recording of the full editor journey (client: the logo with a big transparent border)
  const rc = await b.newContext({ viewport: { width: 1280, height: 900 }, recordVideo: { dir: VID, size: { width: 1280, height: 900 } } });
  const v = await rc.newPage(); await login(v);
  const pause = () => sleep(900);
  await v.goto(`${BASE}/admin/content/client/${eid("stc")}`, { waitUntil: "load" }); await v.waitForSelector("[data-logo-manager]"); await sleep(1500);
  await v.locator("[data-logo-manager]").scrollIntoViewIfNeeded(); await pause();
  await v.locator("[data-logo-info] summary").click(); await pause(); await v.locator("[data-logo-info] summary").click();
  await size(v, 120); await pause(); await size(v, 135); await pause(); await size(v, 100); await pause();
  await v.locator("[data-logo-advanced] summary").click(); await v.locator('[data-pos="top-left"]').click(); await pause(); await v.getByRole("button", { name: "Reset alignment" }).click(); await pause();
  await v.getByRole("radio", { name: "White", exact: true }).click(); await pause(); await v.getByRole("radio", { name: "Dark", exact: true }).click(); await pause();
  await v.locator('[data-preview-mode="mobile"]').click(); await pause(); await v.locator('[data-preview-state="selected"]').click(); await pause();
  await v.locator('[data-preview-mode="desktop"]').click(); await v.locator('[data-preview-state="normal"]').click();
  await v.getByRole("radio", { name: "White", exact: true }).click(); await size(v, 120); await pause();
  await v.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(2200);
  await v.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
  await v.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await pause();
  const pv = await rc.newPage(); await pv.goto(BASE + "/", { waitUntil: "load" }); await pv.waitForSelector(".cl-node"); await pv.locator(".cl").first().scrollIntoViewIfNeeded(); await sleep(2200);
  await pv.close(); await v.bringToFront(); await sleep(400);
  await v.getByRole("button", { name: "Reset to automatic" }).click(); await pause(); await v.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(2200);
  await rc.close();

  // D. public screenshots (after) and measurements
  for (const w of [1440, 1024, 768, 390]) {
    const c = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: w < 800 ? 2 : 1, hasTouch: w < 800 }); const pg = await c.newPage();
    await pg.goto(BASE + "/", { waitUntil: "load" }); await pg.waitForSelector(".cl-node"); await pg.locator(".cl").first().scrollIntoViewIfNeeded(); await pg.evaluate(() => document.querySelectorAll(".cl-node img").forEach((i) => { i.loading = "eager"; })); await pg.waitForFunction(() => [...document.querySelectorAll(".cl-node img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15000 }); await sleep(600);
    await pg.locator(".cl").first().screenshot({ path: `${PUB}/showcase-${w}.png` });
    await pg.evaluate(() => { const a = [...document.querySelectorAll(".cl-node")]; a[a.findIndex((n) => /sami|SAMI/i.test(n.textContent) || n.querySelector("img"))]?.click(); }); await sleep(800);
    await pg.locator(".cl").first().screenshot({ path: `${PUB}/showcase-${w}-selected.png` });
    await c.close();
  }
  await b.close();
  console.log("evidence written to " + OUT);
})().catch((e) => { console.error(e); process.exit(1); });
