// Responsive and enlarged-text audit over the public templates, against the LOCAL stand-in (run seed-rich.cjs and responsive-setup.cjs first).
// For every route x viewport x text size it loads the page, scrolls through it, and records content that leaves the viewport sideways,
// text cut off by a clipping box, and whether the document itself scrolls sideways. The page has `body { overflow-x: clip }` as a safety
// net, so a sideways scrollbar alone proves nothing: the check measures the boxes themselves.
//
// What each mode is (they are different things and are reported separately):
//   text    root font size raised with `html { font-size: N% }` before the page's own scripts run. This is what a browser's
//           "font size" setting does for a site sized in rem. It is NOT page zoom and NOT a phone's system text setting.
//   zoom    browser page zoom, reproduced exactly as Chromium applies it: a narrower CSS viewport with a higher device pixel ratio
//           (1280 wide at 200% = 640 CSS px at DPR 2; at 400% = 320 CSS px at DPR 4, the WCAG 1.4.10 reflow case).
//   device  phone widths are viewport emulation in desktop Chromium, not real phones (no real touch keyboard, no OS text scaling).
//   BASE=http://localhost:3300 OUT=dir LABEL=before|after [ROUTES=/a,/b] [WIDTHS=320,390] [TEXT=100,200] [JOBS=4] [EXTRA=1 keeps the landscape and zoom rows when WIDTHS is given] [SHOTS=1]
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:3300", OUT = process.env.OUT || "/tmp/responsive", LABEL = process.env.LABEL || "run";
fs.mkdirSync(OUT, { recursive: true });
const ROUTES = (process.env.ROUTES || "/,/technologies,/technologies/tri-helix,/technologies/sliding-screen,/work,/work/gitex,/work/f1-etihad,/work/cop30,/solutions,/company,/company/team,/uae,/saudi-arabia,/europe,/insights,/insights/fixture-long-article,/contact,/project-brief,/experience-finder,/inside-the-build,/careers,/careers/fixture-long-role,/privacy,/fixture-no-such-page").split(",");
const PORTRAIT = (process.env.WIDTHS || "320,360,375,390,414,430,768,820,1024,1280,1440,1536,1920").split(",").map(Number).map((w) => ({ name: String(w), w, h: w < 500 ? 780 : w < 1100 ? 1024 : 900, dpr: 1, mode: "device" }));
const EXTRA = process.env.WIDTHS && !process.env.EXTRA ? [] : [
  { name: "667x375-landscape", w: 667, h: 375, dpr: 1, mode: "device" }, { name: "844x390-landscape", w: 844, h: 390, dpr: 1, mode: "device" }, { name: "1024x768-landscape", w: 1024, h: 768, dpr: 1, mode: "device" },
  { name: "zoom200-of-1280", w: 640, h: 360, dpr: 2, mode: "zoom" }, { name: "zoom400-of-1280", w: 320, h: 256, dpr: 4, mode: "zoom" },
];
const TEXT = (process.env.TEXT || "100,125,150,200").split(",").map(Number);
const JOBS = Number(process.env.JOBS || 4);

