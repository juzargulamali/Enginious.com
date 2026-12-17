// LOCAL FIXTURES ONLY: fills the local test database with the labelled fixture catalogue, projects, Finder and Inside the Build stages
// used by scripts/test/seo-audit.sh and the performance comparison. Never run against a hosted project.
const { chromium } = require("playwright");
const R = __dirname + "/";
const { adoptAll } = require(R + "lib-adopt.cjs");
const { seedVisualFixtures, seedCatalogueScale } = require(R + "lib-fixtures.cjs");
const { seedSuitability, seedBuildStages, publishInEditor, merge } = require(R + "lib-phase5.cjs");
const BASE = "http://localhost:3300"; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  await adoptAll(p, BASE, ["project", "technology", "setting", "client", "solution"]);
  const ids = await seedVisualFixtures(p, BASE); await seedCatalogueScale(p, BASE, ids);
  await p.goto(BASE + "/admin/content/finder/new", { waitUntil: "load" }); await p.fill("#title", "Experience Finder"); await p.getByRole("button", { name: "Create draft" }).click();
  await p.waitForURL(/\/admin\/content\/finder\/[0-9a-f-]+$/, { timeout: 20000 }); await p.waitForSelector("#ed-title"); await sleep(500);
  await p.locator("[data-field='enabled'] input[type=checkbox]").check();
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
  await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 });
  seedSuitability(); await publishInEditor(p, BASE, "technology", "tri-helix");
  merge("setting", "site", { build_enabled: true, build_title: "", build_intro: "FIXTURE intro. How an idea becomes an installation." });
  await seedBuildStages(p, BASE, ids); await publishInEditor(p, BASE, "setting", "site"); await sleep(1500);
  for (const u of ["/", "/experience-finder", "/inside-the-build", "/project-brief"]) console.log(u, (await p.request.get(BASE + u)).status());
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
