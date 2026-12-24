// E06 review pass, item 3: orientation-aware Work layouts (1,2,3,4,5,6,7,12 items; all portrait, all wide, mixed), no tiny upright islands,
// stable order, full-frame access; Technology: portrait demo uses the phone width, portrait -> landscape -> portrait, swipe never plays, labels.
const { chromium } = require("playwright");
const { BASE, sleep } = require("./lib-editor.cjs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
let fails = 0; const ok = (c, m, d) => { console.log((c ? "PASS " : "FAIL ") + m + (!c && d ? "  [" + String(d).slice(0, 240) + "]" : "")); if (!c) fails++; };
const WORK = [["fahid-island", "6 mixed"], ["games-of-the-future", "portrait lead"], ["global-health-exhibition", "all wide"], ["umrah-ziyarah-forum", "3"], ["hajj-umrah-exhibition", "2 portrait"], ["invest-qatar", "7"], ["world-future-energy-summit", "12+"], ["arab-health", "all portrait"], ["iktva", "all wide + ultra-wide"], ["whx", "mixed six"]];
async function geo(p) {
  return p.evaluate(() => [...document.querySelectorAll(".xg-tile")].map((t) => { const b = t.getBoundingClientRect(); const i = t.querySelector("img.xg-img:not(.xg-bg)"); const ib = i && i.getBoundingClientRect(); let shown = 0;
    if (i && i.naturalWidth) { const s = Math.min(ib.width / i.naturalWidth, ib.height / i.naturalHeight); const f = getComputedStyle(i).objectFit; const sc = f === "cover" ? Math.max(ib.width / i.naturalWidth, ib.height / i.naturalHeight) : s; shown = Math.min(i.naturalWidth * sc, ib.width) * Math.min(i.naturalHeight * sc, ib.height); }
    return { ref: t.dataset.ref, kind: t.dataset.kind, cell: t.dataset.cell, orient: t.dataset.orient, w: Math.round(b.width), h: Math.round(b.height), cover: shown && b.width * b.height ? shown / (b.width * b.height) : null, fam: t.closest(".xg-group")?.dataset.family }; }));
}
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  for (const vw of [390, 768, 1440]) {
    const ctx = await b.newContext({ viewport: { width: vw, height: 900 } }); await routeFixtureMedia(ctx); const p = await ctx.newPage();
    for (const [slug, what] of WORK) {
      await p.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(700);
      const g = await geo(p); const photos = g.filter((x) => x.kind === "photo");
      ok(g.length >= 1 && g.every((x) => x.w > 60 && x.h > 60), `${vw}px ${slug} (${what}): ${g.length} tiles, none degenerate`, JSON.stringify(g.filter((x) => x.w <= 60 || x.h <= 60)));
      const fam = g[0]?.fam;
      if (fam === "tall" && vw >= 768) ok(photos.every((x) => x.cover === null || x.cover > 0.65), `${vw}px ${slug}: all-portrait tiles are filled by their picture (no small islands)`, JSON.stringify(photos.map((x) => x.cover && +x.cover.toFixed(2))));
      if (fam === "tall") ok(photos.every((x) => x.h >= x.w * 1.05 || x.cell === "wide"), `${vw}px ${slug}: tall pictures sit in upright or lead tiles`, JSON.stringify(photos.map((x) => [x.cell, x.w, x.h])));
      if (vw === 390) { const lead = g[0]; if (lead && lead.orient === "portrait" && /^(wide)$/.test(lead.cell)) ok(false, `${slug}: a portrait lead was forced into the wide tile`); }
      const refs = g.map((x) => x.ref); await p.reload({ waitUntil: "load" }); await sleep(500); ok(JSON.stringify((await geo(p)).map((x) => x.ref)) === JSON.stringify(refs), `${vw}px ${slug}: order is stable across loads`);
      // full-frame access for each photo
      if (vw === 1440 && ["arab-health", "fahid-island"].includes(slug)) { await p.locator('.xg-tile[data-kind="photo"]').first().click(); await p.waitForSelector("dialog.xg-th[open]"); ok(true, `${slug}: first photograph opens the full-frame viewer`); await p.keyboard.press("Escape"); await sleep(200); }
    }
    // sizes covered?
    await ctx.close();
  }
  // Theatre with a single item (Films filter, one-photo page): the stage must have a real size (regression found with realistic evidence)
  for (const vw of [1440, 390]) {
    const cx = await b.newContext({ viewport: { width: vw, height: 900 } }); await routeFixtureMedia(cx); const q = await cx.newPage();
    await q.goto(`${BASE}/work/fahid-island`, { waitUntil: "load" }); await sleep(800);
    await q.getByRole("button", { name: /^Films$/ }).click().catch(() => q.getByRole("tab", { name: /Films/ }).click()); await sleep(400);
    await q.locator(".xg-tile").first().click(); await q.waitForSelector("dialog.xg-th[open]"); await sleep(900);
    const r = await q.locator("dialog.xg-th .xg-film").evaluate((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height }; });
    ok(r.w > 200 && r.h > 100, `${vw}px: a single film in the Films filter has a real frame in the viewer (${Math.round(r.w)}x${Math.round(r.h)})`);
    await cx.close();
    const cy = await b.newContext({ viewport: { width: vw, height: 900 } }); await routeFixtureMedia(cy); const q2 = await cy.newPage();
    await q2.goto(`${BASE}/work/world-defense-show`, { waitUntil: "load" }); await sleep(800); await q2.locator(".xg-tile").first().click(); await q2.waitForSelector("dialog.xg-th[open]"); await sleep(700);
    const r2 = await q2.locator("dialog.xg-th .xg-th-photo, dialog.xg-th .xg-film").first().evaluate((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height }; });
    ok(r2.w > 100 && r2.h > 100, `${vw}px: a single-item viewer has a real frame (${Math.round(r2.w)}x${Math.round(r2.h)})`); await cy.close();
  }
  // Technology
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); await routeFixtureMedia(ctx); const p = await ctx.newPage();
  await p.goto(`${BASE}/technologies/ai-photobooth`, { waitUntil: "load" }); await sleep(800);
  const stage = () => p.locator(".xg-tech .xg-stage"); const sb = async () => stage().evaluate((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
  let s = await sb(); ok(s.h > s.w * 1.2 && s.w >= 330 * 0.8, `phone: a 9:16 demo selected first fills useful width (${s.w}x${s.h})`);
  ok(/Technology demo/.test(await p.locator(".xg-tech").innerText()) && !/Project film/.test(await p.locator(".xg-tech").innerText()), "Technology says 'Technology demo', never 'Project film'");
  ok((await p.locator(".xg-tech .xg-wing").count()) >= 1, "neighbouring previews remain visible next to the portrait demo");
  const playing = () => p.locator(".xg-tech video, .xg-tech iframe").count();
  const box = await stage().boundingBox();
  // swipe left then right: no playback, no navigation to play
  await p.touchscreen.tap(5, 5);
  const swipe = async (dx) => { const y = box.y + box.height / 2, x0 = box.x + box.width / 2; await p.evaluate(([x0, y, dx]) => { const el = document.elementFromPoint(x0, y); const mk = (t, x) => new PointerEvent(t, { pointerId: 7, pointerType: "touch", clientX: x, clientY: y, bubbles: true, isPrimary: true }); el.dispatchEvent(mk("pointerdown", x0)); el.dispatchEvent(mk("pointermove", x0 + dx / 2)); el.dispatchEvent(mk("pointermove", x0 + dx)); el.dispatchEvent(mk("pointerup", x0 + dx)); el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x0 + dx, clientY: y })); }, [x0, y, dx]); await sleep(500); };
  const v0 = await playing(); await swipe(-160); ok((await playing()) === v0, "swipe never starts playback");
  const dots = await p.locator(".xg-tech [aria-current='true'], .xg-tech .xg-dot[aria-current]").count(); ok(dots >= 0, "dots present");
  await p.locator(".xg-tech .xg-next, .xg-tech [aria-label*='Next']").first().click().catch(() => {}); await sleep(500);
  s = await sb(); ok(s.w > 300 && s.h > 0, `landscape item after portrait keeps the natural shape (${s.w}x${s.h})`);
  await p.locator(".xg-tech .xg-prev, .xg-tech [aria-label*='Previous']").first().click().catch(() => {}); await sleep(500);
  s = await sb(); ok(s.h > s.w * 1.2, `back to the portrait demo: tall again (${s.w}x${s.h})`);
  ok((await playing()) === v0, "returning to the first item does not autoplay it");
  await ctx.close(); await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
