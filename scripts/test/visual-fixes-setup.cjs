// LOCAL FIXTURES ONLY (never run against a hosted project). Reproduces the state reported on the deployed site for the targeted visual
// corrections: projects and technologies published from the CMS, project addresses changed since the starter list was written (no redirect),
// CLIENTS STILL THE BUILT-IN STARTER LIST, and the approved Company process of seven stages ending with Support. The page shows the CMS list exactly as entered.
// Usage: node scripts/test/visual-fixes-setup.cjs            -> the reported state
//        node scripts/test/visual-fixes-setup.cjs clients    -> additionally: client records published from the CMS with corrected links
//        node scripts/test/visual-fixes-setup.cjs eight      -> the process with eight different stages (run the suite with STEPS=8 ONLY=company)
//        node scripts/test/visual-fixes-setup.cjs shared     -> the process with eight stages, two of which share the heading "Support" with different descriptions:
//                                                              both must be shown (run the suite with STEPS=8 SHARED=1 ONLY=company)
//        node scripts/test/visual-fixes-setup.cjs seven      -> back to the seven approved stages
const { chromium } = require("playwright");
const R = __dirname + "/";
const { adoptAll, importDrafts, reviewAndPublish } = require(R + "lib-adopt.cjs");
const { sql } = require(R + "lib-fixtures.cjs");
const { publishInEditor } = require(R + "lib-phase5.cjs");
const BASE = process.env.BASE || "http://localhost:3300";
const KEEP = "cop30"; // the one project whose address did not change, as on the deployed site
const STEPS = [
  ["Strategy", "We define the objective, audience, space and what success looks like, then shape the concept around them."],
  ["Creative & content", "Our designers build the story, visuals and 2D/3D content that carry the brand message."],
  ["Software", "Our developers build custom interactive applications, games and control systems in Unity, Unreal and Python."],
  ["Hardware & engineering", "Mechanisms, electronics, sensors and enclosures are designed and built in-house."],
  ["Integration & testing", "Software, content and hardware are brought together and tested as one system before anything ships."],
  ["Installation", "Our team installs, calibrates and commissions everything on site, on schedule."],
  ["Support", "We operate, maintain and update what we built, for one event or for years."],
];
// Checks only (never site content): an eighth, different stage; and a second stage that legitimately shares a heading with another.
const EXTRA = ["Eighth stage (FIXTURE, layout check only)", "FIXTURE text. Not site content: it exists so the layout for eight stages stays tested."];
const SHARED = ["Support", "FIXTURE text. A second stage that shares the heading of another: it must be shown, in its own place, with this description."];
const MODE = process.argv[2];
const q = (o) => JSON.stringify(o).replace(/'/g, "''");
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  if (MODE === "eight" || MODE === "shared" || MODE === "seven") {
    const steps = { steps: [...STEPS, ...(MODE === "eight" ? [EXTRA] : MODE === "shared" ? [SHARED] : [])].map(([title, body]) => ({ title, body })) };
    sql(`update content_items set draft = draft || '${q(steps)}'::jsonb where type='company_section' and slug='process'`);
    sql(`update content_published set data = data || '${q(steps)}'::jsonb where type='company_section' and slug='process'`);
  } else if (process.argv[2] !== "clients") {
    await adoptAll(p, BASE, ["project", "technology", "setting", "company_section"]);
    // Addresses changed after the starter list was written; titles carry the year, as on the deployed site.
    for (const t of ["content_items", "content_published"]) sql(`update ${t} set slug = slug || '-2025', title = title || ' 2025' where type = 'project' and slug <> '${KEEP}'`);
    // Thirteen technologies in Dubai (the names in the owner's screenshot, plus one long name), and one reference project that carries all thirteen under a long title.
    const D13 = ["dna-xs", "arc-shift", "triaxis", "tri-helix", "circular-dial", "immersive-room", "robotic-arm", "interactive-games", "holotube", "arc-revolve", "sliding-screen", "kinetic-wall-ceiling", "touch-and-throw"];
    const set = (where, obj, title) => { for (const [t, col] of [["content_items", "draft"], ["content_published", "data"]]) sql(`update ${t} set ${col} = ${col} || '${q(obj)}'::jsonb${title ? `, title = '${title}'` : ""} where ${where}`); };
    set("type='project' and slug <> 'gitex-2025' and slug in (select slug from content_published where type='project' and data->>'location' ilike '%dubai%')", { technologies: ["dna-xs", "tri-helix"] });
    set("type='project' and slug='gitex-2025'", { technologies: D13 });
    set("type='project' and slug='global-health-exhibition-2025'", { technologies: D13 }, "Global Health Exhibition 2025: Ministry Pavilion and Digital Twin Experience (FIXTURE long title)");
    for (const t of ["content_items", "content_published"]) { sql(`update ${t} set title = 'Interactive Globe' where type='technology' and slug='interactive-games'`); sql(`update ${t} set title = 'Interactive Holographic Projection-Mapping Table (FIXTURE long name)' where type='technology' and slug='holotube'`); }
    const steps = { steps: STEPS.map(([title, body]) => ({ title, body })) };
    sql(`update content_items set draft = draft || '${q(steps)}'::jsonb where type='company_section' and slug='process'`);
    sql(`update content_published set data = data || '${q(steps)}'::jsonb where type='company_section' and slug='process'`);
  } else {
    // What publishing the repaired client records does: the working copies point at the current project addresses, then an administrator
    // publishes them through the reviewed step. Local stand-in permissions are recorded by lib-adopt.cjs.
    await importDrafts(p, BASE, "client");
    sql(`update content_items i set draft = jsonb_set(draft, '{projects}', (select coalesce(jsonb_agg(case when x = '${KEEP}' then x else x || '-2025' end), '[]'::jsonb) from jsonb_array_elements_text(draft->'projects') x)) where type='client' and slug <> 'pure-storage'`);
    sql(`update content_items set draft = draft || '{"projects":[]}'::jsonb where type='client' and slug='pure-storage'`); // one client with no published work
    await reviewAndPublish(p, BASE, "client");
  }
  console.log("project slugs:", sql("select string_agg(slug, ' ') from (select slug from content_published where type='project' order by slug limit 4) x"), "… clients published:", sql("select count(*) from content_published where type='client'"));
  // The SQL above bypasses publishing, so one real publish (a working-copy-only change to one technology) expires the public cache and pages.
  const one = sql("select slug from content_published where type='technology' order by sort_order limit 1");
  sql(`update content_items set draft = draft || jsonb_build_object('short_answer', 'FIXTURE short answer ' || now()::text), updated_at = now() where type='technology' and slug='${one}'`);
  await publishInEditor(p, BASE, "technology", one);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
