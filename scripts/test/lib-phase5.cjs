// LOCAL FIXTURES for Phase 5 (Experience Finder, Inside the Build). Everything here is test data in the local test database only:
// suitability marks, stage texts and figures are INVENTED FOR TESTING and say so; none of it is real Enginious content or a real specification.
const { sql } = require("./lib-fixtures.cjs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (o) => JSON.stringify(o).replace(/'/g, "''");
const merge = (type, slug, obj) => { sql(`update content_items set draft = draft || '${q(obj)}'::jsonb where type='${type}' and slug='${slug}'`); sql(`update content_published set data = data || '${q(obj)}'::jsonb where type='${type}' and slug='${slug}'`); };

/** Suitability recorded on published starter technologies (fixture values). Returns the slugs that carry it. */
const FIT = {
  "tri-helix": { fit_events: ["exhibition", "launch"], fit_objectives: ["attract", "visual"], fit_preferences: ["kinetic"], fit_spaces: ["medium", "large"], min_width: 4, min_depth: 3, min_height: 4, min_space_confirmed: true, pairs_with: ["holofan"], finder_why: "FIXTURE note: a tall rotating centrepiece that draws people across a hall." },
  "holofan": { fit_events: ["exhibition", "activation"], fit_objectives: ["attract", "awareness"], fit_spaces: ["small", "medium"] },
  "dna-xs": { fit_events: ["exhibition"], fit_objectives: ["visual"], fit_preferences: ["kinetic"], fit_spaces: ["large"] },
  "kinetic-wall-ceiling": { fit_events: ["permanent", "centre", "exhibition"], fit_objectives: ["visual"], fit_spaces: ["large"], avoid_with: ["tri-helix"] },
  "interactive-wall": { fit_events: ["exhibition", "centre"], fit_objectives: ["participation", "educate"], fit_preferences: ["digital", "physical"], fit_spaces: ["small", "medium", "large"] },
  "ai-photobooth": { fit_events: ["activation", "exhibition"], fit_objectives: ["social", "leads"], fit_preferences: ["ai"], fit_spaces: ["small"] },
  "immersive-room": { fit_events: ["centre"], fit_objectives: ["educate"], fit_preferences: ["immersive"], fit_spaces: ["large"] },
  "interactive-games": { fit_events: ["exhibition"], finder_hidden: true },
};
function seedSuitability(only) { for (const [slug, fit] of Object.entries(FIT)) if (!only || only.includes(slug)) merge("technology", slug, fit); return Object.keys(FIT); }

const STAGES = [
  ["concept", "Concept and creative development", { summary: "FIXTURE stage text. Where an idea becomes a plan the whole team can build from.", points: ["Fixture point: goals agreed", "Fixture point: first sketches"], facts: [{ label: "Fixture fact", value: "Illustrative only", confirmed: true }] }],
  ["engineering", "Engineering and prototyping", { summary: "FIXTURE stage text. Drawings turn into mechanisms that can be tested.", points: ["Fixture point: mechanism drawings", "Fixture point: working prototype"], technologies: ["tri-helix", "kinetic-wall-ceiling"], compare: ["s2", "s6"] }],
  ["fabrication", "Fabrication and assembly", { summary: "FIXTURE stage text. Parts are made, finished and assembled.", gallery: ["s1", "s5"] }],
  ["software", "Software and digital content development", { summary: "FIXTURE stage text. Content and control software are written for the hardware.", projects: ["global-health-exhibition"] }],
  ["integration", "Hardware and software integration", { summary: "FIXTURE stage text. Everything runs together before it leaves the workshop." }],
  ["installation", "Installation and commissioning", { summary: "FIXTURE stage text. Installed on site, tested and handed over.", gallery: ["s3"] }],
  ["support", "Delivered experience and support", { summary: "FIXTURE stage text. Visitors arrive; the team stays on hand.", projects: ["cityscape"] }],
  ["hidden-stage", "A stage the editor hid", { summary: "FIXTURE stage text. Must never be public.", hidden: true }],
];
/** Inserts the stage drafts (local SQL), then publishes each one through the admin editor as the signed-in user on page `p`. `ids` are fixture media ids. */
async function seedBuildStages(p, BASE, ids, count = STAGES.length) {
  let n = 0;
  for (const [slug, title, d] of STAGES.slice(0, count)) {
    const draft = { summary: d.summary, ...(d.points ? { points: d.points } : {}), ...(d.facts ? { facts: d.facts } : {}), ...(d.technologies ? { technologies: d.technologies } : {}), ...(d.projects ? { projects: d.projects } : {}), ...(d.hidden ? { hidden: true } : {}),
      ...(d.gallery ? { gallery: d.gallery.map((k) => ({ image: ids[k], caption: "Fixture caption" })) } : {}), ...(d.compare ? { compare_before: ids[d.compare[0]], compare_after: ids[d.compare[1]], compare_before_label: "Fixture: drawing", compare_after_label: "Fixture: finished" } : {}) };
    sql(`insert into content_items (type, slug, title, draft, sort_order) values ('build_stage', 'fx-${slug}', '${title.replace(/'/g, "''")}', '${q(draft)}'::jsonb, ${++n})`);
    const id = sql(`select id from content_items where type='build_stage' and slug='fx-${slug}'`);
    await p.goto(`${BASE}/admin/content/build_stage/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
    await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
    await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await sleep(300);
  }
}
/** Publishes a record that already exists, through the editor. */
async function publishInEditor(p, BASE, type, slug) {
  const id = sql(`select id from content_items where type='${type}' and slug='${slug}'`);
  await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
  await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await sleep(600);
  return id;
}
module.exports = { FIT, STAGES, seedSuitability, seedBuildStages, publishInEditor, merge };
