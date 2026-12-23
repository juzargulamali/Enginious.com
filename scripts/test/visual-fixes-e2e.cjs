// Targeted visual and interaction corrections: focused regression checks and screenshots, on the LOCAL stand-in only.
// Fixtures: scripts/test/visual-fixes-setup.cjs (the state reported on the deployed site). Env: BASE, OUT (screenshot folder), LABEL (before|after),
// CLIENTS=starter|published (which fixture state is loaded), WIDTHS (comma list), VIDEO=1 (record the client selection at 1440),
// ONLY (comma list of map,clients,company,brief,header), STEPS=7|8 and SHARED=1 (which company fixture is loaded: see the setup script).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:3300";
const OUT = process.env.OUT || "/tmp/visual-fixes"; const LABEL = process.env.LABEL || "after";
const MODE = process.env.CLIENTS || "starter";
const WIDTHS = (process.env.WIDTHS || "1920,1536,1440,1366,1280,1024,768,390,320").split(",").map(Number);
const SHOT = new Set((process.env.SHOT_WIDTHS || "1920,1440,1280,1024,768,390,320").split(",").map(Number));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, detail = "") => { if (c) pass++; else { fail++; failures.push(name + (detail ? " :: " + detail : "")); } console.log(`${c ? "PASS" : "FAIL"}  ${name}${!c && detail ? "  [" + detail + "]" : ""}`); };
// On a narrow screen the selected place is a compact summary (hero kit): "Show details" opens the rest of the rail, so chips and project rows are visible.
const revealDetail = async (p) => { const t = p.locator("[data-map-summary-toggle]"); if ((await t.count()) && (await t.isVisible()) && (await t.getAttribute("aria-expanded")) === "false") await t.click(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (loc, name, w) => { if (!SHOT.has(w)) return; try { await loc.screenshot({ path: path.join(OUT, `${LABEL}-${name}-${w}.png`), animations: "disabled" }); } catch (e) { console.log("  (no screenshot " + name + ": " + e.message.split("\n")[0] + ")"); } };
const noScroll = (p) => p.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1);

// ---------- header: full navigation only when it fits at the visitor's text size; nothing clipped, overlapping or scrolling sideways
async function header(b) {
  const normal = [1920, 1536, 1501, 1500, 1440, 1366, 1280, 1181, 1180, 1024, 768, 521, 520, 390, 320].map((w) => [w, 100]);
  const large = [[1920, 150], [1920, 200], [1536, 130], [1440, 130], [1440, 150], [1440, 200], [1280, 150], [1024, 200], [768, 200], [390, 150], [390, 200], [320, 150], [320, 200]];
  for (const [w, z] of [...normal, ...large]) for (const route of z === 100 && ![1440, 390].includes(w) ? ["/company"] : ["/company", "/"]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 780 : 900 } }); const p = await ctx.newPage();
    if (z !== 100) await p.addInitScript((z) => document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = `html { font-size: ${z}% !important; }`; document.head.appendChild(s); }), z);
    await p.goto(BASE + route, { waitUntil: "load" }); await p.waitForSelector(".site-header .bar"); await sleep(350);
    const m = await p.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
      const bar = document.querySelector(".site-header .bar"), bad = [], name = (e) => (typeof e.className === "string" && e.className.split(" ").find((c) => /^(nav|bm|menu)-/.test(c))) || "logo";
      const parts = [...bar.children].filter(vis), inner = [...bar.querySelectorAll(".nav-cta > *")].map((e) => (e.matches(".bm") ? e.querySelector(".bm-btn") : e)).filter(vis);
      const hit = (x, y) => { const a = x.getBoundingClientRect(), c = y.getBoundingClientRect(); return a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5; };
      for (const set of [parts, inner]) for (let i = 0; i < set.length; i++) {
        const r = set[i].getBoundingClientRect(); if (r.left < -0.5 || r.right > innerWidth + 0.5) bad.push(`${name(set[i])} outside the screen (${r.left.toFixed(0)} to ${r.right.toFixed(0)})`);
        for (let j = i + 1; j < set.length; j++) if (hit(set[i], set[j])) bad.push(`${name(set[i])} overlaps ${name(set[j])}`);
      }
      for (const e of [...bar.querySelectorAll(".nav-links a, .nav-regions a, .nav-start, .menu-btn, .bm-btn")].filter(vis)) {
        if (e.scrollWidth > e.clientWidth + 1) bad.push(`${e.textContent.trim()} clipped`);
        const g = document.createRange(); g.selectNodeContents(e); const ys = new Set([...g.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round((r.top + r.bottom) / 2 / 8)));
        if (ys.size > 1 && !e.matches(".bm-btn")) bad.push(`${e.textContent.trim()} wraps`);
      }
      const logo = bar.firstElementChild, lg = logo.getBoundingClientRect(); for (const c of logo.children) { const r = c.getBoundingClientRect(); if (r.width > 0 && (r.right > lg.right + 1 || r.left < lg.left - 1)) bad.push("logo spills out of its box"); }
      for (const e of document.querySelectorAll(".site-header *, .site-footer *")) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.right > innerWidth + 1) { bad.push(`${e.closest("footer") ? "footer" : "header"} content outside the screen`); break; } }
      // The header and footer (the same on every page) are measured element by element at every size. The page as a whole is also measured,
      // except on a phone-width screen with text at 150% or more, where some page sections outside this correction are still too wide.
      return { bad, scroll: (innerWidth < 500 && parseFloat(getComputedStyle(document.documentElement).fontSize) >= 24) || document.scrollingElement.scrollWidth <= innerWidth + 1, desktop: vis(bar.querySelector(".nav-links")), regions: vis(bar.querySelector(".nav-regions")), start: vis(bar.querySelector(".nav-start")), menu: vis(bar.querySelector(".menu-btn")), lbl: vis(bar.querySelector(".bm-lbl")), h: document.querySelector(".site-header .bar").getBoundingClientRect().height };
    });
    const tag = `${w}${z !== 100 ? ` text ${z}%` : ""} ${route}`;
    ok(m.bad.length === 0 && m.scroll, `header ${tag}: nothing clipped, overlapping, wrapped or outside the screen; no sideways scrolling`, m.bad.slice(0, 4).join(" | ") + (m.scroll ? "" : " | page scrolls sideways"));
    ok(m.desktop === m.regions && m.desktop === m.start && m.desktop !== m.menu, `header ${tag}: ${m.desktop ? "full navigation" : "compact header with the Menu button"}, never a mixture`, JSON.stringify(m));
    if (z === 100) ok(m.desktop === (w > 1180) && m.lbl === (w > 1500 || (w <= 1180 && w > 520)) && Math.round(m.h) === 68, `header ${tag}: normal text size keeps the approved layout (${w > 1180 ? "full navigation" : "Menu"}, brief label ${m.lbl ? "shown" : "hidden"}, 68 px bar)`, JSON.stringify(m));
    if (route === "/company") await p.screenshot({ path: path.join(OUT, `${LABEL}-6-header${z !== 100 ? "-text" + z : ""}-${w}.png`), clip: { x: 0, y: 0, width: w, height: Math.min(220, Math.ceil(m.h) + 40) } });
    if (m.menu && route === "/company") {
      await p.locator(".menu-btn").click(); await sleep(150);
      const links = p.locator("#mobile-menu a"); const n = await links.count(); await links.last().scrollIntoViewIfNeeded().catch(() => {});
      const mm = await p.evaluate(() => { const l = [...document.querySelectorAll("#mobile-menu a")], last = l[l.length - 1].getBoundingClientRect(); return { in: l.every((a) => { const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }), reach: last.bottom <= innerHeight + 1 && last.top >= 0, scroll: document.querySelector("#mobile-menu").scrollWidth <= innerWidth + 1 }; });
      if (z !== 100 && [390, 1440].includes(w)) await p.screenshot({ path: path.join(OUT, `${LABEL}-6-header-menu-text${z}-${w}.png`) });
      const hrefs = await p.locator("#mobile-menu a").evaluateAll((x) => x.map((a) => a.getAttribute("href")));
      await p.keyboard.press("Escape"); await sleep(120); const closed = (await p.locator("#mobile-menu").count()) === 0 && (await p.evaluate(() => document.activeElement?.classList.contains("menu-btn")));
            // Named destinations rather than a global count: the menu must offer these, and Insights only when a public article exists (none in this fixture).
      const named = ["/work", "/technologies", "/solutions", "/company", "/contact"].every((h) => hrefs.includes(h)) && !hrefs.includes("/insights");
      ok(named && mm.in && mm.reach && mm.scroll && closed, `header ${tag}: the menu opens with the named destinations (${n} links) inside the screen, the last one can be reached, Escape closes it and returns focus`, JSON.stringify(mm) + " closed " + closed);
    }
    await ctx.close();
  }
}

