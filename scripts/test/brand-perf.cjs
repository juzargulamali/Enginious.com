// Before/after performance and font-loading comparison (unchanged main on :3301, this branch on :3300), same local content, same machine.
// Cold cache per run, desktop and a phone profile (4x CPU slowdown + 1.6 Mbps), median of N runs, requests outside the app are aborted for both builds.
// Reports font requests and bytes, JS and CSS bytes (encoded), total bytes, FCP, LCP, CLS, and whether text was ever invisible.
//   RUNS=5 OUT=file.md node scripts/test/brand-perf.cjs      Local stand-in numbers for a before/after comparison only, not field performance.
const { chromium } = require("playwright"); const fs = require("fs");
const B = process.env.BEFORE || "http://localhost:3301", A = process.env.AFTER || "http://localhost:3300", RUNS = Number(process.env.RUNS || 5);
const PAGES = (process.env.PAGES || "/,/technologies,/work,/company,/contact,/europe").split(","); const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const PROFILES = { desktop: { vp: { width: 1440, height: 900 }, cpu: 1, net: null }, phone: { vp: { width: 390, height: 844 }, cpu: 4, net: { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 } } };
async function run(b, base, route, prof) {
  const ctx = await b.newContext({ viewport: prof.vp, deviceScaleFactor: 1 }); const p = await ctx.newPage(); const base0 = new URL(base).origin;
  await ctx.route((u) => u.origin !== base0 && u.protocol.startsWith("http"), (r) => r.abort());
  const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (prof.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu }); if (prof.net) await cdp.send("Network.emulateNetworkConditions", prof.net);
  await p.addInitScript(() => { window.__m = { cls: 0, lcp: 0, fcp: 0, invisible: false }; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) __m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") __m.fcp = e.startTime; }).observe({ type: "paint", buffered: true });
    // sample: is the heading ever laid out but not painted in a usable font? (font-display: swap means never invisible; this checks the heading has size and is visible every 50 ms)
    const t = setInterval(() => { const h = document.querySelector("h1"); if (h) { const s = getComputedStyle(h), r = h.getBoundingClientRect(); if (s.visibility === "hidden" || Number(s.opacity) === 0 || r.height === 0) __m.invisible = true; } }, 50); setTimeout(() => clearInterval(t), 6000); });
  await p.goto(base + route, { waitUntil: "load" }); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => { const res = performance.getEntriesByType("resource"); const nav = performance.getEntriesByType("navigation")[0]; const sum = (f) => res.filter(f).reduce((a, e) => a + (e.encodedBodySize || 0), 0); const isFont = (e) => /\.(woff2?|ttf|otf)(\?|$)/.test(e.name) || e.initiatorType === "css" && /font/.test(e.name);
    return { fontReq: res.filter(isFont).length, fontBytes: sum(isFont), js: sum((e) => /\.js(\?|$)/.test(e.name)), css: sum((e) => /\.css(\?|$)/.test(e.name)), html: nav.encodedBodySize, total: sum(() => true) + nav.encodedBodySize, reqs: res.length + 1, fcp: __m.fcp, lcp: __m.lcp, cls: __m.cls, invisible: __m.invisible, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd }; });
  await ctx.close(); return r;
}
(async () => {
  const b = await chromium.launch(); const out = ["# Before / after performance and font loading", "", `Unchanged main (before, :3301) against this branch (after, :3300). Same machine, same local fixture content, cold cache, median of ${RUNS} runs (a warm-up run is discarded). Requests to hosts outside the app (video thumbnails) are aborted for both. Encoded (transferred) bytes. Local stand-in, not field performance. Phone profile: 390 px, 4x CPU slowdown, 1.6 Mbps, 150 ms latency.`, ""]; const json = [];
  for (const [pn, prof] of Object.entries(PROFILES)) {
    out.push(`## ${pn}`, "", "| Page | Font requests | Font KB | JS KB | CSS KB | HTML KB | Total KB | FCP ms | LCP ms | CLS | Heading ever invisible |", "|---|---|---|---|---|---|---|---|---|---|---|");
    for (const route of PAGES) {
      const res = {}; for (const [label, base] of [["before", B], ["after", A]]) { await run(b, base, route, prof); const rs = []; for (let i = 0; i < RUNS; i++) rs.push(await run(b, base, route, prof)); res[label] = Object.fromEntries(Object.keys(rs[0]).map((k) => [k, typeof rs[0][k] === "boolean" ? rs.some((r) => r[k]) : med(rs.map((r) => r[k]))])); }
      const kb = (x) => (x / 1024).toFixed(1), d = (a, c, f = (x) => x.toFixed(0)) => `${f(a)} to ${f(c)}`;
      out.push(`| ${route} | ${d(res.before.fontReq, res.after.fontReq)} | ${d(res.before.fontBytes, res.after.fontBytes, kb)} | ${d(res.before.js, res.after.js, kb)} | ${d(res.before.css, res.after.css, kb)} | ${d(res.before.html, res.after.html, kb)} | ${d(res.before.total, res.after.total, kb)} | ${d(res.before.fcp, res.after.fcp)} | ${d(res.before.lcp, res.after.lcp)} | ${res.before.cls.toFixed(3)} to ${res.after.cls.toFixed(3)} | ${res.before.invisible ? "yes" : "no"} / ${res.after.invisible ? "yes" : "no"} |`); json.push({ profile: pn, route, ...res });
    } out.push("");
  }
  await b.close(); const md = out.join("\n") + "\n"; fs.writeFileSync(process.env.OUT || "/tmp/brand-perf.md", md); fs.writeFileSync((process.env.OUT || "/tmp/brand-perf.md").replace(/\.md$/, ".json"), JSON.stringify(json, null, 1)); console.log(md);
})().catch((e) => { console.error(e); process.exit(1); });
