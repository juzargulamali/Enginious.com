// Hero kit regression: Global presence layout (map), /solutions hero and offering targets, /company hero callouts.
// LOCAL stand-in only. Env: BASE, OUT (screenshots), LABEL (before|after), ONLY (comma list: map,solutions,company), WIDTHS.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:3300";
const OUT = process.env.OUT || "/tmp/herokit"; const LABEL = process.env.LABEL || "after";
const ONLY = new Set((process.env.ONLY || "map,solutions,company").split(","));
const WIDTHS = (process.env.WIDTHS || "1920,1440,1280,1024,768,390,320").split(",").map(Number);
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, detail = "") => { if (c) pass++; else { fail++; failures.push(name + (detail ? " :: " + detail : "")); } console.log(`${c ? "PASS" : "FAIL"}  ${name}${!c && detail ? "  [" + detail + "]" : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (p, name, w, loc) => { try { await (loc ?? p).screenshot({ path: path.join(OUT, `${LABEL}-${name}-${w}.png`), animations: "disabled", ...(loc ? {} : { fullPage: false }) }); } catch (e) { console.log("  (shot failed " + name + ": " + e.message.split("\n")[0] + ")"); } };
const noScroll = (p) => p.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1);
const box = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, r: r.right + scrollX, b: r.bottom + scrollY }; }, sel);

async function ctxFor(b, w, extra = {}) { const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 800 : 900 }, ...extra }); return [ctx, await ctx.newPage()]; }

// ---------------------------------------------------------------- A: Global presence
async function map(b) {
  for (const w of WIDTHS) {
    const [ctx, p] = await ctxFor(b, w);
    await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await sleep(2800);
    const open = await p.evaluate(() => ({ panel: !!document.querySelector(".pm-panel"), mode: document.querySelector(".pm").dataset.panel }));
    ok(open.panel && open.mode === "open", `map ${w}: opens with the intended initial selection (Dubai)`, JSON.stringify(open));
    const wide = w > 900;
    if (wide) {
      const m = await box(p, ".pm-frame"), r = await box(p, ".pm-panel"), h = await box(p, ".pm-head");
      const share = m.w / (m.w + r.w);
      ok(share > 0.58 && share < 0.67, `map ${w}: left column is about 60-65% of the two columns`, share.toFixed(3));
      ok(Math.abs(r.y - h.y) < 40, `map ${w}: the rail starts at the heading`, `rail ${r.y.toFixed(0)} heading ${h.y.toFixed(0)}`);
      const fr = await box(p, ".pm-frame"), lg = await box(p, ".pm-legend");
      const gap = lg.y - fr.b;
      ok(gap >= 8 && gap <= 20, `map ${w}: key sits 8-20px under the map with the long Dubai panel open`, gap.toFixed(1));
      const tall = await box(p, ".pm-panel");
      ok(tall.h > 300, `map ${w}: Dubai rail is tall (${tall.h.toFixed(0)}px)`);
      // short vs long: the lists must not move
      const pos = async (name) => { await p.locator(".pm-list .pm-li", { hasText: name }).first().click(); await sleep(1300); const l = await box(p, ".pm-legend"), f = await box(p, ".pm-frame"), ls = await box(p, ".pm-list"), ph = (await box(p, ".pm-panel"))?.h ?? 0; return { l: l.y, w: f.w, ls: ls.y, ph }; };
      const many = await pos("Dubai"), none = await pos("Kuwait");
      const one = await p.evaluate(() => [...document.querySelectorAll(".pm-cols .pm-li")].find((e) => e.querySelector(".pm-n")?.textContent.trim() === "1")?.querySelector("b")?.textContent ?? null);
      let o1 = null; if (one) o1 = await pos(one);
      ok(Math.abs(many.l - none.l) <= 1 && Math.abs(many.ls - none.ls) <= 1 && Math.abs(many.w - none.w) <= 1, `map ${w}: legend and lists do not move between a long and an empty rail`, JSON.stringify({ many, none }));
      if (o1) ok(Math.abs(many.l - o1.l) <= 1, `map ${w}: ...nor with one project (${one})`, JSON.stringify({ many, o1 }));
      ok(many.ph > none.ph + 100, `map ${w}: rails really differ in height (${many.ph.toFixed(0)} vs ${none.ph.toFixed(0)})`);
      await p.locator(".pm-list .pm-li", { hasText: "Dubai" }).first().click(); await sleep(1100);
    }
    // closed state
    await shot(p, "map-open", w, p.locator("#global"));
    const opener = p.locator(".pm-offices .pm-li", { hasText: "Riyadh" }).first();
    await opener.click(); await sleep(900);
    const wOpen = (await box(p, ".pm-frame")).w;
    await p.locator("[data-map-close]").click(); await sleep(700);
    const closed = await p.evaluate(() => ({ panel: !!document.querySelector(".pm-panel"), mode: document.querySelector(".pm").dataset.panel, active: document.activeElement?.className + "|" + document.activeElement?.textContent?.slice(0, 20), view: document.querySelector('[data-map-view][aria-pressed="true"]')?.textContent }));
    ok(!closed.panel && closed.mode === "closed", `map ${w}: Close removes the rail (no empty panel)`, JSON.stringify(closed));
    ok(/pm-li/.test(closed.active) && /Riyadh/.test(closed.active), `map ${w}: focus returns to the control that opened it`, closed.active);
    if (wide) ok((await box(p, ".pm-frame")).w > wOpen + 150, `map ${w}: closed map uses the full width`);
    ok(await noScroll(p), `map ${w}: no sideways scroll when closed`);
    await shot(p, "map-closed", w, p.locator("#global"));
    // reopen from a marker, then Escape
    await p.locator('.pm-mk[data-place="dubai"]').focus(); await p.keyboard.press("Enter"); await sleep(600);
    ok((await p.locator(".pm-panel h3").innerText()) === "Dubai", `map ${w}: marker opens the rail`);
    await p.keyboard.press("Escape"); await sleep(500);
    const esc = await p.evaluate(() => ({ panel: !!document.querySelector(".pm-panel"), place: document.activeElement?.dataset?.place }));
    ok(!esc.panel && esc.place === "dubai", `map ${w}: Escape closes the rail and focus returns to the marker`, JSON.stringify(esc));
    // filters kept across close/open
    await p.locator('[data-map-view="europe"]').click(); await sleep(1200);
    await p.locator(".pm-offices .pm-li", { hasText: "Poznań" }).first().click(); await sleep(600);
    await p.locator("[data-map-close]").click(); await sleep(300);
    ok((await p.locator('[data-map-view="europe"]').getAttribute("aria-pressed")) === "true", `map ${w}: the region filter survives closing the rail`);
    // network lines: real data, filtered by layers
    await p.locator('[data-map-view="world"]').click(); await sleep(1100);
    const n1 = await p.evaluate(() => document.querySelectorAll(".pm-net path").length);
    await p.locator(".pm-bar [aria-label='Map layers'] .chip").nth(1).click(); await sleep(300);
    const n2 = await p.evaluate(() => document.querySelectorAll(".pm-net path").length);
    ok(n1 > n2 && n2 >= 1, `map ${w}: network lines follow the layers (${n1} then ${n2})`);
    await p.locator(".pm-bar [aria-label='Map layers'] .chip").nth(1).click();
    await p.locator('[data-map-view="gulf"]').click(); await sleep(900);
    const ng = await p.evaluate(() => document.querySelectorAll(".pm-net path").length);
    ok(ng <= 3, `map ${w}: a regional view is not crossed by lines to the other side of the world (${ng})`);
    await p.locator("[data-map-reset]").click(); await sleep(900);
    ok(((await p.locator(".pm-panel h3").innerText()) === "Dubai"), `map ${w}: Reset returns to the opening view and rail`);
    // selected marker: champagne + outline + label
    const sel = await p.evaluate(() => { const m = document.querySelector('.pm-mk[data-on]'); const sh = getComputedStyle(m.querySelector(".shape")).boxShadow; const lab = getComputedStyle(m.querySelector(".lab")); return { sh, bg: lab.backgroundColor, op: lab.opacity }; });
    ok(/235, 197, 141/.test(sel.sh) && /235, 197, 141/.test(sel.bg) && sel.op === "1", `map ${w}: the selected marker is Champagne with an outline and a visible label`, JSON.stringify(sel));
    if (wide) {
      const cols = await p.evaluate(() => getComputedStyle(document.querySelector(".pm-cols")).gridTemplateColumns.split(" ").length);
      ok(cols >= 3 && cols <= 4, `map ${w}: delivery list has ${cols} columns`);
      const bad = await p.evaluate(() => { const out = []; for (const bEl of document.querySelectorAll(".pm-cols .pm-li b, .pm-offices .pm-li b")) { const r = document.createRange(); r.selectNodeContents(bEl); const rects = [...r.getClientRects()]; const ys = new Set(rects.map((x) => Math.round(x.top))); const t = bEl.textContent; if (ys.size > 1 && !/\s/.test(t)) out.push(t); } return out; });
      ok(bad.length === 0, `map ${w}: no place name splits mid-word`, bad.join(","));
    } else {
      // narrow: summary + collapsible detail, rail between map and lists is short
      const nar = await p.evaluate(() => { const f = document.querySelector(".pm-frame").getBoundingClientRect(), pn = document.querySelector(".pm-panel").getBoundingClientRect(), l = document.querySelector(".pm-list").getBoundingClientRect(); return { fb: f.bottom, pt: pn.top, ph: pn.height, lt: l.top, order: pn.top > f.bottom - 1 && l.top > pn.bottom - 1 }; });
      ok(nar.order && nar.ph < 360, `map ${w}: stacked, with a compact summary between map and lists (${nar.ph.toFixed(0)}px)`, JSON.stringify(nar));
      await p.locator("[data-map-summary] .chip").first().click(); await sleep(300);
      ok((await box(p, ".pm-panel")).h > nar.ph + 80, `map ${w}: Show details expands the rail`);
      await shot(p, "map-narrow-expanded", w, p.locator("#global"));
    }
    ok(await noScroll(p), `map ${w}: no sideways scroll`);
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B: /solutions
const ANCH = { events: [24, 38], "experience-centres": [57, 23], "permanent-installations": [86, 19] };
async function solutions(b) {
  for (const w of WIDTHS) {
    const [ctx, p] = await ctxFor(b, w);
    await p.goto(BASE + "/solutions", { waitUntil: "load" }); await p.waitForSelector(".sx-mk"); await sleep(700);
    ok(await noScroll(p), `solutions ${w}: no sideways scroll`);
    const g = await p.evaluate(() => {
      const img = document.querySelector(".sx-stage > img").getBoundingClientRect();
      const out = { img: { w: img.width, h: img.height, x: img.x, y: img.y }, marks: {} };
      for (const m of document.querySelectorAll(".sx-mk")) { const d = m.querySelector(".dot").getBoundingClientRect(), n = m.querySelector(".n").getBoundingClientRect(); out.marks[m.dataset.k] = { dx: d.x + d.width / 2, dy: d.y + d.height / 2, nx: n.x + n.width / 2, ny: n.y + n.height / 2, nb: n.bottom, hit: m.getBoundingClientRect().width, label: m.getAttribute("aria-label"), href: m.getAttribute("href") }; }
      const h1 = document.querySelector(".sx-copy h1").getBoundingClientRect(), fig = document.querySelector(".sx-fig").getBoundingClientRect();
      out.split = { copy: document.querySelector(".sx-copy").getBoundingClientRect().width, fig: fig.width, stacked: fig.y > h1.bottom };
      out.ratio = img.width / img.height;
      return out;
    });
    ok(Math.abs(g.ratio - 1902 / 827) < 0.01, `solutions ${w}: miniature shown whole at its own ratio (no crop)`, g.ratio.toFixed(3));
    for (const [k, [ax, ay]] of Object.entries(ANCH)) {
      const m = g.marks[k]; const ex = g.img.x + g.img.w * ax / 100, ey = g.img.y + g.img.h * ay / 100;
      ok(Math.abs(m.dx - ex) < 1.5 && Math.abs(m.dy - ey) < 1.5, `solutions ${w}: ${k} endpoint on the anchor`, `dot ${m.dx.toFixed(1)},${m.dy.toFixed(1)} want ${ex.toFixed(1)},${ey.toFixed(1)}`);
      ok(Math.abs(m.nx - m.dx) < 1.5 && m.ny < g.img.y, `solutions ${w}: ${k} circle sits above the image on the stem`);
      ok(m.hit >= 44, `solutions ${w}: ${k} hit area >= 44px`, m.hit);
      ok(/^0\d, /.test(m.label) && m.href === "#" + k, `solutions ${w}: ${k} named anchor link`, m.label);
    }
    if (w > 900) { const sp = g.split.copy / (g.split.copy + g.split.fig); ok(sp > 0.34 && sp < 0.42 && !g.split.stacked, `solutions ${w}: split hero ~35-40 / 60-65`, sp.toFixed(3)); }
    else ok(g.split.stacked, `solutions ${w}: hero stacks text then picture`);
    await shot(p, "solutions-hero", w);
    if (w === 1440 || w === 390) {
      // touch/keyboard/hover behaviour
      const sticky = await p.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop));
      for (const k of Object.keys(ANCH)) {
        await p.goto(BASE + "/solutions", { waitUntil: "load" }); await p.waitForSelector(".sx-mk"); await sleep(300);
        await p.locator(`.sx-mk[data-k="${k}"]`).click(); await sleep(1300);
        const t = await p.evaluate((k) => { const a = document.getElementById(k).getBoundingClientRect(); return { top: a.top, hash: location.hash }; }, k);
        ok(t.hash === "#" + k && t.top >= 40 && t.top < 140, `solutions ${w}: marker ${k} lands on its offering below the header`, JSON.stringify(t));
        const active = await p.evaluate((k) => ({ n: getComputedStyle(document.querySelector(`.sx-mk[data-k="${k}"] .n`)).backgroundColor, other: [...document.querySelectorAll(".sx-mk")].filter((m) => m.dataset.k !== k).map((m) => getComputedStyle(m.querySelector(".n")).backgroundColor) }), k);
        ok(/235, 197, 141/.test(active.n) && active.other.every((c) => !/235, 197, 141/.test(c)), `solutions ${w}: ${k} is the one Champagne cue`, JSON.stringify(active));
      }
      // deep links
      for (const k of Object.keys(ANCH)) {
        await p.goto(BASE + "/solutions#" + k, { waitUntil: "load" }); await sleep(1400);
        const top = await p.evaluate((k) => document.getElementById(k).getBoundingClientRect().top, k);
        ok(top >= 40 && top < 150, `solutions ${w}: deep link #${k} lands below the sticky header`, top.toFixed(0));
      }
      // back / forward between anchors
      await p.goto(BASE + "/solutions", { waitUntil: "load" }); await sleep(300);
      await p.locator('.sx-strip a[data-k="events"]').click(); await sleep(900);
      await p.locator('.sx-strip a[data-k="permanent-installations"]').click(); await sleep(900);
      await p.goBack(); await sleep(700);
      ok((await p.evaluate(() => location.hash)) === "#events", `solutions ${w}: Back returns to the previous offering`);
      await p.goForward(); await sleep(700);
      ok((await p.evaluate(() => location.hash)) === "#permanent-installations", `solutions ${w}: Forward returns`);
    }
    if (w === 1440) {
      // hover links marker and strip; keyboard focus too
      await p.goto(BASE + "/solutions", { waitUntil: "load" }); await sleep(400);
      await p.locator('.sx-strip a[data-k="experience-centres"]').hover(); await sleep(300);
      const c1 = await p.evaluate(() => getComputedStyle(document.querySelector('.sx-mk[data-k="experience-centres"] .n')).backgroundColor);
      ok(/235, 197, 141/.test(c1), "solutions 1440: hovering a strip item lights its marker");
      await p.locator('.sx-mk[data-k="events"]').hover(); await sleep(300);
      const c2 = await p.evaluate(() => getComputedStyle(document.querySelector('.sx-strip a[data-k="events"] i')).color);
      ok(/235, 197, 141/.test(c2), "solutions 1440: hovering a marker lights its strip item");
      await p.mouse.move(5, 5); await p.keyboard.press("Tab");
      let reached = false; for (let i = 0; i < 60 && !reached; i++) { await p.keyboard.press("Tab"); reached = await p.evaluate(() => document.activeElement?.classList.contains("sx-mk")); }
      ok(reached, "solutions 1440: markers are reachable with the keyboard");
    }
    if (w === 390) {
      const strip = await box(p, ".sx-strip");
      ok(strip && strip.w <= 390, "solutions 390: strip fits");
    }
    // sections
    await p.goto(BASE + "/solutions", { waitUntil: "load" }); await sleep(500);
    const eds = await p.evaluate(() => [...document.querySelectorAll(".sx-ed")].map((e) => ({ id: e.id, photo: e.hasAttribute("data-photo"), flip: e.hasAttribute("data-flip"), parts: e.querySelectorAll("[data-solution-part]").length })));
    ok(eds.length === 3 && eds.map((e) => e.id).join() === "events,experience-centres,permanent-installations", `solutions ${w}: three offering sections in order`, JSON.stringify(eds));
    await shot(p, "solutions-strip", w, p.locator(".sx-hero"));
    await shot(p, "solutions-editorial", w, p.locator("#events"));
    await ctx.close();
  }
}

