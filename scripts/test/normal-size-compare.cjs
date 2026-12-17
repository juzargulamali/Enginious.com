// Side-by-side evidence for normal-size layout differences between two builds of the same site on the same local content.
//   BEFORE=http://localhost:3301 AFTER=http://localhost:3300 OUT=dir node scripts/test/normal-size-compare.cjs
// For each state it records every .btn and .final-box (layout box), and for each whose size differs it saves one picture: the unchanged-main
// version on the left, the branch on the right, so a person can see what actually moved. Animations are off and both sides are measured the same way.
const { chromium } = require("playwright"); const sharp = require("sharp"); const fs = require("fs");
const BEFORE = process.env.BEFORE || "http://localhost:3301", AFTER = process.env.AFTER || "http://localhost:3300", OUT = process.env.OUT || "/tmp/normal-size";
const STATES = (process.env.STATES || "/@1024,/@390,/@320,/technologies@390,/technologies@320,/solutions@320,/project-brief@320").split(",").map((s) => { const [r, w] = s.split("@"); return { route: r, w: Number(w) }; });
const SEL = process.env.SEL || ".btn, .final-box, .chip";
fs.mkdirSync(OUT, { recursive: true });
const grab = async (b, base, st) => {
  const ctx = await b.newContext({ viewport: { width: st.w, height: st.w < 500 ? 780 : 900 }, reducedMotion: "reduce", deviceScaleFactor: 2 }); const p = await ctx.newPage();
  await p.goto(base + st.route, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(900);
  const H = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < H; y += 500) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(40); } await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
  const boxes = await p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetWidth && e.offsetHeight && !e.closest("[aria-hidden='true']")).map((e, i) => { const r = e.getBoundingClientRect(); return { i, name: e.tagName.toLowerCase() + "." + String(e.className).split(/\s+/).slice(0, 2).join("."), text: e.textContent.trim().slice(0, 40), w: e.offsetWidth, h: e.offsetHeight }; }), SEL);
  return { ctx, p, boxes };
};
(async () => {
  const b = await chromium.launch(); const report = []; let n = 0;
  for (const st of STATES) {
    const A = await grab(b, BEFORE, st), B = await grab(b, AFTER, st);
    const diffs = []; for (let i = 0; i < Math.min(A.boxes.length, B.boxes.length); i++) if (A.boxes[i].text === B.boxes[i].text && (process.env.FORCE || A.boxes[i].w !== B.boxes[i].w || A.boxes[i].h !== B.boxes[i].h)) diffs.push(i); // FORCE=1 saves a picture of every match even when the size is the same (for visually confirming "no change")
    report.push(`${st.route} @${st.w}: ${A.boxes.length} vs ${B.boxes.length} boxes; ${diffs.length} changed in size` + (A.boxes.length !== B.boxes.length ? " (COUNT DIFFERS)" : ""));
    for (const i of diffs.slice(0, 6)) {
      const shot = async (x) => { const loc = x.p.locator(SEL).filter({ visible: true }); const all = await x.p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => !!(e.offsetWidth && e.offsetHeight && !e.closest("[aria-hidden='true']"))), SEL); let k = -1, idx = -1; for (let j = 0; j < all.length; j++) { if (all[j]) k++; if (k === i) { idx = j; break; } }
        const el = x.p.locator(SEL).nth(idx); await el.scrollIntoViewIfNeeded(); await x.p.waitForTimeout(250);
        const box = await el.boundingBox(); const padY = 60, y = Math.max(0, box.y - padY); const clip = { x: 0, y, width: st.w, height: Math.min(box.height + padY * 2, 700) };
        return x.p.screenshot({ clip, type: "png" }); };
      const [l, r] = [await shot(A), await shot(B)];
      const lm = await sharp(l).metadata(); const rm = await sharp(r).metadata(); const H = Math.max(lm.height, rm.height) + 70, W = lm.width + rm.width + 30;
      const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const label = (t) => Buffer.from(`<svg width="${W}" height="60" xmlns="http://www.w3.org/2000/svg"><text x="10" y="30" font-family="Arial" font-size="26" fill="#fff">${esc(t)}</text></svg>`);
      const name = `${st.route.replace(/\//g, "_") || "_home"}-w${st.w}-${A.boxes[i].name.replace(/[^a-z0-9]+/gi, "-")}-${n++}.png`;
      await sharp({ create: { width: W, height: H, channels: 4, background: "#222" } }).composite([{ input: label(`BEFORE (unchanged main) ${A.boxes[i].w}x${A.boxes[i].h}          AFTER (branch) ${B.boxes[i].w}x${B.boxes[i].h}   "${A.boxes[i].text}"`), top: 0, left: 0 }, { input: l, top: 70, left: 0 }, { input: r, top: 70, left: lm.width + 30 }]).png().toFile(`${OUT}/${name}`);
      report.push(`   ${name}  ${A.boxes[i].name} "${A.boxes[i].text}": ${A.boxes[i].w}x${A.boxes[i].h} -> ${B.boxes[i].w}x${B.boxes[i].h}`);
    }
    await A.ctx.close(); await B.ctx.close();
  }
  fs.writeFileSync(`${OUT}/report.txt`, report.join("\n") + "\n"); console.log(report.join("\n")); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
