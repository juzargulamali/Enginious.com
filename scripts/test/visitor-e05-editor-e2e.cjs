// PR #32 review: REAL editor flows (administrator and editor accounts) for the Enhancement 05 approval features, with every public result checked
// independently as an anonymous visitor. SYNTHETIC data only; LOCAL stand-ins only. Direct SQL is used only to set up a fixture or to model an
// out-of-editor write, and says so.   NODE_PATH=$(npm root -g) node scripts/test/visitor-e05-editor-e2e.cjs [baseUrl]
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } return !!c; };
const get = async (path, headers) => { const r = await fetch(BASE + path, { redirect: "manual", headers }); return { status: r.status, text: await r.text() }; };
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const q = (o) => JSON.stringify(o).replace(/'/g, "''");
const SENTINEL = "SYN-LOG-7731", NOTICE = "SYNTHETIC-NOTICE-MARKER-ALPHA", RETAIN = "SYNTHETIC-RETENTION-MARKER-BETA";
const PUB = /Save and (publish|update live page)/;
const times = (s, re) => (s.match(re) || []).length;

async function login(b, email, dialogs = true) { const c = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const p = await c.newPage(); if (dialogs) p.on("dialog", (d) => d.accept()); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }); return p; }
const status = (p) => p.locator(".adm-savebar .status");
async function open(p, id) { await p.goto(`${BASE}/admin/content/setting/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title", { timeout: 20000 }); await p.waitForSelector("[data-approvals]"); const t = p.locator("[data-group-toggle-all]"); if ((await t.count()) && /Expand all/.test(await t.innerText())) await t.click(); await sleep(200); }
async function save(p) { await p.getByRole("button", { name: "Save draft", exact: true }).click(); await p.waitForFunction(() => /Saved \d|All changes saved/.test(document.querySelector(".adm-savebar .status")?.textContent || "") || document.querySelector(".adm-alert-error"), null, { timeout: 20000 }); await sleep(600); }
async function publish(p) { await p.getByRole("button", { name: PUB }).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText) || /Not published|cannot be published|Nothing was published|Fix the highlighted/.test(document.body.innerText) || document.querySelector(".adm-alert-error"), null, { timeout: 30000 }); await sleep(700); return /Published\. The public page/.test(await p.locator("body").innerText()); }
const fig = (p, i) => p.locator('[data-field="company_figures"] .adm-rep-row').nth(i);
async function addFigure(p, { label, value, kind = "number", suffix = "", unit = "", visible = true }) {
  await p.locator('[data-field="company_figures"] .adm-rep > div > button').first().evaluate((el) => el.click());
  const i = (await p.locator('[data-field="company_figures"] .adm-rep-row').count()) - 1;
  const r = fig(p, i);
  await r.getByLabel(/^Label\*?$/).fill(label); await r.getByLabel("Number or year").fill(String(value)); await r.getByLabel("This is").selectOption(kind);
  await r.getByLabel("Suffix").selectOption(suffix); if (unit) await r.getByLabel("Short note (optional)").fill(unit);
  const cb = r.getByLabel("Visible on the homepage"); if (visible !== (await cb.isChecked())) await cb.click();
  return i;
}
const state = (p, label) => p.locator(`[data-figure-approval]`).filter({ hasText: label }).first();
const draftFigs = (id) => JSON.parse(sql(`select coalesce(draft->'company_figures','[]'::jsonb)::text from content_items where id='${id}'`));
const liveFigs = () => sql(`select coalesce(data->'company_figures','[]'::jsonb)::text from content_published where type='setting' and slug='site'`);
const items = (html) => times(html, /class="cf-item"/g);

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ad = await login(b, "admin@test.local", false), ed = await login(b, "editor@test.local");
  await adoptAll(ad, BASE, ["setting"]); ad.on("dialog", (d) => d.accept());
  const site = sql("select id from content_items where type='setting' and slug='site'");
  ok("Site settings exist and no figures are shown before anything is entered", /^[0-9a-f-]{36}$/.test(site) && !/data-company-figures/.test((await get("/")).text));

  // ======= COMPANY FIGURES: administrator =======
  await open(ad, site);
  await ad.getByLabel("Show the company figures row on the homepage").check();
  await ad.getByLabel("Heading above the figures (optional)").fill("Synthetic heading");
  await addFigure(ad, { label: "Team members", value: 30, suffix: "+" });
  await addFigure(ad, { label: "Countries served", value: 9 });
  await addFigure(ad, { label: "Building since", value: 2014, kind: "year" });
  await save(ad);
  ok("saving three figures grants no approval (administrator ticks nothing and the row is not approved)", (await ad.locator('[data-figure-approval][data-state="approved"]').count()) === 0 && draftFigs(site).every((r) => r.approved === false && /^fg_/.test(r.id)));
  ok("the Approve buttons appear only for saved figures", (await ad.getByRole("button", { name: "Approve this saved figure" }).count()) === 3);
  let h = (await get("/")).text; ok("publishing nothing approved leaves the home page without a row", !/data-company-figures/.test(h));
  // Evidence with a sentinel actually present (restricted)
  await ad.locator('[data-figures-evidence] summary').click(); // staff-only supporting details are secondary: collapsed until opened
  await ad.locator('[data-field="_figures_evidence"] .adm-rep > div > button').first().evaluate((el) => el.click());
  const ev = ad.locator('[data-field="_figures_evidence"] .adm-rep-row').first();
  await ev.getByLabel("Figure label").fill("Team members"); await ev.getByLabel("Approval log reference").fill(SENTINEL);
  await save(ad);
  for (const l of ["Team members", "Countries served", "Building since"]) { await state(ad, l).getByRole("button", { name: "Approve this saved figure" }).click(); await sleep(900); }
  ok("an administrator approves each saved figure explicitly", (await ad.locator('[data-figure-approval][data-state="approved"]').count()) === 3 && draftFigs(site).every((r) => r.approved === true));
  ok("publish with approvals backed by the server ledger succeeds", await publish(ad));
  h = (await get("/")).text;
  ok("anonymous home: three items, heading, values, order and suffix exactly as entered", items(h) === 3 && /Synthetic heading/.test(strip(h)) && /30\+/.test(strip(h)) && /2014/.test(strip(h)) && strip(h).indexOf("Team members") < strip(h).indexOf("Countries served") && strip(h).indexOf("Countries served") < strip(h).indexOf("Building since"));
  const rsc = (await get("/", { RSC: "1" })).text, pub = sql(`select data::text from content_published where type='setting' and slug='site'`);
  ok(`sentinel evidence is actually in the draft, and absent from the anonymous table, HTML, RSC payload and public JSON`, sql(`select draft::text from content_items where id='${site}'`).includes(SENTINEL) && ![h, rsc, pub].some((x) => x.includes(SENTINEL) || /_figures_evidence|_figures_approved|source_ref/.test(x)));
  const anonRest = sql(`select count(*) from content_published where data::text like '%${SENTINEL}%'`);
  ok("no published row anywhere holds the sentinel", anonRest === "0");

  // rename + change value => approval cleared, live unchanged until publish, evidence follows the rename
  await open(ad, site);
  await fig(ad, 0).getByLabel(/^Label\*?$/).fill("Projects delivered"); await fig(ad, 0).getByLabel("Number or year").fill("99");
  await save(ad);
  ok("renaming AND changing the value clears the approval, shown in the editor straight after the save", /Changed since approval/.test(await state(ad, "Projects delivered").innerText()) && (await ad.locator("[role=alert], .adm-alert-error").first().innerText()).includes("approval") );
  ok("the evidence row followed the rename (same figure id)", /Projects delivered/.test(sql(`select draft->'_figures_evidence'->0->>'label' from content_items where id='${site}'`)));
  h = (await get("/")).text; ok("the live page is untouched by the draft (still three items, old label)", items(h) === 3 && /Team members/.test(strip(h)) && !/Projects delivered/.test(strip(h)));
  // Save-and-publish where the very same click withdraws an approval: the figure "Countries served" is approved; edit it and press publish at once.
  await fig(ad, 1).getByLabel("Short note (optional)").fill("edited then published in one click");
  const was = items((await get("/")).text);
  ok("Save and publish where the save withdraws an approval does not publish and keeps the warning", !(await publish(ad)) && /Nothing was published/.test(await ad.locator("body").innerText()) && was === items((await get("/")).text) && !/edited then published/.test(strip((await get("/")).text)));
  // re-approve the saved figure, publish
  for (const l of ["Projects delivered", "Countries served"]) { const bt = state(ad, l).getByRole("button", { name: "Approve this saved figure" }); if (await bt.count()) { await bt.click(); await sleep(900); } }
  ok("explicit approval works afterwards, and publish then succeeds", await publish(ad)); h = (await get("/")).text;
  ok("public home shows the renamed figure with the new value", items(h) === 3 && /Projects delivered/.test(strip(h)) && /\b99\b/.test(strip(h)) && !/Team members/.test(strip(h)));

  // unrelated edit keeps genuine approvals; reorder keeps them
  await open(ad, site); await ad.getByLabel("Heading above the figures (optional)").fill("Synthetic heading 2"); await save(ad);
  ok("an unrelated save keeps genuine approvals", draftFigs(site).every((r) => r.approved === true));
  await ad.locator('[data-field="company_figures"]').getByRole("button", { name: /Move .* row 2 up/ }).click(); await save(ad);
  ok("reordering keeps approvals with their figures", draftFigs(site).every((r) => r.approved === true) && draftFigs(site)[0].label === "Countries served");

  // out-of-editor write: the DATABASE withdraws the approval at the write itself (trigger content_items_a_site_approvals), so there is nothing left to refuse at publish
  sql(`update content_items set draft = jsonb_set(draft, '{company_figures,0,value}', '555') where id='${site}'`); // MODELS a direct database write that changes an approved claim
  const afterDirect = draftFigs(site);
  ok("a direct database write that changes an approved claim withdraws that approval at the write (database rule)", afterDirect[0].approved === false && afterDirect[1].approved === true);
  sql(`update content_items set draft = jsonb_set(draft, '{company_figures,0,approved}', 'true') where id='${site}'`); // MODELS a forged flag
  ok("a forged approved flag written directly is dropped by the database", draftFigs(site)[0].approved === false);
  await open(ad, site);
  ok("...the live page never showed the changed claim", items((await get("/")).text) === 3 && !/\b555\b/.test(strip((await get("/")).text)));
  ok("...and the editor shows the figure as needing approval, not approved", /Changed since approval|Waiting for approval|Not approved/.test(await state(ad, String(afterDirect[0].label)).innerText()));

  // ======= editor role =======
  await open(ed, site);
  ok("an editor sees no Approve button", (await ed.getByRole("button", { name: /^Approve/ }).count()) === 0 && /Only an administrator can approve/.test(await ed.locator("[data-approvals]").innerText()));
  const approvedBeforeEditor = draftFigs(site).filter((r) => r.approved === true).length;
  await fig(ed, 0).getByLabel("Short note (optional)").fill("synthetic note"); await save(ed);
  ok("an editor can edit and save; nothing becomes approved", draftFigs(site).filter((r) => r.approved === true).length <= approvedBeforeEditor && draftFigs(site)[0].approved === false);
  // two tabs: the stale one cannot save over or approve
  const ad2 = await (await b.newContext({ viewport: { width: 1280, height: 1000 } })).newPage(); await ad2.context().addCookies(await ad.context().cookies()); ad2.on("dialog", (d) => d.accept());
  await open(ad, site); await open(ad2, site);
  const approvedBeforeStale = draftFigs(site).filter((r) => r.approved === true).length;
  await fig(ad, 1).getByLabel("Short note (optional)").fill("tab A"); await save(ad);
  await state(ad2, "Countries served").getByRole("button", { name: "Approve this saved figure" }).click(); await sleep(900);
  ok("a stale second tab cannot approve (conflict, nothing approved)", /Reload|Someone saved/.test(await ad2.locator("body").innerText()) && draftFigs(site).filter((r) => r.approved === true).length <= approvedBeforeStale - 0 && draftFigs(site)[1].approved === false);
  await ad2.context().close();

  // revision restore never carries an approval
  const revs = Number(sql(`select count(*) from content_revisions where item_id='${site}'`));
  ok("revisions exist to restore from", revs > 1, String(revs));
  await open(ad, site);
  // approve one, then restore an older revision (which carried approved flags)
  await state(ad, "Countries served").getByRole("button", { name: "Approve this saved figure" }).click(); await sleep(900);
  await ad.getByRole("button", { name: /Restore/ }).first().click(); await ad.waitForLoadState("load"); await sleep(1500);
  await ad.waitForSelector("[data-approvals]");
  ok("restoring an old revision leaves every figure not approved", draftFigs(site).every((r) => r.approved === false) && (await ad.locator('[data-figure-approval][data-state="approved"]').count()) === 0);

  // fewer than two eligible => omitted entirely; withdraw => 0
  await open(ad, site);
  for (let i = 0; i < 3; i++) { const r = state(ad, ["Countries served", "Projects delivered", "Building since"][i]); if (await r.getByRole("button", { name: "Approve this saved figure" }).count()) { await r.getByRole("button", { name: "Approve this saved figure" }).click(); await sleep(900); } }
  ok("figures republished with three approvals", await publish(ad) && items((await get("/")).text) === 3);
  await open(ad, site); await fig(ad, 2).getByLabel("Visible on the homepage").click(); await save(ad); await publish(ad);
  ok("3 -> 2: two items render", items((await get("/")).text) === 2);
  await open(ad, site); await fig(ad, 1).getByLabel("Visible on the homepage").click(); await save(ad); await publish(ad);
  ok("2 -> 1 eligible: the row is omitted with no gap", !/data-company-figures/.test((await get("/")).text));

  // ======= PRIVACY (administrator) =======
  await open(ad, site);
  await ad.getByLabel("Privacy notice wording (optional draft)").fill(`${NOTICE}\n\nSynthetic paragraph.`);
  await save(ad);
  ok("a partial pair (notice only) cannot be approved: no Approve button", (await ad.getByRole("button", { name: "Approve the saved wording" }).count()) === 0);
  await ad.getByLabel("How long we keep enquiries (wording)").fill(RETAIN); await save(ad);
  ok("a complete saved pair offers explicit approval; nothing is approved by saving", (await ad.getByRole("button", { name: "Approve the saved wording" }).count()) === 1 && sql(`select coalesce(draft->>'privacy_status','provisional') from content_items where id='${site}'`) !== "approved");
  let pv = (await get("/privacy")).text;
  ok("unapproved custom wording is not shown publicly: provisional built-in notice, pending retention warning", /Provisional/.test(pv) && !pv.includes(NOTICE) && !pv.includes(RETAIN) && /retention period is to be confirmed/i.test(strip(pv)));
  await publish(ad); pv = (await get("/privacy")).text;
  ok("publishing the unapproved pair still shows the safe provisional fallback", /Provisional/.test(pv) && !pv.includes(NOTICE) && !pv.includes(RETAIN));
  await open(ad, site); await ad.getByRole("button", { name: "Approve the saved wording" }).click(); await sleep(900);
  ok("administrator approval of the saved pair", sql(`select draft->>'privacy_status' from content_items where id='${site}'`) === "approved");
  ok("publish", await publish(ad)); pv = (await get("/privacy")).text; const pt = strip(pv);
  ok("R1: custom notice AND distinct retention both render once; rights route intact; heading once; no Provisional banner", times(pt, new RegExp(NOTICE, "g")) === 1 && times(pt, new RegExp(RETAIN, "g")) === 1 && times(pt, /How long we keep it/g) === 1 && /Your requests/.test(pt) && /href="mailto:/.test(pv) && !/Provisional\./.test(pt) && /noindex/.test(pv), JSON.stringify({ n: times(pt, new RegExp(NOTICE, "g")), r: times(pt, new RegExp(RETAIN, "g")), h: times(pt, /How long we keep it/g), req: /Your requests/.test(pt), mail: /href="mailto:/.test(pv), banner: /Provisional\./.test(pt), ni: /noindex/.test(pv) }));
  ok("privacy keeps noindex and /project-brief keeps noindex with no canonical", /noindex/.test(pv) && !/rel="canonical"/.test((await get("/project-brief")).text));
  // edit approved retention, then Save and publish: approval withdrawn, warning kept, not published
  await open(ad, site); await ad.getByLabel("How long we keep enquiries (wording)").fill(RETAIN + " CHANGED");
  const pubd = await publish(ad);
  ok("R2: editing approved wording then Save and publish saves, withdraws approval, keeps the warning and does not publish", !pubd && /back to Provisional|Provisional/.test(await ad.locator("body").innerText()) && sql(`select draft->>'privacy_status' from content_items where id='${site}'`) === "provisional");
  ok("...the editor shows the authoritative status (not approved) and the live page is unchanged", /provisional/.test(await ad.locator("[data-privacy-approval]").getAttribute("data-state")) && (await get("/privacy")).text.includes(RETAIN) && !(await get("/privacy")).text.includes("CHANGED"));
  await save(ad).catch(() => {});
  ok("R2: saving again with the stale form cannot re-approve the changed pair", sql(`select draft->>'privacy_status' from content_items where id='${site}'`) === "provisional");
  // restore
  await ad.getByRole("button", { name: /Restore/ }).first().click(); await ad.waitForLoadState("load"); await sleep(1500);
  ok("restoring a revision that carried an approved privacy flag leaves it provisional", sql(`select draft->>'privacy_status' from content_items where id='${site}'`) === "provisional");
  // legacy approved without fingerprint
  sql(`update content_items set draft = (draft - '_privacy_text_hash') || '{"privacy_status":"approved"}'::jsonb where id='${site}'`); // MODELS a legacy / direct write
  ok("a direct write that sets the privacy notice to approved is turned back to Provisional by the database", sql(`select draft->>'privacy_status' from content_items where id='${site}'`) === "provisional");
  await open(ad, site); ok("...and the editor offers the explicit approval, not an approved notice", /provisional/.test(await ad.locator("[data-privacy-approval]").getAttribute("data-state")));
  // editor role cannot approve privacy
  await open(ed, site); ok("an editor sees no privacy approval button", (await ed.getByRole("button", { name: "Approve the saved wording" }).count()) === 0);

  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
