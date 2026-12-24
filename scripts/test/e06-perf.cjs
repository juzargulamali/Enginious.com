// E06 performance comparison: main (BASE_A) vs this branch (BASE_B) on the SAME fixture database. Medians of N runs per page and profile.
// usage: node scripts/test/e06-perf.cjs <baseA> <baseB> <out.json> [runs]
const { chromium } = require("playwright"); const fs = require("fs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
const [A, B, OUT, RUNS = "5"] = process.argv.slice(2);
const PAGES = ["/work/whx", "/work/leap", "/work/arab-health", "/technologies/arc-shift", "/technologies/interactive-wall", "/work", "/technologies"];
const PROFILES = { phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, cpu: 4, net: { latency: 150, down: 1.6e6 / 8, up: 750e3 / 8 } }, desktop: { viewport: { width: 1440, height: 900 }, cpu: 1, net: null } };
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
async function one(b, base, path, prof) {
  const ctx = await b.newContext({ viewport: prof.viewport, isMobile: prof.isMobile, hasTouch: prof.hasTouch }); await routeFixtureMedia(ctx);
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
  if (prof.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu });
  if (prof.net) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: prof.net.latency, downloadThroughput: prof.net.down, uploadThroughput: prof.net.up });
  let req = 0, bytes = 0, js = 0, img = 0; const pend = [];
  p.on("response", (r) => { req++; pend.push(r.body().then((x) => { bytes += x.length; const ct = r.headers()["content-type"] || ""; if (/javascript/.test(ct)) js += x.length; if (/^image\//.test(ct)) img += x.length; }).catch(() => {})); });
  await p.addInitScript(() => { window.__lcp = 0; window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true }); new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
  await p.goto(base + path, { waitUntil: "load" }); await p.waitForTimeout(2500); await p.mouse.wheel(0, 600); await p.waitForTimeout(700);
  await Promise.all(pend);
  const m = await p.evaluate(() => ({ lcp: window.__lcp, cls: window.__cls }));
  await ctx.close(); return { req, kb: bytes / 1024, jsKb: js / 1024, imgKb: img / 1024, lcp: m.lcp, cls: m.cls };
}
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); const out = [];
  for (const [pn, prof] of Object.entries(PROFILES)) for (const path of PAGES) {
    const row = { profile: pn, path };
    for (const [k, base] of [["main", A], ["branch", B]]) {
      const runs = []; for (let i = 0; i < +RUNS; i++) runs.push(await one(b, base, path, prof));
      row[k] = Object.fromEntries(["req", "kb", "jsKb", "imgKb", "lcp", "cls"].map((f) => [f, med(runs.map((r) => r[f]))]));
      row[k].clsMax = Math.max(...runs.map((r) => r.cls));
    }
    out.push(row); console.log(pn, path, JSON.stringify(row.main), JSON.stringify(row.branch));
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); await b.close();
})();
