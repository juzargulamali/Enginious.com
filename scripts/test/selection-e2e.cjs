// PR #29 review §2: selecting a page on phones and honest checkbox state. Real user-facing controls by accessible name; no forced clicks,
// no DOM changes (state is only READ). Synthetic local data. Output: $SEL_OUT (default /tmp/claude-0/e04/review2/selection).
//   REUSE_BUILD=1 bash scripts/test/e2e.sh selection-e2e
const { chromium } = require("playwright");
const fs = require("fs");
const { sql } = require("./lib-fixtures.cjs");
const { importDrafts } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const OUT = process.env.SEL_OUT || "/tmp/claude-0/e04/review2/selection";
fs.mkdirSync(OUT + "/screens", { recursive: true }); fs.mkdirSync(OUT + "/video", { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log("  PASS", m); } else { fail++; console.log("  FAIL", m, x ?? ""); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WIDTHS = [320, 390, 760, 761, 768, 1440];
async function login(ctx) { const p = await ctx.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin(?!\/login)/, { timeout: 20000 }); return p; }
const master = (p) => p.getByRole("checkbox", { name: /^Select this page \(\d+ rows\)$/ });
const rowBoxes = (p) => p.getByRole("checkbox", { name: /^Select (?!this page)/ });
const state = async (p) => { const m = master(p); const rows = rowBoxes(p); const n = await rows.count(); if ((await m.count()) === 0) return { masters: 0, checked: false, mixed: false, rows: n, on: 0 }; let on = 0; for (let i = 0; i < n; i++) if (await rows.nth(i).isChecked()) on++; return { masters: await m.count(), checked: await m.first().isChecked(), mixed: await m.first().evaluate((e) => e.indeterminate), rows: n, on }; };
const bar = (p) => p.locator("[data-bulk-count]");
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const setupCtx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const sp = await login(setupCtx);
  await importDrafts(sp, BASE, "client");
  sql(`update content_items set draft = draft || '{"_display_approved":true}'::jsonb where id in (select id from content_items where type='client' order by sort_order, title limit 12)`);

  for (const w of WIDTHS) {
    console.log(`== width ${w}`);
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, hasTouch: false }); const p = await login(ctx);
    await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
    let s = await state(p);
    ok(s.masters === 1 && s.rows === 20, `${w}: exactly one accessible 'Select this page (20 rows)' control and 20 row controls`, JSON.stringify(s));
    if (s.masters !== 1) { await p.screenshot({ path: `${OUT}/screens/list-${w}-NO-CONTROL.png` }); await ctx.close(); continue; }   // nothing further can be tested without the control
    ok(await master(p).first().isVisible(), `${w}: the control is visible`);
    const card = w <= 760;
    ok((await p.locator("table.adm-table thead").isVisible()) === !card, `${w}: ${card ? "card layout (table header hidden)" : "table layout (header shown)"}`);
    ok((await p.getByText(/Only the rows shown on this page/).first().isVisible()) === card || !card, `${w}: page-only and ${50}-row scope text ${card ? "visible" : "not needed in the header layout (tooltip on the control)"}`);
    ok(await noOverflow(p), `${w}: no horizontal scroll`);
    await p.screenshot({ path: `${OUT}/screens/list-${w}-initial.png`, fullPage: false });
    // select all -> everything ticked, count shown, master ticked
    await master(p).first().check(); s = await state(p);
    ok(s.on === 20 && s.checked && !s.mixed, `${w}: select page ticks all 20 rows and the control reads ticked`, JSON.stringify(s));
    ok(/^20 selected$/.test(await bar(p).innerText()), `${w}: bar says 20 selected`);
    await p.screenshot({ path: `${OUT}/screens/list-${w}-all.png` });
    // untick one -> mixed
    await rowBoxes(p).nth(3).uncheck(); s = await state(p);
    ok(s.on === 19 && !s.checked && s.mixed, `${w}: untick one -> mixed (indeterminate), 19 selected`, JSON.stringify(s));
    ok(/^19 selected$/.test(await bar(p).innerText()), `${w}: bar says 19 selected`);
    await p.screenshot({ path: `${OUT}/screens/list-${w}-mixed.png` });
    // retick -> all
    await rowBoxes(p).nth(3).check(); s = await state(p);
    ok(s.on === 20 && s.checked && !s.mixed, `${w}: retick -> ticked again, not mixed`, JSON.stringify(s));
    // clear
    await p.getByRole("button", { name: "Clear" }).click(); s = await state(p);
    ok(s.on === 0 && !s.checked && !s.mixed && (await bar(p).count()) === 0, `${w}: Clear empties rows and the control, bar gone`, JSON.stringify(s));
    // manual tick of every row -> control becomes ticked
    for (let i = 0; i < 20; i++) await rowBoxes(p).nth(i).check();
    s = await state(p); ok(s.on === 20 && s.checked && !s.mixed, `${w}: ticking all 20 rows one by one ticks the control`, JSON.stringify(s));
    await master(p).first().uncheck(); s = await state(p); ok(s.on === 0 && !s.checked && !s.mixed, `${w}: unticking the control clears every row`, JSON.stringify(s));
    // one row: mixed; stale review never survives a change
    await rowBoxes(p).nth(0).check(); s = await state(p); ok(s.on === 1 && s.mixed && !s.checked, `${w}: one row -> mixed`, JSON.stringify(s));
    await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await p.waitForSelector("[data-activation-panel]");
    await rowBoxes(p).nth(1).check();
    ok(await p.locator("[data-activation-panel]").count() === 0 && await p.locator("[data-activation-publish]").count() === 0, `${w}: changing the selection discards an open review (approval cannot carry over)`);
    ok(await p.getByRole("button", { name: /^Start with selected clients \(2\)$/ }).isVisible(), `${w}: the start button now says (2) and must be reviewed again`);
    ok(Number(sql("select count(*) from content_published where type='client'")) === 0, `${w}: nothing was published by any of this`);
    // switch page: new page, nothing ticked, control reflects it
    await p.getByRole("link", { name: /Next/ }).first().click(); await p.waitForURL(/page=2/); await sleep(400);
    s = await state(p); ok(s.on === 0 && !s.checked && !s.mixed && s.rows === 15 && (await bar(p).count()) === 0, `${w}: page 2 starts with nothing selected (15 rows), control empty`, JSON.stringify(s));
    ok((await master(p).first().getAttribute("aria-label")) === "Select this page (15 rows)", `${w}: control names the 15 rows of this page`);
    await master(p).first().check(); s = await state(p); ok(s.on === 15 && s.checked, `${w}: select page on page 2 ticks only its 15 rows`, JSON.stringify(s));
    // Back to page 1: whatever the browser restores, the control and rows agree and the bar matches
    await p.goBack(); await p.waitForURL((u) => !/page=2/.test(u.toString())); await sleep(600);
    s = await state(p); const shown = (await bar(p).count()) ? Number((await bar(p).innerText()).split(" ")[0]) : 0;
    ok((s.on === 0 ? !s.checked && !s.mixed : s.on === s.rows ? s.checked : s.mixed) && shown === s.on, `${w}: after Back the control, rows and count agree (${s.on} ticked)`, JSON.stringify({ s, shown }));
    // filter change
    await p.goto(BASE + "/admin/content/client?show=blocked", { waitUntil: "load" }); s = await state(p);
    ok(s.on === 0 && !s.checked && !s.mixed, `${w}: a filter change starts clean`, JSON.stringify(s));
    // keyboard: Space on the focused control toggles it
    await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
    await master(p).first().focus(); await p.keyboard.press("Space"); s = await state(p); ok(s.on === 20 && s.checked, `${w}: keyboard Space on the control selects the page`, JSON.stringify(s));
    await p.keyboard.press("Space"); s = await state(p); ok(s.on === 0 && !s.checked, `${w}: Space again clears it`, JSON.stringify(s));
    // enlarged text (200%)
    await p.addStyleTag({ content: "html{font-size:200% !important}" }); await sleep(200);
    ok(await master(p).first().isVisible() && await noOverflow(p), `${w}: with text at 200% the control stays visible and nothing scrolls sideways`);
    await p.screenshot({ path: `${OUT}/screens/list-${w}-text200.png` });
    await ctx.close();
  }

  // other shared content lists and the empty list
  console.log("== other lists");
  await importDrafts(sp, BASE, "technology");
  for (const w of [390, 1440]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await login(ctx);
    await p.goto(BASE + "/admin/content/technology", { waitUntil: "load" }); let s = await state(p);
    ok(s.masters === 1 && s.rows > 0, `technology @${w}: the same control and one control per layout (${s.rows} rows)`, JSON.stringify(s));
    await master(p).first().check(); s = await state(p); ok(s.on === s.rows && s.checked && !s.mixed && s.rows <= 50, `technology @${w}: select page ticks every row (${s.rows}; a page never holds more than 50)`, JSON.stringify(s));
    ok((await p.locator("[data-bulk-cap]").count()) === 0, `technology @${w}: a full page is within the 50-record limit, no cap warning`);
    await rowBoxes(p).nth(0).uncheck(); s = await state(p); ok(s.on === s.rows - 1 && s.mixed, `technology @${w}: mixed after one untick`, JSON.stringify(s));
    await p.goto(BASE + "/admin/content/technology?q=zzzz-no-such-record", { waitUntil: "load" }); s = await state(p);
    ok(s.masters === 0 && s.rows === 0 && (await bar(p).count()) === 0 && /No matches/.test(await p.locator("main").innerText()), `technology @${w}: no rows -> no control, no bar, clear empty message`, JSON.stringify(s));
    await ctx.close();
  }

  // touch simulation on a phone
  console.log("== touch (390)");
  { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const p = await login(ctx);
    await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
    await master(p).first().tap(); let s = await state(p); ok(s.on === 20 && s.checked && !s.mixed, "touch: tapping the control selects the page", JSON.stringify(s));
    const box = await master(p).first().boundingBox(); ok(box.width >= 20 && box.height >= 20, "touch: the box is a usable size", JSON.stringify(box));
    const lab = await p.locator(".bulk-all-card label").boundingBox(); ok(lab.height >= 44, "touch: the tap row is at least 44px high", JSON.stringify(lab));
    await rowBoxes(p).nth(0).tap(); s = await state(p); ok(s.on === 19 && s.mixed, "touch: unticking a row makes the control mixed", JSON.stringify(s));
    await ctx.close(); }

  // resize while selected: one control at all times and it keeps its state
  console.log("== resize");
  { const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await login(ctx);
    await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
    await master(p).first().check(); await rowBoxes(p).nth(5).uncheck();
    for (const w of [390, 761, 760, 1440, 320]) { await p.setViewportSize({ width: w, height: 900 }); await sleep(250); const s = await state(p); ok(s.masters === 1 && s.on === 19 && s.mixed && !s.checked, `resize to ${w}: still one control, 19 selected, mixed`, JSON.stringify(s)); }
    await ctx.close(); }

  // after the first activation: ordinary publication, failures, retry (state stays honest, nothing runs by itself)
  console.log("== one-client activation, cancel, then ordinary publication with failures and retry");
  { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, recordVideo: { dir: OUT + "/video", size: { width: 390, height: 844 } } }); const p = await login(ctx);
    await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
    const first = sql("select title from content_items where type='client' order by sort_order, title limit 1");
    await p.getByRole("checkbox", { name: `Select ${first}` }).check();
    await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await p.waitForSelector("[data-activation-panel]");
    await p.locator("[data-activation-cancel]").click();
    ok(Number(sql("select count(*) from content_published where type='client'")) === 0 && (await p.locator("[data-activation-panel]").count()) === 0, "cancel: nothing published, panel closed");
    await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await p.waitForSelector("[data-activation-panel]"); await sleep(1000);
    await p.locator("[data-activation-approve]").check(); await p.locator("[data-activation-publish]").click();
    await p.waitForFunction(() => document.querySelector("[data-activation-done], [data-bulk-publish]") || /live/i.test(document.body.innerText), null, { timeout: 60000 }); await sleep(1500);
    ok(Number(sql("select count(*) from content_published where type='client'")) === 1 && Number(sql("select count(*) from cms_type_adoption where type='client'")) === 1, "first publication: exactly one client is live and Clients is active");
    await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
    await master(p).first().tap(); let s = await state(p); ok(s.on === 20 && s.checked, "ordinary: select page ticks 20 after activation", JSON.stringify(s));
    await p.getByRole("button", { name: "Publish selected" }).tap();
    await p.waitForSelector("[data-bulk-confirm]"); ok(Number(sql("select count(*) from content_published where type='client'")) === 1, "ordinary: opening the confirmation publishes nothing");
    await p.locator("[data-bulk-run]").tap(); await p.waitForSelector("[data-bulk-results]", { timeout: 60000 });
    const done = Number(sql("select count(*) from content_published where type='client'"));
    const failed = await p.locator('[data-bulk-outcome="failed"]').count();
    ok(done > 1 && failed > 0, `ordinary: publication ran only after confirm; ${done - 1} newly live, ${failed} refused (no permission)`, JSON.stringify({ done, failed }));
    ok((await rowBoxes(p).count()) > 0 && (await state(p)).on === 0 && !(await state(p)).checked, "after the action the boxes are cleared and the control is empty", JSON.stringify(await state(p)));
    await p.screenshot({ path: `${OUT}/screens/ordinary-results-390.png` });
    await p.getByRole("button", { name: /^Retry failed only/ }).tap(); await sleep(500);
    s = await state(p);
    ok(s.on === failed && s.mixed && !s.checked, `retry: only the ${failed} failed rows are ticked and the control is mixed`, JSON.stringify(s));
    ok(await p.locator("[data-bulk-confirm]").count() === 1 && Number(sql("select count(*) from content_published where type='client'")) === done, "retry: asks for confirmation again and publishes nothing by itself");
    await p.getByRole("button", { name: "Cancel" }).first().tap();
    await ctx.close(); }

  console.log(`\nselection-e2e: ${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
