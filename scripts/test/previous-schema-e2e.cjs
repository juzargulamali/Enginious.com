// Compatibility: the NEW application code against the PREVIOUS database schema (the Enhancement 04 migration NOT applied).
// Run with the migration skipped:   SKIP_MIGRATION=20261221000000 REUSE_BUILD=1 bash scripts/test/e2e.sh previous-schema-e2e
// Expectations: selected start is disabled with a setup message and publishes NOTHING (never falls back to publishing everything);
// other sections' review and publish keep working; ordinary publishing of a single record is unaffected.
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { importDrafts, reviewAndPublish } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
const live = () => Number(sql("select count(*) from content_published where type='client'"));
const adopted = () => Number(sql("select count(*) from cms_type_adoption where type='client'"));

(async () => {
  ok("precondition: the new function is NOT installed in this database", sql("select count(*) from pg_proc where proname='cms_start_clients'") === "0");
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500);
  await importDrafts(p, BASE, "client");
  sql(`update content_items set draft = draft || '{"_display_approved":true,"_logo_approved":true}'::jsonb where type='client'`);
  const id = sql("select id from content_items where type='client' order by sort_order, title limit 1");
  await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
  await p.locator(`input[data-bulk][value="${id}"]`).check();
  await p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click();
  await p.waitForSelector("[data-activation-setup], [data-activation-error], [data-activation-panel]", { timeout: 30000 });
  await sleep(500);
  const body = await p.locator("body").innerText();
  ok("selected start: a setup message is shown", (await p.locator("[data-activation-setup]").count()) === 1 || /not installed|pending CMS migration/i.test(body), body.slice(0, 200));
  ok("selected start: no publish button is offered", (await p.locator("[data-activation-publish]").count()) === 0);
  ok("selected start: nothing was published and the section did not switch", live() === 0 && adopted() === 0);
  // Full review still publishes the whole reviewed set through the legacy path, as before (every draft passes here).
  await p.goto(BASE + "/admin/content/client", { waitUntil: "load" });
  await p.getByRole("button", { name: /^Review all \d+ imported drafts$/ }).click();
  await p.waitForSelector("[data-activation-panel], [data-activation-error]", { timeout: 60000 });
  const full = await p.locator("[data-activation-panel]").count();
  ok("full review: still opens (legacy flow)", full === 1);
  if (full) { await p.locator("[data-activation-approve]").check(); await p.locator("[data-activation-publish]").click(); await p.waitForSelector("[data-activation-done], [data-activation-error]", { timeout: 60000 }); await sleep(500); ok("full review: publishes and adopts through the previous schema", live() > 0 && adopted() === 1, `live=${live()} adopted=${adopted()}`); }
  // Another section is unaffected.
  await importDrafts(p, BASE, "technology");
  sql(`update content_items set draft = draft || '{"category":"kinetic"}'::jsonb where type='technology' and draft->>'category' is null`);
  await reviewAndPublish(p, BASE, "technology").then(() => ok("technology review and publish unaffected", Number(sql("select count(*) from content_published where type='technology'")) > 0), (e) => ok("technology review and publish unaffected", false, String(e).slice(0, 200)));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
