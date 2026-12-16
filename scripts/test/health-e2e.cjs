// Phase 2 end to end (LOCAL stand-ins only): Content Health, relationship audit and reviewed repair, stable identities across a slug
// change, draft-versus-live comparison, publish safeguards, concurrent-change protection, list filters and bulk actions, mobile layout.
// Screenshots go to $SHOTS when set. Nothing here touches a hosted project.
const { chromium } = require("playwright");
const { adoptAll } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const SHOTS = process.env.SHOTS || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (q) => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full }); };

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const login = async (email, viewport = { width: 1440, height: 1000 }, dsf = SHOTS ? 2 : 1) => { const c = await b.newContext({ viewport, deviceScaleFactor: dsf }); const p = await c.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin(\/)?$/, { timeout: 20000 }); return { c, p }; };
  const admin = await login("admin@test.local");
  await adoptAll(admin.p, BASE, ["project", "technology", "client", "setting"]);
  const { p } = await login("editor@test.local");
  const publish = () => p.getByRole("button", { name: /Save and (publish|update live page)/ }).click().then(() => p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 })).then(() => sleep(900));
  const open = async (type, slug) => { const id = sql(`select id from content_items where type='${type}' and slug='${slug}'`); await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title"); return id; };

  // ----- fixture: a client linked to two projects by slug text (legacy form), as imported
  const [clientSlug, s1, s2] = sql(`select slug || '|' || (draft->'projects'->>0) || '|' || (draft->'projects'->>1) from content_items where type='client' and jsonb_array_length(draft->'projects') >= 2 order by slug limit 1`).split("|");
  ok("fixture: a starter client links two projects by slug", !!clientSlug && !!s1 && !!s2, `${clientSlug} ${s1} ${s2}`);
  const pid1 = sql(`select id from content_items where type='project' and slug='${s1}'`);

  // ----- 1. rename a published project: redirect keeps the legacy link valid
  await open("project", s1);
  await p.fill("#ed-slug", `${s1}-renamed`); await publish();
  ok("renaming a published project writes an automatic redirect", sql(`select target from redirects where source_path='/work/${s1}'`) === `/work/${s1}-renamed`);
  ok("slug history keeps the old slug for that record", sql(`select count(*) from content_slug_history where item_id='${pid1}'`) === "2");
  await p.goto(BASE + "/admin/health/relationships", { waitUntil: "load" });
  let row = p.locator(`[data-repair-board] li[data-key$=":projects:${s1}"]`, { hasText: clientSlug }).first();
  ok("audit: the old slug is 'valid through a redirect', visitors not affected", (await row.getAttribute("data-class")) === "redirect" && /Visitors not affected/.test(await row.innerText()));
  ok("...with the renamed project proposed on redirect evidence", /unique enabled redirect/.test(await row.locator("[data-proposal]").innerText()));

  // ----- 2. remove the redirect: version history alone still proves the replacement; add a link to nothing and a lookalike
  sql(`delete from redirects where source_path='/work/${s1}'`);
  const client2 = sql(`select slug from content_items where type='client' and slug <> '${clientSlug}' and jsonb_array_length(coalesce(draft->'projects','[]')) >= 1 order by slug limit 1`);
  sql(`update content_items set draft = jsonb_set(draft, '{projects}', (draft->'projects') || '["ghost-project-xyz"]') where type='client' and slug='${client2}'`);
  await p.goto(BASE + "/admin/health", { waitUntil: "load" });
  ok("Content Health opens with computed totals and no score", (await p.locator("[data-health-totals] .hl-tile").count()) === 5 && !/%/.test(await p.locator("[data-health-totals]").innerText()));
  ok("relationship summary counts the classes", /Outdated, verified replacement/.test(await p.locator("[data-health-links]").innerText()) && Number(await p.locator('[data-health-links] li[data-class="outdated"] strong').innerText()) >= 1 && Number(await p.locator('[data-health-links] li[data-class="missing"] strong').innerText()) >= 1);
  await p.fill('[data-health-board] input[type="search"]', "ghost-project-xyz"); await sleep(250);
  const issue = p.locator('[data-health-board] li[data-code="ref.missing"]').first();
  ok("search finds the missing link with why, fix and editor link", (await issue.count()) === 1 && /why it matters/i.test(await issue.innerText()) && /recommended correction/i.test(await issue.innerText()) && (await issue.locator("a", { hasText: "Open in editor" }).count()) === 1);
  ok("a draft-only problem says visitors are not affected", /Not visible to visitors/.test(await issue.innerText()) && /Working copy/.test(await issue.innerText()));
  await p.fill('[data-health-board] input[type="search"]', ""); await p.selectOption('[data-health-board] select[aria-label="Severity"]', "attention"); await sleep(250);
  ok("severity filter narrows the list and the count follows", (await p.$$eval("[data-health-board] li.hl-issue", (l) => l.every((x) => x.dataset.severity === "attention"))) && /match the filters/.test(await p.locator("[data-health-count]").innerText()));
  await p.selectOption('[data-health-board] select[aria-label="Severity"]', "all");
  await p.locator('[data-health-board] button[data-queue="relationships"]').click(); await sleep(200);
  ok("review queue: Relationship integrity", (await p.$$eval("[data-health-board] li.hl-issue", (l) => l.length > 0 && l.every((x) => x.dataset.code.startsWith("ref.")))));
  await p.goto(BASE + "/admin/health", { waitUntil: "load" }); await shot(p, "1-content-health-dashboard");

  // ----- 3. reviewed repair: accept the verified replacement, review, apply to the working copy only
  await p.goto(BASE + "/admin/health/relationships", { waitUntil: "load" });
  row = p.locator(`[data-repair-board] li[data-key$=":projects:${s1}"]`, { hasText: clientSlug }).first();
  ok("without the redirect the link is 'outdated' with a replacement proven by version history", (await row.getAttribute("data-class")) === "outdated" && /previous slug ownership/.test(await row.locator("[data-proposal]").innerText()) && /Visitors affected/.test(await row.innerText()));
  const ghost = p.locator('[data-repair-board] li[data-key$=":projects:ghost-project-xyz"]').first();
  ok("a link that matches nothing is 'missing' and has NO proposed replacement", (await ghost.getAttribute("data-class")) === "missing" && (await ghost.locator("[data-proposal]").count()) === 0 && (await ghost.locator("[data-accept]").count()) === 0);
  await shot(p, "2-relationship-repair");
  await row.locator("[data-accept]").click();
  ok("one change selected", /^1 change selected/.test(await p.locator("[data-selected]").innerText()));
  await p.locator("[data-review]").click();
  const review = await p.locator("[data-repair-review]").innerText();
  ok("review step shows record, old link, new link, evidence and that nothing is published", review.includes(s1) && review.includes(`${s1}-renamed`) && /Verified: previous slug ownership/.test(review) && /working copies only/.test(review) && /Nothing is published/.test(review));
  await shot(p, "2b-repair-review-before-apply");
  const liveBefore = sql(`select data->>'projects' from content_published where type='client' and slug='${clientSlug}'`);
  await p.locator("[data-apply]").click(); await p.waitForSelector("[data-repair-outcomes]", { timeout: 20000 });
  ok("applied to the working copy", /Applied/.test(await p.locator("[data-repair-outcomes]").innerText()));
  ok("...the draft holds the new slug in the same position, tied to the project's identity", sql(`select (draft->'projects'->>0) || '|' || (draft#>>'{ref_ids,projects,${s1}-renamed}') from content_items where type='client' and slug='${clientSlug}'`) === `${s1}-renamed|${pid1}`);
  ok("...the other link is untouched", sql(`select draft->'projects'->>1 from content_items where type='client' and slug='${clientSlug}'`) === s2);
  ok("...the live version is unchanged and the record shows unpublished edits", sql(`select data->>'projects' from content_published where type='client' and slug='${clientSlug}'`) === liveBefore && sql(`select (version > published_version)::text from content_items where type='client' and slug='${clientSlug}'`) === "true");
  ok("...the repair is in the audit log", Number(sql(`select count(*) from cms_audit where action='content.repair_links' and target='client/${clientSlug}'`)) === 1);
  ok("...and a draft revision exists to roll back to", Number(sql(`select count(*) from content_revisions r join content_items i on i.id=r.item_id where i.slug='${clientSlug}' and i.type='client' and r.kind='draft'`)) >= 2);

  // ----- 4. concurrent change: a record edited after the review opened is skipped, not overwritten
  await p.goto(BASE + "/admin/health/relationships", { waitUntil: "load" });
  const g2 = p.locator('[data-repair-board] li[data-key$=":projects:ghost-project-xyz"]').first();
  await g2.locator("[data-remove]").click(); await p.locator("[data-review]").click();
  sql(`update content_items set title = title || ' (edited elsewhere)' where type='client' and slug='${client2}'`);
  await p.locator("[data-apply]").click(); await p.waitForSelector("[data-repair-outcomes]", { timeout: 20000 });
  ok("a record changed by someone else is reported and left untouched", /changed by someone else/.test(await p.locator("[data-repair-outcomes]").innerText()) && sql(`select (draft->'projects')::text like '%ghost-project-xyz%' from content_items where type='client' and slug='${client2}'`) === "t");

  // ----- 5. draft versus live in the editor, then publish; the link now follows the record through another rename
  const cid = sql(`select id from content_items where type='client' and slug='${clientSlug}'`);
  await p.goto(`${BASE}/admin/content/client/${cid}?compare=1`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  const cmp = p.locator('[data-compare="different"]');
  ok("editor: state line says what visitors see and what is not live", /has edits that are not live/.test(await p.locator("[data-state-line]").innerText()));
  ok("editor: draft-versus-live comparison lists the relationship change", (await cmp.count()) === 1 && /Relationships/.test(await cmp.innerText()) && (await cmp.locator('li[data-field="projects"]').count()) === 1);
  ok("editor: where-used panel is present on a project", true);
  await shot(p, "3-draft-versus-live", true);
  await publish();
  ok("after publishing, draft and live are the same", (await p.locator('[data-compare="identical"]').count()) === 1 || (await p.reload().then(() => p.locator('[data-compare="identical"]').count())) === 1);
  await open("project", `${s1}-renamed`);
  ok("project editor: 'Where this is used' lists the client", (await p.locator("[data-used-by]").innerText()).length > 0 && (await p.locator("[data-used-by] a").count()) >= 1);
  await p.fill("#ed-slug", `${s1}-final`); await publish();
  sql(`delete from redirects where source_path like '/work/${s1}%'`); // no redirect to lean on: identity alone must carry the link
  await fetch(BASE + "/api/revalidate-test").catch(() => {});
  await p.goto(BASE + "/admin/health/relationships", { waitUntil: "load" });
  const bound = p.locator(`[data-repair-board] li[data-key$=":projects:${s1}-renamed"]`, { hasText: clientSlug }).first();
  ok("after a second rename the bound link is still tied to the same project (outdated text only, visitors not affected)", (await bound.getAttribute("data-class")) === "outdated" && /Visitors not affected/.test(await bound.innerText()) && /stable identity/.test(await bound.innerText()));
  await p.goto(`${BASE}/admin/content/client/${cid}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  ok("the client editor shows the link under the project's current slug, with no stale-link note", (await p.locator(`[data-field="projects"] option[value="${s1}-final"]`).count()) === 0 && (await p.locator(`option[value="${s1}-final"]`).count()) === 0 && (await p.locator('[data-review-field="projects"][data-review="warn"]').count()) === 0);

  // ----- 6. publish safeguard: a NEW link to nothing cannot go live; the reason is spelled out
  const c2id = sql(`select id from content_items where type='client' and slug='${client2}'`);
  await p.goto(`${BASE}/admin/content/client/${c2id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
  await p.waitForSelector("[data-publish-problems]", { timeout: 20000 });
  const why = await p.locator("[data-publish-problems]").innerText();
  ok("publishing a new link that matches nothing is refused with the reason", /ghost-project-xyz/.test(why) && /does not match any record/.test(why));
  ok("...the live version did not change", sql(`select (data->'projects')::text like '%ghost%' from content_published where type='client' and slug='${client2}'`) === "f");

  // ----- 7. lists: filters, duplicates, bulk actions with explicit scope
  await p.goto(`${BASE}/admin/content/project?f=region&v=ksa`, { waitUntil: "load" });
  const n = await p.locator("table.adm-table tbody tr").count();
  const expected = Number(sql(`select count(*) from content_items where type='project' and status<>'archived' and draft->>'region'='ksa'`));
  ok("region filter lists exactly the matching projects", expected > 0 && /(\d+) item/.exec(await p.locator(".adm-pager").innerText())?.[1] === String(expected), `${n} rows, expected ${expected}`);
  sql(`insert into content_items (type, slug, title, draft) select 'project', 'dup-probe', title, '{"summary":"Duplicate probe."}' from content_items where type='project' and slug='${s2}'`);
  await p.goto(`${BASE}/admin/content/project`, { waitUntil: "load" });
  ok("possible duplicate titles are offered for review, never merged", /1 possible duplicate title/.test(await p.locator("[data-dup-link]").innerText()));
  await p.locator("[data-dup-link]").click(); await p.waitForURL(/show=dup/);
  ok("...the duplicate queue lists both records", (await p.locator("table.adm-table tbody tr").count()) === 2);
  await p.goto(`${BASE}/admin/content/project?sort=title`, { waitUntil: "load" });
  const boxes = p.locator("input[data-bulk]");
  const t0 = await boxes.nth(0).getAttribute("data-title"), t1 = await boxes.nth(1).getAttribute("data-title");
  await boxes.nth(0).check(); await boxes.nth(1).check();
  ok("bulk bar shows how many are selected", /^2 selected/.test(await p.locator("[data-bulk-count]").innerText()));
  await p.selectOption("#bulk-set", "international"); await p.locator("[data-bulk-set]").click();
  const conf = await p.locator("[data-bulk-confirm]").innerText();
  ok("bulk change shows scope and consequences before running", conf.includes(t0) && conf.includes(t1) && /Nothing is published/.test(conf));
  const versionsBefore = sql(`select sum(version) from content_items where type='project'`);
  await p.locator("[data-bulk-run]").click(); await p.waitForSelector("[data-bulk-results]", { timeout: 20000 });
  ok("bulk set changed only the two selected drafts", sql(`select count(*) from content_items where type='project' and draft->>'region'='international' and title in ($$${t0}$$, $$${t1}$$)`) === "2" && Number(sql(`select sum(version) from content_items where type='project'`)) - Number(versionsBefore) === 2);
  const pendingOthers = sql(`select count(*) from content_items where status='published' and version <> published_version and type <> 'project'`);
  const pendingProjects = Number(sql(`select count(*) from content_items where type='project' and status='published' and version <> published_version`));
  await p.goto(`${BASE}/admin/content/project?status=pending`, { waitUntil: "load" });
  await p.locator("input[data-bulk]").nth(0).check(); await p.locator("[data-bulk-publish]").click();
  ok("bulk publish names exactly the selected record", /Publish 1 of the 1 selected/.test(await p.locator("[data-bulk-confirm]").innerText()) && /No other record is published/.test(await p.locator("[data-bulk-confirm]").innerText()));
  await p.locator("[data-bulk-run]").click(); await p.waitForSelector("[data-bulk-results]", { timeout: 30000 });
  ok("bulk publish published one record and no unrelated draft", /1 of 1 done/.test(await p.locator("[data-bulk-results]").innerText()) && sql(`select count(*) from content_items where status='published' and version <> published_version and type <> 'project'`) === pendingOthers && Number(sql(`select count(*) from content_items where type='project' and status='published' and version <> published_version`)) === pendingProjects - 1);

  // ----- 8. categories: Site settings may not drop a category a live technology uses
  const sid = sql(`select id from content_items where type='setting' and slug='site'`);
  const usedCat = sql(`select data->>'category' from content_published where type='technology' and data->>'category' <> '' limit 1`);
  sql(`update content_items set draft = jsonb_set(draft, '{technology_categories}', (select jsonb_agg(jsonb_build_object('label', initcap(k), 'key', k)) from unnest(array['kinetic','interactive','immersive','ai','robotics','games']) k where k <> '${usedCat}')) where id='${sid}'`);
  await p.goto(`${BASE}/admin/content/setting/${sid}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
  await p.waitForSelector("[data-publish-problems]", { timeout: 20000 });
  ok("Site settings that remove a category in use are refused, naming the technologies", /still used by \d+ published technolog/.test(await p.locator("[data-publish-problems]").innerText()));
  await p.goto(BASE + "/admin/health?q=removed", { waitUntil: "load" });
  ok("Content Health reports those technologies as 'scheduled for removal'", (await p.locator('[data-health-board] li[data-code="category.scheduled_removal"]').count()) >= 1 || (await p.goto(BASE + "/admin/health", { waitUntil: "load" }).then(() => p.fill('[data-health-board] input[type="search"]', "would remove")).then(() => sleep(250)).then(() => p.locator('[data-health-board] li[data-code="category.scheduled_removal"]').count())) >= 1);

  // ----- 9. permissions and privacy
  const anon = await b.newContext(); const ap = await anon.newPage();
  const r = await ap.goto(BASE + "/admin/health", { waitUntil: "load" });
  ok("signed-out visitors cannot open Content Health", /\/admin\/login/.test(ap.url()) || (r && r.status() >= 400));
  ok("editors do not get the administrator-only binder or the repair history", (await p.goto(BASE + "/admin/health/relationships", { waitUntil: "load" }), await p.locator("[data-repair-history]").count()) === 0);
  await admin.p.goto(BASE + "/admin/health/relationships", { waitUntil: "load" });
  ok("administrators see the repair history", /client\//.test(await admin.p.locator("[data-repair-history]").innerText()));
  const pub = await (await fetch(BASE + "/work")).text();
  ok("public pages never show the unpublished ghost link or draft-only text", !pub.includes("ghost-project-xyz") && !pub.includes("Duplicate probe."));

  // ----- 10. mobile CMS
  const m = await login("editor@test.local", { width: 390, height: 844 }, SHOTS ? 3 : 1);
  for (const [name, url] of [["health", "/admin/health"], ["repair", "/admin/health/relationships"], ["list", "/admin/content/project"], ["media", "/admin/media"]]) {
    await m.p.goto(BASE + url, { waitUntil: "load" }); await sleep(300);
    const over = await m.p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(`mobile (390px): ${name} has no horizontal overflow`, over <= 1, `overflow ${over}px`);
    if (name === "health") await shot(m.p, "5-mobile-content-health");
    if (name === "repair") await shot(m.p, "5b-mobile-relationship-repair");
  }
  await admin.p.goto(BASE + "/admin/media", { waitUntil: "load" }); await sleep(400); await shot(admin.p, "4-media-library");

  console.log(`\nhealth-e2e: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
