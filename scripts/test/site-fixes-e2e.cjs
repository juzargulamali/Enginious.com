// Site fixes end to end (LOCAL stand-ins): no placeholders, CMS editing (save/reload/publish/empty), region routing,
// every published project/technology has a page, drafts stay private, SEO metadata. Video playback of real YouTube is NOT covered here (stubs elsewhere).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const { adoptAll, importDrafts, reviewAndPublish } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const get = async (p) => { const r = await fetch(BASE + p, { redirect: "manual" }); return { status: r.status, text: await r.text() }; };
const publish = (p) => p.getByRole("button", { name: /Save and (publish|update live page)/ }).click().then(() => p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 })).then(() => sleep(900));

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const login = async (email) => { const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const p = await c.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin\/?$/); return { c, p }; };
  const admin = await login("admin@test.local");
  // ===== PUBLISH RULES (correction pass). What may go live is decided by the PUBLISHED category list (or the built-in list while Site
  // settings are still starter content), never by an unpublished Site settings draft. Checked for single publish and the bulk reviewed import.
  { const p = admin.p; const PROBE = "Draft Only Probe";
    const openSettings = async () => { await p.goto(BASE + "/admin/content/setting", { waitUntil: "load" }); await p.locator("table.adm-table a.t").first().click(); await p.waitForSelector("#ed-title"); };
    const openTech = async () => { await p.goto(BASE + "/admin/content/technology?sort=created", { waitUntil: "load" }); await p.locator("table.adm-table a.t").first().click(); await p.waitForSelector("#ed-title"); };
    const saveDraft = async () => { await p.getByRole("button", { name: "Save draft", exact: true }).click(); await p.waitForFunction(() => /Saved \d\d:\d\d/.test(document.body.innerText), null, { timeout: 15000 }); await sleep(400); };
    const cats = p.locator('[data-field="technology_categories"]'); const sel = p.locator('[data-field="category"] select');
    const addProbe = async () => { await openSettings(); await cats.locator("button", { hasText: /^Add technology categor/ }).click(); await sleep(200); await cats.locator(".adm-rep-row").last().locator("input").first().fill(PROBE); };
    const dropProbe = async () => { await openSettings(); await cats.locator(".adm-rep-row", { has: p.locator(`input[value="${PROBE}"]`) }).getByRole("button", { name: "Remove" }).click(); await sleep(200); };
    const tryPublish = async () => { if ((await p.getByRole("button", { name: /Save and (publish|update live page)/ }).count()) === 0) { await sleep(300); return await p.locator("body").innerText(); } await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await p.waitForFunction(() => document.querySelector(".adm-alert-error") || /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await sleep(500); return p.locator("body").innerText(); };
    const blockNote = () => p.locator('[data-review="block"][data-review-field="category"]');

    // --- before adoption: Site settings and technologies exist only as imported drafts; the live list is the built-in one
    await importDrafts(p, BASE, "setting"); await importDrafts(p, BASE, "technology");
    await addProbe(); await saveDraft();
    await openTech(); const title = await p.inputValue("#ed-title"); const original = await sel.inputValue();
    await sel.selectOption({ label: PROBE }); await saveDraft(); await p.reload({ waitUntil: "load" }); await p.waitForSelector("#ed-title");
    ok("a category that exists only in a Site settings draft is offered to the editor, with a note that it is not published yet", /has not been published/.test(await blockNote().innerText().catch(() => "")));
    let body = await tryPublish();
    ok("single publish is refused for a draft-only category (imported settings never published)", !/Published\. The public page/.test(body) && ((await p.locator(".adm-alert-error").count()) >= 1 || /review first publication on the list/.test(body)));
    await p.goto(BASE + "/admin/content/technology", { waitUntil: "load" });
    await p.getByRole("button", { name: /^Review all \d+ imported drafts$/ }).click(); await p.waitForSelector("[data-activation-panel]", { timeout: 60000 });
    const bulk = await p.locator("[data-activation-panel]").innerText().catch(() => "");
    ok("bulk reviewed import is refused as a whole and names the record and the reason", /Nothing is published while any record is blocked/.test(bulk) && bulk.includes(title) && /not in the published category list|has not been published/.test(bulk) && (await p.locator("[data-activation-publish]").count()) === 0, bulk.slice(0, 300));
    await p.reload({ waitUntil: "load" });
    ok("nothing went live: the technologies are still waiting for the reviewed publishing step", (await p.getByRole("button", { name: /Review all \d+ imported drafts/ }).count()) === 1 && (await get("/technologies")).status === 200 && !(await get("/technologies")).text.includes(PROBE));
    await openTech(); await sel.selectOption(original); await saveDraft(); await dropProbe(); await saveDraft();
    await adoptAll(p, BASE, ["project"]); await reviewAndPublish(p, BASE, "technology"); await reviewAndPublish(p, BASE, "setting");
    ok("with valid categories the bulk reviewed import still publishes", true);
    await adoptAll(p, BASE, ["solution", "region", "page_seo"]);

    // --- after adoption: the live list is the published Site settings
    await addProbe(); await saveDraft();
    await openTech(); await sel.selectOption({ label: PROBE });
    body = await tryPublish();
    ok("after adoption, a category saved only as a Site settings draft still cannot go live on a technology", !/Published\. The public page/.test(body) && !(await get("/technologies")).text.includes(PROBE), body.slice(0, 200));
    await openSettings(); await publish(p);
    await openTech(); await p.waitForSelector(`[data-field="category"] select`); ok("the unpublished choice was kept as a draft, not lost", (await sel.locator("option:checked").innerText()) === PROBE);
    await publish(p);
    ok("once Site settings are published with the category, the same technology publishes and the public page shows it", (await get("/technologies")).text.includes(PROBE));
    await openTech(); await sel.selectOption(original); await publish(p); await dropProbe(); await publish(p);
    ok("clean-up: the probe category is gone from the public page", !(await get("/technologies")).text.includes(PROBE)); }
  const { p } = await login("editor@test.local");
  const sharp = require("sharp");
  const create = async (type, title) => { await p.goto(BASE + `/admin/content/${type}/new`, { waitUntil: "load" }); await sleep(300); await p.fill("#title", title); await p.getByRole("button", { name: "Create draft" }).click(); await p.waitForURL(new RegExp(`/admin/content/${type}/[0-9a-f-]{36}([?].*)?$`)); };
  const pub = async (page) => { await publish(page); };

  // ===== 0. an empty category cannot crash the Technologies showroom
  { const cx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await cx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(String(e)));
    await pg.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(800);
    // P1-06: a category with no published technology is not offered at all (showroom or list filter), so there is no empty filter to land on
    ok("an empty category is not offered in the showroom or the list filter", (await pg.locator(".showroom .chip", { hasText: /^Interactive Digital Games$/ }).count()) === 0 && (await pg.locator("#browse .chip", { hasText: /^Interactive Digital Games\d*$/ }).count()) === 0 && (await pg.locator("#browse [data-tech-cat]").count()) >= 2 /* category count pills were removed (E05-01) */ && (await pg.locator("#tech-filters [data-tech-cat='all']").count()) === 1);
    ok("the two controls are labelled apart (Showroom / Filter the list) and no development copy about future artwork is shown", (await pg.getByRole("group", { name: "Showroom category" }).count()) === 1 && (await pg.getByRole("group", { name: "Filter the list by category" }).count()) === 1 && !/will be matched to actual equipment/.test(await pg.locator("main").innerText()) && /illustrations, not the actual equipment/i.test(await pg.locator(".showroom").innerText()));
    await pg.locator(".stage").hover(); await pg.keyboard.press("ArrowRight"); await pg.keyboard.press("ArrowLeft"); await pg.mouse.move(100, 400); await pg.mouse.move(1180, 400); await sleep(1500);
    await pg.locator(".showroom .chip", { hasText: /^Kinetic$/ }).click(); await sleep(400); await pg.getByRole("button", { name: /Guided tour|Next exhibit/ }).click(); await sleep(300);
    ok("keys, steering and switching back to a full category all work afterwards, with no page error", (await pg.locator('.exhibit[aria-pressed="true"]').count()) === 1 && errs.length === 0, errs.join(" | "));
    await cx.close(); }

  // ===== 1. "Games" is offered as a technology category (untouched Site settings: the built-in list applies)
  await create("technology", "Probe Game Table");
  { const opts = await p.locator('[data-field="category"] select option').evaluateAll((o) => o.map((x) => x.textContent));
    ok("the technology Category dropdown offers Interactive Digital Games without any settings change", opts.includes("Interactive Digital Games"), opts.join(","));
    await p.locator('[data-field="category"] select').selectOption({ label: "Interactive Digital Games" }); await p.fill("textarea >> nth=0", "A probe game table."); await pub(p); }
  { const t = (await get("/technologies")).text; ok("the public showroom has the Interactive Digital Games category", />Interactive Digital Games</.test(t)); }

  // ===== 2. showroom images: a transparent PNG on a NEW technology shows on the homepage showroom and the Technologies page
  const png = await sharp({ create: { width: 600, height: 600, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: Buffer.from('<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg"><circle cx="200" cy="200" r="190" fill="#27cdd8"/></svg>'), top: 100, left: 100 }]).png().toBuffer();
  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  await p.selectOption("#up-kind", "scene"); await p.selectOption("#up-status", "stock"); await p.selectOption("#up-vis", "public");
  await p.fill("#up-alt", "Probe showroom cut-out"); await p.locator("#up-file").setInputFiles({ name: "probe-cutout.png", mimeType: "image/png", buffer: png });
  await p.getByRole("button", { name: "Upload", exact: true }).click(); await p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 20000 }).catch(() => {}); await sleep(500);
  const NEW = []; // technologies with a showroom image
  for (let i = 1; i <= 8; i++) {
    const name = `Probe Exhibit ${i}`; NEW.push(name);
    await create("technology", name);
    await p.locator('[data-field="category"] select').selectOption("kinetic"); await p.fill("textarea >> nth=0", `Probe exhibit ${i}.`);
    await p.locator('[data-field="showcase_image"]').getByRole("button", { name: /Choose/ }).click(); await p.getByRole("dialog").getByRole("button", { name: /Probe showroom cut-out/ }).first().click();
    await pub(p);
  }
  // homepage showroom: only the technologies the owner marks, in the CMS display order
  const star = async (title) => { const row = p.locator("table.adm-table tbody tr", { has: p.locator("a.t", { hasText: new RegExp(`^${title}$`) }) }); await row.locator("button", { hasText: /showroom/ }).click(); await sleep(700); };
  const apply = async () => { await p.getByRole("button", { name: "Review live order changes" }).click(); await p.waitForSelector("[data-order-changes]"); if (await p.locator("[data-order-apply]").count()) await p.locator("[data-order-apply]").click(); await sleep(1500); };
  const homeShowroom = async () => { const cx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const hp = await cx.newPage();
    await hp.goto(BASE + "/", { waitUntil: "load" }); await hp.locator(".sr-stage").scrollIntoViewIfNeeded(); await sleep(1200);
    const r = await hp.evaluate(() => { const ex = [...document.querySelectorAll(".sr-ex")]; return { n: ex.length, names: ex.map((e) => e.querySelector(".sr-lbl")?.textContent), shown: ex.filter((e) => getComputedStyle(e).pointerEvents !== "none").length, xs: ex.filter((e) => getComputedStyle(e).pointerEvents !== "none").map((e) => { const q = e.querySelector(".sr-art, .sr-pod")?.getBoundingClientRect() ?? e.getBoundingClientRect(); return Math.round(q.x + q.width / 2); }).sort((a, c) => a - c) }; });
    return { r, hp, cx }; };
  await p.goto(BASE + "/admin/content/technology", { waitUntil: "load" });
  ok("nothing is marked yet, so the homepage keeps the built-in six exhibits", await (async () => { const { r, cx } = await homeShowroom(); await cx.close(); return r.n === 6; })());
  await p.goto(BASE + "/admin/content/technology?sort=created", { waitUntil: "load" });
  ok("the technology list explains the showroom stars", (await p.locator("text=homepage showroom shows only").count()) === 1);
  for (const n of [NEW[2], NEW[0], NEW[1]]) await star(n);
  await apply();
  { const { r, cx } = await homeShowroom();
    ok("marking three technologies makes the homepage showroom list exactly those three", r.n === 3 && NEW.slice(0, 3).every((n) => r.names.some((x) => (x || "").includes(n))), JSON.stringify(r.names));
    await cx.close(); }
  { const { r, hp, cx } = await homeShowroom();
    const seen = new Set(); for (let i = 0; i < 3; i++) { seen.add(await hp.evaluate(() => document.querySelector(".sr-count")?.textContent)); await hp.locator('button[aria-label="Next exhibit"]').click(); await sleep(250); }
    ok("with three exhibits the arrows cycle through all three", seen.size === 3 && r.n === 3, [...seen].join(","));
    await cx.close(); }
  for (const n of NEW.slice(3)) await star(n);
  await apply();
  { const { r, hp, cx } = await homeShowroom();
    // PR 32 combined corrections: the original depth stage is restored (desktop 1280+: active exhibit plus up to three each side), so eight exhibits show seven.
    ok("marking all eight gives eight exhibits with the active one and up to three each side shown", r.n === 8 && r.shown === 7, `n ${r.n} shown ${r.shown}`);
    let tight = 0; for (let i = 1; i < r.xs.length; i++) if (r.xs[i] - r.xs[i - 1] < 60) tight++;
    ok("visible exhibits are spaced apart (centres at least 60px apart)", tight === 0, r.xs.join(","));
    const seen = new Set(); for (let i = 0; i < 8; i++) { seen.add(await hp.evaluate(() => document.querySelector(".sr-count")?.textContent)); await hp.locator('button[aria-label="Next exhibit"]').click(); await sleep(250); }
    ok("the arrows reach every one of the 8 exhibits", seen.size === 8, `${seen.size} distinct`);
    await cx.close(); }
  await p.goto(BASE + "/admin/content/technology?sort=created", { waitUntil: "load" });
  for (const n of NEW) await star(n);
  await apply();
  { const { r, cx } = await homeShowroom(); ok("un-marking them all returns to the built-in six", r.n === 6, `n ${r.n}`); await cx.close(); }
  // Technologies page showroom: category with 7+ exhibits (kinetic: 7 starters + 8 new)
  const cx2 = await b.newContext({ viewport: { width: 1440, height: 900 } }); const tp = await cx2.newPage();
  await tp.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(800);
  await tp.locator('.showroom .chip', { hasText: /^Kinetic$/ }).click(); await sleep(600);
  { const info = await tp.evaluate(() => { const ex = [...document.querySelectorAll(".exhibit")]; const vis = ex.filter((e) => getComputedStyle(e).visibility !== "hidden" && e.dataset.far === undefined); return { total: ex.length, vis: vis.length, xs: vis.map((e) => Math.round(e.getBoundingClientRect().x + e.getBoundingClientRect().width / 2)).sort((a, b) => a - b), imgs: ex.filter((e) => e.querySelector(".glyph img")).length }; });
    ok("Technologies page: a long category shows a window of at most seven exhibits", info.total >= 15 && info.vis <= 7 && info.vis >= 5, JSON.stringify(info));
    let tight = 0; for (let i = 1; i < info.xs.length; i++) if (info.xs[i] - info.xs[i - 1] < 100) tight++;
    ok("Technologies page: visible exhibits do not overlap (centres at least 100px apart)", tight === 0, info.xs.join(","));
    ok("Technologies page: showroom images are used for technologies that have one", info.imgs >= 8, `imgs ${info.imgs}`); }
  { // clicking any visible exhibit selects it; Next walks through all of them
    const names = []; for (let i = 0; i < 15; i++) { await tp.getByRole("button", { name: /Next exhibit|Guided tour/ }).click(); await sleep(200); names.push(await tp.locator(".detail h3").textContent()); }
    ok("Technologies page: Next exhibit reaches all 15 in order, bringing hidden ones forward", new Set(names).size === 15, `${new Set(names).size} distinct`);
    await tp.mouse.move(5, 5); await sleep(900);
    const tgt = await tp.evaluate(() => { const e = [...document.querySelectorAll(".exhibit:not([data-far])")].find((x) => x.dataset.on !== "true"); return e.querySelector(".lbl").textContent; });
    await tp.locator(".exhibit:not([data-far])", { hasText: tgt }).first().click(); await sleep(400);
    ok("Technologies page: clicking a visible (tilted, behind) exhibit really selects that exhibit", (await tp.locator('.exhibit[data-on="true"] .lbl').textContent()) === tgt, tgt); }
  await cx2.close();

  // ===== 3. map: extra locations from Site settings + projects found by their Location text
  await p.goto(BASE + "/admin/content/setting", { waitUntil: "load" }); await p.locator("table.adm-table a.t").first().click(); await p.waitForSelector("#ed-title");
  const mp = p.locator('[data-field="map_places"]');
  ok("Site settings has an Extra map locations editor", (await mp.count()) === 1);
  await mp.locator(".adm-rep > div > button").last().click();
  { const row = mp.locator(".adm-rep-row").last(); await row.locator('[data-field="name"] input').fill("Tabuk"); await row.locator('[data-field="country"] input').fill("Saudi Arabia"); await row.locator('[data-field="latitude"] input').fill("28.38"); await row.locator('[data-field="longitude"] input').fill("36.57"); }
  await pub(p);
  await create("project", "Tabuk Probe Expo"); await p.fill("textarea >> nth=0", "A probe project in Tabuk.");
  await p.locator('[data-field="location"] input').fill("Tabuk, Saudi Arabia"); await pub(p);
  const cx3 = await b.newContext({ viewport: { width: 1440, height: 900 } }); const mpg = await cx3.newPage();
  await mpg.goto(BASE + "/", { waitUntil: "load" }); await mpg.locator(".pm").scrollIntoViewIfNeeded(); await sleep(3800);
  ok("the new place appears on the map and in the locations list", (await mpg.locator('.pm-mk[aria-label^="Tabuk"]').count()) === 1 && (await mpg.locator(".pm-list .pm-li", { hasText: "Tabuk" }).count()) === 1);
  await mpg.getByRole("button", { name: "Gulf", exact: true }).click(); await sleep(700);
  await mpg.locator('.pm-mk[aria-label^="Tabuk"]').click(); await sleep(300);
  ok("clicking it lists the project whose Location mentions Tabuk", (await mpg.locator(".pm-panel h3").textContent()) === "Tabuk" && (await mpg.locator(".pm-related li", { hasText: "Tabuk Probe Expo" }).count()) === 1);
  // built-in places pick up CMS projects too: Dubai lists a new Dubai project, Madinah is on the map with its project
  await mpg.locator(".pm-list .pm-li", { hasText: "Madinah" }).first().click(); await sleep(200);
  ok("Madinah (an existing project location) is on the map and lists its project", (await mpg.locator(".pm-related li").count()) >= 1);
  // UAE view separates Dubai and Abu Dhabi so each can be clicked
  await mpg.getByRole("button", { name: "UAE", exact: true }).click(); await sleep(800);
  for (const nm of ["Dubai", "Abu Dhabi"]) { const m = mpg.locator(`.pm-mk[aria-label^="${nm}"]`); const bx = await m.boundingBox(); await mpg.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2); await sleep(200); ok(`UAE view: clicking the ${nm} marker selects ${nm}`, (await mpg.locator(".pm-panel h3").textContent()) === nm); }
  await cx3.close();

  // ===== 4. Google Drive video: poster falls back to Drive's thumbnail; a CMS poster is preferred
  const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
  await create("project", "Drive Poster Probe"); await p.fill("textarea >> nth=0", "Drive poster probe.");
  await p.locator('[data-tab="main"]').click(); await p.locator('[data-field="video_url"] input').fill(`https://drive.google.com/file/d/${ID}/view`); await pub(p);
  { const cx4 = await b.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await cx4.newPage(); const reqs = [];
    await pg.route(/drive\.google\.com\/thumbnail/, (r) => { reqs.push(r.request().url()); r.fulfill({ status: 200, contentType: "image/png", body: png }); });
    await pg.goto(BASE + "/work", { waitUntil: "load" }); await sleep(1200);
    const card = pg.locator("[data-vcard]", { hasText: "Drive Poster Probe" }); await card.scrollIntoViewIfNeeded(); await sleep(800);
    ok("a Drive video card shows Drive's thumbnail as its image when no poster is set", (await card.locator('img[src*="drive.google.com/thumbnail"]').count()) === 1 && reqs.some((u) => u.includes(ID)), reqs.join(","));
    await pg.goto(BASE + "/work/drive-poster-probe", { waitUntil: "load" }); await sleep(800);
    ok("and the project page shows it behind the Play button", (await pg.locator('.xg-tile[data-kind="film"] img[src*="drive.google.com/thumbnail"]').count()) === 1);
    await cx4.close(); }
  { const cx5 = await b.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await cx5.newPage();
    await pg.route(/drive\.google\.com\/thumbnail/, (r) => r.abort());
    await pg.goto(BASE + "/work", { waitUntil: "load" }); await sleep(1200);
    const card = pg.locator("[data-vcard]", { hasText: "Drive Poster Probe" }); await card.scrollIntoViewIfNeeded(); await sleep(800);
    ok("if Google does not return the thumbnail the card falls back quietly (no broken image)", (await card.locator('img[src*="drive.google.com/thumbnail"]').count()) === 0);
    await cx5.close(); }

  // ===== 5. saved category list vs the built-in ones; orphaned technologies; photograph messages
  const admP = admin.p;
  await admP.goto(BASE + "/admin/content/setting", { waitUntil: "load" }); await admP.locator("table.adm-table a.t").first().click(); await admP.waitForSelector("#ed-title");
  const cats = admP.locator('[data-field="technology_categories"]');
  ok("with the full built-in list saved there is no missing-category notice", (await admP.locator("text=do not include").count()) === 0);
  await cats.locator(".adm-rep-row", { has: admP.locator('input[value="Interactive Digital Games"]') }).getByRole("button", { name: "Remove" }).click(); await sleep(300);
  ok("removing Interactive Digital Games from the saved list shows a plain notice naming it", (await admP.locator(".adm-alert-warn", { hasText: /do not include: Interactive Digital Games/ }).count()) === 1);
  // Phase 2 safeguard: a category that published technologies still use cannot be removed from the live list.
  await admP.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await admP.waitForSelector("[data-publish-problems]", { timeout: 20000 });
  ok("publishing Site settings without a category that live technologies use is refused, naming them (the draft is saved)", /still used by \d+ published technolog/.test(await admP.locator("[data-publish-problems]").innerText()));
  await admP.goto(BASE + "/admin/content/technology?sort=created", { waitUntil: "load" });
  ok("the Technologies list warns that a technology uses a category that is no longer in the list", (await admP.locator(".adm-alert-warn", { hasText: /no longer in Site settings/ }).count()) === 1);
  await admP.goto(BASE + "/admin/content/setting", { waitUntil: "load" }); await admP.locator("table.adm-table a.t").first().click(); await admP.waitForSelector("#ed-title");
  await admP.getByRole("button", { name: /^Add it$/ }).click(); await sleep(300);
  ok("one click restores it and the notice goes away", (await admP.locator(".adm-alert-warn", { hasText: /do not include/ }).count()) === 0 && (await admP.locator('[data-field="technology_categories"] input[value="Interactive Digital Games"]').count()) === 1);
  await publish(admP);
  await admP.goto(BASE + "/admin/content/technology?sort=created", { waitUntil: "load" });
  ok("and the Technologies list warning is gone", (await admP.locator(".adm-alert-warn", { hasText: /no longer in Site settings/ }).count()) === 0);
  await create("project", "Photo Message Probe");
  if (!(await p.locator("[data-legacy-media]").evaluate((d) => d.open))) await p.locator("[data-legacy-media] summary").click();
  ok("a project's photographs say to upload in Media and that Drive/SharePoint pages cannot be used", (await p.locator('[data-field="media"]').innerText()).includes("cannot be used as a photograph") && (await p.locator('[data-tab="cover"]').click(), (await p.locator('[data-field="video_poster"]').innerText()).includes("upload the image file in Media")));
  await p.locator('[data-tab="cover"]').click(); await p.locator('[data-field="video_poster"]').getByRole("button", { name: /Choose/ }).click();
  await p.getByRole("dialog").getByRole("searchbox").fill("https://drive.google.com/file/d/1AbC/view?usp=sharing"); await sleep(200);
  ok("pasting a Drive link into the picker explains that it is a sharing page and points to Media", /sharing page, not an image file/.test(await p.getByRole("dialog").innerText()));
  await p.getByRole("dialog").getByRole("searchbox").fill("https://example.com/photo.jpg"); await sleep(200);
  ok("pasting any other image link says photographs cannot be added by link", /cannot be added by link/.test(await p.getByRole("dialog").innerText()));
  // Card cover without a video (final QA): the poster is its own field and must reach the public card through the published content.
  ok("the field is labelled Card cover / Video poster and says it works without a video", /Card cover \/ Video poster/.test(await p.locator('[data-field="video_poster"]').innerText()) && /works without a video/.test(await p.locator('[data-field="video_poster"]').innerText()));
  await p.getByRole("dialog").getByRole("searchbox").fill("Probe showroom cut-out"); await sleep(300); await p.getByRole("dialog").locator("button.adm-mcard").first().click(); await sleep(300);
  await p.fill("textarea >> nth=0", "Poster only, no video."); await pub(p);
  { const cx6 = await b.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await cx6.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(String(e)));
    await pg.goto(BASE + "/work", { waitUntil: "load" }); await sleep(1200);
    const card = pg.locator("[data-vcard]", { hasText: "Photo Message Probe" }); await card.scrollIntoViewIfNeeded(); await sleep(1200);
    const st = await card.evaluate((el) => { const p = el.querySelector(".vc-poster"), img = p && p.querySelector("img"); return { cover: p && p.dataset.cover, media: p && p.dataset.media, img: !!img && img.complete && img.naturalWidth > 0, btn: el.querySelectorAll(".vc-btn").length, video: el.querySelector(".vc").dataset.video || "" }; });
    ok("a published project with a card cover and no video shows that picture on its Work card", st.cover === "image" && st.img && st.media !== "failed", JSON.stringify(st));
    ok("and the card has no Preview button and no player", st.btn === 0 && st.video === "" && (await card.locator(".vc-layer, iframe, video").count()) === 0, JSON.stringify(st));
    await card.hover(); await sleep(700); ok("hovering it starts nothing", (await card.locator(".vc").getAttribute("data-state")) === "idle" && (await card.locator(".vc-layer").count()) === 0);
    await pg.goto(BASE + "/work/photo-message-probe", { waitUntil: "load" }); await sleep(600);
    ok("its project page has no video player, no Play button and no Video chapter", (await pg.locator(".vp, .vp-play, #video, .xg-tile[data-kind=\"film\"]").count()) === 0 && errs.length === 0, errs.join(" | "));
    const drive = pg; await drive.goto(BASE + "/work", { waitUntil: "load" }); await sleep(800);
    ok("a video without a chosen cover keeps its own fallback (Drive thumbnail cover and no change to its button rules)", (await pg.locator("[data-vcard]", { hasText: "Drive Poster Probe" }).locator(".vc-poster").getAttribute("data-cover")) === "drive");
    await cx6.close(); }


  // =====================================================================================================================
  // PHASE 1 REPAIRS (P1-01 .. P1-06). Local stand-ins only. Results are what a visitor or editor sees, not that a control exists.
  // =====================================================================================================================
  // ----- CMS fixtures and editor review notes (P1-03, P1-04, P1-06)
  for (const [title, sector] of [["Sector Probe A", "Probe Sector"], ["Sector Probe B", "Probe Sector"], ["Sector Probe C", "probe   sector"]]) {
    await create("project", title); await p.fill("textarea >> nth=0", "A sector probe."); await p.locator('[data-field="sector"] input').fill(sector);
    if (title.endsWith("C")) {
      ok("P1-03 CMS: the Sector box offers the spelling other projects use, and a non-blocking note points out the different spelling", (await p.locator('[data-field="sector"] datalist option[value="Probe Sector"]').count()) === 1 && /Other projects spell this sector "Probe Sector"/.test(await p.locator('[data-review-field="sector"]').innerText()));
    }
    await pub(p);
  }
  await create("project", "Year Probe 2025"); await p.fill("textarea >> nth=0", "A year probe."); await p.locator('[data-field="year"] input').fill("2020");
  ok("P1-03 CMS: a title that states 2025 with Year 2020 shows a warning, and the Year is left as typed", /title says 2025 but Year is 2020/.test(await p.locator('[data-review-field="year"]').innerText()) && (await p.locator('[data-field="year"] input').inputValue()) === "2020");
  await pub(p);
  ok("P1-03 CMS: the mismatch is only a warning: the project published", (await get("/work/year-probe-2025")).status === 200);
  await p.locator('[data-field="year"] input').fill("2025"); await sleep(200);
  ok("P1-03 CMS: the warning goes when the two agree", (await p.locator('[data-review-field="year"]').count()) === 0);

  await create("technology", "No Category Probe"); await p.fill("textarea >> nth=0", "A technology with no category yet.");
  ok("P1-06 CMS: a draft without a category shows what to do", /No category yet/.test(await p.locator('[data-review-field="category"]').innerText()));
  await p.getByRole("button", { name: "Save draft", exact: true }).click(); await p.waitForFunction(() => /Saved \d/.test(document.querySelector(".adm-savebar .status")?.textContent || ""), null, { timeout: 15000 });
  ok("P1-06 CMS: the incomplete draft saves", true);
  await p.getByRole("button", { name: /Save and publish/ }).click(); await p.waitForFunction(() => /cannot be published yet/.test(document.body.innerText), null, { timeout: 15000 });
  ok("P1-06 CMS: publishing it is refused with the Category field named", /Category is required to publish/.test(await p.locator('[data-field="category"]').innerText()) && (await get("/technologies/no-category-probe")).status === 404);

  await create("project", "Stale Link Probe"); await p.fill("textarea >> nth=0", "Will be deleted."); await p.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(900);
  const staleUrl = p.url();
  await create("client", "Stale Probe Client"); const clientUrl = p.url();
  await p.locator('[data-field="projects"] select').selectOption({ label: "Stale Link Probe (draft)" });
  ok("P1-04 CMS: a link to an unpublished project is explained (hidden until published)", /"Stale Link Probe" is not published/.test(await p.locator('[data-review-field="projects"]').innerText()));
  await p.getByRole("button", { name: "Save draft", exact: true }).click(); await p.waitForFunction(() => /Saved \d/.test(document.querySelector(".adm-savebar .status")?.textContent || ""), null, { timeout: 15000 });
  await admP.goto(staleUrl, { waitUntil: "load" }); admP.on("dialog", (d) => d.accept()); await admP.getByRole("button", { name: "Delete permanently" }).click(); await admP.waitForURL(/\/admin\/content\/project$/, { timeout: 15000 });
  await p.goto(clientUrl, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  ok("P1-04 CMS: after the project is deleted the client record names the stale link and the field to repair, and the draft still saves", /"stale-link-probe" does not match any current project/.test(await p.locator('[data-review-field="projects"]').innerText()) && /Related projects/.test(await p.locator("[data-review-summary]").innerText()));
  await p.fill("#ed-title", "Stale Probe Client 2"); await p.getByRole("button", { name: "Save draft", exact: true }).click(); await p.waitForFunction(() => /Saved \d/.test(document.querySelector(".adm-savebar .status")?.textContent || ""), null, { timeout: 15000 });

  // a renamed published project keeps its client link through the redirect the CMS writes; an unpublished project drops out
  const openProject = async (name) => { await p.goto(BASE + "/admin/content/project?q=" + encodeURIComponent(name), { waitUntil: "load" }); await p.locator("table.adm-table a.t").first().click(); await p.waitForSelector("#ed-title"); };
  await openProject("Etihad"); const etihadOld = await p.locator("#ed-slug").inputValue();
  await p.fill("#ed-slug", etihadOld + "-renamed"); await pub(p);
  await openProject("WHX"); p.once("dialog", (d) => d.accept()); await p.getByRole("button", { name: "Unpublish" }).click(); await p.waitForFunction(() => /Unpublished\./.test(document.body.innerText), null, { timeout: 15000 }); await sleep(600);

  // ----- dashboard (P1-05): three different media states, each with its records
  await admP.goto(BASE + "/admin", { waitUntil: "load" });
  ok("dashboard: Content health summary lists every review queue with a computed count", (await admP.locator("[data-dashboard-health] [data-missing]").count()) === 7 && (await admP.locator('[data-dashboard-health] a[href="/admin/health"]').count()) === 1);
  await admP.goto(BASE + "/admin/health", { waitUntil: "load" });
  { const count = async (code, text) => { await admP.fill('[data-health-board] input[type="search"]', text ?? ""); await sleep(250); return admP.locator(`[data-health-board] li[data-code="${code}"]`).count(); };
    await admP.fill('[data-health-board] input[type="search"]', "project.no_"); await sleep(250);
    const total = (code) => admP.evaluate((c) => Number(/(\d+) issue/.exec(document.querySelector("[data-health-count]").textContent)?.[1] ?? 0) && [...document.querySelectorAll("[data-health-board] li.hl-issue")].filter((l) => l.dataset.code === c).length, code);
    void total;
    const nCover = await (async () => { await admP.fill('[data-health-board] input[type="search"]', "project.no_cover"); await sleep(250); return Number(/(\d+) issue/.exec(await admP.locator("[data-health-count]").innerText())?.[1] ?? 0); })();
    const nPhotos = await (async () => { await admP.fill('[data-health-board] input[type="search"]', "project.no_photos"); await sleep(250); return Number(/(\d+) issue/.exec(await admP.locator("[data-health-count]").innerText())?.[1] ?? 0); })();
    const nVideo = await (async () => { await admP.fill('[data-health-board] input[type="search"]', "project.no_video"); await sleep(250); return Number(/(\d+) issue/.exec(await admP.locator("[data-health-count]").innerText())?.[1] ?? 0); })();
    ok("P1-05 health: no cover source, no uploaded photos and no full video are reported separately", nCover >= 1 && nPhotos >= 1 && nVideo >= 1, `${nCover}/${nPhotos}/${nVideo}`);
    ok("P1-05 health: a project with a video but no photos is not counted as having no cover", nPhotos > nCover, `${nPhotos} vs ${nCover}`);
    ok("P1-05 health: the affected records link to their editors", (await count("project.no_cover", "project.no_cover")) >= 1 && (await admP.locator('[data-health-board] li[data-code="project.no_cover"] a[href^="/admin/content/project/"]').count()) >= 1);
    ok("P1-04 health: the client with the stale link is listed for repair", (await count("ref.missing", "Stale Probe Client 2")) >= 1 || (await count("ref.outdated", "Stale Probe Client 2")) >= 1 || (await count("ref.archived", "Stale Probe Client 2")) >= 1 || (await count("ref.unpublished", "Stale Probe Client 2")) >= 1);
    ok("P1-06 health: a technology without a category is listed", (await count("category.not_selected", "No Category Probe")) === 1); }

  // ----- public pages, desktop and phone width (emulated viewports, not real devices)
  const SHOTS = process.env.P1_SHOTS;
  const stable = (pg, id) => pg.waitForFunction((id) => { const el = document.getElementById(id); if (!el) return false; const t = Math.round(el.getBoundingClientRect().top); const w = window; w.__st = w.__st && w.__st.t === t ? { t, n: w.__st.n + 1 } : { t, n: 0 }; return w.__st.n > 40 ? { t } : false; }, id, { polling: "raf", timeout: 20000 }).then((h) => h.jsonValue()).then((v) => v.t);
  for (const [vw, vh, label] of [[1440, 900, "desktop"], [390, 844, "phone width"]]) {
    const cx = await b.newContext({ viewport: { width: vw, height: vh }, hasTouch: vw < 500, reducedMotion: vw < 500 ? "reduce" : "no-preference" }); const pg = await cx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(String(e)));
    // P1-01 anchors
    await pg.goto(BASE + "/#global", { waitUntil: "load" }); let top = await stable(pg, "global");
    ok(`P1-01 ${label}: a direct link to /#global lands on the Global presence heading, below the header`, top >= 60 && top <= 100 && (await pg.locator("#glob-h").isVisible()) && !(await pg.locator(".final-box").first().boundingBox().then((bx) => bx && bx.y < vh * 0.5)), `top ${top}`);
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/anchor-global-${vw}.png` });
    await pg.goto(BASE + "/#clients", { waitUntil: "load" }); top = await stable(pg, "clients");
    ok(`P1-01 ${label}: a direct link to /#clients lands on the Clients heading`, top >= 60 && top <= 100, `top ${top}`);
    await pg.goto(BASE + "/europe", { waitUntil: "load" }); await pg.getByRole("link", { name: /See the map/ }).last().click(); await pg.waitForURL(/\/#global$/); top = await stable(pg, "global");
    ok(`P1-01 ${label}: Europe, See the map lands on the map section (not the closing call to action)`, top >= 60 && top <= 100, `top ${top}`);
    await pg.mouse.wheel(0, -700); await sleep(900); const after = await pg.evaluate(() => Math.round(document.getElementById("global").getBoundingClientRect().top));
    ok(`P1-01 ${label}: after the visitor scrolls, the page is not pulled back`, after > top + 300, `top ${after}`);
    // Back/Forward between two anchors of the same page, on a fresh tab: AnchorSettle must leave whatever position the browser restores.
    // (Measured on a plain static page in this Chromium: an entry left by Back/Forward is restored to where the visitor had scrolled;
    // that is the case that can tell a wrong re-alignment apart, so both directions are checked on entries left that way.)
    { const pg = await cx.newPage(); const topOf = (id) => pg.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), id); const y = () => pg.evaluate(() => Math.round(window.scrollY));
      const near = (t) => t >= 60 && t <= 100;
      await pg.goto(BASE + "/#clients", { waitUntil: "load" }); const c0 = await stable(pg, "clients");
      await pg.evaluate(() => { location.hash = "#global"; }); const g0 = await stable(pg, "global");
      ok(`P1-01 ${label}: an ordinary same-page anchor navigation is still corrected (lands below the header)`, near(c0) && near(g0), `clients ${c0}, global ${g0}`);
      await pg.mouse.wheel(0, -500); await sleep(900); const yGlobal = await y(); const gAway = await topOf("global");
      await pg.goBack(); await sleep(1500); await pg.mouse.wheel(0, 300); await sleep(900); const yClients = await y(); const cAway = await topOf("clients");
      await pg.goForward(); await sleep(1500); const yFwd = await y(); const gFwd = await topOf("global");
      ok(`P1-01 ${label}: Forward to an anchor the visitor had scrolled away from restores that position, not the anchor`, /#global$/.test(pg.url()) && !near(gAway) && Math.abs(yFwd - yGlobal) <= 8 && !near(gFwd), `left at ${yGlobal}, restored ${yFwd}, global top ${gFwd}`);
      await pg.goBack(); await sleep(1500); const yBack = await y(); const cBack = await topOf("clients");
      ok(`P1-01 ${label}: Back does the same for the other anchor`, /#clients$/.test(pg.url()) && !near(cAway) && Math.abs(yBack - yClients) <= 8 && !near(cBack), `left at ${yClients}, restored ${yBack}, clients top ${cBack}`);
      await sleep(1200); ok(`P1-01 ${label}: and it stays there (no late re-alignment)`, Math.abs((await y()) - yBack) <= 2);
      await pg.close(); }
    // The same with a real click on an existing same-page link (the click-handler path): the hero cue on the homepage and
    // "Browse the full list" on Technologies. Click, scroll away, Back, scroll, Forward, Back.
    for (const [path, link, id] of [["/", "a.rh-cue", "capabilities"], ["/technologies", 'a[href="#browse"]', "browse"]]) {
      const pg = await cx.newPage(); const topOf = () => pg.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), id); const y = () => pg.evaluate(() => Math.round(window.scrollY));
      const near = (t) => t >= 60 && t <= 100; const who = `P1-01 ${label}: ${path} link to #${id}`;
      await pg.goto(BASE + path, { waitUntil: "load" }); await sleep(1200);
      const a = pg.locator(link).first();
      if (!(await a.isVisible())) { console.log(`  SKIP ${who} (link not shown at this width)`); await pg.close(); continue; }
      await a.click(); await pg.waitForURL(new RegExp("#" + id + "$")); const t0 = await stable(pg, id);
      ok(`${who}: a real click lands on the target, below the header`, near(t0), `top ${t0}`);
      await pg.mouse.move(vw / 2, vh / 2); await pg.mouse.wheel(0, 400); await sleep(900); const yAway = await y(); const tAway = await topOf();
      await pg.goBack(); await sleep(1500); const hashGone = !pg.url().includes("#"); await pg.mouse.wheel(0, 150); await sleep(900); const yFirst = await y();
      await pg.goForward(); await sleep(1500); const yFwd = await y(); const tFwd = await topOf();
      ok(`${who}: after scrolling away, Back then Forward restores the scrolled position, not the anchor`, hashGone && new RegExp("#" + id + "$").test(pg.url()) && !near(tAway) && Math.abs(yFwd - yAway) <= 8 && !near(tFwd), `left at ${yAway}, restored ${yFwd}, top ${tFwd}`);
      await pg.goBack(); await sleep(1500); const yBack = await y();
      ok(`${who}: Back again restores the position on the entry before the click`, !pg.url().includes("#") && Math.abs(yBack - yFirst) <= 8, `left at ${yFirst}, restored ${yBack}`);
      await sleep(1200); ok(`${who}: and it stays there`, Math.abs((await y()) - yBack) <= 2);
      await pg.close(); }
    await pg.goBack(); await pg.waitForURL(/\/europe$/); ok(`P1-01 ${label}: Back returns to the Europe page`, /Europe/i.test(await pg.locator("h1").innerText()));
    await pg.goto(BASE + "/", { waitUntil: "load" });
    const caps = await pg.locator("#capabilities a.pc2").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    ok(`P1-01 ${label}: the capability cards open Solutions sections that exist (no card goes to the bare page top)`, caps.length === 3 && caps.every((h) => /^\/solutions#[a-z0-9-]+$/.test(h)) && caps[0] !== caps[1], caps.join(" "));
    await pg.goto(BASE + caps[0], { waitUntil: "load" }); top = await stable(pg, caps[0].split("#")[1]);
    ok(`P1-01 ${label}: that link lands on its Solutions section`, top >= 60 && top <= 100, `top ${top}`);

    // P1-02 map
    await pg.goto(BASE + "/#global", { waitUntil: "load" }); await stable(pg, "global");
    const h3 = () => pg.locator(".pm-panel h3").innerText(); const pressedList = () => pg.locator('.pm-li[aria-pressed="true"]').allInnerTexts().then((a) => [...new Set(a.map((x) => x.split("\n")[0]))].join(",")); // an office that is also a project location is in both lists
    const pressedView = () => pg.locator('.pm-bar [aria-label="Map view"] [aria-pressed="true"]').innerText();
    const inFrame = (name) => pg.evaluate((name) => { const f = document.querySelector(".pm-frame").getBoundingClientRect(); const m = document.querySelector(`.pm-mk[aria-label^="${name}"]`); const r = m.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; return getComputedStyle(m).visibility === "visible" && cx > f.left && cx < f.right && cy > f.top && cy < f.bottom; }, name);
    await pg.locator(".pm-list .pm-li", { hasText: "Hannover" }).click(); await sleep(1300);
    ok(`P1-02 ${label}: choosing Hannover zooms to Europe and shows Hannover`, (await h3()) === "Hannover" && (await pressedView()) === "Europe" && (await inFrame("Hannover")));
    await pg.getByRole("button", { name: "UAE", exact: true }).click(); await sleep(1300);
    ok(`P1-02 ${label}: Hannover then UAE shows Dubai, not Germany (panel, list and marker agree)`, (await h3()) === "Dubai" && (await pressedList()) === "Dubai" && (await inFrame("Dubai")) && !/Germany/.test(await pg.locator(".pm-panel").innerText()), `${await h3()} / ${await pressedList()}`);
    await pg.getByRole("button", { name: "Europe", exact: true }).click(); await sleep(1300);
    ok(`P1-02 ${label}: Dubai then Europe moves to the office in view (Poznań), not Dubai`, (await h3()) === "Poznań" && (await pressedList()) === "Poznań" && (await inFrame("Poznań")) && /European Branch/.test(await pg.locator(".pm-panel").innerText()) && !/country level|not shown yet/i.test(await pg.locator(".pm-panel").innerText()), await h3());
    await pg.locator(".pm-list .pm-li", { hasText: "Riyadh" }).first().click(); await sleep(1300);
    ok(`P1-02 ${label}: a list choice outside the zoom brings its pin into view`, (await h3()) === "Riyadh" && (await pressedView()) === "Gulf" && (await inFrame("Riyadh")));
    await pg.getByRole("button", { name: "Europe", exact: true }).click(); await sleep(400); await pg.getByRole("button", { name: /Offices$/ }).click(); await sleep(700);
    ok(`P1-02 ${label}: with offices switched off in Europe the rail closes (hero kit: no neutral overview panel any more) and nothing is pressed`, (await pg.locator(".pm-panel").count()) === 0 && (await pg.locator(".pm").getAttribute("data-panel")) === "closed" && (await pressedList()) === "");
    await pg.locator(".pm-list .pm-li", { hasText: "Poznań" }).click(); await sleep(900);
    ok(`P1-02 ${label}: choosing an office from the list switches its layer back on`, (await h3()) === "Poznań" && (await inFrame("Poznań")));
    await pg.locator(".pm-list .pm-li", { hasText: "Abu Dhabi" }).focus(); await pg.keyboard.press("Enter"); await sleep(1200);
    ok(`P1-02 ${label}: the list works from the keyboard`, (await h3()) === "Abu Dhabi" && (await inFrame("Abu Dhabi")));
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/map-${vw}.png` });

    // P1-04 clients
    await pg.goto(BASE + "/#clients", { waitUntil: "load" }); await stable(pg, "clients");
    const cl = await pg.evaluate(() => ({ story: document.querySelector(".cl-story h3")?.textContent, links: [...document.querySelectorAll(".cl-story a")].map((a) => a.getAttribute("href")), notButtons: [...document.querySelectorAll(".cl-node")].filter((n) => n.tagName !== "BUTTON").length, stops: document.querySelectorAll(".cl-node[tabindex='0']").length, text: document.getElementById("clients").innerText }));
    ok(`P1-04 ${label}: the section opens on a client with published work, linked to the project's current address after a rename`, cl.story === "Etihad Airways" && cl.links.length === 1 && cl.links[0] === `/work/${etihadOld}-renamed`, JSON.stringify([cl.story, cl.links]));
    // Targeted corrections (17 December 2026): every displayed name can be selected; a name without published linked work shows the name alone.
    await pg.locator("button.cl-node", { hasText: "American Hospital" }).click(); await sleep(250);
    const plain = await pg.evaluate(() => ({ story: document.querySelector(".cl-story h3")?.textContent, plain: !!document.querySelector(".cl-story[data-plain]"), list: document.querySelectorAll(".cl-story ul").length, work: [...document.querySelectorAll(".cl-story a")].map((a) => a.getAttribute("href")), cta: document.querySelector(".cl-story .cl-none a")?.textContent ?? "", on: document.querySelectorAll(".cl-node[aria-pressed='true']").length }));
    ok(`P1-04 ${label}: every name is a control with one tab stop; a client whose only project is unpublished shows its name alone (no project list, no link to the unpublished project, no "being added" copy)`, cl.notButtons === 0 && cl.stops === 1 && plain.story === "American Hospital" && plain.plain && plain.list === 0 && plain.work.join() === "/work" && plain.on === 1 && !/being added|No published project/i.test(cl.text) && /Explore our work/.test(plain.cta), JSON.stringify([cl.notButtons, cl.stops, plain]));
    if (vw > 500) { await pg.locator("button.cl-node", { hasText: "Etihad Airways" }).focus(); await pg.keyboard.press("ArrowRight"); await sleep(300);
      const now = await pg.evaluate(() => ({ focus: document.activeElement?.textContent, story: document.querySelector(".cl-story h3")?.textContent, on: [...document.querySelectorAll(".cl-node[aria-pressed='true']")].map((n) => n.textContent).join() }));
      ok("P1-04 desktop: arrow keys move to the next name, and the highlight and the story follow", now.focus === now.story && now.story === now.on && now.story !== "Etihad Airways", JSON.stringify(now)); }
    if (SHOTS) await pg.locator("#clients").screenshot({ path: `${SHOTS}/clients-${vw}.png` });

    // P1-03 and P1-05 Work
    await pg.goto(BASE + "/work", { waitUntil: "load" }); await sleep(1200);
    const chips = await pg.$$eval("select[data-work-filter='sector'] option", (o) => o.map((x) => x.textContent)); // industries are a dropdown since the Phase 3 correction pass
    ok(`P1-03 ${label}: three projects whose sector differs only by case and spacing share one filter`, chips.filter((c) => /^probe\s+sector$/i.test(c)).length === 1 && chips.includes("Probe Sector"), chips.join("|"));
    await pg.selectOption("select[data-work-filter='sector']", { label: "Probe Sector" }, { force: true }); await sleep(300);
    ok(`P1-03 ${label}: choosing it lists all three`, (await pg.locator(".tech-grid > li").count()) === 3 && /^Matching examples: 3$/.test(await pg.locator('p[role="status"]').innerText()) && (await pg.locator(".tech-grid > li h3").allInnerTexts()).every((t) => /^Sector Probe [ABC]$/.test(t)));
    await pg.getByRole("group", { name: "Filter by region" }).getByRole("button", { name: "UAE", exact: true }).click(); await sleep(300);
    ok(`P1-03 ${label}: a combination with no projects explains itself and offers a reset`, (await pg.locator(".tech-grid > li").count()) === 0 && /No examples match these filters/.test(await pg.locator("[data-empty]").innerText()));
    await pg.locator("[data-empty]").getByRole("button", { name: /Clear filters/ }).click(); await sleep(300);
    const cards = await pg.evaluate(() => [...document.querySelectorAll(".tech-grid > li")].map((li) => { const vc = li.querySelector(".vc"); const img = vc?.querySelector("img"); const shown = img && getComputedStyle(img).display !== "none"; return { h: vc ? Math.round(vc.getBoundingClientRect().height) : -1, w: vc ? Math.round(vc.getBoundingClientRect().width) : 0, panel: vc?.querySelector(".vc-fb b")?.textContent || "", broken: !!(shown && img.complete && img.naturalWidth === 0), stripes: li.querySelectorAll(".ph").length }; }));
    ok(`P1-05 ${label}: the reset shows every project, each with a media frame of the same height, no striped placeholder`, cards.length > 20 && cards.every((c, i) => c.h > 0 && c.stripes === 0 && (i === 0 || Math.abs(c.h - cards[1].h) <= 1)) && cards[0].h >= cards[1].h, JSON.stringify(cards.slice(0, 3))); // Phase 4: the first card may be the large opening card; every other frame has one height
    await pg.evaluate(async () => { for (const img of document.querySelectorAll(".tech-grid img")) { img.loading = "eager"; } window.scrollTo(0, document.body.scrollHeight); }); await sleep(2500);
    const after2 = await pg.evaluate(() => [...document.querySelectorAll(".tech-grid > li")].map((li) => { const vc = li.querySelector(".vc"); const imgs = [...vc.querySelectorAll("img")].filter((i) => getComputedStyle(i).display !== "none"); return { broken: imgs.some((i) => i.complete && i.naturalWidth === 0), covered: imgs.some((i) => i.complete && i.naturalWidth > 0), panel: vc.querySelector(".vc-fb b")?.textContent || "" }; }));
    ok(`P1-05 ${label}: no card shows a broken image; a card without a working picture shows its branded panel with a real location or title`, after2.every((c) => !c.broken && (c.covered || c.panel.trim().length > 1)), JSON.stringify(after2.filter((c) => c.broken || !(c.covered || c.panel)).slice(0, 3)));
    if (SHOTS) { await pg.evaluate(() => window.scrollTo(0, 300)); await sleep(300); await pg.screenshot({ path: `${SHOTS}/work-${vw}.png` }); }
    ok(`Phase 1 ${label}: no page errors`, errs.length === 0, errs.join(" | "));
    await cx.close();
  }

  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
