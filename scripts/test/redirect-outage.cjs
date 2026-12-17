// Redirect rules and a database outage, tested as TWO separate scenarios on the LOCAL stand-in (never a hosted project).
//   A. WARM CACHE: the application has already loaded its redirect rules, then the database stand-in stops. Cached rules keep working (the loader keeps the
//      previous rules when a refresh fails: visitors with old links are still served), pages stay up, a refresh interval passing changes nothing, and once the
//      database is back the next refresh replaces the rules (a rule deleted while it was down stops answering).
//   B. COLD START: a NEW application instance starts while the database is unreachable and has never loaded a rule. Pages stay up, an unknown legacy address
//      is an honest 404 (never the home page, never a loop), trailing-slash handling still works in one step, and the rules arrive on their own after recovery.
// Usage (after scripts/test/e2e.sh style preparation: database, stand-in and users running, production build present):
//   OUT=dir REUSE_BUILD=1 bash scripts/test/e2e.sh redirect-outage
const fs = require("fs"), cp = require("child_process");
const BASE = process.env.BASE || "http://localhost:3300", MOCK = "http://127.0.0.1:54321", OUT = process.env.OUT; const ROOT = __dirname + "/../..";
const TTL = 1000; // the application is started with REDIRECT_MAP_TTL_MS=1000 here (production default: 60 000)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const rows = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const sql = (q) => cp.execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
const sh = (c) => cp.execSync(c, { cwd: ROOT, stdio: "ignore", shell: "/bin/bash" });
const ins = (src, target, status = 301) => sql(`insert into public.redirects (source_path, target, status_code, enabled, note) values ('${src}', '${target}', ${status}, true, 'FIXTURE (local outage test)') on conflict (source_path) do update set target = excluded.target, status_code = excluded.status_code, enabled = true`);

async function trace(path) {
  const hops = []; let url = BASE + path;
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { redirect: "manual" }).catch((e) => ({ status: 0, headers: new Headers(), text: async () => String(e) })); const loc = r.headers.get("location");
    hops.push({ status: r.status, location: loc }); if (r.status === 0 || !(r.status >= 300 && r.status < 400) || !loc) break; url = new URL(loc, url).href;
  }
  return { hops, redirects: hops.filter((h) => h.status >= 300 && h.status < 400).length, final: hops[hops.length - 1].status, finalPath: url.replace(BASE, "") };
}
const probe = async (scenario, step, path, want) => {
  let t = await trace(path); for (let i = 0; i < 2 && t.final === 0; i++) { await sleep(700); t = await trace(path); } // a connection to a restarted server may need one retry
  const bad = [];
  if (want.first !== undefined && t.hops[0].status !== want.first) bad.push(`first status ${t.hops[0].status}, expected ${want.first}`);
  if (want.redirects !== undefined && t.redirects !== want.redirects) bad.push(`${t.redirects} redirects, expected ${want.redirects}`);
  if (want.final !== undefined && t.final !== want.final) bad.push(`final status ${t.final}, expected ${want.final}`);
  if (want.dest !== undefined && t.finalPath !== want.dest) bad.push(`ends at ${t.finalPath}, expected ${want.dest}`);
  rows.push({ scenario, step, path, first: t.hops[0].status, location: t.hops[0].location || "", redirects: t.redirects, final: t.final, ends: t.finalPath, result: bad.length ? "FAIL: " + bad.join("; ") : "pass" });
  ok(`${scenario} | ${step}: GET ${path}`, bad.length === 0, bad.join("; ")); return t;
};
const keys = async () => (await fetch(MOCK + "/__mock/keys")).json();
const stopMock = async () => { sh("fuser -k 54321/tcp || true"); await sleep(800); };
const startMock = async () => { sh("bash scripts/test/start-mock.sh"); await sleep(800); };
// a NEW application instance with the stand-in's real keys, whether or not the stand-in is running at that moment
const startApp = async (k) => {
  sh("fuser -k 3300/tcp || true; sleep 0.7; rm -rf .next/cache/fetch-cache");
  cp.spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", "3300"], { cwd: ROOT, detached: true, stdio: "ignore", env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: k.anon, SUPABASE_SERVICE_ROLE_KEY: k.service, RATE_LIMIT_SALT: "test-salt", REDIRECT_MAP_TTL_MS: String(TTL) } }).unref();
  for (let i = 0; i < 60; i++) { await sleep(500); if (await fetch(BASE + "/privacy").then((r) => r.ok, () => false)) break; }
  await sleep(500);
};

