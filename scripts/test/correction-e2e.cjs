// Phase 3 correction pass, end to end (LOCAL stand-ins only): client permissions on every publishing path, tag list protection on the
// server, relationship ids surviving bulk edits, countries (aliases, several countries, old links), the industry list, the reference
// project reaching a stored enquiry, technology pages without empty headings, and the compact Work filters.
// Everything written here is an isolated FIXTURE in the local test database. No real enquiry or email leaves this machine.
const { chromium } = require("playwright");
const crypto = require("crypto");
const { importDrafts, adoptAll, approveFixtureClients } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const SHOTS = process.env.SHOTS || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (q) => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + String(extra).slice(0, 300) : "")); } };
const get = async (p) => { const r = await fetch(BASE + p, { redirect: "manual" }); return { status: r.status, text: await r.text() }; };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/c-${name}.png`, fullPage: full }); };
const merge = (type, slug, obj) => sql(`update content_items set draft = draft || '${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb where type='${type}' and slug='${slug}'`);
const pubBtn = (p) => p.getByRole("button", { name: /Save and (publish|update live page)/ });
const publish = (p) => pubBtn(p).click().then(() => p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 })).then(() => sleep(900));

const reviewAndPublishPlain = async (p) => {
  await p.goto(`${BASE}/admin/content/client`, { waitUntil: "load" });
  await p.getByRole("button", { name: "Review and publish imported content" }).click();
  await p.getByLabel(/I have opened and reviewed every imported item/).check();
  await p.getByRole("button", { name: "Publish reviewed content" }).click();
  await p.waitForFunction(() => /Published \d+ reviewed item/.test(document.body.innerText), null, { timeout: 40000 });
};

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const p = await c.newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  const errors = []; p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`));
  const open = async (type, slug) => { const id = sql(`select id from content_items where type='${type}' and slug='${slug}'`); await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title"); return id; };
  const liveClients = () => Number(sql("select count(*) from content_published where type='client'"));
  await adoptAll(p, BASE, ["project", "technology", "setting"]);

  // ===== 1. Client permissions: reviewed import, single publish, bulk publish
  await importDrafts(p, BASE, "client");
  const clients = sql("select string_agg(slug, ',' order by sort_order, title) from content_items where type='client'").split(",");
  await p.goto(`${BASE}/admin/content/client`, { waitUntil: "load" });
  await p.getByRole("button", { name: "Review and publish imported content" }).click();
  await p.getByLabel(/I have opened and reviewed every imported item/).check();
  await p.getByRole("button", { name: "Publish reviewed content" }).click(); await sleep(4000);
  ok("reviewed import: clients without name permission are not published (nothing goes live)", liveClients() === 0, `live=${liveClients()}`);
  ok("reviewed import: the refusal says what is missing", /permission/i.test(await p.locator("body").innerText()));
  await shot(p, "client-import-refused");
  const [a, bb, cc] = clients;
  await open("client", a); await pubBtn(p).click(); await sleep(2500);
  ok("single publish: a client without name permission is refused", liveClients() === 0);
  // With the permissions recorded (local fixture), the reviewed import publishes; this is the step that adopts the type.
  approveFixtureClients(); sql("update content_items set draft = draft - '_logo_approved' where type='client'");
  await reviewAndPublishPlain(p);
  ok("reviewed import: clients with name permission and no logo publish (name-only clients need no logo approval)", liveClients() === clients.length, `live=${liveClients()} of ${clients.length}`);
  const liveV = (s) => sql(`select coalesce(published_version, 0) from content_items where type='client' and slug='${s}'`);
  // Single publish of an edit: permission withdrawn in the working copy -> refused, and the live copy stays as it was.
  const va = liveV(a);
  sql(`update content_items set draft = (draft - '_display_approved') || '{"industry":"Fixture industry"}'::jsonb where type='client' and slug='${a}'`);
  await open("client", a); await pubBtn(p).click(); await sleep(2500);
  ok("single publish: refused with a clear message when the name permission is not recorded; the live client is not unpublished", liveV(a) === va && liveClients() === clients.length && /permission to show this client's name publicly/i.test(await p.locator("body").innerText()));
  await shot(p, "client-publish-refused");
  const vb = liveV(bb);
  merge("client", bb, { logo_dark: "00000000-0000-4000-8000-000000000001" });
  await open("client", bb); await pubBtn(p).click(); await sleep(2500);
  ok("single publish: a logo (either version) needs logo approval as well", liveV(bb) === vb && /Logo use approved/i.test(await p.locator("body").innerText()));
  sql(`update content_items set draft = (draft - 'logo_dark') || '{"industry":"Fixture industry"}'::jsonb where type='client' and slug='${bb}'`);
  // Bulk publish: a has no permission, bb and cc have; only bb and cc may go live.
  merge("client", cc, { industry: "Fixture industry" });
  const vc = liveV(cc);
  await p.goto(`${BASE}/admin/content/client`, { waitUntil: "load" });
  await p.locator("input[data-bulk-all]").first().check(); await p.locator("[data-bulk-publish]").click(); await p.locator("[data-bulk-run]").click(); await p.waitForSelector("[data-bulk-results]", { timeout: 30000 });
  ok("bulk publish: clients with permission are published, the one without is refused", liveV(a) === va && Number(liveV(bb)) > Number(vb) && Number(liveV(cc)) > Number(vc), `${va}->${liveV(a)} ${vb}->${liveV(bb)} ${vc}->${liveV(cc)}`);
  ok("bulk publish names the reason for the refused client", /permission/i.test(await p.locator("[data-bulk-results]").innerText()));
  ok("internal approval fields are not in the public copy", sql("select count(*) from content_published where type='client' and (data ? '_display_approved' or data ? '_logo_approved')") === "0");
  await p.goto(BASE + "/admin/health", { waitUntil: "load" });
  const health1 = await p.locator("body").innerText();
  ok("Content Health lists a live client without recorded permission once, as a legacy exception", (health1.match(/no public display permission on record/g) || []).length === 1);

  // ===== 2. Tag list protection on the server
  await p.goto(BASE + "/admin/tags", { waitUntil: "load" });
  for (const n of ["Sports", "Temp"]) { await p.fill("#tag-new", n); await p.locator("[data-tag-add]").click(); }
  await p.locator("[data-tags-save]").click(); await p.waitForSelector("[data-tags-message]", { timeout: 15000 });
  const techs = sql("select string_agg(slug, ',' order by sort_order, title) from content_items where type='technology'").split(",");
  await p.goto(BASE + "/admin/tags", { waitUntil: "load" }); // the page now believes "temp" is unused: Delete is enabled
  merge("technology", techs[0], { tags: ["temp"] }); // ...and meanwhile another editor tags a technology
  await p.locator("[data-tag-row='temp'] [data-tag-delete]").click(); await p.locator("[data-tags-save]").click(); await p.waitForSelector("[data-tags-message]", { timeout: 15000 });
  const tagMsg = await p.locator("[data-tags-message]").innerText();
  ok("a stale page cannot delete a tag that came into use: the server refuses and names the record", sql("select count(*) from content_items, jsonb_array_elements(draft->'technology_tags') x where type='setting' and slug='site' and x->>'key'='temp'") === "1" && /in use|still/i.test(tagMsg), tagMsg);
  await shot(p, "tag-delete-refused");
  await p.goto(BASE + "/admin/tags", { waitUntil: "load" });
  await p.locator("[data-tag-row='temp'] [data-tag-name]").fill("Temporary"); await p.locator("[data-tags-save]").click(); await p.waitForSelector("[data-tags-message]", { timeout: 15000 });
  ok("renaming keeps the key, so the technology keeps its tag", sql("select x->>'key' from content_items, jsonb_array_elements(draft->'technology_tags') x where type='setting' and slug='site' and x->>'label'='Temporary'") === "temp" && sql(`select draft->'tags' ? 'temp' from content_items where type='technology' and slug='${techs[0]}'`) === "t");
  await p.goto(BASE + "/admin/tags", { waitUntil: "load" });
  await p.locator("[data-tag-row='temp'] [data-tag-retire]").click(); await p.locator("[data-tags-save]").click(); await p.waitForSelector("[data-tags-message]", { timeout: 15000 });
  ok("retiring keeps the association on the record", sql(`select draft->'tags' ? 'temp' from content_items where type='technology' and slug='${techs[0]}'`) === "t");
  // A retired tag cannot be newly added in the editor (the editor page was opened while the tag was still active).
  sql(`update content_items set draft = jsonb_set(draft, '{technology_tags}', (select jsonb_agg(x - 'retired') from jsonb_array_elements(draft->'technology_tags') x)) where type='setting' and slug='site'`);
  await open("technology", techs[1]);
  sql(`update content_items set draft = jsonb_set(draft, '{technology_tags}', (select jsonb_agg(case when x->>'key'='temp' then x || '{"retired":true}' else x end) from jsonb_array_elements(draft->'technology_tags') x)) where type='setting' and slug='site'`);
  await p.locator("[data-multipick-option='temp']").first().check({ force: true }); await p.getByRole("button", { name: "Save draft" }).click(); await sleep(2500);
  ok("a retired tag cannot be newly assigned: the save is refused", sql(`select coalesce(draft->'tags','[]') ? 'temp' from content_items where type='technology' and slug='${techs[1]}'`) === "f" && /retired or no longer in the tag list/i.test(await p.locator("body").innerText()));
  // Bulk tagging changes the tags and nothing else: relationship ids, category and media stay byte for byte.
  const rest = () => sql(`select md5(string_agg((draft - 'tags')::text, '|' order by slug)) from content_items where type='technology'`);
  const refIds = () => sql(`select count(*) from content_items where type='technology' and draft ? 'ref_ids'`);
  const before = rest(), idsBefore = refIds();
  await p.goto(BASE + "/admin/content/technology", { waitUntil: "load" });
  await p.locator("input[data-bulk-all]").first().check(); await p.selectOption("[data-bulk-tag]", "sports"); await p.locator("[data-bulk-tag-add]").click(); await p.locator("[data-bulk-run]").click(); await p.waitForSelector("[data-bulk-results]", { timeout: 30000 });
  ok("bulk tagging adds the tag", Number(sql("select count(*) from content_items where type='technology' and draft->'tags' ? 'sports'")) >= 3);
  ok("bulk tagging leaves relationship ids, category, media and every other field untouched", rest() === before && refIds() === idsBefore, `ids ${idsBefore} -> ${refIds()}`);

  // ===== 3. Countries
  const projects = sql("select string_agg(slug, ',' order by sort_order, title) from content_items where type='project' and slug <> 'whx'").split(",");
  const [tour, multi, vague, picked] = projects;
  merge("project", tour, { location: "UAE, Qatar, Oman, Bahrain, KSA", region: "international" });
  merge("project", multi, { location: "UAE (multi-location)", region: "uae" });
  merge("project", vague, { location: "Middle East roadshow", region: "international" });
  merge("project", picked, { location: "Lusail Boulevard", region: "international", countries: ["qa"] });
  for (const s of [tour, multi, vague, picked]) { await open("project", s); if (s === vague) { ok("CMS: an unclear Location gets guidance on the Countries field (nothing is guessed)", /does not state a country clearly/i.test(await p.locator("body").innerText())); await shot(p, "project-country-guidance"); } await publish(p); }
  const w = await (await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage(); w.on("pageerror", (e) => errors.push(`${w.url()} ${e.message}`));
  const cards = () => w.$$eval("[data-work-card]", (els) => els.map((e) => e.getAttribute("data-work-card")));
  const at = async (qs) => { await w.goto(BASE + "/work" + qs, { waitUntil: "load" }); await sleep(700); return cards(); };
  const sa = await at("?country=sa");
  const names = await w.$$eval("select[data-work-filter='country'] option", (o) => o.map((x) => x.textContent));
  ok("one option per country: Saudi Arabia appears once and there is no separate KSA", names.filter((n) => /saudi|ksa/i.test(n)).join() === "Saudi Arabia" && names.filter((n) => /^(UAE|United Arab Emirates)$/i.test(n)).join() === "UAE", names.join("|"));
  ok("a project in five countries is listed under Saudi Arabia together with the Saudi projects", sa.includes(tour) && sa.length > 1, sa.join());
  for (const legacy of ["KSA", "Saudi%20Arabia", "saudi-arabia", "ksa"]) { const l = await at("?country=" + legacy); ok(`an older link (?country=${legacy}) shows the same projects`, l.join() === sa.join(), l.join()); }
  for (const id of ["ae", "qa", "om", "bh"]) ok(`the same project is listed under ${id}`, (await at("?country=" + id)).includes(tour));
  ok("\"UAE (multi-location)\" is understood as the UAE", (await at("?country=United%20Arab%20Emirates")).includes(multi));
  ok("chosen Countries win when the Location names no country", (await at("?country=qa")).includes(picked));
  const all = await at("");
  ok("a project in several countries has one card, not one per country", all.filter((s) => s === tour).length === 1 && new Set(all).size === all.length);
  ok("an unclear Location is listed but sits under no country", all.includes(vague) && !(await w.$$eval("select[data-work-filter='country'] option", (o) => o.map((x) => x.textContent))).some((n) => /middle east/i.test(n)));
  ok("region filters agree: the tour appears under Saudi Arabia and under UAE", (await at("?region=ksa")).includes(tour) && (await at("?region=uae")).includes(tour));

  // ===== 4. Industries
  const sectors = sql("select string_agg(distinct draft->>'sector', '|') from content_items where type='project' and coalesce(draft->>'sector','') <> ''").split("|");
  merge("project", tour, { sector: "Defense" }); merge("project", multi, { sector: "Defence & Aviation" });
  await open("project", tour); await publish(p); await open("project", multi); await publish(p);
  const projMd5 = () => sql("select md5(string_agg(draft::text, '|' order by slug)) from content_items where type='project'");
  const pm = projMd5();
  await p.goto(BASE + "/admin/industries", { waitUntil: "load" });
  ok("Industries: with no list yet, every text in use is offered for a decision", (await p.locator("[data-industries-empty]").count()) === 1 && (await p.locator("[data-industry-stray]").count()) >= 2);
  await p.locator("[data-industry-stray='Defence & Aviation' i] [data-industry-add]").click(); await p.waitForSelector("[data-industry-message]", { timeout: 15000 }); await sleep(800);
  await p.goto(BASE + "/admin/industries", { waitUntil: "load" });
  ok("a near-duplicate gets a suggestion that is shown, not applied", (await p.locator("[data-industry-stray='Defense'] [data-industry-suggestion]").count()) === 1 && (await p.locator("[data-industry-row]").count()) === 1);
  await shot(p, "industries", true);
  await p.locator("[data-industry-stray='Defense'] [data-industry-alias]").click(); await p.waitForSelector("[data-industry-message]", { timeout: 15000 }); await sleep(800);
  ok("recording another spelling changes Site settings only: no project record is edited", projMd5() === pm && sql("select draft->'industries'->0->>'aliases' from content_items where type='setting' and slug='site'") === "Defense");
  ok("the list is not public until Site settings is published", !(await get("/work")).text.includes("defence-and-aviation") && sql("select coalesce(jsonb_array_length(data->'industries'),0) from content_published where type='setting' and slug='site'") === "0");
  await open("setting", "site"); await publish(p);
  await at("");
  const inds = await w.$$eval("select[data-work-filter='sector'] option", (o) => o.map((x) => x.textContent));
  ok("public: both spellings appear as one industry", inds.filter((n) => /defen[cs]e/i.test(n)).join().toLowerCase() === "defence & aviation", inds.join("|"));
  const byInd = await at("?sector=defense");
  ok("an older industry link (?sector=defense) still works and lists both projects", byInd.includes(tour) && byInd.includes(multi), byInd.join());
  // An industry in use cannot be removed from the list (Site settings editor, server side).
  const sid = sql("select id from content_items where type='setting' and slug='site'");
  sql(`update content_items set draft = draft || '{"industries":[{"label":"Keep Me"}]}'::jsonb where id='${sid}'`); // simulate a stale editor that lost the row
  await open("setting", "site"); await pubBtn(p).click(); await sleep(3000);
  ok("publishing Site settings cannot drop an industry that published projects use", sql("select lower(data->'industries'->0->>'label') from content_published where type='setting' and slug='site'") === "defence & aviation" && /Defence & Aviation/i.test(await p.locator("body").innerText()));
  sql(`update content_items set draft = draft || '{"industries":[{"label":"Defence & Aviation","aliases":"Defense"}]}'::jsonb where id='${sid}'`);
  void sectors;

  // ===== 5. Start a similar project
  await w.goto(BASE + "/work/whx", { waitUntil: "load" });
  const cta = await w.locator("a[data-project-cta]").first().getAttribute("href");
  ok("the case-study button carries the project, not a single technology", cta === "/contact?project=whx", cta);
  await w.goto(BASE + "/contact?tech=tri-helix", { waitUntil: "load" }); await sleep(800); // an earlier selection in the brief
  await w.goto(BASE + cta, { waitUntil: "load" }); await sleep(1000);
  ok("Contact shows the reference project", (await w.locator("[data-ref-project='whx']").count()) === 1 && /WHX/i.test(await w.locator("[data-ref-project='whx']").innerText()));
  const chips = () => w.$$eval("[data-ref-tech]", (els) => els.map((e) => `${e.getAttribute("data-ref-tech")}${e.getAttribute("data-suggested") ? "*" : ""}`));
  const first = await chips();
  ok("both technologies of the project are offered, marked as suggestions, next to the earlier selection", first.includes("dna-xs*") && first.includes("arc-shift*") && first.includes("tri-helix") && new Set(first.map((x) => x.replace("*", ""))).size === first.length, first.join());
  await w.locator("[data-ref-project='whx']").scrollIntoViewIfNeeded(); await shot(w, "contact-reference");
  await w.locator("[data-ref-tech='arc-shift']").click(); await sleep(400);
  await w.reload({ waitUntil: "load" }); await sleep(900);
  const second = await chips();
  ok("a removed suggestion is not added again on reload", !second.some((x) => x.startsWith("arc-shift")) && second.includes("dna-xs*") && second.includes("tri-helix"), second.join());
  await w.locator("[data-ref-project-remove]").click(); await sleep(500);
  ok("the reference can be removed; the earlier selection stays", (await w.locator("[data-ref-project]").count()) === 0 && (await chips()).includes("tri-helix") && !/project=/.test(w.url()));
  ok("an unpublished or unknown project in the link shows no reference", await (async () => { await w.goto(BASE + "/contact?project=no-such-project", { waitUntil: "load" }); await sleep(700); return (await w.locator("[data-ref-project]").count()) === 0 && (await w.locator("form").count()) >= 1; })());
  // Stored enquiry (LOCAL API and local mail stand-in only).
  const body = (extra) => ({ submissionId: crypto.randomUUID(), region: "uae", name: "Fixture Visitor", email: "fixture@client.test", company: "Fixture Co", country: "UAE", projectType: "event", eventDate: "", budget: "50-150k", message: "Fixture enquiry about a similar project.", technologies: ["dna-xs", "arc-shift"], website: "", sourcePath: "/contact", ...extra });
  let r = await fetch(BASE + "/api/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body({ referenceProject: "whx" })) }); let j = await r.json();
  const row = sql(`select source_path || '|' || technologies::text || '|' || region from enquiries where reference='${j.reference}'`);
  ok("the stored enquiry carries the reference project and both technologies, and keeps its region", r.status === 201 && /^\/contact\?project=whx&title=/.test(row) && /\{dna-xs,arc-shift\}\|uae$/.test(row), row);
  r = await fetch(BASE + "/api/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body({ referenceProject: "phase-three-not-published", technologies: ["dna-xs", "not-a-technology"], email: "fixture2@client.test" })) }); j = await r.json();
  const row2 = sql(`select source_path || '|' || technologies::text from enquiries where reference='${j.reference}'`);
  ok("a project or technology that is not published is dropped on the server; the enquiry is still stored", r.status === 201 && row2 === "/contact|{dna-xs}", row2);
  const eid = sql("select id from enquiries where source_path like '/contact?project=whx%' limit 1");
  await p.goto(`${BASE}/admin/enquiries/${eid}`, { waitUntil: "load" });
  ok("the enquiry in the CMS shows the reference project", (await p.locator("[data-enquiry-ref]").count()) === 1 && /WHX/i.test(await p.locator("[data-enquiry-ref]").innerText()));
  await shot(p, "enquiry-reference");
  await sleep(1200);
  const sent = await (await fetch("http://127.0.0.1:54399/__sent")).json().catch(() => []);
  ok("the staff notification names the reference project (local mail stand-in)", sent.some((m) => /Reference project: .*\(\/work\/whx\)/.test(`${m.text || ""}${m.html || ""}`)), sent.length ? Object.keys(sent[0]).join() : "no mail");

  // ===== 6. Technology pages: no heading without content
  const emptyHeads = async (slug) => { await w.goto(BASE + "/technologies/" + slug, { waitUntil: "load" }); await sleep(500); return w.evaluate(() => [...document.querySelectorAll("main h2, main h3")].filter((h) => { let n = h.nextElementSibling; while (n && /^H[1-6]$/.test(n.tagName) === false && !(n.textContent || "").trim() && !n.querySelector("img,video,iframe,svg,a,button")) n = n.nextElementSibling; return !n || /^H[23]$/.test(n.tagName) && n.tagName <= h.tagName; }).map((h) => h.textContent)); };
  for (const s of ["tri-helix", "arc-shift"]) { const e = await emptyHeads(s); ok(`${s} (older fields only): every heading has content under it`, e.length === 0, e.join(" | ")); }
  ok("Tri-Helix has no empty \"What it does\" and one applications section", await w.goto(BASE + "/technologies/tri-helix", { waitUntil: "load" }).then(async () => (await w.locator("[data-tech-section='applications']").count()) <= 1 && (await w.locator("h2", { hasText: /^Suitable applications$/ }).count()) === 0 && (await w.locator("main h1").count()) === 1));
  await shot(w, "tech-tri-helix", true);
  merge("technology", "arc-shift", { use_cases: ["Product launches", "Exhibition stands"], event_types: ["event", "permanent"], interaction: "Visitors move the screens by hand.", short_answer: "A fixture short answer for the test." });
  await open("technology", "arc-shift"); await publish(p);
  const e2 = await emptyHeads("arc-shift");
  ok("a technology with the newer fields: every heading has content, applications are one section", e2.length === 0 && (await w.locator("[data-tech-section='applications']").count()) === 1 && (await w.locator("[data-tech-section='applications'] [data-tech-section='suitable']").count()) <= 1 && (await w.locator("main > * [data-tech-section='suitable']").count()) <= 1, e2.join(" | "));
  await shot(w, "tech-new-fields", true);

  // ===== 7. Work filters
  await at("");
  ok("industry is a compact dropdown, not a long row of chips", (await w.locator("select[data-work-filter='sector']").count()) === 1 && (await w.getByRole("group", { name: "Filter by sector" }).count()) === 0 && (await w.getByRole("group", { name: "Filter by region" }).count()) === 1);
  const firstCardTop = await w.locator("[data-work-card]").first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  ok("the first project is visible without scrolling on a desktop screen", firstCardTop < 900, `top=${Math.round(firstCardTop)}`);
  await shot(w, "work-desktop");
  await w.getByRole("group", { name: "Filter by region" }).getByRole("button", { name: "UAE", exact: true }).click(); await sleep(300);
  await w.selectOption("select[data-work-filter='country']", "ae"); await sleep(300);
  ok("active filters are listed with a count and can be cleared in one step", (await w.locator("[data-work-active] [data-work-remove]").count()) === 2 && /\d+ projects? of \d+/.test(await w.locator("[data-work-count]").innerText()) && /region=uae/.test(w.url()) && /country=ae/.test(w.url()));
  await w.goBack(); await sleep(400);
  ok("Back steps through the filters", /region=uae/.test(w.url()) && !/country=/.test(w.url()) && (await w.locator("[data-work-active] [data-work-remove]").count()) === 1);
  await w.goForward(); await sleep(300); await w.locator("[data-work-clear]").click(); await sleep(300);
  ok("Clear all returns the full list", !/[?&](region|country)=/.test(w.url()) && (await cards()).length === all.length);
  await w.goto(BASE + "/work?q=zzzz-no-such-project", { waitUntil: "load" }); await sleep(600);
  ok("an empty result explains itself and offers a way back", (await w.locator("[data-work-empty]").count()) === 1 && /Show all/.test(await w.locator("[data-work-empty]").innerText()));
  ok("the introduction does not advertise filters", !/Filter by industry, place, technology, project type/.test((await get("/work")).text));
  await w.goto(BASE + "/work?region=uae", { waitUntil: "load" }); await sleep(500);
  await w.keyboard.press("Tab"); const focusable = await w.evaluate(() => { const f = document.querySelector(".wk-filters"); return !!f && [...f.querySelectorAll("button, select, input")].every((el) => el.tabIndex >= 0); });
  ok("every filter control can be reached with the keyboard and has a label", focusable && (await w.$$eval(".wk-filters select, .wk-filters input", (els) => els.every((el) => !!el.id && !!document.querySelector(`label[for="${el.id}"]`)))));
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 3 : 1, hasTouch: true, isMobile: true }); const mp = await m.newPage();
  await mp.goto(BASE + "/work", { waitUntil: "load" }); await sleep(800);
  const mTop = await mp.locator("[data-work-card]").first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  ok("phone: no sideways scrolling, dropdowns sit behind one Filters button, first project within about one screen", (await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)) && (await mp.locator(".wk-more-btn").isVisible()) && !(await mp.locator("select[data-work-filter='country']").isVisible()) && mTop < 900, `top=${Math.round(mTop)}`);
  await shot(mp, "work-mobile");
  await mp.locator(".wk-more-btn").tap(); await sleep(300);
  ok("phone: the Filters button opens the dropdowns", await mp.locator("select[data-work-filter='country']").isVisible());
  await shot(mp, "work-mobile-open");
  await mp.goto(BASE + "/work/whx", { waitUntil: "load" }); await sleep(500);
  ok("phone: the case study fits the screen", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await shot(mp, "case-study-mobile", true);
  await w.goto(BASE + "/work/whx", { waitUntil: "load" }); await sleep(500); await shot(w, "case-study-desktop", true);
  const tight = await w.evaluate(() => [...document.querySelectorAll(".pj-sections section > h2")].filter((h) => h.nextElementSibling && h.nextElementSibling.getBoundingClientRect().top - h.getBoundingClientRect().bottom < 8).map((h) => h.textContent));
  ok("case study: every chapter heading has space before its content", tight.length === 0, tight.join(" | "));

  // ===== 8. Content Health: grouped, not per record
  await p.goto(BASE + "/admin/health", { waitUntil: "load" });
  const health = await p.locator("body").innerText();
  ok("Content Health: unclear countries are one grouped line", (health.match(/Location that does not name a country clearly/g) || []).length === 1);
  ok("Content Health: client names on projects without an approved client record are one grouped line", (health.match(/with no approved client record behind it/g) || []).length === 1);
  ok("Content Health: industry texts outside the list are one grouped line", (health.match(/not in the industry list/g) || []).length === 1);
  await shot(p, "content-health", true);

  ok("no script errors on the pages visited", errors.length === 0, errors.slice(0, 3).join(" | "));
  console.log(`\ncorrection-e2e: ${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("  FAIL suite crashed -> " + (e.stack || e).toString().slice(0, 600)); console.log(`\ncorrection-e2e: ${pass} passed, ${fail + 1} failed`); process.exit(1); });
