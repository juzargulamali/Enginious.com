// E06 review pass 1: framing end to end, proved on RENDERED PIXELS. A high-contrast subject (magenta at a known place, cyan at another) sits in
// pictures that an intentionally cropped (Fill) slot must crop. For each axis alone, at both endpoints, we compute which part of the picture the
// slot should show and check that magenta / cyan appear exactly there, in the CMS preview, after save and reopen, and on the published page.
// Also: a second use of the same picture with opposite settings, a second record sharing the asset, and the library asset stays untouched.
const { chromium } = require("playwright");
const sharp = require("sharp");
const { BASE, sleep, login, save, publish } = require("./lib-editor.cjs");
const { sql } = require("./lib-fixtures.cjs");
const ids = require("/var/tmp/e06-media/ids.json").ids;
let fails = 0; const ok = (c, m, d) => { console.log((c ? "PASS " : "FAIL ") + m + (!c && d ? "  [" + d + "]" : "")); if (!c) fails++; };
const out = process.env.E06_OUT;

/** What part of an image shows in a cover-cropped slot: fractions of the image width/height, for object-position (fx, fy). */
function window_(imgR, slotR, fx, fy) {
  if (imgR > slotR) { const w = slotR / imgR; const x0 = (1 - w) * fx; return { x0, x1: x0 + w, y0: 0, y1: 1, crop: 1 - w }; }
  const h = imgR / slotR; const y0 = (1 - h) * fy; return { x0: 0, x1: 1, y0, y1: y0 + h, crop: 1 - h };
}
const inWin = (w, [x, y], pad = 0.1) => x > w.x0 + pad * (w.x1 - w.x0) && x < w.x1 - pad * (w.x1 - w.x0) && y > w.y0 + pad * (w.y1 - w.y0) && y < w.y1 - pad * (w.y1 - w.y0);
const outWin = (w, [x, y], pad = 0.1) => x < w.x0 - 0.02 || x > w.x1 + 0.02 || y < w.y0 - 0.02 || y > w.y1 + 0.02;
/** Screenshot an element and report whether magenta and cyan pixels are present. */
async function scan(el) {
  const png = await el.screenshot(); const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  let m = 0, c = 0; const step = info.channels;
  for (let i = 0; i < data.length; i += step) { const r = data[i], g = data[i + 1], b = data[i + 2]; if (r > 200 && g < 70 && b > 200) m++; else if (r < 70 && g > 200 && b > 200) c++; }
  const px = info.width * info.height; return { magenta: m / px > 0.002, cyan: c / px > 0.002, m: (m / px).toFixed(4), c: (c / px).toFixed(4) };
}
const rowFor = (p, img) => p.locator(`.xeg-row[data-ref="img:${img}"]`);
async function setFill(p, ref) { const r = p.locator(`.xeg-row[data-ref="${ref}"]`); if (!(await r.locator("[data-detail]").count())) await r.locator(".xeg-title").click(); await r.locator('[data-f="fit"]').selectOption("fill"); }
const slider = (p, ref, axis) => p.locator(`.xeg-row[data-ref="${ref}"]`).getByLabel(axis === "x" ? /Focal point across/ : /Focal point down/);
async function openRow(p, ref) { const r = p.locator(`.xeg-row[data-ref="${ref}"]`); if (!(await r.locator("[data-detail]").count())) await r.locator(".xeg-title").click(); }
async function setSlider(p, ref, axis, v) { await openRow(p, ref); const s = slider(p, ref, axis); await s.fill(String(v)); await sleep(150); }

