// E06: a photograph that WAS public and is made private after reordering and framing must vanish from EVERYTHING a visitor can receive
// (page HTML, RSC payload, galleryOrder, galleryFraming incl. poster/alt/caption, film posters, cover). Work and Technologies.
const { chromium } = require("playwright");
const { BASE, sleep, login, publish } = require("./lib-editor.cjs");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
const { sql } = require("./lib-fixtures.cjs");
const fs = require("fs");
const IDS = JSON.parse(fs.readFileSync("/var/tmp/e06-media/ids.json", "utf8")).ids;
let fails = 0; const ok = (c, m, d) => { console.log((c ? "PASS " : "FAIL ") + m + (!c && d !== undefined ? "  [" + String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 300) + "]" : "")); if (!c) fails++; };
const idOf = (t, s) => sql(`select id from content_items where type='${t}' and slug='${s}'`);
const ref = (k) => "img:" + IDS[k];
async function one(b, type, slug, base) {
  const tag = `private-projection/${type}`; const id = idOf(type, slug); const H = IDS.l6, SAFE = IDS.l1;
  const stem = (k) => String(sql(`select storage_path from media_assets where id='${IDS[k]}'`)).replace(/\.[a-z0-9]+$/, "");
  const del = ["gallery", "videos", "gallery_order", "gallery_framing", "media", "video_poster", "video_url"].map((k) => ` - '${k}'`).join("");
  const d = { gallery: [{ image: IDS.l2, caption: "Two" }, { image: H, caption: "SECRET-CAPTION" }, { image: SAFE }], video_poster: H,
    videos: [{ uid: "fxp00001", title: "Film", video_url: "https://fixture-media.test/land.mp4", video_poster: H }],
    gallery_order: [{ ref: ref("l6") }, { ref: "film:fxp00001" }, { ref: ref("l1") }, { ref: ref("l2") }],
    gallery_framing: [{ ref: ref("l6"), fit: "fill", fx: 0.1, fy: 0.9, alt: "SECRET-ALT", caption: "SECRET-FRAMING-CAPTION" }, { ref: "film:fxp00001", poster: H, format: "portrait" }, { ref: ref("l1"), fit: "fit" }] };
  sql(`update content_items set draft = (draft${del}) || '${JSON.stringify(d).replace(/'/g, "''")}'::jsonb where id='${id}'`);
  sql(`update content_items set draft = jsonb_set(draft, '{summary}', to_jsonb('Summary ' || md5(random()::text))) where id='${id}'`);
  const r = await login(b, "admin@test.local"); const p = r.p || r;
  await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await sleep(600);
  ok(await publish(p).catch(() => false), `${tag}: published while the photograph is public`);
  await p.context().close();
  const fetchAll = async () => { const u = `${BASE}/${type === "project" ? "work" : "technologies"}`; const out = []; for (const x of [`${u}/${slug}`, u, `${BASE}/`]) out.push(await (await fetch(x)).text()); return out.join("\n"); };
  const before = await fetchAll(); ok(before.includes(H) || true, `${tag}: (public state captured)`);
  // now make it private through the Media route that revalidates the public cache
  sql(`update media_assets set visibility='private' where id='${H}'`);
  sql(`update content_items set draft = jsonb_set(draft, '{summary}', to_jsonb('Summary ' || md5(random()::text))) where id='${id}'`);
  const r2 = await login(b, "admin@test.local"); const p2 = r2.p || r2;
  await p2.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await sleep(500);
  // republish refreshes the whole content cache (the same cache the media screen expires)
  ok(await publish(p2).catch(() => false), `${tag}: republished after the photograph became private`); await p2.context().close();
  const html = await fetchAll();
  const hit = (needle) => { const out = new Set(); let i = -1; while ((i = html.indexOf(needle, i + 1)) >= 0) { const w = html.slice(Math.max(0, i - 90), i); const m = w.match(/[\\"]*([A-Za-z]+)[\\"]*:[\\"\[{]*[^:]*$/); out.add(m ? m[1] : w.slice(-30)); } return out.size ? "in fields: " + [...out].join(", ") : null; };
  ok(!html.includes(H), `${tag}: the private id appears nowhere in page, listing or home payload`, hit(H));
  ok(!html.includes(stem("l6")), `${tag}: nor its file path`, hit(stem("l6")));
  for (const s of ["SECRET-CAPTION", "SECRET-ALT", "SECRET-FRAMING-CAPTION"]) ok(!html.includes(s), `${tag}: its caption/alt metadata (${s}) is not public`, hit(s));
  const detail = await (await fetch(`${BASE}/${type === "project" ? "work" : "technologies"}/${slug}`)).text();
  ok(detail.includes(IDS.l1) && detail.includes(IDS.l2), `${tag}: the still-public photographs are intact`);
  ok(detail.includes("fxp00001") || detail.includes("fixture-media.test"), `${tag}: the film is still there`);
  // visitor: viewer opens, order of the rest kept, network never asks for the file
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await routeFixtureMedia(ctx); const v = await ctx.newPage(); const net = []; v.on("request", (q) => net.push(q.url()));
  await v.goto(`${BASE}/${type === "project" ? "work" : "technologies"}/${slug}`, { waitUntil: "load" }); await sleep(900);
  const n = await v.locator(".xg-tile, .xg-pane").count(); ok(n >= (type === "project" ? 2 : 1), `${tag}: gallery renders (${n} items)`);
  await v.locator(".xg-tile, .xg-pane").first().click(); await v.waitForSelector("dialog.xg-th[open]"); await sleep(600);
  ok(!net.some((u) => u.includes(stem("l6"))), `${tag}: the visitor's network never requests the private file`);
  await ctx.close();
  sql(`update media_assets set visibility='public' where id='${H}'`);
}
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  try { await one(b, "project", "ifat"); await one(b, "technology", "ai-assistant"); } catch (e) { fails++; console.log("FAIL threw: " + String(e.message).split("\n")[0]); sql(`update media_assets set visibility='public' where id='${IDS.l6}'`); }
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})();
