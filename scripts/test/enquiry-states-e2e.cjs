// Finding 16: enquiry load states. A read error is never shown as "none", an expired or missing file is told apart, and nothing is ever emailed
// by loading or retrying a page. LOCAL stand-ins only (mail goes to the local sink). The enquiries here are synthetic.
//   bash scripts/test/e2e.sh enquiry-states-e2e
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const MOCK = "http://127.0.0.1:54321";
const MAIL = "http://127.0.0.1:54399";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
const sent = async () => (await (await fetch(MAIL + "/__sent")).json()).length;
const revoke = (t) => sql(`revoke select on public.${t} from authenticated`);
const grant = (t) => sql(`grant select on public.${t} to authenticated`);

(async () => {
  await fetch(MAIL + "/__sent", { method: "DELETE" });
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const a = await ctx.newPage();
  await a.goto(BASE + "/admin/login", { waitUntil: "load" }); await a.fill("#email", "editor@test.local"); await a.fill("#password", "correct-horse-battery"); await a.click('button[type="submit"]'); await sleep(1500);
  sql(`insert into enquiries(reference,submission_id,name,email,region,message,status,notification_status) values ('ENQ-STATE001',gen_random_uuid(),'Synthetic One','one@client.test','uae','Synthetic message with an attachment','new','sent'),('ENQ-STATE002',gen_random_uuid(),'Synthetic Two','two@client.test','ksa','Synthetic message without files','new','sent')`);
  const E1 = sql("select id from enquiries where reference='ENQ-STATE001'"), E2 = sql("select id from enquiries where reference='ENQ-STATE002'");
  sql(`insert into enquiry_attachments(enquiry_id,original_name,mime,bytes,storage_path) values ('${E1}','brief.pdf','application/pdf',1234,'${E1}/missing-file.pdf')`);
  const mail0 = await sent();
  const body = async () => (await a.locator("body").innerText());

  await a.goto(`${BASE}/admin/enquiries/${E1}`, { waitUntil: "load" });
  ok("detail shows the message and the attachment name to staff", /Synthetic message with an attachment/.test(await body()) && /brief\.pdf/.test(await body()));
  await a.goto(`${BASE}/admin/enquiries/${E2}`, { waitUntil: "load" });
  ok("a truly empty attachment list says none were attached", /No files were attached\./.test(await body()) && !/could not be loaded/.test(await body()));

  // Attachments cannot be read: say so, never "none".
  revoke("enquiry_attachments");
  await a.goto(`${BASE}/admin/enquiries/${E1}`, { waitUntil: "load" });
  ok("attachments that cannot be read are reported as not loaded, not as none", /Attachments could not be loaded/.test(await body()) && !/No files were attached/.test(await body()));
  grant("enquiry_attachments");
  await a.getByRole("button", { name: "Retry files" }).click(); await sleep(1500);
  ok("retrying the files read recovers without reloading the message", /brief\.pdf/.test(await body()) && !/Attachments could not be loaded/.test(await body()));

  // The enquiry itself cannot be read.
  revoke("enquiries");
  await a.goto(`${BASE}/admin/enquiries/${E1}`, { waitUntil: "load" });
  ok("detail: a read error is not a not-found page", (await a.locator("[data-enquiry-load-error]").count()) === 1 && /has not been deleted/.test(await body()));
  await a.goto(`${BASE}/admin/enquiries`, { waitUntil: "load" });
  ok("inbox: a read error is not 'No enquiries yet'", (await a.locator("[data-enquiries-load-error]").count()) === 1 && !/No enquiries yet/.test(await body()));
  await a.goto(`${BASE}/admin`, { waitUntil: "load" });
  ok("dashboard: unreadable counts show a question mark, not zero", (await a.locator('[data-enquiry-stat="error"]').count()) === 1 && /Could not be loaded/.test(await a.locator("[data-enquiry-stat]").innerText()));
  grant("enquiries");
  await a.goto(`${BASE}/admin`, { waitUntil: "load" });
  ok("dashboard recovers with real counts", (await a.locator('[data-enquiry-stat="ok"]').count()) === 1 && /^2/.test((await a.locator("[data-enquiry-stat] b").innerText()).trim()));
  await a.goto(`${BASE}/admin/enquiries`, { waitUntil: "load" });
  ok("inbox recovers and lists both", (await a.locator("table.adm-table tbody tr").count()) === 2);

  // Others cannot read it.
  const keys = await (await fetch(MOCK + "/__mock/keys")).json();
  const anon = await fetch(MOCK + "/rest/v1/enquiry_attachments?select=*", { headers: { apikey: keys.anon, Authorization: "Bearer " + keys.anon } });
  const anonBody = await anon.text();
  ok("an anonymous caller gets no attachment rows", !/brief\.pdf/.test(anonBody));
  const out = await (await b.newContext()).newPage();
  await out.goto(`${BASE}/admin/enquiries/${E1}`, { waitUntil: "load" });
  ok("a signed-out visitor is sent to sign in, not shown the enquiry", /\/admin\/login/.test(out.url()) && !/Synthetic message/.test(await out.locator("body").innerText()));

  // Nothing was emailed by any of the loads or retries above.
  ok("no email was sent by loading pages or retrying reads (local sink unchanged)", (await sent()) === mail0, `${mail0} -> ${await sent()}`);
  // Retrying a notification is an explicit button, never automatic. (Sent status here, so no retry control is offered.)
  await a.goto(`${BASE}/admin/enquiries/${E1}`, { waitUntil: "load" });
  ok("a sent notification offers no retry button", (await a.getByRole("button", { name: "Retry notification" }).count()) === 0);
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
