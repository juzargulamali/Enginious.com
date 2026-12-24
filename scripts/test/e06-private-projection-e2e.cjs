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
/** Fetches one URL (redirects followed, 15 s limit). Never throws: a network error or timeout comes back as status 0 with the reason. */
async function get(url) {
  try { const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) }); return { status: r.status, text: r.headers.get("content-type")?.startsWith("image/") ? "" : await r.text(), url: r.url }; }
  catch (e) { return { status: 0, text: "", error: String(e && e.name || e) }; }
}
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
  // each page is fetched and checked on its own: HTTP 200 and the page's own expected content come first, privacy is evaluated only on a page that really loaded
  const PAGES = [
    { name: "detail page", url: pageUrl, expect: (h) => h.includes("<html") && h.includes(slug) },
    { name: "listing", url: `${BASE}/${section}`, expect: (h) => h.includes("<html") && h.includes(`/${section}/${slug}`) },
    { name: "home", url: `${BASE}/`, expect: (h) => h.includes("<html") },
    { name: "sitemap", url: `${BASE}/sitemap.xml`, expect: (h) => h.includes("<urlset") }, // indexing is closed on this stand-in, so the sitemap is a valid but empty urlset: it can only be checked for not leaking
  ];
  const loadPages = async (phase) => {
    const out = {};
    for (const pg of PAGES) {
      const r = await get(pg.url); const loaded = r.status === 200 && pg.expect(r.text);
      ok(r.status === 200, `${tag}: ${phase}: ${pg.name} answers HTTP 200`, r.error || r.status);
      ok(loaded, `${tag}: ${phase}: ${pg.name} has its expected content`, r.text.slice(0, 120));
      out[pg.name] = { ...r, loaded };
    }
    return out;
  };
  // 1. the photograph is genuinely public BEFORE the change
  const before = await loadPages("before");
  ok(sql(`select visibility from media_assets where id='${H}'`) === "public", `${tag}: the media row is public`);
  // the detail page and the listing are where the photograph is shown: each must carry it on its own; home and sitemap are recorded, not combined
  for (const name of ["detail page", "listing"]) ok(before[name].loaded && before[name].text.includes(H) && before[name].text.includes(stem("l6")), `${tag}: before: the ${name} carries the photograph (id and file path) while it is public`);
  for (const name of ["home", "sitemap"]) console.log(`INFO ${tag}: before: ${name} carries the photograph id: ${before[name].text.includes(H)}`);
  const pubHtml = before["detail page"].text + "\n" + before.listing.text + "\n" + before.home.text;
  const mUrl = pubHtml.match(new RegExp("https?://[^\"'\\s\\\\]*" + stem("l6").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^\"'\\s\\\\ ,]*\\.webp"));
  const publicFile = mUrl ? mUrl[0] : "";
  ok(!!publicFile, `${tag}: a public file address was found in the page`, publicFile);
  const pf = await get(publicFile); const pubStatus = pf.status;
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
  const after = await loadPages("after");
  for (const pg of PAGES) {
    const r = after[pg.name]; if (!r.loaded) { ok(false, `${tag}: after: ${pg.name} could not be checked because it did not load`); continue; }
    ok(!r.text.includes(H), `${tag}: after: the private id is not in the ${pg.name}`, r.text.includes(H) ? "found" : undefined);
    ok(!r.text.includes(stem("l6")), `${tag}: after: its file path is not in the ${pg.name}`);
    for (const x of ["SECRET-CAPTION", "SECRET-ALT", "SECRET-FRAMING-CAPTION"]) ok(!r.text.includes(x), `${tag}: after: its caption/alt metadata (${x}) is not in the ${pg.name}`);
  }
  const detail = after["detail page"].text;
  const metas = [...detail.matchAll(/<meta[^>]+(?:og:image|twitter:image)[^>]*>/g)].map((m) => m[0]).concat([...detail.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]));
  ok(!metas.some((m) => m.includes(H) || m.includes(stem("l6"))), `${tag}: share-image meta and JSON-LD do not mention it (${metas.length} checked)`);
  ok(detail.includes(IDS.l1) && detail.includes(IDS.l2), `${tag}: the still-public photographs are intact`);
  ok(detail.includes("fxp00001") || detail.includes("fixture-media.test"), `${tag}: the film is still there`);
  // the file itself is no longer served
  const af = await get(publicFile); const afterStatus = af.status;
  ok(afterStatus === 403 || afterStatus === 404, `${tag}: the former public file address answers an explicit 403 or 404 after redirects (was ${pubStatus}, now ${afterStatus}; network failures, timeouts and 5xx fail)`, af.error || `${afterStatus} ${af.url}`);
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
