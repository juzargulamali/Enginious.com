// Finding 17: Finder and Inside the Build label the draft simulation, the public configuration and the effective visibility separately.
// Fixtures: empty, draft-only, published-off, published-on, for BOTH features. LOCAL stand-in database only; nothing is enabled anywhere else.
//   bash scripts/test/e2e.sh feature-visibility-e2e
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
const q = (o) => JSON.stringify(o).replace(/'/g, "''");
const wipe = () => sql("set app.cms_internal='1'; delete from content_items where type in ('finder','build_stage') or (type='setting' and slug='site')");
const put = (type, slug, title, draft, published) => {
  const st = published ? "published" : "draft";
  sql(`select set_config('app.cms_internal','1',false); insert into content_items(type,slug,title,draft) values ('${type}','${slug}','${title}','${q(draft)}'::jsonb); update content_items set status='${st}', version=1, published_version=${published ? 1 : "null"} where type='${type}' and slug='${slug}'`);
  if (published) sql(`insert into content_published(item_id,type,locale,slug,title,data,version) select id,type,locale,slug,title,draft,1 from content_items where type='${type}' and slug='${slug}'`);
};
const stage = (n, published) => put("build_stage", "fx-stage-" + n, "Fixture stage " + n, { summary: "FIXTURE summary " + n }, published);
const fv = async (p, url) => { await p.goto(BASE + url, { waitUntil: "load" }); const s = p.locator("[data-feature-visibility]"); return { n: await s.count(), eff: await s.getAttribute("data-effective"), cfg: await s.locator('[data-fv="config"]').getAttribute("data-state"), sw: await s.locator('[data-fv="switch"]').getAttribute("data-state"), text: await s.innerText(), fix: await s.locator("[data-fv-fix]").count() }; };

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "editor@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500);
  const finderUrl = "/admin/finder", buildUrl = "/admin/content/build_stage";
  const technologies = (n) => { for (let i = 0; i < n; i++) put("technology", "fx-tech-" + i, "Fixture tech " + i, { fit_events: ["exhibition"], fit_objectives: ["attract"], fit_preferences: ["kinetic"], fit_spaces: ["medium"], category: "kinetic" }, true); };

  // ===== EMPTY
  wipe();
  let f = await fv(p, finderUrl);
  ok("Finder, empty: configuration 'none', switch not applicable, hidden", f.n === 1 && f.cfg === "none" && f.sw === "none" && f.eff === "hidden", JSON.stringify(f));
  ok("Finder, empty: the preview is labelled a simulation", /simulation/i.test(f.text));
  let bd = await fv(p, buildUrl);
  ok("Build, empty: configuration 'none', hidden", bd.n === 1 && bd.cfg === "none" && bd.sw === "none" && bd.eff === "hidden", JSON.stringify(bd));
  ok("Build, empty: short path to the editor", bd.fix === 1 && /Site settings has not been published/.test(bd.text));

  // ===== DRAFT ONLY (a ticked switch in a draft does nothing)
  technologies(8);
  put("finder", "experience-finder", "Experience Finder", { enabled: true }, false);
  put("setting", "site", "Site settings", { build_enabled: true }, false);
  stage(1, false); stage(2, false); stage(3, false);
  f = await fv(p, finderUrl);
  ok("Finder, draft only: 'draft-only', public switch not applicable, hidden", f.cfg === "draft-only" && f.sw === "none" && f.eff === "hidden", JSON.stringify(f));
  bd = await fv(p, buildUrl);
  ok("Build, draft only: 'draft-only', hidden even though the draft switch is ticked", bd.cfg === "draft-only" && bd.eff === "hidden" && /draft Site settings only/.test(bd.text), JSON.stringify(bd));
  ok("Build, draft only: the public page is not served", (await fetch(BASE + "/inside-the-build", { redirect: "manual" })).status === 404);
  ok("Finder, draft only: the public page is not served", (await fetch(BASE + "/experience-finder", { redirect: "manual" })).status === 404);

  // ===== PUBLISHED, SWITCH OFF
  wipe();
  put("finder", "experience-finder", "Experience Finder", { enabled: false }, true);
  put("setting", "site", "Site settings", { build_enabled: false }, true);
  stage(1, true); stage(2, true);
  f = await fv(p, finderUrl);
  ok("Finder, published but off: 'published', switch off, hidden, reason names the switch", f.cfg === "published" && f.sw === "off" && f.eff === "hidden" && /switched off/i.test(f.text), JSON.stringify(f));
  bd = await fv(p, buildUrl);
  ok("Build, published but off: switch off, hidden", bd.cfg === "published" && bd.sw === "off" && bd.eff === "hidden", JSON.stringify(bd));

  // ===== PUBLISHED, SWITCH ON
  sql(`update content_published set data = data || '{"enabled":true}' where type='finder'`); sql(`select set_config('app.cms_internal','1',false); update content_items set draft = draft || '{"enabled":true}', status='published' where type='finder'; update content_items set version=1, published_version=1 where type='finder'`);
  sql(`update content_published set data = data || '{"build_enabled":true}' where type='setting' and slug='site'`); sql(`select set_config('app.cms_internal','1',false); update content_items set draft = draft || '{"build_enabled":true}', status='published' where type='setting' and slug='site'; update content_items set version=1, published_version=1 where type='setting' and slug='site'`);
  f = await fv(p, finderUrl);
  ok("Finder, published and on, with enough suitability data: visible", f.cfg === "published" && f.sw === "on" && f.eff === "visible", JSON.stringify(f));
  bd = await fv(p, buildUrl);
  ok("Build, published and on with two published stages: visible", bd.cfg === "published" && bd.sw === "on" && bd.eff === "visible", JSON.stringify(bd));

  // Edited after publishing: the published switch decides, not the draft.
  sql(`select set_config('app.cms_internal','1',false); update content_items set draft = draft || '{"enabled":false}', version = 2 where type='finder'`);
  f = await fv(p, finderUrl);
  ok("Finder: a draft switched off after publishing does not hide the public page, and says so", f.cfg === "published-edited" && f.sw === "on" && f.eff === "visible" && /newer unpublished edits/.test(f.text), JSON.stringify(f));
  sql(`select set_config('app.cms_internal','1',false); update content_items set status='draft', published_version=null where type='build_stage' and slug='fx-stage-2'`);
  sql(`delete from content_published where slug='fx-stage-2'`);
  bd = await fv(p, buildUrl);
  ok("Build: unpublishing a stage below two hides it and says why", bd.eff === "hidden" && /at least two/.test(bd.text), JSON.stringify(bd));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
