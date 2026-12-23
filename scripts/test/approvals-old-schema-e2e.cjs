// PR #32: the NEW application on the PREVIOUS database schema (run with SKIP_MIGRATION=20261223000000). Local stand-ins, synthetic data.
// Required behaviour: the Site settings screen shows a clear setup state, drafts still save, nothing can be approved, restore of Site settings is refused
// (never the unsafe two-step), publishing something marked approved is refused, and nothing is lost.
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const E = require("./lib-editor.cjs");
const { BASE, sleep, get, strip, login, open, save, addFigure } = E;
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } return !!c; };
(async () => {
  ok("the database really is the previous schema (precondition)", sql("select to_regprocedure('public.cms_site_approvals_ready()') is null") === "t");
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ad = await login(b, "admin@test.local", false); await adoptAll(ad, BASE, ["setting"]); ad.on("dialog", (d) => d.accept().catch(() => {}));
  const site = sql("select id from content_items where type='setting' and slug='site'");
  await open(ad, site);
  ok("the figures panel explains the setup state", (await ad.locator("[data-figures-setup]").count()) === 1 && /database update that records administrator approvals has not been applied/.test(await ad.locator("[data-figures-setup]").innerText()));
  ok("the privacy area explains it too", (await ad.locator("[data-approvals-setup]").count()) === 1);
  await ad.getByLabel("Show the company figures row on the homepage").check();
  await addFigure(ad, { label: "Team members", value: 30, suffix: "+", unit: "" });
  await save(ad);
  ok("a draft still saves on the previous schema", sql(`select draft->'company_figures'->0->>'label' from content_items where id='${site}'`) === "Team members");
  ok("no Approve button is enabled", await ad.getByRole("button", { name: "Approve this saved figure" }).evaluateAll((els) => els.every((e) => e.disabled)));
  ok("publishing from the panel is disabled", await ad.locator("[data-publish-site-settings]").isDisabled());
  // an approved flag written by hand cannot go live: the application refuses and says why
  sql(`update content_items set draft = jsonb_set(draft,'{company_figures,0,approved}','true') where id='${site}'`);
  await open(ad, site);
  await ad.getByRole("button", { name: /^Publish|Save and publish/ }).first().click().catch(() => {}); await sleep(1500);
  ok("Site settings marked approved are not published here", sql("select count(*) from content_published where type='setting' and slug='site' and data::text like '%Team members%'") === "0");
  ok("the refusal explains the setup state", /Approvals are paused|Setup unavailable/.test(await ad.locator("body").innerText()));
  ok("the public home shows no figures", !/data-company-figures/.test((await get("/")).text));
  // revision restore of Site settings is refused, not done in two unsafe steps
  const rev = sql(`select id from content_revisions where item_id='${site}' order by id limit 1`);
  const before = sql(`select version from content_items where id='${site}'`);
  await ad.getByRole("button", { name: /Restore/ }).first().click().catch(() => {}); await sleep(1500);
  ok("restoring a Site settings revision is paused with a clear message and changes nothing", /Restoring Site settings is paused/.test(await ad.locator("body").innerText()) && sql(`select version from content_items where id='${site}'`) === before && !!rev);
  // other content types are unaffected
  ok("the CMS list for another type still opens", (await ad.goto(`${BASE}/admin/content/project`)).ok());
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
