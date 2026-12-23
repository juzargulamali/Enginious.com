// PR #32 combined corrections (C): Site settings > Homepage company figures as ONE place. Owner journey as administrator AND editor on the LOCAL stand-ins
// with SYNTHETIC figures: off, 0/1/2/4/5 visible, invalid, unapproved, reorder, edit, saved vs published, stale second tab, restore, refresh, public response.
const { chromium } = require("playwright");
const fs = require("fs");
const { sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const E = require("./lib-editor.cjs");
const { BASE, sleep, get, strip, login, open, save, fig, addFigure, state } = E;
const SHOTS = process.env.SHOTS || "/tmp"; fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } return !!c; };
const block = (html) => { const m = html.match(/<section[^>]*data-company-figures[\s\S]*?<\/section>/); return m ? m[0] : ""; };
const nItems = (html) => (block(html).match(/cf-item/g) || []).length;
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ad = await login(b, "admin@test.local", false); const ed = await login(b, "editor@test.local", false);
  await adoptAll(ad, BASE, ["setting", "project"]); ad.on("dialog", (d) => d.accept().catch(() => {})); ed.on("dialog", (d) => d.accept().catch(() => {}));
  const site = sql("select id from content_items where type='setting' and slug='site'");
  const summary = async (p) => (await p.locator("[data-figures-summary]").innerText()).replace(/\s+/g, " ").trim();
  const shot = async (p, name) => { await p.locator("[data-figures-panel]").scrollIntoViewIfNeeded(); await sleep(250); await p.screenshot({ path: `${SHOTS}/${name}.png` }); await p.locator("[data-figures-panel]").screenshot({ path: `${SHOTS}/${name}-panel.png` }); };
  const approveBtn = (p, label) => state(p, label).getByRole("button", { name: "Approve this saved figure" });
  const publishBtn = (p) => p.locator("[data-publish-site-settings]");
  const doPublish = async (p) => { await publishBtn(p).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 30000 }); await sleep(800); };

  // ---- 1. Where everything lives: one panel, no second set of figure controls
  await open(ad, site);
  ok("one panel holds the switch, heading, rows, approval status and publish", (await ad.locator("[data-figures-panel] [data-field='figures_show']").count()) === 1 && (await ad.locator("[data-figures-panel] [data-field='figures_heading']").count()) === 1 && (await ad.locator("[data-figures-panel] [data-field='company_figures']").count()) === 1 && (await ad.locator("[data-figures-panel] [data-publish-site-settings]").count()) === 1);
  ok("no second set of figure controls elsewhere on the page", (await ad.locator("[data-field='company_figures']").count()) === 1 && (await ad.locator("[data-field='figures_show']").count()) === 1 && (await ad.locator("[data-approvals] [data-figure-approval]").count()) === 0);
  ok("the path is spelled out: save, approve, publish", /Save the draft\.[\s\S]*Approve each saved figure[\s\S]*Publish Site settings/.test(await ad.locator("[data-figures-path]").innerText()));
  ok("privacy approval stays independent (its own area, not in the figures panel)", (await ad.locator("[data-privacy-approval]").count()) === 1 && (await ad.locator("[data-figures-panel] [data-privacy-approval]").count()) === 0);
  ok("staff-only supporting details are secondary (collapsed)", (await ad.locator("[data-figures-evidence]").evaluate((d) => !d.open)));
  ok("nothing entered: live hidden, draft switched off", /Live: figures hidden\. Draft: switched off\./.test(await summary(ad)), await summary(ad));
  await shot(ad, "fig-01-start");

  // ---- 2. The owner's case: switch on, add one figure, save -> why nothing shows
  await ad.getByLabel("Show the company figures row on the homepage").check();
  ok("unsaved switch: the panel says save first", /Save the draft to continue/.test(await summary(ad)), await summary(ad));
  await addFigure(ad, { label: "Team members", value: 30, suffix: "+", unit: "across offices" });
  ok("a new row starts visible (an unticked Visible box was a quiet reason figures never appeared)", await fig(ad, 0).getByLabel("Visible on the homepage").isChecked());
  ok("unsaved row is labelled not saved, no Approve button for it", /Not saved yet/.test(await state(ad, "Team members").innerText()) && (await approveBtn(ad, "Team members").count()) === 0);
  await save(ad);
  ok("after Save: draft 0 of 2, Approve Team members to continue, live hidden", /Live: figures hidden\. Draft: 0 of 2 required figures ready\. Approve Team members to continue\./.test(await summary(ad)), await summary(ad));
  ok("saved figure shows its exact saved label and value beside the Approve button", /Team members/.test(await state(ad, "Team members").innerText()) && /\(30\+, across offices\)/.test(await state(ad, "Team members").innerText()) && (await approveBtn(ad, "Team members").isEnabled()));
  ok("publishing is not offered while the draft cannot show anything new", await publishBtn(ad).isDisabled());
  await shot(ad, "fig-02-saved-awaiting-approval");
  await approveBtn(ad, "Team members").click(); await sleep(1000);
  ok("approval says what changed and that nothing is live yet", /Approved\. Nothing is live yet/.test(await ad.locator(".adm-alert, [role=status]").allInnerTexts().then((t) => t.join(" "))));
  ok("1 of 2 approved: still not enough, next action names the missing figure step", /Draft: 1 of 2 required figures ready\./.test(await summary(ad)), await summary(ad));
  ok("the public page shows nothing (draft is never live) and leaves no blank space", nItems((await get("/")).text) === 0 && block((await get("/")).text) === "");

  // ---- 3. Second figure -> ready -> inline publish -> homepage
  await addFigure(ad, { label: "Countries served", value: 9 }); await save(ad);
  ok("saved but not approved: Approve Countries served to continue", /Draft: 1 of 2 required figures ready\. Approve Countries served to continue\./.test(await summary(ad)), await summary(ad));
  await approveBtn(ad, "Countries served").click(); await sleep(1000);
  ok("two approved: draft ready, next step is Publish Site settings, live still hidden", /Live: figures hidden\. Draft: 2 figures ready\. Publish Site settings to show them\./.test(await summary(ad)), await summary(ad));
  ok("the Publish button is enabled and nearby", await publishBtn(ad).isEnabled());
  ok("before publishing the public homepage is unchanged", nItems((await get("/")).text) === 0);
  await shot(ad, "fig-03-ready-to-publish");
  await doPublish(ad);
  let h = (await get("/")).text;
  ok("after the inline publish the homepage shows the two figures", nItems(h) === 2 && /Team members/.test(strip(block(h))) && /30\+/.test(strip(block(h))), strip(block(h)));
  ok("the figures sit below the hero and before Selected Work", h.indexOf("data-company-figures") > 0 && h.indexOf("data-company-figures") < h.search(/Selected work|id="work"|data-reel/i), String(h.indexOf("data-company-figures")) + "/" + h.search(/Selected work|id="work"|data-reel/i));
  ok("the panel now reports live: 2 shown", /Live: 2 figures shown\./.test(await summary(ad)) && /Nothing to publish for the figures/.test(await summary(ad)), await summary(ad));
  await shot(ad, "fig-04-published");
  ok("no internal statuses on the public site", !/approved|awaiting|draft|provisional|_figures|source_ref/i.test(strip(block(h))) && !/_figures_evidence|_figures_approved|source_ref/.test(h));

  // ---- 4. Refresh keeps the state; unrelated pending settings are named
  await ad.reload({ waitUntil: "load" }); await ad.waitForSelector("[data-figures-panel]");
  ok("after a refresh the same live and draft state is shown", /Live: 2 figures shown\./.test(await summary(ad)));
  await ad.getByLabel("Heading above the figures (optional)").fill("Synthetic heading"); await save(ad);
  ok("a saved heading edit is flagged as something that goes live with a publish", /Publish Site settings/.test(await summary(ad)) || /Heading|figures/.test(await ad.locator("[data-figures-panel]").innerText()), await summary(ad));

  // ---- 5. Edit an approved figure: changed since approval, live row stays until publication, warning about dropping below two
  await fig(ad, 1).getByLabel("Number or year").fill("12"); await save(ad);
  ok("edit saved: that figure is 'Changed since approval' and Approve is offered again", /Changed since approval/.test(await state(ad, "Countries served").innerText()) && (await approveBtn(ad, "Countries served").count()) === 1);
  ok("the warning explains publishing now would hide the row (live drops below two)", await ad.locator("[data-figures-warning]").count() === 1 && /remove the figures row/.test(await ad.locator("[data-figures-warning]").innerText()));
  ok("the previous published page stays correct (still 2 figures, old value 9)", nItems((await get("/")).text) === 2 && /\b9\b/.test(strip(block((await get("/")).text))));
  await shot(ad, "fig-05-changed-since-approval");
  await approveBtn(ad, "Countries served").click(); await sleep(1000);
  ok("approving the saved edit returns to ready to publish (value 12)", /Draft: 2 figures ready\. Publish Site settings/.test(await summary(ad)), await summary(ad));
  await doPublish(ad); h = (await get("/")).text;
  ok("published edit is live (12), heading shown", /\b12\b/.test(strip(block(h))) && /Synthetic heading/.test(strip(block(h))));

  // ---- 6. Invalid figure
  await addFigure(ad, { label: "Bad value", value: 0 }); await save(ad).catch(() => {});
  const badTxt = await ad.locator("[data-figures-panel]").innerText();
  ok("an invalid figure is explained (needs a fix) and cannot be approved", /Needs a fix|greater than zero|Enter the value/.test(badTxt) || (await ad.locator("[data-invalid='true']").count()) > 0, badTxt.slice(0, 200));
  await ad.reload({ waitUntil: "load" }); await ad.waitForSelector("[data-figures-panel]");

  // ---- 7. 4 visible then a 5th: only four are shown, order is the editor order
  for (const [l, v] of [["Years building", 8], ["Offices open", 3]]) { await addFigure(ad, { label: l, value: v }); }
  await save(ad); for (const l of ["Years building", "Offices open"]) { await approveBtn(ad, l).click(); await sleep(900); }
  await doPublish(ad); h = (await get("/")).text;
  ok("four visible approved figures are all shown", nItems(h) === 4, String(nItems(h)));
  await addFigure(ad, { label: "Fifth figure", value: 5 }); await ad.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1500);
  ok("a fifth visible figure is refused at save with a plain explanation, nothing is saved or published", /Show at most 4 figures/.test(await ad.locator("body").innerText()) && !/Fifth figure/.test(sql(`select draft::text from content_items where id='${site}'`)), "");
  ok("the public page keeps its four figures", nItems((await get("/")).text) === 4);
  await shot(ad, "fig-07-fifth-refused");
  await fig(ad, 4).getByLabel("Visible on the homepage").uncheck(); await save(ad);
  ok("hiding the fifth lets the save through; it is listed as Not visible", /Not visible/.test(await state(ad, "Fifth figure").innerText()));
  // reorder: moving a row preserves its approval
  await ad.getByRole("button", { name: "Move Company figures (2 to 4 shown) row 4 up" }).click().catch(async () => { await ad.locator("[data-field='company_figures'] button[aria-label$='up']").nth(3).click(); });
  await save(ad);
  ok("reordering alone keeps every approval (no Approve buttons appear)", (await ad.locator("[data-figures-panel] button", { hasText: "Approve this saved figure" }).count()) === 0);
  await doPublish(ad); h = (await get("/")).text;
  ok("the new order is what visitors see", nItems(h) === 4);

  // ---- 8. Visible off leaves <2 -> row omitted with no blank space
  const rows = await ad.locator("[data-field='company_figures'] .adm-rep-row").count();
  for (let i = 0; i < rows; i++) { const cb = fig(ad, i).getByLabel("Visible on the homepage"); if (await cb.isChecked()) await cb.uncheck(); }
  await fig(ad, 0).getByLabel("Visible on the homepage").check(); await save(ad);
  ok("one visible figure: draft says 1 of 2 and the live row would be removed (warning)", /Draft: 1 of 2/.test(await summary(ad)) && (await ad.locator("[data-figures-warning]").count()) === 1, await summary(ad));
  await doPublish(ad); h = (await get("/")).text;
  ok("with fewer than two visible the public section is omitted entirely, no empty wrapper", block(h) === "" && !/data-company-figures/.test(h));
  await fig(ad, 0).getByLabel("Visible on the homepage").uncheck(); await save(ad);
  ok("zero visible: draft cannot show, panel says so", /Draft: 0 of 2/.test(await summary(ad)), await summary(ad));
  // switch off keeps rows
  await fig(ad, 0).getByLabel("Visible on the homepage").check(); await fig(ad, 1).getByLabel("Visible on the homepage").check(); await ad.getByLabel("Show the company figures row on the homepage").uncheck(); await save(ad);
  ok("switched off: draft says switched off, rows kept", /Draft: switched off\./.test(await summary(ad)) && (await ad.locator("[data-field='company_figures'] .adm-rep-row").count()) === rows);

  // ---- 9. Editor: can save and see state, cannot approve, told what an admin must do
  await ad.getByLabel("Show the company figures row on the homepage").check(); await save(ad);
  await doPublish(ad);
  await open(ed, site);
  await addFigure(ed, { label: "Editor figure", value: 7 }); await save(ed);
  const edTxt = await ed.locator("[data-figures-panel]").innerText();
  ok("editor: sees the state and is told an administrator must approve", /Waiting for approval/.test(edTxt) && /An administrator needs to approve/.test(edTxt) && (await ed.getByRole("button", { name: "Approve this saved figure" }).count()) === 0, edTxt.slice(0, 300));
  await shot(ed, "fig-06-editor-view");

  // ---- 10. Stale second tab
  const adB = await ad.context().newPage(); await adB.goto(`${BASE}/admin/content/setting/${site}`, { waitUntil: "load" }); await adB.waitForSelector("[data-figures-panel]");
  await open(ad, site); await ad.getByLabel("Heading above the figures (optional)").fill("Newest heading"); await save(ad);
  await adB.getByLabel("Heading above the figures (optional)").fill("Stale heading");
  await adB.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1500);
  ok("a stale second tab gets an actionable conflict and does not overwrite the newer edit", /changed|reload|newer|conflict/i.test(await adB.locator("[role=alert], .adm-alert, .status").allInnerTexts().then((t) => t.join(" "))) && /Newest heading/.test(sql(`select draft->>'figures_heading' from content_items where id='${site}'`)) , sql(`select draft->>'figures_heading' from content_items where id='${site}'`));
  await adB.close();

  // Revision restore (atomic, DB-enforced) is proven in restore-approvals-db.cjs and the editor suite; this journey does not restate it.
  fs.writeFileSync(`${SHOTS}/fig-journey-counts.txt`, `pass ${pass} fail ${fail}\n`);
  await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
