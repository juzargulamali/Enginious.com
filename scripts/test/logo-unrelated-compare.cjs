// Confirms that homepage sections other than the client showcase are pixel-identical between unchanged main (:3301) and this branch (:3300),
// on the same local content. Usage: BEFORE=... AFTER=... OUT=dir node scripts/test/logo-unrelated-compare.cjs
const { chromium } = require("playwright"); const sharp = require("sharp"); const fs = require("fs");
const BEFORE = process.env.BEFORE || "http://localhost:3301", AFTER = process.env.AFTER || "http://localhost:3300", OUT = process.env.OUT || "/tmp/unrelated";
fs.mkdirSync(OUT, { recursive: true });
const shots = async (b, base, w) => {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: "reduce" }); const p = await ctx.newPage();
  await p.goto(base + "/", { waitUntil: "load" }); await p.waitForSelector(".cl-node"); await p.waitForTimeout(1500);
  await p.addStyleTag({ content: "*{animation:none!important;transition:none!important} video,canvas{visibility:hidden!important}" });
  const ids = await p.evaluate(() => [...document.querySelectorAll("main > section[id], main section[id]")].map((s) => s.id).filter((i, k, a) => a.indexOf(i) === k && i !== "clients"));
  const out = {};
  for (const id of ids) { const el = p.locator("#" + id).first(); try { await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(250); out[id] = await el.screenshot(); } catch { /* skip */ } }
  await ctx.close(); return out;
};
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); const rows = [];
  for (const w of [1440, 390]) {
    const A = await shots(b, BEFORE, w), B = await shots(b, AFTER, w);
    for (const id of Object.keys(A)) {
      if (!B[id]) { rows.push({ w, id, result: "missing after" }); continue; }
      const ma = await sharp(A[id]).metadata(), mb = await sharp(B[id]).metadata();
      if (ma.width !== mb.width || ma.height !== mb.height) { rows.push({ w, id, result: `size differs ${ma.width}x${ma.height} vs ${mb.width}x${mb.height}` }); continue; }
      const ra = await sharp(A[id]).ensureAlpha().raw().toBuffer(), rb = await sharp(B[id]).ensureAlpha().raw().toBuffer();
      let diff = 0; for (let i = 0; i < ra.length; i += 4) if (Math.abs(ra[i] - rb[i]) + Math.abs(ra[i + 1] - rb[i + 1]) + Math.abs(ra[i + 2] - rb[i + 2]) > 24) diff++;
      const pct = (diff / (ra.length / 4)) * 100; rows.push({ w, id, result: pct < 0.05 ? "identical" : `differs ${pct.toFixed(2)}%` });
      if (pct >= 0.05) { fs.writeFileSync(`${OUT}/${id}-${w}-before.png`, A[id]); fs.writeFileSync(`${OUT}/${id}-${w}-after.png`, B[id]); }
    }
  }
  fs.writeFileSync(OUT + "/unrelated-sections.md", "| width | section | result |\n|---|---|---|\n" + rows.map((r) => `| ${r.w} | #${r.id} | ${r.result} |`).join("\n") + "\n");
  console.log(rows.map((r) => `${r.w} #${r.id}: ${r.result}`).join("\n")); await b.close();
})();