// ---------- 1 and 2: map panel technologies and the delivery-location directory
async function map(p, w) {
  await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await sleep(600);
  await p.locator(".pm-cols .pm-li", { hasText: "Dubai" }).first().click(); await revealDetail(p); await p.waitForSelector("[data-map-techs]");
  const chips = (label) => p.evaluate((label) => {
    const out = { label, n: 0, bad: [] };
    const list = [...document.querySelectorAll(".pm-techs li a")]; out.n = list.length;
    const rects = list.map((a) => a.getBoundingClientRect());
    list.forEach((a, i) => {
      const r = rects[i], range = document.createRange(); range.selectNodeContents(a); const t = range.getBoundingClientRect(), cs = getComputedStyle(a);
      const L = t.left - r.left, R = r.right - t.right, T = t.top - r.top, B = r.bottom - t.bottom, name = a.textContent.trim();
      if (L < 11.5 || R < 11.5) out.bad.push(`${name}: side padding ${L.toFixed(1)}/${R.toFixed(1)}`);
      if (L > 17 || R > 17) { if (range.getClientRects().length < 2) out.bad.push(`${name}: side padding too wide ${L.toFixed(1)}/${R.toFixed(1)}`); }
      if (T < 4 || B < 4 || Math.abs(T - B) > 2) out.bad.push(`${name}: vertical ${T.toFixed(1)}/${B.toFixed(1)}`);
      if (a.scrollWidth > a.clientWidth + 1 || cs.textOverflow === "ellipsis") out.bad.push(`${name}: clipped`);
      if (r.right > a.closest(".pm-panel").getBoundingClientRect().right + 0.5) out.bad.push(`${name}: outside panel`);
      rects.forEach((o, j) => { if (j > i && !(o.left >= r.right - 0.5 || o.right <= r.left + 0.5 || o.top >= r.bottom - 0.5 || o.bottom <= r.top + 0.5)) out.bad.push(`${name}: overlaps ${list[j].textContent}`); });
    });
    return out;
  }, label);
  let c = await chips("collapsed");
  ok(c.n === 8 && c.bad.length === 0, `${w} map chips collapsed: text inside the pill with 12 to 16 px at the sides (${c.n})`, c.bad.slice(0, 4).join(" | "));
  await shot(p.locator(".pm-panel"), "1-map-chips-collapsed", w);
  await p.locator("[data-map-techs-more]").click(); await sleep(150);
  c = await chips("expanded");
  ok(c.n === 13 && c.bad.length === 0, `${w} map chips expanded: all ${c.n} contained, none overlapping`, c.bad.slice(0, 4).join(" | "));
  const names = await p.locator(".pm-techs li a").allTextContents();
  ok(["DNA XS", "TriAxis Display", "Immersive Room & Tunnel", "Robotic Arm Experiences", "Interactive Globe"].every((n) => names.includes(n)) && names.some((n) => /FIXTURE long name/.test(n)), `${w} map chips: the named technologies and one long name are among them`);
  ok((await p.locator("[data-map-techs-more]").textContent()) === "Show fewer" && (await p.locator(".pm-techs li a").first().getAttribute("href")).startsWith("/technologies/"), `${w} map chips: Show fewer and technology links kept`);
  await shot(p.locator(".pm-panel"), "1-map-chips-expanded", w);

  const d = await p.evaluate(() => {
    const ul = document.querySelector(".pm-cols"), items = [...ul.querySelectorAll("li")], bad = [];
    const cols = [...new Set(items.map((li) => Math.round(li.getBoundingClientRect().left)))];
    const widths = items.map((li) => li.getBoundingClientRect().width), heights = items.map((li) => li.getBoundingClientRect().height);
    for (const li of items) {
      const b = li.querySelector("b"), r = li.querySelector(".pm-li").getBoundingClientRect(), name = b.textContent;
      // no word of the name may be split across lines
      const node = b.firstChild; let at = 0;
      for (const word of name.split(/\s+/)) { const s = name.indexOf(word, at), range = document.createRange(); range.setStart(node, s); range.setEnd(node, s + word.length); at = s + word.length; if (range.getClientRects().length > 1) bad.push(`${name}: "${word}" split`); }
      if (["Abu Dhabi", "Las Vegas"].includes(name) && b.getClientRects().length > 1 && ul.getBoundingClientRect().width / cols.length > 150) bad.push(`${name}: wrapped`);
      const n = li.querySelector(".pm-n"); if (n) { const nr = n.getBoundingClientRect(); const gap = r.right - nr.right; if (gap < 6 || gap > 14) bad.push(`${name}: count ${gap.toFixed(1)} px from the right edge`); if (Math.abs((nr.top + nr.bottom) / 2 - (r.top + r.bottom) / 2) > 1.5) bad.push(`${name}: count not centred`); }
      const mk = li.querySelector("i").getBoundingClientRect(); const ml = mk.left + mk.width / 2 - r.left; if (Math.abs(ml - 17) > 3.5) bad.push(`${name}: marker centre at ${ml.toFixed(1)}`);
      if (b.getBoundingClientRect().right > (n ? n.getBoundingClientRect().left : r.right) + 0.5) bad.push(`${name}: name runs into the count`);
      const sub = li.querySelector("small, .pm-li > span, .pm-nm > span"); if (sub && sub.getBoundingClientRect().right > r.right + 0.5) bad.push(`${name}: Country label outside`);
    }
    return { cols: cols.length, n: items.length, bad, wSpread: Math.max(...widths) - Math.min(...widths), hSpread: Math.max(...heights) - Math.min(...heights), width: ul.getBoundingClientRect().width,
      names: items.map((li) => li.querySelector("b").textContent), country: items.filter((li) => /Country/.test(li.textContent)).map((li) => li.querySelector("b").textContent),
      offices: [...document.querySelectorAll(".pm-list > div:first-child .pm-li b")].map((b) => b.textContent) };
  });
  ok(d.bad.length === 0, `${w} locations: no name split inside a word; marker, name and count aligned`, d.bad.slice(0, 5).join(" | "));
  ok(d.wSpread < 1.5 && d.hSpread < 1.5, `${w} locations: equal column widths and row heights`, `width spread ${d.wSpread.toFixed(1)}, height spread ${d.hSpread.toFixed(1)}`);
  // Hero kit: the list is the full width of the left column and holds up to four columns whenever the container is wide enough (768 px: one column page, 681 px list).
  const want = w >= 1280 ? [4] : w >= 1024 ? [3, 4] : w >= 700 ? [2, 3, 4] : w >= 380 ? [2] : [1, 2];
  ok(want.includes(d.cols), `${w} locations: ${d.cols} column(s) in ${Math.round(d.width)} px`, `expected ${want.join(" or ")}`);
  ok(d.n === 20 && d.offices.join() === "Dubai,Riyadh,Poznań", `${w} locations: all 20 kept, three offices (the per-row Country label was removed with the legend simplification, E05-02)`, `${d.n} / ${d.country} / ${d.offices}`);
  // selection still synchronised: list -> panel and marker
  await p.locator(".pm-cols .pm-li", { hasText: "Brazil" }).click(); await sleep(200);
  const sync = await p.evaluate(() => ({ panel: document.querySelector(".pm-panel h3")?.textContent, pressed: [...document.querySelectorAll(".pm-cols .pm-li[aria-pressed=true] b")].map((b) => b.textContent).join(), mk: document.querySelector(".pm-mk[data-on]")?.getAttribute("data-place"), eyebrow: document.querySelector(".pm-panel .eyebrow")?.textContent }));
  ok(sync.panel === "Brazil" && sync.pressed === "Brazil" && sync.mk === "brazil" && /country marker/.test(sync.eyebrow), `${w} locations: selecting Brazil moves the list, the marker and the panel together (country level)`, JSON.stringify(sync));
  await p.locator(".pm-cols .pm-li", { hasText: "Dubai" }).first().click(); await sleep(250);
  await shot(p.locator(".pm-list"), "2-locations", w);
  ok(await noScroll(p), `${w} map: no sideways scrolling`);
}

