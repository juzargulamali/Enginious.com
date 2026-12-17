// Page-load comparison of two builds served from the same local content (default: unchanged main on :3301 and this branch on :3300).
// Cold-cache loads in desktop Chromium, animations on, median of N runs per page: time to first byte, DOMContentLoaded, load event, transferred bytes
// of the HTML and of all responses, and request count. Local stand-in numbers for a before/after comparison only, not field performance.
//   BEFORE=http://localhost:3301 AFTER=http://localhost:3300 RUNS=5 OUT=file.md node scripts/test/perf-compare.cjs
const { chromium } = require("playwright"); const fs = require("fs");
const BEFORE = process.env.BEFORE || "http://localhost:3301", AFTER = process.env.AFTER || "http://localhost:3300", RUNS = Number(process.env.RUNS || 5);
const PAGES = (process.env.PAGES || "/,/technologies,/work,/company,/contact,/uae").split(",");
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
(async () => {
  const b = await chromium.launch(); const rows = [];
  for (const page of PAGES) {
    const res = {};
    for (const [label, base] of [["before", BEFORE], ["after", AFTER]]) {
      const m = { ttfb: [], dcl: [], load: [], html: [], bytes: [], reqs: [] };
      for (let i = 0; i < RUNS + 1; i++) {
        const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage(); let bytes = 0, reqs = 0, html = 0;
        p.on("response", async (r) => { try { const len = Number(r.headers()["content-length"] || 0) || (await r.body().catch(() => Buffer.alloc(0))).length; bytes += len; reqs++; if (r.url() === base + page) html = len; } catch {} });
        await p.goto(base + page, { waitUntil: "load" }); await p.waitForTimeout(500);
        const t = await p.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { ttfb: n.responseStart, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd }; });
        if (i > 0) { m.ttfb.push(t.ttfb); m.dcl.push(t.dcl); m.load.push(t.load); m.html.push(html); m.bytes.push(bytes); m.reqs.push(reqs); } // the first run warms the server and is not counted
        await ctx.close();
      }
      res[label] = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, med(v)]));
    }
    rows.push({ page, ...res });
  }
  await b.close();
  const f = (x) => Math.round(x), d = (a, c) => (c - a >= 0 ? "+" : "") + f(c - a);
  const md = ["# Page-load comparison (local stand-in, same content, median of " + RUNS + " runs)", "", "| Page | TTFB ms (before / after) | DOMContentLoaded ms | Load ms | HTML bytes | All bytes | Requests |", "|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.page} | ${f(r.before.ttfb)} / ${f(r.after.ttfb)} (${d(r.before.ttfb, r.after.ttfb)}) | ${f(r.before.dcl)} / ${f(r.after.dcl)} (${d(r.before.dcl, r.after.dcl)}) | ${f(r.before.load)} / ${f(r.after.load)} (${d(r.before.load, r.after.load)}) | ${r.before.html} / ${r.after.html} (${d(r.before.html, r.after.html)}) | ${r.before.bytes} / ${r.after.bytes} (${d(r.before.bytes, r.after.bytes)}) | ${r.before.reqs} / ${r.after.reqs} |`), "",
    "Local timings vary by a few milliseconds between runs; differences of that size are noise. Byte differences are real (a different build). Third-party hosts are blocked in this environment."];
  console.log(md.join("\n")); if (process.env.OUT) fs.writeFileSync(process.env.OUT, md.join("\n") + "\n");
})().catch((e) => { console.error(e); process.exit(1); });
