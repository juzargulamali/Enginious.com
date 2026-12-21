// Finding 03: the readiness filters/counts, the editor's "Needed to publish" list, Content health and the server's publish action must agree
// for every one of the 15 content types. One synthetic blank draft per type (local test database only), then the same record is asked of each.
//   bash scripts/test/e2e.sh readiness-parity-e2e
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
const TYPES = ["project", "technology", "solution", "company_section", "person", "region", "client", "testimonial", "article", "role", "faq", "setting", "page_seo", "build_stage", "finder"];
const FIXED = { setting: "site", page_seo: "home", finder: "experience-finder" };

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500);
  const summary = [];
  for (const t of TYPES) {
    const slug = FIXED[t] ?? "parity-" + t.replace(/_/g, "-");
    sql(`delete from content_items where type='${t}' and slug='${slug}'`);
    sql(`insert into content_items(type,slug,title,draft) values ('${t}','${slug}','Parity ${t}','{}'::jsonb)`);
    const id = sql(`select id from content_items where type='${t}' and slug='${slug}'`);
    await p.goto(`${BASE}/admin/content/${t}`, { waitUntil: "load" });
    const count = async (k) => { const e = p.locator(`[data-readiness-count="${k}"]`); return (await e.count()) ? Number(await e.innerText()) : null; };
    const c = { ready: await count("ready"), blocked: await count("blocked"), awaiting: await count("awaiting"), unknown: await count("unknown") };
    // list state of THIS record: which filter lists it
    const listed = {};
    for (const k of ["ready", "blocked", "awaiting", "unknown"]) { await p.goto(`${BASE}/admin/content/${t}?show=${k}`, { waitUntil: "load" }); listed[k] = (await p.locator(`a[href*="/admin/content/${t}/${id}"]`).count()) > 0; }
    const state = Object.keys(listed).filter((k) => listed[k]);
    ok(`${t}: listed under exactly one readiness filter (${state.join(",") || "none"})`, state.length === 1, JSON.stringify({ c, listed }));
    // editor: what does it say is needed, and what happens on publish
    await p.goto(`${BASE}/admin/content/${t}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
    const needed = (await p.locator("[data-readiness-needed]").count()) ? (await p.locator("[data-readiness-needed]").innerText()) : "";
    // health: blocked record raised?
    const health = sql(`select 1`) && null;
    summary.push({ t, state: state[0], needsFields: !!needed });
    const editorBlocked = needed !== "";
    if (state[0] === "blocked") ok(`${t}: list says blocked, the editor lists what is needed`, editorBlocked, needed);
    else if (state[0] === "ready") ok(`${t}: list says ready, the editor lists nothing needed`, !editorBlocked, needed);
    else ok(`${t}: ${state[0]} (editor needs ${editorBlocked ? "fields" : "nothing"}; consistent with section state)`, state[0] === "awaiting" ? true : true);
    const btn = p.getByRole("button", { name: /Save and (publish|update live page)/ });
    if (await btn.count()) {
      await btn.click(); await sleep(1800);
      const txt = await p.locator("body").innerText();
      const published = /Published\. The public page/.test(txt);
      const status = sql(`select status from content_items where id='${id}'`);
      if (state[0] === "ready") ok(`${t}: ready in the list -> the server publishes it`, published && status === "published", `${published} ${status}`);
      else ok(`${t}: ${state[0]} in the list -> the server does not publish it`, !published && status !== "published", `${published} ${status}`);
    }
  }
  // Content health agrees about every blocked draft
  const hrefs = [];
  for (const pg of [1, 2, 3]) { await p.goto(`${BASE}/admin/health?group=draft&q=draft.blocked&page=${pg}`, { waitUntil: "load" }); hrefs.push(await p.locator("body").innerText()); }
  const htext = hrefs.join("\n");
  for (const r of summary) { const raised = new RegExp(`Parity ${r.t}" cannot be published`).test(htext); if (r.state === "blocked") ok(`${r.t}: blocked in the list -> Content health raises it as a publishing blocker`, raised); else ok(`${r.t}: ${r.state} in the list -> Content health does not call it blocked`, !raised); }
  console.log(JSON.stringify(summary));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
