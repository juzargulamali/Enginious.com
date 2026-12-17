// Layout snapshot at NORMAL text size, used to show that a responsive correction did not move anything at ordinary sizes.
// Records the layout box (offset position and size, so animations and transforms do not matter) of every element on each route at
// each width, and compares two snapshots.
//   record:   OUT=dir LABEL=before node scripts/test/responsive-geometry.cjs
//   compare:  node scripts/test/responsive-geometry.cjs compare dir/before-geometry.json dir/after-geometry.json
const fs = require("fs");
if (process.argv[2] === "compare") {
  const a = JSON.parse(fs.readFileSync(process.argv[3])), b = JSON.parse(fs.readFileSync(process.argv[4])); let same = 0, diff = 0; const lines = [];
  for (const k of Object.keys(a)) {
    if (!b[k]) { lines.push(`${k}: missing in the second snapshot`); diff++; continue; }
    const A = a[k], B = b[k]; const changed = [];
    const n = Math.max(A.length, B.length); for (let i = 0; i < n && changed.length < 6; i++) if (A[i] !== B[i]) changed.push(`${A[i] || "(none)"}  ->  ${B[i] || "(none)"}`);
    if (changed.length) { diff++; lines.push(`${k}: ${A.length} vs ${B.length} boxes; first differences:\n    ` + changed.join("\n    ")); } else same++;
  }
  console.log(`geometry: ${same} page states identical, ${diff} different`); if (lines.length) console.log(lines.join("\n")); process.exit(0);
}
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300", OUT = process.env.OUT || "/tmp/responsive", LABEL = process.env.LABEL || "run";
const ROUTES = (process.env.ROUTES || "/,/technologies,/technologies/tri-helix,/technologies/sliding-screen,/work,/work/gitex,/work/f1-etihad,/work/cop30,/solutions,/company,/company/team,/uae,/saudi-arabia,/europe,/insights,/insights/fixture-long-article,/contact,/project-brief,/experience-finder,/inside-the-build,/careers,/careers/fixture-long-role,/privacy,/fixture-no-such-page").split(",");
const WIDTHS = (process.env.WIDTHS || "1920,1440,1280,1024,768,390,320").split(",").map(Number);
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(); const out = {}; const jobs = [];
  for (const r of ROUTES) for (const w of WIDTHS) jobs.push([r, w]);
  const worker = async () => { for (;;) { const j = jobs.shift(); if (!j) return; const [route, w] = j;
    const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 780 : 900 }, reducedMotion: "reduce" }); const p = await ctx.newPage();
    await p.goto(BASE + route, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(900);
    out[`${route} @${w}`] = await p.evaluate(() => { const rows = []; const name = (e) => e.tagName.toLowerCase() + (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).filter((c) => !/^(is-|in$|on$|active|show)/.test(c)).slice(0, 2).join(".") : "");
      for (const e of document.querySelectorAll("header *, main *, footer *")) { if (!(e instanceof HTMLElement) || e.closest("[aria-hidden='true'], canvas, svg, .tg, .cl-nodes, .reel, [data-geometry-skip]")) continue; if (e.offsetWidth === 0 && e.offsetHeight === 0) continue; rows.push(`${name(e)} ${e.offsetLeft},${e.offsetTop} ${e.offsetWidth}x${e.offsetHeight}`); } return rows; });
    await ctx.close(); } };
  await Promise.all(Array.from({ length: 4 }, worker)); await b.close();
  fs.writeFileSync(`${OUT}/${LABEL}-geometry.json`, JSON.stringify(out)); console.log(`${LABEL}: ${Object.keys(out).length} page states recorded`);
})().catch((e) => { console.error(e); process.exit(1); });
