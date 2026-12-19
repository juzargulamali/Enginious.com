// CLS sweep under the controlled phone profile (4x CPU, 1.6 Mbps, cold cache): every public template at several phone widths, one run each
// (the shift is deterministic: it is the font swap). Prints routes with CLS above THRESHOLD (default 0.02) and the elements that moved.
//   BASE=http://localhost:3300 node scripts/test/cls-sweep.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300", TH = Number(process.env.THRESHOLD || 0.02);
const ROUTES = (process.env.ROUTES || "/,/technologies,/technologies/tri-helix,/work,/work/gitex,/solutions,/company,/company/team,/contact,/europe,/uae,/saudi-arabia,/insights,/careers,/project-brief,/privacy").split(",");
const WIDTHS = (process.env.WIDTHS || "320,360,390,430").split(",").map(Number);
(async () => {
  const b = await chromium.launch(); let worst = 0, over = 0, n = 0;
  for (const route of ROUTES) for (const w of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 } }); const p = await ctx.newPage(); const o = new URL(BASE).origin; await ctx.route((u) => u.origin !== o && u.protocol.startsWith("http"), (r) => r.abort());
    const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 }); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    if (process.env.R800) await p.addInitScript((r) => { const st = document.createElement("style"); st.textContent = `@font-face{font-family:"Montserrat Fallback";font-weight:800;font-style:normal;src:local("Arial Bold"),local("Arial-BoldMT"),local("Liberation Sans Bold"),local("Arimo Bold");size-adjust:${r}%;ascent-override:${96.8 / r * 100}%;descent-override:${25.1 / r * 100}%;line-gap-override:0%}`; document.addEventListener("DOMContentLoaded", () => document.head.appendChild(st)); }, process.env.R800); // R800=111.5: try another weight-800 size-adjust without rebuilding
    await p.addInitScript(() => { window.__ls = []; const d = (n) => !n ? "" : n.nodeType === 1 ? n.tagName.toLowerCase() + (typeof n.className === "string" && n.className ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".") : "") : "#text";
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __ls.push({ v: e.value, s: e.sources.map((s) => d(s.node) + " " + Math.round(s.previousRect.y) + "->" + Math.round(s.currentRect.y)).join("; ") }); }).observe({ type: "layout-shift", buffered: true }); });
    await p.goto(BASE + route, { waitUntil: "load" }); await p.waitForTimeout(2200); const ls = await p.evaluate(() => window.__ls); const cls = ls.reduce((a, e) => a + e.v, 0); n++; worst = Math.max(worst, cls);
    if (cls > TH) { over++; console.log(`${route} @${w}: CLS ${cls.toFixed(4)}  ${ls.map((e) => e.s).join(" | ").slice(0, 220)}`); }
    await ctx.close();
  }
  console.log(`sweep: ${n} page states, ${over} above ${TH}, worst ${worst.toFixed(4)}`); await b.close();
})();
