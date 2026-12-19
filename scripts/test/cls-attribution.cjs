// Layout-shift attribution for one route under the controlled phone profile of brand-perf.cjs (390x844, 4x CPU, 1.6 Mbps, cold cache,
// requests outside the app aborted). Lists every layout shift with the elements that moved and their before/after boxes.
//   BASE=http://localhost:3300 ROUTE=/europe RUNS=3 node scripts/test/cls-attribution.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300", ROUTE = process.env.ROUTE || "/europe", RUNS = Number(process.env.RUNS || 3);
const W = Number(process.env.WIDTH || 390);
(async () => {
  const b = await chromium.launch(); const totals = [];
  for (let i = 0; i < RUNS; i++) {
    const ctx = await b.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: 1 }); const p = await ctx.newPage(); const o = new URL(BASE).origin;
    await ctx.route((u) => u.origin !== o && u.protocol.startsWith("http"), (r) => r.abort());
    const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 }); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await p.addInitScript(() => { window.__ls = []; const d = (n) => !n ? null : (n.nodeType === 1 ? n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + (typeof n.className === "string" && n.className ? "." + n.className.trim().split(/\s+/).slice(0, 3).join(".") : "") + (n.tagName === "IMG" ? `[src=${(n.currentSrc || n.src || "").split("/").slice(-1)[0].slice(0, 50)} attr=${n.getAttribute("width")}x${n.getAttribute("height")} nat=${n.naturalWidth}x${n.naturalHeight} loading=${n.loading}]` : "") : "#text");
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __ls.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), s: e.sources.map((s) => ({ n: d(s.node), prev: [s.previousRect.x, s.previousRect.y, s.previousRect.width, s.previousRect.height].map(Math.round), cur: [s.currentRect.x, s.currentRect.y, s.currentRect.width, s.currentRect.height].map(Math.round) })) }); }).observe({ type: "layout-shift", buffered: true }); });
    await p.goto(BASE + ROUTE, { waitUntil: "load" }); await p.waitForTimeout(3000);
    const ls = await p.evaluate(() => window.__ls); const cls = ls.reduce((a, e) => a + e.v, 0); totals.push(cls);
    if (i === 0 || process.env.ALL) { console.log(`run ${i + 1}: CLS ${cls.toFixed(4)}, ${ls.length} shifts`); for (const e of ls) { console.log(`  t=${e.t}ms value=${e.v}`); for (const s of e.s) console.log(`    ${s.n}  ${JSON.stringify(s.prev)} -> ${JSON.stringify(s.cur)}`); } }
    await ctx.close();
  }
  const s = [...totals].sort((a, c) => a - c); console.log(`CLS per run: ${totals.map((x) => x.toFixed(4)).join(", ")}; median ${s[Math.floor(s.length / 2)].toFixed(4)}`);
  await b.close();
})();