// ---------------------------------------------------------------- C: /company
const CA = { content: [83, 15], display: [85, 25], sensors: [83, 34], structure: [85, 57] };
async function company(b) {
  for (const w of WIDTHS) {
    const [ctx, p] = await ctxFor(b, w);
    await p.goto(BASE + "/company", { waitUntil: "load" }); await p.waitForSelector(".cx-img img"); await sleep(1800);
    ok(await noScroll(p), `company ${w}: no sideways scroll`);
    const g = await p.evaluate(() => {
      const img = document.querySelector(".cx-img img").getBoundingClientRect(), fig = document.querySelector(".cx-art").getBoundingClientRect();
      const mobile = getComputedStyle(document.querySelector(".cx-leaders")).display === "none";
      const out = { mobile, img: { x: img.x, y: img.y, w: img.width, h: img.height }, fig: { r: fig.right, l: fig.left }, pins: {}, ratio: img.width / img.height };
      for (const li of document.querySelectorAll(".cx-labels li")) {
        const r = li.getBoundingClientRect(); const k = li.dataset.pin;
        const c = document.querySelector(`.cx-leaders g:nth-child(${[...li.parentElement.children].indexOf(li) + 1}) circle`)?.getBoundingClientRect();
        const dot = document.querySelectorAll(".cx-dot")[[...li.parentElement.children].indexOf(li)]?.getBoundingClientRect();
        out.pins[k] = { l: r.left, r: r.right, t: r.top, b: r.bottom, cx: c ? c.x + c.width / 2 : null, cy: c ? c.y + c.height / 2 : null, dx: dot ? dot.x + dot.width / 2 : null, dy: dot ? dot.y + dot.height / 2 : null, text: li.textContent.replace(/^\d/, "").trim() };
      }
      const s = document.querySelector("#story-h").getBoundingClientRect();
      out.storyTop = s.top;
      return out;
    });
    ok(Math.abs(g.ratio - 1448 / 1086) < 0.01, `company ${w}: exploded table shown whole at its ratio`, g.ratio.toFixed(3));
    for (const [k, [ax, ay]] of Object.entries(CA)) {
      const m = g.pins[k]; const ex = g.img.x + g.img.w * ax / 100, ey = g.img.y + g.img.h * ay / 100;
      const [px, py] = g.mobile ? [m.dx, m.dy] : [m.cx, m.cy];
      ok(Math.abs(px - ex) < 1.5 && Math.abs(py - ey) < 1.5, `company ${w}: ${k} endpoint on the anchor (${g.mobile ? "numbered marker" : "leader"})`, `${px?.toFixed(1)},${py?.toFixed(1)} want ${ex.toFixed(1)},${ey.toFixed(1)}`);
      if (!g.mobile) ok(m.l > g.img.x + g.img.w * 0.99 && m.r <= g.fig.r + 1, `company ${w}: ${k} label sits in the gutter, inside the figure`, `${m.l.toFixed(0)}-${m.r.toFixed(0)} img right ${(g.img.x + g.img.w).toFixed(0)} fig ${g.fig.r.toFixed(0)}`);
    }
    if (!g.mobile) { const ks = Object.keys(CA).map((k) => g.pins[k]).sort((a, c) => a.t - c.t); ok(ks.every((v, i) => i === 0 || v.t >= ks[i - 1].b - 0.5), `company ${w}: labels do not overlap`); }
    else { const bs = Object.values(g.pins); ok(bs.every((v) => v.t > g.img.y + g.img.h - 1), `company ${w}: key sits beneath the picture`); }
    ok(g.pins.sensors.text === "Sensors & control" && Object.keys(g.pins).length === 4, `company ${w}: four live callouts`);
    if (w >= 1280) ok(g.storyTop < 900, `company ${w}: the start of Our Story is visible on a common desktop`, g.storyTop.toFixed(0));
    const sr = await p.evaluate(() => ({ dup: [...document.querySelectorAll(".cx-art")].map((f) => f.innerText.split("Interactive content").length - 1), hidden: document.querySelector(".cx-leaders").getAttribute("aria-hidden") }));
    ok(sr.dup[0] === 1 && sr.hidden === "true", `company ${w}: callout text appears once; leaders decorative`);
    await shot(p, "company-hero", w);
    await shot(p, "company-callouts", w, p.locator(".cx-art"));
    await shot(p, "company-story", w, p.locator("#story-h").locator("xpath=ancestor::section[1]"));
    // process still one list with the CMS steps, aligned
    const proc = await p.evaluate(() => ({ n: document.querySelectorAll(".co-life > li").length }));
    ok(proc.n >= 1, `company ${w}: process present (${proc.n} steps)`);
    await shot(p, "company-process", w, p.locator(".co-how"));
    await ctx.close();
  }
}

(async () => {
  const b = await chromium.launch();
  if (ONLY.has("map")) await map(b);
  if (ONLY.has("solutions")) await solutions(b);
  if (ONLY.has("company")) await company(b);
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log(failures.map((f) => " - " + f).join("\n")); process.exit(1); }
})();