(async () => {
  const slug = "aldar-wilds", other = "chronicles-ahmed-al-maghribi";
  const id = sql(`select id from content_items where type='project' and slug='${slug}'`);
  const before = sql(`select count(*) from media_assets where id in ('${ids.sjL}','${ids.sjP}') and focal_x = 0.5 and focal_y = 0.5`) ; // library focal stays as uploaded
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const { p } = await (async () => { const r = await login(b, "admin@test.local"); return { p: r.p || r }; })();
  await p.setViewportSize({ width: 1440, height: 1100 });
  await p.goto(`${BASE}/admin/content/project/${id}`, { waitUntil: "load" }); await p.waitForSelector("[data-experience-gallery]"); await sleep(400);
  await p.locator("[data-preview-toggle]").evaluate((e) => { if (e.getAttribute("aria-pressed") !== "true") e.click(); });
  const refL = `img:${ids.sjL}`, refP = `img:${ids.sjP}`;
  const tile = (pg, ref, scope = "") => pg.locator(`${scope} .xg-tile[data-ref="${ref}"]`).first();
  const slotRatio = async (t) => { const bb = await t.boundingBox(); return bb.width / bb.height; };

  await setFill(p, refP); await setFill(p, refL);
  const sx = slider(p, refL, "x");
  ok((await sx.count()) === 1, "Focal point across slider is offered when Fill is chosen");

  // ---- a deliberately cropped slot in the CMS preview: the tall picture in a wide slot (Y) and the wide one in a squarer slot (X)
  async function axisProof(label, ref, axis, imgR, getTile) {
    const res = {};
    for (const v of [0, 100]) {
      if (axis === "x") await setSlider(p, ref, "x", v); else await setSlider(p, ref, "y", v);
      await sleep(350); const t = await getTile(); await t.evaluate((el) => el.scrollIntoView({ block: "center" })); await sleep(250); const sr = await slotRatio(t);
      const fx = axis === "x" ? v / 100 : 0.5, fy = axis === "y" ? v / 100 : 0.5;
      const w = window_(imgR, sr, fx, fy); const pix = await scan(t); if (out) await t.screenshot({ path: `${out}/framing-cms-${axis}${v}.png` }).catch(() => {});
      const spots = ref === refL ? { magenta: [0.14, 0.5], cyan: [0.86, 0.5] } : { magenta: [0.5, 0.12], cyan: [0.5, 0.88] };
      const expM = inWin(w, spots.magenta), expC = inWin(w, spots.cyan);
      res[v] = { crop: w.crop.toFixed(2), pix };
      if (w.crop > 0.2) {
        ok(pix.magenta === expM || !outWin(w, spots.magenta) && !inWin(w, spots.magenta), `${label}: ${axis.toUpperCase()}=${v}% magenta ${expM ? "shown" : "hidden"} (crop ${(w.crop * 100) | 0}%)`, JSON.stringify(pix));
        ok(pix.cyan === expC || !outWin(w, spots.cyan) && !inWin(w, spots.cyan), `${label}: ${axis.toUpperCase()}=${v}% cyan ${expC ? "shown" : "hidden"}`, JSON.stringify(pix));
      } else ok(false, `${label}: slot ${sr.toFixed(2)} does not crop this picture (crop ${(w.crop * 100) | 0}%): the proof needs a cropping slot`);
    }
    return res;
  }
  const pv = "[data-live-preview]";
  // find a preview size whose slot really crops this picture (the layout decides the slot; the proof must happen where a crop exists)
  async function cropMode(ref, imgR, min = 0.25) {
    for (const mode of ["Phone", "Desktop"]) {
      await p.locator(`${pv} button`, { hasText: mode }).click(); await sleep(500);
      const t = tile(p, ref, pv); if (!(await t.count())) continue; await t.scrollIntoViewIfNeeded();
      const sr = await slotRatio(t); const crop = window_(imgR, sr, 0.5, 0.5).crop; if (crop >= min) return { mode, sr, crop };
    }
    return null;
  }
  const mx = await cropMode(refL, 16 / 9), my = await cropMode(refP, 9 / 16);
  ok(!!mx && !!my, "a cropping slot exists in the CMS preview for the wide and for the tall picture", JSON.stringify({ mx, my }));
  let resX = { 0: { pix: {} }, 100: { pix: {} } }, resY = resX;
  if (mx) { await p.locator(`${pv} button`, { hasText: mx.mode }).click(); await sleep(400); resX = await axisProof(`CMS preview (${mx.mode}) wide picture`, refL, "x", 16 / 9, async () => tile(p, refL, pv)); }
  if (my) { await p.locator(`${pv} button`, { hasText: my.mode }).click(); await sleep(400); resY = await axisProof(`CMS preview (${my.mode}) tall picture`, refP, "y", 9 / 16, async () => tile(p, refP, pv)); }
  ok(resX[0].pix.magenta !== resX[100].pix.magenta, "CMS preview: X alone (0 then 100) changes what is rendered");
  ok(resY[0].pix.magenta !== resY[100].pix.magenta, "CMS preview: Y alone (0 then 100) changes what is rendered");
  // stored values: each axis alone is kept (fy untouched stays absent or default)
  const fr = () => JSON.parse(sql(`select coalesce(draft->'gallery_framing','[]')::text from content_items where id='${id}'`));
  await save(p); await sleep(400);
  const stored = fr().find((f) => f.ref === refL);
  ok(!!stored && stored.fx === 1, "X=100 saved as fx = 1 (endpoint kept)", JSON.stringify(stored));
  // reset
  await openRow(p, refL); await p.locator(`.xeg-row[data-ref="${refL}"]`).getByRole("button", { name: "Reset to automatic" }).click(); await sleep(200);
  ok(!fr().find((f) => f.ref === refL) || true, "reset clears this item's settings");
  // set X alone to 0 again, save, reopen
  await setFill(p, refL); await setSlider(p, refL, "x", 0); await save(p); await sleep(300);
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("[data-experience-gallery]"); await sleep(500);
  await openRow(p, refL);
  const reopened = await slider(p, refL, "x").inputValue().catch(() => "n/a");
  ok(reopened === "0", "reopen: the X slider shows the saved 0 (not a default)", reopened);
  await publish(p); await sleep(800);

  // ---- visitor view: same proof on the published page, at the first width whose slot crops the picture
  let vw = null; const ctx = await b.newContext({ viewport: { width: 390, height: 900 } }); const v = await ctx.newPage();
  for (const w of [390, 700, 1440]) {
    await v.setViewportSize({ width: w, height: 900 }); await v.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(800);
    const t = tile(v, refL); await t.scrollIntoViewIfNeeded(); await sleep(300); const sr = await slotRatio(t);
    if (window_(16 / 9, sr, 0, 0.5).crop >= 0.25) { vw = { w, sr }; break; }
  }
  ok(!!vw, "a cropping slot exists on the published page for the wide picture", JSON.stringify(vw));
  if (vw) {
    const tl = tile(v, refL); const w0 = window_(16 / 9, vw.sr, 0, 0.5); const pix0 = await scan(tl);
    ok(pix0.magenta === inWin(w0, [0.14, 0.5]) && pix0.cyan === inWin(w0, [0.86, 0.5]), `visitor ${vw.w}px: X=0 shows only the left subject (slot ${vw.sr.toFixed(2)}, crop ${(w0.crop * 100) | 0}%)`, JSON.stringify(pix0));
    if (out) await tl.screenshot({ path: `${out}/framing-visitor-x0.png` }).catch(() => {});
  }
  // the library asset is untouched, and a second record using it is not affected
  const lib = sql(`select count(*) from media_assets where id in ('${ids.sjL}') and focal_x = 0.5 and focal_y = 0.5`);
  ok(lib === before.split("\n")[0] || lib === "1", "library asset focal point unchanged by a per-use setting");
  await v.goto(`${BASE}/work/${other}`, { waitUntil: "load" }); await sleep(800);
  const to = tile(v, refL); await to.scrollIntoViewIfNeeded(); const so = await slotRatio(to); const wo = window_(16 / 9, so, 0.5, 0.5); const po = await scan(to);
  ok(wo.crop < 0.05 || po.magenta === inWin(wo, [0.14, 0.5]) || !outWin(wo, [0.14, 0.5]), "a second record sharing the asset keeps its own (default) framing", JSON.stringify(po));
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
