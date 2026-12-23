// BriefMenu accessible name, description and behaviour (QA erratum for PR #32: axe button-name on .bm-btn). Local build, synthetic fixtures only.
// Asserts by ROLE and NAME (accessibility tree), runs axe on the seven Phase 6 routes, and checks aria-expanded, panel linkage, Escape, focus return, pointer.
// usage: node scripts/test/brief-a11y-e2e.cjs <axe-dir>   (app on :3300 after seed-rich.cjs; <axe-dir>/node_modules/axe-core installed)
const { chromium } = require("playwright"); const fs = require("fs");
const BASE = "http://localhost:3300", AX = process.argv[2]; const axe = fs.readFileSync(require.resolve(AX + "/node_modules/axe-core/axe.min.js"), "utf8");
let pass = 0, fail = 0; const ok = (c, m, d = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"} ${m}${d ? " :: " + d : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(); console.log(`Chromium ${b.version()}, axe ${require(AX + "/node_modules/axe-core/package.json").version}; rules run: button-name, aria-valid-attr-value, aria-allowed-attr, aria-hidden-focus, aria-required-attr, duplicate-id-aria, label, link-name, image-alt, color-contrast (none disabled)`);
  const html = await (await fetch(BASE + "/work")).text(); const slug = (html.match(/href="\/work\/([a-z0-9-]+)"/) || [])[1];
  const ROUTES = ["/", "/work", "/work/" + slug, "/uae", "/contact", "/experience-finder", "/technologies"];
  const RULES = ["button-name", "aria-valid-attr-value", "aria-allowed-attr", "aria-hidden-focus", "aria-required-attr", "duplicate-id-aria", "label", "link-name", "image-alt", "color-contrast"];
  const open = async (w, state, path = "/technologies", extra = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: 900 }, ...extra }); await c.addInitScript((st) => { localStorage.setItem("enginious-consent-v1", "denied");
      if (st.own) localStorage.setItem("enginious.brief.v1", JSON.stringify(st.own)); if (st.ref) sessionStorage.setItem("enginious.enquiry.ref", JSON.stringify({ slug: st.ref })); }, state);
    const p = await c.newPage(); await p.goto(BASE + path, { waitUntil: "load" }); await sleep(700); return { c, p }; };
  const techs = (await (await fetch(BASE + "/technologies")).text()).match(/\/technologies\/([a-z0-9-]+)/g)?.map((x) => x.split("/").pop()).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3) || [];
  const STATES = { empty: {}, saved: { own: techs }, "reference-only": { ref: slug } };
  // 1. accessible role/name/description per state and width (full header at 1440, compact at 390, label-hidden layouts around 1100 to 1500 with container queries)
  for (const w of [320, 390, 768, 1024, 1280, 1440, 1920]) for (const [sn, st] of Object.entries(STATES)) {
    const { c, p } = await open(w, st); const btn = p.getByRole("button", { name: /Saved ideas/ });
    const n = await btn.count(); ok(n === 1, `${w}px ${sn}: exactly one button named "Saved ideas" by role and name`, String(n));
    if (n === 1) {
      const name = await btn.evaluate((e) => e.getAttribute("aria-label")); ok(name === "Saved ideas", `${w}px ${sn}: stable accessible name`, String(name));
      const dd = await btn.evaluate((e) => { const id = e.getAttribute("aria-describedby"); return id ? { id, text: document.getElementById(id)?.textContent || "" } : null; });
      if (sn === "empty") ok(dd === null, `${w}px empty: no description and no badge`);
      else ok(!!dd && dd.text.length > 3 && (sn === "saved" ? /selected/.test(dd.text) : /Reference project|from /.test(dd.text)), `${w}px ${sn}: one description available`, dd ? dd.text : "none");
      const visible = await btn.evaluate((e) => { const l = e.querySelector(".bm-lbl"); return !!l && getComputedStyle(l).display !== "none"; });
      const dup = await btn.evaluate((e) => [...e.querySelectorAll("[aria-label]")].length + [...e.querySelectorAll("[data-brief-badge]")].filter((x) => x.getAttribute("aria-hidden") !== "true").length);
      ok(dup === 0, `${w}px ${sn}: no inner label or badge announced a second time`);
      if (sn === "saved") ok((await p.locator("[data-brief-badge]").innerText()).trim().length > 0, `${w}px saved: the visible count is still shown`, `label visible=${visible}`);
      const ax = await p.evaluate(axe).then(() => p.evaluate((r) => window.axe.run(document.querySelector("header") || document, { runOnly: r }), RULES));
      ok(ax.violations.length === 0, `${w}px ${sn}: axe on the header reports nothing`, ax.violations.map((v) => v.id + "x" + v.nodes.length).join(","));
    }
    await c.close(); }
  // 2. behaviour: expanded/collapsed, linkage, Escape, focus return, keyboard and pointer (full and compact)
  for (const [w, label] of [[1440, "full"], [390, "compact"]]) for (const sn of ["empty", "saved"]) {
    const { c, p } = await open(w, STATES[sn]); const btn = p.getByRole("button", { name: /Saved ideas/ });
    ok((await btn.getAttribute("aria-expanded")) === "false" && !(await btn.getAttribute("aria-controls")), `${label} ${sn}: collapsed has aria-expanded=false and no dangling aria-controls`);
    await btn.focus(); await p.keyboard.press("Enter"); await sleep(250);
    const ctl = await btn.getAttribute("aria-controls"); const panel = ctl ? p.locator("#" + ctl) : null;
    ok((await btn.getAttribute("aria-expanded")) === "true" && !!panel && (await panel.count()) === 1, `${label} ${sn}: Enter expands, aria-controls points at the open panel`, String(ctl));
    ok((await p.getByRole("region", { name: "Your saved ideas" }).count()) === 1, `${label} ${sn}: the panel is a named region`);
    await p.keyboard.press("Escape"); await sleep(200);
    ok((await btn.getAttribute("aria-expanded")) === "false" && (await p.evaluate(() => document.activeElement?.classList.contains("bm-btn"))), `${label} ${sn}: Escape closes and returns focus to the button`);
    await p.keyboard.press("Space"); await sleep(200); ok((await btn.getAttribute("aria-expanded")) === "true", `${label} ${sn}: Space expands`);
    const ax = await p.evaluate((r) => window.axe ? window.axe.run(document, { runOnly: r }) : null, RULES).catch(() => null); if (!ax) await p.evaluate(axe); const ax2 = await p.evaluate((r) => window.axe.run(document, { runOnly: r }), RULES);
    ok(ax2.violations.length === 0, `${label} ${sn}: axe with the panel open reports nothing`, ax2.violations.map((v) => v.id + "x" + v.nodes.length).join(","));
    await p.mouse.click(5, 600); await sleep(250); ok((await btn.getAttribute("aria-expanded")) === "false", `${label} ${sn}: an outside pointer click closes`);
    await btn.click(); await sleep(250); ok((await btn.getAttribute("aria-expanded")) === "true", `${label} ${sn}: pointer click expands`);
    await c.close(); }
  // 3. enlarged type: browser text zoom 200% equivalent via a larger root font size
  for (const sn of ["empty", "saved"]) { const { c, p } = await open(1280, STATES[sn]); await p.addStyleTag({ content: "html{font-size:200% !important}" }); await sleep(300);
    ok((await p.getByRole("button", { name: /Saved ideas/ }).count()) === 1, `enlarged type ${sn}: still one named button`);
    const ax = await p.evaluate(axe).then(() => p.evaluate((r) => window.axe.run(document, { runOnly: r.filter((x) => x !== "color-contrast") }), RULES)); ok(ax.violations.length === 0, `enlarged type ${sn}: axe reports nothing`, ax.violations.map((v) => v.id).join(",")); await c.close(); }
  // 4. axe on the same seven routes (the Phase 6 set), empty and saved, desktop and phone
  for (const w of [1440, 390]) for (const path of ROUTES) for (const sn of ["empty", "saved"]) { const { c, p } = await open(w, STATES[sn], path); await p.evaluate(axe);
    const ax = await p.evaluate((r) => window.axe.run(document, { runOnly: r }), RULES); ok(ax.violations.length === 0, `axe ${w}px ${path} (${sn})`, ax.violations.map((v) => v.id + "x" + v.nodes.length + "[" + v.nodes[0].target.join(" ") + "]").join(" ")); await c.close(); }
  await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(2); });
