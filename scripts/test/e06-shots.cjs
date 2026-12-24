// Screenshots of every gallery scenario on a running local app (the main build for "before", the feature build for "after").
//   node scripts/test/e06-shots.cjs <BASE> <outdir> [widths=390,768,1440] [only=scenario,scenario]
const { chromium } = require("playwright");
const fs = require("fs");
const { routeFixtureMedia, OUT } = require("./e06-fixtures.cjs");
const BASE = process.argv[2] || "http://localhost:3300", dir = process.argv[3] || "/var/tmp/e06-shots";
const widths = (process.argv[4] || "390,768,1440").split(",").map(Number);
const only = process.argv[5] ? process.argv[5].split(",") : null;
fs.mkdirSync(dir, { recursive: true });
const { scenarios } = JSON.parse(fs.readFileSync(`${OUT}/ids.json`, "utf8"));
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  for (const w of widths) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, deviceScaleFactor: 1 });
    await routeFixtureMedia(ctx);
    const p = await ctx.newPage();
    for (const [name, s] of Object.entries(scenarios)) {
      if (only && !only.includes(name)) continue;
      const url = `${BASE}/${s.type === "project" ? "work" : "technologies"}/${s.slug}`;
      await p.goto(url, { waitUntil: "load" });
      await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${dir}/${name}-${w}.png`, fullPage: true });
    }
    await ctx.close();
  }
  await b.close();
  console.log("shots written to", dir);
})().catch((e) => { console.error(e); process.exit(1); });
