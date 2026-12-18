// Measures and photographs the homepage client showcase at the standard widths. Used before (unchanged main) and after the Logo Display Manager.
// Usage: node scripts/test/logo-measure.cjs <outdir> [base]   (needs logo-setup.cjs to have run; reads /var/tmp/pgtest/logo-ids.json)
const { chromium } = require("playwright");
const sharp = require("sharp");
const fs = require("fs");
const L = require("./logo-fixtures.cjs");
const OUT = process.argv[2], BASE = process.argv[3] || "http://localhost:3300";
fs.mkdirSync(OUT, { recursive: true });
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920];
// True visible artwork of each fixture (alpha bounds, as fractions): what a visitor can actually see of the logo.
async function bounds(f) {
  const { data, info } = await sharp(await L.png(f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0: x0 / info.width, y0: y0 / info.height, x1: (x1 + 1) / info.width, y1: (y1 + 1) / info.height };
}
(async () => {
  const ids = JSON.parse(fs.readFileSync("/var/tmp/pgtest/logo-ids.json", "utf8"));
  const byId = {}; for (const f of L.F) if (ids[f.key]?.id) byId[ids[f.key].id] = { f, b: await bounds(f) };
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const report = {};
  for (const w of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: w < 800 ? 2 : 1, hasTouch: w < 800 });
    const p = await ctx.newPage();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    const sec = p.locator(".cl").first(); await sec.scrollIntoViewIfNeeded(); await p.waitForTimeout(700);
    const nodes = await p.evaluate(() => [...document.querySelectorAll(".cl-node")].map((n, i) => {
      const r = n.getBoundingClientRect(), img = n.querySelector("img"), box = n.querySelector(".logo");
      const ir = img?.getBoundingClientRect(), cs = img ? getComputedStyle(img) : null;
      const art = n.querySelector("[data-logo-art]");
      return { i, name: n.textContent.trim().slice(0, 30), node: [r.x, r.y, r.width, r.height], img: img ? [ir.x, ir.y, ir.width, ir.height] : null, nat: img ? [img.naturalWidth, img.naturalHeight] : null, fit: cs?.objectFit, src: img?.currentSrc?.split("/").slice(-2).join("/"), art: art ? (() => { const a = art.getBoundingClientRect(); return [a.x, a.y, a.width, a.height]; })() : null, on: n.hasAttribute("data-on") };
    }));
    // scroll width of the page and of the strip
    const doc = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    report[w] = { doc, nodes };
    await sec.screenshot({ path: `${OUT}/showcase-${w}.png` });
    await ctx.close();
  }
  fs.writeFileSync(`${OUT}/measure.json`, JSON.stringify({ byId: Object.fromEntries(Object.entries(byId).map(([k, v]) => [k, { key: v.f.key, w: v.f.w, h: v.f.h, bounds: v.b }])), report }, null, 1));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
