// Evidence screenshots of the areas the responsive pass corrected (local fixtures only). One picture per area, viewport and text size.
//   OUT=dir LABEL=before|after node scripts/test/responsive-shots.cjs
const { chromium } = require("playwright"); const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:3300", OUT = process.env.OUT || "/tmp/responsive-shots", LABEL = process.env.LABEL || "run";
const AREAS = [
  ["company-leadership", "/company", "section:has(a[href='/company/team']) , .co-lead"], ["company-process", "/company", ".co-life"],
  ["home-capabilities", "/", ".cap-grid"], ["home-regions-strip", "/", "nav.rs"], ["home-leadership", "/", ".tg-profile"], ["home-testimonial", "/", ".tm-frame"], ["home-final", "/", ".final-box"], ["home-film", "/", ".film"], ["home-clients", "/", ".cl"],
  ["contact-form", "/contact", ".ct-main"], ["contact-heading", "/contact", "main h1"], ["uae-hero", "/uae", ".rg-hero-in"], ["europe-hero", "/europe", ".rg-hero-in"], ["region-services", "/uae", ".rg-serv"],
  ["technologies-heading", "/technologies", "main h1"], ["technologies-showroom-bar", "/technologies", ".show-bottom"], ["demo-tri-helix", "/technologies/tri-helix", ".demo"], ["demo-sliding-screen", "/technologies/sliding-screen", ".demo"],
  ["team-card", "/company/team", ".tg-face"], ["work-long-title", "/work/gitex", "main h1"], ["article-long", "/insights/fixture-long-article", "main h1"], ["role-long", "/careers/fixture-long-role", "main h1"],
];
const STATES = (process.env.STATES || "1440:100,390:100,390:150,390:200,320:150,320:200").split(",").map((s) => s.split(":").map(Number));
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(); const jobs = []; const missing = [];
  for (const [w, t] of STATES) { const byRoute = {}; for (const a of AREAS) (byRoute[a[1]] ||= []).push(a); for (const [route, list] of Object.entries(byRoute)) jobs.push({ w, t, route, list }); }
  const worker = async () => { for (;;) { const j = jobs.shift(); if (!j) return;
    const ctx = await b.newContext({ viewport: { width: j.w, height: j.w < 500 ? 780 : 900 }, deviceScaleFactor: j.w < 500 ? 2 : 1 }); const p = await ctx.newPage();
    if (j.t !== 100) await p.addInitScript((z) => { const put = () => { const s = document.createElement("style"); s.textContent = `html { font-size: ${z}% !important; }`; (document.head || document.documentElement).appendChild(s); }; if (document.head) put(); else document.addEventListener("DOMContentLoaded", put); }, j.t);
    await p.goto(BASE + j.route, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(500);
    const H = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y <= H; y += 600) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(60); }
    for (const [name, , sel] of j.list) { const el = p.locator(sel).first(); if (!(await el.count())) { missing.push(`${name} ${j.w}@${j.t}`); continue; }
      await el.scrollIntoViewIfNeeded().catch(() => {}); await p.waitForTimeout(500);
      const box = await el.boundingBox(); if (!box) { missing.push(`${name} ${j.w}@${j.t}`); continue; }
      // the picture is the viewport-wide band around the area, so anything pushed past the screen edge is visibly cut
      const y = Math.max(0, box.y + (await p.evaluate(() => scrollY)) - 8); await p.screenshot({ path: `${OUT}/${name}--w${j.w}-text${j.t}--${LABEL}.png`, fullPage: true, clip: { x: 0, y, width: j.w, height: Math.min(box.height + 16, 2400) } }).catch((e) => missing.push(`${name} ${j.w}@${j.t} ${String(e.message).slice(0, 60)}`)); }
    await ctx.close(); } };
  await Promise.all(Array.from({ length: 3 }, worker)); await b.close();
  console.log(`${LABEL}: ${fs.readdirSync(OUT).filter((f) => f.endsWith(`--${LABEL}.png`)).length} screenshots` + (missing.length ? `; not found: ${missing.join(", ")}` : ""));
})().catch((e) => { console.error(e); process.exit(1); });
