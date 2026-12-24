// E06: a photograph that WAS public (verified) and is made private through the real Media screen, WITHOUT republishing, after reordering and framing must vanish from EVERYTHING a visitor can receive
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
/** Changes visibility through the real Media screen only (it also moves the stored file). */
async function setVisibility(b, id, want) {
  if (sql(`select visibility from media_assets where id='${id}'`) === want) return;
  const r = await login(b, "admin@test.local"); const p = r.p || r;
  await p.goto(`${BASE}/admin/media/${id}`, { waitUntil: "load" }); await sleep(500);
  await p.getByRole("button", { name: want === "public" ? /^Make public$/ : /^Make private$/ }).click(); await sleep(400);
  const anyway = p.getByRole("button", { name: /Make private anyway/ }); if (want === "private" && await anyway.count()) await anyway.click();
  await p.waitForFunction((w) => new RegExp(w === "public" ? "Public\\." : "Private\\.").test(document.body.innerText), want, { timeout: 20000 }).catch(() => {});
  await p.context().close();
}
async function one(b, type, slug) {
  const tag = `private-projection/${type}`; const id = idOf(type, slug); const H = IDS.l6;
  const stem = (k) => String(sql(`select storage_path from media_assets where id='${IDS[k]}'`)).replace(/\.[a-z0-9]+$/, "");
  const section = type === "project" ? "work" : "technologies";
  const del = ["gallery", "videos", "gallery_order", "gallery_framing", "media", "video_poster", "video_url"].map((k) => ` - '${k}'`).join("");
  const d = { gallery: [{ image: IDS.l2, caption: "Two" }, { image: H, caption: "SECRET-CAPTION" }, { image: IDS.l1 }], video_poster: H,
    videos: [{ uid: "fxp00001", title: "Film", video_url: "https://fixture-media.test/land.mp4", video_poster: H }],
    gallery_order: [{ ref: ref("l6") }, { ref: "film:fxp00001" }, { ref: ref("l1") }, { ref: ref("l2") }],
    gallery_framing: [{ ref: ref("l6"), fit: "fill", fx: 0.1, fy: 0.9, alt: "SECRET-ALT", caption: "SECRET-FRAMING-CAPTION" }, { ref: "film:fxp00001", poster: H, format: "portrait" }, { ref: ref("l1"), fit: "fit" }] };
  sql(`update content_items set draft = (draft${del}) || '${JSON.stringify(d).replace(/'/g, "''")}'::jsonb where id='${id}'`);
  sql(`update content_items set draft = jsonb_set(draft, '{summary}', to_jsonb('Summary ' || md5(random()::text))) where id='${id}'`);
  await setVisibility(b, H, "public");
  const r = await login(b, "admin@test.local"); const p = r.p || r;
  await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await sleep(600);
  ok(await publish(p).catch(() => false), `${tag}: published while the photograph is public (the only publish in this test)`);
  const version = sql(`select version from content_published where item_id='${id}'`);
  const pageUrl = `${BASE}/${section}/${slug}`;
  const fetchAll = async () => { const out = []; for (const x of [pageUrl, `${BASE}/${section}`, `${BASE}/`, `${BASE}/sitemap.xml`]) out.push(await (await fetch(x)).text()); return out.join("\n"); };
  // 1. the photograph is genuinely public BEFORE the change
  const pubHtml = await fetchAll();
  ok(sql(`select visibility from media_assets where id='${H}'`) === "public", `${tag}: the media row is public`);
  ok(pubHtml.includes(H) && pubHtml.includes(stem("l6")), `${tag}: the public page, listing and home carry the photograph (id and file path) while it is public`);
  const mUrl = pubHtml.match(new RegExp("https?://[^\"'\\s\\\\]*" + stem("l6").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^\"'\\s\\\\ ,]*\\.webp"));
  const publicFile = mUrl ? mUrl[0] : "";
  const pf = await fetch(publicFile).catch(() => null); const pubStatus = pf ? pf.status : 0;
  ok(pubStatus === 200, `${tag}: its public file address answers 200 while public`, pubStatus);
  // 2. make it private through the real Media screen, with NO republish
  await p.goto(`${BASE}/admin/media/${H}`, { waitUntil: "load" }); await sleep(500);
  await p.getByRole("button", { name: /^Make private$/ }).click(); await sleep(400);
  const anyway = p.getByRole("button", { name: /Make private anyway/ }); if (await anyway.count()) { ok(true, `${tag}: Media screen warns that records use it, confirmed`); await anyway.click(); }
  await p.waitForFunction(() => /Private\./.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  ok(sql(`select visibility from media_assets where id='${H}'`) === "private", `${tag}: the Media screen made it private`);
  ok(sql(`select version from content_published where item_id='${id}'`) === version, `${tag}: no republish happened (published version unchanged: ${version})`);
  await p.context().close();
  // 3. everything public, immediately
  const html = await fetchAll();
  const hit = (needle) => { const out = new Set(); let i = -1; while ((i = html.indexOf(needle, i + 1)) >= 0) { const w = html.slice(Math.max(0, i - 90), i); const m = w.match(/[\\"]*([A-Za-z]+)[\\"]*:[\\"\[{]*[^:]*$/); out.add(m ? m[1] : w.slice(-30)); } return out.size ? "in fields: " + [...out].join(", ") : null; };
  ok(!html.includes(H), `${tag}: the private id appears nowhere in page, listing, home or sitemap (page data, cached content)`, hit(H));
  ok(!html.includes(stem("l6")), `${tag}: nor its file path`, hit(stem("l6")));
  for (const s of ["SECRET-CAPTION", "SECRET-ALT", "SECRET-FRAMING-CAPTION"]) ok(!html.includes(s), `${tag}: its caption/alt metadata (${s}) is not public`, hit(s));
  const detail = await (await fetch(pageUrl)).text();
  const metas = [...detail.matchAll(/<meta[^>]+(?:og:image|twitter:image)[^>]*>/g)].map((m) => m[0]).concat([...detail.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]));
  ok(!metas.some((m) => m.includes(H) || m.includes(stem("l6"))), `${tag}: share-image meta and JSON-LD do not mention it (${metas.length} checked)`);
  ok(detail.includes(IDS.l1) && detail.includes(IDS.l2), `${tag}: the still-public photographs are intact`);
  ok(detail.includes("fxp00001") || detail.includes("fixture-media.test"), `${tag}: the film is still there`);
  // the file itself is no longer served
  const af = await fetch(publicFile).catch(() => null); const afterStatus = af ? af.status : 0;
  ok(afterStatus !== 200, `${tag}: the old public file address no longer serves it (was ${pubStatus}, now ${afterStatus})`, afterStatus);
  // visitor browser: viewer, network
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await routeFixtureMedia(ctx); const v = await ctx.newPage(); const net = []; v.on("request", (q) => net.push(q.url()));
  await v.goto(pageUrl, { waitUntil: "load" }); await sleep(900);
  const n = await v.locator(".xg-tile, .xg-pane").count(); ok(n >= (type === "project" ? 2 : 1), `${tag}: gallery renders (${n} items)`);
  await v.locator(".xg-tile, .xg-pane").first().click(); await v.waitForSelector("dialog.xg-th[open]"); await sleep(600);
  await v.goto(`${BASE}/${section}`, { waitUntil: "load" }); await sleep(1200);
  ok(!net.some((u) => u.includes(stem("l6")) || u.includes(H)), `${tag}: the visitor's network (page, viewer, listing) never requests the private file`, net.filter((u) => u.includes(stem("l6"))).slice(0, 2));
  await ctx.close();
  await setVisibility(b, H, "public"); // put it back through the same Media screen, so the stored file moves back too
}
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  try { await one(b, "project", "ifat"); await one(b, "technology", "ai-assistant"); } catch (e) { fails++; console.log("FAIL threw: " + String(e.message).split("\n")[0]); await setVisibility(b, IDS.l6, "public").catch(() => {}); }
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})();
