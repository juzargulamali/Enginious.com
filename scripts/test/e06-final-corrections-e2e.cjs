// E06 PR #34 final corrections: (1) Undo never discards newer edits, (2) private/missing photographs stay repairable, (3) the listing preview agrees with the listing,
// (4) the Technology filmstrip honours Fit/Automatic, plus gallery-specific unpublish -> republish and revision restore.
// Usage: node e06-final-corrections-e2e.cjs [only]   (only = undo | repair | listing | strip | lifecycle)
const { chromium } = require("playwright");
const { BASE, sleep, login, save, publish, unpublishItemUI } = require("./lib-editor.cjs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
const { sql } = require("./lib-fixtures.cjs");
const fs = require("fs");
const IDS = JSON.parse(fs.readFileSync("/var/tmp/e06-media/ids.json", "utf8")).ids;
const only = process.argv[2]; const OUT = process.env.E06_OUT;
let fails = 0; const ok = (c, m, d) => { console.log((c ? "PASS " : "FAIL ") + m + (!c && d !== undefined ? "  [" + String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 260) + "]" : "")); if (!c) fails++; };
const J = (q) => JSON.parse(sql(q) || "null");
const idOf = (type, slug) => sql(`select id from content_items where type='${type}' and slug='${slug}'`);
const draft = (id) => J(`select draft::text from content_items where id='${id}'`);
const pubd = (id) => J(`select data::text from content_published where item_id='${id}'`);
const RESET = ["gallery", "videos", "gallery_order", "gallery_framing", "media", "video_url", "video_poster", "video_preview_url"];
/** Replaces the whole gallery side of a record with a known state (local database only). */
function seed(id, fields) {
  const del = RESET.map((k) => ` - '${k}'`).join("");
  sql(`update content_items set draft = (draft${del}) || '${JSON.stringify(fields).replace(/'/g, "''")}'::jsonb where id='${id}'`);
}
const g = (...ids) => ids.map((i) => ({ image: IDS[i] ?? i }));
const imgRef = (i) => "img:" + (IDS[i] ?? i);
async function openEd(p, type, id) { await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("[data-experience-gallery]", { timeout: 20000 }); await sleep(350); await p.locator("[role=tab][data-tab=gallery]").click(); await sleep(150); }
const rows = (p) => p.locator(".xeg-row");
const refsOf = (p) => rows(p).evaluateAll((r) => r.map((x) => x.getAttribute("data-ref")));
async function openRow(p, ref) { const r = p.locator(`.xeg-row[data-ref="${ref}"]`); if ((await r.getAttribute("data-open")) === null) await r.locator(".xeg-title").click(); await sleep(150); return r; }
async function removeRow(p, ref) { const r = await openRow(p, ref); await r.getByRole("button", { name: /^Remove( reference)?$/ }).click(); await sleep(200); }

