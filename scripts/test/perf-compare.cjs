// Phase 6 comparison. usage: node scripts/test/perf-compare.cjs <out.json> [runs]   (app on :3300, fixtures from seed-rich.cjs; run once per build)
// Same local database and fixtures, same viewport, same CPU throttle (4x on mobile), same script for both builds.
// Local lab numbers from headless Chromium on a shared container: not field Core Web Vitals, not real devices.
const { chromium } = require("playwright");
const BASE = "http://localhost:3300", OUT = process.argv[2], RUNS = Number(process.argv[3] || 3);
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const init = () => { window.__lcp = 0; window.__cls = 0; window.__ev = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__ev.push(e.duration); }).observe({ type: "event", buffered: true, durationThreshold: 16 }); };
(async () => {
  const b = await chromium.launch(); const res = {};
  const sm = await (await fetch(BASE + "/work")).text();
  const slug = (sm.match(/href="\/work\/([a-z0-9-]+)"/) || [])[1];
  const SCEN = [["home", "/", ".bm-btn"], ["listing", "/work", "[data-filter] button, .chip"], ["case-study", "/work/" + slug, "a.btn, .btn"], ["region", "/uae", "summary, .faq summary"], ["enquiry", "/contact", ".ct-form .chip"]];
  for (const [vw, vh, tag, mobile] of [[390, 844, "mobile", true], [1440, 900, "desktop", false]]) {
    for (const [name, path, sel] of SCEN) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) {
        const c = await b.newContext({ viewport: { width: vw, height: vh }, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
        const p = await c.newPage(); const cdp = await c.newCDPSession(p);
        if (mobile) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await p.addInitScript(init);
        const r = await p.goto(BASE + path, { waitUntil: "load" }); await p.waitForTimeout(1200);
        await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } });
        await p.waitForTimeout(300);
        let inter = null; const t = p.locator(sel).first();
        if (await t.count()) { await t.scrollIntoViewIfNeeded().catch(() => {}); await p.waitForTimeout(300); await p.evaluate(() => { window.__ev = []; });
          await (mobile ? t.tap({ timeout: 3000, trial: false }) : t.click({ timeout: 3000 })).catch(() => {}); await p.waitForTimeout(600);
          inter = await p.evaluate(() => (window.__ev.length ? Math.max(...window.__ev) : null)); }
        const m = await p.evaluate(() => ({ lcp: window.__lcp, cls: window.__cls, bytes: performance.getEntriesByType("resource").reduce((s, e) => s + (e.transferSize || 0), 0), js: performance.getEntriesByType("resource").filter((e) => /\.js/.test(e.name)).reduce((s, e) => s + (e.transferSize || 0), 0) }));
        runs.push({ ...m, inter, status: r.status() }); await c.close();
      }
      const iv = runs.map((r) => r.inter).filter((x) => x != null);
      res[`${name}-${tag}`] = { path, status: runs[0].status, lcpMs: Math.round(med(runs.map((r) => r.lcp))), cls: +med(runs.map((r) => r.cls)).toFixed(3), interactionMs: iv.length ? Math.round(med(iv)) : null, jsKB: Math.round(med(runs.map((r) => r.js)) / 1024), totalKB: Math.round(med(runs.map((r) => r.bytes)) / 1024) };
      console.log(name, tag, JSON.stringify(res[`${name}-${tag}`]));
    }
  }
  require("fs").writeFileSync(OUT, JSON.stringify(res, null, 1)); await b.close();
})();