// ---------- 3: clients
const EXPECT = { // published fixture state: the project each client must show (title contains)
  "Global Biofuels Alliance": ["COP30"], AWS: ["GITEX"], Aldar: ["Fahid Island", "Aldar Wilds"], Aramco: ["IKTVA"], "Riyadh Air": ["Arabian Travel Market"], "Etihad Airways": ["F1 Etihad Airways"],
};
async function clients(p, w, phone) {
  await p.goto(BASE + "/#clients", { waitUntil: "load" }); await p.waitForSelector(".cl-nodes"); await sleep(500);
  const state = () => p.evaluate(() => ({ on: [...document.querySelectorAll(".cl-node[aria-pressed=true]")].map((b) => b.textContent.trim()), marked: [...document.querySelectorAll(".cl-node[data-on]")].length,
    h3: document.querySelector(".cl-story h3")?.textContent ?? null, links: [...document.querySelectorAll(".cl-story li a")].map((a) => ({ t: a.querySelector("b").textContent, href: a.getAttribute("href"), meta: a.querySelector("span").textContent })),
    plain: !!document.querySelector(".cl-story[data-plain]"), buttons: document.querySelectorAll("button.cl-node").length, all: document.querySelectorAll(".cl-node").length, lede: document.querySelector("#clients .lede")?.textContent ?? "" }));
  const s0 = await state();
  ok(s0.all === 35 && s0.buttons === s0.all, `${w} clients: every displayed name is a button (${s0.buttons} of ${s0.all})`);
  const seq = ["Global Biofuels Alliance", "AWS", "Aldar", "Aramco", "Riyadh Air", "Etihad Airways", "Pure Storage", "AWS", "Global Biofuels Alliance"];
  const bad = []; const seen = [];
  for (const name of seq) {
    const b = p.locator(".cl-node", { hasText: new RegExp(`^${name}$`) });
    if (!(await b.evaluate((e) => e.tagName === "BUTTON"))) { bad.push(`${name}: not selectable`); continue; }
    await b.scrollIntoViewIfNeeded(); if (phone) await b.tap(); else await b.click(); await sleep(120);
    const s = await state();
    if (s.on.join() !== name || s.marked !== 1) bad.push(`${name}: active = ${s.on.join("+") || "none"} (${s.marked} marked)`);
    if (s.h3 !== name) bad.push(`${name}: panel says ${s.h3}`);
    seen.push(s.h3);
    const want = MODE === "published" ? (EXPECT[name] ?? []) : name === "Global Biofuels Alliance" ? ["COP30"] : [];
    if (want.length !== s.links.length || !want.every((t, i) => s.links[i].t.includes(t))) bad.push(`${name}: work shown = [${s.links.map((l) => l.t).join("; ")}], expected [${want.join("; ")}]`);
    for (const l of s.links) { const r = await p.request.get(BASE + l.href); if (r.status() !== 200 || !(/·\s*\d{4}/.test(l.meta) || /\b(19|20)\d{2}\b/.test(l.t))) /* E05-01: the year is shown once, in the title or after the place, never twice */ bad.push(`${name}: ${l.href} -> ${r.status()} "${l.meta}"`); }
    if (want.length === 0 && (!s.plain || (await p.locator(".cl-story ul").count()) > 0)) bad.push(`${name}: no name-only state`);
    if (want.length === 0) { const pl = await p.evaluate(() => { const st = document.querySelector(".cl-story"), a = st.querySelector(".cl-none a"), r = a?.getBoundingClientRect(), sr = st.getBoundingClientRect(); return { text: st.innerText, cta: a?.textContent ?? "", href: a?.getAttribute("href"), links: st.querySelectorAll("a").length, inside: !!r && r.left >= sr.left && r.right <= sr.right + 1 && r.height >= 40 }; });
      if (pl.cta !== "Explore our work →" || pl.href !== "/work" || pl.links !== 1 || !pl.inside) bad.push(`${name}: call to action = "${pl.cta}" -> ${pl.href}`);
      if (/\b(no|not|yet|none|missing|coming|soon|unavailable|sorry|being added)\b/i.test(pl.text) || !pl.text.includes(name)) bad.push(`${name}: wording suggests something is missing: "${pl.text.replace(/\n/g, " / ")}"`); }
    if (name === "Aldar" || name === "Pure Storage") await shot(p.locator("#clients .container"), `3-clients-${name.toLowerCase().replace(/ /g, "-")}-${MODE}`, w);
  }
  ok(bad.length === 0, `${w} clients (${MODE} fixture): ${seq.length} consecutive selections each move the highlight, update the panel and show the right published work`, bad.slice(0, 5).join(" | "));
  ok(new Set(seen).size >= 7, `${w} clients: the panel changed for seven different names`, seen.join(", "));
  const st = await state();
  ok(MODE === "published" ? /Select a name to see the published work connected with it\.|Select a client to explore our work together\.|Explore selected collaborations\./.test(st.lede) : !/highlighted/.test(st.lede) && st.lede.length > 10, `${w} clients: instruction matches the interaction ("${st.lede}")`);
  if (!phone) { // keyboard: one tab stop, arrows move the selection, Enter/Space keep it
    await p.locator(".cl-node", { hasText: /^Aldar$/ }).focus(); await p.keyboard.press("ArrowRight"); await sleep(120); const a = await state();
    await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft"); await sleep(120); const b2 = await state();
    const stops = await p.evaluate(() => document.querySelectorAll(".cl-node[tabindex='0']").length);
    const ring = await p.evaluate(() => { const e = document.activeElement, cs = getComputedStyle(e); return e.classList.contains("cl-node") && (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2); });
    ok(a.on.join() === "stc" && b2.on.join() === "Aramco" && stops === 1 && ring, `${w} clients: arrow keys move the selection (Aldar → stc → Aramco), one tab stop, visible focus ring`, `${a.on} / ${b2.on} / stops ${stops} / ring ${ring}`);
  }
  ok(await noScroll(p), `${w} clients: no sideways scrolling`);
}

