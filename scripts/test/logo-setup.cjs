// Prepares the LOCAL database for the logo suites: starter projects and clients published, fixture logos uploaded and assigned.
// Usage: node scripts/test/logo-setup.cjs [base] [outfile.json]
const { chromium } = require("playwright");
const { adoptAll } = require("./lib-adopt.cjs");
const L = require("./logo-fixtures.cjs");
const { publishInEditor } = require("./lib-phase5.cjs");
const BASE = process.argv[2] || "http://localhost:3300", OUT = process.argv[3] || "/var/tmp/pgtest/logo-ids.json";
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin(?!\/login)/);
  let ids;
  if (process.env.REFRESH) ids = JSON.parse(require("fs").readFileSync(OUT, "utf8")); // only expire the public cache again
  else {
    await adoptAll(p, BASE, ["project", "client"]);
    ids = await L.uploadAll(p, BASE);
    for (const [k, v] of Object.entries(ids)) console.log(k.padEnd(10), v.id || "REFUSED: " + v.refused);
    L.assign(ids);
  }
  // The SQL above bypasses publishing; one real publish (a working-copy-only change to one client) expires the public cache so pages rebuild.
  const one = L.sql("select slug from content_published where type='client' and slug='pure-storage'");
  L.sql(`update content_items set draft = draft || jsonb_build_object('industry','Fixture ' || now()::text), updated_at = now() where type='client' and slug='${one}'`);
  await publishInEditor(p, BASE, "client", one);
  require("fs").writeFileSync(OUT, JSON.stringify(ids, null, 1));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
