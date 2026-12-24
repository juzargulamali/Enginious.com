// E06 visitor journeys on the labelled fixtures (run `node scripts/test/e06-fixtures.cjs` first): Work mosaic, filters, theatre, Technology stage, empty/single states, reduced motion, overflow.
const { chromium } = require("playwright");
const { routeFixtureMedia } = require("./e06-fixtures.cjs");
const BASE = process.env.BASE || "http://localhost:3300"; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x) => { console.log((c ? "PASS " : "FAIL ") + m + (!c && x ? "  " + x : "")); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const mk = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...o }); await routeFixtureMedia(c); const p = await c.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); }); p.errs = errs; return p; };
  const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: "load" }); await sleep(700); };
  const pos = (p) => p.locator("[data-theatre-position]").innerText();
  let p = await mk();
  // Work: six mixed items
  await go(p, "/work/whx");
  ok((await p.locator(".xg-tile").count()) === 6, "six-item Work gallery renders six tiles");
  ok((await p.locator('.xg-filter button[aria-pressed="true"]').innerText()) === "All" && (await p.locator(".xg-filter button").count()) === 3, "All / Photos / Films filter present, All active");
  ok((await p.locator(".xg-tile button, .xg-tile a, .xg-tile [tabindex]").count()) === 0 && (await p.locator("button.xg-tile").count()) === 6, "every tile is one control with nothing nested");
  await p.locator('[data-filter="film"]').click(); await sleep(200);
  ok((await p.locator(".xg-tile").count()) === 1, "Films filter shows only the film");
  await p.locator('[data-filter="photo"]').click(); await sleep(200);
  ok((await p.locator(".xg-tile").count()) === 5, "Photos filter shows the five stills");
  await p.locator(".xg-tile").nth(2).click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(400);
  ok((await pos(p)) === "03 / 05", "theatre follows the filtered sequence (03 / 05)", await pos(p));
  await p.keyboard.press("ArrowRight"); await sleep(250); ok((await pos(p)) === "04 / 05", "ArrowRight goes to the next item");
  await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft"); await sleep(250); ok((await pos(p)) === "02 / 05", "ArrowLeft goes back");
  const fit = await p.locator("dialog.xg-th .xg-th-photo, dialog.xg-th .xg-th-stage img").first().evaluate((i) => { const r = i.getBoundingClientRect(); return { r: r.width / r.height, nat: i.naturalWidth / i.naturalHeight, oc: getComputedStyle(i).objectFit }; });
  ok(fit.oc === "contain" || fit.oc === "scale-down", "theatre shows the full frame at the native ratio (no cropping)", JSON.stringify(fit));
  await p.keyboard.press("Escape"); await sleep(300);
  ok((await p.locator("dialog.xg-th[open]").count()) === 0, "Escape closes the theatre");
  ok(await p.evaluate(() => document.activeElement?.classList.contains("xg-tile")), "focus returns to a gallery tile");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal page scroll at 1440");
  // films filter -> one item, no navigation
  await p.locator('[data-filter="all"]').click(); await p.locator('[data-filter="film"]').click(); await sleep(200);
  await p.locator(".xg-tile").first().click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(400);
  ok((await p.locator(".xg-th-nav").count()) === 0, "a single item in the viewer has no previous/next arrows");
  await sleep(500);
  ok((await p.locator("dialog.xg-th video, dialog.xg-th iframe").count()) === 1, "opening a film tile (the visitor pressed Play on it) starts exactly one player");
  await p.keyboard.press("Escape"); await sleep(300);
  ok((await p.locator("video, iframe").count()) === 0, "closing the viewer removes the player");
  // reaching the film by navigation does not play it; Play makes exactly one player; leaving removes it
  await p.locator('[data-filter="all"]').click(); await sleep(200);
  await p.locator(".xg-tile").nth(1).click(); await p.waitForSelector("dialog.xg-th[open]"); await sleep(400);
  await p.keyboard.press("ArrowLeft"); await sleep(400);
  const play = p.locator("dialog.xg-th .xg-film-play");
  ok((await play.count()) === 1 && (await p.locator("dialog.xg-th video, dialog.xg-th iframe").count()) === 0, "arriving at a film by navigation shows Play and loads no player");
  await play.click(); await sleep(800);
  ok((await p.locator("dialog.xg-th video, dialog.xg-th iframe").count()) === 1, "Play creates exactly one player");
  await p.locator(".xg-th-next").click(); await sleep(400);
  ok((await p.locator("video, iframe").count()) === 0, "moving on removes the player (one player at a time)");
  await p.keyboard.press("Escape"); await sleep(300);
  ok(p.errs.length === 0, "no page errors (Work)", p.errs.join(" | "));
  // single still, none
  await go(p, "/work/world-defense-show");
  ok((await p.locator(".xg-tile").count()) === 1 && (await p.locator(".xg-filter").count()) === 0, "one photo: single bounded tile, no filters");
  await go(p, "/work/ifat"); ok((await p.locator(".xg-work").count()) === 0 || (await p.locator(".xg-tile").count()) === 0, "no media: no gallery, no empty grid");
  // Technology stage
  await go(p, "/technologies/arc-shift");
  ok((await p.locator(".xg-stage").count()) === 1 && (await p.locator(".xg-count").innerText()) === "01 / 05", "Technology stage shows 01 / 05");
  ok((await p.locator("video, iframe").count()) === 0, "nothing autoplays on the stage");
  await p.locator(".xg-arrow[aria-label='Next']").first().click(); await sleep(300); ok((await p.locator(".xg-count").innerText()) === "02 / 05", "next arrow advances");
  await p.locator(".xg-arrow[aria-label='Previous']").first().click(); await p.locator(".xg-arrow[aria-label='Previous']").first().click(); await sleep(300);
  ok((await p.locator(".xg-count").innerText()) === "05 / 05", "previous wraps cyclically");
  ok((await p.locator("dialog.xg-th[open]").count()) === 0, "selecting does not open the viewer");
  await p.locator(".xg-pane").click(); await p.waitForSelector("dialog.xg-th[open]"); ok((await pos(p)) === "05 / 05", "active pane opens the viewer at the same item");
  await p.keyboard.press("Escape"); await sleep(300);
  ok(await p.evaluate(() => document.activeElement?.classList.contains("xg-pane")), "focus returns to the active pane");
  await go(p, "/technologies/kinetic-wall-ceiling"); ok((await p.locator(".xg-count").innerText()) === "01 / 02", "two items: counter 01 / 02");
  await go(p, "/technologies/holofan"); ok((await p.locator(".xg-stage").count()) === 1 && (await p.locator(".xg-arrow[aria-label='Next'], .xg-dashes").count()) === 0, "one item: centred, no navigation");
  await go(p, "/technologies/sliding-screen"); ok((await p.locator(".xg-stage").count()) === 0, "no media: no stage");
  ok(p.errs.length === 0, "no page errors (Technology)", p.errs.join(" | "));
  await p.context().close();
  // phone: overflow + compact layouts, reduced motion
  for (const [path, name] of [["/work/whx", "work"], ["/technologies/arc-shift", "tech"], ["/work/arab-health", "all-portrait"], ["/work/leap", "twelve"]]) {
    const q = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    await go(q, path);
    ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `phone ${name}: no horizontal page scroll`);
    if (name === "tech") ok((await q.locator(".xg-stage").evaluate((e) => getComputedStyle(e).perspective)) === "none", "reduced motion / phone: no perspective");
    const small = await q.locator(".xg-tile, .xg-pane, .xg-arrow").evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && (r.width < 44 || r.height < 44) && e.matches(".xg-arrow"); }).length);
    ok(small === 0, `phone ${name}: arrow targets are at least 44px`);
    await q.context().close();
  }
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
