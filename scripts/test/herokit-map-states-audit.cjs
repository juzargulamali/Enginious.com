// Responsive and enlarged-text audit of the NEW map states (LOCAL stand-in): open (Dubai), expanded summary, a place with no projects, closed, Gulf view.
// For each width x text size x state: nothing in #global may leave the viewport sideways, and no text may be cut off by an overflow:hidden box.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300";
const WIDTHS = [2560, 1920, 1440, 1280, 1024, 768, 430, 390, 360, 320], TEXTS = [100, 125, 150, 200];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let states = 0; const finds = [];
const measure = (p) => p.evaluate(() => {
  const vw = document.documentElement.clientWidth, out = [];
  if (document.scrollingElement.scrollWidth > vw + 1) out.push("document scrolls sideways");
  for (const e of document.querySelectorAll("#global *")) {
    const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.closest(".pm-frame")) continue;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    let scrolls = false; for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === "auto" || o === "scroll") { scrolls = true; break; } } // inside a deliberate horizontal scroller (the chip rows on phones)
    if (scrolls) continue;
    if (r.right > vw + 1 || r.left < -1) out.push(`outside: ${e.tagName}.${String(e.className).slice(0, 24)} ${Math.round(r.left)}..${Math.round(r.right)}`);
    if ((cs.overflowX === "hidden" || cs.overflowX === "clip") && e.scrollWidth > e.clientWidth + 2 && e.textContent.trim() && cs.textOverflow !== "ellipsis") out.push(`cut off: ${e.tagName}.${String(e.className).slice(0, 24)} +${e.scrollWidth - e.clientWidth}`);
  }
  return [...new Set(out)].slice(0, 4);
});
(async () => {
  const b = await chromium.launch();
  for (const w of WIDTHS) for (const t of TEXTS) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage(); await p.route(/ytimg|youtube/, (r) => r.abort());
    await p.addInitScript((pct) => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = pct + "%"; }); }, t);
    await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await sleep(2600);
    const mark = async (state) => { states++; const f = await measure(p); if (f.length) finds.push(`${w}@${t}% ${state}: ${f.join("; ")}`); };
    await mark("open Dubai");
    const tog = p.locator("[data-map-summary-toggle]"); if (await tog.count() && await tog.isVisible()) { await tog.click(); await sleep(200); await mark("summary expanded"); await tog.click(); }
    const zero = await p.evaluate(() => [...document.querySelectorAll(".pm-cols .pm-li")].find((e) => !e.querySelector(".pm-n"))?.getAttribute("data-place"));
    if (zero) { await p.locator(`.pm-cols .pm-li[data-place="${zero}"]`).click(); await sleep(500); await mark("zero projects"); }
    await p.locator('.pm-offices .pm-li[data-place="dubai"]').click(); await sleep(300);
    await p.locator("[data-map-close]").first().click(); await sleep(600); await mark("closed");
    await p.locator('[data-map-view="gulf"]').click(); await sleep(500); await p.locator('.pm-offices .pm-li[data-place="dubai"]').click(); await sleep(500); await mark("Gulf view, Dubai");
    await ctx.close();
  }
  await b.close();
  console.log(`${states} map states measured, ${finds.length} with a finding`); console.log(finds.join("\n"));
  process.exit(finds.length ? 1 : 0);
})();
