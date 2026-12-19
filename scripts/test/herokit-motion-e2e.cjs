// Reduced motion over the three changed areas (LOCAL stand-in). With prefers-reduced-motion: reduce nothing in the map, the Solutions hero and strip,
// or the Company hero may be animating or transitioning, and the end state must be fully drawn straight away. Normal motion is checked for contrast.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300";
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, detail = "") => { if (c) pass++; else { fail++; failures.push(name + (detail ? " :: " + detail : "")); } console.log(`${c ? "PASS" : "FAIL"}  ${name}${!c && detail ? "  [" + detail + "]" : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = (p, scope) => p.evaluate((sel) => document.getAnimations().filter((a) => { const t = a.effect?.target; return t && t.closest && t.closest(sel) && a.playState === "running"; }).map((a) => `${a.constructor.name}:${a.animationName || a.transitionProperty || "?"}:${(a.effect.target.className?.baseVal ?? a.effect.target.className ?? "").toString().slice(0, 24)}${a.effect.pseudoElement || ""}`), scope);
(async () => {
  const b = await chromium.launch();
  for (const [reduced, label] of [[true, "reduced"], [false, "normal"]]) for (const w of [1440, 390]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" }); const p = await ctx.newPage();
    // Global presence
    await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await p.locator(".pm-frame").scrollIntoViewIfNeeded(); await sleep(reduced ? 300 : 3500);
    const net = await p.evaluate(() => { const ps = [...document.querySelectorAll(".pm-net path")]; return { n: ps.length, shown: ps.filter((e) => { const s = getComputedStyle(e); return parseFloat(s.opacity) === 1 && parseFloat(s.strokeDashoffset) === 0; }).length, stage: document.querySelector(".pm").dataset.stage }; });
    const r1 = await running(p, ".pm");
    if (reduced) {
      ok(net.n > 0 && net.shown === net.n && net.stage === "2", `${label} ${w}: map is fully drawn at once (${net.shown}/${net.n} lines, stage ${net.stage})`);
      ok(r1.length === 0, `${label} ${w}: nothing in the map is animating`, r1.join(", "));
    } else ok(r1.length > 0 || net.n > 0, `${label} ${w}: normal motion still draws the map (${net.shown}/${net.n})`);
    await p.locator(".pm-offices .pm-li >> nth=1").click(); await sleep(500);
    if (reduced) ok((await running(p, ".pm")).length === 0, `${label} ${w}: picking a place animates nothing`, (await running(p, ".pm")).join(", "));
    // Solutions
    await p.goto(BASE + "/solutions", { waitUntil: "load" }); await sleep(reduced ? 300 : 1500);
    await p.locator('.sx-mk[data-k="events"]').hover().catch(() => {}); await sleep(100);
    if (reduced) { const r = await running(p, ".sx-hero, .sx-strip"); ok(r.length === 0, `${label} ${w}: Solutions hero and strip are still`, r.join(", ")); const tr = await p.evaluate(() => getComputedStyle(document.querySelector(".sx-mk .n")).transitionDuration); ok(parseFloat(tr) <= 0.001, `${label} ${w}: marker transition is off (${tr}; the site-wide reduced-motion reset uses 1 microsecond)`); }
    // Company
    await p.goto(BASE + "/company", { waitUntil: "load" }); await sleep(reduced ? 300 : 2200);
    const cr = await running(p, ".co-hero");
    if (reduced) { ok(cr.length === 0, `${label} ${w}: Company hero is still`, cr.join(", ")); const lead = await p.evaluate(() => { const l = [...document.querySelectorAll(".cx-leaders path")]; return { n: l.length, drawn: l.filter((e) => parseFloat(getComputedStyle(e).strokeDashoffset) === 0 || getComputedStyle(e).strokeDasharray === "none").length }; }); ok(lead.n === 0 || lead.drawn === lead.n, `${label} ${w}: leader lines are fully drawn (${lead.drawn}/${lead.n})`); }
    await ctx.close();
  }
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log(failures.map((f) => " - " + f).join("\n")); process.exit(1); }
})();
