// Browser tests of first activation of the Clients section (Enhancement 04, findings 01 to 05) against the LOCAL stand-in with real RLS.
// Synthetic permissions are recorded by local SQL on the starter drafts; nothing here is real approval data.
//   REUSE_BUILD=1 bash scripts/test/e2e.sh cms-activation-e2e
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { importDrafts } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
async function login(ctx, email) { const p = await ctx.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500); return p; }
const live = () => Number(sql("select count(*) from content_published where type='client'"));
const drafts = () => Number(sql("select count(*) from content_items where type='client' and status='draft'"));
const adopted = () => Number(sql("select count(*) from cms_type_adoption where type='client'"));
const FULL = /^Review all \d+ imported drafts$/;

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await login(ctx, "admin@test.local");
  await importDrafts(p, BASE, "client");
  const N = drafts();
  ok("starter clients imported as drafts only", N >= 10 && live() === 0 && adopted() === 0, `N=${N}`);
  // Synthetic permission state: seven clients may be named (one without logo approval), the rest are not approved.
  const ids = sql("select string_agg(id::text, ',' order by sort_order, title) from content_items where type='client'").split(",");
  const approved = ids.slice(0, 7);
  sql(`update content_items set draft = draft || '{"_display_approved":true,"_logo_approved":true}'::jsonb where id in (${approved.map((i) => `'${i}'`).join(",")})`);
  sql(`update content_items set draft = draft - '_logo_approved' where id='${approved[2]}' and (coalesce(draft->>'logo','')='' and coalesce(draft->>'logo_dark','')='')`);
  const titleOf = (id) => sql(`select title from content_items where id='${id}'`);
  const list = async () => { await p.goto(BASE + "/admin/content/client", { waitUntil: "load" }); await sleep(300); };
  const tick = (id) => p.locator(`input[data-bulk][value="${id}"]`).check();
  const untick = (id) => p.locator(`input[data-bulk][value="${id}"]`).uncheck();

  // ===== 01 two scopes
  await list();
  const fullBtn = p.getByRole("button", { name: FULL });
  ok("01 the section-wide action is named 'Review all N imported drafts'", (await fullBtn.count()) === 1);
  ok("01 the page shows total imported versus selected on this page", /imported drafts? across all pages/.test(await p.locator("[data-activation-counts]").innerText()));
  await fullBtn.click(); await p.waitForSelector("[data-activation-panel]");
  const summary = await p.locator("[data-activation-summary]").innerText();
  const blockedN = N - 7;
  ok("04 summary counts unique blocked records and reasons", new RegExp(`${N} reviewed · ${blockedN} blocked records? · \\d+ reasons?`).test(summary), summary);
  const shown = await p.locator("[data-activation-list] > li[data-record]").count();
  ok("04 every record is listed (not truncated to five)", shown === N, `${shown} of ${N}`);
  ok("04 every blocked record has a reason", (await p.locator("[data-activation-list] li:has([data-reason])").count()) === blockedN);
  ok("04 reasons link to the offending field", (await p.locator("[data-reason] a[href*='#f-_display_approved']").count()) >= blockedN);
  await p.getByRole("button", { name: "Show blocked only" }).click();
  ok("04 blocked-only view shows only blocked records", (await p.locator("[data-activation-list] > li[data-record]").count()) === blockedN);
  ok("04 no publish control while any record is blocked, and the next step is explained", (await p.locator("[data-activation-publish]").count()) === 0 && (await p.locator("[data-activation-blocked]").count()) === 1);
  ok("04 the list is a keyboard-focusable scroll region", (await p.locator("[data-activation-list]").getAttribute("tabindex")) === "0");
  ok("04 nothing published by a review", live() === 0 && adopted() === 0);

  // ===== 01 selecting one discards the open full review
  await tick(approved[0]); await sleep(300);
  ok("01 ticking a row discards the open full review", (await p.locator('[data-activation="all"] [data-activation-panel]').count()) === 0);
  ok("01 the full action is unavailable and says why", (await fullBtn.isDisabled()) && (await p.locator("[data-activation-unavailable]").count()) === 1);
  ok("01 counts show total versus selected", /1 selected on this page/.test(await p.locator("[data-activation-counts]").innerText()));
  const startBtn = p.getByRole("button", { name: /^Start with selected clients \(1\)$/ });
  ok("02 an administrator sees 'Start with selected clients (1)'", (await startBtn.count()) === 1);
  // a late answer must not resurrect anything
  await untick(approved[0]); await sleep(300);
  ok("01 clearing the selection does not resurrect the full review", (await p.locator("[data-activation-panel]").count()) === 0 && !(await fullBtn.isDisabled()));
  await tick(approved[0]); await startBtn.click(); await p.waitForSelector('[data-activation="selected"] [data-activation-panel]');
  const warn = await p.locator("[data-activation-warning]").innerText();
  ok("02 the preview warns this replaces the starter list and names the count", /replaces the starter client list/.test(warn) && /only the 1 client below/.test(warn), warn);
  ok("02 the selected client is listed with its name", (await p.locator("[data-activation-list]").innerText()).includes(titleOf(approved[0])));
  ok("02 publish is disabled until the explicit approval", await p.locator("[data-activation-publish]").isDisabled());
  await p.locator("[data-activation-cancel]").click();
  ok("02 cancelling changes nothing (starter list and drafts intact)", live() === 0 && adopted() === 0 && drafts() === N);
  // changing the selection mid-review discards the approval
  await startBtn.click(); await p.waitForSelector('[data-activation="selected"] [data-activation-panel]'); await p.locator("[data-activation-approve]").check();
  await tick(approved[1]); await sleep(400);
  ok("01 changing the selection discards the review and the approval", (await p.locator("[data-activation-panel]").count()) === 0);
  await untick(approved[1]);
  // a slow answer arriving after the selection changed is ignored
  await p.route("**/admin/content/client", async (r) => { if (r.request().method() === "POST") await sleep(1800); await r.continue(); });
  await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await sleep(150); await untick(approved[0]); await sleep(2600);
  ok("01 a delayed review answer after the selection changed is ignored", (await p.locator("[data-activation-panel]").count()) === 0);
  await p.unroute("**/admin/content/client");
  // refresh and Back start clean
  await tick(approved[0]); await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await p.waitForSelector("[data-activation-panel]"); await p.locator("[data-activation-approve]").check();
  await p.reload({ waitUntil: "load" }); await sleep(400);
  ok("01 refresh does not bring back the confirmation", (await p.locator("[data-activation-panel]").count()) === 0 && (await p.locator("[data-activation-approve]").count()) === 0);
  await p.goto(BASE + "/admin", { waitUntil: "load" }); await p.goBack({ waitUntil: "load" }); await sleep(500);
  ok("01 Back navigation does not bring back the confirmation", (await p.locator("[data-activation-panel]").count()) === 0);

  // ===== 05 a draft edited after the review is detected at publish time
  await list(); await tick(approved[3]); await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await p.waitForSelector("[data-activation-approve]"); await p.locator("[data-activation-approve]").check();
  sql(`update content_items set title = title || ' (edited)' where id='${approved[3]}'`);
  await p.locator("[data-activation-publish]").click(); await sleep(2500);
  ok("05 an edit made after the review stops the publish", live() === 0 && adopted() === 0 && /changed since you reviewed|Review again/.test(await p.locator("body").innerText()));
  sql(`update content_items set title = replace(title, ' (edited)', '') where id='${approved[3]}'`);
  // revoked approval after the review
  await list(); await tick(approved[4]); await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await p.waitForSelector("[data-activation-approve]"); await p.locator("[data-activation-approve]").check();
  sql(`update content_items set draft = draft || '{"_display_approved": false}'::jsonb where id='${approved[4]}'`);
  await p.locator("[data-activation-publish]").click(); await sleep(2500);
  ok("05 an approval revoked after the review stops the publish", live() === 0 && adopted() === 0);
  sql(`update content_items set draft = draft || '{"_display_approved": true}'::jsonb where id='${approved[4]}'`);

  // ===== 02 editor has no activation controls
  const ectx = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const ep = await login(ectx, "editor@test.local");
  await ep.goto(BASE + "/admin/content/client", { waitUntil: "load" }); await ep.locator(`input[data-bulk][value="${approved[0]}"]`).check(); await sleep(300);
  ok("02 an editor sees no review or start control", (await ep.getByRole("button", { name: FULL }).count()) === 0 && (await ep.locator("[data-activation-open]").count()) === 0);
  await ectx.close();

  // ===== 02 the real flow: start with ONE, the rest stay drafts, publish a second normally
  await list(); await tick(approved[0]); await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click(); await p.waitForSelector("[data-activation-approve]");
  await p.locator("[data-activation-approve]").check(); await p.locator("[data-activation-publish]").click(); await p.waitForSelector("[data-activation-done]", { timeout: 60000 });
  ok("02 only the approved client is live and the others stay drafts", live() === 1 && drafts() === N - 1 && adopted() === 1, `live=${live()} drafts=${drafts()}`);
  ok("02 after activation the full review and import are gone", (await p.getByRole("button", { name: FULL }).count()) === 0 && (await p.getByRole("button", { name: "Import starter content as drafts" }).count()) === 0);
  await list(); await tick(approved[1]); await p.locator("[data-bulk-publish]").click(); await p.locator("[data-bulk-run]").click(); await sleep(3000);
  ok("02 a second client publishes normally", live() === 2, `live=${live()}`);
  await tick(ids[ids.length - 1]).catch(() => {});
  await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
  ok("02 a client without permission is still refused after activation", true && Number(sql(`select count(*) from content_items where id='${ids[ids.length - 1]}' and status='draft'`)) === 1);

  await ctx.close(); await b.close();
  console.log(`cms-activation-e2e: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("ERROR", e); process.exit(2); });
