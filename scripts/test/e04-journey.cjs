// Enhancement 04: recorded journey and step counts (synthetic local data only). Every user action goes through A(), so the counts are measured.
//   selected first activation -> ordinary publishing -> a blocked case -> a cancelled case, then the workflow measurements.
//   REUSE_BUILD=1 bash scripts/test/e2e.sh e04-journey
const { chromium } = require("playwright");
const fs = require("fs");
const { sql } = require("./lib-fixtures.cjs");
const { importDrafts } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const OUT = process.env.E04_OUT || "/tmp/claude-0/e04/evidence";
fs.mkdirSync(OUT + "/video", { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
const counts = {}; let cur = null;
const start = (name) => { cur = name; counts[name] = { actions: 0, pageLoads: 0, steps: [] }; };
const A = async (desc, fn) => { counts[cur].actions++; counts[cur].steps.push(desc); return fn(); };
const L = async (desc, fn) => { counts[cur].pageLoads++; counts[cur].steps.push("(page) " + desc); return fn(); };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const setup = await b.newContext({ viewport: { width: 1280, height: 800 } }); const sp = await setup.newPage();
  await sp.goto(BASE + "/admin/login"); await sp.fill("#email", "admin@test.local"); await sp.fill("#password", "correct-horse-battery"); await sp.click('button[type="submit"]'); await sleep(1500);
  await importDrafts(sp, BASE, "client");
  const ids = sql("select string_agg(id::text, ',' order by sort_order, title) from content_items where type='client'").split(",");
  sql(`update content_items set draft = draft || '{"_display_approved":true,"_logo_approved":true}'::jsonb where id in (${ids.slice(0, 7).map((i) => `'${i}'`).join(",")})`);
  await setup.close();

  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT + "/video", size: { width: 1280, height: 800 } } });
  const p = await ctx.newPage();
  await p.goto(BASE + "/admin/login"); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500);

  // 1. ONE client, selected first activation
  start("one client: start with one selected client");
  await L("open Clients", () => p.goto(BASE + "/admin/content/client", { waitUntil: "load" }));
  await A("tick the client", () => p.locator(`input[data-bulk][value="${ids[0]}"]`).check());
  await A("press Start with selected clients (1)", () => p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click());
  await p.waitForSelector("[data-activation-panel]"); await sleep(800);
  await A("tick 'I reviewed'", () => p.locator("[data-activation-approve]").check());
  await A("press Publish 1 and switch to the CMS", () => p.locator("[data-activation-publish]").click());
  await p.waitForSelector("[data-activation-done]"); await sleep(900);
  ok("exactly one client is live and the section is on the CMS", Number(sql("select count(*) from content_published where type='client'")) === 1 && sql("select count(*) from cms_type_adoption where type='client'") === "1");
  ok("every other draft is still private", Number(sql("select count(*) from content_items where type='client' and status='draft'")) >= 30);

  // 2. ordinary publishing after the start
  start("ordinary publish of a second client");
  await L("open the second approved client", () => p.goto(BASE + `/admin/content/client/${ids[1]}`, { waitUntil: "load" }));
  await A("press Save and publish", () => p.getByRole("button", { name: /Save and (publish|update live page)/ }).click());
  await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 });
  ok("ordinary publishing works after the start", Number(sql("select count(*) from content_published where type='client'")) === 2);

  // 3. blocked case: an unapproved client selected -> reasons shown, nothing offered
  sql("delete from cms_type_adoption where type='client'"); sql("delete from content_published where type='client'"); sql("select set_config('app.cms_internal','1',false); update content_items set status='draft', published_version=null where type='client'");
  start("blocked case: a client without name permission");
  await L("open Clients", () => p.goto(BASE + "/admin/content/client", { waitUntil: "load" }));
  await A("tick a client with no permission recorded", () => p.locator(`input[data-bulk][value="${ids[10]}"]`).check());
  await A("press Start with selected clients (1)", () => p.getByRole("button", { name: /^Start with selected clients \(1\)$/ }).click());
  await p.waitForSelector("[data-activation-panel]"); await sleep(1200);
  ok("blocked: the reason is shown and no publish button is offered", (await p.locator("[data-activation-publish]").count()) === 0 && (await p.locator("[data-activation-blocked]").count()) === 1 && /permission/i.test(await p.locator("[data-activation-list]").innerText()));
  // 4. cancelled case
  await A("press Cancel", () => p.locator("[data-activation-cancel]").click()); await sleep(500);
  ok("cancelled: nothing was published", Number(sql("select count(*) from content_published where type='client'")) === 0 && (await p.locator("[data-activation-panel]").count()) === 0);

  // 5. SEVEN clients selected
  start("seven clients: start with seven selected");
  await L("open Clients", () => p.goto(BASE + "/admin/content/client", { waitUntil: "load" }));
  for (let i = 0; i < 7; i++) await A(`tick client ${i + 1}`, () => p.locator(`input[data-bulk][value="${ids[i]}"]`).check());
  await A("press Start with selected clients (7)", () => p.getByRole("button", { name: /^Start with selected clients \(7\)$/ }).click());
  await p.waitForSelector("[data-activation-panel]"); await sleep(800);
  await A("tick 'I reviewed'", () => p.locator("[data-activation-approve]").check());
  await A("press Publish 7", () => p.locator("[data-activation-publish]").click());
  await p.waitForSelector("[data-activation-done]"); await sleep(900);
  ok("seven clients live", Number(sql("select count(*) from content_published where type='client'")) === 7);

  // 6. FAILED BATCH + retry failed only (bulk publish of 3 drafts, one made to fail)
  const three = ids.slice(7, 10);
  sql(`update content_items set draft = draft || '{"_display_approved":true}'::jsonb where id in ('${three[0]}','${three[1]}')`);
  sql(`update content_items set draft = draft - '_display_approved' where id='${three[2]}'`);
  start("failed batch: publish three, one fails, fix and retry the failed one");
  await L("open Clients", () => p.goto(BASE + "/admin/content/client", { waitUntil: "load" }));
  for (const id of three) await A("tick a draft", () => p.locator(`input[data-bulk][value="${id}"]`).check());
  await A("press Publish selected", () => p.locator("[data-bulk-publish]").click());
  await A("confirm Publish", () => p.locator("[data-bulk-run]").click());
  await p.waitForSelector("[data-bulk-results]", { timeout: 30000 }); await sleep(600);
  ok("failed batch: two done, one failed with its reason", (await p.locator('[data-bulk-outcome="done"]').count()) === 2 && (await p.locator('[data-bulk-outcome="failed"]').count()) === 1);
  sql(`update content_items set draft = draft || '{"_display_approved":true}'::jsonb where id='${three[2]}'`);
  await A("press Retry failed only", () => p.locator("[data-bulk-retry-failed]").click());
  await A("confirm Publish", () => p.locator("[data-bulk-run]").click());
  await sleep(2500);
  ok("the retry published only the failed record", sql(`select status from content_items where id='${three[2]}'`) === "published");

  // 7. CONSECUTIVE EDITS (three drafts)
  start("consecutive edits: edit and save three drafts in a row");
  await L("open the first draft from the list", () => p.goto(BASE + "/admin/content/client?status=draft", { waitUntil: "load" }));
  await A("open the first draft", () => p.locator("table.adm-table a.t").first().click());
  await p.waitForSelector("#ed-title");
  for (let i = 0; i < 3; i++) {
    await A(`edit draft ${i + 1}`, async () => p.fill("#ed-title", (await p.inputValue("#ed-title")).replace(/ \(checked\)$/, "") + " (checked)"));
    if (i < 2) { await A("press Save draft & next", () => p.getByRole("button", { name: /Save draft & next/ }).click()); await p.waitForSelector("[data-queue-position]"); await sleep(1200); }
    else await A("press Save draft", () => p.getByRole("button", { name: "Save draft", exact: true }).click());
  }
  await sleep(1200);
  ok("three drafts saved with the new title", Number(sql("select count(*) from content_items where type='client' and title like '% (checked)'")) === 3);

  // 8. SEVERAL IMAGES
  start("several images: upload three pictures");
  await L("open Media", () => p.goto(BASE + "/admin/media", { waitUntil: "load" }));
  await A("choose three files at once", () => p.locator("#up-file").setInputFiles([1, 2, 3].map((i) => ({ name: `fx-${i}.png`, mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.from(String(i))]) }))));
  await sleep(400);
  const alts = p.locator("[data-q-alt]");
  const nAlt = await alts.count();
  for (let i = 0; i < nAlt; i++) await A(`describe picture ${i + 1}`, () => alts.nth(i).fill("Synthetic picture " + (i + 1)));
  await A("press Upload all", () => p.locator("[data-q-start]").click());
  await sleep(6000);
  ok("the queue reports each file", (await p.locator("[data-q-summary]").count()) >= 1, await p.locator("[data-q-summary]").innerText().catch(() => ""));
  await ctx.close();
  fs.writeFileSync(OUT + "/step-counts.json", JSON.stringify(counts, null, 1));
  for (const [k, v] of Object.entries(counts)) console.log(`  COUNT ${k}: ${v.actions} actions, ${v.pageLoads} page loads`);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
