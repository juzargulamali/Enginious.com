// FCP/LCP distribution for one route under the controlled phone profile (390x844, 4x CPU, 1.6 Mbps, cold cache), builds interleaved so drift
// hits both equally. BEFORE=http://localhost:3301 AFTER=http://localhost:3300 ROUTE=/europe RUNS=15 node scripts/test/fcp-distribution.cjs
const { chromium } = require("playwright");
const B = process.env.BEFORE || "http://localhost:3301", A = process.env.AFTER || "http://localhost:3300", ROUTE = process.env.ROUTE || "/europe", RUNS = Number(process.env.RUNS || 15);
const stat = (a) => { const s = [...a].sort((x, y) => x - y); return `median ${s[Math.floor(s.length / 2)].toFixed(0)}  min ${s[0].toFixed(0)}  max ${s[s.length - 1].toFixed(0)}  mean ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(0)}`; };
(async () => {
  const b = await chromium.launch(); const r = { before: { fcp: [], lcp: [] }, after: { fcp: [], lcp: [] } };
  const one = async (base) => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const o = new URL(base).origin; await ctx.route((u) => u.origin !== o && u.protocol.startsWith("http"), (x) => x.abort());
    const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 }); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await p.addInitScript(() => { window.__m = { fcp: 0, lcp: 0 }; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") __m.fcp = e.startTime; }).observe({ type: "paint", buffered: true }); new PerformanceObserver((l) => { for (const e of l.getEntries()) __m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true }); });
    await p.goto(base + ROUTE, { waitUntil: "load" }); await p.waitForTimeout(2500); const m = await p.evaluate(() => window.__m); await ctx.close(); return m; };
  await one(B); await one(A);
  for (let i = 0; i < RUNS; i++) for (const [k, base] of [["before", B], ["after", A]]) { const m = await one(base); r[k].fcp.push(m.fcp); r[k].lcp.push(m.lcp); }
  for (const k of ["before", "after"]) { console.log(`${ROUTE} phone ${k}:`); console.log("  FCP " + stat(r[k].fcp)); console.log("  LCP " + stat(r[k].lcp)); console.log("  FCP runs: " + r[k].fcp.map((x) => x.toFixed(0)).join(" ")); }
  await b.close();
})();
