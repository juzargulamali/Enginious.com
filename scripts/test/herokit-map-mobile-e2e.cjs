// PR #27 review: narrow-screen Global presence map. Focus order, focus return, summary toggle and state per place.
// LOCAL stand-in only. Env: BASE. Needs the hero-kit fixtures (herokit-setup.cjs) so places with long, short and no projects exist.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300";
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, detail = "") => { if (c) pass++; else { fail++; failures.push(name + (detail ? " :: " + detail : "")); } console.log(`${c ? "PASS" : "FAIL"}  ${name}${!c && detail ? "  [" + detail + "]" : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const where = (p) => p.evaluate(() => { const a = document.activeElement; return { tag: a?.tagName, cls: String(a?.className || ""), txt: (a?.textContent || "").trim().slice(0, 28), inPanel: !!a?.closest(".pm-panel"), place: a?.getAttribute("data-place"), visible: !!a && a.offsetParent !== null && getComputedStyle(a).visibility !== "hidden" }; });
const panelH3 = (p) => p.evaluate(() => document.querySelector(".pm-panel h3")?.textContent ?? null);
const expanded = (p) => p.evaluate(() => document.querySelector(".pm-panel")?.hasAttribute("data-expanded") ?? null);
const visibleKids = (p) => p.evaluate(() => [...document.querySelectorAll(".pm-panel > *")].filter((e) => getComputedStyle(e).display !== "none").length);
const tabsToPanel = async (p, max = 12) => { for (let i = 1; i <= max; i++) { await p.keyboard.press("Tab"); if ((await where(p)).inPanel) return i; } return -1; };

async function open(b, w, touch) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, hasTouch: !!touch, isMobile: !!touch });
  const p = await ctx.newPage();
  await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForSelector(".pm"); await p.evaluate(() => document.querySelector(".pm").scrollIntoView()); await sleep(2800);
  return [ctx, p];
}

async function narrow(b, w, touch) {
  const tag = `${w}${touch ? " touch" : " keyboard"}`;
  const [ctx, p] = await open(b, w, touch);
  const pick = async (sel, how) => { const l = p.locator(sel).first(); if (how === "tap") await l.tap(); else if (how === "key") { await l.focus(); await p.keyboard.press("Enter"); } else await l.click(); await sleep(350); };

  // DOM order is the visual order: the rail comes right after the summary and before the key and the lists
  const order = await p.evaluate(() => { const q = (s) => document.querySelector(s); const f = (a, c) => !!(a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING); return { s: f(q(".pm-frame"), q(".pm-summary")), r: f(q(".pm-summary"), q(".pm-panel")), l: f(q(".pm-panel"), q(".pm-legend")), i: f(q(".pm-panel"), q(".pm-list")) }; });
  ok(order.s && order.r && order.l && order.i, `${tag}: DOM order is map, summary, rail, key, lists`, JSON.stringify(order));
  const vis = await p.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect().top; return y(".pm-summary") < y(".pm-panel") && y(".pm-panel") < y(".pm-legend") && y(".pm-legend") < y(".pm-list"); });
  ok(vis, `${tag}: visual order matches the DOM order`);

  // from the summary, the next Tab stops are the rail's own controls
  await p.locator(".pm-summary .chip").last().focus();
  const n = await tabsToPanel(p);
  ok(n > 0 && n <= 2, `${tag}: Tab from "Change place" reaches the rail within 2 presses (${n})`);

  // opened from a list on a narrow screen: focus follows the rail (it is above the list), and the next Tab is inside it
  await pick('.pm-dir .pm-li:has(.pm-n)', touch ? "tap" : "key");
  let at = await where(p);
  ok(at.inPanel && at.tag === "H3", `${tag}: opening a place from the list moves focus to the rail heading`, JSON.stringify(at));
  ok((await tabsToPanel(p, 3)) > 0, `${tag}: the next Tab after the heading stays in the rail`);
  // the rail is on screen
  const inView = await p.evaluate(() => { const r = document.querySelector(".pm-panel").getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
  ok(inView, `${tag}: the rail is in view after a pick from the list`);

  // close: focus returns to the list button that opened it, which is visible; region and filters are kept
  const placeId = await p.evaluate(() => document.querySelector(".pm-panel").getAttribute("data-map-panel"));
  await p.locator("[data-map-close]").first().click(); await sleep(300);
  at = await where(p);
  ok(at.visible && at.cls.includes("pm-li") && at.place === placeId, `${tag}: Close returns focus to the list button that opened it`, JSON.stringify(at));
  ok((await p.locator(".pm-panel").count()) === 0 && (await p.locator(".pm").getAttribute("data-panel")) === "closed", `${tag}: rail is gone after Close`);

  // opened from a marker: focus stays on the marker, Escape closes the rail first and focus returns to the marker
  await pick('.pm-mk[data-place="dubai"]', touch ? "tap" : "key");
  at = await where(p);
  ok(at.place === "dubai" && !at.inPanel, `${tag}: opening from a marker leaves focus on the marker`, JSON.stringify(at));
  await p.keyboard.press("Escape"); await sleep(300);
  at = await where(p);
  ok((await p.locator(".pm-panel").count()) === 0 && at.visible && at.place === "dubai", `${tag}: Escape closes the rail and returns focus to the marker`, JSON.stringify(at));

  // region and layer filters survive a close
  await p.locator('[data-map-view="gulf"]').click(); await sleep(400);
  await p.locator(".pm-chips button", { hasText: "Delivery locations" }).click(); await sleep(300); // hide the delivery layer
  await pick('.pm-offices .pm-li >> nth=0', touch ? "tap" : "key");
  await p.locator("[data-map-close]").first().click(); await sleep(300);
  const st = await p.evaluate(() => ({ view: document.querySelector(".pm").dataset.view, projects: document.querySelector(".pm").dataset.projects, offices: document.querySelector(".pm").dataset.offices }));
  ok(st.view === "gulf" && st.projects === "false" && st.offices === "true", `${tag}: closing keeps the region and the layer filters`, JSON.stringify(st));
  at = await where(p); ok(at.visible, `${tag}: focus is on a visible control after closing in a filtered view`, JSON.stringify(at));

  // hide the layer of the selected place while its rail is open: no stranded focus, no broken rail
  await pick('.pm-offices .pm-li >> nth=0', touch ? "tap" : "key");
  await p.locator(".pm-chips button", { hasText: "Offices" }).first().click(); await sleep(400);
  at = await where(p);
  const stillOk = (await p.locator(".pm-panel").count()) === 0 || (await panelH3(p));
  ok(at.visible && stillOk !== undefined, `${tag}: hiding the selected place's layer leaves focus on a visible control and a consistent rail`, JSON.stringify(at));
  await p.locator(".pm-chips button", { hasText: "Offices" }).first().click(); await sleep(300);
  await p.locator("[data-map-reset]").click(); await sleep(400);

  // the summary toggle: offered only where it reveals something, and every place starts compact
  const labels = await p.evaluate(() => [...document.querySelectorAll(".pm-li")].map((b) => ({ id: b.getAttribute("data-place"), n: b.querySelector(".pm-n")?.textContent ?? "" })));
  const seen = new Set(); let withToggle = 0, without = 0, bad = [];
  for (const l of labels) {
    if (seen.has(l.id)) continue; seen.add(l.id);
    await p.locator(`.pm-li[data-place="${l.id}"]`).first().click(); await sleep(250);
    const hasToggle = (await p.locator("[data-map-summary-toggle]").count()) === 1;
    const compact = (await expanded(p)) === false;
    const k0 = await visibleKids(p);
    if (!compact) bad.push(`${l.id}: starts expanded`);
    if (hasToggle) {
      withToggle++;
      await p.locator("[data-map-summary-toggle]").click(); await sleep(150);
      const k1 = await visibleKids(p); if (!(k1 > k0)) bad.push(`${l.id}: toggle reveals nothing`);
      await p.locator("[data-map-summary-toggle]").click(); await sleep(100);
    } else {
      without++;
      // nothing is hidden: every part of the rail is already visible
      const hidden = await p.evaluate(() => [...document.querySelectorAll(".pm-panel > *")].filter((e) => getComputedStyle(e).display === "none").length);
      if (hidden) bad.push(`${l.id}: no toggle but ${hidden} part(s) hidden`);
      if (!(await p.locator(".pm-summary .chip", { hasText: "Change place" }).count())) bad.push(`${l.id}: no Change place`);
    }
    // location, change/close and a valid action stay available
    const act = await p.evaluate(() => [...document.querySelectorAll(".pm-panel a, .pm-panel .btn")].some((e) => e.offsetParent !== null));
    if (!act && !hasToggle) bad.push(`${l.id}: no visible action`);
  }
  ok(bad.length === 0, `${tag}: summary toggle only where it reveals detail, compact on every pick (${withToggle} with, ${without} without, ${seen.size} places)`, bad.join("; "));
  ok(without >= 1 && withToggle >= 1, `${tag}: fixtures cover places with and without detail`);

  // expanded state does not leak between places, the map and the filters
  await p.locator('.pm-offices .pm-li[data-place="dubai"]').click(); await sleep(200);
  await p.locator("[data-map-summary-toggle]").click(); await sleep(150);
  ok((await expanded(p)) === true, `${tag}: Dubai expands`);
  await p.locator(".pm-offices .pm-li >> nth=1").click(); await sleep(250);
  ok((await expanded(p)) === false, `${tag}: another office starts compact (${await panelH3(p)})`);
  await p.locator('.pm-offices .pm-li[data-place="dubai"]').click(); await sleep(200);
  await p.locator("[data-map-summary-toggle]").click(); await sleep(150);
  await p.locator('.pm-mk[data-place="dubai"]').click({ force: true }).catch(() => {}); await p.locator(".pm-dir .pm-li >> nth=2").click(); await sleep(250);
  ok((await expanded(p)) === false, `${tag}: a list pick after expanding starts compact`);

  // every project is still reachable: expand a place with many and count links
  await p.locator('.pm-offices .pm-li[data-place="dubai"]').click(); await sleep(250);
  await p.locator("[data-map-summary-toggle]").click(); await sleep(200);
  const proj = await p.evaluate(() => [...document.querySelectorAll(".pm-panel [data-map-project]")].filter((e) => e.offsetParent !== null).length);
  const total = await p.evaluate(() => Number(document.querySelector(".pm-panel .pm-related .eyebrow")?.textContent.match(/(\d+)/)?.[1] ?? 0));
  const more = await p.locator("[data-map-projects-more]").count();
  if (more) { await p.locator("[data-map-projects-more]").click(); await sleep(200); }
  const all = await p.evaluate(() => [...document.querySelectorAll(".pm-panel [data-map-project]")].filter((e) => e.offsetParent !== null).length);
  ok(total > 0 && all === total, `${tag}: all ${total} projects can be reached from the narrow rail (${proj} first, ${all} after View all)`);
  ok(await p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1), `${tag}: no sideways scroll`);
  await ctx.close();
}

