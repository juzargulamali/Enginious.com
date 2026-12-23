// Shared editor helpers for the Enhancement 05 suites (real admin/editor sessions on the LOCAL stand-ins). SYNTHETIC data only.
const { sql } = require("./lib-fixtures.cjs");
const BASE = process.argv.find((a) => /^https?:/.test(a)) || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PUB = /Save and (publish|update live page)/;
const get = async (path, headers) => { const r = await fetch(BASE + path, { redirect: "manual", headers }); return { status: r.status, text: await r.text() }; };
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
async function login(b, email, dialogs = true) { const c = await b.newContext({ viewport: { width: 1280, height: 1000 }, ...(process.env.REC_ADMIN && email.startsWith("admin") ? { recordVideo: { dir: process.env.REC_ADMIN, size: { width: 1280, height: 1000 } } } : {}) }); const p = await c.newPage(); if (dialogs) p.on("dialog", (d) => d.accept()); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }); return p; }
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
const items = (html) => (html.match(/class="cf-item"/g) || []).length;
/** Publish an item through its editor. */
async function publishItemUI(p, type, id) { await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title"); return publish(p); }
async function unpublishItemUI(p, type, id) { await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title"); await p.getByRole("button", { name: "Unpublish", exact: true }).click(); await p.waitForFunction(() => /Unpublished\./.test(document.body.innerText), null, { timeout: 20000 }); await sleep(700); }
/** Enter, approve and publish synthetic figures: [{label, value, kind?, suffix?, unit?}]. Administrator page. */
async function setFigures(ad, site, figs, extra = {}) {
  await open(ad, site);
  const cb = ad.getByLabel("Show the company figures row on the homepage"); if (!(await cb.isChecked())) await cb.check();
  if (extra.heading !== undefined) await ad.getByLabel("Heading above the figures (optional)").fill(extra.heading);
  for (const f of figs) await addFigure(ad, f);
  await save(ad);
  for (const f of figs) { const bt = state(ad, f.label).getByRole("button", { name: "Approve this saved figure" }); if (await bt.count()) { await bt.click(); await sleep(900); } }
  return publish(ad);
}
module.exports = { BASE, sleep, get, strip, login, status, open, save, publish, fig, addFigure, state, draftFigs, items, publishItemUI, unpublishItemUI, setFigures, PUB };