const measure = () => {
  const vw = document.documentElement.clientWidth, out = { side: [], clip: [], cut: [] };
  const CONTENT = new Set(["IMG", "VIDEO", "IFRAME", "INPUT", "SELECT", "TEXTAREA", "BUTTON", "A", "CANVAS"]);
  const ownText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
  const name = (e) => { const c = typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : ""; return e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + c; };
  const path = (e) => { const a = []; for (let n = e, i = 0; n && n !== document.body && i < 3; n = n.parentElement, i++) a.unshift(name(n)); return a.join(" > "); };
  const seen = new Set();
  for (const e of document.body.querySelectorAll("*")) {
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(e); if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
    if (e.closest("[aria-hidden='true'], [inert], [hidden], .skip-link")) continue;
    const text = ownText(e), content = text || CONTENT.has(e.tagName);
    // nearest box that clips or scrolls sideways (the body's safety net does not count)
    let clipper = null, scroller = false, hiddenUp = false;
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (Number(s.opacity) === 0 || s.visibility === "hidden") { hiddenUp = true; break; } const ox = s.overflowX; if (ox === "auto" || ox === "scroll") { scroller = true; break; } if (ox === "hidden" || ox === "clip") { clipper = n; break; } }
    if (hiddenUp || scroller) continue;
    const add = (k, o) => { const key = k + o.el; if (seen.has(key)) return; seen.add(key); out[k].push(o); };
    if (content) {
      if (clipper) { const c = clipper.getBoundingClientRect(); const fixedTrack = cs.position === "absolute" || cs.position === "fixed"; if (text && !fixedTrack && (r.right > c.right + 2 || r.left < c.left - 2) && c.right <= vw + 1) add("clip", { el: path(e), by: Math.round(Math.max(r.right - c.right, c.left - r.left)), t: e.textContent.trim().slice(0, 40) }); }
      else if (r.right > vw + 1 || r.left < -1) { const p = e.parentElement.getBoundingClientRect(); if (!(text === false && cs.position === "fixed")) add("side", { el: path(e), by: Math.round(Math.max(r.right - vw, -r.left)), outer: !(p.right > vw + 1 || p.left < -1), t: e.textContent.trim().slice(0, 40) }); }
    }
    // text cut off inside its own box (no ellipsis, no line clamp): content lost at larger text
    if (text && (cs.overflowX === "hidden" || cs.overflowX === "clip" || cs.overflowY === "hidden" || cs.overflowY === "clip") && cs.textOverflow !== "ellipsis" && cs.webkitLineClamp === "none") {
      if (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 3) add("cut", { el: path(e), by: Math.max(e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight), t: e.textContent.trim().slice(0, 40) });
    }
  }
  return { ...out, scrolls: document.documentElement.scrollWidth > vw + 1, vw };
};