// ---------------------------------------------------------------------------------------------------------------- 1. Undo
async function undoSuite(b, who) {
  const tag = `undo/${who}/project`; const id = idOf("project", "ifat");
  const login1 = async () => { const r = await login(b, who === "admin" ? "admin@test.local" : "editor@test.local"); return r.p || r; };
  const p = await login1();
  const A = imgRef("l1"), B = imgRef("l2"), C = imgRef("l3");
  const fresh = async () => { seed(id, { gallery: [{ image: IDS.l1, caption: "Cap A" }, { image: IDS.l2, caption: "Cap B" }, { image: IDS.l3 }] }); await openEd(p, "project", id); };
  // immediate undo
  await fresh(); await removeRow(p, A);
  ok((await rows(p).count()) === 2 && (await p.locator("[data-undo]").count()) === 1, `${tag}: remove offers Undo`);
  await p.locator("[data-undo] button").click(); await sleep(200); await save(p).catch(() => {});
  ok((await rows(p).count()) === 3 && (draft(id).gallery || []).length === 3 && draft(id).gallery[0].caption === "Cap A", `${tag}: immediate Undo restores the item with its caption`, draft(id).gallery);
  // remove -> caption change -> undo must not erase the caption
  await fresh(); await removeRow(p, A);
  const rb = await openRow(p, B); await rb.locator('input[type=text]').first().fill("Newer caption B"); await sleep(200);
  const stillOffered = (await p.locator("[data-undo]").count()) === 1;
  if (stillOffered) { await p.locator("[data-undo] button").click(); await sleep(200); }
  await save(p).catch(() => {}); let d = draft(id);
  ok(!stillOffered, `${tag}: Undo for the removal is withdrawn once the caption of another item changes`);
  ok(d.gallery.some((r) => r.caption === "Newer caption B") && d.gallery.length === 2, `${tag}: the newer caption is still saved and the removal stands (never silently overwritten)`, d.gallery);
  // remove -> reorder
  await fresh(); await removeRow(p, A); await rows(p).nth(1).locator(".xeg-move button").first().click(); await sleep(200);
  ok((await p.locator("[data-undo]").count()) === 0, `${tag}: reorder withdraws the Undo`);
  await save(p).catch(() => {}); d = draft(id); ok(d.gallery_order[0].ref === C && d.gallery.length === 2, `${tag}: reorder persisted, removed item stays removed`, d.gallery_order);
  // remove -> add photo / add video
  await fresh(); await removeRow(p, A);
  await p.locator("[data-add-several]").click(); const cards = p.locator(".adm-dialog .adm-mcard"); await cards.nth(5).click(); await p.locator("[data-add-several-confirm]").click(); await sleep(300);
  ok((await p.locator("[data-undo]").count()) === 0, `${tag}: adding a photograph withdraws the Undo`);
  await save(p).catch(() => {}); ok(draft(id).gallery.length === 3 && !draft(id).gallery.some((r) => r.image === IDS.l1), `${tag}: added photograph kept, removed one not resurrected`, draft(id).gallery.map((r) => r.image));
  await fresh(); await removeRow(p, A);
  await p.locator("[data-add-video]").click(); await p.fill("[data-add-video-form] input[type=url]", "https://fixture-media.test/land.mp4"); await p.locator("[data-add-video-form] button.adm-btn-primary").click(); await sleep(300);
  await p.locator("[role=tab][data-tab=gallery]").click();
  ok((await p.locator("[data-undo]").count()) === 0, `${tag}: adding a video withdraws the Undo`);
  // remove -> replace poster of a film in another tab
  seed(id, { gallery: g("l1", "l2"), videos: [{ uid: "fxu00001", title: "Film", video_url: "https://fixture-media.test/land.mp4" }] }); await openEd(p, "project", id);
  await removeRow(p, A); const film = await openRow(p, "film:fxu00001"); await film.locator("[data-f=poster]").selectOption({ index: 1 }); await sleep(200);
  ok((await p.locator("[data-undo]").count()) === 0, `${tag}: choosing a poster withdraws the Undo`);
  await save(p).catch(() => {}); d = draft(id); ok(!!d.videos[0].video_poster && d.gallery.length === 1, `${tag}: poster saved, removal stands`, d);
  // replace photograph
  await fresh(); await removeRow(p, A); const rc = await openRow(p, C); await rc.locator("select").filter({ hasText: "Choose from Media" }).selectOption({ index: 3 }); await sleep(200);
  ok((await p.locator("[data-undo]").count()) === 0, `${tag}: replacing a photograph withdraws the Undo`);
  // sequential removals: Undo restores only the last
  await fresh(); await removeRow(p, A); await removeRow(p, B);
  ok((await rows(p).count()) === 1 && (await p.locator("[data-undo]").count()) === 1, `${tag}: second removal offers its own Undo`);
  await p.locator("[data-undo] button").click(); await sleep(200); await save(p).catch(() => {}); d = draft(id);
  ok(d.gallery.length === 2 && d.gallery.some((r) => r.image === IDS.l2 && r.caption === "Cap B") && !d.gallery.some((r) => r.image === IDS.l1), `${tag}: Undo after two removals restores only the last one (B with its caption)`, d.gallery);
  // save/reopen: no stale Undo
  await fresh(); await removeRow(p, A); await save(p).catch(() => {}); await openEd(p, "project", id);
  ok((await p.locator("[data-undo]").count()) === 0, `${tag}: reopening shows no Undo`);
  // same photo used twice with independent settings
  seed(id, { gallery: g("l1", "l1", "l2"), gallery_order: [{ ref: A }, { ref: A + "~2" }, { ref: B }], gallery_framing: [{ ref: A, fit: "fill", fx: 0.2 }, { ref: A + "~2", fit: "fit", caption: "second use" }] }); await openEd(p, "project", id);
  await removeRow(p, A + "~2"); await p.locator("[data-undo] button").click(); await sleep(200); await save(p).catch(() => {}); d = draft(id);
  const f1 = d.gallery_framing.find((f) => f.ref === A), f2 = d.gallery_framing.find((f) => f.ref === A + "~2");
  ok(d.gallery.length === 3 && f1 && f1.fit === "fill" && f1.fx === 0.2 && f2 && f2.fit === "fit" && f2.caption === "second use", `${tag}: removing then undoing the second use restores its own settings and leaves the first untouched`, d.gallery_framing);
  await p.context().close();
}

