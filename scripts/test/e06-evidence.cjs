// E06 evidence capture (outside git): after-screenshots for the five approved views, phone/desktop, theatre, CMS (wide + compact), and recordings.
const { chromium } = require("playwright"); const fs = require("fs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs"); const { BASE: ADM, login, sleep } = require("./lib-editor.cjs"); const { sql } = require("./lib-fixtures.cjs");
const BASE = "http://localhost:3300"; const O = "/home/user/e06/evidence"; fs.mkdirSync(`${O}/shots`, { recursive: true }); fs.mkdirSync(`${O}/videos`, { recursive: true });
const ctxOf = async (b, o) => { const c = await b.newContext(o); await routeFixtureMedia(c); return c; };
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  // 1 desktop views
  let c = await ctxOf(b, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }); let p = await c.newPage();
  await p.goto(`${BASE}/work/whx`, { waitUntil: "load" }); await sleep(900); await p.locator("#gallery").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -90)); await sleep(500);
  await p.screenshot({ path: `${O}/shots/01-work-desktop.png` });
  await p.locator(".xg-tile").first().click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(900); await p.screenshot({ path: `${O}/shots/03-theatre-film-desktop.png` });
  await p.keyboard.press("ArrowRight"); await p.keyboard.press("ArrowRight"); await sleep(700); await p.screenshot({ path: `${O}/shots/03-theatre-portrait-desktop.png` }); await p.keyboard.press("Escape");
  await p.goto(`${BASE}/technologies/arc-shift`, { waitUntil: "load" }); await sleep(900); await p.locator(".xg-stage").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 160)); await sleep(500); await p.screenshot({ path: `${O}/shots/02-technology-desktop.png` });
  for (const [slug, name] of [["leap", "work-twelve"], ["arab-health", "work-all-portrait"], ["atm", "work-films-only"], ["world-defense-show", "work-one-photo"]]) { await p.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(700); await p.locator("#gallery").scrollIntoViewIfNeeded(); await sleep(400); await p.screenshot({ path: `${O}/shots/x-${name}-desktop.png` }); }
  await c.close();
  // 2 phone views
  c = await ctxOf(b, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); p = await c.newPage();
  await p.goto(`${BASE}/work/whx`, { waitUntil: "load" }); await sleep(900); await p.locator("#gallery").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -80)); await sleep(500); await p.screenshot({ path: `${O}/shots/04-work-phone.png` });
  await p.goto(`${BASE}/technologies/arc-shift`, { waitUntil: "load" }); await sleep(900); await p.evaluate(() => window.scrollBy(0, 300)); await sleep(500); await p.screenshot({ path: `${O}/shots/04-technology-phone.png` });
  await p.goto(`${BASE}/work/whx`, { waitUntil: "load" }); await sleep(700); await p.locator(".xg-tile").nth(2).click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(800); await p.screenshot({ path: `${O}/shots/03-theatre-phone.png` });
  await c.close();
  // 3 CMS wide + compact on a record with a gallery
  const id = sql("select id from content_items where type='project' and slug='whx'");
  for (const [w, h, name] of [[1920, 1200, "05-cms-wide"], [390, 900, "05-cms-phone"]]) {
    const r = await login(b, "admin@test.local"); const ap = r.p || r; await ap.setViewportSize({ width: w, height: h });
    await ap.goto(`${ADM}/admin/content/project/${id}`, { waitUntil: "load" }); await ap.waitForSelector("[data-experience-gallery]"); await sleep(700);
    const el = ap.locator("[data-experience-gallery]"); await el.scrollIntoViewIfNeeded(); await sleep(300);
    const row = ap.locator(".xeg-row").nth(1); if (await row.count()) await row.locator(".xeg-title").click(); await sleep(400);
    if (w < 700) { await ap.locator("[data-preview-toggle]").click(); await sleep(500); }
    await el.screenshot({ path: `${O}/shots/${name}.png` }); await ap.context().close();
  }
  // 4 recordings
  const rec = (dir) => ({ recordVideo: { dir: `${O}/videos/${dir}`, size: { width: 390, height: 844 } } });
  c = await ctxOf(b, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...rec("phone-swipe") }); p = await c.newPage();
  await p.goto(`${BASE}/technologies/arc-shift`, { waitUntil: "load" }); await sleep(800); await p.evaluate(() => window.scrollBy(0, 300)); await sleep(700);
  const cdp = await c.newCDPSession(p);
  const swipe = async (x0, x1, y) => { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] }); for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y }] }); await sleep(25); } await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(900); };
  const sy = await p.locator(".xg-pane").evaluate((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2));
  await swipe(300, 90, sy); await swipe(300, 90, sy); await swipe(90, 300, sy); await p.locator(".xg-pane").click(); await sleep(1200); await p.keyboard.press("Escape"); await sleep(600); await c.close();
  c = await ctxOf(b, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...rec("portrait-to-landscape") }); p = await c.newPage();
  await p.goto(`${BASE}/work/whx`, { waitUntil: "load" }); await sleep(800); await p.locator("#gallery").scrollIntoViewIfNeeded(); await sleep(900);
  await p.setViewportSize({ width: 844, height: 390 }); await sleep(1400); await p.locator(".xg-tile").nth(2).click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(1400);
  await p.setViewportSize({ width: 390, height: 844 }); await sleep(1400); await p.keyboard.press("Escape"); await sleep(600); await c.close();
  c = await ctxOf(b, { viewport: { width: 1280, height: 800 }, ...{ recordVideo: { dir: `${O}/videos/keyboard-theatre`, size: { width: 1280, height: 800 } } } }); p = await c.newPage();
  await p.goto(`${BASE}/work/whx`, { waitUntil: "load" }); await sleep(900); await p.locator("#gallery").scrollIntoViewIfNeeded(); await sleep(700);
  await p.locator(".xg-tile").first().focus(); await sleep(600); await p.keyboard.press("Enter"); await sleep(1100);
  for (const k of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowLeft"]) { await p.keyboard.press(k); await sleep(900); }
  await p.keyboard.press("Escape"); await sleep(900); await c.close(); await b.close(); console.log("evidence captured");
})().catch((e) => { console.error(e); process.exit(1); });