(async () => {
  const b = await chromium.launch(); const jobs = [];
  for (const route of ROUTES) for (const vp of [...PORTRAIT, ...EXTRA]) for (const text of TEXT) { if (vp.mode === "zoom" && text !== 100) continue; jobs.push({ route, vp, text }); }
  const rows = []; let done = 0;
  const worker = async () => {
    for (;;) { const j = jobs.shift(); if (!j) return;
      const ctx = await b.newContext({ viewport: { width: j.vp.w, height: j.vp.h }, deviceScaleFactor: process.env.SHOTS ? j.vp.dpr : 1 }); const p = await ctx.newPage();
      // anything outside the app under test (video thumbnails, embeds) fails at once instead of waiting on the build session's blocked network; both builds are measured the same way
      if (process.env.BLOCK_EXTERNAL) await ctx.route((u) => !u.href.startsWith(BASE) && u.protocol.startsWith("http"), (r) => r.abort());
      if (j.text !== 100) await p.addInitScript((z) => { const put = () => { const s = document.createElement("style"); s.textContent = `html { font-size: ${z}% !important; }`; (document.head || document.documentElement).appendChild(s); }; if (document.head) put(); else document.addEventListener("DOMContentLoaded", put); }, j.text);
      const row = { route: j.route, viewport: j.vp.name, mode: j.vp.mode, text: j.text, side: [], clip: [], cut: [], scrolls: false };
      try {
        const res = await p.goto(BASE + j.route, { waitUntil: "load", timeout: 45000 }); row.status = res.status(); await p.waitForTimeout(350);
        const merge = (m) => { row.scrolls ||= m.scrolls; for (const k of ["side", "clip", "cut"]) for (const o of m[k]) if (!row[k].some((x) => x.el === o.el)) row[k].push(o); };
        const H = await p.evaluate(() => document.documentElement.scrollHeight); const steps = Math.min(30, Math.ceil(H / j.vp.h));
        const sweep = j.route === "/" || j.route === "/inside-the-build";
        for (let i = 0; i <= steps; i++) { await p.evaluate((y) => window.scrollTo(0, y), i * j.vp.h); await p.waitForTimeout(sweep ? 110 : 35); if (sweep) merge(await p.evaluate(measure)); }
        await p.waitForTimeout(150); merge(await p.evaluate(measure));
        if (process.env.SHOTS) { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150); await p.screenshot({ path: `${OUT}/${LABEL}${j.route.replace(/\//g, "_") || "_home"}-${j.vp.name}-t${j.text}.png`, fullPage: true }).catch(() => {}); }
      } catch (e) { row.error = String(e.message).split("\n")[0]; }
      rows.push(row); await ctx.close(); if (++done % 100 === 0) console.log(`  ${done} states measured`);
    }
  };
  await Promise.all(Array.from({ length: JOBS }, worker)); await b.close();
  rows.sort((a, c) => a.route.localeCompare(c.route) || a.viewport.localeCompare(c.viewport, undefined, { numeric: true }) || a.text - c.text);
  fs.writeFileSync(`${OUT}/${LABEL}-responsive.json`, JSON.stringify(rows, null, 1));
  const bad = rows.filter((r) => r.error || r.scrolls || r.side.length || r.clip.length || r.cut.length);
  const md = [`# Responsive audit (${LABEL})`, "", `${rows.length} page states (${ROUTES.length} routes). Local fixtures only. Text sizes are root-font simulation; zoom rows reproduce browser zoom; phone widths are emulation.`, "",
    `States with a finding: ${bad.length}. Sideways content: ${rows.filter((r) => r.side.length).length}. Clipped text: ${rows.filter((r) => r.clip.length).length}. Cut-off text: ${rows.filter((r) => r.cut.length).length}. Document scrolls sideways: ${rows.filter((r) => r.scrolls).length}. Errors: ${rows.filter((r) => r.error).length}.`, "",
    "| Route | Viewport | Mode | Text | Sideways | Clipped | Cut off | Examples |", "|---|---|---|---|---|---|---|---|",
    ...bad.map((r) => `| ${r.route} | ${r.viewport} | ${r.mode} | ${r.text}% | ${r.side.length} | ${r.clip.length} | ${r.cut.length} | ${r.error || [...r.side.filter((x) => x.outer).slice(0, 2), ...r.clip.slice(0, 1), ...r.cut.slice(0, 1)].map((x) => "`" + x.el + "` +" + x.by + "px").join("; ")} |`)];
  fs.writeFileSync(`${OUT}/${LABEL}-responsive.md`, md.join("\n") + "\n");
  // the distinct offending elements, most frequent first
  const tally = {}; for (const r of rows) for (const k of ["side", "clip", "cut"]) for (const o of r[k]) { if (k === "side" && !o.outer) continue; const key = `${k} ${r.route} ${o.el}`; (tally[key] ||= { n: 0, max: 0, t: o.t, where: [] }); tally[key].n++; tally[key].max = Math.max(tally[key].max, o.by); if (tally[key].where.length < 4) tally[key].where.push(`${r.viewport}@${r.text}`); }
  fs.writeFileSync(`${OUT}/${LABEL}-responsive-elements.txt`, Object.entries(tally).sort((a, c) => c[1].n - a[1].n).map(([k, v]) => `${String(v.n).padStart(4)}x  +${v.max}px  ${k}  [${v.where.join(", ")}]  "${v.t}"`).join("\n") + "\n");
  console.log(`${LABEL}: ${rows.length} states, ${bad.length} with a finding (sideways ${rows.filter((r) => r.side.length).length}, clipped ${rows.filter((r) => r.clip.length).length}, cut off ${rows.filter((r) => r.cut.length).length}, errors ${rows.filter((r) => r.error).length})`);
  if (process.env.STRICT) process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
