// Browser journey for finding 13 (redirect batch dry run) against the LOCAL stand-in. Synthetic rows only; the real register is never used.
//   bash scripts/test/e2e.sh redirect-batch-e2e
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
async function login(ctx, email) { const p = await ctx.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500); return p; }
const rules = () => sql("select coalesce(string_agg(source_path||'>'||target||'|'||enabled||'|'||status_code, ';' order by source_path),'') from redirects");
const T = (...c) => c.join("\t");

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await login(ctx, "editor@test.local");
  sql("insert into redirects(source_path,target,status_code,enabled) values ('/legacy-existing','/contact',301,false),('/uae','/work',301,false)");
  const before = rules();
  const register = [
    T("/old-one", "/work", "Approved", "note one"),               // 1 ok
    T("/old-two", "/company", "Approved"),                         // 2 ok
    T("/old-pending", "/work", "Pending"),                         // 3 not approved
    T("/old-rejected", "/work", "Rejected"),                       // 4 not approved
    "malformed row without tabs",                                 // 5
    T("/old-one", "/company", "Approved"),                         // 6 duplicate source of row 1
    T("/legacy-existing", "/work", "Approved"),                    // 7 conflicts with existing rule
    T("/admin/secret", "/work", "Approved"),                       // 8 reserved
    T("/files/guide.pdf", "/work", "Approved"),                    // 9 pdf
    T("/old-ext", "https://example.org/x", "Approved"),            // 10 external
    T("/old-missing", "/work/not-published-yet", "Approved"),      // 11 unpublished target
    T("/old-chain", "/uae", "Approved"),                           // 12 target already has a rule (chain)
    T("/contact", "/work", "Approved"),                            // 13 live page as source
  ].join("\n");
  await p.goto(BASE + "/admin/redirects", { waitUntil: "load" });
  await p.locator("[data-redirect-batch] summary").click();
  const ta = p.locator("[data-redirect-batch] textarea");
  await ta.fill(register);
  ok("save is disabled before a check", await p.locator("[data-redirect-save]").isDisabled());
  await p.locator("[data-redirect-check]").click(); await p.waitForSelector("[data-redirect-summary]");
  const sum = await p.locator("[data-redirect-summary]").innerText();
  ok("summary counts rows, ready and needing attention", /13 rows · 2 ready · 11 need attention/.test(sum), sum);
  const row = async (n) => (await p.locator("[data-redirect-row]").nth(n - 1).innerText());
  ok("row numbers are the pasted line numbers", /^Row 3:/.test(await row(3)) && /^Row 13:/.test(await row(13)));
  ok("pending and rejected rows are not created", /Approved/.test(await row(3)) && /Approved/.test(await row(4)));
  ok("malformed row explained", /Expected: old path/.test(await row(5)));
  ok("duplicate source names the first row", /also on row 1/.test(await row(6)));
  ok("existing rule conflict", /already exists/.test(await row(7)));
  ok("reserved route", /Admin, API/.test(await row(8)));
  ok("PDF path", /PDF/.test(await row(9)));
  ok("external target", /External/.test(await row(10)));
  ok("unpublished target", /not a published page/.test(await row(11)));
  ok("chain", /Chain/.test(await row(12)));
  ok("live page as source", /live page/.test(await row(13)));
  ok("save stays disabled while any row needs attention", await p.locator("[data-redirect-save]").isDisabled());
  ok("preview wrote nothing", rules() === before);
  // Fix the register to eligible rows only.
  const good = [T("/old-one", "/work", "Approved", "note one"), T("/old-two", "/company", "Approved")].join("\n");
  await ta.fill(good);
  ok("editing invalidates the earlier check", await p.locator("[data-redirect-save]").isDisabled());
  await p.locator("[data-redirect-check]").click(); await sleep(800);
  ok("clean batch is ready", /2 rows · 2 ready · 0 need attention/.test(await p.locator("[data-redirect-summary]").innerText()));
  // Cancel path: leaving it unsaved changes nothing.
  await p.reload({ waitUntil: "load" });
  ok("cancel (reload) wrote nothing", rules() === before);
  // Stale approval: a rule for a batch source appears between check and save.
  await p.locator("[data-redirect-batch] summary").click(); await p.locator("[data-redirect-batch] textarea").fill(good);
  await p.locator("[data-redirect-check]").click(); await p.waitForSelector("[data-redirect-summary]");
  sql("insert into redirects(source_path,target,status_code,enabled) values ('/old-two','/contact',302,true)");
  const mid = rules();
  await p.locator("[data-redirect-save]").click(); await sleep(1500);
  ok("stale approval cannot overwrite or partially save", rules() === mid, rules());
  ok("the failure is explained and nothing was saved", /Nothing was saved|need attention/.test(await p.locator("[data-redirect-batch] p[role=status]").last().innerText()));
  sql("delete from redirects where source_path='/old-two'");
  // Confirmed save, with double click.
  await p.reload({ waitUntil: "load" });
  await p.locator("[data-redirect-batch] summary").click(); await p.locator("[data-redirect-batch] textarea").fill(good);
  await p.locator("[data-redirect-check]").click(); await p.waitForSelector("[data-redirect-summary]");
  await p.locator("[data-redirect-save]").dblclick({ delay: 20 }).catch(() => {}); await sleep(2000);
  const after = sql("select source_path||'>'||target||'|'||enabled||'|'||status_code from redirects where source_path in ('/old-one','/old-two') order by 1").split("\n");
  ok("exactly two disabled 301 rules, no duplicates", after.length === 2 && after.every((r) => r.endsWith("|false|301")), JSON.stringify(after));
  ok("note stored", sql("select note from redirects where source_path='/old-one'") === "note one");
  // Repeat the same batch: now conflicts.
  await p.reload({ waitUntil: "load" });
  await p.locator("[data-redirect-batch] summary").click(); await p.locator("[data-redirect-batch] textarea").fill(good);
  await p.locator("[data-redirect-check]").click(); await p.waitForSelector("[data-redirect-summary]");
  ok("repeating the batch is refused row by row", /0 ready · 2 need attention/.test(await p.locator("[data-redirect-summary]").innerText()));
  // Public behaviour while disabled.
  const r1 = await fetch(BASE + "/old-one", { redirect: "manual" });
  ok("disabled rule does not redirect the public site", r1.status === 404, String(r1.status));
  // Enabling is separate and explicit (local fixture only).
  sql("update redirects set enabled=true where source_path='/old-one'"); await sleep(2600); await fetch(BASE + "/privacy").catch(() => {}); await sleep(1500); await fetch(BASE + "/privacy").catch(() => {}); await sleep(300);
  const r2 = await fetch(BASE + "/old-one", { redirect: "manual" });
  ok("a later explicit activation redirects in one hop", r2.status === 301 && /\/work$/.test(r2.headers.get("location") || ""), `${r2.status} ${r2.headers.get("location")}`);
  const r3 = await fetch(BASE + "/old-one?utm=x", { redirect: "manual" });
  ok("query string preserved on the hop", /\/work\?utm=x$/.test(r3.headers.get("location") || ""), r3.headers.get("location"));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
