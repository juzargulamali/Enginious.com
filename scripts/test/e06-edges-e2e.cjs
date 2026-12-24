// E06 review pass: every Fit / Automatic still shows ALL FOUR edge marks of the labelled fixture pictures (red top, green bottom, blue left,
// yellow right), in the gallery tiles at several widths and in the full-screen theatre, for pictures whose shape does not match the frame.
const { chromium } = require("playwright");
const sharp = require("sharp");
const { BASE, sleep } = require("./lib-editor.cjs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
let fails = 0; const ok = (c, m, d) => { console.log((c ? "PASS " : "FAIL ") + m + (!c && d ? "  [" + d + "]" : "")); if (!c) fails++; };
const out = process.env.E06_OUT;
/** Pixels of each edge colour in a screenshot of `el`, compared with what a COMPLETE picture of that shape must show: the bar area each edge would have. */
async function marks(el, imgEl) {
  const geo = await imgEl.evaluate((i) => { const r = i.getBoundingClientRect(); return { bw: r.width, bh: r.height, nw: i.naturalWidth, nh: i.naturalHeight }; });
  const png = await el.screenshot(); const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const c = { top: 0, bottom: 0, left: 0, right: 0 }; const n = info.channels;
  for (let i = 0; i < data.length; i += n) { const r = data[i], g = data[i + 1], b = data[i + 2];
    if (r > 200 && g < 90 && b < 90) c.top++; else if (g > 170 && r < 90 && b < 130 && g > b + 60) c.bottom++; else if (b > 200 && r < 90 && g < 150) c.left++; else if (r > 200 && g > 180 && b < 60) c.right++; }
  const ar = geo.nw / geo.nh; const pw = Math.min(geo.bw, geo.bh * ar), ph = pw / ar; const th = 0.035 * Math.min(pw, ph);
  const need = { top: th * pw, bottom: th * pw, left: th * ph, right: th * ph };
  const ratio = Object.fromEntries(Object.keys(c).map((k) => [k, +(c[k] / need[k]).toFixed(2)]));
  return { ok: Object.values(ratio).every((v) => v >= 0.5), c: ratio };
}
const PAGES = [["whx", "mixed six + film"], ["arab-health", "all portrait"], ["iktva", "all wide (incl. ultra-wide)"], ["leap", "twelve plus, mixed"], ["gitex", "two: wide and tall"], ["fifa-arab-cup", "earlier media list"]];
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  let tiles = 0, theatreShots = 0;
  for (const w of [390, 768, 1440]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); await routeFixtureMedia(ctx); const p = await ctx.newPage();
    for (const [slug, what] of PAGES) {
      await p.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(900);
      await p.addStyleTag({ content: ".xg-tile .xg-tag, .xg-tile .xg-expand, .xg-tile .xg-meta, .xg-tile .xg-play { visibility: hidden !important; }" }); // overlays are not part of the picture
      const n = await p.locator(".xg-tile").count(); const bad = [];
      for (let i = 0; i < n; i++) {
        const t = p.locator(".xg-tile").nth(i); const kind = await t.getAttribute("data-kind"); const fit = await t.getAttribute("data-fit");
        if (kind !== "photo" || fit !== "fit") continue;
        await t.evaluate((el) => el.scrollIntoView({ block: "center" })); await sleep(120);
        const m = await marks(t, t.locator("img.xg-img").first()); tiles++; if (!m.ok) bad.push(`${await t.getAttribute("data-ref")} ${JSON.stringify(m.c)}`);
      }
      ok(bad.length === 0, `${w}px ${slug} (${what}): all four edge marks visible in every Fit/Auto photo tile`, bad.join("; "));
      // theatre: open each photograph, check the displayed picture
      const refs = await p.locator('.xg-tile[data-kind="photo"]').evaluateAll((e) => e.map((x) => x.getAttribute("data-ref")));
      const badT = [];
      for (const ref of refs.slice(0, 8)) {
        await p.locator(`.xg-tile[data-ref="${ref}"]`).evaluate((el) => { el.scrollIntoView({ block: "center" }); el.click(); }); await p.waitForSelector("dialog.xg-th[open] .xg-th-photo", { timeout: 8000 }); await sleep(450);
        const img = p.locator("dialog.xg-th .xg-th-photo"); const ph = await img.evaluate((i) => ({ fit: getComputedStyle(i).objectFit, nw: i.naturalWidth })); const m = await marks(img, img); theatreShots++;
        if (!m.ok || ph.fit !== "contain") badT.push(`${ref} ${JSON.stringify(m.c)} ${ph.fit}`);
        if (out && slug === "iktva" && w === 1440 && ref === refs[0]) await p.locator("dialog.xg-th").screenshot({ path: `${out}/edges-theatre-ultrawide.png` });
        await p.keyboard.press("Escape"); await sleep(250);
      }
      ok(badT.length === 0, `${w}px ${slug}: full screen shows all four edge marks (object-fit contain) for each photograph`, badT.join("; "));
    }
    await ctx.close();
  }
  ok(tiles > 30 && theatreShots > 30, `coverage: ${tiles} tiles and ${theatreShots} theatre views examined`);
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
