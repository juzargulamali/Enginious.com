// LOCAL FIXTURES ONLY (never run against a hosted project). Run after scripts/test/seed-rich.cjs. Adds the long, realistic content the
// responsive audit needs (long client, project, technology and place names; long leadership text; an article, a role, FAQs and an approved
// testimonial; the seven-stage Company process) and switches nothing on that seed-rich has not already switched on locally.
// Every invented text says FIXTURE. Real names used here are the ones already in the built-in starter content.
const { chromium } = require("playwright");
const R = __dirname + "/";
const { adoptAll } = require(R + "lib-adopt.cjs");
const { sql } = require(R + "lib-fixtures.cjs");
const { publishInEditor } = require(R + "lib-phase5.cjs");
const BASE = process.env.BASE || "http://localhost:3300";
const q = (o) => JSON.stringify(o).replace(/'/g, "''");
const both = (where, obj, title) => { for (const [t, col] of [["content_items", "draft"], ["content_published", "data"]]) sql(`update ${t} set ${col} = ${col} || '${q(obj)}'::jsonb${title ? `, title = '${title.replace(/'/g, "''")}'` : ""} where ${where}`); };
const LONG = "FIXTURE text for layout checks only. Leads experience strategy, creative direction, software and hardware engineering, installation and long-term operation across exhibitions, experience centres and permanent installations in the Gulf, Europe and South America.";
const STEPS = [
  ["Strategy", "We define the objective, audience, space and what success looks like, then shape the concept around them."],
  ["Creative & content", "Our designers build the story, visuals and 2D/3D content that carry the brand message."],
  ["Software", "Our developers build custom interactive applications, games and control systems in Unity, Unreal and Python."],
  ["Hardware & engineering", "Mechanisms, electronics, sensors and enclosures are designed and built in-house."],
  ["Integration & testing", "Software, content and hardware are brought together and tested as one system before anything ships."],
  ["Installation", "Our team installs, calibrates and commissions everything on site, on schedule."],
  ["Support", "We operate, maintain and update what we built, for one event or for years."],
];
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  for (const t of ["company_section", "person", "region"]) { if (Number(sql(`select count(*) from content_published where type='${t}'`)) > 0) continue; try { await adoptAll(p, BASE, [t]); } catch (e) { console.log(`(could not adopt ${t}: ${String(e.message).split("\n")[0]})`); } }
  // long names (the titles the owner listed)
  both("type='project' and slug='global-health-exhibition'", {}, "Global Health Exhibition 2025");
  both("type='project' and slug like 'f1-etihad%'", {}, "F1 Etihad Airways Abu Dhabi Grand Prix 2025");
  const fx = sql("select slug from content_published where type='technology' and slug like 'fx-%' order by sort_order limit 3").split("\n").filter(Boolean);
  if (fx[0]) both(`type='technology' and slug='${fx[0]}'`, {}, "Mind Wave Slot Car Racing");
  if (fx[1]) both(`type='technology' and slug='${fx[1]}'`, {}, "Magnetic Stick Reaction Game");
  if (fx[2]) both(`type='technology' and slug='${fx[2]}'`, {}, "Interactive Holographic Projection-Mapping Table (FIXTURE long name)");
  // a reference project with many technologies and a long title, for the brief
  const many = sql("select slug from content_published where type='technology' order by sort_order limit 13").split("\n").filter(Boolean);
  both("type='project' and slug='gitex'", { technologies: many }, "GITEX Global 2025: Ministry Pavilion and Digital Twin Experience (FIXTURE long title)");
  // leadership: long descriptions, responsibilities and an approved message
  for (const [t, col] of [["content_items", "draft"], ["content_published", "data"]]) sql(`update ${t} set ${col} = ${col} || '${q({ bio: LONG + " " + LONG, responsibilities: ["Experience strategy and creative development (FIXTURE)", "Mechatronics, electronics and enclosure engineering (FIXTURE)", "Regional partnerships across the United Arab Emirates, Saudi Arabia and Europe (FIXTURE)"], message: "FIXTURE message. " + LONG })}'::jsonb where type='person' and (${col}->>'leadership')::boolean is true`);
  sql(`update content_items set draft = draft || '{"_message_approved":true}'::jsonb where type='person' and (draft->>'leadership')::boolean is true`);
  // process: the seven intended stages
  both("type='company_section' and slug='process'", { steps: STEPS.map(([title, body]) => ({ title, body })) });
  // article, role, FAQs, testimonial (inserted and published as the local editor, through the database's own publish function)
  const EID = sql("select id from auth.users where email='editor@test.local'");
  const asEditor = (s) => sql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${EID}","role":"authenticated"}', true); ${s}; commit;`);
  sql("delete from content_items where slug like 'fixture-%' and type in ('article','role','faq','testimonial')");
  asEditor(`insert into content_items (type, slug, title, draft) values
    ('article','fixture-long-article','FIXTURE: Designing interactive experiences for international exhibitions and permanent experience centres','${q({ excerpt: "FIXTURE excerpt. " + LONG, body: "## FIXTURE heading with a deliberately long title for layout checks\n\n" + LONG + "\n\n- " + LONG + "\n- Short point\n\n" + LONG })}'),
    ('role','fixture-long-role','FIXTURE: Senior Interactive Software and Mechatronics Integration Engineer','${q({ description: "FIXTURE description. " + LONG, requirements: "- " + LONG + "\n- Short point", location: "Dubai, United Arab Emirates", apply_email: "careers@example.test" })}'),
    ('faq','fixture-faq-1','FIXTURE: How long does it take to design, build, ship and install a custom interactive installation for an international exhibition?','${q({ answer: LONG })}'),
    ('faq','fixture-faq-2','FIXTURE: Do you work outside the UAE?','${q({ answer: "FIXTURE answer. Yes." })}'),
    ('testimonial','fixture-long-quote','FIXTURE long quote','${q({ quote: "FIXTURE quote. " + LONG, speaker_name: "FIXTURE Person With A Long Name", speaker_role: "Director of International Exhibitions and Partnerships", organisation: "UAE Ministry of Climate Change and Environment", _permission_confirmed: true })}')
    on conflict do nothing`);
  sql("delete from content_items where slug='fixture-x'");
  asEditor("select cms_publish(id) from content_items where slug in ('fixture-long-article','fixture-long-role','fixture-faq-1','fixture-faq-2','fixture-long-quote')");
  // one real publish, so the cached pages are rebuilt from the rows above
  sql(`update content_items set draft = draft || jsonb_build_object('short_answer','FIXTURE short answer ' || now()::text), updated_at=now() where type='technology' and slug='tri-helix'`);
  await publishInEditor(p, BASE, "technology", "tri-helix");
  await b.close(); console.log("responsive fixtures loaded");
})().catch((e) => { console.error(e); process.exit(1); });
