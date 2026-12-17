// Redirect and routing matrix, on the LOCAL stand-in only (never a hosted project). It loads LABELLED FIXTURE rules into the local
// test database (the provisional rows of docs/url-migration.md plus edge cases), requests every address with and without a trailing
// slash, follows the answers by hand and records every hop. Nothing here is an approved mapping and nothing is loaded anywhere else.
//   NODE_PATH=$(npm root -g) node scripts/test/redirect-matrix.cjs
// Env: BASE (default http://localhost:3300), OUT (folder for matrix.md / matrix.csv / matrix.json), LABEL (before|after),
//      MODE=closed|open (open = a simulated-launch build: canonical and sitemap are checked too; ORIGIN = its public origin),
//      OUTAGE=1 (the caller has stopped the local database stand-in: no rule can be read, pages and slash handling must still work),
//      SKIP_FIXTURES=1 (rules already loaded).
const fs = require("fs"), path = require("path");
const { execFileSync } = require("child_process");
const BASE = process.env.BASE || "http://localhost:3300";
const OUT = process.env.OUT || "/tmp/redirect-matrix"; const LABEL = process.env.LABEL || "after";
const MODE = process.env.MODE || "closed"; const ORIGIN = process.env.ORIGIN || "https://www.example.org"; const OUTAGE = process.env.OUTAGE === "1";
fs.mkdirSync(OUT, { recursive: true });
const psql = (q) => execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q], { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const refused = (q) => { try { psql(q); return false; } catch { return true; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, detail = "") => { if (c) pass++; else { fail++; failures.push(name + (detail ? " :: " + detail : "")); } console.log(`  ${c ? "PASS" : "FAIL"} ${name}${!c && detail ? "  -> " + detail : ""}`); };

// ---- the 26 register rows (docs/url-migration.md). dest = the PROVISIONAL candidate; null = no destination proposed.
const REGISTER = [
  ["/", "/", "existing equivalent page"], ["/contact-us/", "/contact", "redirect required"], ["/new/contact/", "/contact", "redirect required"], ["/projects/", "/work", "redirect required"],
  ["/new/projects/", "/work", "redirect required"], ["/about-us/", "/company", "redirect required"], ["/new/about-us/", "/company", "redirect required"], ["/services/", "/solutions", "owner decision required"],
  ["/new/technology/", "/technologies", "redirect required"], ["/wp-content/uploads/2023/12/Company-profile_web.pdf", "(served in place)", "PDF or special file"],
  ["/contact/", "/contact", "existing equivalent page"], ["/blog/", "/insights", "redirect required"], ["/products/", "/technologies", "redirect required"],
  ["/products/ar-vr-metaverse/", "/technologies", "owner decision required"], ["/products/audio-visual-tech/", "/technologies", "owner decision required"], ["/products/holograms/", "/technologies", "owner decision required"],
  ["/products/interactive-games/", "/technologies", "owner decision required"], ["/products/interactives/", "/technologies", "owner decision required"], ["/products/kinetic-art/", "/technologies", "owner decision required"],
  ["/products/robotics/", "/technologies", "owner decision required"],
  ["/revolutionising-the-future-of-payments-enginious-partners-with-j-p-morgan-at-iaa-mobility-2023/", null, "owner decision required"],
  ["/the-future-of-events-virtual-reality-revolutionizing-the-event-experience/", null, "owner decision required"],
  ["/category/uncategorized/", null, "no appropriate equivalent"], ["/home-cloned-2370/", null, "no appropriate equivalent"], ["/lorem-ipsum-dolor-sit-amet-2/", null, "no appropriate equivalent"], ["/lorem-ipsum-dolor-sit-amet-3/", null, "no appropriate equivalent"],
];
const PDF_OLD = "/wp-content/uploads/2023/12/Company-profile_web.pdf";
const noSlash = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

function loadFixtures() {
  psql("delete from public.redirects where note like 'FIXTURE%'");
  const ins = (src, target, status = 301, enabled = true) => psql(`insert into public.redirects (source_path, target, status_code, enabled, note) values ('${src}', '${target}', ${status}, ${enabled}, 'FIXTURE (local test only, not an approved mapping)') on conflict (source_path) do update set target = excluded.target, status_code = excluded.status_code, enabled = excluded.enabled, note = excluded.note`);
  for (const [old, dest, cls] of REGISTER) if (dest && dest.startsWith("/") && noSlash(old) !== dest && cls !== "PDF or special file") ins(noSlash(old), dest);
  ins("/fixture-temporary", "/solutions", 302); ins("/fixture-308", "/company/team", 308);
  ins("/fixture-disabled", "/work", 301, false);
  ins("/fixture-stored-with-slash/", "/careers");            // a rule saved with a trailing slash must still match both forms
  ins("/fixture-target-with-slash", "/company/");             // a destination written with a slash must not cost a second hop
  ins("/fixture-campaign", "/contact?source=legacy");         // a destination that carries its own query keeps it
  ins("/fixture-qchain-a", "/fixture-qchain-b?x=1&k=A"); ins("/fixture-qchain-b", "/contact?y=2&k=B"); // parameters written on rules passed on the way are kept in a chain (last rule wins a clash)
  try { ins("/fixture-frag", "/company?team=1#team"); } catch { /* the database may refuse a fragment; the unit tests cover it */ }
  ins("/fixture-chain-a", "/fixture-chain-b"); ins("/fixture-chain-b", "/fixture-chain-c"); ins("/fixture-chain-c", "/insights"); // a chain in the table is answered in one hop
  ins("/work/fixture-old-slug", "/work/cop30");               // what a slug change leaves behind (historical slug, deep dynamic route)
  ins("/technologies/fixture-old-tech", "/technologies/tri-helix");
  ins("/fixture/deep/old/address", "/technologies/tri-helix");
  ins("/company/team", "/company", 301, false);               // a DISABLED rule over a live page: the page must keep answering
  // A loop cannot be saved normally (the database refuses it). It is forced in here, with the check switched off for these two rows only,
  // to prove that the site itself never follows one.
  psql("alter table public.redirects disable trigger redirects_validate");
  ins("/fixture-loop-a", "/fixture-loop-b"); ins("/fixture-loop-b", "/fixture-loop-a"); ins("/fixture-self-slash", "/fixture-self-slash/");
  psql("alter table public.redirects enable trigger redirects_validate");
}

async function trace(p, opts = {}) {
  const hops = []; let url = BASE + p; const method = opts.method || "GET";
  for (let i = 0; i < 8; i++) {
    let r; try { r = await fetch(url, { method, redirect: "manual", headers: opts.headers || {} }); } catch (e) { hops.push({ status: 0, location: String(e.message) }); break; }
    const loc = r.headers.get("location"); const body = r.status >= 300 && r.status < 400 ? "" : await r.text().catch(() => "");
    hops.push({ url: url.replace(BASE, ""), status: r.status, location: loc, type: r.headers.get("content-type") || "", robots: r.headers.get("x-robots-tag") || "", body });
    if (!(r.status >= 300 && r.status < 400) || !loc) break;
    const next = new URL(loc, url); if (next.origin !== new URL(BASE).origin) { hops.push({ url: next.href, status: -1, external: true }); break; }
    url = next.href;
  }
  const last = hops[hops.length - 1], redirects = hops.filter((h) => h.status >= 300 && h.status < 400).length;
  return { path: p, first: hops[0].status, firstLocation: hops[0].location ? hops[0].location.replace(BASE, "") : "", redirects, final: last.external ? "external" : last.status, finalPath: last.external ? last.url : (last.url || ""), last, hops };
}

// Same path, and the same query parameters with the same decoded values in the same order. The framework hands the proxy a query string
// it has already re-serialised (a space arrives as "+" whether it was sent as "%20" or "+"), on main and on this branch alike; both
// spellings mean the same value to every analytics tool, so what is checked is that no name or value is lost or changed.
const sameAddress = (a, b) => { const [pa, qa = ""] = String(a).split("?"), [pb, qb = ""] = String(b).split("?"); return pa === pb && JSON.stringify([...new URLSearchParams(qa)]) === JSON.stringify([...new URLSearchParams(qb)]); };
const rows = [];
async function check(group, p, want, opts = {}) {
  // want: { dest?, redirects?, final?, first?, firstLocation?, query? }
  const t = await trace(p, opts); const bad = [];
  if (want.first !== undefined && t.first !== want.first) bad.push(`first status ${t.first}, expected ${want.first}`);
  if (want.firstLocation !== undefined && t.firstLocation !== want.firstLocation) bad.push(`first Location ${t.firstLocation || "(none)"}, expected ${want.firstLocation}`);
  if (want.redirects !== undefined && t.redirects !== want.redirects) bad.push(`${t.redirects} redirects, expected ${want.redirects}`);
  if (want.maxRedirects !== undefined && t.redirects > want.maxRedirects) bad.push(`${t.redirects} redirects, at most ${want.maxRedirects} expected`);
  if (want.final !== undefined && t.final !== want.final) bad.push(`final status ${t.final}, expected ${want.final}`);
  if (want.dest !== undefined && !sameAddress(t.finalPath, want.dest)) bad.push(`ends at ${t.finalPath}, expected ${want.dest}`);
  const row = { group, method: opts.method || "GET", path: p, proposed: want.label || want.dest || "", first: t.first, firstLocation: t.firstLocation, redirects: t.redirects, final: t.final, finalPath: t.finalPath, query: want.query || "n/a", result: bad.length ? "FAIL" : "pass", note: bad.join("; ") };
  rows.push(row); ok(bad.length === 0, `${group}: ${row.method} ${p}`, bad.join("; ")); return t;
}

(async () => {
  if (!OUTAGE && process.env.SKIP_FIXTURES !== "1") { loadFixtures(); await sleep(2600); await fetch(BASE + "/privacy").catch(() => {}); await sleep(1500); await fetch(BASE + "/privacy").catch(() => {}); await sleep(300); }
  console.log(`== redirect matrix (${LABEL}, ${MODE}${OUTAGE ? ", database stand-in stopped" : ""})`);

  // ---- A. the legacy register: both forms of every address
  for (const [old, dest, cls] of REGISTER) {
    const forms = old === "/" ? ["/"] : cls === "PDF or special file" ? [old] : [noSlash(old), noSlash(old) + "/"];
    for (const f of forms) {
      if (cls === "PDF or special file") { await check("A register (PDF)", f, { label: "served at this address, no redirect (see the PDF checks)", maxRedirects: 0 }); continue; }
      if (OUTAGE) { await check("A register, no rules readable", f, { label: dest || "(none)", maxRedirects: 1 }); continue; }
      if (dest === null) await check("A register (no destination proposed)", f, { label: "(none: answers 404, never the homepage)", final: 404, redirects: f.endsWith("/") ? 1 : 0 });
      else if (noSlash(old) === dest) await check("A register (same page)", f, { dest, final: 200, redirects: f === dest ? 0 : 1, ...(f === dest ? {} : { first: 308, firstLocation: dest }) });
      else {
        await check("A register (rule)", f, { dest, final: 200, redirects: 1, first: 301, firstLocation: dest });
        const q = await check("A register (rule, with query)", f + "?utm_source=fixture&utm_campaign=legacy%20test", { dest: dest + "?utm_source=fixture&utm_campaign=legacy%20test", final: 200, redirects: 1, first: 301, query: "kept" });
        rows[rows.length - 1].query = !sameAddress(q.finalPath, dest + "?utm_source=fixture&utm_campaign=legacy%20test") ? "LOST" : q.finalPath.endsWith("legacy%20test") ? "kept" : "kept (same names and values; the framework writes the space as +)";
      }
    }
  }
  if (OUTAGE) {
    // No rule can be read: pages still answer and slash handling still works; nothing loops and nothing is sent to the homepage.
    for (const p of ["/", "/contact", "/work", "/technologies/tri-helix"]) await check("H outage: pages", p, { final: 200, redirects: 0 });
    for (const [p, d] of [["/contact/", "/contact"], ["/uae/", "/uae"], ["/work/?sector=fixture", "/work?sector=fixture"]]) await check("H outage: slash", p, { dest: d, final: 200, redirects: 1, first: 308 });
    await check("H outage: unknown", "/contact-us/", { final: 404, redirects: 1, first: 308 });
    return finish();
  }

  // ---- B. rule behaviour
  await check("B status kept (302)", "/fixture-temporary/", { dest: "/solutions", final: 200, redirects: 1, first: 302, firstLocation: "/solutions" });
  await check("B status kept (308)", "/fixture-308/", { dest: "/company/team", final: 200, redirects: 1, first: 308, firstLocation: "/company/team" });
  await check("B disabled rule", "/fixture-disabled", { final: 404, redirects: 0 });
  await check("B disabled rule", "/fixture-disabled/", { final: 404, redirects: 1, first: 308, firstLocation: "/fixture-disabled" });
  await check("B disabled rule over a live page", "/company/team", { final: 200, redirects: 0 });
  await check("B rule saved with a slash", "/fixture-stored-with-slash", { dest: "/careers", final: 200, redirects: 1, first: 301 });
  await check("B rule saved with a slash", "/fixture-stored-with-slash/", { dest: "/careers", final: 200, redirects: 1, first: 301 });
  await check("B destination written with a slash", "/fixture-target-with-slash", { dest: "/company", final: 200, redirects: 1, first: 301, firstLocation: "/company" });
  await check("B destination written with a slash", "/fixture-target-with-slash/", { dest: "/company", final: 200, redirects: 1, first: 301, firstLocation: "/company" });
  // Campaign parameters are MERGED into a destination that already has a query: destination values first (and they win a clash), then the visitor's, repeated values kept, encoding untouched.
  const camp = await check("B destination with its own query: the visitor's campaign parameters are merged in", "/fixture-campaign/?utm_source=fixture&utm_campaign=gitex%202025&tag=a&tag=b&source=ignored&q=a%26b", { dest: "/contact?source=legacy&utm_source=fixture&utm_campaign=gitex%202025&tag=a&tag=b&q=a%26b", final: 200, redirects: 1, first: 301 });
  ok(!/%25/.test(camp.hops[0].location || "") && /q=a%26b/.test(camp.hops[0].location || ""), "B no double encoding in the redirect address", camp.hops[0].location);
  await check("B destination with its own query, nothing to merge", "/fixture-campaign/", { dest: "/contact?source=legacy", final: 200, redirects: 1, first: 301 });
  await check("B chain with parameters: destination wins, earlier rule's kept, visitor's added, one hop", "/fixture-qchain-a/?utm_source=li&k=visitor", { dest: "/contact?y=2&k=B&x=1&utm_source=li", final: 200, redirects: 1, first: 301 });
  if (psql("select count(*) from public.redirects where source_path = '/fixture-frag'") === "1") await check("B destination fragment kept with the merged query", "/fixture-frag/?utm_source=li", { dest: "/company?team=1&utm_source=li#team", final: 200, redirects: 1, first: 301 });
  for (const s of ["/fixture-chain-a", "/fixture-chain-a/", "/fixture-chain-b/"]) await check("B chain in the table", s, { dest: "/insights", final: 200, redirects: 1, first: 301, firstLocation: "/insights" });
  for (const s of ["/fixture-loop-a", "/fixture-loop-a/", "/fixture-loop-b", "/fixture-self-slash", "/fixture-self-slash/"]) await check("B loop forced into the table", s, { final: 404, maxRedirects: 1, label: "(a loop is never followed: 404)" });
  for (const s of ["/work/fixture-old-slug", "/work/fixture-old-slug/", "/work/fixture-old-slug/?ref=fixture"]) await check("B historical slug", s, { dest: "/work/cop30" + (s.includes("?") ? "?ref=fixture" : ""), final: 200, redirects: 1, first: 301 });
  for (const s of ["/technologies/fixture-old-tech/", "/fixture/deep/old/address/"]) await check("B deep address", s, { dest: "/technologies/tri-helix", final: 200, redirects: 1, first: 301 });
  await check("B rule and other methods", "/contact-us/", { first: 308, firstLocation: "/contact-us", label: "POST is never answered by a rule" }, { method: "POST" });
  await check("B rule and other methods", "/contact-us", { redirects: 0, label: "POST is never answered by a rule" }, { method: "POST" });
  const head = await trace("/contact-us/", { method: "HEAD" }); rows.push({ group: "B HEAD", method: "HEAD", path: "/contact-us/", proposed: "/contact", first: head.first, firstLocation: head.firstLocation, redirects: head.redirects, final: head.final, finalPath: head.finalPath, query: "n/a", result: head.first === 301 && head.redirects === 1 && head.final === 200 ? "pass" : "FAIL", note: "" });
  ok(head.first === 301 && head.firstLocation === "/contact" && head.redirects === 1 && head.final === 200, "B HEAD /contact-us/ is answered like GET", JSON.stringify([head.first, head.firstLocation, head.redirects, head.final]));

  // ---- C. existing pages: both forms, no rule needed
  const pages = ["/work", "/technologies", "/technologies/tri-helix", "/work/cop30", "/solutions", "/company", "/company/team", "/uae", "/saudi-arabia", "/europe", "/insights", "/careers", "/contact", "/project-brief", "/privacy"];
  for (const p of pages) { await check("C existing page", p, { final: 200, redirects: 0 }); await check("C existing page, slash", p + "/", { dest: p, final: 200, redirects: 1, first: 308, firstLocation: p }); }
  await check("C existing page, slash and query", "/work/?sector=fixture&utm_source=fixture", { dest: "/work?sector=fixture&utm_source=fixture", final: 200, redirects: 1, first: 308, query: "kept" });
  await check("C home", "/", { final: 200, redirects: 0 });
  await check("C home with query", "/?utm_source=fixture", { final: 200, redirects: 0 });

  // ---- D. unknown and malformed
  await check("D unknown", "/no-such-fixture-page", { final: 404, redirects: 0 });
  await check("D unknown, slash", "/no-such-fixture-page/", { final: 404, redirects: 1, first: 308, firstLocation: "/no-such-fixture-page" });
  await check("D unknown dynamic", "/work/no-such-fixture-project/", { final: 404, redirects: 1, first: 308 });
  await check("D different letter case (addresses are case-sensitive)", "/Contact-Us/", { final: 404, redirects: 1, first: 308 });
  for (const p of ["//example.org/", "//example.org/%2f..", "/%5Cexample.org/", "/contact-us//", "/contact//"]) {
    const t = await trace(p); const offsite = t.hops.some((h) => h.external || (h.location && /^(https?:)?\/\/(?!localhost)/.test(h.location) && !h.location.startsWith(BASE)));
    rows.push({ group: "D malformed", method: "GET", path: p, proposed: "(stays on this site)", first: t.first, firstLocation: t.firstLocation, redirects: t.redirects, final: t.final, finalPath: t.finalPath, query: "n/a", result: !offsite && t.redirects <= 2 ? "pass" : "FAIL", note: "" });
    ok(!offsite && t.redirects <= 2 && t.final !== 0, `D malformed ${p}: never leaves the site, no loop`, JSON.stringify(t.hops.map((h) => [h.status, h.location])));
  }
  await check("D malformed percent", "/%E0%A4%A", { maxRedirects: 0, label: "(400 or 404, no redirect)" });

  // ---- E. protected and internal routes, files
  const adm = await check("E admin (signed out)", "/admin", { first: 307, redirects: 1, final: 200, dest: "/admin/login" });
  ok(/noindex/.test(adm.hops[0].robots) || /noindex/.test(adm.last.robots), "E admin answers carry noindex");
  await check("E admin, slash", "/admin/", { first: 308, firstLocation: "/admin", maxRedirects: 2, final: 200, dest: "/admin/login" });
  await check("E admin login", "/admin/login", { final: 200, redirects: 0 });
  await check("E admin login, slash", "/admin/login/", { first: 308, firstLocation: "/admin/login", redirects: 1, final: 200 });
  await check("E admin API (signed out)", "/api/admin/media", { final: 401, redirects: 0 });
  await check("E admin API, slash (signed out)", "/api/admin/media/", { first: 308, final: 401, redirects: 1 });
  await check("E public API", "/api/enquiries", { redirects: 0, label: "(method not allowed for GET, no redirect)" });
  await check("E public API, slash", "/api/enquiries/", { first: 308, firstLocation: "/api/enquiries", redirects: 1 });
  await check("E public API POST, slash", "/api/enquiries/", { first: 308, firstLocation: "/api/enquiries", label: "308 keeps the method" }, { method: "POST" });
  await check("E auth callback", "/admin/auth/callback", { maxRedirects: 1, label: "(unchanged)" });
  for (const p of ["/robots.txt", "/sitemap.xml", "/favicon.ico", "/brand/enginious-mark.svg"]) await check("E file", p, { final: 200, redirects: 0 });
  await check("E llms.txt", "/llms.txt", { final: MODE === "open" ? 200 : 404, redirects: 0 });
  await check("E framework asset path", "/_next/static/fixture-missing.js", { final: 404, redirects: 0 });
  await check("E unknown PDF", "/wp-content/uploads/2023/12/another-file.pdf", { final: 404, redirects: 0, label: "(only the one historical address is preserved)" });
  // The database refuses unsafe or internal rules (unchanged, checked here so the matrix shows it).
  const R = (src, target) => refused(`insert into public.redirects (source_path, target, note) values ('${src}', '${target}', 'FIXTURE refused')`);
  ok(R("/admin/fixture", "/work") && R("/api/fixture", "/work") && R("/_next/fixture", "/work"), "E the database refuses a rule over /admin, /api or /_next");
  ok(R("/fixture-open", "//example.org/x") && R("/fixture-open", "https://user@example.org/") && R("/fixture-open", "http://example.org/") && R("/fixture-open", "https://not-allowed.example.org/"), "E the database refuses protocol-relative, userinfo, plain http and unlisted external destinations");
  ok(R("/fixture-self", "/fixture-self") && R("/fixture-chain-c", "/fixture-chain-a"), "E the database refuses a self-redirect and a loop");

  // ---- F. no duplicate indexable variant
  const dup = await trace("/company/"); ok(dup.first === 308 && dup.redirects === 1, "F the slash form of a page is never served as a second copy (308 to the one address)");
  if (MODE === "open") {
    const html = (await trace("/company")).last.body; const canon = [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);
    ok(canon.length === 1 && canon[0] === ORIGIN + "/company", "F simulated launch: the canonical is the slash-less address", JSON.stringify(canon));
    const sm = (await trace("/sitemap.xml")).last.body; const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    ok(locs.length > 5 && locs.every((u) => u === ORIGIN || !u.endsWith("/")) && !locs.some((u) => /contact-us|fixture-|wp-content/.test(u)), "F simulated launch: the sitemap lists slash-less addresses only, and no old address", `${locs.length} addresses`);
    const t = await trace("/contact-us/"); ok(!/noindex/.test(t.last.robots) && /noindex/.test((await trace("/admin/login")).last.robots), "F simulated launch: public page open, admin still noindex");
  } else {
    const t = await trace("/contact-us/"); ok(/noindex/.test(t.last.robots), "F closed: the destination still answers noindex (indexing stays closed)");
  }
  finish();

  function finish() {
    const head = ["Group", "Method", "Original path", "Proposed destination (PROVISIONAL)", "First status", "First Location", "Redirects", "Final status", "Ends at", "Query string", "Result", "Note"];
    const cells = (r) => [r.group, r.method, r.path, r.proposed, r.first, r.firstLocation, r.redirects, r.final, r.finalPath, r.query, r.result, r.note];
    const name = `${LABEL}-redirect-matrix-${MODE}${OUTAGE ? "-outage" : ""}`;
    fs.writeFileSync(path.join(OUT, name + ".md"), `# Redirect matrix: ${LABEL}, ${MODE} build${OUTAGE ? ", local database stand-in stopped" : ""}\n\nLocal stand-in and LABELLED FIXTURE rules only. Destinations are the provisional candidates of docs/url-migration.md, not approved mappings.\n\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n` + rows.map((r) => `| ${cells(r).map((c) => String(c ?? "").replace(/\|/g, "\\|")).join(" | ")} |`).join("\n") + `\n\n${pass} passed, ${fail} failed\n`);
    fs.writeFileSync(path.join(OUT, name + ".csv"), [head, ...rows.map(cells)].map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n") + "\n");
    console.log(`\nredirect-matrix (${LABEL}, ${MODE}${OUTAGE ? ", outage" : ""}): ${pass} passed, ${fail} failed`);
    if (fail) { console.log("FAILURES:\n- " + failures.join("\n- ")); process.exit(1); }
  }
})().catch((e) => { console.error(e); process.exit(1); });
