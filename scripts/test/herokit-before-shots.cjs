// Baseline screenshots of unchanged main (BASE, default :3301) for the hero kit evidence: map open, solutions hero, company hero.
const { chromium } = require("playwright"); const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:3301", OUT = process.env.OUT || "/tmp/herokit";
const W = (process.env.WIDTHS || "1920,1440,1280,1024,768,390,320").split(",").map(Number); fs.mkdirSync(OUT, { recursive: true });
(async () => { const b = await chromium.launch();
  for (const w of W) { const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 800 : 900 } }); const p = await ctx.newPage();
    await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await new Promise((r) => setTimeout(r, 2800));
    await p.locator("#global").screenshot({ path: `${OUT}/before-map-open-${w}.png`, animations: "disabled" });
    await p.goto(BASE + "/solutions", { waitUntil: "load" }); await new Promise((r) => setTimeout(r, 600)); await p.screenshot({ path: `${OUT}/before-solutions-hero-${w}.png` });
    await p.goto(BASE + "/company", { waitUntil: "load" }); await new Promise((r) => setTimeout(r, 900)); await p.screenshot({ path: `${OUT}/before-company-hero-${w}.png` });
    await ctx.close(); }
  await b.close(); })();
