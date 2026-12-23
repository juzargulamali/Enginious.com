// Enhancement 05 visitor regression, against the LOCAL stand-ins only. Starter content first (no CMS data), then the homepage company figures
// lifecycle (hidden by default, 3 -> 2 -> 0 approved, draft isolation, private evidence never public), then the map and navigation behaviour.
//   NODE_PATH=$(npm root -g) node scripts/test/visitor-e05-e2e.cjs [baseUrl]
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const get = async (path) => { const r = await fetch(BASE + path, { redirect: "manual" }); return { status: r.status, text: await r.text() }; };
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

// Public marketing copy that must not carry publication counts or CMS wording (E05-01). Dated, named or technical numbers are not matched.
const FORBIDDEN = [
  [/\b\d+\s+published\b/i, "N published"], [/published projects?\b/i, "published project(s)"], [/Delivered projects\s*·/i, "Delivered projects ·"], [/View all \d+ projects/i, "View all N projects"],
  [/Technologies used here/i, "Technologies used here"], [/Every technology we build with/i, "Every technology we build with"], [/Only completed work/i, "Only completed work"],
  [/Projects delivered here/i, "Projects delivered here"], [/No articles have been published/i, "No articles have been published"], [/digital art/i, "DIGITAL ART suffix"],
  [/Completed project/i, "Completed project label"], [/not uploaded/i, "not uploaded"], [/\b\d+ delivery locations\b/i, "N delivery locations"], [/\b\d+ offices\b/i, "N offices"],
  [/Country level \(no city given\)/i, "Country level legend"], [/Move to explore/i, "pointer-only hint"], [/No technologies selected/i, "No technologies selected"],
  [/\b0 technologies\b/i, "0 technologies"], [/All \d+ projects/i, "All N projects"], [/Show all \d+ projects/i, "Show all N projects"],
];
const PAGES = ["/", "/work", "/technologies", "/company", "/solutions", "/uae", "/saudi-arabia", "/europe", "/contact", "/insights", "/careers", "/privacy", "/company/team", "/project-brief"];

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });

  // ---- 1. copy: no publication counts or CMS wording on any core page (starter content)
  for (const path of PAGES) {
    const r = await get(path);
    const t = strip(r.text);
    const hits = FORBIDDEN.filter(([re]) => re.test(t)).map(([, n]) => n);
    ok(`${path}: no publication counts or CMS wording`, r.status === 200 && hits.length === 0, `${r.status} ${hits.join("; ")}`);
  }

  // ---- 2. homepage: sequence, copy and the figures row hidden by default
  let r = await get("/"); let t = strip(r.text);
  ok("home: figures row is absent by default (no gap)", !/data-company-figures/.test(r.text));
  ok("home: the opening promise and new supporting copy", /We engineer experiences/.test(t) && /We design and build moving displays, interactive exhibits and immersive spaces/.test(t));
  ok("home: Explore our work link replaces the project total", /Explore our work/.test(t));
  const order = ["id=\"projects\"", "id=\"capabilities\"", "id=\"engineering\"", "id=\"technology\"", "id=\"global\"", "id=\"people\""].map((s) => r.text.indexOf(s));
  ok("home: selected work comes before the offers, then engineering and showroom, then the map and people", order.every((x) => x > 0) && order.every((x, i) => i === 0 || x > order[i - 1]), order.join(","));
  ok("home: the map intro uses the new sentence", /Our teams are based in Dubai, Riyadh and Poznań\. Explore where we.ve worked or choose an office to discuss your project\./.test(t));
  ok("header and footer: Insights is hidden while there are no public articles", !/href="\/insights"/.test(r.text));
  r = await get("/insights"); ok("/insights stays reachable with Work and Technologies links", r.status === 200 && /href="\/work"/.test(r.text) && /href="\/technologies"/.test(r.text));
  r = await get("/privacy"); ok("/privacy keeps its Provisional warning and noindex", /Provisional/.test(r.text) && /noindex/.test(r.text));
  r = await get("/project-brief"); ok("/project-brief is noindex with no canonical", /noindex/.test(r.text) && !/rel="canonical"/.test(r.text));

  // ---- 3. map: no totals, no count pills, simplified legend, neutral labels
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(BASE + "/", { waitUntil: "load" });
  await p.locator("#global").scrollIntoViewIfNeeded();
  await sleep(1200);
  ok("map: no totals paragraph in any view", await p.locator("[data-map-totals]").count() === 0);
  for (const v of ["Gulf", "UAE", "Europe", "World"]) {
    await p.locator(".pm-views button, [role=tablist] button, .pm-view button").filter({ hasText: new RegExp(`^${v}$`) }).first().click({ timeout: 4000 }).catch(() => {});
    const txt = strip(await p.locator("#global").innerHTML());
    ok(`map ${v} view: no counts of offices, locations or projects`, !/\b\d+\s+(offices?|delivery locations?|published|projects?)\b/i.test(txt), txt.slice(0, 160));
  }
  ok("map: no numeric pills in the place lists", await p.locator(".pm-li .pm-n").count() === 0);
  const legend = strip(await p.locator(".pm-legend").innerHTML());
  ok("map legend: Office, Delivery location, Selected only", /Office/.test(legend) && /Delivery location/.test(legend) && /Selected/.test(legend) && !/published projects|Country level \(no city given\)/.test(legend), legend);
  const firstDelivery = p.locator(".pm-cols .pm-li").first();
  await firstDelivery.click(); await sleep(500);
  const panel = strip(await p.locator("#global").innerHTML());
  ok("map panel: no 'Delivered projects · N', no 'View all N projects'", !/Delivered projects\s*·|View all \d+ projects|Technologies used here/.test(panel));
  await p.keyboard.press("Escape"); await sleep(300);
  ok("map: Escape keeps focus inside the map region", await p.evaluate(() => !!document.activeElement && !!document.activeElement.closest("#global")));
  await ctx.close();

  // ---- 4. company figures lifecycle (SQL writes the DRAFT the way a direct database edit would; the public page must obey the approval flags)
  const rows = (n) => ["Projects delivered", "Team members", "Countries served", "Building since"].slice(0, n).map((label, i) => ({ label, value: i === 3 ? 2014 : 10 + i, kind: i === 3 ? "year" : "number", suffix: i === 3 ? "" : "+", unit: i === 0 ? "across the region" : undefined, visible: true, approved: true }));
  const setDraft = (obj) => sql(`update content_items set draft = draft || '${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb where id='${site}'`);
  const adminCtx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const ap = await adminCtx.newPage();
  await ap.goto(BASE + "/admin/login", { waitUntil: "load" });
  await ap.fill("#email", "admin@test.local"); await ap.fill("#password", "correct-horse-battery"); await ap.click('button[type="submit"]');
  await ap.waitForURL(/\/admin\/?$/, { timeout: 15000 });
  await adoptAll(ap, BASE, ["setting"]); // the starter Site settings become live content the figures can be added to
  const site = sql("select id from content_items where type='setting' and slug='site'");
  ok("a Site settings record exists in the fixture", /^[0-9a-f-]{36}$/.test(site));
  // Publish Site settings through the real editor, so the real publish function, validation and cache invalidation run.
  const publishSite = async () => {
    await ap.goto(`${BASE}/admin/content/setting/${site}`, { waitUntil: "load" });
    await ap.waitForSelector("#ed-title");
    await ap.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
    return ap.waitForFunction(() => { const t = document.body.innerText; return /Published\. The public page/.test(t) ? "ok" : /could not|cannot|must|needs|Some fields|not published|Fix/i.test(document.querySelector("[role=alert], .adm-banner, .banner")?.textContent || "") ? "refused" : false; }, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => "timeout");
  };
  // Draft isolation: a draft with approved figures, but nothing published, shows nothing.
  setDraft({ figures_show: true, company_figures: rows(3), _figures_evidence: [{ label: "Team members", source_ref: "LOG-SECRET-1", as_of: "2026-12-01", review_by: "2027-06-01" }] });
  await get("/"); r = await get("/");
  ok("draft-only figures never reach the public page", !/data-company-figures/.test(r.text) && !/Team members/.test(strip(r.text)));
  // The published projection of the same draft carries no private evidence.
  const projection = sql(`select public.cms_public_data('setting', draft)::text from content_items where id='${site}'`);
  ok("the published projection has the figures but no private evidence", /company_figures/.test(projection) && !/_figures_evidence|LOG-SECRET-1|review_by/.test(projection));
  const cols = sql("select column_name from information_schema.columns where table_name='content_published'");
  ok("anonymous-readable table holds only the projection (no draft column)", !/\bdraft\b/.test(cols), cols.replace(/\n/g, ","));
  async function showFor(rowsObj, extra = {}) {
    setDraft({ figures_show: true, company_figures: rowsObj, ...extra });
    const res = await publishSite();
    await sleep(500);
    const x = await get("/");
    return { ...x, res };
  }
  let x = await showFor(rows(3));
  const n3 = (x.text.match(/class="cf-item"/g) || []).length;
  ok("3 approved figures: three items render in normal flow, plain text, no counters", n3 === 3 && /data-company-figures/.test(x.text) && !/countUp|data-count/i.test(x.text), String(n3));
  ok("the first value is the single champagne focal value", (x.text.match(/class="cf-item" data-focal/g) || []).length === 1);
  ok("approved values, plus sign and short note render as typed", /10\+/.test(strip(x.text)) && /across the region/.test(strip(x.text)) && /Team members/.test(strip(x.text)));
  ok("public HTML carries no evidence, approval or review fields", !/LOG-SECRET-1|_figures_evidence|review_by|approved_fp/.test(x.text));
  x = await showFor(rows(3).map((q, i) => (i === 2 ? { ...q, approved: false } : q)));
  ok("3 -> 2: the unapproved figure disappears, two remain", (x.text.match(/class="cf-item"/g) || []).length === 2 && !/Countries served/.test(strip(x.text)));
  x = await showFor(rows(3).map((q, i) => (i >= 1 ? { ...q, visible: false } : q)));
  ok("2 -> 0 eligible (one left): the row is omitted entirely, no gap", !/data-company-figures/.test(x.text));
  x = await showFor(rows(3).map((q) => ({ ...q, value: -5 })));
  ok("invalid values are refused at publish, and the live row is unchanged (not shown)", x.res !== "ok" || !/data-company-figures/.test(x.text), x.res);
  x = await showFor("not a list");
  ok("an invalid payload hides the row and does not break the page", x.status === 200 && !/data-company-figures/.test(x.text));
  x = await showFor(rows(3), { figures_show: false });
  ok("the section switch hides everything", !/data-company-figures/.test(x.text));
  // Unrelated records do not change a figure.
  x = await showFor(rows(3));
  const before = (strip(x.text).match(/10\+|11\+|12\+/g) || []).join();
  sql("update content_items set draft = jsonb_set(draft, '{summary}', '\"changed\"') where type='project' and id=(select id from content_items where type='project' limit 1)");
  x = await showFor(rows(4), { figures_heading: "Our figures" }); // a different draft, so there is something to publish
  ok("a year figure renders as a plain year, with the optional heading", /2014/.test(strip(x.text)) && /Our figures/.test(strip(x.text)) && (x.text.match(/class="cf-item"/g) || []).length === 4);
  ok("changing other records leaves the figures unchanged", (strip(x.text).match(/10\+|11\+|12\+/g) || []).join() === before);

  await adminCtx.close();
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