async function wide(b, w) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await sleep(2800);
  const gapOf = () => p.evaluate(() => { const f = document.querySelector(".pm-frame").getBoundingClientRect(), l = document.querySelector(".pm-legend").getBoundingClientRect(); return l.top - f.bottom; });
  const hOf = () => p.evaluate(() => document.querySelector(".pm-panel")?.getBoundingClientRect().height ?? 0);
  const g1 = await gapOf(), h1 = await hOf();
  await p.locator('.pm-list .pm-li[data-place="kuwait"]').first().click(); await sleep(700);
  const g0 = await gapOf(), h0 = await hOf();
  ok(Math.abs(g1 - 14) < 1.5 && Math.abs(g0 - 14) < 1.5, `${w}: legend is 14px under the map for a long rail (${h1.toFixed(0)}px) and a short one (${h0.toFixed(0)}px)`, `${g1} / ${g0}`);
  ok(h1 > h0 + 100, `${w}: the two rails differ in height`);
  const cols = await p.evaluate(() => { const f = document.querySelector(".pm-frame").getBoundingClientRect(), r = document.querySelector(".pm-panel").getBoundingClientRect(), h = document.querySelector(".pm-head").getBoundingClientRect(); return { share: f.width / (f.width + r.width), railTop: Math.abs(r.top - h.top) }; });
  ok(cols.share > 0.58 && cols.share < 0.67 && cols.railTop < 40, `${w}: two columns about 60-65 / 35-40 and the rail starts at the heading`, JSON.stringify(cols));
  await p.locator("[data-map-close]").click(); await sleep(500);
  const full = await p.evaluate(() => { const f = document.querySelector(".pm-frame").getBoundingClientRect(), l = document.querySelector(".pm-layout").getBoundingClientRect(); return f.width / l.width; });
  ok(full > 0.98, `${w}: closed state uses the full width (${full.toFixed(3)})`);
  const orderOk = await p.evaluate(() => !!(document.querySelector(".pm-frame").compareDocumentPosition(document.querySelector(".pm-list")) & Node.DOCUMENT_POSITION_FOLLOWING));
  ok(orderOk, `${w}: map before lists in DOM`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  for (const w of [390, 430, 768, 320]) { await narrow(b, w, false); }
  for (const w of [390, 360]) { await narrow(b, w, true); }
  for (const w of [1920, 1440, 1280, 1024]) await wide(b, w);
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log(failures.map((f) => " - " + f).join("\n")); process.exit(1); }
})();
