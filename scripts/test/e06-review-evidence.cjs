// Review-pass evidence (outside git): CMS forms for both content types (desktop + phone preview open, listing card, full frame, non-first technology slide selected),
// filtered Work theatre, a complete portrait film with controls, full first screen with heading, cover and gallery.
const { chromium } = require("playwright"); const fs = require("fs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs"); const { BASE, login, sleep } = require("./lib-editor.cjs"); const { sql } = require("./lib-fixtures.cjs");
const O = process.env.E06_OUT || "/home/user/e06r/ev"; fs.mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  // visitor
  let c = await b.newContext({ viewport: { width: 1440, height: 900 } }); await routeFixtureMedia(c); let p = await c.newPage();
  await p.goto(`${BASE}/work/fahid-island`, { waitUntil: "load" }); await sleep(1200); await p.screenshot({ path: `${O}/v-first-screen-work-desktop.png` });
  await p.screenshot({ path: `${O}/v-fullpage-work-desktop.png`, fullPage: true });
  await p.locator("#gallery").scrollIntoViewIfNeeded().catch(() => {}); await p.getByRole("tab", { name: /Films/ }).click().catch(async () => p.getByRole("button", { name: /^Films$/ }).click()); await sleep(500);
  await p.locator(".xg-tile").first().click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(1100); await p.screenshot({ path: `${O}/v-theatre-filtered-films-desktop.png` }); await p.keyboard.press("Escape");
  await p.goto(`${BASE}/work/games-of-the-future`, { waitUntil: "load" }); await sleep(900); await p.screenshot({ path: `${O}/v-first-screen-portrait-lead-desktop.png` });
  const film = p.locator('.xg-tile[data-kind="film"]').first(); if (await film.count()) { await film.click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(1100); await p.screenshot({ path: `${O}/v-theatre-portrait-film-desktop.png` }); }
  await c.close();
  c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await routeFixtureMedia(c); p = await c.newPage();
  await p.goto(`${BASE}/work/games-of-the-future`, { waitUntil: "load" }); await sleep(1200); await p.screenshot({ path: `${O}/v-first-screen-work-phone.png` }); await p.screenshot({ path: `${O}/v-fullpage-work-phone.png`, fullPage: true });
  const f2 = p.locator('.xg-tile[data-kind="film"]').first(); if (await f2.count()) { await f2.scrollIntoViewIfNeeded(); await f2.click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(1100); await p.screenshot({ path: `${O}/v-theatre-portrait-film-phone.png` }); await p.keyboard.press("Escape"); }
  await p.goto(`${BASE}/technologies/ai-photobooth`, { waitUntil: "load" }); await sleep(1000); await p.locator(".xg-tech").scrollIntoViewIfNeeded(); await sleep(400); await p.screenshot({ path: `${O}/v-technology-portrait-phone.png` });
  await c.close();
  // CMS
  const cases = [["project", "world-future-energy-summit", "cms-project"], ["technology", "ar-vr", "cms-technology"]];
  for (const [type, slug, name] of cases) for (const [w, h, tag] of [[1920, 1400, "desktop"], [390, 1000, "phone"], [820, 1200, "tablet"]]) {
    const id = sql(`select id from content_items where type='${type}' and slug='${slug}'`);
    const r = await login(b, "admin@test.local"); const ap = r.p || r; await ap.setViewportSize({ width: w, height: h });
    await ap.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await ap.waitForSelector("[data-experience-gallery]"); await sleep(700);
    const el = ap.locator("[data-experience-gallery]"); await el.scrollIntoViewIfNeeded();
    await ap.locator("[role=tab][data-tab=gallery]").click(); await sleep(250);
    const row = ap.locator(".xeg-row").nth(type === "technology" ? 2 : 3); await row.locator(".xeg-title").click(); await sleep(400);
    if (w < 900) { await ap.locator("[data-preview-toggle]").click(); await sleep(500); } else { await ap.locator("[data-live-preview] [aria-label='Preview size'] button", { hasText: "Phone" }).click().catch(() => {}); await sleep(400); }
    await sleep(500); await el.screenshot({ path: `${O}/${name}-${tag}-phone-preview.png` });
    if (w >= 900) { for (const [m, f] of [["Listing card", "card"], ["Full frame", "full"]]) { await ap.locator("[data-pv-mode] button", { hasText: m }).click(); await sleep(500); await el.screenshot({ path: `${O}/${name}-${tag}-${f}.png` }); }
      await ap.locator("[data-pv-mode] button").first().click(); await ap.locator("[data-live-preview] [aria-label='Preview size'] button", { hasText: "Desktop" }).click(); await sleep(500); await el.screenshot({ path: `${O}/${name}-${tag}-desktop-preview.png` }); }
    await ap.context().close();
  }
  await b.close(); console.log("evidence done");
})().catch((e) => { console.error(e); process.exit(1); });
