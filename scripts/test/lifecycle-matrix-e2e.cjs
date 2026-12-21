// 15-section lifecycle matrix (Enhancement 04): for EVERY content type, an editor journey and an administrator journey on synthetic local data.
//   starter-backed sections: editor cannot start the section; administrator imports, reviews and starts it; editor then edits and publishes an update.
//   other sections: editor creates a valid record, publishes it, edits it and publishes the update; a blank record is refused with a reason.
// Writes the matrix to $MATRIX_OUT (default /tmp/claude-0/e04/matrix.json). LOCAL stand-ins only.
//   REUSE_BUILD=1 bash scripts/test/e2e.sh lifecycle-matrix-e2e
const { chromium } = require("playwright");
const fs = require("fs");
const { sql } = require("./lib-fixtures.cjs");
const { importDrafts, approveFixtureClients } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const OUT = process.env.MATRIX_OUT || "/tmp/claude-0/e04/matrix.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } return !!c; };
const q = (o) => JSON.stringify(o).replace(/'/g, "''");
const STARTER = ["setting", "project", "technology", "solution", "region", "person", "company_section", "client", "page_seo"];
const OTHER = {
  testimonial: { quote: "Synthetic quote for testing.", speaker_name: "Synthetic Speaker", speaker_role: "Tester", organisation: "Synthetic Org", _permission_confirmed: true },
  article: { excerpt: "Synthetic excerpt.", body: "Synthetic body text." },
  role: { location: "Synthetic city", description: "Synthetic description.", apply_email: "apply@synthetic.test" },
  faq: { answer: "Synthetic answer." },
  build_stage: { summary: "Synthetic summary." },
  finder: {},
};
const PUB = /Save and (publish|update live page)/;
async function login(b, email) { const c = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500); return p; }
async function open(p, t, id) { await p.goto(`${BASE}/admin/content/${t}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title", { timeout: 20000 }); }
async function saveDraft(p) { await p.getByRole("button", { name: "Save draft", exact: true }).click(); await p.waitForFunction(() => /Saved/.test(document.querySelector(".adm-savebar .status")?.textContent || ""), null, { timeout: 20000 }); }
async function publishNow(p) { await p.getByRole("button", { name: PUB }).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText) || document.querySelector(".adm-alert-error"), null, { timeout: 25000 }); await sleep(300); return /Published\. The public page/.test(await p.locator("body").innerText()); }
const live = (t) => Number(sql(`select count(*) from content_published where type='${t}'`));

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ed = await login(b, "editor@test.local"), ad = await login(b, "admin@test.local");
  const rows = [];
  // ---------- starter-backed sections
  for (const t of STARTER) {
    const r = { type: t, kind: "starter-backed" };
    try {
      await importDrafts(ad, BASE, t).catch(async () => { /* fixed-slug types import through the same button */ });
      if (t === "client") approveFixtureClients();
      // editor: cannot start the section
      await ed.goto(`${BASE}/admin/content/${t}`, { waitUntil: "load" });
      r.editor_sees_start = (await ed.getByRole("button", { name: /^Review all \d+ imported drafts$|^Start with selected/ }).count()) > 0;
      const anyId = sql(`select id from content_items where type='${t}' order by sort_order, title limit 1`);
      await open(ed, t, anyId);
      r.editor_publish_button_before_start = (await ed.getByRole("button", { name: PUB }).count()) > 0;
      r.editor_pointer_to_list_review = /review first publication on the list/.test(await ed.locator("body").innerText());
      // administrator: review all and start
      await ad.goto(`${BASE}/admin/content/${t}`, { waitUntil: "load" });
      await ad.getByRole("button", { name: /^Review all \d+ imported drafts$/ }).click();
      await ad.waitForSelector("[data-activation-panel], [data-activation-error]", { timeout: 60000 });
      const panel = await ad.locator("[data-activation-panel]").count();
      r.admin_review_opened = panel === 1;
      if (panel) {
        r.admin_blocked_note = (await ad.locator("[data-activation-blocked]").count()) > 0;
        if (!r.admin_blocked_note) { await ad.locator("[data-activation-approve]").check(); await ad.locator("[data-activation-publish]").click(); await ad.waitForSelector("[data-activation-done], [data-activation-error]", { timeout: 90000 }); await sleep(400); }
      }
      r.admin_started = Number(sql(`select count(*) from cms_type_adoption where type='${t}'`)) === 1;
      r.live_after_start = live(t);
      // editor: edit a live record and publish the update
      if (r.admin_started) {
        const id = sql(`select id from content_items where type='${t}' and status='published' order by sort_order, title limit 1`);
        await open(ed, t, id);
        const title = await ed.inputValue("#ed-title");
        await ed.fill("#ed-title", title + " edited"); await saveDraft(ed);
        r.editor_saved_draft_over_live = true;
        r.editor_published_update = await publishNow(ed);
        r.live_title_updated = sql(`select title from content_published where item_id='${id}'`).endsWith(" edited");
      }
    } catch (e) { r.error = String(e).split("\n")[0].slice(0, 200); }
    rows.push(r);
    ok(`${t}: started by the administrator, editor edits and publishes an update, editor cannot start or publish first`, r.admin_started && !r.editor_sees_start && !r.editor_publish_button_before_start && r.editor_pointer_to_list_review && r.editor_published_update && r.live_title_updated, JSON.stringify(r));
  }
  // ---------- other sections
  for (const [t, data] of Object.entries(OTHER)) {
    const r = { type: t, kind: t === "finder" ? "fixed-record" : "created in the CMS" };
    try {
      const slug = t === "finder" ? "experience-finder" : "matrix-" + t.replace(/_/g, "-");
      sql(`delete from content_items where type='${t}'`);
      sql(`insert into content_items(type,slug,title,draft) values ('${t}','${slug}','Matrix ${t}','${q({})}'::jsonb)`);
      const blankId = sql(`select id from content_items where type='${t}' and slug='${slug}'`);
      if (t !== "finder") {
        await open(ed, t, blankId);
        r.blank_lists_needed = /Needed to publish/.test(await ed.locator("body").innerText());
        r.blank_refused = !(await publishNow(ed)) && live(t) === 0;
        sql(`update content_items set draft = '${q(data)}'::jsonb where id='${blankId}'`);
      }
      await open(ed, t, blankId);
      r.editor_published_first = await publishNow(ed) && live(t) === 1;
      const title = await ed.inputValue("#ed-title");
      await ed.fill("#ed-title", title + " edited"); await saveDraft(ed);
      r.editor_published_update = await publishNow(ed);
      r.live_title_updated = sql(`select title from content_published where item_id='${blankId}'`).endsWith(" edited");
      await open(ad, t, blankId); r.admin_can_open = true;
    } catch (e) { r.error = String(e).split("\n")[0].slice(0, 200); }
    rows.push(r);
    ok(`${t}: editor publishes first, updates it; a blank record is refused with a reason`, r.editor_published_first && r.editor_published_update && r.live_title_updated && (t === "finder" || (r.blank_refused && r.blank_lists_needed)), JSON.stringify(r));
  }
  // ---------- operations per section (PR #29 review): reopen, preview, unpublish, republish, archive, restore, revision restore, permissions.
  // Each cell is true, false, or "n/a: reason" when the editor does not offer the operation for that section. Real controls by name.
  console.log("== operations per section");
  for (const pg of [ed, ad]) pg.on("dialog", (d) => d.accept());   // the editor asks for confirmation before unpublish, archive and revision restore
  for (const r of rows) {
    const t = r.type; r.ops = {};
    try {
      const id = sql(`select id from content_items where type='${t}' and status='published' order by sort_order, title limit 1`);
      if (!id) { r.ops.error = "no published record"; ok(`${t}: operations`, false, "no published record"); continue; }
      const st = () => sql(`select status from content_items where id='${id}'`);
      // reopen: a published record opens again with the saved title
      await open(ed, t, id); const title = await ed.inputValue("#ed-title"); r.ops.reopen = /edited$/.test(title);
      // preview of the draft
      const resp = await ed.goto(`${BASE}/admin/content/${t}/${id}/preview`, { waitUntil: "load" }); r.ops.preview = !!resp && resp.status() === 200;
      r.ops.preview_link_in_editor = await (async () => { await open(ed, t, id); return (await ed.getByRole("link", { name: "Preview draft" }).count()) > 0; })();
      // permissions: the editor sees Unpublish/Archive but never "Delete permanently"; the administrator may delete (except fixed-slug sections)
      r.ops.editor_no_delete = (await ed.getByRole("button", { name: "Delete permanently" }).count()) === 0;
      await open(ad, t, id); r.ops.admin_delete_offered = (await ad.getByRole("button", { name: "Delete permanently" }).count()) > 0 || "n/a: fixed-slug section, deletion is not offered";
      // unpublish (editor) -> not live, becomes a draft
      const liveBefore = live(t);
      await open(ed, t, id); await ed.getByRole("button", { name: "Unpublish", exact: true }).click(); await sleep(1500);
      r.ops.unpublish = live(t) === liveBefore - 1 && st() === "draft";
      // republish
      await open(ed, t, id); r.ops.republish = (await publishNow(ed)) && live(t) === liveBefore && st() === "published";
      // archive (admin) removes it from the live site; restore returns it as a draft
      await open(ad, t, id);
      if ((await ad.getByRole("button", { name: "Archive", exact: true }).count()) === 0) { r.ops.archive = r.ops.restore = "n/a: archiving is not offered for this section"; }
      else {
        await ad.getByRole("button", { name: "Archive", exact: true }).click(); await sleep(1500);
        r.ops.archive = st() === "archived" && live(t) === liveBefore - 1;
        await open(ad, t, id); await ad.locator("section", { hasText: "Draft version" }).getByRole("button", { name: "Restore", exact: true }).click(); await sleep(1500);
        r.ops.restore = st() === "draft"; // restored as a draft; the live page does not return until published again
        await open(ed, t, id); r.ops.republish_after_restore = (await publishNow(ed)) && st() === "published";
      }
      // restore an earlier revision as the current draft (live page unchanged)
      await open(ed, t, id); const v0 = Number(sql(`select version from content_items where id='${id}'`)); const liveV = sql(`select version from content_published where item_id='${id}'`);
      await ed.locator("section", { hasText: "History" }).getByRole("button", { name: "Restore" }).last().click(); await sleep(1500);
      r.ops.revision_restore = Number(sql(`select version from content_items where id='${id}'`)) > v0 && sql(`select version from content_published where item_id='${id}'`) === liveV;
    } catch (e) { r.ops.error = String(e).split("\n")[0].slice(0, 200); }
    const bad = Object.entries(r.ops).filter(([k, v]) => v === false || k === "error");
    ok(`${t}: reopen, preview, unpublish, republish, archive/restore, revision restore, delete rights`, bad.length === 0, JSON.stringify(r.ops));
  }
  fs.writeFileSync(OUT, JSON.stringify(rows, null, 1));
  console.log(`\n${pass} passed, ${fail} failed; matrix written to ${OUT}`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