// ---------- 4: company process
async function company(p, w) {
  await p.goto(BASE + "/company", { waitUntil: "load" }); await p.waitForSelector(".co-life"); await p.locator(".co-life").scrollIntoViewIfNeeded(); await sleep(700);
  const d = await p.evaluate(() => {
    const steps = [...document.querySelectorAll(".co-life .co-step")]; const r = (e) => e.getBoundingClientRect(); const mid = (e) => (r(e).top + r(e).bottom) / 2;
    const rows = []; for (const s of steps) { const y = Math.round(mid(s.querySelector(".ico"))); let row = rows.find((x) => Math.abs(x.y - y) < 3); if (!row) rows.push(row = { y, items: [] }); row.items.push(s); }
    const bad = []; const spread = (v) => Math.max(...v) - Math.min(...v);
    const sideBySide = rows.some((x) => x.items.length > 1);
    rows.forEach((row, ri) => {
      if (row.items.length < 2) return;
      const top = (sel) => row.items.map((s) => r(s.querySelector(sel)).top);
      for (const [sel, what] of [[".n", "numbers"], ["h3", "headings"], ["p", "descriptions"]]) if (spread(top(sel)) > 1) bad.push(`row ${ri + 1}: ${what} start ${spread(top(sel)).toFixed(1)} px apart`);
      if (spread(row.items.map((s) => r(s).width)) > 1) bad.push(`row ${ri + 1}: unequal widths`);
      const xs = row.items.map((s) => r(s.querySelector(".ico")).left); const gaps = xs.slice(1).map((x, i) => x - xs[i]); if (gaps.length > 1 && spread(gaps) > 1) bad.push(`row ${ri + 1}: unequal spacing`);
    });
    for (const s of steps) { const p = s.querySelector("p"); if (parseFloat(getComputedStyle(p).fontSize) < 12.5) bad.push("description smaller than 12.5 px"); if (p.scrollWidth > p.clientWidth + 1) bad.push("description clipped"); }
    // the connection: every track segment runs through the vertical (or, in the timeline, horizontal) centre of its icon
    const tracks = [...document.querySelectorAll(".co-life .co-track")]; let off = 0;
    for (const t of tracks) { const ico = t.parentElement.querySelector(".ico"); const tr = r(t); off = Math.max(off, sideBySide ? Math.abs((tr.top + tr.bottom) / 2 - mid(ico)) : Math.abs((tr.left + tr.right) / 2 - (r(ico).left + r(ico).right) / 2)); }
    const first = steps[0], last = steps[steps.length - 1];
    return { n: steps.length, rows: rows.map((x) => x.items.length), bad, tracks: tracks.length, off, sideBySide,
      icons: steps.map((s) => s.querySelector(".ico svg")?.outerHTML.length + ":" + (s.querySelector(".ico svg")?.innerHTML ?? "").slice(0, 60)), heads: steps.map((s) => s.querySelector("h3").textContent), nums: steps.map((s) => s.querySelector(".n").textContent), bodies: steps.map((s) => s.querySelector("p")?.textContent ?? ""),
      lights: document.querySelectorAll(".co-life .co-track em").length, anim: getComputedStyle(document.querySelector(".co-life")).animationName };
  });
  const N = Number(process.env.STEPS || 7); const SHARED = process.env.SHARED === "1"; // 7 = the approved site content; 8 = eight different stages; SHARED=1 = eight stages of which two legitimately share the heading "Support"
  const want = w >= 1280 ? String(N) : w >= 700 ? [Math.ceil(N / 2), N - Math.ceil(N / 2)].join() : Array(N).fill(1).join();
  ok(d.n === N && d.rows.join() === want, `${w} company: ${N} steps laid out ${d.rows.join(" + ")}`, `expected ${want}`);
  ok(d.bad.length === 0, `${w} company: numbers, headings and descriptions start on shared lines; equal widths and spacing; readable text`, d.bad.slice(0, 4).join(" | "));
  ok(d.tracks === N && d.off <= 1.5 && d.lights === N && d.anim !== "none", `${w} company: connection runs through the centre of all ${N} icons and the light covers every step`, `tracks ${d.tracks}, off-centre ${d.off?.toFixed?.(1)}, lights ${d.lights}, animation ${d.anim}`);
  ok(new Set(d.icons).size === N, `${w} company: ${N} distinct icons`, `${new Set(d.icons).size} distinct`);
  if (SHARED) ok(d.heads[6] === "Support" && d.heads[7] === "Support" && /for one event or for years/.test(d.bodies[6]) && /second stage that shares the heading/.test(d.bodies[7]) && d.nums.join() === "01,02,03,04,05,06,07,08", `${w} company: two stages sharing a heading are both shown, in CMS order, each with its own description and number`, d.heads.join(" / "));
  else ok(d.heads.join("|") === (N === 7 ? "Strategy|Creative & content|Software|Hardware & engineering|Integration & testing|Installation|Support" : "Strategy|Creative & content|Software|Hardware & engineering|Integration & testing|Installation|Support|Eighth stage (FIXTURE, layout check only)") && /for one event or for years/.test(d.bodies[6]) && d.nums.length === N && d.nums[N - 1] === String(N).padStart(2, "0"), `${w} company: the CMS sequence is shown unchanged (${N} stages, order, headings and descriptions)`, d.heads.join(" / "));
  await shot(p.locator(".co-life"), SHARED ? "4-company-process-shared-heading-check" : N === 7 ? "4-company-process" : `4-company-process-${N}-stages-check`, w);
  ok(await noScroll(p), `${w} company: no sideways scrolling`);
}

