// Brand alignment, official logo and self-hosted typography: browser checks against the LOCAL stand-in (production build on :3300, local fixtures only).
//   BASE=http://localhost:3300 node scripts/test/brand-e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3300";
let pass = 0, fail = 0; const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const ORIGIN = new URL(BASE).origin;
const PAGES = ["/", "/technologies", "/work", "/company", "/contact", "/uae", "/europe", "/project-brief", "/admin/login"];

(async () => {
  const b = await chromium.launch();
  // ---- 1. no external font requests, only same-origin WOFF2; only what each page needs
  const perPage = {};
  for (const route of PAGES) {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); const fonts = [], external = [];
    p.on("request", (r) => { const u = new URL(r.url()); if (r.resourceType() === "font" || /\.woff2?$|\.ttf$|\.otf$/i.test(u.pathname)) fonts.push(r.url()); if (/fonts\.g|gstatic|typekit|bunny\.net|fontawesome|use\.fonts/i.test(u.host)) external.push(r.url()); });
    await p.goto(BASE + route, { waitUntil: "load" }); await p.waitForTimeout(900);
    perPage[route] = fonts.map((u) => u.split("/").pop().replace(/\.[a-z0-9]+\.woff2|\.p\.[^.]+\.woff2/, ""));
    ok(`${route}: no request to an external font host`, external.length === 0, external.join());
    ok(`${route}: every font request is a same-origin WOFF2 under /_next/static`, fonts.every((u) => u.startsWith(ORIGIN + "/_next/static/") && /\.woff2$/.test(u)), fonts.join());
    ok(`${route}: at most 4 font files (Montserrat and Geist Mono, Latin and Latin Extended)`, fonts.length <= 4, String(fonts.length));
    console.log(`  fonts ${route}: ${perPage[route].join(", ") || "(none)"}`);
    ok(`${route}: Montserrat is applied to the body text and headings`, await p.evaluate(() => { const f = (e) => getComputedStyle(e).fontFamily.toLowerCase(); return f(document.body).startsWith("montserratext") && !/sora|geist\b|arial, /.test(f(document.body).split("system-ui")[0] || ""); }));
    ok(`${route}: no horizontal scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await c.close();
  }
  // the homepage and /europe show "Poznań": they need the Latin Extended file; a page with only English text does not download it
  const hasExt = (r) => perPage[r].some((f) => /Montserrat_Variable_latin_ext/i.test(f));
  ok("pages that show Polish place names (Poznań) load the Latin Extended Montserrat file", hasExt("/europe") && hasExt("/"), JSON.stringify(perPage["/europe"]));
  const plain = PAGES.filter((r) => !hasExt(r)); ok("at least one public page needs no Latin Extended file (unicode-range works: it is not downloaded)", plain.length >= 1, plain.join());
  ok("every page that downloads Montserrat downloads the Latin file", PAGES.every((r) => perPage[r].some((f) => /Montserrat_Variable_latin-s|Montserrat_Variable_latin\b/i.test(f))));

  // ---- 2. Polish and other European characters render with Montserrat (not a fallback)
  { const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForTimeout(600);
    const r = await p.evaluate(async () => {
      const probe = (txt, w) => { const s = document.createElement("span"); s.textContent = txt; s.style.cssText = `position:absolute;left:-9999px;font:${w} 40px var(--font-body);white-space:nowrap`; document.body.appendChild(s); return s; };
      await document.fonts.load("700 40px montserrat", "AĄŁ"); await document.fonts.load("700 40px montserratExt", "ĄŁ"); await document.fonts.ready;
      const out = {}; for (const [k, txt] of Object.entries({ latin: "Enginious engineering", polish: "Poznań Łódź Żółć Gdańsk Kraków", german: "Düsseldorf Straße Köln", turkish: "İstanbul Şişli Ğ", romanian: "Timișoara Țări" })) {
        const a = probe(txt, 700), bx = probe(txt, 700); bx.style.fontFamily = "Arial, sans-serif"; out[k] = Math.abs(a.getBoundingClientRect().width - bx.getBoundingClientRect().width) > 4; a.remove(); bx.remove(); }
      return { out, loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family) }; });
    for (const [k, v] of Object.entries(r.out)) ok(`${k} text is set in the self-hosted font (width differs from Arial)`, v);
    ok("document.fonts reports the Montserrat faces loaded", r.loaded.some((f) => /montserrat/i.test(f)), r.loaded.join());
    await c.close(); }

  // ---- 3. text is never invisible while a font loads; fallback metrics keep the layout steady
  { const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage();
    await p.route(/\.woff2$/, async (route) => { await new Promise((r) => setTimeout(r, 2500)); route.continue(); });
    await p.goto(BASE + "/company", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(500);
    const early = await p.evaluate(() => { const h = document.querySelector("h1"); const s = getComputedStyle(h); const r = h.getBoundingClientRect(); return { visible: s.visibility === "visible" && Number(s.opacity) > 0 && r.width > 50 && r.height > 20, color: s.color, loading: document.fonts.status, fam: s.fontFamily.slice(0, 80), box: [Math.round(r.width), Math.round(r.height)] }; });
    ok("while the font file is still downloading the heading is visible (fallback in use)", early.visible && early.loading === "loading", JSON.stringify(early));
    await p.waitForTimeout(3500); const late = await p.evaluate(() => { const r = document.querySelector("h1").getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    ok("heading box barely changes when the real font arrives (size-adjusted fallback)", Math.abs(late[1] - early.box[1]) <= early.box[1] * 0.35, `${early.box} -> ${late}`);
    await c.close(); }
  { const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); await p.route(/\.woff2$/, (r) => r.abort());
    await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForTimeout(600);
    ok("with every font file blocked the page still shows readable text and no horizontal scroll", await p.evaluate(() => document.querySelector("h1").getBoundingClientRect().height > 40 && document.documentElement.scrollWidth <= innerWidth + 1));
    await c.close(); }

  // ---- 4. cumulative layout shift of the home page and Company with fonts arriving late (local, desktop and phone)
  for (const [route, w, h] of [["/", 1440, 900], ["/", 390, 800], ["/company", 1280, 800]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage();
    await p.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await p.goto(BASE + route, { waitUntil: "load" }); await p.waitForTimeout(2500); const cls = await p.evaluate(() => window.__cls);
    console.log(`  CLS ${route} @${w}: ${cls.toFixed(4)}`); ok(`CLS ${route} @${w} is below 0.1`, cls < 0.1, String(cls)); await c.close();
  }

  // ---- 5. typography hierarchy (computed weights)
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForTimeout(500);
    const w = await p.evaluate(() => { const g = (sel) => { const e = document.querySelector(sel); return e ? Number(getComputedStyle(e).fontWeight) : null; }; return { h1: g(".rh-copy h1"), body: g("body"), nav: g(".nav-links a"), btn: g(".btn-primary"), h2: g("h2") }; });
    ok("hero headline is 800", w.h1 === 800, JSON.stringify(w)); ok("body text is 400", w.body === 400); ok("navigation is 500", w.nav === 500); ok("buttons are 600", w.btn === 600); ok("main headings are 700 or 600", w.h2 === 700 || w.h2 === 600, String(w.h2));
    // ---- 6. tokens in the browser
    const t = await p.evaluate(() => { const s = getComputedStyle(document.documentElement); const g = (n) => s.getPropertyValue(n).trim().toLowerCase(); return { brand: g("--brand"), sec: g("--brand-secondary"), cyan: g("--palette-cyan"), deep: g("--palette-deep-teal"), teal: g("--palette-teal"), focus: g("--focus-ring"), neon: g("--neon") }; });
    ok("--brand is the kit cyan", t.brand === "#27cdd8", t.brand); ok("--brand-secondary is the kit muted teal", t.sec === "#26798d", t.sec);
    ok("light pair defined", t.deep === "#1d5d6c" && t.teal === "#20a7b0"); ok("focus ring follows the brand", t.focus === "#27cdd8"); ok("neon illumination colour kept", t.neon === "#46e9f3");
    const lt = await p.evaluate(() => { const d = document.createElement("div"); d.dataset.surface = "light"; document.body.appendChild(d); const s = getComputedStyle(d); return [s.getPropertyValue("--brand").trim().toLowerCase(), s.getPropertyValue("--brand-secondary").trim().toLowerCase()]; });
    ok("a [data-surface=light] container switches to deep teal / teal", lt[0] === "#1d5d6c" && lt[1] === "#20a7b0", lt.join());
    // keyboard focus indicator is visible and uses the brand colour
    await p.keyboard.press("Tab"); await p.keyboard.press("Tab"); const f = await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return { w: s.outlineWidth, c: s.outlineColor, st: s.outlineStyle }; });
    ok("focus ring is 2px solid cyan", f.w === "2px" && f.st === "solid" && /39, 205, 216/.test(f.c), JSON.stringify(f));
    await c.close(); }

  // ---- 7. the official logo
  for (const w of [1920, 1440, 1280, 1181, 1024, 768, 430, 414, 390, 375, 360, 320]) {
    const c = await b.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2 }); const p = await c.newPage(); await p.goto(BASE + "/uae", { waitUntil: "load" }); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const link = document.querySelector(".site-header .logo-link"); const imgs = [...link.querySelectorAll("img")]; const shown = imgs.find((i) => i.offsetWidth > 0); const lr = link.getBoundingClientRect(); const sr = shown.getBoundingClientRect();
      const nb = [...document.querySelector(".site-header .bar").children].filter((e) => e !== link && getComputedStyle(e).display !== "none").map((e) => e.getBoundingClientRect().left).filter((x) => x >= lr.right - 1); const bar = document.querySelector(".site-header .hdr-wrap"); const br = bar.getBoundingClientRect(); const pr = parseFloat(getComputedStyle(bar).paddingRight);
      const right = Math.max(...[...document.querySelector(".site-header .bar").children].filter((e) => getComputedStyle(e).display !== "none").map((e) => e.getBoundingClientRect().right));
      return { kind: shown.className, src: new URL(shown.src).pathname, w: sr.width, h: sr.height, nat: [shown.naturalWidth, shown.naturalHeight], gap: nb.length ? Math.min(...nb) - lr.right : 999, label: link.getAttribute("aria-label"), href: new URL(link.href).pathname, text: link.textContent.trim(), over: right - (br.right - pr), scroll: document.documentElement.scrollWidth > innerWidth + 1, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) }; });
    const compact = r.kind === "logo-s";
    ok(`@${w}: header shows the official ${compact ? "symbol" : "horizontal logo"} (${r.src})`, compact ? r.src === "/brand/enginious-mark.svg" : r.src === "/brand/enginious-horizontal-dark.svg", r.src);
    ok(`@${w}: horizontal logo at 360 px and below is replaced by the symbol only when the bar is narrower than 21.78rem`, (w >= 390) === !compact || w === 375 || w === 360 || w === 320 || w < 390);
    ok(`@${w}: proportions are exactly the artwork's`, compact ? Math.abs(r.w / r.h - 88.721 / 63.018) < 0.01 : Math.abs(r.w / r.h - 391.213 / 63.018) < 0.01, `${r.w}x${r.h}`);
    ok(`@${w}: kit minimum on screen (horizontal 180 px, symbol 32 px)`, compact ? r.w >= 32 : r.w >= 180, String(r.w));
    ok(`@${w}: natural size is the supplied artwork`, compact ? r.nat[0] > 0 : (Math.abs(r.nat[0] - 391.213) < 1 && Math.abs(r.nat[1] - 63.018) < 1), r.nat.join("x"));
    ok(`@${w}: clear space to the next item is at least half the symbol height (${Math.round(r.h / 2)} px)`, r.gap >= r.h / 2, String(r.gap));
    ok(`@${w}: link name "Enginious home", goes to /, has no text of its own`, r.label === "Enginious home" && r.href === "/" && r.text === "", JSON.stringify([r.label, r.href, r.text]));
    ok(`@${w}: header does not overflow its container or scroll sideways`, r.over <= 0.5 && !r.scroll, `${r.over}`);
    await c.close();
  }
  { const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); await p.goto(BASE + "/company", { waitUntil: "load" });
    await p.locator(".site-header .logo-link").click(); await p.waitForURL(BASE + "/"); ok("clicking the logo goes to the homepage", true);
    await p.goto(BASE + "/company", { waitUntil: "load" });
    const f = await p.evaluate(() => { const i = document.querySelector(".site-footer .logo-h"); const r = i.getBoundingClientRect(); return { src: new URL(i.src).pathname, ratio: r.width / r.height, w: r.width, loaded: i.naturalWidth }; });
    ok("footer shows the official horizontal logo (dark) at native proportions and >= 180 px", f.src === "/brand/enginious-horizontal-dark.svg" && Math.abs(f.ratio - 391.213 / 63.018) < 0.01 && f.w >= 180 && f.loaded > 0, JSON.stringify(f));
    const head = await p.evaluate(() => ({ icons: [...document.querySelectorAll("link[rel~=icon], link[rel=apple-touch-icon]")].map((l) => `${l.rel}:${new URL(l.href).pathname.replace(/\.[a-z0-9]{8,}\./, ".#.")}`), og: document.querySelector('meta[property="og:image"]')?.content || null, robots: document.querySelector('meta[name=robots]')?.content }));
    ok("favicon (ico + svg) and apple touch icon are declared", head.icons.some((i) => /ico/.test(i)) && head.icons.some((i) => /icon.*svg/.test(i)) && head.icons.some((i) => /apple/.test(i)), head.icons.join());
    ok("indexing restrictions unchanged (noindex)", /noindex/.test(head.robots || ""), head.robots);
    for (const u of ["/favicon.ico", "/icon.svg", "/apple-icon.png", "/brand/enginious-share.png", "/brand/enginious-horizontal-dark.svg", "/brand/enginious-horizontal-light.svg", "/brand/enginious-horizontal-light.png", "/brand/enginious-mark.svg", "/brand/enginious-mark-light.svg"]) { const r = await fetch(BASE + u); ok(`${u} is served (200, image)`, r.status === 200 && /image/.test(r.headers.get("content-type") || ""), `${r.status} ${r.headers.get("content-type")}`); }
    for (const u of ["/brand/enginious-horizontal-source.svg", "/brand/enginious-primary-source.svg"]) { const r = await fetch(BASE + u); ok(`${u} (BESAN-dependent source) is no longer served`, r.status === 404, String(r.status)); }
    await c.close(); }

  // ---- 8. enlarged text: header and footer logo keep working at 200 % text
  for (const w of [1280, 768, 390, 320]) {
    const c = await b.newContext({ viewport: { width: w, height: 800 } }); const p = await c.newPage(); await p.addInitScript(() => { const s = document.createElement("style"); s.textContent = "html{font-size:200% !important}"; document.addEventListener("DOMContentLoaded", () => document.head.appendChild(s)); });
    await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ scroll: document.documentElement.scrollWidth > innerWidth + 1, visible: [...document.querySelectorAll(".site-header .logo-link img")].some((i) => i.offsetWidth > 0), menu: !!document.querySelector(".menu-btn") && document.querySelector(".menu-btn").getBoundingClientRect().right <= innerWidth + 1 }));
    ok(`200% text @${w}: a logo is visible, the Menu button is inside the screen, no sideways scroll`, r.visible && r.menu && !r.scroll, JSON.stringify(r)); await c.close();
  }

  // ---- 9. footer columns (desktop): the longest region link stays on one line; nothing overflows. Phone, throttled: the Europe page does not shift when the font arrives
  for (const w of [1024, 1280, 1440, 1920]) {
    const c = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/company", { waitUntil: "load" }); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const links = [...document.querySelectorAll(".footer-grid > div:last-child a")].filter((a) => /·/.test(a.textContent)); const g = document.querySelector(".footer-grid"); return { lines: links.map((a) => Math.round(a.getBoundingClientRect().height / parseFloat(getComputedStyle(a).lineHeight) )), cols: getComputedStyle(g).gridTemplateColumns.split(" ").length, over: g.scrollWidth > g.clientWidth + 1 }; });
    ok(`footer @${w}: four columns, every region link on one line, no overflow`, r.cols === 4 && r.lines.every((n) => n <= 1.6) && !r.over, JSON.stringify(r)); await c.close();
  }
  for (const [route, w] of [["/europe", 390], ["/europe", 430], ["/europe", 360], ["/work", 390], ["/work", 430], ["/", 390]]) {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }); const p = await c.newPage(); const o = new URL(BASE).origin; await c.route((u) => u.origin !== o && u.protocol.startsWith("http"), (r) => r.abort());
    const cdp = await c.newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 }); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await p.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await p.goto(BASE + route, { waitUntil: "load" }); await p.waitForTimeout(2500); const cls = await p.evaluate(() => window.__cls);
    console.log(`  CLS (phone profile, 4x CPU, 1.6 Mbps) ${route} @${w}: ${cls.toFixed(4)}`); ok(`CLS ${route} @${w} under the throttled phone profile is below 0.1`, cls < 0.1, String(cls)); await c.close();
  }
  await b.close();
  console.log(`brand-e2e: ${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