(async () => {
  const k = await keys();
  sql("delete from public.redirects where note like 'FIXTURE%'");
  ins("/fixture-warm", "/contact?source=warm"); ins("/fixture-gone", "/company");

  // ===================== A. warm cache
  console.log("== A. warm cache: rules loaded, then the database stand-in stops");
  await startApp(k);
  await probe("A warm", "before: rule works (database up)", "/fixture-warm/", { first: 301, redirects: 1, final: 200, dest: "/contact?source=warm" });
  await probe("A warm", "before: second rule works", "/fixture-gone", { first: 301, redirects: 1, final: 200, dest: "/company" });
  await probe("A warm", "before: query merged", "/fixture-warm/?utm_source=li&utm_campaign=gitex", { first: 301, redirects: 1, final: 200, dest: "/contact?source=warm&utm_source=li&utm_campaign=gitex" });
  await stopMock();
  await probe("A warm", "database stopped, inside the refresh interval: cached rule still answers", "/fixture-warm/", { first: 301, redirects: 1, final: 200 });
  for (const p of ["/", "/contact", "/company", "/work", "/technologies/tri-helix"]) await probe("A warm", "database stopped: page stays up", p, { final: 200, redirects: 0 });
  await probe("A warm", "database stopped: slash handling still one step", "/company/", { first: 308, redirects: 1, final: 200, dest: "/company" });
  await sleep(TTL + 1500); await trace("/fixture-warm"); await sleep(2200); // the interval has passed and a refresh has been attempted (and failed) in the background
  await probe("A warm", "after the refresh interval, refresh FAILED: the previous rules are kept", "/fixture-warm/", { first: 301, redirects: 1, final: 200, dest: "/contact?source=warm" });
  await probe("A warm", "after the refresh interval: the second cached rule is kept too", "/fixture-gone", { first: 301, redirects: 1, final: 200, dest: "/company" });
  await probe("A warm", "after the refresh interval: an address that never had a rule is still an honest 404", "/fixture-never-had-a-rule/", { first: 308, redirects: 1, final: 404 });
  await probe("A warm", "after the refresh interval: pages still up", "/contact", { final: 200, redirects: 0 });
  sql("delete from public.redirects where source_path = '/fixture-gone'"); // an administrator removes a rule while the stand-in is unreachable
  await sleep(TTL + 800); await trace("/fixture-gone"); await sleep(1500);
  await probe("A warm", "a rule deleted while the stand-in was down still answers (stale, by design: the visitor is not failed)", "/fixture-gone", { first: 301, redirects: 1, final: 200, dest: "/company" });
  await startMock(); await sleep(TTL + 800); await trace("/fixture-gone"); await sleep(1800); // recovery: the next refresh succeeds and REPLACES the rules
  await probe("A warm", "recovered: the deleted rule no longer answers", "/fixture-gone", { redirects: 0, final: 404 });
  await probe("A warm", "recovered: the kept rule still answers", "/fixture-warm/", { first: 301, redirects: 1, final: 200, dest: "/contact?source=warm" });

  // ===================== B. cold start
  console.log("== B. cold start: a fresh application instance while the database is unreachable");
  ins("/fixture-gone", "/company");
  await stopMock();
  await startApp(k); // no rule has ever been loaded by this instance, and the database cannot answer
  for (const p of ["/", "/contact", "/company", "/work", "/technologies/tri-helix", "/privacy"]) await probe("B cold", "pages stay up with no rules loaded", p, { final: 200, redirects: 0 });
  await probe("B cold", "an unknown legacy address with a slash: one slash step, then an honest 404 (not the home page, no loop)", "/contact-us/", { first: 308, redirects: 1, final: 404, dest: "/contact-us" });
  await probe("B cold", "the same address without a slash: 404 at once", "/contact-us", { redirects: 0, final: 404 });
  await probe("B cold", "a rule that exists in the database is not known yet: 404, not an error", "/fixture-warm/", { first: 308, redirects: 1, final: 404 });
  await probe("B cold", "trailing slash on a real page: one step", "/contact/", { first: 308, redirects: 1, final: 200, dest: "/contact" });
  await probe("B cold", "trailing slash keeps the query", "/work/?sector=fixture&utm_source=li", { first: 308, redirects: 1, final: 200, dest: "/work?sector=fixture&utm_source=li" });
  await probe("B cold", "admin protection unchanged", "/admin", { redirects: 1, final: 200, dest: "/admin/login" });
  await startMock(); // recovery
  let recovered = false, t0 = Date.now();
  while (Date.now() - t0 < 15000) { const t = await trace("/fixture-warm/"); if (t.hops[0].status === 301) { recovered = true; break; } await sleep(700); }
  ok(`B cold | recovery: the rules arrive on their own after the database is back (took ${Math.round((Date.now() - t0) / 100) / 10} s with a ${TTL / 1000} s interval; production interval is 60 s)`, recovered);
  await probe("B cold", "recovered: legacy address answers in one hop", "/fixture-warm/", { first: 301, redirects: 1, final: 200, dest: "/contact?source=warm" });
  await probe("B cold", "recovered: second rule", "/fixture-gone", { first: 301, redirects: 1, final: 200, dest: "/company" });
  await probe("B cold", "recovered: unknown address still 404", "/contact-us/", { first: 308, redirects: 1, final: 404 });

  sql("delete from public.redirects where note like 'FIXTURE%'");
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(OUT + "/redirect-outage-evidence.md", ["# Redirect rules and a database outage (local stand-in, FIXTURE rules)", "", "Two separate scenarios. A = warm cache (rules already loaded, then the stand-in stops). B = cold start (a fresh application instance with the stand-in stopped).", "", "| Scenario | Step | Request | First status | First Location | Redirects | Final | Ends at | Result |", "|---|---|---|---|---|---|---|---|---|", ...rows.map((r) => `| ${r.scenario} | ${r.step} | \`${r.path}\` | ${r.first} | ${r.location} | ${r.redirects} | ${r.final} | ${r.ends} | ${r.result} |`), "", `**${pass} passed, ${fail} failed.**`].join("\n") + "\n"); }
  console.log(`\nredirect-outage: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