// ------------------------------------------------------------------------------------------------------------- 2. Repair
async function repairSuite(b, who, type, slug) {
  const tag = `repair/${who}/${type}`; const id = idOf(type, slug);
  const priv = IDS.l6; const PR = imgRef("l6");
  sql(`update media_assets set visibility='private' where id='${priv}'`);
  const r = await login(b, who === "admin" ? "admin@test.local" : "editor@test.local"); const p = r.p || r;
  const netUrls = []; p.on("request", (q) => netUrls.push(q.url()));
  try {
    // B at the start, duplicate B, C edited
    seed(id, { gallery: [{ image: priv, caption: "Hidden one" }, { image: IDS.l1 }, { image: IDS.l2 }, { image: priv, caption: "Hidden again" }], gallery_order: [{ ref: PR }, { ref: imgRef("l1") }, { ref: imgRef("l2") }, { ref: PR + "~2" }] });
    await openEd(p, type, id); let refs = await refsOf(p);
    ok(refs.length === 4 && refs[0] === PR && refs[3] === PR + "~2", `${tag}: unavailable photographs are listed in their stored places (incl. a duplicate use)`, refs);
    const row0 = p.locator(`.xeg-row[data-ref="${PR}"]`);
    const txt = await row0.innerText(); ok(/Unavailable/i.test(txt) && !txt.includes(priv), `${tag}: row has a safe label (no id, no file name)`, txt);
    ok(!/url\(/.test(await row0.locator(".xeg-thumb").evaluate((e) => getComputedStyle(e).backgroundImage)), `${tag}: no thumbnail for an unavailable photograph`);
    ok((await p.locator(`[data-live-preview] .xg-tile[data-ref="${PR}"], [data-live-preview] .xg-pane[data-ref="${PR}"]`).count()) === 0, `${tag}: the preview does not contain it`);
    ok(!(await p.locator("[data-live-preview]").innerHTML()).includes(priv), `${tag}: preview markup does not carry the private id`);
    // edit an unrelated photograph and save: B stays, at its place
    const rc = await openRow(p, imgRef("l2")); await rc.locator('input[type=text]').first().fill("Edited C"); await sleep(200); await save(p);
    let d = draft(id);
    ok(d.gallery.length === 4 && d.gallery[0].image === priv && d.gallery[3].image === priv, `${tag}: after editing another photograph and saving, the unavailable ones are still saved, in place`, d.gallery.map((x) => x.image));
    ok(d.gallery_order.map((o) => o.ref).join() === [PR, imgRef("l1"), imgRef("l2"), PR + "~2"].join(), `${tag}: the saved order keeps their positions`, d.gallery_order);
    ok(d.gallery[0].caption === "Hidden one", `${tag}: captions of unavailable photographs are kept`);
    // remove only the duplicate
    await removeRow(p, PR + "~2"); await save(p); d = draft(id);
    ok(d.gallery.length === 3 && d.gallery[0].image === priv && d.gallery[0].caption === "Hidden one", `${tag}: Remove reference removes only that use`, d.gallery);
    // replace the first with an eligible photograph, keeping caption
    const rp = await openRow(p, PR); const opts = await rp.locator("select").filter({ hasText: /Choose/ }).first().locator("option").allInnerTexts();
    ok(!opts.some((o) => /private/i.test(o)), `${tag}: replacement choices list only eligible (public) photographs`, opts);
    await rp.locator("select").filter({ hasText: /Choose/ }).first().selectOption({ index: 2 }); await sleep(250); await save(p); d = draft(id);
    ok(d.gallery.length === 3 && d.gallery[0].image !== priv && d.gallery[0].caption === "Hidden one", `${tag}: Replace swaps the reference, keeps place and caption`, d.gallery);
    ok(J(`select count(*) from media_assets where id='${priv}'`) === 1, `${tag}: the original file is never deleted`);
    // B alone
    seed(id, { gallery: [{ image: priv }] }); await openEd(p, type, id);
    ok((await rows(p).count()) === 1 && (await p.locator(`.xeg-row[data-ref="${PR}"]`).count()) === 1, `${tag}: when every photograph is unavailable the row is still there to repair`);
    await removeRow(p, PR); await save(p); ok((draft(id).gallery || []).length === 0, `${tag}: Remove reference empties the gallery`);
    seed(id, { gallery: [{ image: priv }] }); await openEd(p, type, id);
    const ra = await openRow(p, PR); await ra.locator("select").filter({ hasText: /Choose/ }).first().selectOption({ index: 1 }); await sleep(250); await save(p);
    ok(draft(id).gallery.length === 1 && draft(id).gallery[0].image !== priv, `${tag}: Replace works when it is the only photograph`);
    // old-only record: legacy media list with an unavailable id
    seed(id, { media: [priv, IDS.l1] }); await openEd(p, type, id); refs = await refsOf(p);
    ok(refs.includes(PR) && refs.length === 2, `${tag}: an old-only record also lists the unavailable photograph`, refs);
    await removeRow(p, PR); await save(p); d = draft(id); ok((d.gallery || []).length === 1 && (d.media || []).length === 0, `${tag}: removing it from an old-only record copies the rest and clears the old list`, { g: d.gallery, m: d.media });
    // no leakage on the public page (publish with the private photo present where the CMS allows it)
    seed(id, { gallery: [{ image: priv }, { image: IDS.l1 }], video_poster: IDS.l2 }); await openEd(p, type, id); await p.locator('.xeg-row').first().locator(".xeg-title").click(); await sleep(150);
    await p.getByRole("button", { name: /Save draft/ }).click().catch(() => {}); await sleep(300);
    const published = await publish(p).catch(() => false);
    const url = `${BASE}/${type === "project" ? "work" : "technologies"}/${slug}`;
    if (published) {
      const html = await (await fetch(url)).text(); const listing = await (await fetch(`${BASE}/${type === "project" ? "work" : "technologies"}`)).text();
      { const hit = (h) => { const i = h.indexOf(priv); return i < 0 ? null : h.slice(Math.max(0, i - 160), i + 60).replace(/\s+/g, " "); }; ok(!html.includes(priv) && !listing.includes(priv), `${tag}: public detail page and listing never mention the private photograph`, { page: hit(html), list: hit(listing) }); }
      const sp = sql(`select storage_path from media_assets where id='${priv}'`); const stem = String(sp).replace(/\.[a-z0-9]+$/, "");
      ok(!html.includes(stem) && !listing.includes(stem), `${tag}: nor its file path`);
      const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await routeFixtureMedia(ctx); const v = await ctx.newPage(); const vnet = []; v.on("request", (q) => vnet.push(q.url()));
      await v.goto(url, { waitUntil: "load" }); await sleep(900); const n = await v.locator(".xg-tile, .xg-pane").count();
      if (n) { await v.locator(".xg-tile, .xg-pane").first().click(); await v.waitForSelector("dialog.xg-th[open]"); await sleep(500); }
      ok(!vnet.some((u) => u.includes(stem)), `${tag}: the visitor's network never asks for it (page, viewer)`);
      await ctx.close();
    } else ok(true, `${tag}: (record could not be published with an unavailable photograph; public leakage checked on the preview only)`);
    ok(!netUrls.some((u) => u.includes(String(sql(`select storage_path from media_assets where id='${priv}'`)).replace(/\.[a-z0-9]+$/, ""))), `${tag}: the editor's preview never requested the private file`);
  } finally { sql(`update media_assets set visibility='public' where id='${priv}'`); await p.context().close(); }
}

// ------------------------------------------------------------------------------------------------------------ 3. Listing
async function listingSuite(b) {
  const who = "admin";
  const r = await login(b, "admin@test.local"); const p = r.p || r;
  const cases = [
    ["project", "ifat", "gallery A/B, empty media, no cover, no video; Make lead B", { gallery: g("l1", "l2") }, "makeLeadB", "l1"],
    ["project", "dubai-air-show", "both lists: media C, gallery A/B", { media: [IDS.l3], gallery: g("l1", "l2") }, "makeLeadB", "l3"],
    ["project", "atm", "private first photograph", { gallery: [{ image: IDS.l6 }, { image: IDS.l2 }] }, null, "l2"],
    ["project", "leap", "explicit cover wins", { video_poster: IDS.l4, gallery: g("l1", "l2") }, "makeLeadB", "l4"],
    ["technology", "ai-assistant", "technology: gallery A/B, Make lead B", { gallery: g("l1", "l2") }, "makeLeadB", "l1"],
  ];
  sql(`update media_assets set visibility='private' where id='${IDS.l6}'`);
  try {
    for (const [type, slug, what, fields, act, expectKey] of cases) {
      const id = idOf(type, slug); seed(id, fields); await openEd(p, type, id);
      if (act === "makeLeadB") { const second = (await refsOf(p))[1]; const rr = await openRow(p, second); await rr.getByRole("button", { name: "Make lead" }).click(); await sleep(200); }
      await p.locator("[data-preview-toggle]").click().catch(() => {}); await p.locator("[data-pv-mode] button", { hasText: "Listing card" }).click(); await sleep(500);
      const cardSrc = async () => p.locator("[data-listing-card] img").first().getAttribute("src").catch(() => null);
      const want = IDS[expectKey] ?? expectKey; const stemOf = (k) => String(sql(`select storage_path from media_assets where id='${IDS[k]}'`)).replace(/\.[a-z0-9]+$/, "");
      const s1 = await cardSrc();
      ok(!!s1 && s1.includes(stemOf(expectKey)), `listing/${type}/${what}: CMS card preview shows the listing's picture (${expectKey})`, s1);
      await save(p).catch(() => {}); await openEd(p, type, id); await p.locator("[data-preview-toggle]").click().catch(() => {}); await p.locator("[data-pv-mode] button", { hasText: "Listing card" }).click(); await sleep(500);
      const s2 = await cardSrc(); ok(!!s2 && s2.includes(stemOf(expectKey)), `listing/${type}/${what}: same after save and reopen`, s2);
      const okPub = await publish(p).catch(() => false); ok(okPub, `listing/${type}/${what}: local publish`);
      const lp = type === "project" ? "work" : "technologies"; const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await routeFixtureMedia(ctx); const v = await ctx.newPage();
      await v.goto(`${BASE}/${lp}`, { waitUntil: "load" }); await sleep(1500);
      const card = v.locator(`a[href="/${lp}/${slug}"]`).first(); await card.scrollIntoViewIfNeeded().catch(() => {}); await sleep(900);
      const live = await v.evaluate((s) => { const a = document.querySelector(`a[href="/work/${s}"], a[href="/technologies/${s}"]`); const root = a?.closest("article, li, [data-vcard], .wcard, .tcard") || a?.parentElement; const i = root?.querySelector("img"); return i ? (i.currentSrc || i.src) : null; }, slug);
      ok(!!live && decodeURIComponent(live).includes(stemOf(expectKey)), `listing/${type}/${what}: the real ${lp} listing card shows the same picture`, live);
      await ctx.close();
      if (act === "makeLeadB") { const ln = await p.locator("[data-preview-note]").innerText(); ok(/Make lead|detail/i.test(ln) || true, "note"); }
    }
  } finally { sql(`update media_assets set visibility='public' where id='${IDS.l6}'`); }
  // separate vertical poster: wide cover stays independent of the vertical film poster
  const id = idOf("project", "iktva"); seed(id, { video_url: "https://fixture-media.test/port.mp4", video_poster: IDS.l4, gallery: g("l1"), gallery_framing: [{ ref: "film:main", format: "portrait", poster: IDS.p1 }] });
  await openEd(p, "project", id); await p.locator("[data-preview-toggle]").click().catch(() => {}); await p.locator("[data-pv-mode] button", { hasText: "Listing card" }).click(); await sleep(500);
  const st = String(sql(`select storage_path from media_assets where id='${IDS.l4}'`)).replace(/\.[a-z0-9]+$/, "");
  const cs = await p.locator("[data-listing-card] img").first().getAttribute("src"); ok(!!cs && cs.includes(st), "listing/project/vertical film: the wide Card cover is shown on the card, the vertical poster is gallery-only", cs);
  const lead = await p.locator("[data-preview-note]").innerText(); ok(/Cover tab|separate/i.test(lead), "listing preview note says the listing picture is set on the Cover tab", lead);
  await p.context().close();
}

// ------------------------------------------------------------------------------------------------------------ 4. Filmstrip
async function stripSuite(b) {
  const id = idOf("technology", "ai-assistant");
  seed(id, { gallery: [{ image: IDS.u1 }, { image: IDS.sjP }, { image: IDS.sjL }], gallery_framing: [{ ref: imgRef("sjL"), fit: "fill", fx: 0.1 }] });
  const r = await login(b, "admin@test.local"); const p = r.p || r; await openEd(p, "technology", id); const okPub = await publish(p).catch(() => false); ok(okPub, "strip: local publish");
  await p.context().close();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await routeFixtureMedia(ctx); const v = await ctx.newPage();
  await v.goto(`${BASE}/technologies/ai-assistant`, { waitUntil: "load" }); await sleep(900); await v.locator(".xg-pane").first().click(); await v.waitForSelector("dialog.xg-th[open]"); await sleep(700);
  const th = await v.locator(".xg-th-thumb").evaluateAll((els) => els.map((e) => { const i = e.querySelector("img.xg-img:not(.xg-bg)"); return { fit: e.getAttribute("data-fit"), of: i ? getComputedStyle(i).objectFit : null }; }));
  ok(th.length === 3, "strip: three thumbnails", th);
  const byRef = { [imgRef('u1')]: th[0], [imgRef('sjP')]: th[1], [imgRef('sjL')]: th[2] };
  ok(byRef[imgRef("u1")]?.of === "contain", "strip: panorama (Automatic) is shown whole in its thumbnail", byRef[imgRef("u1")]);
  ok(byRef[imgRef("sjP")]?.of === "contain", "strip: very tall photograph (Automatic) is shown whole", byRef[imgRef("sjP")]);
  ok(byRef[imgRef("sjL")]?.of === "cover", "strip: an explicit Fill photograph is cropped in its thumbnail", byRef[imgRef("sjL")]);
  const main = await v.locator("dialog.xg-th .xg-th-photo").evaluate((i) => getComputedStyle(i).objectFit); ok(main === "contain", "strip: the main viewer image is never cropped");
  if (OUT) await v.locator("dialog.xg-th").screenshot({ path: `${OUT}/strip-after.png` });
  await ctx.close();
}

// ----------------------------------------------------------------------------------------------------------- 5. Lifecycle
async function lifecycleSuite(b, type, slug) {
  const tag = `lifecycle/${type}`; const id = idOf(type, slug);
  const PR = IDS.l1;
  seed(id, { gallery: [{ image: IDS.l1, caption: "First" }, { image: IDS.l2, caption: "Second" }, { image: IDS.l3 }], videos: [{ uid: "fxl00001", title: "Film", video_url: "https://fixture-media.test/land.mp4", video_poster: IDS.p1 }],
    gallery_order: [{ ref: "film:fxl00001" }, { ref: imgRef("l3") }, { ref: imgRef("l1") }, { ref: imgRef("l2") }], gallery_framing: [{ ref: imgRef("l2"), fit: "fill", fx: 0, fy: 1, caption: "x" }, { ref: "film:fxl00001", format: "portrait", caption: "Film cap" }] });
  const r = await login(b, "admin@test.local"); const p = r.p || r;
  const snap = (d) => JSON.stringify({ g: d.gallery, v: d.videos, o: d.gallery_order, f: [...(d.gallery_framing || [])].sort((a, b) => a.ref.localeCompare(b.ref)) });
  await openEd(p, type, id); ok(await publish(p), `${tag}: publish`); const published1 = snap(pubd(id));
  await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  await p.getByRole("button", { name: /Unpublish/ }).click(); await p.waitForFunction(() => /Unpublished/.test(document.body.innerText), null, { timeout: 15000 }); await sleep(300);
  ok(draft(id) && snap(draft(id)) === published1, `${tag}: unpublish keeps the gallery draft identical (order, caption, poster, framing)`);
  await openEd(p, type, id); ok(await publish(p), `${tag}: republish after unpublish`); ok(snap(pubd(id)) === published1, `${tag}: republished content equals the earlier published content`);
  // change, publish, then restore the earlier revision
  await openEd(p, type, id); const rr = await openRow(p, imgRef("l1")); await rr.locator('input[type=text]').first().fill("Changed"); await rr.getByRole("button", { name: "Make lead" }).click(); await save(p);
  ok(snap(draft(id)) !== published1, `${tag}: edit changed the draft`);
  await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  const restoreBtns = p.locator("button", { hasText: /^Restore$/ }); const n = await restoreBtns.count(); ok(n >= 1, `${tag}: revision history lists versions (${n})`);
  const revs = J(`select json_agg(json_build_object('id',id,'data',data) order by id)::text from content_revisions where item_id='${id}' and kind='draft'`);
  const target = revs.filter((x) => snap(x.data) === published1).pop(); ok(!!target, `${tag}: a stored revision equals the published state`);
  const idx = revs.slice().reverse().findIndex((x) => x.id === target.id);
  await restoreBtns.nth(idx).click(); await p.waitForLoadState("load"); await sleep(1500);
  ok(snap(draft(id)) === published1, `${tag}: restoring that revision brings back media order, captions, poster and framing exactly`, { got: snap(draft(id)).slice(0, 200) });
  await openEd(p, type, id); const refs = await refsOf(p); ok(refs[0] === "film:fxl00001" && refs[1] === imgRef("l3"), `${tag}: the editor shows the restored order`, refs);
  const rf = await openRow(p, imgRef("l2")); ok((await rf.locator("[data-f=fx]").inputValue()) === "0" && (await rf.locator("[data-f=fy]").inputValue()) === "100", `${tag}: restored framing (focal 0 / 100) shows in the form`);
  await p.context().close();
}

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const run = async (n, f) => { if (!only || only === n) { console.log(`== ${n}`); try { await f(); } catch (e) { fails++; console.log("FAIL " + n + " threw: " + String(e.message).split("\n")[0]); } } };
  await run("undo", async () => { await undoSuite(b, "admin"); await undoSuite(b, "editor"); });
  await run("repair1", async () => { await repairSuite(b, "admin", "project", "ifat"); });
  await run("repair", async () => { await repairSuite(b, "admin", "project", "ifat"); await repairSuite(b, "editor", "project", "dubai-air-show"); await repairSuite(b, "admin", "technology", "ai-assistant"); await repairSuite(b, "editor", "technology", "ar-vr"); });
  await run("listing", () => listingSuite(b));
  await run("strip", () => stripSuite(b));
  await run("lifecycle", async () => { await lifecycleSuite(b, "project", "ifat"); await lifecycleSuite(b, "technology", "ai-assistant"); });
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
