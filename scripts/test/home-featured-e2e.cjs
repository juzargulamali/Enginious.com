// PR #32 combined corrections (4): the homepage "Selected work" rule on the REAL page, LOCAL stand-ins, existing synthetic/seed projects only.
// Rule under test: CMS mode, published projects marked Featured, CMS display order, at most 6; nothing else is added; proof = first verified outcome of each, at most 2.
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const { BASE, sleep, get, login, publishItemUI, unpublishItemUI } = require("./lib-editor.cjs");
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } return !!c; };
const slugs = (html) => [...html.matchAll(/<a[^>]*href="\/work\/([^"]+)"[^>]*data-home-project/g)].map((m) => m[1]).concat([...html.matchAll(/<a[^>]*data-home-project[^>]*href="\/work\/([^"]+)"/g)].map((m) => m[1])).filter((v, i, a) => a.indexOf(v) === i);
const proofOf = (html) => { const m = html.match(/data-home-proof[\s\S]*?<\/div>\s*<\/div>/); return m ? [...m[0].matchAll(/<b>([^<]*)<\/b>/g)].map((x) => x[1]) : []; };
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ad = await login(b, "admin@test.local", false); await adoptAll(ad, BASE, ["project"]); ad.on("dialog", (d) => d.accept().catch(() => {}));
  const all = sql("select string_agg(slug, ' ' order by sort_order) from content_items where type='project'").split(" ");
  // Writes the Featured flag and order on BOTH the draft and the live copy (as a publish does), then refreshes the prerendered home page through one real editor action
  // on a project that is not part of the set (unpublish + publish), which revalidates the public pages.
  const spare = all[all.length - 1];
  const set = async (featuredSlugs, order) => {
    const ord = order || featuredSlugs;
    sql(`update content_items set featured=false where type='project'; update content_published set featured=false where type='project'`);
    ord.forEach((s, i) => { sql(`update content_items set featured=true, sort_order=${(i + 1) * 10} where type='project' and slug='${s}'; update content_published set featured=true, sort_order=${(i + 1) * 10} where type='project' and slug='${s}'`); });
    await unpublishItemUI(ad, "project", sql(`select id from content_items where type='project' and slug='${spare}'`));
    await publishItemUI(ad, "project", sql(`select id from content_items where type='project' and slug='${spare}'`)); await sleep(1200);
  };
  const home = async () => (await get("/")).text;
  const pool = all.slice(0, 9);

  await set([]); let h = await home();
  ok("0 Featured: no project card, no filler, the section's link to all work stays", slugs(h).length === 0 && /data-home-allwork/.test(h), JSON.stringify(slugs(h)));
  await set([pool[3]]); h = await home();
  ok("1 Featured: exactly that project", JSON.stringify(slugs(h)) === JSON.stringify([pool[3]]), JSON.stringify(slugs(h)));
  await set(pool.slice(0, 6)); h = await home();
  ok("6 Featured: all six, in the CMS display order", JSON.stringify(slugs(h)) === JSON.stringify(pool.slice(0, 6)), JSON.stringify(slugs(h)));
  await set(pool.slice(0, 9)); h = await home();
  ok("9 Featured: the cap is six, the first six in display order; the other three are not shown", JSON.stringify(slugs(h)) === JSON.stringify(pool.slice(0, 6)), JSON.stringify(slugs(h)));
  ok("...and the full work page still lists them", (await get("/work")).text.includes(`/work/${pool[8]}`));
  const reordered = [pool[8], ...pool.slice(0, 8)];
  await set(pool.slice(0, 9), reordered); h = await home();
  ok("reorder: the project moved to the top is first and the sixth one drops out", JSON.stringify(slugs(h)) === JSON.stringify(reordered.slice(0, 6)), JSON.stringify(slugs(h)));
  await unpublishItemUI(ad, "project", sql(`select id from content_items where type='project' and slug='${reordered[1]}'`)); await sleep(1200); h = await home();
  ok("unpublish a shown project: it disappears and the next Featured one moves in", !slugs(h).includes(reordered[1]) && JSON.stringify(slugs(h)) === JSON.stringify([reordered[0], ...reordered.slice(2, 7)]), JSON.stringify(slugs(h)));
  await publishItemUI(ad, "project", sql(`select id from content_items where type='project' and slug='${reordered[1]}'`)); await sleep(800);

  // proof: only verified outcomes entered on the selected projects
  await set(pool.slice(0, 4)); h = await home();
  ok("no verified outcome on any selected project: no proof block", proofOf(h).length === 0 && !/data-home-proof/.test(h));
  const withOutcome = (slug, v, l) => sql(`update content_published set data = jsonb_set(data, '{outcomes}', '[{"value":"${v}","label":"${l}","verified":true}]'::jsonb) where type='project' and slug='${slug}'`);
  withOutcome(pool[1], "11", "synthetic result one"); withOutcome(pool[2], "22", "synthetic result two"); withOutcome(pool[3], "33", "synthetic result three");
  await set(pool.slice(0, 4)); h = await home();
  ok("verified outcomes: at most two, the first outcome of the first selected projects that have one, with the project named", JSON.stringify(proofOf(h)) === JSON.stringify(["11", "22"]), JSON.stringify(proofOf(h)));
  ok("...the third is not shown and nothing is invented", !h.includes("synthetic result three") && !/33<\/b>/.test(h));
  withOutcome(pool[1], "", ""); await set(pool.slice(0, 4)); h = await home();
  ok("an outcome with no value is ignored (the next project's outcome fills in)", JSON.stringify(proofOf(h)) === JSON.stringify(["22", "33"]), JSON.stringify(proofOf(h)));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
