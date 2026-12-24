// E06 review pass, item 2: extra and main film editing (poster choose/change/clear, in-place link replacement that keeps identity, order,
// caption and framing, invalid link, private poster, replacement after publishing) and the earlier media list (old only, both, final removal).
// Runs for both content types and for the editor role as well as the administrator.
const { chromium } = require("playwright");
const { BASE, sleep, login, save, publish } = require("./lib-editor.cjs");
const { sql } = require("./lib-fixtures.cjs");
let fails = 0; const ok = (c, m, d) => { console.log((c ? "PASS " : "FAIL ") + m + (!c && d ? "  [" + String(d).slice(0, 200) + "]" : "")); if (!c) fails++; };
const J = (q) => JSON.parse(sql(q) || "null");
const draft = (id) => J(`select draft::text from content_items where id='${id}'`);
const pub = (id) => J(`select data::text from content_published where item_id='${id}'`);
const media = JSON.parse(require("fs").readFileSync("/var/tmp/e06-media/ids.json", "utf8")).ids;
async function run(b, who, type, slug, base) {
  const tag = `${who}/${type}`;
  const id = sql(`select id from content_items where type='${type}' and slug='${slug}'`);
  const before = sql(`select md5(string_agg(draft::text, '' order by id)) from content_items where id <> '${id}'`);
  sql(`update content_items set draft = draft - 'gallery' - 'videos' - 'gallery_order' - 'gallery_framing' - 'media' - 'video_url' - 'video_poster' where id='${id}'`);
  const r = await login(b, who === "admin" ? "admin@test.local" : "editor@test.local"); const p = r.p || r;
  const open = async () => { await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("[data-experience-gallery]", { timeout: 20000 }); await sleep(300); };
  await open();
  await p.locator("[data-add-several]").click(); const cards = p.locator(".adm-dialog .adm-mcard"); await cards.nth(0).click(); await cards.nth(1).click(); await p.locator("[data-add-several-confirm]").click(); await sleep(250);
  await p.locator("[data-add-video]").click(); await p.fill("[data-add-video-form] input[type=url]", "https://fixture-media.test/land.mp4"); await p.fill("[data-add-video-form] input[type=text]", "Walkthrough"); await p.locator("[data-add-video-form] button.adm-btn-primary").click(); await sleep(300);
  await p.locator("[role=tab][data-tab=gallery]").click();
  const film = p.locator('.xeg-row[data-ref^="film:"]'); await film.locator(".xeg-title").click(); await sleep(200);
  ok((await film.locator("[data-poster]").count()) === 1 && /No poster/.test(await film.innerText()), `${tag}: a film with no poster says so and offers Choose poster`);
  ok((await film.locator('[data-f=format] option').allInnerTexts()).some((t) => /Match poster/.test(t)) && !(await film.locator('[data-f=format]').innerText()).includes("Original"), `${tag}: format option is named Match poster`);
  // poster choose, change, clear
  await film.locator("[data-f=poster]").selectOption({ index: 1 }); await sleep(200); await save(p);
  let d = draft(id); const uid = d.videos[0].uid; const p1 = d.videos[0].video_poster;
  ok(!!p1, `${tag}: poster chosen and saved on the film`, JSON.stringify(d.videos));
  await open(); await p.locator("[role=tab][data-tab=gallery]").click(); const film2 = p.locator('.xeg-row[data-ref^="film:"]'); await film2.locator(".xeg-title").click();
  await film2.locator("[data-f=poster]").selectOption({ index: 2 }); await sleep(200); await save(p); d = draft(id);
  ok(d.videos[0].video_poster && d.videos[0].video_poster !== p1 && d.videos[0].uid === uid, `${tag}: poster changed, film identity kept`);
  await film2.locator("[data-clear-poster]").click(); await sleep(200); await save(p); d = draft(id);
  ok(!d.videos[0].video_poster, `${tag}: poster cleared`);
  // caption + framing then in-place URL replacement
  await film2.locator("[data-f=format]").selectOption("portrait"); await film2.locator("[data-f=film-caption]").fill("A caption for the film"); await save(p);
  const order0 = JSON.stringify(draft(id).gallery_order);
  await film2.locator("[data-f=url]").fill("not a video link"); await film2.locator("[data-f=url]").blur(); await sleep(200);
  ok((await film2.locator('[data-warn=url]').count()) === 1, `${tag}: an invalid link shows a warning`);
  d = draft(id); ok(d.videos[0].video_url === "https://fixture-media.test/land.mp4", `${tag}: invalid link is not saved, the earlier link is kept`);
  await film2.locator("[data-f=url]").fill("https://fixture-media.test/port.mp4"); await film2.locator("[data-f=url]").blur(); await sleep(250); await save(p); d = draft(id);
  const fr = (d.gallery_framing || []).find((f) => f.ref === "film:" + uid);
  ok(d.videos.length === 1 && d.videos[0].video_url.endsWith("/port.mp4") && d.videos[0].uid === uid && d.videos[0].title === "Walkthrough", `${tag}: link replaced in place (same id, same title)`, JSON.stringify(d.videos));
  ok(fr && fr.format === "portrait" && fr.caption === "A caption for the film", `${tag}: format and caption survive the replacement`, JSON.stringify(fr));
  ok(JSON.stringify(d.gallery_order) === order0, `${tag}: position in the gallery unchanged`);
  // private poster warning
  sql(`update content_items set draft = jsonb_set(draft, '{videos,0,video_poster}', to_jsonb('${media.priv || "missing-media-id"}'::text)) where id='${id}'`);
  await open(); await p.locator("[role=tab][data-tab=gallery]").click(); const film3 = p.locator('.xeg-row[data-ref^="film:"]'); await film3.locator(".xeg-title").click();
  ok((await film3.locator("[data-warn=poster]").count()) === 1, `${tag}: a private or missing poster is flagged`);
  await film3.locator("[data-clear-poster]").click(); await sleep(150);
  // publish, then replace after publishing
  ok(await publish(p), `${tag}: local publish`);
  let pd = pub(id); ok(pd.videos[0].video_url.endsWith("/port.mp4"), `${tag}: published film link`);
  await open(); await p.locator("[role=tab][data-tab=gallery]").click(); const film4 = p.locator('.xeg-row[data-ref^="film:"]'); await film4.locator(".xeg-title").click();
  await film4.locator("[data-f=url]").fill("https://fixture-media.test/sq.mp4"); await film4.locator("[data-f=url]").blur(); await sleep(250);
  ok(/sq\.mp4/.test(draft(id).videos?.[0]?.video_url ?? "") === false, `${tag}: unsaved replacement is not yet in the draft`);
  await save(p); ok(pub(id).videos[0].video_url.endsWith("/port.mp4") && draft(id).videos[0].video_url.endsWith("/sq.mp4"), `${tag}: replacement after publishing waits as a draft; the public page keeps the old link`);
  ok(await publish(p), `${tag}: publish the replacement`); pd = pub(id); ok(pd.videos[0].video_url.endsWith("/sq.mp4") && pd.videos[0].uid === uid, `${tag}: public link replaced, same id`);
  const after = sql(`select md5(string_agg(draft::text, '' order by id)) from content_items where id <> '${id}'`);
  ok(before === after, `${tag}: no other record changed`);
  await p.context().close();
}
async function legacy(b) {
  const id = sql("select id from content_items where type='project' and slug='fifa-arab-cup'");
  sql(`update content_items set draft = (draft - 'gallery' - 'videos' - 'gallery_order' - 'gallery_framing') || jsonb_build_object('media', jsonb_build_array('${media.l1}', '${media.l2}')) where id='${id}'`);
  const r = await login(b, "admin@test.local"); const p = r.p || r;
  const open = async () => { await p.goto(`${BASE}/admin/content/project/${id}`, { waitUntil: "load" }); await p.waitForSelector("[data-experience-gallery]", { timeout: 20000 }); await sleep(300); };
  await open();
  ok((await p.locator(".xeg-row").count()) === 2 && (await p.locator("[data-legacy]").count()) === 1, "legacy: an old-only record shows its two photographs and a read-only explanation");
  ok((await p.locator('[data-legacy-media] input, [data-legacy-media] select').count()) === 0, "legacy: the earlier list has no editing controls (single editing route)");
  await p.locator(".xeg-row").first().locator(".xeg-title").click(); await p.locator(".xeg-row").first().getByRole("button", { name: "Remove", exact: true }).click(); await save(p);
  let d = draft(id); ok((d.gallery || []).length === 1 && (d.media || []).length === 0, "legacy: first edit copies into Photo gallery and clears the old list (no competing sources)", JSON.stringify({ g: (d.gallery || []).length, m: d.media }));
  await open(); ok((await p.locator(".xeg-row").count()) === 1, "legacy: reopen shows one photograph, the removed one does not come back");
  await p.locator(".xeg-row").first().locator(".xeg-title").click(); await p.locator(".xeg-row").first().getByRole("button", { name: "Remove", exact: true }).click(); await save(p);
  d = draft(id); ok((d.gallery || []).length === 0 && (d.media || []).length === 0, "legacy: removing the last photograph leaves both models empty (no resurrection)", JSON.stringify({ g: d.gallery, m: d.media }));
  await open(); ok((await p.locator(".xeg-row").count()) === 0, "legacy: reopen after final removal shows nothing");
  // both populated: gallery wins and the old list is only explained
  sql(`update content_items set draft = draft || jsonb_build_object('media', jsonb_build_array('${media.l3}'), 'gallery', jsonb_build_array(jsonb_build_object('image','${media.l1}'))) where id='${id}'`);
  await open(); ok((await p.locator(".xeg-row").count()) === 1 && /Photo gallery above is what visitors see/.test(await p.locator("[data-legacy]").textContent()), "legacy: with both populated the Photo gallery wins and the old list is explained");
  await p.context().close();
}
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  await run(b, "admin", "project", "ifat"); await run(b, "editor", "project", "dubai-air-show");
  await run(b, "admin", "technology", "ai-assistant"); await run(b, "editor", "technology", "ar-vr");
  await legacy(b);
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
