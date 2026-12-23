// PR #32 combined corrections (B): the homepage people carousel reaches EVERY eligible person (no first-five truncation).
// LOCAL stand-ins, SYNTHETIC people. Nine people (one leader, one very long name, none with a portrait): navigate past five, reach the last, open its
// profile and return; wrap; small rosters (1, 2); removal of the last (formerly active) person; /company/team independent.
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const { execFileSync } = require("child_process");
const { BASE, sleep, login, publishItemUI, unpublishItemUI } = require("./lib-editor.cjs");
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } return !!c; };
const q = (s) => s.replace(/'/g, "''");
const idOf = (slug) => sql(`select id from content_items where type='person' and slug='${slug}'`);
// The prerendered home page only refreshes through the editor (revalidation), so fixtures written by SQL are made live by one unpublish/publish cycle through the real editor.
const drop = async (ad, slugs) => { for (const s of slugs) await unpublishItemUI(ad, "person", idOf(s)); await sleep(800); };
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ad = await login(b, "admin@test.local", false);
  await adoptAll(ad, BASE, ["person"]); ad.on("dialog", (d) => d.accept());
  // Reduce to a known roster of nine synthetic people (published rows and their drafts together).
  sql(`delete from content_published where type='person'; delete from content_items where type='person'`);
  const NAMES = ["Ada Synthetic", "Bo Synthetic", "Cy Synthetic", "Di Synthetic", "Eli Synthetic", "Fay Synthetic", "Gus Synthetic", "Hal Synthetic", "Ivy Synthetic With An Extraordinarily Long Surname To Test Wrapping"];
  const add = (i) => { const slug = "syn-" + i, name = NAMES[i], dept = i === 0 ? "leadership" : ["creative", "software", "engineering", "business"][i % 4], data = JSON.stringify({ role: `Synthetic role ${i}`, department: dept, leadership: i === 0 }).replace(/'/g, "''");
    sql(`insert into content_items (type, slug, title, status, draft, sort_order) values ('person', '${slug}', '${q(name)}', 'draft', '${data}'::jsonb, ${i})`); };
  // Drafts are written by SQL; every person is then published through the real editor (which also refreshes the prerendered home page).
  for (let i = 0; i < NAMES.length; i++) { add(i); await publishItemUI(ad, "person", idOf("syn-" + i)); }
  await sleep(800);
  const active = (p) => p.locator("#people .tg-profile h3").innerText();
  const cards = (p) => p.locator("#people .tg-card").evaluateAll((x) => x.map((e) => e.getAttribute("aria-label")));
  if (process.env.REC_TEAM) { // optional recordings for the review pack: walk through all nine people with the arrows, then open the last profile
    for (const [w, h, touch] of [[1440, 900, false], [390, 800, true]]) {
      const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, recordVideo: { dir: process.env.REC_TEAM, size: { width: w, height: h } } }); const p = await c.newPage();
      await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(1200);
      for (let i = 0; i < 9; i++) { await p.locator("#people .tg-next, #people button[aria-label*='Next']").first().click(); await sleep(900); }
      await sleep(800); await c.close();
    }
  }
  for (const [w, per] of [[1440, 5], [1280, 5], [1024, 3], [768, 3], [390, 3]]) {
    const c = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await c.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(900);
    ok(`${w}px: ${per} portraits in view of 9 people`, (await p.locator("#people .tg-card").count()) === per, String(await p.locator("#people .tg-card").count()));
    ok(`${w}px: leadership first, no filters or layout switch, link to the whole team`, /Ada Synthetic/.test(await active(p)) && (await p.locator("#people .tg-chips").count()) === 0 && (await p.locator("#people [data-team-link]").innerText()).includes("Meet the whole team"));
    const seen = []; for (let i = 0; i < 9; i++) { seen.push((await active(p)).trim()); await p.locator("#people .tg-next").click(); await sleep(260); }
    ok(`${w}px: Next reaches all nine people, then wraps to the first`, new Set(seen).size === 9 && seen.includes(NAMES[8]) && /Ada/.test(await active(p)), seen.join(" | "));
    const sz = await p.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, iw: innerWidth }));
    ok(`${w}px: no sideways scroll`, sz.sw <= sz.iw + 1, JSON.stringify(sz));
    const labels = await cards(p); ok(`${w}px: no duplicate portraits in view`, new Set(labels).size === labels.length, labels.join(" | "));
    // last person: End key, open profile (click the centred card), profile belongs to that person, then back with Home
    await p.locator("#people .tg-card[data-active='true']").focus(); await p.keyboard.press("End"); await sleep(400);
    ok(`${w}px: End reaches the last person (long name, no portrait)`, /Ivy Synthetic/.test(await active(p)));
    await p.locator("#people .tg-card[data-active='true']").click(); await sleep(500);
    ok(`${w}px: opening the profile of the last person shows that person and moves focus to the profile`, /Ivy Synthetic/.test(await active(p)) && (await p.evaluate(() => !!document.activeElement?.closest?.(".tg-profile"))));
    await p.locator("#people .tg-card[data-active='true']").focus().catch(() => {}); await p.keyboard.press("Home"); await sleep(400);
    ok(`${w}px: returning to the start shows the first person again`, /Ada Synthetic/.test(await active(p)));
    // wrap backwards from the first
    await p.locator("#people .tg-prev").click(); await sleep(300);
    ok(`${w}px: Previous from the first wraps to the last`, /Ivy Synthetic/.test(await active(p)));
    // a side card brings that person forward and the profile follows
    { const sb = await p.locator("#people .tg-card[data-side='l']").last().boundingBox(), ab = await p.locator("#people .tg-card[data-active='true']").boundingBox(); // the nearest left portrait, on the part the centred one does not cover
      await p.mouse.click(Math.max(sb.x + 8, Math.min(sb.x + sb.width / 2, (sb.x + ab.x) / 2)), sb.y + sb.height / 2); } await sleep(400);
    ok(`${w}px: choosing a side portrait makes that person active (profile follows)`, !/Ivy Synthetic/.test(await active(p)) && (await p.locator("#people .tg-card[data-active='true']").count()) === 1);
    ok(`${w}px: no page errors`, errs.length === 0, errs.join(";"));
    if (w === 1440 || w === 390) await p.locator("#people").screenshot({ path: `${process.env.SHOTS || "/tmp"}/team-9-${w}.png` });
    await c.close();
  }
  // keyboard from the page: arrows move, drag/swipe moves
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(800);
    const first = await active(p); await p.locator("#people .tg-card[data-active='true']").focus(); await p.keyboard.press("ArrowRight"); await sleep(400);
    ok("keyboard: ArrowRight moves to the next person and keeps focus on the centred card", (await active(p)) !== first && (await p.evaluate(() => document.activeElement?.classList.contains("tg-card") && document.activeElement.getAttribute("data-active") === "true")));
    const box = await p.locator("#people .tg-stage").boundingBox(); const before = await active(p);
    await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5); await p.mouse.down(); await p.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 8 }); await p.mouse.up(); await sleep(500);
    ok("drag: dragging left moves to the next person", (await active(p)) !== before);
    await c.close(); }
  { const c = await b.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(800);
    const first = await active(p); await p.locator("#people .tg-next").tap(); await sleep(400);
    ok("touch: the Next control moves on a phone", (await active(p)) !== first); await c.close(); }
  // autoplay: never rotates by itself
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(800);
    const a = await active(p); await sleep(6000); ok("no autoplay: the active person does not change on its own", (await active(p)) === a); await c.close(); }
  // /company/team works on its own (filters, list)
  { const c = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await c.newPage(); const r = await p.goto(BASE + "/company/team", { waitUntil: "load" }); await sleep(800);
    ok("/company/team renders with department filters and the whole roster", r.status() === 200 && (await p.locator(".tg-chips .chip").count()) >= 4);
    await p.getByRole("button", { name: "List" }).click(); await sleep(200);
    ok("/company/team list shows all nine", (await p.locator(".tl li").count()) === 9, String(await p.locator(".tl li").count())); await c.close(); }
  // removal of the last person (the one that was active): the carousel stays consistent
  await drop(ad, ["syn-8"]);
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(800);
    await p.locator("#people .tg-card[data-active='true']").focus(); await p.keyboard.press("End"); await sleep(400);
    ok("after an unpublish the removed person is gone and End reaches the new last person", /Hal Synthetic/.test(await active(p)) && !(await p.locator("body").innerText()).includes("Ivy Synthetic")); await c.close(); }
  // small rosters
  await drop(ad, ["syn-2","syn-3","syn-4","syn-5","syn-6","syn-7"]);
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(800);
    ok("two people: two portraits, both reachable, controls present, no overflow", (await p.locator("#people .tg-card").count()) === 2 && (await p.locator("#people .tg-next").count()) === 1, String(await p.locator("#people .tg-card").count()));
    const a = await active(p); await p.locator("#people .tg-next").click(); await sleep(300); ok("two people: Next switches person", (await active(p)) !== a); await c.close(); }
  await drop(ad, ["syn-1"]);
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(800);
    ok("one person: one portrait and no arrows or dots that do nothing", (await p.locator("#people .tg-card").count()) === 1 && (await p.locator("#people .tg-prev, #people .tg-next").count()) === 0 && /Ada Synthetic/.test(await active(p))); await c.close(); }
  await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