// ---------- 5: header project brief
async function brief(ctx, w, name, own, ref, zoom) {
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript(({ own, ref }) => { try { if (!sessionStorage.getItem("vf")) { localStorage.setItem("enginious.brief.v1", JSON.stringify(own)); if (ref) sessionStorage.setItem("enginious.enquiry.ref", JSON.stringify(ref)); sessionStorage.setItem("vf", "1"); } } catch {} }, { own, ref });
  await p.goto(BASE + "/europe", { waitUntil: "load" }); if (zoom) await p.addStyleTag({ content: `html { font-size: ${zoom}% !important; }` });
  await p.waitForSelector(".bm-btn"); await sleep(400); await p.locator(".bm-btn").click(); await p.waitForSelector("[data-brief-panel]"); await sleep(250);
  if (ref && (await p.locator("[data-brief-project-more]").count())) { await p.locator("[data-brief-project-more]").click(); await sleep(120); }
  const d = await p.evaluate(() => {
    const panel = document.querySelector("[data-brief-panel]"), pr = panel.getBoundingClientRect(), cs = getComputedStyle(panel), bad = [];
    const padL = parseFloat(cs.paddingLeft), inner = { l: pr.left + padL - 0.5, r: pr.right - parseFloat(cs.paddingRight) + 0.5 };
    if (pr.left < 0 || pr.right > window.innerWidth + 0.5) bad.push(`panel outside the viewport (${pr.left.toFixed(0)} to ${pr.right.toFixed(0)} of ${window.innerWidth})`);
    if (panel.scrollWidth > panel.clientWidth + 1) bad.push("panel scrolls sideways");
    if (padL < 14) bad.push("padding under 14 px");
    for (const e of panel.querySelectorAll("p, li, a, button, b, small, span")) {
      const r = e.getBoundingClientRect(); if (!r.width) continue; const what = (e.className || e.tagName) + ' "' + e.textContent.trim().slice(0, 28) + '"';
      if (r.left < inner.l || r.right > inner.r) bad.push(`${what} crosses the padding (${(r.left - pr.left).toFixed(0)} to ${(pr.right - r.right).toFixed(0)})`);
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible") bad.push(`${what} hidden text`);
      if (getComputedStyle(e).textOverflow === "ellipsis") bad.push(`${what} ellipsis`);
    }
    const acts = [...panel.querySelectorAll(".bm-actions a")].map((a) => a.getBoundingClientRect());
    acts.forEach((a, i) => acts.forEach((b, j) => { if (j > i && !(b.left >= a.right - 0.5 || b.right <= a.left + 0.5 || b.top >= a.bottom - 0.5 || b.bottom <= a.top + 0.5)) bad.push("action buttons overlap"); }));
    const head = panel.querySelector(".bm-head"), t = head.querySelector(".bm-title").getBoundingClientRect(), c = head.querySelector(".bm-count").getBoundingClientRect();
    if (c.right > inner.r || (c.left < t.right - 0.5 && c.top < t.bottom - 2 && c.bottom > t.top + 2)) bad.push("count label collides with the title");
    return { bad: [...new Set(bad)], count: panel.querySelector("[data-brief-count]").textContent, badge: document.querySelector("[data-brief-badge]")?.textContent ?? "" /* hidden while the brief is empty (E05-10) */, own: panel.querySelectorAll("[data-brief-item]").length, proj: panel.querySelectorAll("[data-brief-project-item]").length,
      empty: panel.querySelector(".bm-empty")?.getBoundingClientRect().height ?? 0, over: !!panel.querySelector("[data-brief-over]"), full: !!panel.querySelector("[data-brief-limit]"), acts: acts.length };
  });
  ok(d.bad.length === 0, `${w}${zoom ? " text " + zoom + "%" : ""} brief ${name}: text wraps, nothing crosses the border, panel inside the viewport (${d.count}; ${d.own} own, ${d.proj} from project, ${d.acts} actions)`, d.bad.slice(0, 4).join(" | "));
  if (SHOT.has(w)) await p.screenshot({ path: path.join(OUT, `${LABEL}-5-brief-${name}${zoom ? "-text" + zoom : ""}-${w}.png`), clip: { x: 0, y: 0, width: w, height: Math.min(900, p.viewportSize().height) } });
  if (name === "zero" && !zoom) { // keyboard, Escape, outside click and focus are unchanged
    await p.keyboard.press("Escape"); const a = await p.evaluate(() => ({ open: !!document.querySelector("[data-brief-panel]"), focus: document.activeElement?.className }));
    await p.keyboard.press("Enter"); await sleep(100); const b = await p.locator("[data-brief-panel]").count();
    await p.mouse.click(5, p.viewportSize().height - 5); await sleep(100); const c = await p.locator("[data-brief-panel]").count();
    ok(!a.open && /bm-btn/.test(a.focus) && b === 1 && c === 0, `${w} brief: Escape closes and returns focus, Enter reopens, an outside click closes`, JSON.stringify({ a, b, c }));
  }
  ok(errs.length === 0, `${w} brief ${name}: no page error`, errs.join(" | "));
  await p.close(); return d;
}

