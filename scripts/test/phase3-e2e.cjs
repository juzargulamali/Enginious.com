// Phase 3 end to end (LOCAL stand-ins only): technology tags (manager, bulk, editor, public filters), the technology catalogue and detail
// pages, Work discovery, case-study galleries with the lightbox, solutions and regional enrichment, internal fields staying private,
// Content Health for the new fields, and phone width. All content written here is an isolated FIXTURE in the local test database.
// Screenshots go to $SHOTS when set. Nothing here touches a hosted project.
const { chromium } = require("playwright");
const sharp = require("sharp");
const { adoptAll } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const SHOTS = process.env.SHOTS || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (q) => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + String(extra).slice(0, 300) : "")); } };
const get = async (p) => { const r = await fetch(BASE + p, { redirect: "manual" }); return { status: r.status, text: await r.text() }; };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/p3-${name}.png`, fullPage: full }); };
const publish = (p) => p.getByRole("button", { name: /Save and (publish|update live page)/ }).click().then(() => p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 })).then(() => sleep(900));
const merge = (type, slug, obj) => sql(`update content_items set draft = draft || '${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb where type='${type}' and slug='${slug}'`);

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const login = async (email, viewport = { width: 1440, height: 1000 }, dsf = SHOTS ? 2 : 1) => { const c = await b.newContext({ viewport, deviceScaleFactor: dsf }); const p = await c.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {}); return { c, p }; };
  const { p } = await login("admin@test.local");
  const errors = []; p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`));
  await adoptAll(p, BASE, ["project", "technology", "setting", "client", "solution"]);
  const open = async (type, slug) => { const id = sql(`select id from content_items where type='${type}' and slug='${slug}'`); await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title"); return id; };
  const publishSettings = async () => { await open("setting", "site"); await publish(p); };

  // ===== 1. Central tag management
  await p.goto(BASE + "/admin/tags", { waitUntil: "load" });
  const addTag = async (name) => { await p.fill("#tag-new", name); await p.locator("[data-tag-add]").click(); };
  await addTag("Sports"); await addTag("Photography"); await addTag("Touchless");
  ok("tags are added to the list", (await p.locator("[data-tag-row]").count()) === 3);
  await p.fill("#tag-new", "  sports ");
  ok("a duplicate (any letter case or spacing) is refused before it is created", (await p.locator("[data-tag-duplicate='yes']").count()) === 1 && (await p.locator("[data-tag-add]").isDisabled()));
  await p.fill("#tag-new", "");
  await p.locator("[data-tags-save]").click(); await p.waitForSelector("[data-tags-message]", { timeout: 15000 });
  ok("saving writes the working copy of Site settings only (nothing is published)", sql("select jsonb_array_length(draft->'technology_tags') from content_items where type='setting' and slug='site'") === "3" && sql("select coalesce(jsonb_array_length(data->'technology_tags'),0) from content_published where type='setting' and slug='site'") === "0");
  ok("each tag has a stable key", sql("select string_agg(x->>'key', ',' order by x->>'key') from content_items, jsonb_array_elements(draft->'technology_tags') x where type='setting' and slug='site'") === "photography,sports,touchless");

  // ===== 2. Bulk assign, tag filter, usage counts
  await p.goto(BASE + "/admin/content/technology", { waitUntil: "load" });
  const boxes = p.locator("input[data-bulk]"); for (let i = 0; i < 3; i++) await boxes.nth(i).check();
  await p.selectOption("[data-bulk-tag]", "sports"); await p.locator("[data-bulk-tag-add]").click(); await p.locator("[data-bulk-run]").click(); await p.waitForSelector("[data-bulk-results]", { timeout: 20000 });
  ok("bulk add: three technologies carry the tag in their working copy", sql("select count(*) from content_items where type='technology' and draft->'tags' ? 'sports'") === "3");
  ok("bulk add does not publish anything", sql("select count(*) from content_published where type='technology' and data->'tags' ? 'sports'") === "0");
  await p.goto(BASE + "/admin/content/technology", { waitUntil: "load" });
  await boxes.nth(0).check(); await p.selectOption("[data-bulk-tag]", "sports"); await p.locator("[data-bulk-tag-remove]").click(); await p.locator("[data-bulk-run]").click(); await p.waitForSelector("[data-bulk-results]", { timeout: 20000 });
  ok("bulk remove takes the tag off the chosen record only", sql("select count(*) from content_items where type='technology' and draft->'tags' ? 'sports'") === "2");
  await p.goto(BASE + "/admin/content/technology?tag=sports", { waitUntil: "load" });
  ok("the list can be filtered by tag", (await p.locator("[data-tag-filter]").count()) === 1 && (await p.locator("table.adm-table tbody tr").count()) === 2);
  await p.goto(BASE + "/admin/tags", { waitUntil: "load" });
  ok("the tag manager shows where a tag is used", (await p.locator("[data-tag-row='sports'] [data-tag-used]").innerText()).trim() === "2");
  ok("a tag in use cannot be deleted (retire it instead)", await p.locator("[data-tag-row='sports'] [data-tag-delete]").isDisabled());
  await shot(p, "cms-tag-manager");

  // ===== 3. Editor: multi-select tags, save, reload, publish; a second technology stays bare
  const tagged = sql("select slug from content_items where type='technology' and draft->'tags' ? 'sports' order by sort_order limit 1");
  const bare = sql(`select slug from content_items where type='technology' and not (coalesce(draft->'tags','[]') ? 'sports') and slug <> '${tagged}' order by sort_order desc limit 1`);
  const proj = "whx";
  merge("technology", tagged, {
    interaction: "Visitors step up and move; the display responds. (fixture)", how_it_works: "Motors and screens are driven by one controller. (fixture)", event_types: ["event", "permanent"], customisation: "Content and finish are tailored. (fixture)",
    specs: [{ label: "Footprint", value: "3 x 2", unit: "m", confirmed: true }, { label: "Unconfirmed figure", value: "999", unit: "kg", confirmed: false }], requirements: "Level floor and one power feed. (fixture)", markets: ["uae", "ksa"], availability_note: "Lead time depends on the season. (fixture)", related: [bare],
  });
  await open("technology", tagged);
  ok("the editor groups fields into foldable sections with a section menu", (await p.locator("[data-group]").count()) >= 3 && (await p.locator("[data-group-nav]").count()) === 1);
  const tagPick = p.locator("[data-multipick]").filter({ has: p.locator("label", { hasText: "Photography" }) }).first();
  await tagPick.locator("label", { hasText: "Photography" }).locator("input").check();
  await p.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1500);
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("#ed-title");
  ok("several tags are kept after save and reload", sql(`select (draft->'tags')::text from content_items where type='technology' and slug='${tagged}'`).replace(/\s/g, "") === '["sports","photography"]' && (await p.locator("[data-multipick] label", { hasText: "Photography" }).first().locator("input").isChecked()));
  ok("the editor lists what is recommended, separately from what is needed to publish", (await p.locator("[data-readiness-advised]").count()) === 1);
  await shot(p, "cms-technology-editor", true);
  const blocked = async () => { await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await p.waitForFunction(() => /cannot be published yet/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {}); return /cannot be published yet/.test(await p.locator("body").innerText()); };
  ok("an unconfirmed specification stops publishing (nothing unverified goes public)", (await blocked()) && !/Unconfirmed figure|999\s*(<!-- -->)?\s*kg/.test((await get(`/technologies/${tagged}`)).text)); // the label and the figure with its unit: a bare "999" also occurs by chance inside record ids in the page data
  sql(`update content_items set draft = jsonb_set(draft, '{specs}', (draft->'specs') - 1) where type='technology' and slug='${tagged}'`);
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("#ed-title");
  await publish(p);
  let tp = await get(`/technologies/${tagged}`);
  ok("a tag that is only in the working list is not shown to visitors yet", !/Photography/.test(tp.text.replace(/<script[\s\S]*?<\/script>/g, "")));
  await p.goto(BASE + "/admin/health", { waitUntil: "load" });
  ok("Content Health raises ONE reminder for tags that are not public yet", (await p.content()).split("used on live technologies but not public yet").length === 2);
  const tagged2 = sql(`select slug from content_items where type='technology' and draft->'tags' ? 'sports' and slug <> '${tagged}' limit 1`);
  await open("technology", tagged2); await publish(p);
  await publishSettings();

  // ===== 4. Public technology catalogue
  const v = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const w = await v.newPage(); w.on("pageerror", (e) => errors.push(`${w.url()} ${e.message}`));
  await w.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(800);
  const total = await w.locator("[data-tech-card]").count();
  ok("the catalogue lists every published technology and prints no total until a filter is used (E05-01)", total >= 10 && (await w.locator("[data-tech-count]").innerText()).trim() === "");
  ok("only tags that are published AND used are offered as filters", (await w.locator("[data-tech-tag='sports']").count()) === 1 && (await w.locator("[data-tech-tag='touchless']").count()) === 0);
  await w.locator("[data-tech-tag='sports']").first().click(); await sleep(400);
  ok("a tag filter narrows the list and is written to the address", (await w.locator("[data-tech-card]").count()) === 2 && /tags=sports/.test(w.url()) && (await w.locator("[data-tech-active]").count()) === 1);
  await w.locator("[data-tech-tag='photography']").first().click(); await sleep(400);
  ok("two tags together narrow further", (await w.locator("[data-tech-card]").count()) === 1 && (await w.locator(`[data-tech-card='${tagged}']`).count()) === 1);
  await w.goBack(); await sleep(500);
  ok("Back restores the previous filter", (await w.locator("[data-tech-card]").count()) === 2);
  const shared = w.url(); const w2 = await v.newPage(); await w2.goto(shared, { waitUntil: "load" }); await sleep(600);
  ok("a filtered address can be shared", (await w2.locator("[data-tech-card]").count()) === 2 && (await w2.locator("[data-tech-tag='sports']").first().getAttribute("aria-pressed")) === "true"); await w2.close();
  await shot(w, "public-technologies-filtered", true);
  await w.locator("[data-tech-clear]").click(); await sleep(300);
  ok("Clear all removes every filter", (await w.locator("[data-tech-card]").count()) === total && !/tags=/.test(w.url()));
  const name = sql(`select title from content_items where type='technology' and slug='${bare}'`);
  await w.fill("[data-tech-search]", name); await sleep(600);
  ok("search finds a technology by name", (await w.locator(`[data-tech-card='${bare}']`).count()) === 1 && /q=/.test(w.url()));
  await w.fill("[data-tech-search]", "photography"); await sleep(600);
  ok("search also matches tags", (await w.locator(`[data-tech-card='${tagged}']`).count()) === 1);
  await w.fill("[data-tech-search]", "zzzz-nothing"); await sleep(600);
  ok("no match shows an empty state with a way out", (await w.locator("[data-tech-empty]").count()) === 1 && (await w.locator("[data-tech-card]").count()) === 0);
  await w.locator("[data-tech-empty-clear]").click(); await sleep(300);
  const cat = await w.locator("[data-tech-cat]:not([data-tech-cat='all'])").first().getAttribute("data-tech-cat");
  await w.locator(`[data-tech-cat='${cat}']`).first().click(); await sleep(300);
  ok("the category filter still works and is shareable", (await w.locator("[data-tech-card]").count()) < total && new RegExp(`category=${cat}`).test(w.url()));
  ok("the showroom stage is still on the page", (await w.locator("#showroom, .showroom, [data-showroom]").count()) >= 1 || /Guided tour/.test(await w.locator("body").innerText()));

  // ===== 5. Technology detail: filled sections appear, empty ones do not exist
  await w.goto(BASE + `/technologies/${tagged}`, { waitUntil: "load" });
  const secs = await w.$$eval("[data-tech-section]", (x) => x.map((e) => e.getAttribute("data-tech-section")));
  ok("filled sections are shown", ["interaction", "how", "customisation", "specs", "requirements", "availability", "related"].every((s) => secs.includes(s)), secs.join(","));
  const specText = await w.locator("[data-tech-section='specs']").innerText();
  ok("specifications show label, value and unit", /footprint/i.test(specText) && /3 x 2\s*m/.test(specText));
  ok("the enquiry button carries the technology into the Contact journey", (await w.locator("[data-tech-enquire]").first().getAttribute("href")) === `/contact?tech=${tagged}`);
  await shot(w, "public-technology-detail", true);
  await w.goto(BASE + `/technologies/${bare}`, { waitUntil: "load" });
  const bareSecs = await w.$$eval("[data-tech-section]", (x) => x.map((e) => e.getAttribute("data-tech-section")));
  ok("a simple technology has no empty panels", !["interaction", "how", "customisation", "specs", "requirements", "availability"].some((s) => bareSecs.includes(s)) && !/coming soon/i.test(await w.locator("main").innerText()), bareSecs.join(","));
  await w.goto(BASE + `/contact?tech=${tagged}`, { waitUntil: "load" }); await sleep(800);
  ok("the Contact page receives the technology", (await w.locator("body").innerText()).includes(sql(`select title from content_items where type='technology' and slug='${tagged}'`)));

  // ===== 6. Retire a tag: hidden from visitors, kept on records
  await p.goto(BASE + "/admin/tags", { waitUntil: "load" });
  await p.locator("[data-tag-row='photography'] [data-tag-name]").fill("Photo experiences");
  await p.locator("[data-tag-row='sports'] [data-tag-retire]").click();
  await p.locator("[data-tags-save]").click(); await p.waitForSelector("[data-tags-message]", { timeout: 15000 });
  await publishSettings();
  tp = await get("/technologies");
  ok("a renamed tag keeps its links (same key, new public label)", /Photo experiences/.test(tp.text) && sql(`select (draft->'tags')::text from content_items where type='technology' and slug='${tagged}'`).includes("photography"));
  await w.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(600);
  ok("a retired tag disappears from the public filters but stays on the records", (await w.locator("[data-tech-tag='sports']").count()) === 0 && sql("select count(*) from content_items where type='technology' and draft->'tags' ? 'sports'") === "2");

  // ===== 7. Case study: media library, multi-select gallery, flexible sections, private fields
  const tile = (c1, c2) => sharp({ create: { width: 1600, height: 1000, channels: 3, background: c1 } }).composite([{ input: Buffer.from(`<svg width="1600" height="1000" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="1100" cy="420" r="260" fill="none" stroke="#27cdd8" stroke-width="6"/></svg>`) }]).jpeg({ quality: 80 }).toBuffer();
  for (const [alt, c1, c2] of [["Fixture gallery image one", "#06202a", "#0c5a6a"], ["Fixture gallery image two", "#101a33", "#26798d"], ["Fixture gallery image three", "#0a1418", "#27cdd8"]]) {
    await p.goto(BASE + "/admin/media", { waitUntil: "load" });
    await p.selectOption("#up-kind", "scene"); await p.selectOption("#up-status", "concept"); await p.fill("#up-alt", alt);
    await p.locator("#up-file").setInputFiles({ name: "fixture.jpg", mimeType: "image/jpeg", buffer: await tile(c1, c2) });
    await p.getByRole("button", { name: "Upload", exact: true }).click();
    await p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 45000 }).catch(() => {}); await sleep(500);
  }
  ok("three fixture images are in the local media library", sql("select count(*) from media_assets") === "3");
  merge("project", proj, { project_type: "event", concept: "A stand that moves with the story. (fixture)", solution: "Two kinetic displays on one controller. (fixture)", scope: ["Design", "Build", "On-site operation"], execution: "Installed overnight. (fixture)", results: "The stand stayed busy. (fixture)",
    outcomes: [{ label: "Fixture figure", value: "12", source: "Fixture source", verified: true }, { label: "Unverified figure", value: "777777", verified: false }], _evidence: "INTERNAL-EVIDENCE-NOTE fixture" });
  await open("project", proj);
  const gal = p.locator("[data-add-several]").first(); await gal.scrollIntoViewIfNeeded(); await gal.click();
  const dlg = p.locator(".adm-dialog[role='dialog']"); const picks = dlg.locator("button.adm-mcard"); const nPick = await picks.count();
  for (let i = 0; i < Math.min(3, nPick); i++) await picks.nth(i).click();
  await p.locator("[data-add-several-confirm]").click(); await sleep(300);
  await p.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1500);
  ok("several photographs are added to the gallery in one step and saved", sql(`select jsonb_array_length(draft->'gallery') from content_items where type='project' and slug='${proj}'`) === "3", `options ${nPick}`);
  await shot(p, "cms-project-editor", true);
  ok("an unverified figure stops publishing", (await blocked()) && !(await get(`/work/${proj}`)).text.includes("777777"));
  sql(`update content_items set draft = jsonb_set(draft, '{outcomes}', (draft->'outcomes') - 1) where type='project' and slug='${proj}'`);
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("#ed-title");
  await publish(p);
  const live = sql(`select data::text from content_published where type='project' and slug='${proj}'`);
  ok("internal notes never reach the published copy", !live.includes("INTERNAL-EVIDENCE-NOTE") && !live.includes("_evidence"));
  await w.goto(BASE + `/work/${proj}`, { waitUntil: "load" }); await sleep(800);
  const html = await w.content();
  const psecs = await w.$$eval("[data-project-section]", (x) => x.map((e) => e.getAttribute("data-project-section")));
  ok("a flagship case study shows its filled chapters", ["concept", "solution", "scope", "execution", "results", "gallery", "cta"].every((s) => psecs.includes(s)), psecs.join(","));
  ok("verified figures are public; internal evidence is not in the page", /Fixture figure/.test(html) && !/INTERNAL-EVIDENCE-NOTE/.test(html));
  await shot(w, "public-case-study", true);
  // Enhancement 06: the gallery tiles open the shared media theatre (native dialog) instead of the earlier lightbox
  const first = w.locator(".xg-tile[data-kind='photo']").first(); await first.scrollIntoViewIfNeeded(); await first.click();
  await w.waitForSelector("dialog.xg-th[open]", { timeout: 15000 }); await sleep(700);
  ok("a gallery photograph opens the media theatre", (await w.locator("dialog.xg-th[open]").count()) === 1);
  const cur = () => w.evaluate(() => document.querySelector("dialog.xg-th .xg-th-photo")?.getAttribute("src") || document.querySelector("dialog.xg-th .xg-th-photo")?.currentSrc || "");
  const s0 = await cur(); await w.keyboard.press("ArrowRight"); await sleep(700); const s1 = await cur();
  ok("the keyboard moves to the next item", !!(await w.locator("[data-theatre-position]").innerText()) && (s1 !== s0 || (await w.locator("dialog.xg-th .xg-film").count()) === 1), `${s0} -> ${s1}`);
  await shot(w, "public-gallery-lightbox");
  await w.keyboard.press("ArrowLeft"); await sleep(500); await w.keyboard.press("Escape"); await sleep(700);
  ok("Escape closes it and focus returns to the tile that opened it", (await w.locator("dialog.xg-th[open]").count()) === 0 && (await w.evaluate(() => document.activeElement?.classList.contains("xg-tile"))));
  const simple = sql(`select slug from content_items where type='project' and slug <> '${proj}' order by sort_order desc limit 1`);
  await w.goto(BASE + `/work/${simple}`, { waitUntil: "load" });
  const ssecs = await w.$$eval("[data-project-section]", (x) => x.map((e) => e.getAttribute("data-project-section")));
  ok("a simple project has no empty chapters", !["concept", "solution", "scope", "execution", "results", "gallery", "videos", "testimonial"].some((s) => ssecs.includes(s)) && !/details coming soon/i.test(await w.locator("main").innerText()), ssecs.join(","));

  // ===== 8. Work discovery (a filter appears once it has at least two values to choose from)
  merge("project", simple, { project_type: "permanent" }); await open("project", simple); await publish(p);
  await w.goto(BASE + "/work", { waitUntil: "load" }); await sleep(800);
  const all = await w.locator("[data-work-card]").count();
  await w.selectOption("select[data-work-filter='type']", "event"); await sleep(400);
  ok("project type filter", (await w.locator("[data-work-card]").count()) === 1 && /type=event/.test(w.url()));
  await w.locator("[data-work-clear]").click(); await sleep(300);
  const yearOpt = await w.$$eval("select[data-work-filter='year'] option", (o) => o.map((x) => x.value).filter(Boolean)); const techOpt = await w.$$eval("select[data-work-filter='tech'] option", (o) => o.map((x) => x.value).filter(Boolean));
  await w.selectOption("select[data-work-filter='year']", yearOpt[0]); await sleep(300); const byYear = await w.locator("[data-work-card]").count();
  await w.selectOption("select[data-work-filter='tech']", techOpt[0]); await sleep(300); const byBoth = await w.locator("[data-work-card]").count();
  ok("year and technology filters combine and are written to the address", byYear > 0 && byYear < all && byBoth <= byYear && /year=/.test(w.url()) && /tech=/.test(w.url()), `${all}/${byYear}/${byBoth}`);
  await w.goBack(); await sleep(400);
  ok("Back steps through the filters", (await w.locator("[data-work-card]").count()) === byYear);
  await w.locator("[data-work-clear]").click(); await sleep(300);
  await w.fill("[data-work-search]", "zzzz-nothing"); await sleep(600);
  ok("Work search has an empty state", (await w.locator("[data-work-empty]").count()) === 1);
  await w.fill("[data-work-search]", "World Health"); await sleep(600);
  ok("Work search finds a project by title", (await w.locator(`[data-work-card='${proj}']`).count()) === 1 && /^Matching examples: 1$/.test((await w.locator("[data-work-count]").innerText()).trim()));
  await shot(w, "public-work-filtered", true);

  // ===== 9. Solutions, FAQs and regional pages
  await p.goto(BASE + "/admin/content/faq/new", { waitUntil: "load" }); await sleep(300); await p.fill("#title", "Fixture question about permanent work?"); await p.getByRole("button", { name: "Create draft" }).click(); await p.waitForURL(/\/admin\/content\/faq\/[0-9a-f-]{36}/, { timeout: 15000 }); await p.waitForSelector("#ed-title");
  const faqSlug = sql("select slug from content_items where type='faq' order by created_at desc limit 1");
  merge("faq", faqSlug, { answer: "Fixture answer for the test.", solutions: ["experience-centres-and-permanent-installations"], technologies: [tagged], regions: ["ksa"] });
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("#ed-title"); await publish(p);
  merge("solution", "experience-centres-and-permanent-installations", { kind: "centre", audience: ["Fixture audience line"], applications: ["Fixture application line"] });
  await open("solution", "experience-centres-and-permanent-installations"); await publish(p);
  await w.goto(BASE + "/solutions", { waitUntil: "load" });
  ok("three offerings each have a fixed destination", (await w.locator("#events[data-solution='event']").count()) === 1 && (await w.locator("#experience-centres[data-solution='centre']").count()) === 1 && (await w.locator("#permanent-installations[data-solution='permanent']").count()) === 1);
  ok("no solution is shown twice", (await w.locator("#experience-centres-and-permanent-installations").count()) === 1 && (await w.locator("article[data-solution]").count()) === (await w.$$eval("article[data-solution] h2, article[data-solution] h3.sol-title", (x) => new Set(x.map((e) => e.textContent)).size)));
  const centre = w.locator("#experience-centres");
  ok("an offering shows who it is for, typical applications and its questions", (await centre.locator("[data-solution-part='audience']").count()) === 1 && (await centre.locator("[data-solution-part='applications']").count()) === 1 && (await centre.locator("[data-solution-part='faqs']").count()) === 1);
  ok("an offering derives technologies marked suitable for it", (await w.locator(`#permanent-installations a[href='/technologies/${tagged}']`).count()) === 1 && (await w.locator(`#events a[href='/work/${proj}']`).count()) >= 1);
  ok("visible questions are also in structured data", /"FAQPage"/.test(await w.content()));
  await shot(w, "public-solutions", true);
  await w.goto(BASE + "/", { waitUntil: "load" });
  ok("homepage capability cards open the three offerings", (await w.locator("a[href='/solutions#permanent-installations']").count()) >= 1 && (await w.locator("a[href='/solutions#events']").count()) >= 1 && (await w.locator("a[href='/solutions#experience-centres']").count()) >= 1);
  await w.goto(BASE + `/technologies/${tagged}`, { waitUntil: "load" });
  ok("a question attached to a technology appears on its page", (await w.locator("[data-tech-section='faqs']").innerText()).includes("Fixture question"));
  await w.goto(BASE + "/saudi-arabia", { waitUntil: "load" });
  ok("a question attached to a region appears on that regional page only", (await w.locator("[data-region-section='faqs']").count()) === 1 && (await get("/uae")).text.includes("Fixture question") === false);
  ok("regional blocks with nothing to show are absent", (await w.locator("[data-region-section='team'], [data-region-section='media']").count()) === 0);
  await shot(w, "public-region", true);

  // ===== 10. Drafts and unapproved clients stay private
  await p.goto(BASE + "/admin/content/project/new", { waitUntil: "load" }); await sleep(300); await p.fill("#title", "Phase Three Private Draft"); await p.getByRole("button", { name: "Create draft" }).click(); await p.waitForURL(/\/admin\/content\/project\/[0-9a-f-]{36}/, { timeout: 15000 });
  ok("a draft project is not public and not in search or filters", (await get("/work/phase-three-private-draft")).status === 404 && !(await get("/work")).text.includes("Phase Three Private Draft"));
  const cl = sql("select slug from content_items where type='client' order by sort_order limit 1");
  merge("client", cl, { _internal_relationship: "INTERNAL-RELATIONSHIP-NOTE fixture", relationship: "direct" });
  await open("client", cl); await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await sleep(2500);
  ok("a client cannot be published as a direct client without the approval and approved wording", sql(`select data->>'relationship' from content_published where type='client' and slug='${cl}'`) !== "direct");
  ok("internal relationship notes are not in any public page", !(await get("/")).text.includes("INTERNAL-RELATIONSHIP-NOTE"));
  // Legacy exception (fixture): two live clients whose permission is no longer recorded. They stay live and are reported as one line.
  sql("update content_items set draft = draft - '_display_approved' where id in (select id from content_items where type='client' order by sort_order, title limit 2)");
  await p.goto(BASE + "/admin/health", { waitUntil: "load" });
  const health = await p.locator("body").innerText();
  ok("Content Health groups missing client approvals into one line (no flood)", (health.match(/no public display permission on record/g) || []).length === 1);
  ok("Content Health does not list optional enrichment per record", !/has no (specifications|FAQs?|tags|testimonial|interaction)/i.test(health));
  await shot(p, "cms-content-health", true);

  // ===== 11. Phone width
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 3 : 1, hasTouch: true, isMobile: true }); const mp = await m.newPage();
  const noOverflow = () => mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  await mp.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(800);
  ok("phone: the catalogue fits the screen and can be searched", (await noOverflow()) && (await mp.locator("[data-tech-search]").isVisible()));
  await mp.locator("[data-tech-search]").scrollIntoViewIfNeeded(); await shot(mp, "mobile-technologies");
  await mp.goto(BASE + "/work", { waitUntil: "load" }); await sleep(800);
  ok("phone: the Work filters fit the screen", await noOverflow());
  await shot(mp, "mobile-work");
  await mp.goto(BASE + `/work/${proj}`, { waitUntil: "load" }); await sleep(600);
  ok("phone: the case study fits the screen", await noOverflow());
  await mp.locator(".xg-tile[data-kind='photo']").first().scrollIntoViewIfNeeded(); await mp.locator(".xg-tile[data-kind='photo']").first().tap(); await mp.waitForSelector("dialog.xg-th[open]", { timeout: 15000 }).catch(() => {});
  ok("phone: the media theatre opens from a tap", (await mp.locator("dialog.xg-th[open]").count()) === 1);
  await mp.goto(BASE + "/solutions", { waitUntil: "load" }); ok("phone: Solutions fits the screen", await noOverflow());
  await mp.goto(BASE + `/technologies/${tagged}`, { waitUntil: "load" }); ok("phone: the technology page fits the screen", await noOverflow());
  await shot(mp, "mobile-technology-detail");

  ok("no script errors on the pages visited", errors.length === 0, errors.slice(0, 3).join(" | "));
  console.log(`\nphase3-e2e: ${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("  FAIL suite crashed -> " + (e.stack || e).toString().slice(0, 600)); console.log(`\nphase3-e2e: ${pass} passed, ${fail + 1} failed`); process.exit(1); });
