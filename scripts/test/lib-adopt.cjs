// Shared helper for the e2e suites: the explicit reviewed publishing step of the starter-content import (administrator only).
async function importDrafts(p, BASE, type) {
  await p.goto(`${BASE}/admin/content/${type}`, { waitUntil: "load" });
  p.once("dialog", (d) => d.accept());
  const btn = p.getByRole("button", { name: "Import starter content as drafts" });
  if (!(await btn.count())) { await p.waitForSelector("table.adm-table", { timeout: 30000 }); return; } // already imported: nothing to do (lets a fixture script be re-run)
  await btn.click();
  await p.waitForSelector("table.adm-table", { timeout: 30000 });
}
// Local fixture only: the starter clients are stand-ins, so the name and logo permissions a real client needs are recorded here by local SQL.
const approveFixtureClients = () => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c",
  `update content_items set draft = draft || '{"_display_approved":true,"_logo_approved":true}'::jsonb where type = 'client'`]);
const FULL_REVIEW = /^Review all \d+ imported drafts$/;
async function openFullReview(p) { await p.getByRole("button", { name: FULL_REVIEW }).click(); await p.waitForSelector("[data-activation-panel], [data-activation-error]", { timeout: 60000 }); }
async function reviewAndPublish(p, BASE, type) {
  if (type === "client") approveFixtureClients();
  await p.goto(`${BASE}/admin/content/${type}`, { waitUntil: "load" });
  // Section-wide review (Enhancement 04 wording): "Review all N imported drafts" -> approve -> "Publish N and switch to the CMS".
  await p.getByRole("button", { name: /^Review all \d+ imported drafts$/ }).click();
  await p.waitForSelector("[data-activation-panel]", { timeout: 60000 });
  await p.locator("[data-activation-approve]").check();
  await p.locator("[data-activation-publish]").click();
  await p.waitForSelector("[data-activation-done]", { timeout: 60000 });
}
async function adoptAll(p, BASE, types) { for (const t of types) { await importDrafts(p, BASE, t); await reviewAndPublish(p, BASE, t); } }
module.exports = { FULL_REVIEW, openFullReview, importDrafts, reviewAndPublish, adoptAll, approveFixtureClients };
