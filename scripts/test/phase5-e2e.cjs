// Phase 5 end to end: Inside the Build, the Experience Finder, the project brief configurator, structured enquiry storage, catalogue
// outage handling, the earlier-schema path (application deployed before the migration) and the CMS controls.
// LOCAL stand-ins only. Every record, picture, suitability mark and enquiry here is an isolated FIXTURE in the local test database and the
// local mail stand-in. No real email is sent and nothing hosted is touched.
//   SHOTS=<dir> saves screenshots, VIDEO=<dir> saves short recordings of the three journeys.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const path = require("path");
const { adoptAll } = require("./lib-adopt.cjs");
const { seedVisualFixtures, seedCatalogueScale, sql } = require("./lib-fixtures.cjs");
const { seedSuitability, seedBuildStages, publishInEditor, merge } = require("./lib-phase5.cjs");
const BASE = "http://localhost:3300", MAIL = "http://127.0.0.1:54399";
const SHOTS = process.env.SHOTS || "", VIDEO = process.env.VIDEO || "";
const GHE = "global-health-exhibition";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra !== "" ? "  -> " + String(extra).slice(0, 400) : "")); } };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/p5-${name}.jpg`, type: "jpeg", quality: 76, fullPage: full }); };
const psqlFile = (f) => execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(__dirname, "../..", f)], { stdio: "pipe" });
const restart = () => execFileSync("bash", [path.join(__dirname, "restart-app.sh")], { stdio: "ignore" });
const uuid = () => require("crypto").randomUUID();
let seq = 0;
const post = async (o) => { sql("delete from rate_limits"); const r = await fetch(BASE + "/api/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId: uuid(), region: "uae", name: "Fixture Visitor", email: `fixture${++seq}@example.test`, message: "FIXTURE enquiry from a local test. Not a real project.", sourcePath: "/project-brief", ...o }) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const row = (ref, cols) => sql(`select ${cols} from enquiries where reference='${ref}'`);

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const errors = [];
  const fresh = async (w = 1440, h = 900, o = {}) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, ...o }); const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`)); return p; };
  const signIn = async (p, email) => { await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {}); };
  const status = async (u) => (await fetch(BASE + u, { redirect: "manual" })).status;
  const p = await fresh(1440, 1000);
  await signIn(p, "admin@test.local");
  await adoptAll(p, BASE, ["project", "technology", "setting", "client", "solution"]);
  const ids = await seedVisualFixtures(p, BASE);
  await seedCatalogueScale(p, BASE, ids);
  const others = sql("select string_agg(slug, ',') from (select slug from content_published where type='technology' and slug not in ('tri-helix','dna-xs') and slug not like 'fx-%' order by sort_order, title limit 11) x").split(",");
  const thirteen = ["tri-helix", "dna-xs", ...others];
  merge("project", GHE, { technologies: thirteen });
  await publishInEditor(p, BASE, "project", GHE);
  const allTech = sql("select string_agg(slug, ',') from (select slug from content_published where type='technology' order by sort_order, title) x").split(",");
  ok("fixture: a catalogue of more than 40 published technologies", allTech.length > 41, allTech.length);

  // ===== 1. Nothing is public before approved content exists
  ok("the Experience Finder does not exist publicly before it is configured", (await status("/experience-finder")) === 404);
  ok("Inside the Build does not exist publicly before it is switched on", (await status("/inside-the-build")) === 404);
  ok("the project brief is always available", (await status("/project-brief")) === 200);
  const v0 = await fresh();
  await v0.goto(BASE + "/technologies", { waitUntil: "load" });
  ok("no link to the Finder or to Inside the Build is shown while they are off", (await v0.locator("[data-finder-entry], [data-build-entry]").count()) === 0);
  await v0.goto(BASE + "/company", { waitUntil: "load" });
  ok("...on the Company page either", (await v0.locator("[data-finder-entry], [data-build-entry]").count()) === 0);

  // ===== 2. CMS: the Finder record, readiness, working copies vs published, bulk suitability, permissions
  await p.goto(BASE + "/admin/content/finder/new", { waitUntil: "load" }); await p.fill("#title", "Experience Finder"); await p.getByRole("button", { name: "Create draft" }).click();
  await p.waitForURL(/\/admin\/content\/finder\/[0-9a-f-]+$/, { timeout: 20000 }); await p.waitForSelector("#ed-title"); await sleep(400);
  ok("a new Finder record starts with the eight answers per question", Number(sql("select jsonb_array_length(draft->'events') + jsonb_array_length(draft->'objectives') + jsonb_array_length(draft->'preferences') from content_items where type='finder'")) === 24);
  await shot(p, "cms-finder-editor", true);
  await p.locator("[data-field='enabled'] input[type=checkbox]").check();
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await sleep(900);
  ok("published and switched on, the Finder is STILL not public: too little suitability is recorded", (await status("/experience-finder")) === 404);
  await p.goto(BASE + "/admin/finder", { waitUntil: "load" }); await p.waitForSelector("[data-finder-readiness]");
  ok("the admin page says why it is not shown", /at least 5 are needed/.test(await p.locator("[data-finder-blockers]").innerText()), await p.locator("[data-finder-readiness]").innerText());
  await p.goto(BASE + "/admin/health", { waitUntil: "load" }); await sleep(500);
  ok("Content Health reports the enabled Finder that is not ready, without a warning per technology", /Experience Finder is switched on, but it is not shown to visitors/.test(await p.locator("body").innerText()) && !/no suitability/i.test(await p.locator("body").innerText()));
  // bulk edit: one question, many technologies, working copies only
  await p.goto(BASE + "/admin/finder", { waitUntil: "load" }); await p.waitForSelector("[data-matrix-table]");
  await p.locator("[data-matrix-field='fit_events']").click(); await sleep(200);
  for (const s of ["arc-shift", "arc-revolve", "triaxis"]) await p.locator(`[data-matrix-row='${s}'] [data-matrix-cell='launch']`).check();
  ok("changed rows are marked before saving", (await p.locator("[data-matrix-row][data-changed]").count()) === 3 && /Save 3 changed technologies/.test(await p.locator("[data-matrix-save]").innerText()));
  await p.locator("[data-matrix-save]").click(); await p.waitForSelector("[data-matrix-results]", { timeout: 20000 });
  ok("bulk suitability saves all three rows", /3 of 3 saved/.test(await p.locator("[data-matrix-results]").innerText()), await p.locator("[data-matrix-results]").innerText());
  ok("...into the working copies only: nothing was published", sql("select count(*) from content_items where type='technology' and draft->'fit_events' ? 'launch'") === "3" && sql("select count(*) from content_published where type='technology' and data->'fit_events' ? 'launch'") === "0");
  ok("...and the change is in the version history (audit)", Number(sql("select count(*) from content_revisions r join content_items i on i.id = r.item_id where i.slug = 'arc-shift'")) >= 2);
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("[data-preview-results], [data-preview-state]");
  await p.locator("[data-preview-source='work']").click(); await p.selectOption("#pv-event", "launch"); await sleep(300);
  const workRes = await p.locator("[data-preview-result]").evaluateAll((els) => els.map((e) => e.getAttribute("data-preview-result")));
  await p.locator("[data-preview-source='live']").click(); await sleep(300);
  const liveRes = await p.locator("[data-preview-result]").evaluateAll((els) => els.map((e) => e.getAttribute("data-preview-result")));
  ok("the preview shows working-copy results without publishing, apart from published results", ["arc-shift", "arc-revolve", "triaxis"].every((s) => workRes.includes(s)) && !liveRes.includes("arc-shift"), `work=${workRes} live=${liveRes}`);
  await shot(p, "cms-finder-preview", true);
  // permissions
  const ed = await fresh(); await signIn(ed, "editor@test.local");
  await ed.goto(BASE + "/admin/finder", { waitUntil: "load" });
  ok("an editor can open the preview and suitability page", (await ed.locator("[data-matrix-table]").count()) === 1);
  const out = await fresh(); await signIn(out, "outsider@test.local");
  await out.goto(BASE + "/admin/finder", { waitUntil: "load" });
  ok("a signed-in person without a role cannot", (await out.locator("[data-matrix-table]").count()) === 0);
  ok("a visitor is sent to sign in", [302, 303, 307].includes(await status("/admin/finder")));
  await ed.context().close(); await out.context().close();

  // ===== 3. Suitability recorded and published: the Finder goes live; Inside the Build goes live
  seedSuitability();
  merge("technology", "robotic-arm", {}); sql(`update content_items set draft = draft || '{"min_width":5}'::jsonb where type='technology' and slug='robotic-arm'`);
  sql(`insert into content_items (type, slug, title, draft) values ('technology', 'fx-draft-only', 'Fixture Draft Only', '{"summary":"FIXTURE draft, never published.","category":"kinetic","fit_events":["exhibition"],"fit_objectives":["attract"]}'::jsonb)`);
  merge("setting", "site", { build_enabled: true, build_intro: "FIXTURE intro. How an idea becomes an installation." });
  await seedBuildStages(p, BASE, ids);
  await publishInEditor(p, BASE, "setting", "site"); await sleep(1200);
  ok("with suitability published, the Finder is public", (await status("/experience-finder")) === 200);
  ok("with two or more published stages and the switch on, Inside the Build is public", (await status("/inside-the-build")) === 200);
  await p.goto(BASE + "/admin/health", { waitUntil: "load" }); await sleep(500);
  const health = await p.locator("body").innerText();
  ok("Content Health: an unconfirmed minimum space is reported; the ready Finder no longer is", /minimum space entered but not confirmed/.test(health) && !/Experience Finder is switched on, but it is not shown/.test(health));
  ok("Content Health: the contradiction-free fixture raises no rule conflict", !/marked both "Works well with"/.test(health));

  // ===== 4. Inside the Build
  const w = await fresh();
  await w.goto(BASE + "/company", { waitUntil: "load" });
  ok("Company links to Inside the Build", (await w.locator("[data-build-entry='company']").count()) === 1);
  await w.goto(BASE + "/", { waitUntil: "load" });
  ok("the homepage engineering section carries one link to it (section order untouched)", (await w.locator("[data-build-entry='home']").count()) <= 1 && (await w.locator("footer [data-build-entry='footer']").count()) === 1);
  await w.goto(BASE + "/inside-the-build", { waitUntil: "load" }); await sleep(900);
  const stages = await w.locator("[data-build-stage]").count();
  ok("seven published stages are shown, in order, and the hidden one is not", stages === 7 && (await w.locator("text=A stage the editor hid").count()) === 0 && /Concept and creative development/.test(await w.locator("[data-build-stage]").first().innerText()), stages);
  ok("stage navigation lists every stage", (await w.locator("[data-build-nav] a, [data-build-nav] button").count()) === 7);
  ok("a generated diagram is labelled as an illustration", (await w.locator("[data-build-diagram]").count()) >= 1 && /illustration/i.test(await w.locator("[data-build-diagram]").first().innerText()));
  ok("no internal instruction or placeholder text is shown", !/lorem|todo|placeholder|coming soon/i.test(await w.locator("main").innerText()));
  await shot(w, "build-top");
  const cmp = w.locator("[data-build-compare]").first(); await cmp.scrollIntoViewIfNeeded(); await sleep(700);
  const range = cmp.locator("input[type=range]"); const before = await range.inputValue();
  await range.focus(); for (let i = 0; i < 5; i++) await w.keyboard.press("ArrowRight"); await sleep(200);
  ok("the before/after comparison works from the keyboard", (await range.inputValue()) !== before, `${before} -> ${await range.inputValue()}`);
  await shot(w, "build-compare");
  ok("a stage links to its published technologies and projects", (await w.locator("[data-build-techs] a[href='/technologies/tri-helix']").count()) >= 1 && (await w.locator(`[data-build-projects] a[href='/work/${GHE}']`).count()) >= 1);
  for (let i = 0; i < stages; i++) { await w.locator("[data-build-stage]").nth(i).scrollIntoViewIfNeeded(); await sleep(350); }
  ok("no horizontal scrolling on desktop", (await w.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  const rm = await fresh(1440, 900, { reducedMotion: "reduce" });
  await rm.goto(BASE + "/inside-the-build", { waitUntil: "load" }); await sleep(600);
  ok("with reduced motion every stage is readable without waiting for an animation", await rm.evaluate(() => [...document.querySelectorAll("[data-build-stage]")].every((s) => Number(getComputedStyle(s).opacity) === 1)));
  await rm.context().close();

  // ===== 5. Experience Finder: journey, relevance, exclusions, transparency
  await w.goto(BASE + "/technologies", { waitUntil: "load" });
  await w.locator("[data-finder-entry='technologies']").click(); await w.waitForURL(/\/experience-finder/); await w.waitForSelector("[data-finder-step='event']"); await sleep(500);
  ok("the Finder opens on the first of five optional questions", /Question 1 of 5/.test(await w.locator("[data-finder-progress]").innerText()));
  ok("no contact field is asked for", (await w.locator("input[type=email], input[autocomplete=name]").count()) === 0);
  await w.locator("[data-finder-skip]").click(); await sleep(300);
  ok("a question can be skipped", (await w.locator("[data-finder-step]").getAttribute("data-finder-step")) === "objectives");
  await w.locator("[data-finder-back]").click(); await sleep(300);
  await w.locator("[data-finder-option='exhibition']").click(); await w.locator("[data-finder-next]").click(); await sleep(300);
  await w.locator("[data-finder-option='attract']").click(); await w.locator("[data-finder-option='visual']").click(); await w.locator("[data-finder-next]").click(); await sleep(300);
  await w.locator("[data-finder-option='medium']").click(); await w.locator("[data-finder-next]").click(); await sleep(300);
  await w.locator("[data-finder-option='kinetic']").click(); await shot(w, "finder-question");
  await w.locator("[data-finder-next]").click(); await sleep(300);
  await w.locator("[data-finder-next]").click(); await w.waitForSelector("[data-finder-results]"); await sleep(600);
  const results = () => w.locator("[data-finder-results] [data-finder-result]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-finder-result")}:${e.getAttribute("data-tier")}`));
  let res = await results();
  ok("confirmed matches come first and Tri-Helix (five recorded reasons) leads", res[0] === "tri-helix:match" && res.filter((x) => x.endsWith(":match")).length >= 3, res);
  ok("each result explains why it is recommended", (await w.locator("[data-finder-result='tri-helix'] [data-finder-why] li").count()) >= 5 && /Recorded as suitable for a medium space/.test(await w.locator("[data-finder-result='tri-helix']").innerText()));
  ok("what is not recorded is said, not treated as a match", /not recorded/i.test(await w.locator("[data-finder-result='holofan'] [data-finder-unknown]").innerText()));
  ok("a curated combination is shown", /HoloFan/i.test(await w.locator("[data-finder-result='tri-helix'] [data-finder-pairs]").innerText()));
  ok("published projects and the existing demonstration are linked", (await w.locator("[data-finder-result='tri-helix'] [data-finder-projects] a").count()) >= 1 && (await w.locator("[data-finder-result='tri-helix'] [data-finder-demo]").count()) === 1 && (await w.locator("[data-finder-result='tri-helix'] [data-finder-details]").count()) === 1);
  const everything = await w.locator("[data-finder-result]").evaluateAll((els) => els.map((e) => e.getAttribute("data-finder-result")));
  ok("no duplicates", new Set(everything).size === everything.length);
  ok("a draft technology, a technology kept out of the Finder and a hidden one never appear", !everything.includes("fx-draft-only") && !everything.includes("interactive-games"));
  ok("related results are kept apart from recommendations and labelled", (await w.locator("[data-finder-related] [data-finder-result][data-tier='related']").count()) >= 1 && (await w.locator("[data-finder-results] [data-finder-result][data-tier='related']").count()) === 0);
  const exText = await w.locator("[data-finder-excluded]").evaluate((e) => { e.open = true; return e.innerText; }).catch(() => "");
  ok("technologies left out by a recorded rule are listed with the reason (large-only in a medium space)", /DNA|dna/i.test(exText) && /large spaces, not medium/.test(exText), exText);
  ok("nothing was added to the brief automatically", (await w.evaluate(() => JSON.parse(localStorage.getItem("enginious.brief.v1") || "[]").length)) === 0 && /^0/.test(await w.locator("[data-finder-brief-count]").innerText()));
  await shot(w, "finder-results", true);
  await w.locator("[data-finder-result='tri-helix'] [data-brief-state]").click(); await sleep(400);
  ok("adding is an explicit action and the result is then marked as selected", (await w.locator("[data-finder-result='tri-helix'][data-in-brief] [data-finder-selected]").count()) === 1 && /^1/.test(await w.locator("[data-finder-brief-count]").innerText()));
  await w.reload({ waitUntil: "load" }); await w.waitForSelector("[data-finder-results]"); await sleep(500);
  ok("answers survive a reload of the tab", (await results())[0] === "tri-helix:match" && (await w.locator("[data-finder-answers]").innerText()).includes("Exhibition"));
  // edit one answer: custom dimensions smaller than a CONFIRMED minimum
  await w.locator("[data-finder-answers] button", { hasText: "Medium" }).click(); await w.waitForSelector("[data-finder-step='space']"); await sleep(300);
  ok("an answer chip on the results opens that question for editing", (await w.locator("[data-finder-option='medium'][aria-pressed='true'], [data-finder-option='medium'][aria-checked='true']").count()) === 1);
  await w.locator("[data-finder-option='custom']").click(); await sleep(200);
  const dims = w.locator("[data-finder-dims] input"); await dims.nth(0).fill("3"); await dims.nth(1).fill("3");
  await w.goto(BASE + "/experience-finder?step=results", { waitUntil: "load" }); await w.waitForSelector("[data-finder-state]"); await sleep(500);
  const ex2 = await w.locator("[data-finder-excluded]").evaluate((e) => { e.open = true; return e.innerText; }).catch(() => "");
  const cf2 = (await w.locator("[data-finder-conflicts]").innerText().catch(() => "")).replace(/\n/g, " ");
  ok("an edited answer changes the results: with 3 m × 3 m Tri-Helix (already in the brief) is no longer recommended or listed as left out", (await w.locator("[data-finder-result='tri-helix']").count()) === 0 && !/^Tri-Helix:/m.test(ex2), `${await w.locator("[data-finder-result='tri-helix']").count()} | ${ex2}`);
  ok("...the conflict with the brief is explained, quoting its minimum", /Tri-Helix is in your brief\. The floor dimensions you gave are below the recorded minimum, whichever way it is turned\. Minimum installation space: 4 × 3 m, with 4 m clearance\. Nothing has been removed/.test(cf2), cf2);
  ok("...and nothing was removed from the brief", /tri-helix/.test(await w.evaluate(() => localStorage.getItem("enginious.brief.v1") || "")), await w.evaluate(() => localStorage.getItem("enginious.brief.v1")));
  ok("a technology with no confirmed minimum is not excluded by dimensions, says so, and is marked for space confirmation", (await w.locator("[data-finder-result='holofan']").count()) === 1 && /minimum installation space is not confirmed/i.test(await w.locator("[data-finder-result='holofan']").innerText()) && (await w.locator("[data-finder-result='holofan'] [data-finder-space='confirm']").count()) === 1);
  // explicit incompatibility with something already in the brief
  await w.locator("[data-finder-restart]").first().click(); await sleep(400);
  ok("starting again clears the answers but not the brief", (await w.evaluate(() => sessionStorage.getItem("enginious.finder.v1"))) === null || !/exhibition/.test(await w.evaluate(() => sessionStorage.getItem("enginious.finder.v1") || "")), "");
  ok("...the brief is untouched", (await w.evaluate(() => JSON.parse(localStorage.getItem("enginious.brief.v1") || "[]").length)) === 1);
  await w.goto(BASE + "/experience-finder", { waitUntil: "load" }); await w.waitForSelector("[data-finder-step='event']"); await sleep(300);
  await w.locator("[data-finder-option='exhibition']").click();
  await w.goto(BASE + "/experience-finder?step=results", { waitUntil: "load" }); await w.waitForSelector("[data-finder-state]"); await sleep(500);
  const ex3 = await w.locator("[data-finder-excluded]").evaluate((e) => { e.open = true; return e.innerText; }).catch(() => "");
  ok("a technology recorded as incompatible with one in the brief is left out, with the reason", /Kinetic Wall/.test(ex3) && /Not recommended together with Tri-Helix/.test(ex3), ex3);
  ok("the curated partner of a selected technology is explained", /curated combination with Tri-Helix/.test(await w.locator("[data-finder-result='holofan']").innerText()));
  // nothing honest to suggest
  await w.goto(BASE + "/experience-finder", { waitUntil: "load" }); await w.waitForSelector("[data-finder-step='event']"); await sleep(300);
  await w.locator("[data-finder-option='corporate']").click();
  await w.goto(BASE + "/experience-finder?step=results", { waitUntil: "load" }); await w.waitForSelector("[data-finder-state]"); await sleep(500);
  ok("when nothing is recorded for the answers, the Finder says so and offers a route to the team instead of guessing", (await w.locator("[data-finder-state]").getAttribute("data-finder-state")) === "none" && (await w.locator("[data-finder-empty]").count()) === 1 && (await w.locator("[data-finder-talk]").count()) >= 1 && (await w.locator("[data-finder-result]").count()) === 0);
  await shot(w, "finder-no-match");
  await w.locator("[data-finder-empty] button").first().click(); await w.waitForSelector("[data-finder-step='event']"); await sleep(150);
  await w.goto(BASE + "/experience-finder?step=preferences", { waitUntil: "load" }); await w.waitForSelector("[data-finder-step='preferences']"); await sleep(300); await w.locator("[data-finder-option='robotics']").click();
  await w.goto(BASE + "/experience-finder?step=results", { waitUntil: "load" }); await w.waitForSelector("[data-finder-state]"); await sleep(500);
  ok("when only related technologies exist, they are shown as related with a plain note, never as recommendations", (await w.locator("[data-finder-state]").getAttribute("data-finder-state")) === "related" && (await w.locator("[data-finder-related-note]").count()) === 1 && (await w.locator("[data-finder-result][data-tier='match']").count()) === 0 && (await w.locator("[data-finder-result='robotic-arm'][data-tier='related']").count()) === 1, await w.locator("[data-finder-state]").getAttribute("data-finder-state"));
  await shot(w, "finder-related-only");
  ok("browser Back returns to the previous step", await (async () => { await w.goBack(); await sleep(400); return /experience-finder/.test(w.url()); })());

  // ===== 5b. Correction pass: shared eligibility, three space outcomes, clearer results (fixtures: Tri-Helix min 4 × 3 m, 4 m clearance,
  //            medium/large, pairs with HoloFan (small/medium); Kinetic Wall is recorded as not recommended with Tri-Helix)
  {
    const at = async (pg, answers, brief = []) => {
      await pg.goto(BASE + "/experience-finder", { waitUntil: "load" }); await pg.waitForSelector("[data-finder-step]");
      await pg.evaluate(([a2, b2]) => { sessionStorage.setItem("enginious.finder.v1", JSON.stringify(a2)); localStorage.setItem("enginious.brief.v1", JSON.stringify(b2)); }, [answers, brief]);
      await pg.goto(BASE + "/experience-finder?step=results", { waitUntil: "load" }); await pg.waitForSelector("[data-finder-state]"); await sleep(500);
    };
    const card = (pg, slug) => pg.locator(`[data-finder-result='${slug}']`).first();
    const excludedText = (pg) => pg.locator("[data-finder-excluded]").evaluate((e) => { e.open = true; return e.innerText; }).catch(() => "");
    const groupOf = (pg, slug) => pg.locator(`[data-finder-group]:has([data-finder-result='${slug}'])`).first().getAttribute("data-finder-group").catch(() => null);
    const base = { event: "exhibition", objectives: [], preferences: [] };
    const x = await fresh(1440, 1000);

    // Space selection
    await x.goto(BASE + "/experience-finder?step=space", { waitUntil: "load" }); await x.waitForSelector("[data-finder-step='space']"); await sleep(400);
    const ranges = await x.locator("[data-finder-space-range]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-finder-space-range")}=${e.textContent}`).join("; "));
    ok("space choices carry a floor-plan drawing and the proposed ranges; Custom dimensions and Not sure are kept", /small=Up to 9 m²; medium=Above 9 m² to 36 m²; large=Above 36 m²; custom=.+; unsure=.+/.test(ranges) && (await x.locator("[data-finder-option] svg.xf-plan").count()) === 5, ranges);
    ok("the space question says the area is the installation space and that the plans are illustrative", /space available for the installation itself/.test(await x.locator("[data-finder-space-note]").innerText()) && /illustrative/.test(await x.locator("[data-finder-space-note]").innerText()));
    await x.locator("[data-finder-option='small']").click(); await sleep(200); await shot(x, "c-space-selection");

    // DEFECT 1: excluded partner
    await at(x, { ...base, space: "small" });
    const exS = await excludedText(x);
    ok("DEFECT 1: with a small space Tri-Helix is left out, and HoloFan no longer says it works well with Tri-Helix", /Tri-Helix: Recorded as suitable for medium and large spaces, not small/.test(exS) && (await card(x, "holofan").count()) === 1 && !/Tri-Helix/.test(await card(x, "holofan").innerText()), (await card(x, "holofan").innerText()).slice(0, 300));
    ok("DEFECT 1: no positive mention of a left-out technology anywhere in the recommendations", !(await x.locator("[data-finder-results], [data-finder-related]").allInnerTexts()).join(" ").includes("Tri-Helix"));
    ok("results are grouped: confirmed matches, and the reasons for what is not suggested", (await groupOf(x, "holofan")) === "confirmed" && /Not suggested/.test(await x.locator("[data-finder-excluded] summary").innerText()));
    await shot(x, "c-excluded-partner", true);
    await at(x, { ...base, space: "medium" });
    ok("...and with a medium space, where both are eligible, the combination is offered from both sides", /Works well with\s*Tri-Helix/.test(await card(x, "holofan").innerText()) && /Works well with\s*HoloFan/.test(await card(x, "tri-helix").innerText()));
    ok("a chosen size never confirms a physical minimum: the minimum is shown to check", (await card(x, "tri-helix").locator("[data-finder-space='info']").count()) === 1 && /Minimum installation space: 4 × 3 m, with 4 m clearance\./.test(await card(x, "tri-helix").innerText()));

    // DEFECT 2: partial dimensions
    const custom = (dims) => ({ ...base, space: "custom", dims });
    await at(x, custom({ height: 5 }));
    const tH = await card(x, "tri-helix").innerText();
    ok("DEFECT 2: height only is NOT a confirmed fit: 'Space confirmation required', what is suitable, what is still needed, and the minimum", (await groupOf(x, "tri-helix")) === "space" && /Space confirmation required/.test(tH) && /Your ceiling height is suitable\. We still need the available floor dimensions\./.test(tH) && /Minimum installation space: 4 × 3 m, with 4 m clearance\./.test(tH) && !/meet the recorded minimum/i.test(tH), tH.slice(0, 500));
    ok("DEFECT 2: it is still recommended for its other, independent reason", /Marked as suitable for: Exhibition or trade show/.test(tH) && (await card(x, "tri-helix").getAttribute("data-tier")) === "match");
    const hF = await card(x, "holofan").innerText(), hSpace = await card(x, "holofan").locator("[data-finder-space='confirm']").innerText().catch(() => "");
    ok("REPRODUCED (sign-off 2): custom dimensions and NO confirmed minimum: grouped under 'Space confirmation required', not under confirmed matches", (await groupOf(x, "holofan")) === "space" && /Space confirmation required/.test(hSpace), `${await groupOf(x, "holofan")} | ${hSpace}`);
    ok("...it keeps its other reasons and its tier, says Enginious must confirm the installation requirements, and states no measurement", /Marked as suitable for: Exhibition or trade show/.test(hF) && (await card(x, "holofan").getAttribute("data-tier")) === "match" && /Enginious needs to confirm the installation requirements/.test(hSpace) && !/\d/.test(hSpace) && (await card(x, "holofan").locator(".xf-space-min").count()) === 0 && !/Holofan|HoloFan/.test(await excludedText(x)), hSpace);
    ok("...and related alternatives are never moved into the confirmed or space-confirmation groups", (await x.locator("[data-finder-group='space'] [data-tier='related'], [data-finder-group='confirmed'] [data-tier='related']").count()) === 0);
    await shot(x, "c-partial-dimensions", true);
    await at(x, custom({ width: 3 }));
    ok("DEFECT 2: one floor dimension that could be the short side once turned does NOT exclude", (await card(x, "tri-helix").count()) === 1 && !/Tri-Helix/.test(await excludedText(x)) && /The floor dimension you gave could work\. We still need the other floor dimension and the ceiling height\./.test(await card(x, "tri-helix").innerText()));
    await at(x, custom({ width: 2.5 }));
    ok("...but one shorter than the shorter required side does, whichever way it is turned", (await card(x, "tri-helix").count()) === 0 && /Tri-Helix: The floor dimensions you gave are below the recorded minimum, whichever way it is turned/.test(await excludedText(x)));
    await at(x, custom({ width: 3, depth: 4, height: 4 }));
    ok("fully given, turned dimensions are a confirmed fit, worded without a guarantee", (await groupOf(x, "tri-helix")) === "confirmed" && (await card(x, "tri-helix").locator("[data-finder-space='fit']").count()) === 1 && /Your dimensions meet the recorded minimum installation space/.test(await card(x, "tri-helix").innerText()) && /Our team confirms the final fit/.test(await card(x, "tri-helix").innerText()));
    await at(x, custom({ width: 10, depth: 10, height: 3.5 }));
    ok("a ceiling height below the minimum is a hard exclusion, and removes it from HoloFan's combinations too", /Tri-Helix: The ceiling height you gave is below the recorded minimum\. Minimum installation space: 4 × 3 m, with 4 m clearance\./.test(await excludedText(x)) && !/Tri-Helix/.test(await card(x, "holofan").innerText()));

    // CMS preview = public page
    await at(x, custom({ height: 5 }));
    const pub = (await x.locator("[data-finder-result]").evaluateAll((els) => [...new Set(els.map((e) => `${e.getAttribute("data-finder-result")}:${e.getAttribute("data-tier")}:${e.querySelector("[data-finder-space]")?.getAttribute("data-finder-space") ?? "-"}`))].sort().join(",")));
    await p.goto(BASE + "/admin/finder", { waitUntil: "load" }); await p.waitForSelector("[data-finder-preview]"); await p.locator("[data-preview-source='live']").click();
    await p.selectOption("#pv-event", "exhibition"); await p.selectOption("#pv-space", "custom"); await p.locator("[data-preview-dim='height']").fill("5"); await sleep(400);
    const adm = (await p.locator("[data-preview-result]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-preview-result")}:${e.getAttribute("data-tier")}:${e.querySelector("[data-preview-space]")?.getAttribute("data-preview-space") ?? "-"}`).sort().join(",")));
    ok("the CMS preview (published) and the public Finder give the same technologies, tiers and space outcomes for the same answers", pub === adm && /tri-helix:match:confirm/.test(adm) && /holofan:match:confirm/.test(adm), `${pub} | ${adm}`);
    await p.selectOption("#pv-space", "small"); await sleep(300);
    ok("the CMS preview shows the same corrected combinations: HoloFan lists no partner when Tri-Helix is left out", (await p.locator("[data-preview-result='holofan'] [data-preview-pairs]").getAttribute("data-preview-pairs")) === "" && (await p.locator("[data-preview-excluded-item='tri-helix']").count()) === 1);

    // The visitor's own selection is explained, never changed
    await at(x, { ...base }, ["tri-helix", "kinetic-wall-ceiling"]);
    const conf = await x.locator("[data-finder-conflicts]").innerText().catch(() => "");
    ok("two chosen technologies recorded as not recommended together: the conflict is explained and nothing is removed from the brief", /Tri-Helix and Kinetic Wall.* are both in your brief and are recorded as not recommended together\. Nothing has been removed/.test(conf.replace(/\n/g, " ")) && (await x.evaluate(() => localStorage.getItem("enginious.brief.v1"))) === JSON.stringify(["tri-helix", "kinetic-wall-ceiling"]) && (await x.locator("[data-finder-brief-count]").innerText()) === "2", conf);
    ok("...and neither is offered as a partner or recommended again while they conflict", !/Tri-Helix|Kinetic Wall/.test((await x.locator("[data-finder-results], [data-finder-related]").allInnerTexts()).join(" ")));

    // Long selection: compact summary on every step before the review
    await x.goto(`${BASE}/work/${GHE}`, { waitUntil: "load" }); await x.evaluate(() => localStorage.setItem("enginious.brief.v1", JSON.stringify(["holofan"]))); await x.locator("a[data-project-cta]").first().click(); await x.waitForURL(/\/contact/); await sleep(600);
    await x.goto(BASE + "/project-brief?step=project", { waitUntil: "load" }); await x.waitForSelector("[data-brief-summary]"); await sleep(500);
    const sum = x.locator("[data-brief-summary]");
    ok("project brief: a compact summary shows the count, the reference project, the office and the answers on the current step", (await sum.locator("[data-brief-summary-count]").innerText()).replace(/\s+/g, " ") === "14 technologies" && /Global Health/.test(await sum.locator("[data-brief-summary-ref]").innerText()) && /To: Dubai/.test(await sum.locator("[data-brief-summary-office]").innerText()) && /1 answer/.test(await sum.locator("[data-brief-summary-answers]").innerText()) && (await sum.evaluate((e) => !e.open)));
    await sum.locator("summary").focus(); await x.keyboard.press("Enter"); await sleep(200);
    ok("...it opens from the keyboard, lists all fourteen, and the step is not lost", (await sum.evaluate((e) => e.open)) && (await sum.locator("[data-brief-summary-list]").innerText()).split(" · ").length === 14 && (await x.locator("[data-brief-step='project']").count()) === 1);
    await shot(x, "c-brief-summary");
    ok("...and it is not repeated on the review step, which already shows everything", await (async () => { await x.goto(BASE + "/project-brief?step=review", { waitUntil: "load" }); await sleep(600); return (await x.locator("[data-brief-summary]").count()) === 0 || (await x.locator("[data-brief-step]").getAttribute("data-brief-step")) !== "review"; })());
    await x.context().close();

    // Phone
    const y = await fresh(390, 844, { hasTouch: true, isMobile: true });
    await y.goto(BASE + "/experience-finder?step=space", { waitUntil: "load" }); await y.waitForSelector("[data-finder-step='space']"); await sleep(400);
    const fits = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    ok("phone: the space choices fit the screen and are at least 44 px tall", (await fits(y)) && (await y.locator("[data-finder-option]").evaluateAll((els) => els.every((e) => e.getBoundingClientRect().height >= 44))));
    await y.locator("[data-finder-option='medium']").tap(); await sleep(200); await shot(y, "c-m-space-selection");
    await at(y, custom({ height: 5 })); ok("phone: the partial-dimension result fits the screen", (await fits(y)) && (await card(y, "tri-helix").locator("[data-finder-space='confirm']").count()) === 1);
    await card(y, "tri-helix").scrollIntoViewIfNeeded(); await shot(y, "c-m-partial-dimensions", true);
    await at(y, { ...base, space: "small" }); await y.locator("[data-finder-excluded] summary").tap(); await sleep(200); await shot(y, "c-m-excluded-partner", true);
    await y.goto(`${BASE}/work/${GHE}`, { waitUntil: "load" }); await y.evaluate(() => localStorage.setItem("enginious.brief.v1", JSON.stringify(["holofan"]))); await y.locator("a[data-project-cta]").first().tap(); await y.waitForURL(/\/contact/); await sleep(600);
    await y.goto(BASE + "/project-brief?step=project", { waitUntil: "load" }); await y.waitForSelector("[data-brief-summary]"); await sleep(500);
    const closed = await y.locator("[data-brief-summary]").evaluate((e) => e.getBoundingClientRect().height);
    ok("phone, long selection: the closed summary is compact and fits the screen", closed <= 110 && (await fits(y)), closed);
    await shot(y, "c-m-brief-summary-closed");
    await y.locator("[data-brief-summary] summary").tap(); await sleep(250);
    ok("phone, long selection: opened, all fourteen are listed, the page still fits and the step is unchanged", (await y.locator("[data-brief-summary-list]").innerText()).split(" · ").length === 14 && (await fits(y)) && (await y.locator("[data-brief-step='project']").count()) === 1);
    await shot(y, "c-m-brief-summary");
    await y.context().close();
  }

  // ===== 6. Project brief configurator: Finder answers + selection + reference project -> one stored enquiry
  await fetch(MAIL + "/__sent", { method: "DELETE" });
  await w.goto(BASE + "/experience-finder", { waitUntil: "load" }); await w.waitForSelector("[data-finder-step='event']"); await sleep(300);
  await w.evaluate(() => sessionStorage.setItem("enginious.finder.v1", JSON.stringify({ event: "exhibition", objectives: ["attract", "leads"], preferences: ["kinetic"], space: "custom", dims: { width: 8, depth: 6, height: 4.5 }, market: "ksa", date: "2027-03-10" })));
  await w.evaluate(() => localStorage.setItem("enginious.brief.v1", JSON.stringify(["tri-helix", "holofan"])));
  await w.goto(`${BASE}/work/${GHE}`, { waitUntil: "load" }); await w.locator("a[data-project-cta]").first().click(); await w.waitForURL(/\/contact/); await sleep(600);
  ok("the Contact page offers the step-by-step brief", (await w.locator("[data-brief-entry='contact']").count()) === 1);
  await w.locator(".bm-btn").click(); await sleep(400);
  ok("'Review my brief' in the header opens the configurator", /\/project-brief$/.test(await w.locator("[data-brief-review]").getAttribute("href")));
  await w.locator("[data-brief-review]").click(); await w.waitForURL(/\/project-brief/); await w.waitForSelector("[data-brief-selection]"); await sleep(600);
  ok("the configurator shows the SAME selection: 2 personal + the reference project's 13, counted once (14)", (await w.locator("[data-tech-total]").getAttribute("data-tech-total")) === "14" && (await w.locator("[data-brief-tech]").count()) === 2 && (await w.locator("[data-ref-project]").getAttribute("data-ref-project")) === GHE, await w.locator("[data-enquiry-total]").innerText());
  ok("the header badge agrees", (await w.locator("[data-brief-badge]").innerText()).trim() === "14");
  await shot(w, "brief-selection", true);
  await w.locator(`[data-ref-tech='${others[0]}']`).click(); await sleep(250);
  ok("a suggested technology can be left out here, and the header agrees", (await w.locator("[data-tech-total]").getAttribute("data-tech-total")) === "13" && (await w.locator("[data-brief-badge]").innerText()).trim() === "13");
  await w.locator(`[data-ref-tech='${others[0]}']`).click(); await sleep(250);
  await w.locator("[data-brief-next]").click(); await sleep(400);
  ok("the project step is filled from the Finder answers and says so", (await w.locator("[data-brief-from-finder]").count()) === 1 && (await w.locator("[data-brief-option='exhibition'][aria-pressed='true']").count()) === 1 && (await w.inputValue("#pb-width")) === "8" && (await w.inputValue("#pb-date")) === "2027-03-10");
  await w.fill("#pb-country", "Saudi Arabia"); await w.fill("#pb-city", "Riyadh"); await w.fill("#pb-venue", "FIXTURE Hall 3"); await w.fill("#pb-dateto", "2027-03-14"); await w.fill("#pb-install", "FIXTURE: two nights before opening"); await w.fill("#pb-att", "12000"); await w.selectOption("#pb-budget", { index: 2 });
  await shot(w, "brief-project", true);
  await w.locator("[data-brief-next]").click(); await sleep(400);
  ok("the destination office follows the Finder's location answer (Saudi Arabia)", (await w.locator("[data-enquiry-destination]").getAttribute("data-enquiry-destination")) === "ksa");
  await w.locator("[data-brief-next]").click(); await sleep(400);
  ok("review is refused until the required details are given, with the fields marked", (await w.locator("[data-brief-step]").getAttribute("data-brief-step")) === "contact" && (await w.locator(".pb [aria-invalid='true']").count()) === 3);
  await w.fill("#pb-message", "FIXTURE enquiry from a local test. Not a real project."); await w.fill("#pb-name", "Fixture Visitor"); await w.fill("#pb-email", "brief-ui@example.test"); await w.fill("#pb-company", "Fixture Co");
  await w.locator("[data-brief-next]").click(); await w.waitForSelector("[data-brief-review]"); await sleep(300);
  const review = await w.locator("[data-brief-review]").innerText();
  ok("the review shows selection, project and contact before anything is sent", /14 technologies/.test(review) && /FIXTURE Hall 3/.test(review) && /width 8 m, depth 6 m, height 4.5 m/.test(review) && /brief-ui@example.test/.test(review) && sql("select count(*) from enquiries") === "0", review);
  await shot(w, "brief-review", true);
  ok("typed details are not written to browser storage", await w.evaluate(() => { const all = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }); return !/brief-ui@example\.test|Fixture Visitor|FIXTURE Hall 3/.test(all); }));
  await w.locator("[data-brief-send]").click(); await w.waitForSelector("[data-brief-reference]", { timeout: 20000 }); await sleep(500);
  const ref1 = (await w.locator("[data-brief-reference]").innerText()).trim();
  await shot(w, "brief-sent");
  ok("success is shown with a reference only after the enquiry is stored", /^ENQ-[A-Z0-9]{8}$/.test(ref1) && row(ref1, "count(*)") === "1");
  ok("STORED: all 14 technologies in order, in one structured field", row(ref1, "storage_version || ':' || cardinality(technologies) || ':' || technologies[1] || ':' || technologies[2]") === "2:14:tri-helix:holofan", row(ref1, "technologies"));
  ok("STORED: the reference project by identity, slug and confirmed title", row(ref1, "reference_project_state || ':' || reference_project_slug || ':' || (reference_project_id is not null) || ':' || (reference_project_title is not null)") === `confirmed:${GHE}:true:true`);
  ok("STORED: source_path is the page pathname and nothing else", row(ref1, "source_path") === "/project-brief");
  const brief = JSON.parse(row(ref1, "brief::text"));
  ok("STORED: configurator answers as structured data with their labels", brief.v === 1 && brief.event.key === "exhibition" && brief.event.label === "Exhibition or trade show" && brief.objectives.length === 2 && brief.space.width === 8 && brief.space.height === 4.5 && brief.city === "Riyadh" && brief.venue === "FIXTURE Hall 3" && brief.dateTo === "2027-03-14" && brief.attendance === 12000 && brief.finder === true, JSON.stringify(brief));
  ok("STORED: office, dates and budget in their existing columns", row(ref1, "region || ':' || event_date || ':' || (budget is not null) || ':' || country") === "ksa:2027-03-10:true:Saudi Arabia", row(ref1, "region || ':' || event_date"));
  ok("after sending, the completed enquiry is forgotten: selection, reference project and Finder answers", await w.evaluate(() => JSON.parse(localStorage.getItem("enginious.brief.v1") || "[]").length === 0 && !sessionStorage.getItem("enginious.finder.v1")) && (await w.locator("[data-brief-badge]").count()) === 0); // E05-10: no zero badge
  await w.goto(BASE + "/project-brief", { waitUntil: "load" }); await w.waitForSelector("[data-brief-selection]"); await sleep(400);
  ok("...and a new brief starts empty, with no reference project resurrected", (await w.locator("[data-brief-empty]").count()) === 1 && (await w.locator("[data-ref-project]").count()) === 0);
  await w.goto(BASE + "/contact", { waitUntil: "load" }); await sleep(600);
  ok("...while the office preference is kept for the next enquiry", (await w.locator("[data-enquiry-destination]").getAttribute("data-enquiry-destination")) === "ksa");
  await sleep(1500);
  const mails = await (await fetch(MAIL + "/__sent")).json();
  const mail = mails.map((m) => m.text || m.html || "").join("\n");
  ok("the staff email (local stand-in) carries the same representation: 14 technologies, the reference project and the brief", /Selected experiences \(14\)/.test(mail) && /Global Health Exhibition/.test(mail) && /Project brief \(entered by the visitor, not verified\)/.test(mail) && /Venue: FIXTURE Hall 3/.test(mail), mail.slice(0, 600));

  // ===== 7. The simple enquiry still works without the configurator and without technologies
  let r = await post({ sourcePath: "/contact" });
  ok("a general enquiry needs no technologies and no brief", r.status === 201 && row(r.j.reference, "cardinality(technologies) || ':' || (brief is null) || ':' || (reference_project_state is null)") === "0:true:true", JSON.stringify(r.j));

  // ===== 8. Limits: 40 stored in full, 41 refused out loud; unpublished selections are recorded, not dropped
  const forty = allTech.slice(0, 40);
  r = await post({ technologies: forty });
  ok("40 technologies are accepted and stored complete, in order", r.status === 201 && row(r.j.reference, "array_to_string(technologies, ',')") === forty.join(","), r.status);
  const ref40 = r.j.reference;
  r = await post({ technologies: allTech.slice(0, 41) });
  ok("41 are refused with a clear message and nothing is stored", r.status === 400 && /40/.test(r.j.errors?.technologies || "") && sql("select count(*) from enquiries where cardinality(technologies) > 40") === "0", JSON.stringify(r.j));
  r = await post({ technologies: ["tri-helix", "fx-draft-only", "not-a-technology"], referenceProject: "no-such-project" });
  ok("selections that are not published are reported to the visitor", r.status === 201 && r.j.selection.checked === true && r.j.selection.omitted.join() === "fx-draft-only,not-a-technology" && r.j.selection.referenceKept === false, JSON.stringify(r.j));
  ok("...and recorded on the enquiry, apart from the confirmed technologies", row(r.j.reference, "array_to_string(technologies, ',') || '|' || array_to_string(technologies_unmatched, ',') || '|' || reference_project_state || '|' || (reference_project_title is null)") === "tri-helix|fx-draft-only,not-a-technology|not_published|true");
  const refUnmatched = r.j.reference;
  r = await post({ brief: { space: { width: -4 } } });
  ok("invalid visitor data is a validation error, not an outage", r.status === 400 && !!r.j.errors?.brief, JSON.stringify(r.j));

  // ===== 9. Inbox: the structured brief
  const idOf = (ref) => sql(`select id from enquiries where reference='${ref}'`);
  await p.goto(`${BASE}/admin/enquiries/${idOf(ref1)}`, { waitUntil: "load" }); await p.waitForSelector("[data-enquiry-brief]");
  const inbox = await p.locator("[data-enquiry-brief]").innerText();
  ok("the inbox shows the structured brief: office, project, space, technologies, reference project", (await p.locator("[data-enquiry-tech]").getAttribute("data-count")) === "14" && (await p.locator("[data-enquiry-tech-item]").count()) === 14 && /Riyadh/.test(inbox) && /FIXTURE Hall 3/.test(inbox) && /width 8 m/.test(inbox) && (await p.locator("[data-enquiry-ref-state]").getAttribute("data-enquiry-ref-state")) === "confirmed" && (await p.locator("[data-enquiry-office]").count()) === 1, inbox.slice(0, 500));
  ok("visitor-provided information is told apart from verified CMS records", /Visitor/.test(inbox) && /CMS/.test(inbox));
  ok("a print control is offered", (await p.locator("[data-print]").count()) === 1);
  await shot(p, "inbox-structured", true);
  await p.emulateMedia({ media: "print" }); await shot(p, "inbox-print", true); await p.emulateMedia({ media: "screen" });
  await p.goto(`${BASE}/admin/enquiries/${idOf(ref40)}`, { waitUntil: "load" }); await p.waitForSelector("[data-enquiry-brief]");
  ok("the inbox lists all 40", (await p.locator("[data-enquiry-tech-item]").count()) === 40);
  await p.goto(`${BASE}/admin/enquiries/${idOf(refUnmatched)}`, { waitUntil: "load" }); await p.waitForSelector("[data-enquiry-brief]");
  ok("the inbox shows not-published selections apart, never as confirmed technologies", (await p.locator("[data-enquiry-tech-item]").count()) === 1 && /Fixture Draft Only|fx-draft-only/.test(await p.locator("[data-enquiry-unmatched]").innerText()) && /not-a-technology/.test(await p.locator("[data-enquiry-unmatched]").innerText()) && (await p.locator("[data-enquiry-ref-state]").getAttribute("data-enquiry-ref-state")) === "not_published");

  // ===== 10. Catalogue outage with the Phase 5 schema: everything is kept, marked unchecked; nothing is silently dropped
  sql("revoke select on public.content_published from anon"); restart();
  r = await post({ technologies: ["tri-helix", "holofan", "fx-draft-only"], referenceProject: GHE, brief: { city: "Dubai" } });
  ok("OUTAGE: the enquiry is stored complete and the visitor is told it could not be checked", r.status === 201 && r.j.selection.checked === false && r.j.selection.omitted.length === 0, JSON.stringify(r.j));
  const refOut = r.j.reference;
  ok("OUTAGE: every selection is kept as sent and marked unchecked; no title is claimed", row(refOut, "array_to_string(technologies, ',') || '|' || catalogue_checked || '|' || reference_project_state || '|' || reference_project_slug || '|' || (reference_project_title is null)") === `tri-helix,holofan,fx-draft-only|false|unchecked|${GHE}|true`, row(refOut, "catalogue_checked"));
  r = await post({ sourcePath: "/contact" });
  ok("OUTAGE: a general enquiry is still accepted", r.status === 201);
  const o = await fresh();
  await o.goto(BASE + "/project-brief", { waitUntil: "load" }); await o.evaluate(() => localStorage.setItem("enginious.brief.v1", JSON.stringify(["tri-helix"]))); await o.goto(BASE + "/project-brief?step=contact", { waitUntil: "load" }); await o.waitForSelector("#pb-message"); await sleep(400);
  await o.fill("#pb-message", "FIXTURE enquiry sent during a simulated outage."); await o.fill("#pb-name", "Fixture Visitor"); await o.fill("#pb-email", "outage-ui@example.test"); sql("delete from rate_limits");
  await o.locator("[data-brief-next]").click(); await o.waitForSelector("[data-brief-send]"); await o.locator("[data-brief-send]").click(); await o.waitForSelector("[data-brief-reference]", { timeout: 20000 });
  ok("OUTAGE: the visitor sees that the selection was received but not yet confirmed", (await o.locator("[data-sent-unchecked]").count()) === 1, await o.locator(".pb-done").innerText());
  await shot(o, "outage-structured-visitor");
  sql("grant select on public.content_published to anon"); restart();
  await p.goto(`${BASE}/admin/enquiries/${idOf(refOut)}`, { waitUntil: "load" }); await p.waitForSelector("[data-enquiry-brief]");
  ok("OUTAGE: the inbox marks that enquiry as not checked against the catalogue", (await p.locator("[data-enquiry-unchecked]").count()) >= 1 && (await p.locator("[data-enquiry-ref-state]").getAttribute("data-enquiry-ref-state")) === "unchecked");
  await shot(p, "outage-structured-inbox", true);
  r = await post({ technologies: ["tri-helix"] });
  ok("after the outage, checking resumes at once", r.status === 201 && r.j.selection.checked === true);

  // ===== 11. Application deployed BEFORE the migration (earlier schema): same journeys, nothing lost; outage is refused, not truncated
  const countBefore = sql("select count(*) from enquiries");
  psqlFile("supabase/rollback/phase5_rollback.sql"); restart();
  ok("EARLIER SCHEMA: the rollback script ran locally and the structured columns are gone", sql("select count(*) from information_schema.columns where table_name='enquiries' and column_name='storage_version'") === "0" && sql("select count(*) from enquiries") === countBefore);
  await p.goto(`${BASE}/admin/enquiries/${idOf(ref1)}`, { waitUntil: "load" }); await p.waitForSelector("[data-enquiry-brief]");
  ok("EARLIER SCHEMA: an enquiry rolled back to the earlier form still shows all 14 technologies and its reference project", (await p.locator("[data-enquiry-tech-item]").count()) === 14 && (await p.locator("[data-enquiry-ref]").count()) === 1 && (await p.locator("[data-enquiry-legacy]").count()) === 1);
  r = await post({ technologies: thirteen.concat(["holofan"]).filter((x, i, a) => a.indexOf(x) === i).slice(0, 14), referenceProject: GHE, brief: { event: "exhibition", city: "Dubai", attendance: 900 } });
  const refLegacy = r.j.reference;
  ok("EARLIER SCHEMA: a 14-technology brief is stored the earlier way, complete", r.status === 201 && row(refLegacy, "cardinality(technologies)") === "12" && /also=/.test(row(refLegacy, "source_path")) && /Project brief \(entered by the visitor\)/.test(row(refLegacy, "message")) && /Expected attendance: 900/.test(row(refLegacy, "message")), `${r.status} ${JSON.stringify(r.j)}`);
  sql("revoke select on public.content_published from anon"); restart();
  const n0 = sql("select count(*) from enquiries");
  r = await post({ technologies: ["tri-helix"] });
  ok("EARLIER SCHEMA + OUTAGE: refused with a clear retryable error; nothing is stored with something missing", r.status === 503 && r.j.error === "catalogue_unavailable" && r.j.retryable === true && sql("select count(*) from enquiries") === n0, JSON.stringify(r.j));
  r = await post({ sourcePath: "/contact" });
  ok("EARLIER SCHEMA + OUTAGE: a general enquiry is still accepted", r.status === 201);
  const f = await fresh();
  await f.goto(BASE + "/project-brief", { waitUntil: "load" }); await f.evaluate(() => { localStorage.setItem("enginious.brief.v1", JSON.stringify(["tri-helix", "holofan"])); sessionStorage.setItem("enginious.finder.v1", JSON.stringify({ event: "exhibition", objectives: ["attract"], preferences: [] })); });
  await f.goto(BASE + "/project-brief?step=project", { waitUntil: "load" }); await f.waitForSelector("#pb-venue"); await sleep(400); await f.fill("#pb-venue", "FIXTURE Hall 9");
  await f.locator("[data-brief-next]").click(); await f.waitForSelector("#pb-message");
  await f.fill("#pb-message", "FIXTURE enquiry that must survive a failed send."); await f.fill("#pb-name", "Fixture Visitor"); await f.fill("#pb-email", "failed-ui@example.test"); sql("delete from rate_limits");
  await f.locator("[data-brief-next]").click(); await f.waitForSelector("[data-brief-send]"); await f.locator("[data-brief-send]").click(); await f.waitForSelector("[data-brief-error]", { timeout: 20000 });
  const errText = await f.locator("[data-brief-error]").innerText();
  ok("FAILED SEND: the visitor gets an honest retryable message and no success", /could not confirm your selected technologies/i.test(errText) && /nothing was sent/i.test(errText) && (await f.locator("[data-brief-reference]").count()) === 0 && sql("select count(*) from enquiries where email='failed-ui@example.test'") === "0", errText);
  await shot(f, "outage-legacy-visitor", true);
  await f.locator("[data-brief-edit='contact']").click(); await sleep(300);
  const kept = (await f.inputValue("#pb-message")).includes("must survive") && (await f.inputValue("#pb-email")) === "failed-ui@example.test";
  await f.locator("[data-brief-back]").click(); await sleep(300);
  ok("FAILED SEND: every input is kept: message, contact, venue, answers and the selection", kept && (await f.inputValue("#pb-venue")) === "FIXTURE Hall 9" && (await f.locator("[data-brief-option='exhibition'][aria-pressed='true']").count()) === 1 && (await f.evaluate(() => JSON.parse(localStorage.getItem("enginious.brief.v1")).length)) === 2);
  sql("grant select on public.content_published to anon"); restart(); sql("delete from rate_limits");
  await f.goto(BASE + "/project-brief?step=review", { waitUntil: "load" }).catch(() => {});
  // ===== 12. The migration is applied AFTER the application: structured storage starts by itself; historical enquiries stay readable
  psqlFile("supabase/migrations/20261219000000_phase5_enquiry_brief.sql"); restart();
  r = await post({ technologies: forty });
  ok("MIGRATION APPLIED: the same application now stores the structured form, 40 complete", r.status === 201 && row(r.j.reference, "storage_version || ':' || cardinality(technologies)") === "2:40");
  ok("MIGRATION APPLIED: enquiries written the earlier way were not rewritten", row(refLegacy, "storage_version || ':' || cardinality(technologies)") === "1:12" && /also=/.test(row(refLegacy, "source_path")));
  await p.goto(`${BASE}/admin/enquiries/${idOf(refLegacy)}`, { waitUntil: "load" }); await p.waitForSelector("[data-enquiry-brief]");
  ok("HISTORICAL: an earlier-form enquiry shows all 14 technologies in order, its reference project and its notes", (await p.locator("[data-enquiry-tech-item]").count()) === 14 && (await p.locator("[data-enquiry-ref]").count()) === 1 && (await p.locator("[data-enquiry-legacy]").count()) === 1 && /Expected attendance: 900/.test(await p.locator("[data-enquiry-message]").innerText()));
  await shot(p, "inbox-historical", true);

  // ===== 13. Phones
  const m = await fresh(390, 844, { hasTouch: true, isMobile: true });
  await m.goto(BASE + "/experience-finder", { waitUntil: "load" }); await m.waitForSelector("[data-finder-step='event']"); await sleep(400);
  await m.locator("[data-finder-option='exhibition']").tap(); await m.locator("[data-finder-next]").tap(); await sleep(300);
  await m.locator("[data-finder-option='attract']").tap(); await m.locator("[data-finder-next]").tap(); await sleep(300);
  await m.locator("[data-finder-option='small']").tap(); await shot(m, "m-finder-question"); await m.locator("[data-finder-next]").tap(); await sleep(300);
  await m.locator("[data-finder-skip]").tap(); await sleep(300); await m.locator("[data-finder-next]").tap(); await m.waitForSelector("[data-finder-results]"); await sleep(600);
  const small = await m.evaluate(() => [...document.querySelectorAll(".xf button, .xf a.btn")].filter((e) => e.offsetParent && (e.getBoundingClientRect().height < 40)).map((e) => e.textContent.trim().slice(0, 30)));
  ok("PHONE: the Finder completes by touch, without sideways scrolling, with comfortable targets", (await m.locator("[data-finder-result]").count()) >= 1 && (await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0 && small.length === 0, small);
  await shot(m, "m-finder-results", true);
  await m.locator("[data-finder-results] [data-finder-result] [data-brief-state]").first().tap(); await sleep(300);
  await m.locator("[data-finder-review]").tap(); await m.waitForURL(/\/project-brief/); await m.waitForSelector("[data-brief-selection]"); await sleep(500);
  ok("PHONE: the brief opens with the chosen technology and no sideways scrolling", (await m.locator("[data-brief-tech]").count()) === 1 && (await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await shot(m, "m-brief-selection", true);
  await m.locator("[data-brief-next]").tap(); await sleep(400); await shot(m, "m-brief-project", true);
  ok("PHONE: the project step fits", (await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await m.goto(BASE + "/inside-the-build", { waitUntil: "load" }); await sleep(800);
  for (let i = 0; i < 7; i++) { await m.locator("[data-build-stage]").nth(i).scrollIntoViewIfNeeded(); await sleep(300); }
  ok("PHONE: Inside the Build fits and its stage strip stays reachable", (await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0 && (await m.locator("[data-build-nav]").isVisible()));
  await m.locator("[data-build-stage]").nth(1).scrollIntoViewIfNeeded(); await sleep(500); await shot(m, "m-build-stage");

  // ===== 14. Keyboard
  const k = await fresh();
  await k.goto(BASE + "/experience-finder", { waitUntil: "load" }); await k.waitForSelector("[data-finder-step='event']"); await sleep(400);
  await k.locator("[data-finder-option='exhibition']").focus(); await k.keyboard.press("Space"); await sleep(150);
  await k.locator("[data-finder-next]").focus(); await k.keyboard.press("Enter"); await sleep(400);
  ok("KEYBOARD: an answer and Next work from the keyboard, and focus moves to the new question", (await k.locator("[data-finder-step]").getAttribute("data-finder-step")) === "objectives" && (await k.evaluate(() => !!document.activeElement && document.activeElement !== document.body)));

  // ===== 15. Switching off hides again
  merge("setting", "site", { build_enabled: false }); await publishInEditor(p, BASE, "setting", "site");
  sql(`update content_items set draft = draft || '{"enabled":false}'::jsonb where type='finder'`); await publishInEditor(p, BASE, "finder", "experience-finder"); await sleep(1200);
  ok("switched off in the CMS, both pages and their links are gone again", (await status("/experience-finder")) === 404 && (await status("/inside-the-build")) === 404 && (await (async () => { await v0.goto(BASE + "/technologies", { waitUntil: "load" }); return (await v0.locator("[data-finder-entry], [data-build-entry]").count()) === 0; })()));
  ok("...and the project brief still works with the built-in questions", (await status("/project-brief")) === 200);
  ok("no real mail left the machine: the local stand-in received every notification", (await (await fetch(MAIL + "/__sent")).json()).length >= 1);
  ok("no page errors in the browser", errors.length === 0, errors.join(" | "));

  // ===== recordings (optional)
  if (VIDEO) {
    sql(`update content_items set draft = draft || '{"enabled":true}'::jsonb where type='finder'`); await publishInEditor(p, BASE, "finder", "experience-finder");
    merge("setting", "site", { build_enabled: true }); await publishInEditor(p, BASE, "setting", "site"); await sleep(1200);
    const rec = async (name, fn, w2 = 1280, h2 = 720) => { const c = await b.newContext({ viewport: { width: w2, height: h2 }, recordVideo: { dir: VIDEO, size: { width: w2, height: h2 } } }); const v = await c.newPage(); await fn(v); const vp = await v.video().path(); await c.close(); require("fs").renameSync(vp, `${VIDEO}/${name}.webm`); };
    await rec("journey-inside-the-build", async (v) => { await v.goto(BASE + "/inside-the-build", { waitUntil: "load" }); await sleep(1500); for (let i = 0; i < 7; i++) { await v.locator("[data-build-stage]").nth(i).scrollIntoViewIfNeeded(); await v.mouse.wheel(0, 260); await sleep(1500); if (i === 1) { const rg = v.locator("[data-build-compare] input[type=range]").first(); await rg.focus(); for (let j = 0; j < 14; j++) { await v.keyboard.press("ArrowRight"); await sleep(70); } for (let j = 0; j < 22; j++) { await v.keyboard.press("ArrowLeft"); await sleep(70); } } } });
    await rec("journey-experience-finder", async (v) => { await v.goto(BASE + "/experience-finder", { waitUntil: "load" }); await sleep(1200); await v.locator("[data-finder-option='exhibition']").click(); await sleep(700); await v.locator("[data-finder-next]").click(); await sleep(700); await v.locator("[data-finder-option='attract']").click(); await sleep(400); await v.locator("[data-finder-option='visual']").click(); await sleep(700); await v.locator("[data-finder-next]").click(); await sleep(700); await v.locator("[data-finder-option='medium']").click(); await sleep(700); await v.locator("[data-finder-next]").click(); await sleep(700); await v.locator("[data-finder-option='kinetic']").click(); await sleep(700); await v.locator("[data-finder-next]").click(); await sleep(800); await v.locator("[data-finder-next]").click(); await sleep(2000); await v.mouse.wheel(0, 420); await sleep(1500); await v.locator("[data-finder-result='tri-helix'] [data-brief-state]").click(); await sleep(1500); await v.mouse.wheel(0, 700); await sleep(2000); });
    await rec("journey-project-brief", async (v) => { await v.goto(BASE + "/technologies", { waitUntil: "load" }); await v.evaluate(() => { localStorage.setItem("enginious.brief.v1", JSON.stringify(["tri-helix", "holofan", "interactive-wall"])); sessionStorage.setItem("enginious.finder.v1", JSON.stringify({ event: "exhibition", objectives: ["attract", "visual"], preferences: ["kinetic"], space: "medium" })); }); await v.goto(BASE + "/project-brief", { waitUntil: "load" }); await sleep(1800); await v.locator("[data-brief-tech-remove]").last().click(); await sleep(1000); await v.locator("[data-brief-next]").click(); await sleep(1500); await v.fill("#pb-city", "Dubai"); await v.fill("#pb-venue", "FIXTURE Hall 3"); await sleep(600); await v.mouse.wheel(0, 500); await sleep(1200); await v.locator("[data-brief-next]").click(); await sleep(800); await v.fill("#pb-message", "FIXTURE enquiry from a local recording. Not a real project."); await v.fill("#pb-name", "Fixture Visitor"); await v.fill("#pb-email", "recording@example.test"); await sleep(800); await v.locator("[data-brief-next]").click(); await sleep(2200); sql("delete from rate_limits"); await v.locator("[data-brief-send]").click(); await v.waitForSelector("[data-brief-reference]"); await sleep(2200); });
  }
  console.log(`\nphase5-e2e: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
