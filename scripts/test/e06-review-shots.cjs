// Review-pass screenshots (evidence, outside git): realistic photograph sets and technical fixtures, desktop and phone.
const { chromium } = require("playwright");
const { BASE, sleep } = require("./lib-editor.cjs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
const OUT = process.env.E06_OUT || "/home/user/e06r/shots";
const WORK = [["w-real-six", "fahid-island"], ["w-real-portrait", "games-of-the-future"], ["w-real-wide", "global-health-exhibition"], ["w-real-three", "umrah-ziyarah-forum"], ["w-real-two-portrait", "hajj-umrah-exhibition"], ["w-real-seven", "invest-qatar"], ["w-real-twelve", "world-future-energy-summit"], ["w-all-portrait", "arab-health"], ["w-all-wide", "iktva"], ["w-six-mixed", "whx"]];
const TECH = [["t-real-switch", "ar-vr"], ["t-real-portrait-first", "ai-photobooth"], ["t-five-with-film", "arc-shift"]];
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  for (const [vw, tag] of [[1440, "desktop"], [390, "phone"], [768, "tablet"]]) {
    const ctx = await b.newContext({ viewport: { width: vw, height: 900 }, deviceScaleFactor: 1 }); await routeFixtureMedia(ctx); const p = await ctx.newPage();
    for (const [name, slug] of WORK) { await p.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(900); const g = p.locator(".xg-work"); await g.evaluate((e) => e.scrollIntoView({ block: "start" })); await sleep(300); await g.screenshot({ path: `${OUT}/${name}-${tag}.png` }); }
    for (const [name, slug] of TECH) { await p.goto(`${BASE}/technologies/${slug}`, { waitUntil: "load" }); await sleep(900); const g = p.locator(".xg-tech"); await g.evaluate((e) => e.scrollIntoView({ block: "center" })); await sleep(300); await g.screenshot({ path: `${OUT}/${name}-${tag}.png` }); }
    await ctx.close();
  }
  await b.close(); console.log("shots done");
})();