(async () => {
  const b = await chromium.launch();
  const techs = require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", "select slug from content_published where type='technology' order by sort_order"]).toString().trim().split("\n");
  const refId = require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", "select item_id from content_published where type='project' and slug='global-health-exhibition-2025'"]).toString().trim();
  const D13 = ["dna-xs", "arc-shift", "triaxis", "tri-helix", "circular-dial", "immersive-room", "robotic-arm", "interactive-games", "holotube", "arc-revolve", "sliding-screen", "kinetic-wall-ceiling", "touch-and-throw"];
  const REST = techs.filter((t) => !D13.includes(t)); // seven technologies the reference project does not use
  const REF = { slug: "global-health-exhibition-2025", id: refId };
  const only = process.env.ONLY ? process.env.ONLY.split(",") : ["map", "clients", "company", "brief", "header"];
  if (only.includes("header")) await header(b);
  for (const w of WIDTHS) {
    const phone = w < 500;
    const ctx = await b.newContext({ viewport: { width: w, height: phone ? 780 : 950 }, hasTouch: phone, isMobile: phone, reducedMotion: "no-preference" });
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    if (only.includes("map")) await map(p, w);
    if (only.includes("clients")) await clients(p, w, phone);
    if (only.includes("company")) await company(p, w);
    ok(errs.length === 0, `${w} pages: no page error`, errs.join(" | ")); await p.close();
    if (only.includes("brief")) {
      await brief(ctx, w, "zero", [], null);
      await brief(ctx, w, "one", ["holotube"], null);
      const t12 = await brief(ctx, w, "twelve", D13.slice(1), null);
      const r13 = await brief(ctx, w, "reference-13", [], REF);
      const comb = await brief(ctx, w, "combined", REST.slice(0, 6), REF);
      const max = await brief(ctx, w, "maximum", [...REST, ...D13.slice(0, 5)], REF);
      ok(t12.own === 12 && t12.full && r13.proj === 13 && r13.count === "13 technologies" && comb.own === 6 && comb.proj === 13 && /^(19|20|21|22|23|24|25) technologies$/.test(max.count) && !max.over, `${w} brief: counts unchanged (12 own with the limit note; 13 from the project; combined ${comb.count}; largest ${max.count})`, JSON.stringify({ t12: t12.count, r13: r13.count, comb: comb.count, max: max.count }));
    }
    await ctx.close();
  }
  if (only.includes("brief")) for (const [w, z] of [[1280, 200], [390, 150]]) { // enlarged browser text
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await brief(ctx, w, "zero", [], null, z); await brief(ctx, w, "combined", REST.slice(0, 6), REF, z); await ctx.close();
  }
  if (only.includes("map") && process.env.ZOOM !== "0") for (const [w, z] of [[1280, 150], [390, 130]]) { // enlarged text on the other three areas
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
    await p.addInitScript((z) => document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = `html { font-size: ${z}% !important; }`; document.head.appendChild(s); }), z);
    await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await sleep(500); await p.locator(".pm-cols .pm-li", { hasText: "Dubai" }).first().click(); await revealDetail(p); await p.waitForSelector("[data-map-techs]");
    const z1 = await p.evaluate(() => { const bad = []; for (const a of document.querySelectorAll(".pm-techs li a")) { const r = a.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(a); const t = g.getBoundingClientRect(); if (t.left - r.left < 11 || r.right - t.right < 11) bad.push(a.textContent); }
      for (const bEl of document.querySelectorAll(".pm-cols .pm-li b")) { const node = bEl.firstChild, name = bEl.textContent; let at = 0; for (const word of name.split(/\s+/)) { const s = name.indexOf(word, at), g = document.createRange(); g.setStart(node, s); g.setEnd(node, s + word.length); at = s + word.length; if (g.getClientRects().length > 1) bad.push(name + " split"); } }
      return { bad, scroll: [...document.querySelectorAll(".pm-list, .pm-list *, .pm-panel, .pm-panel *")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1) }; });
    ok(z1.bad.length === 0 && z1.scroll, `${w} text ${z}%: chips keep their padding, no location name is split, the map lists stay inside the screen`, z1.bad.slice(0, 4).join(" | "));
    await p.goto(BASE + "/company", { waitUntil: "load" }); await p.waitForSelector(".co-life"); await sleep(400);
    const z2 = await p.evaluate(() => ({ scroll: [...document.querySelectorAll(".co-life, .co-life *")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.getBoundingClientRect().left >= -1), clipped: [...document.querySelectorAll(".co-step h3, .co-step p")].filter((e) => e.scrollWidth > e.clientWidth + 1).length }));
    ok(z2.scroll && z2.clipped === 0, `${w} text ${z}%: company process still fits, nothing clipped`);
    await p.locator(".co-life").scrollIntoViewIfNeeded(); await p.locator(".co-life").screenshot({ path: path.join(OUT, `${LABEL}-4-company-process-text${z}-${w}.png`), animations: "disabled" }).catch(() => {});
    await ctx.close();
  }
  if (process.env.VIDEO === "1") { // a short recording: five different clients selected one after another
    const dir = path.join(OUT, "video"); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir, size: { width: 1280, height: 720 } } });
    const p = await ctx.newPage(); await p.goto(BASE + "/#clients", { waitUntil: "load" }); await p.waitForSelector(".cl-nodes"); await p.locator("#clients").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 120)); await sleep(1200);
    for (const name of ["Global Biofuels Alliance", "AWS", "Aldar", "Aramco", "Riyadh Air", "Etihad Airways", "Pure Storage"]) { const n = p.locator(".cl-node", { hasText: new RegExp(`^${name}$`) }); await n.hover(); await sleep(450); await n.click(); await sleep(1500); }
    await p.close(); await ctx.close(); const f = fs.readdirSync(dir).find((x) => x.endsWith(".webm")); if (f) fs.renameSync(path.join(dir, f), path.join(OUT, `${LABEL}-3-client-selection-${MODE}.webm`)); console.log("video written");
  }
  await b.close();
  console.log(`\n${LABEL} (${MODE} clients): ${pass} passed, ${fail} failed`);
  if (fail) { console.log("FAILURES:\n- " + failures.join("\n- ")); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
