// "Start a similar project" end to end (LOCAL stand-ins only): every technology of the reference project is offered, nothing is cut or
// added by itself, the reference is identified by the project's stable id, and the enquiry destination is shown and never overridden.
// Every record written here is an isolated FIXTURE in the local test database; enquiries go to the local API and the local mail stand-in.
const { chromium } = require("playwright");
const crypto = require("crypto");
const { adoptAll } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const MAIL = "http://127.0.0.1:54399";
const SHOTS = process.env.SHOTS || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (q) => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + String(extra).slice(0, 320) : "")); } };
const merge = (type, slug, obj) => sql(`update content_items set draft = draft || '${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb where type='${type}' and slug='${slug}'`);
const GHE = "global-health-exhibition";

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  const errors = [];
  const open = async (id) => { await p.goto(`${BASE}/admin/content/project/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title"); };
  const publish = async () => { await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await sleep(900); };
  const idOf = (slug) => sql(`select id from content_items where type='project' and slug='${slug}'`);
  await adoptAll(p, BASE, ["project", "technology", "setting"]);

  // Fixture: a Riyadh project with 13 published technologies (two of them will already be in the visitor's own selection).
  const others = sql("select string_agg(slug, ',') from (select slug from content_published where type='technology' and slug not in ('tri-helix','dna-xs') order by sort_order, title limit 11) x").split(",");
  const thirteen = ["tri-helix", "dna-xs", ...others];
  merge("project", GHE, { technologies: thirteen, region: "ksa", location: "Riyadh, Saudi Arabia", countries: ["sa"] });
  const gheId = idOf(GHE), whxId = idOf("whx");
  await open(gheId); await publish();
  ok("fixture: the reference project has 13 published technologies", thirteen.length === 13 && new Set(thirteen).size === 13);

  const fresh = async (viewport = { width: 1440, height: 1000 }, mobile = false) => { const c = await b.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); const w = await c.newPage(); w.on("pageerror", (e) => errors.push(`${w.url()} ${e.message}`)); return w; };
  const chips = (w, sel) => w.$$eval(sel, (els) => els.map((e) => `${e.getAttribute("data-ref-tech")}:${e.getAttribute("data-selected")}`));
  const own = (w) => chips(w, "[data-tech-own] [data-ref-tech]");
  const sug = (w) => chips(w, "[data-tech-suggested] [data-ref-tech]");
  const total = (w) => w.locator("[data-tech-total]").getAttribute("data-tech-total");
  const count = (w) => w.locator("[data-suggest-count]").innerText();
  const cta = async (w, slug) => { await w.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); return w.locator("a[data-project-cta]").first().getAttribute("href"); };
  const fill = async (w, email) => { await w.fill("#name", "Fixture Visitor"); await w.fill("#email", email); await w.fill("#message", "Fixture enquiry about a similar project."); };
  const send = async (w) => { await w.getByRole("button", { name: /Send enquiry/ }).click(); await w.waitForFunction(() => /Enquiry received/i.test(document.body.innerText), null, { timeout: 20000 }); return (await w.locator("strong.accent").first().innerText()).trim(); };
  // Structured storage (Phase 5): region, technologies, sent-from path, reference id, slug, title, state, storage version.
  const stored = (ref) => sql(`select region || '|' || array_to_string(technologies, ',') || '|' || coalesce(source_path,'') || '|' || coalesce(reference_project_id::text,'') || '|' || coalesce(reference_project_slug,'') || '|' || coalesce(reference_project_title,'') || '|' || coalesce(reference_project_state,'') || '|' || storage_version from enquiries where reference='${ref}'`).split("|");

  // ===== 1. Thirteen technologies, two already selected by the visitor
  const w = await fresh();
  await w.goto(BASE + "/contact?tech=tri-helix", { waitUntil: "load" }); await sleep(700);
  await w.goto(BASE + "/contact?tech=dna-xs", { waitUntil: "load" }); await sleep(700);
  const href = await cta(w, GHE);
  ok("the case-study button carries the project's stable id as well as its address", href === `/contact?project=${GHE}&pid=${gheId}`, href);
  await w.goto(BASE + href, { waitUntil: "load" }); await sleep(1000);
  ok("the visitor's own two technologies are kept, shown once, and marked as also used on the project", (await own(w)).join() === "tri-helix:1,dna-xs:1" && (await w.locator("[data-tech-own] small").count()) === 2);
  ok("all eleven remaining technologies are counted and selected: nothing is left out", /11 of 11 selected/.test(await count(w)) && (await total(w)) === "13", `${await count(w)} total=${await total(w)}`);
  ok("a long list starts compact", (await sug(w)).length === 6 && /Show all 11 \(5 more\)/.test(await w.locator("[data-suggest-more]").innerText()));
  await w.locator("[data-suggest-more]").click(); await sleep(200);
  const full = await sug(w);
  ok("expanded: every technology of the project is listed exactly once, own selection included", full.length === 11 && new Set([...full.map((x) => x.split(":")[0]), "tri-helix", "dna-xs"]).size === 13 && others.every((s) => full.includes(`${s}:1`)), full.join());
  await w.locator("[data-ref-project]").scrollIntoViewIfNeeded(); if (SHOTS) await w.screenshot({ path: `${SHOTS}/r-contact-13.png` });

  // ===== 2. Deselecting never adds another one; what is off stays off
  const off = others[3];
  await w.locator(`[data-tech-suggested] [data-ref-tech='${off}']`).click(); await sleep(300);
  const after = await sug(w);
  ok("deselecting one technology changes that one only: same list, no replacement, count 10 of 11, total 12", after.length === 11 && after.includes(`${off}:0`) && after.filter((x) => x.endsWith(":1")).length === 10 && after.map((x) => x.split(":")[0]).join() === full.map((x) => x.split(":")[0]).join() && /10 of 11 selected/.test(await count(w)) && (await total(w)) === "12", after.join());
  await w.reload({ waitUntil: "load" }); await sleep(900); await w.locator("[data-suggest-more]").click(); await sleep(200);
  ok("after a reload the deselected technology is still off", (await sug(w)).includes(`${off}:0`) && /10 of 11 selected/.test(await count(w)));
  await w.goto(BASE + "/technologies", { waitUntil: "load" }); await w.goto(BASE + href, { waitUntil: "load" }); await sleep(900); await w.locator("[data-suggest-more]").click(); await sleep(200);
  ok("...and after leaving and coming back in the same visit", (await sug(w)).includes(`${off}:0`));
  await w.locator("[data-tech-own] [data-ref-tech='tri-helix']").click(); await sleep(300);
  const afterOwn = await sug(w);
  ok("removing one of the visitor's own technologies does not bring it back as a selected suggestion", (await own(w)).join() === "dna-xs:1" && afterOwn.includes("tri-helix:0") && (await total(w)) === "11", `${(await own(w)).join()} | ${afterOwn.join()}`);
  await w.locator("[data-suggest-none]").click(); await sleep(200);
  ok("Clear suggestions deselects them all and keeps the visitor's own selection", /0 of 12 selected/.test(await count(w)) && (await total(w)) === "1" && (await own(w)).join() === "dna-xs:1");
  await w.locator("[data-suggest-all]").click(); await sleep(200);
  ok("Select all selects every suggestion: 13 technologies in total, more than the old limit of 12", /12 of 12 selected/.test(await count(w)) && (await total(w)) === "13");

  // ===== 3. Destination: shown, suggested, never overridden
  ok("a Riyadh reference project does not move the enquiry: Dubai stays selected and is shown in the form", (await w.locator("[data-enquiry-destination]").getAttribute("data-enquiry-destination")) === "uae" && (await w.locator("[data-destination-summary]").getAttribute("data-destination-summary")) === "uae" && !/region=/.test(w.url()));
  ok("the project's own office is offered as a choice", (await w.locator("[data-region-suggestion='ksa']").count()) === 1 && /Riyadh/.test(await w.locator("[data-region-suggestion]").innerText()));
  await w.locator("[data-region-suggestion]").scrollIntoViewIfNeeded(); if (SHOTS) await w.screenshot({ path: `${SHOTS}/r-destination.png` });
  await w.locator("[data-region-suggestion] button").first().click(); await sleep(400);
  ok("accepting the suggestion selects Riyadh everywhere (address, cards, form) and the suggestion goes away", /region=ksa/.test(w.url()) && (await w.locator("[data-destination-summary]").getAttribute("data-destination-summary")) === "ksa" && (await w.locator("input[name='region'][value='ksa']").isChecked()) && (await w.locator("[data-region-suggestion]").count()) === 0 && /project=/.test(w.url()));
  ok("choosing an office keeps the reference project and the technology selection", (await w.locator(`[data-ref-project='${GHE}']`).count()) === 1 && (await total(w)) === "13");

  // ===== 4. The stored enquiry is the visitor's final choice (local API, local mail stand-in)
  await fetch(MAIL + "/__sent", { method: "DELETE" }).catch(() => {});
  const finalChoice = [...(await own(w)), ...(await sug(w))].filter((x) => x.endsWith(":1")).map((x) => x.split(":")[0]);
  await fill(w, "thirteen@client.test"); const ref1 = await send(w);
  const [region1, col1, path1, rid1, rslug1, rtitle1, rstate1, ver1] = stored(ref1);
  const all1 = col1.split(",");
  ok("all 13 chosen technologies are stored together in the technologies column, in the visitor's order (nothing dropped, nothing in the sent-from path)", all1.length === 13 && all1.join() === finalChoice.join() && path1 === "/contact" && ver1 === "2", `${all1.join()} vs ${finalChoice.join()} | ${path1} | v${ver1}`);
  ok("the stored reference holds the project's stable id, address and title at submission, in its own columns", rslug1 === GHE && rid1 === gheId && /Global Health/i.test(rtitle1) && rstate1 === "confirmed", `${rid1} ${rslug1} ${rtitle1} ${rstate1}`);
  ok("the enquiry goes to the office the visitor chose", region1 === "ksa");
  const eid = sql(`select id from enquiries where reference='${ref1}'`);
  await p.goto(`${BASE}/admin/enquiries/${eid}`, { waitUntil: "load" });
  const items = () => p.locator("[data-enquiry-tech-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-enquiry-tech-item")));
  const techText = (await items()).join();
  ok("the CMS shows the reference project and all 13 technologies", (await p.locator("[data-enquiry-ref]").count()) === 1 && techText === finalChoice.join() && (await p.locator("[data-enquiry-tech]").getAttribute("data-count")) === "13" && (await p.locator("[data-enquiry-tech-item]").count()) === 13 && (await p.locator("[data-enquiry-ref-now='published']").count()) === 1);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/r-enquiry-13.png` });
  await sleep(1500);
  const sent = await (await fetch(MAIL + "/__sent")).json().catch(() => []);
  const mail = sent.map((m) => `${m.text || ""}`).find((x) => x.includes(ref1)) || "";
  ok("the staff email lists the same 13 and the reference project", /Selected experiences \(13\)/.test(mail) && finalChoice.every((s) => mail.includes(s)) && /Reference project: .*Global Health/i.test(mail), mail.slice(0, 200));
  // Reference kept even when every technology is deselected.
  const w2 = await fresh();
  await w2.goto(BASE + href, { waitUntil: "load" }); await sleep(900);
  ok("a new visitor with no selection of their own gets all 13 as suggestions", /13 of 13 selected/.test(await count(w2)) && (await own(w2)).length === 0);
  await w2.locator("[data-suggest-none]").click(); await sleep(200);
  await fill(w2, "none@client.test"); const ref2 = await send(w2);
  const [, col2, path2, rid2, rslug2] = stored(ref2);
  ok("with every suggestion cleared the enquiry carries no technology but still names the reference project", col2 === "" && rid2 === gheId && rslug2 === GHE && path2 === "/contact", `${col2} ${path2} ${rid2}`);

  // ===== 5. WHX: both technologies
  const w3 = await fresh();
  const whxHref = await cta(w3, "whx");
  await w3.goto(BASE + whxHref, { waitUntil: "load" }); await sleep(900);
  ok("WHX: both technologies are offered and selected; Dubai project, Dubai default, so no office is suggested", (await sug(w3)).join() === "dna-xs:1,arc-shift:1" && /2 of 2 selected/.test(await count(w3)) && (await w3.locator("[data-region-suggestion]").count()) === 0);

  // ===== 6. An office chosen earlier is kept; several countries stay neutral
  const w4 = await fresh();
  await w4.goto(BASE + "/contact", { waitUntil: "load" }); await sleep(600);
  await w4.locator("label.ct-reg", { has: w4.locator("input[value='europe']") }).click(); await sleep(400);
  await w4.goto(BASE + href, { waitUntil: "load" }); await sleep(1000);
  ok("an office chosen earlier in the visit is kept for a later reference enquiry, with no suggestion to change it", /region=europe/.test(w4.url()) && (await w4.locator("[data-destination-summary]").getAttribute("data-destination-summary")) === "europe" && (await w4.locator("[data-region-suggestion]").count()) === 0);
  await w4.locator("input[name='region'][value='uae']").check({ force: true }); await sleep(400);
  ok("the visitor can change the office from the form itself", /region=uae/.test(w4.url()) && (await w4.locator("input[name='region'][value='uae']").isChecked()));
  merge("project", GHE, { countries: ["sa", "ae", "qa"], location: "Riyadh, Dubai and Doha" }); await open(gheId); await publish();
  const w5 = await fresh();
  await w5.goto(BASE + href, { waitUntil: "load" }); await sleep(1000);
  ok("a project delivered in several countries suggests no office", (await w5.locator(`[data-ref-project='${GHE}']`).count()) === 1 && (await w5.locator("[data-region-suggestion]").count()) === 0 && (await w5.locator("[data-destination-summary]").getAttribute("data-destination-summary")) === "uae");
  const m = await fresh({ width: 390, height: 844 }, true);
  await m.goto(BASE + href, { waitUntil: "load" }); await sleep(1000);
  ok("phone: the long list is compact, counted and fits the screen", (await sug(m)).length === 6 && /13 of 13 selected/.test(await count(m)) && (await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)));
  await m.locator("[data-tech-suggested]").scrollIntoViewIfNeeded(); if (SHOTS) await m.screenshot({ path: `${SHOTS}/r-contact-13-phone.png` });
  await m.locator("[data-suggest-more]").tap(); await sleep(300);
  ok("phone: expanded list still fits the screen", (await sug(m)).length === 13 && (await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)));

  // ===== 7. Identity: renamed, reused, unpublished, missing
  const post = async (extra) => { const r = await fetch(BASE + "/api/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId: crypto.randomUUID(), region: "uae", name: "Fixture Visitor", email: `id-${crypto.randomUUID().slice(0, 8)}@client.test`, message: "Fixture enquiry about a similar project.", technologies: ["dna-xs"], website: "", sourcePath: "/contact", ...extra }) }); const j = await r.json(); const row = r.status === 201 ? sql(`select coalesce(source_path,'') || '|' || coalesce(reference_project_id::text,'') || '|' || coalesce(reference_project_title,'') || '|' || array_to_string(technologies, ',') || '|' || array_to_string(technologies_unmatched, ',') || '|' || coalesce(reference_project_slug,'') || '|' || coalesce(reference_project_state,'') from enquiries where reference='${j.reference}'`).split("|") : ["", "", "", "", "", "", ""]; return { status: r.status, path: row[0], refId: row[1], refTitle: row[2], tech: row[3], unmatched: row[4], refSlug: row[5], refState: row[6] }; };
  sql("delete from rate_limits"); // fixture: the per-address limit (8 an hour) is not what these sections test
  // ===== 6b. The submitted sourcePath is untrusted: reference and technology metadata come from the server only
  {
    const forged = `/contact?project=${GHE}&id=${gheId}&title=Injected%20title&also=fake-one,fake-two#frag`;
    const row = (path) => sql(`select id || '|' || array_to_string(technologies, ',') from enquiries where source_path ${path === null ? "is null" : `= '${path}'`} order by created_at desc limit 1`).split("|");
    const shown = async (id) => { await p.goto(`${BASE}/admin/enquiries/${id}`, { waitUntil: "load" }); return { ref: await p.locator("[data-enquiry-ref]").count(), count: await p.locator("[data-enquiry-tech]").getAttribute("data-count"), body: await p.locator("[data-enquiry-brief]").innerText() }; };
    let q = await post({ sourcePath: forged });
    let s1 = await shown(row("/contact")[0]);
    ok("no reference project: forged metadata in sourcePath is discarded, only the pathname is stored", q.status === 201 && q.path === "/contact" && q.refId === "" && q.refTitle === "" && q.tech === "dna-xs" && q.unmatched === "", JSON.stringify(q));
    ok("no reference project: the CMS shows no reference and only the one real technology", s1.ref === 0 && s1.count === "1" && !/Injected|fake-one/i.test(s1.body), s1.body.slice(0, 200));
    q = await post({ sourcePath: forged, referenceProject: "no-such-project" });
    ok("rejected reference (unknown slug): recorded as requested but not published, never as confirmed, and no submitted title is kept", q.status === 201 && q.path === "/contact" && q.refId === "" && q.refSlug === "no-such-project" && q.refState === "not_published" && q.refTitle === "" && q.tech === "dna-xs" && q.unmatched === "", JSON.stringify(q));
    q = await post({ sourcePath: forged, referenceProject: GHE, referenceProjectId: crypto.randomUUID() });
    ok("rejected reference (unknown id): recorded as requested but not published, never as confirmed, and no submitted title is kept", q.status === 201 && q.path === "/contact" && q.refState === "not_published" && q.refTitle === "" && q.tech === "dna-xs" && q.unmatched === "", JSON.stringify(q));
    q = await post({ sourcePath: "https://evil.test/contact?project=x" });
    ok("a sourcePath that is not an internal pathname is not stored at all", q.status === 201 && q.path === "", q.path);
    q = await post({ sourcePath: forged, referenceProject: GHE, referenceProjectId: gheId });
    ok("valid reference: the title and id are the server's, not the submitted ones", q.status === 201 && q.path === "/contact" && q.refId === gheId && q.refState === "confirmed" && /^Global Health/.test(q.refTitle) && !/Injected|fake-one|frag/.test(JSON.stringify(q)), JSON.stringify(q));
    await sleep(1500);
    const mails = (await (await fetch(MAIL + "/__sent")).json().catch(() => [])).map((m) => `${m.text || ""}`).join("\n");
    ok("no staff email carries the injected title or technologies", !/Injected title|fake-one|fake-two/.test(mails));

    sql("delete from rate_limits");
    // 13 project technologies + two personal ones, one overlapping: 14 unique.
    const extra = sql(`select slug from content_published where type='technology' and slug not in (${thirteen.map((x) => `'${x}'`).join(",")}) order by sort_order, title limit 1`);
    const v = await fresh();
    await v.goto(BASE + "/contact?tech=tri-helix", { waitUntil: "load" }); await sleep(700);
    await v.goto(BASE + "/contact?tech=" + extra, { waitUntil: "load" }); await sleep(700);
    await v.goto(`${BASE}/contact?project=${GHE}&pid=${gheId}`, { waitUntil: "load" }); await sleep(1000);
    ok("14 unique: two personal selections (one also in the project) plus twelve suggestions", (await own(v)).join() === `tri-helix:1,${extra}:1` && (await v.locator("[data-tech-own] small").count()) === 1 && /12 of 12 selected/.test(await count(v)) && (await total(v)) === "14", `${(await own(v)).join()} | ${await count(v)} | ${await total(v)}`);
    await fill(v, "fourteen@client.test");
    const ref14 = await send(v);
    const [, col, path14, rid14] = stored(ref14);
    const expected = [...new Set(["tri-helix", extra, ...thirteen])];
    ok("14 unique: stored once each, all fourteen in the technologies column, the reference in its own column", expected.length === 14 && col.split(",").length === 14 && new Set(col.split(",")).size === 14 && [...col.split(",")].sort().join() === [...expected].sort().join() && path14 === "/contact" && rid14 === gheId, `${col} | ${path14}`);
    const s14 = await shown(sql(`select id from enquiries where reference='${ref14}'`));
    const tech14 = await items();
    ok("14 unique: the CMS enquiry shows all fourteen and the reference project", s14.ref === 1 && s14.count === "14" && expected.every((x) => tech14.includes(x)), tech14.join());
    await sleep(1500);
    const m14 = (await (await fetch(MAIL + "/__sent")).json().catch(() => [])).map((m) => `${m.text || ""}`).find((x) => x.includes(ref14)) || "";
    ok("14 unique: the staff email lists the same fourteen and the reference project", /Selected experiences \(14\)/.test(m14) && expected.every((x) => m14.includes(x)) && /Reference project: .*Global Health/i.test(m14), m14.slice(0, 200));
  }
  sql("delete from rate_limits");
  await open(whxId); await p.fill("#ed-slug", "whx-renamed"); await sleep(600); await publish();
  ok("fixture: WHX was renamed in the CMS", sql(`select slug from content_published where item_id='${whxId}'`) === "whx-renamed");
  const w6 = await fresh();
  const shows = async (qs) => { await w6.goto(BASE + "/contact" + qs, { waitUntil: "load" }); await sleep(900); return (await w6.locator("[data-ref-project]").count()) ? w6.locator("[data-ref-project]").getAttribute("data-ref-project") : null; };
  ok("renamed: a link made before the rename (old address + id) still shows the project", (await shows(`?project=whx&pid=${whxId}`)) === "whx-renamed");
  ok("renamed: an older link without an id follows the redirect of the old address", (await shows("?project=whx")) === "whx-renamed");
  let r = await post({ referenceProject: "whx", referenceProjectId: whxId });
  ok("renamed: the server stores the project under its current address and its id", r.status === 201 && r.refSlug === "whx-renamed" && r.refId === whxId && r.refState === "confirmed" && r.path === "/contact", JSON.stringify(r));
  r = await post({ referenceProject: "whx" });
  ok("renamed: the server follows the redirect for an older slug-only reference", r.refSlug === "whx-renamed" && r.refId === whxId && r.refState === "confirmed", JSON.stringify(r));
  // Another project takes over the old slug.
  const arabId = idOf("arab-health");
  await open(arabId); await p.fill("#ed-slug", "whx"); await sleep(600);
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await sleep(4000);
  const reused = sql(`select slug from content_published where item_id='${arabId}'`) === "whx";
  if (reused) {
    ok("reused slug: a link with the id still means the ORIGINAL project, not the one that took the slug", (await shows(`?project=whx&pid=${whxId}`)) === "whx-renamed");
    r = await post({ referenceProject: "whx", referenceProjectId: whxId });
    ok("reused slug: the server stores the original project for a reference with its id", r.refSlug === "whx-renamed" && r.refId === whxId && r.refState === "confirmed", JSON.stringify(r));
    const legacy = await shows("?project=whx");
    ok("reused slug: an id-less link is never attributed to the original by guesswork (it shows the present holder of the address, or nothing)", legacy === "whx" || legacy === null, String(legacy));
  } else ok("reused slug: the CMS refused to give a second project the old address, so the case cannot arise here", sql(`select slug from content_published where item_id='${arabId}'`) === "arab-health");
  // Unpublished and missing.
  p.once("dialog", (d) => d.accept());
  await open(whxId); await p.getByRole("button", { name: /^Unpublish/ }).click(); await sleep(3000);
  ok("fixture: the project is unpublished", sql(`select count(*) from content_published where item_id='${whxId}'`) === "0");
  const afterUnpub = await shows(`?project=whx&pid=${whxId}`);
  ok("unpublished: no reference is shown, and the id is never swapped for whoever holds the slug", afterUnpub === null && (await w6.locator("form.ct-form").count()) === 1, String(afterUnpub));
  r = await post({ referenceProject: "whx", referenceProjectId: whxId });
  ok("unpublished: the enquiry is still stored, and the reference is recorded as not published when sent, never as confirmed and with no title", r.status === 201 && r.path === "/contact" && r.refState === "not_published" && r.refTitle === "", JSON.stringify(r));
  const gone = crypto.randomUUID();
  ok("missing: an unknown id shows nothing", (await shows(`?project=${GHE}&pid=${gone}`)) === null && (await shows("?project=no-such-project")) === null);
  r = await post({ referenceProject: GHE, referenceProjectId: gone });
  ok("missing: an unknown id is never resolved through the slug beside it: recorded as not published, with no title", r.status === 201 && r.path === "/contact" && r.refState === "not_published" && r.refTitle === "", JSON.stringify(r));
  r = await post({ referenceProject: GHE, referenceProjectId: "not-an-id" });
  ok("a malformed id is refused", r.status === 400);
  // The earlier enquiry keeps its record after the project changed.
  merge("project", GHE, {}); sql(`update content_items set title = 'Global Health Exhibition (renamed fixture)' where id='${gheId}'`);
  await p.goto(`${BASE}/admin/enquiries/${eid}`, { waitUntil: "load" });
  const refText = await p.locator("[data-enquiry-ref]").innerText();
  ok("history: the enquiry keeps the title it was sent with and also shows the project's present title", /title when the enquiry was sent/.test(refText) && /now titled/.test(refText), refText);

  ok("no script errors on the pages visited", errors.length === 0, errors.slice(0, 3).join(" | "));
  console.log(`\nreference-e2e: ${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("  FAIL suite crashed -> " + (e.stack || e).toString().slice(0, 600)); console.log(`\nreference-e2e: ${pass} passed, ${fail + 1} failed`); process.exit(1); });
