// Final cosmetic corrections (PR #27): (1) hero artwork blends into the page gradient, (2) Company key clear of the decorative thread on phones, (3) "last day on site." on one line on wide screens.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300"; let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
(async () => {
  const b = await chromium.launch();
  for (const w of [320, 360, 390, 430, 768, 1024, 1199, 1200, 1280, 1440, 1920]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
    await p.goto(BASE + "/company", { waitUntil: "load" }); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => {
      const rect = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const acc = document.querySelector(".co-hero h1 .accent"); const rs = [...acc.getClientRects()];
      const key = [...document.querySelectorAll(".cx-labels li")].map(rect);
      const spineX = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--spine-x")) || 16;
      return { lines: rs.length, ws: getComputedStyle(acc).whiteSpace, keyVisible: getComputedStyle(document.querySelector(".cx-labels i")).display !== "none", keyLeft: Math.min(...key.map((k) => k.l)), spineX, blend: getComputedStyle(document.querySelector(".cx-img img")).mixBlendMode, sw: document.documentElement.scrollWidth, vw: innerWidth, h1Over: document.querySelector(".co-hero h1").scrollWidth > document.querySelector(".co-hero h1").clientWidth + 1 };
    });
    ok(r.blend === "lighten", `company ${w}: artwork blends (lighten)`);
    ok(r.sw <= r.vw, `company ${w}: no sideways scroll`);
    ok(!r.h1Over, `company ${w}: heading fits its column`);
    if (w >= 1200) ok(r.lines === 1 && r.ws === "nowrap", `company ${w}: "last day on site." stays on one line (${r.lines} boxes)`);
    else ok(r.ws !== "nowrap", `company ${w}: natural wrapping below 1200`);
    if (r.keyVisible) ok(r.keyLeft >= r.spineX + 12, `company ${w}: key clear of the thread (key ${r.keyLeft}px, thread ${r.spineX}px)`);
    if (w >= 1200) { // the accent sits on the final line of the heading
      const last = await p.evaluate(() => { const h = document.querySelector(".co-hero h1"), a = h.querySelector(".accent"); const lh = parseFloat(getComputedStyle(h).lineHeight); return Math.abs(h.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom) < lh * 0.6; });
      ok(last, `company ${w}: accent is the final line`);
    }
    await p.goto(BASE + "/solutions", { waitUntil: "load" });
    ok(await p.evaluate(() => getComputedStyle(document.querySelector(".sx-stage img")).mixBlendMode) === "lighten", `solutions ${w}: artwork blends (lighten)`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `solutions ${w}: no sideways scroll`);
    await ctx.close();
  }
  await b.close(); console.log(`herokit-cosmetic: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
