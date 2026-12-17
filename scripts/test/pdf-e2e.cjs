// Company profile PDF (S12), end to end against the LOCAL stand-ins with labelled FIXTURE PDFs (never a real company profile):
//   the stable address /company-profile.pdf and the one historical address serve the PUBLISHED profile directly, a draft
//   replacement changes nothing until it is published, the files delivered are compared by SHA-256, and a missing profile,
//   a storage failure and an unreadable CMS each get an honest answer.
//   Run: REUSE_BUILD=1 bash scripts/test/e2e.sh pdf-e2e      [OUT=dir writes pdf-evidence.md]
const { chromium } = require("playwright");
const crypto = require("crypto"), fs = require("fs"), cp = require("child_process");
const R = __dirname + "/";
const { reviewAndPublish } = require(R + "lib-adopt.cjs");
const BASE = process.env.BASE || "http://localhost:3300", MOCK = "http://127.0.0.1:54321", OUT = process.env.OUT;
const STABLE = "/company-profile.pdf", OLD = "/wp-content/uploads/2023/12/Company-profile_web.pdf";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ev = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const sql = (q) => cp.execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const sh = (cmd) => cp.execSync(cmd, { cwd: R + "../..", stdio: "ignore", shell: "/bin/bash" });

// A small valid one-page PDF that says what it is, padded with PDF comment lines to the wanted size.
const fixturePdf = (label, bytes) => {
  const text = `FIXTURE company profile ${label} - test file, not a real document`;
  const stream = `BT /F1 18 Tf 60 720 Td (${text}) Tj ET`;
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let body = "%PDF-1.4\n"; const pad = `% FIXTURE-PROFILE-${label} padding line, no content\n`;
  while (body.length < bytes - 900) body += pad;
  const offs = []; objs.forEach((o, i) => { offs.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length; body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
};
const get = async (path, init = {}) => { let r, buf; for (let i = 0; ; i++) { try { r = await fetch(BASE + path, { redirect: "manual", ...init }); buf = Buffer.from(await r.arrayBuffer()); break; } catch (e) { if (i >= 3 || !/fetch failed|other side closed|ECONNRESET/.test(String(e) + String(e.cause))) throw e; await sleep(600); } } // a pooled connection to a server restarted a moment ago may be stale: the same request is repeated
   return { status: r.status, h: Object.fromEntries(r.headers), buf, location: r.headers.get("location") }; };
const record = (title, path, r, extra = "") => ev.push(`| ${title} | \`${path}\` | ${r.status} | ${r.h["content-type"] || ""} | ${r.h["content-disposition"] || ""} | ${r.buf.length} | ${r.status === 200 && /pdf/.test(r.h["content-type"] || "") ? sha(r.buf).slice(0, 16) + "…" : ""} | ${r.location ? "Location " + r.location : "no redirect"}${extra ? "; " + extra : ""} |`);

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin\/?$/);
  const upload = async (file, alt) => {
    await p.goto(BASE + "/admin/media", { waitUntil: "load" });
    await p.selectOption("#up-kind", "document"); await p.selectOption("#up-status", "real"); await p.selectOption("#up-vis", "public"); await p.fill("#up-alt", alt);
    await p.locator("#up-file").setInputFiles(file); await p.getByRole("button", { name: "Upload", exact: true }).click();
    await Promise.race([p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 60000 }), p.locator(".adm-alert-error").first().waitFor({ timeout: 60000 })]).catch(() => {});
    await sleep(600); return p.url().split("/").pop();
  };
  const openSettings = async () => { await p.goto(BASE + "/admin/content/setting", { waitUntil: "load" }); await p.locator("table.adm-table a.t", { hasText: "Site settings" }).first().click(); await p.waitForSelector("#ed-title"); };
  const choose = async (name) => { await p.locator('[data-field="company_profile"]').getByRole("button", { name: /^(Choose|Change) / }).click(); await p.getByRole("dialog").getByRole("button", { name }).click(); };
  const publish = async () => { await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 20000 }); await sleep(900); };
  const footerHref = async () => { const html = await (await fetch(BASE + "/")).text(); const m = /<a[^>]*href="([^"]*)"[^>]*>Company profile \(PDF\)<\/a>/.exec(html); return { href: m ? m[1] : null, html }; };

  // ---- Site settings exist and are published, with NO profile chosen
  await p.goto(BASE + "/admin/content/setting", { waitUntil: "load" });
  p.once("dialog", (d) => d.accept()); await p.getByRole("button", { name: "Import starter content as drafts" }).click(); await p.waitForSelector("table.adm-table");
  await reviewAndPublish(p, BASE, "setting"); await sleep(900);

  console.log("== no profile published");
  for (const [title, path] of [["stable address", STABLE], ["historical address", OLD]]) {
    const r = await get(path); record("No profile published: " + title, path, r);
    ok(`${title}: an honest 404 in plain text, not a redirect and not an HTML page`, r.status === 404 && /^text\/plain/.test(r.h["content-type"]) && !r.location && !/<html/i.test(r.buf.toString()) && /not available/.test(r.buf.toString()), `${r.status} ${r.h["content-type"]}`);
    ok(`${title}: the 404 is not cached and not indexable`, r.h["cache-control"] === "no-store" && /noindex/.test(r.h["x-robots-tag"] || ""));
    const h = await get(path, { method: "HEAD" }); ok(`${title}: HEAD answers 404 too`, h.status === 404 && h.buf.length === 0);
  }
  ok("the website offers no company profile link while none is published", (await footerHref()).href === null);

  // ---- A: upload, choose, publish
  console.log("== profile A published");
  const A = fixturePdf("A", 48 * 1024), Bf = fixturePdf("B", 6 * 1024 * 1024);
  const idA = await upload({ name: "fixture-profile-a.pdf", mimeType: "application/pdf", buffer: A }, "FIXTURE company profile A");
  const pathA = sql(`select storage_path from media_assets where id = '${idA}'`);
  ok("PDF A is stored as a public document", sql(`select kind || '|' || visibility || '|' || published from media_assets where id = '${idA}'`) === "document|public|true" && !!pathA);
  await openSettings(); await choose(/FIXTURE company profile A/); await publish();
  const a1 = await get(STABLE), a2 = await get(OLD); record("A published: stable address", STABLE, a1); record("A published: historical address", OLD, a2);
  ok("A: the stable address serves the file directly (200, application/pdf, no redirect)", a1.status === 200 && a1.h["content-type"] === "application/pdf" && !a1.location);
  ok("A: the bytes are exactly the uploaded file (SHA-256)", sha(a1.buf) === sha(A), `${sha(a1.buf)} vs ${sha(A)}`);
  ok("A: the historical address serves the same file directly, with no redirect at all", a2.status === 200 && !a2.location && sha(a2.buf) === sha(A) && a2.h["content-type"] === "application/pdf");
  ok("A: opens in the browser under a stable file name", a1.h["content-disposition"] === 'inline; filename="Enginious-Company-Profile.pdf"' && a2.h["content-disposition"] === a1.h["content-disposition"], a1.h["content-disposition"]);
  ok("A: ?download=1 asks the browser to save it", (await get(STABLE + "?download=1")).h["content-disposition"] === 'attachment; filename="Enginious-Company-Profile.pdf"');
  ok("A: Content-Length is the file size; nosniff is set", +a1.h["content-length"] === A.length && a1.h["x-content-type-options"] === "nosniff");
  ok("A: always revalidated, never cached blindly", a1.h["cache-control"] === "public, max-age=0, must-revalidate" && /^"cp-/.test(a1.h.etag || ""), a1.h["cache-control"] + " " + a1.h.etag);
  ok("A: pre-launch, the PDF carries the noindex header like every page", /noindex/.test(a1.h["x-robots-tag"] || "") && /noindex/.test(a2.h["x-robots-tag"] || ""));
  ok("A: no storage address, signed address or key appears in any response header", ![a1, a2].some((r) => /storage\/v1|token=|supabase|127\.0\.0\.1:54321|docs\//i.test(JSON.stringify(r.h))), JSON.stringify(a1.h));
  const hd = await get(STABLE, { method: "HEAD" }); record("A published: HEAD stable address", STABLE, hd);
  ok("A: HEAD gives the headers and the full size, with no body", hd.status === 200 && hd.buf.length === 0 && +hd.h["content-length"] === A.length && hd.h["content-type"] === "application/pdf" && hd.h.etag === a1.h.etag, JSON.stringify(hd.h));
  const hd2 = await get(OLD, { method: "HEAD" }); ok("A: HEAD on the historical address is the same", hd2.status === 200 && +hd2.h["content-length"] === A.length);
  const rg = await get(STABLE, { headers: { Range: "bytes=100-299" } }); record("A published: Range bytes=100-299", STABLE, rg, rg.h["content-range"] || "");
  ok("A: a byte range is answered with 206 and exactly those bytes", rg.status === 206 && rg.h["content-range"] === `bytes 100-299/${A.length}` && rg.buf.equals(A.subarray(100, 300)), `${rg.status} ${rg.h["content-range"]}`);
  const rg2 = await get(OLD, { headers: { Range: `bytes=${A.length + 10}-` } }); ok("A: an impossible range is refused with 416", rg2.status === 416, String(rg2.status));
  const nm = await get(STABLE, { headers: { "If-None-Match": a1.h.etag } }); ok("A: an unchanged file revalidates with 304 and no body", nm.status === 304 && nm.buf.length === 0, String(nm.status));
  const post = await get(STABLE, { method: "POST" }); ok("A: POST is refused (405)", post.status === 405, String(post.status));
  const f1 = await footerHref();
  ok("A: the website link is the stable address, and the page never shows a storage path for the profile", f1.href === STABLE && !f1.html.includes(pathA) && !/documents\/docs\//.test(f1.html), String(f1.href));
  const sl = await get(OLD + "/"); ok("A: the historical address typed with a trailing slash takes one step to the file address", sl.status === 308 && sl.location && new URL(sl.location, BASE).pathname === OLD, `${sl.status} ${sl.location}`);

  // ---- narrow scope: only the exact historical address
  console.log("== scope");
  for (const path of ["/wp-content/uploads/2023/12/Other-file.pdf", "/wp-content/uploads/2024/01/Company-profile_web.pdf", "/wp-content/uploads/2023/12/Company-profile_web.pdf.html", "/Company-profile_web.pdf", "/company-profile"]) {
    const r = await get(path); ok(`${path} is an ordinary 404 (no PDF, no redirect to the profile or the homepage)`, r.status === 404 && !r.location && r.h["content-type"] !== "application/pdf", `${r.status} ${r.location || ""}`);
  }
  { const r1 = await get("/wp-content/uploads/2023/12/"); const r2 = await get("/wp-content/uploads/2023/12");
    ok("/wp-content/uploads/2023/12/ (a folder address) takes the site's one slash step to the slash-less address, which is an ordinary 404: never the profile, never the homepage", r1.status === 308 && new URL(r1.location, BASE).pathname === "/wp-content/uploads/2023/12" && r2.status === 404 && !r2.location && r2.h["content-type"] !== "application/pdf", `${r1.status} ${r1.location} then ${r2.status}`); }
  const img = sql("select count(*) from media_assets where kind <> 'document'");
  const fav = await get("/favicon.ico"); ok("unrelated files are unaffected (favicon served as before)", fav.status === 200 && /image/.test(fav.h["content-type"]), fav.h["content-type"] + " media rows " + img);
  const direct = await fetch(`${MOCK}/storage/v1/object/public/documents/${pathA}`); ok("the public document itself is still served by storage exactly as before", direct.status === 200 && sha(Buffer.from(await direct.arrayBuffer())) === sha(A));

  // ---- B: uploaded and chosen in a DRAFT only
  console.log("== profile B in draft only");
  const idB = await upload({ name: "fixture-profile-b.pdf", mimeType: "application/pdf", buffer: Bf }, "FIXTURE company profile B");
  ok("PDF B (6 MB) is stored as a public document", sql(`select kind || '|' || visibility from media_assets where id = '${idB}'`) === "document|public", idB);
  await openSettings(); await choose(/FIXTURE company profile B/); await p.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1500);
  ok("the draft names B while the published record still names A", sql("select draft->>'company_profile' from content_items where type='setting'") === idB && sql("select data->>'company_profile' from content_published where type='setting'") === idA);
  const d1 = await get(STABLE), d2 = await get(OLD); record("B saved as draft only: stable address", STABLE, d1); record("B saved as draft only: historical address", OLD, d2);
  ok("draft B does NOT replace A: both addresses still deliver A (SHA-256)", sha(d1.buf) === sha(A) && sha(d2.buf) === sha(A) && d1.h.etag === a1.h.etag);

  // ---- B published
  console.log("== profile B published");
  await openSettings(); await publish();
  const b1 = await get(STABLE), b2 = await get(OLD); record("B published: stable address", STABLE, b1); record("B published: historical address", OLD, b2);
  ok("publishing B replaces A at the stable address straight away (SHA-256)", b1.status === 200 && sha(b1.buf) === sha(Bf), sha(b1.buf).slice(0, 12));
  ok("...and at the historical address, still with no redirect", b2.status === 200 && !b2.location && sha(b2.buf) === sha(Bf));
  ok("B: the whole 6 MB file arrives (streamed, full length)", b1.buf.length === Bf.length && +b1.h["content-length"] === Bf.length, String(b1.buf.length));
  ok("B: the validator changed, so a browser holding A fetches B", b1.h.etag !== a1.h.etag && (await get(STABLE, { headers: { "If-None-Match": a1.h.etag } })).status === 200);
  const mid = 3 * 1024 * 1024; const rb = await get(OLD, { headers: { Range: `bytes=${mid}-${mid + 65535}` } });
  ok("B: a range from the middle of the large file is exact", rb.status === 206 && rb.buf.equals(Bf.subarray(mid, mid + 65536)) && rb.h["content-range"] === `bytes ${mid}-${mid + 65535}/${Bf.length}`, `${rb.status} ${rb.h["content-range"]}`);
  const tail = await get(STABLE, { headers: { Range: "bytes=-1024" } }); ok("B: a suffix range (last 1024 bytes) is exact", tail.status === 206 && tail.buf.equals(Bf.subarray(Bf.length - 1024)));
  const f2 = await footerHref(); const viaSite = await get(f2.href || "/nope");
  ok("the website link delivers B as well (same single source)", f2.href === STABLE && sha(viaSite.buf) === sha(Bf));
  await p.goto(BASE + "/", { waitUntil: "load" }); const link = p.locator('footer a:has-text("Company profile (PDF)")');
  ok("the footer link is present on the page a visitor sees", (await link.count()) === 1 && (await link.getAttribute("href")) === STABLE);

  // ---- files that must never be public
  console.log("== private and unpublished files");
  const restart = () => { sh("bash scripts/test/restart-app.sh"); };
  const setPublished = (id) => sql(`update content_published set data = jsonb_set(data, '{company_profile}', '"${id}"') where type='setting'`);
  const mediaPage = async () => { await p.goto(BASE + "/admin/media/" + idB, { waitUntil: "load" }); await p.waitForSelector("#m-alt"); };
  // a media edit saved in the CMS expires the public content cache, exactly as a real change does; the pages then show the new state
  const settle = async (check, ms = 12000) => { const t0 = Date.now(); for (;;) { if (await check()) return true; if (Date.now() - t0 > ms) return false; await sleep(500); } };
  // Private: done with the CMS's own action (Media > the file > Make private), which also moves the file out of the public bucket.
  await mediaPage(); await p.getByRole("button", { name: "Make private", exact: true }).click(); await sleep(500);
  if (await p.getByRole("button", { name: "Make private anyway" }).count()) await p.getByRole("button", { name: "Make private anyway" }).click();
  await p.waitForFunction(() => /Make public/.test(document.body.innerText), null, { timeout: 15000 }); await sleep(800);
  ok("(the file is now private in the CMS)", sql(`select visibility from media_assets where id = '${idB}'`) === "private");
  const gonePrivate = await settle(async () => (await get(STABLE)).status === 404 && (await get(OLD)).status === 404 && (await footerHref()).href === null);
  const pv = await get(STABLE); record("Published record names a PRIVATE file", STABLE, pv); record("Published record names a PRIVATE file", OLD, await get(OLD));
  ok("a file made private is never served, even when the published record names it: both addresses answer 404 and the website link disappears", gonePrivate && pv.status === 404 && !pv.location, String(pv.status));
  await mediaPage(); await p.getByRole("button", { name: "Make public", exact: true }).click(); await p.waitForFunction(() => /Make private/.test(document.body.innerText), null, { timeout: 15000 }); await sleep(800);
  ok("made public again: the same file is served again at both addresses and the link returns", await settle(async () => sha((await get(STABLE)).buf) === sha(Bf) && sha((await get(OLD)).buf) === sha(Bf) && (await footerHref()).href === STABLE));
  // Unpublished: the CMS has no button for this state, so the row is changed in the database; a media save then expires the cache like any CMS change.
  sql(`update media_assets set published = false where id = '${idB}'`);
  await mediaPage(); await p.fill("#m-title", "FIXTURE cache refresh " + Date.now()); await p.getByRole("button", { name: /^Save/ }).first().click(); await sleep(1200);
  const goneUnpub = await settle(async () => (await get(STABLE)).status === 404 && (await get(OLD)).status === 404 && (await footerHref()).href === null);
  const up = await get(STABLE); record("Published record names an UNPUBLISHED media file", STABLE, up);
  ok("a media file that is not published is never served (404 at both addresses) and the website link disappears", goneUnpub && up.status === 404 && !up.location, String(up.status));
  sql(`update media_assets set published = true where id = '${idB}'`); setPublished("no-such-media-id"); restart();
  ok("a published record naming a file that does not exist: 404 at both addresses", (await get(STABLE)).status === 404 && (await get(OLD)).status === 404);
  setPublished(idB); restart();
  ok("back to the published profile B", sha((await get(STABLE)).buf) === sha(Bf));

  // ---- failures
  console.log("== failures");
  const store = (process.env.MOCK_STORAGE_DIR || "/var/tmp/pgtest/storage") + "/documents/" + sql(`select storage_path from media_assets where id = '${idB}'`);
  ok("(the stand-in keeps the stored file where expected)", fs.existsSync(store), store);
  fs.renameSync(store, store + ".moved");
  const gone = await get(STABLE); record("File missing from storage", STABLE, gone);
  ok("the file is missing from storage: 404 in plain text, not a broken or fake PDF", gone.status === 404 && /^text\/plain/.test(gone.h["content-type"]) && (await get(OLD)).status === 404);
  fs.renameSync(store + ".moved", store);
  const keys = await (await fetch(MOCK + "/__mock/keys")).json();
  sh("fuser -k 54321/tcp || true"); await sleep(700);
  const out1 = await get(STABLE); record("Storage and CMS stopped (content still cached)", STABLE, out1, "Retry-After " + (out1.h["retry-after"] || ""));
  ok("storage cannot be reached: 503 with Retry-After, plain text, not cached", out1.status === 503 && out1.h["retry-after"] === "120" && /^text\/plain/.test(out1.h["content-type"]) && out1.h["cache-control"] === "no-store" && !out1.location, `${out1.status}`);
  // cold start with nothing cached and the stand-in still stopped (the keys were read before it was stopped)
  sh("fuser -k 3300/tcp || true; sleep 0.5; rm -rf .next/cache/fetch-cache");
  cp.spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", "3300"], { cwd: R + "../..", detached: true, stdio: "ignore", env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: keys.anon, SUPABASE_SERVICE_ROLE_KEY: keys.service, RATE_LIMIT_SALT: "test-salt", REDIRECT_MAP_TTL_MS: "1000" } }).unref();
  for (let i = 0; i < 40; i++) { await sleep(500); if (await fetch(BASE + "/privacy").then((r) => r.ok, () => false)) break; }
  const out2 = await get(OLD); record("CMS cannot be read at all (cold start, nothing cached)", OLD, out2, "Retry-After " + (out2.h["retry-after"] || ""));
  ok("the CMS cannot be read: 503 with Retry-After at the historical address too (never a 404 that says 'removed', never the homepage)", out2.status === 503 && out2.h["retry-after"] === "120" && !out2.location, `${out2.status}`);
  ok("...while the pages themselves keep working", (await get("/company")).status === 200);
  sh("bash scripts/test/start-mock.sh"); restart();
  ok("after recovery the published profile is served again", sha((await get(STABLE)).buf) === sha(Bf));

  // ---- removal
  console.log("== removal");
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); if (await p.locator("#email").count()) { await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin\/?$/); }
  await openSettings(); await p.locator('[data-field="company_profile"]').getByRole("button", { name: "Clear", exact: true }).click(); await publish();
  const rm1 = await get(STABLE), rm2 = await get(OLD); record("Profile removed and published", STABLE, rm1); record("Profile removed and published", OLD, rm2);
  ok("removing the profile and publishing: both addresses answer 404 and the website link disappears", rm1.status === 404 && rm2.status === 404 && !rm1.location && !rm2.location && (await footerHref()).href === null);

  await b.close();
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(OUT + "/pdf-evidence.md", ["# Company profile PDF: local evidence (FIXTURE files only)", "", `Fixture A: ${A.length} bytes, SHA-256 \`${sha(A)}\``, `Fixture B: ${Bf.length} bytes, SHA-256 \`${sha(Bf)}\``, "", "The SHA column shows the first 16 characters of the SHA-256 of the bytes actually delivered.", "", "| Situation | Address | Status | Content-Type | Content-Disposition | Bytes | SHA-256 | Redirect |", "|---|---|---|---|---|---|---|---|", ...ev, "", `Result: ${pass} passed, ${fail} failed.`].join("\n") + "\n"); }
  console.log(`\npdf-e2e: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
