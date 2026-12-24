// E06 responsive matrix on the labelled fixtures: widths incl. breakpoint +-1, text sizes 100-200%, landscape phones, reduced motion. Checks layout facts (not pixels):
// no horizontal page scroll, no overlapping tiles, nothing wider than the viewport, tap targets >= 44px for the gallery controls, theatre media fully inside the viewport.
const { chromium } = require("playwright"); const fs = require("fs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
const BASE = process.env.BASE || "http://localhost:3300"; const OUT = process.argv[2] || "/home/user/e06/evidence/responsive.json";
const WIDTHS = [320, 359, 360, 390, 430, 559, 560, 767, 768, 820, 959, 960, 1024, 1199, 1200, 1280, 1440, 1920];
const PAGES = ["/work/whx", "/work/leap", "/work/arab-health", "/work/atm", "/work/world-defense-show", "/technologies/arc-shift", "/technologies/interactive-wall", "/technologies/holofan", "/technologies/kinetic-wall-ceiling"];
const probe = () => {
  const bad = []; const vw = innerWidth;
  if (document.documentElement.scrollWidth > vw) bad.push(`page scrolls horizontally (${document.documentElement.scrollWidth}>${vw})`);
  const tiles = [...document.querySelectorAll(".xg-tile")].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
  for (let i = 0; i < tiles.length; i++) { const a = tiles[i]; if (a.right > vw + 1 || a.left < -1) bad.push("tile outside viewport"); for (let j = i + 1; j < tiles.length; j++) { const b = tiles[j]; const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 2 && h > 2) bad.push("tiles overlap"); } }
  for (const e of document.querySelectorAll(".xg-arrow, .xg-filter button, .xg-th-nav, .xg-th-close")) { const r = e.getBoundingClientRect(); if (r.width && (r.width < 43.5 || r.height < 43.5)) bad.push(`target ${e.className} ${Math.round(r.width)}x${Math.round(r.height)}`); }
  const pane = document.querySelector(".xg-pane"); if (pane) { const r = pane.getBoundingClientRect(); if (r.left < -1 || r.right > vw + 1) bad.push("stage pane outside viewport"); }
  return [...new Set(bad)];
};
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); const res = []; let fails = 0;
  const run = async (label, ctxOpts, scale, paths) => {
    const c = await b.newContext(ctxOpts); await routeFixtureMedia(c); const p = await c.newPage();
    for (const path of paths) {
      await p.goto(BASE + path, { waitUntil: "load" }); if (scale) await p.addStyleTag({ content: `html{font-size:${scale}% !important}` }); await p.waitForTimeout(450);
      for (let y = 0; y < 14000; y += 700) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(40); } // render every group (content-visibility skips offscreen ones)
      await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150);
      const bad = await p.evaluate(probe); let th = [];
      const first = p.locator(".xg-tile, .xg-pane").first();
      if (await first.count()) { await first.click(); await p.waitForSelector("dialog.xg-th[open]", { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(350);
        th = await p.evaluate(() => { const vw = innerWidth, vh = innerHeight, o = []; const m = document.querySelector("dialog.xg-th .xg-th-photo, dialog.xg-th .xg-th-stage img, dialog.xg-th .xg-th-stage video, dialog.xg-th .xg-film"); if (m) { const r = m.getBoundingClientRect(); if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) o.push("theatre media outside viewport"); } if (document.documentElement.scrollWidth > vw) o.push("theatre page scroll"); for (const e of document.querySelectorAll("dialog.xg-th .xg-th-nav, dialog.xg-th .xg-th-close")) { const r = e.getBoundingClientRect(); if (r.width && (r.width < 43.5 || r.height < 43.5)) o.push(`theatre target ${Math.round(r.width)}x${Math.round(r.height)}`); } return o; });
        await p.keyboard.press("Escape"); await p.waitForTimeout(150); }
      const all = [...bad, ...th]; if (all.length) fails++; res.push({ label, path, problems: all }); if (all.length) console.log("FAIL", label, path, all.join("; "));
    }
    await c.close();
  };
  for (const w of WIDTHS) await run(`w${w}`, { viewport: { width: w, height: w < 700 ? 800 : 900 }, hasTouch: w < 900 }, 0, PAGES);
  for (const s of [125, 150, 200]) for (const w of [390, 1280]) await run(`text${s}-w${w}`, { viewport: { width: w, height: 900 } }, s, PAGES.slice(0, 7));
  for (const [w, h] of [[844, 390], [667, 375], [932, 430]]) await run(`landscape-${w}x${h}`, { viewport: { width: w, height: h }, hasTouch: true, isMobile: true }, 0, PAGES);
  await run("reduced-motion-1440", { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }, 0, PAGES.slice(5));
  fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); await b.close();
  console.log(`${res.length} checks, ${fails} with problems`); process.exit(fails ? 1 : 0);
})();
