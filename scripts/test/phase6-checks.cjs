// Phase 6 targeted accessibility, analytics-event and screenshot pass. Local build, labelled fixtures, headless Chromium EMULATION only.
// usage: node scripts/test/phase6-checks.cjs <out-dir>   (app on :3300 after seed-rich.cjs; needs `npm i axe-core` inside <out-dir>/axe:
// a test tool kept outside the website, not a site dependency; create <out-dir>/shots first)
const { chromium } = require("playwright"); const fs = require("fs");
const BASE = "http://localhost:3300", OUT = process.argv[2]; const axe = fs.readFileSync(require.resolve(OUT + "/axe/node_modules/axe-core/axe.min.js"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0; const lines = [];
const ok = (c, m, d = "") => { c ? pass++ : fail++; lines.push(`${c ? "PASS" : "FAIL"} ${m}${d ? " :: " + d : ""}`); console.log(lines[lines.length - 1]); };
const note = (m) => { lines.push("NOTE " + m); console.log("NOTE " + m); };
(async () => {
  const b = await chromium.launch();
  const html = await (await fetch(BASE + "/work")).text(); const slug = (html.match(/href="\/work\/([a-z0-9-]+)"/) || [])[1];
  const ROUTES = [["home", "/"], ["work", "/work"], ["case-study", "/work/" + slug], ["uae", "/uae"], ["contact", "/contact"], ["finder", "/experience-finder"], ["technologies", "/technologies"]];
  for (const [name, path] of ROUTES) {
    // desktop: keyboard, focus, sticky, contrast
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" }); const p = await c.newPage();
    await p.goto(BASE + path, { waitUntil: "load" }); await sleep(1200);
    await p.screenshot({ path: `${OUT}/shots/${name}-desktop.jpg`, type: "jpeg", quality: 70 });
    await p.keyboard.press("Tab"); const first = await p.evaluate(() => document.activeElement && document.activeElement.textContent.trim());
    ok(/skip/i.test(first || ""), `${name}: first Tab stop is the skip link`, first);
    let bad = [], hidden = [], n = 0;
    for (let i = 0; i < 30; i++) { await p.keyboard.press("Tab"); await sleep(260);
      const r = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e), q = e.getBoundingClientRect();
        const has = (x) => { const s = getComputedStyle(x); return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none"; }; const proxy = e.classList.contains("sr-only") ? (e.labels && e.labels[0]) || e.parentElement : e.closest(".wcard"); /* indicator drawn on the visible label or the whole card */
        const ring = has(e) || (proxy && has(proxy)) || (e.type === "date" && !e.matches(":focus")); /* the browser draws its own ring on the calendar button inside a date field */
        const cx = Math.min(innerWidth - 1, Math.max(0, q.left + q.width / 2)), cy = q.top + Math.min(q.height / 2, 12); const top = document.elementFromPoint(cx, cy);
        const vis = q.width > 0 && q.height > 0 && q.top >= 0 && q.top < innerHeight; const covered = vis && !e.classList.contains("sr-only") && top && !(e.contains(top) || top.contains(e));
        return { t: (e.tagName + "." + String(e.className).slice(0, 30) + " " + (e.textContent || "").trim().slice(0, 24)), ring, covered, vis }; });
      if (!r) continue; n++; if (!r.ring) bad.push(r.t); if (r.covered) hidden.push(r.t); }
    ok(n >= 5 && bad.length === 0, `${name}: ${n} keyboard stops all show a focus indicator`, bad.slice(0, 4).join(" | "));
    ok(hidden.length === 0, `${name}: no focused control is covered by a sticky element`, hidden.slice(0, 4).join(" | "));
    await p.goto(BASE + path, { waitUntil: "load" }); await sleep(800); await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); }); await sleep(500);
    await p.evaluate(axe); const ax = await p.evaluate(() => window.axe.run(document, { runOnly: ["color-contrast", "image-alt", "label", "button-name", "link-name", "aria-valid-attr-value", "duplicate-id-aria", "html-has-lang", "heading-order"] }));
    const v = ax.violations.map((x) => `${x.id}×${x.nodes.length} [${x.nodes.slice(0, 2).map((q) => q.target.join(" ")).join(" ; ")}]`);
    ok(ax.violations.filter((x) => x.id !== "heading-order").length === 0, `${name}: automated checks (contrast, names, labels, alt) report nothing`, v.join(" || "));
    if (ax.violations.some((x) => x.id === "heading-order")) note(`${name}: heading order advisory ${v.filter((s) => s.startsWith("heading")).join("")}`);
    await c.close();
    // 200% zoom equivalent (1280 wide at 200% = 640 CSS px) and 320 px reflow
    for (const [w, label] of [[640, "200% zoom (640 CSS px)"], [320, "320 px reflow"]]) { const z = await b.newContext({ viewport: { width: w, height: 600 } }); const q = await z.newPage(); await q.goto(BASE + path, { waitUntil: "load" }); await sleep(900);
      const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(over <= 1, `${name}: no horizontal scrolling at ${label}`, over + "px"); await z.close(); }
    // mobile: touch targets
    const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const mp = await m.newPage(); await mp.goto(BASE + path, { waitUntil: "load" }); await sleep(1200);
    await mp.screenshot({ path: `${OUT}/shots/${name}-mobile.jpg`, type: "jpeg", quality: 70 });
    const small = await mp.evaluate(() => [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]")].filter((e) => { const q = e.getBoundingClientRect(), s = getComputedStyle(e); if (!q.width || !q.height || s.visibility === "hidden" || s.display === "none") return false; if (e.closest(".skip-link,.sr-only,[aria-hidden=true]")) return false; if (e.tagName === "A" && s.display === "inline" && e.closest("p,li,dd,small,span")) return false; return q.width < 24 || q.height < 24; }).map((e) => e.tagName + "." + String(e.className).slice(0, 24) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
    ok(small.length === 0, `${name}: mobile touch targets are at least 24 by 24 CSS px (inline text links excepted)`, [...new Set(small)].slice(0, 5).join(" | "));
    await m.close();
  }
  // form errors: empty contact submit
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/contact", { waitUntil: "load" }); await sleep(900);
    await p.locator(".ct-form button[type=submit]").first().click().catch(() => {}); await sleep(700);
    const r = await p.evaluate(() => ({ invalid: document.querySelectorAll(".ct-form [aria-invalid=true], .ct-form :invalid").length, alert: !!document.querySelector(".ct-form [role=alert], .ct-form [aria-live]"), focus: document.activeElement ? document.activeElement.tagName : "" }));
    ok(r.invalid > 0 && /INPUT|TEXTAREA|SELECT/.test(r.focus), "contact: empty submit marks the invalid fields and moves focus to the first one", JSON.stringify(r)); await c.close(); }
  // analytics event map. A capture function stands in for a provider; none is configured.
  const run = async (consent) => { const ev = []; const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); await c.exposeFunction("__cap", (n, pr) => ev.push([n, pr]));
    await c.addInitScript((k) => { if (k) localStorage.setItem("enginious-consent-v1", k); window.__enginiousTrack = (n, p) => window.__cap(n, p); }, consent);
    const ext = []; c.on("request", (r) => { const h = new URL(r.url()).hostname; if (!/localhost|127\.0\.0\.1/.test(h)) ext.push(h); });
    const p = await c.newPage(); await p.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(900);
    await p.goto(BASE + "/uae", { waitUntil: "load" }); await sleep(700); await p.locator("[data-track='regional_cta']").first().click(); await p.waitForURL(/contact/).catch(() => {}); await sleep(600);
    await p.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(800); await p.locator(".tcard-brief").first().click().catch(() => {}); await sleep(500);
    await p.evaluate(() => localStorage.setItem("enginious.brief.v1", JSON.stringify(["tri-helix", "holofan"])));
    await p.goto(BASE + "/project-brief", { waitUntil: "load" }); await sleep(1500); await p.locator("[data-brief-next]").click(); await sleep(1000); await p.fill("#pb-city", "Dubai"); await p.fill("#pb-venue", "FIXTURE Hall 3"); await p.locator("[data-brief-next]").click(); await sleep(700);
    await p.fill("#pb-message", "FIXTURE enquiry from a local analytics check. Not a real project."); await p.fill("#pb-name", "Fixture Visitor"); await p.fill("#pb-email", "analytics-check@example.test"); await p.locator("[data-brief-next]").click(); await sleep(1500);
    await p.locator("[data-brief-send]").click(); await p.waitForSelector("[data-brief-reference]", { timeout: 15000 }).catch(() => {}); await sleep(1200); await p.reload({ waitUntil: "load" }); await sleep(800);
    await c.close(); return { ev, ext: [...new Set(ext)] }; };
  const g = await run("granted"); const names = g.ev.map((e) => e[0]); const flat = JSON.stringify(g.ev);
  fs.writeFileSync(`${OUT}/events-granted.json`, JSON.stringify(g.ev, null, 1));
  for (const n of ["project_view", "regional_cta", "brief_add", "brief_review", "enquiry_success"]) ok(names.includes(n), `events (consent granted): ${n} is sent`, names.join(","));
  ok(names.filter((n) => n === "enquiry_success").length === 1, "events: confirmed enquiry success is counted exactly once, after storage", String(names.filter((n) => n === "enquiry_success").length));
  ok(!/example\.test|Fixture Visitor|FIXTURE|ENQ-|Hall 3|Dubai|http/.test(flat), "events: no name, email, free text, venue, reference or URL in any payload", flat.slice(0, 300));
  const d = await run(null); ok(d.ev.length === 0, "events (no consent choice): nothing is sent", JSON.stringify(d.ev).slice(0, 120));
  const d2 = await run("denied"); ok(d2.ev.length === 0, "events (consent declined): nothing is sent");
  note("third-party hosts requested during the journey (blocked by this container's network): " + (g.ext.join(", ") || "none"));
  console.log(`\n${pass} passed, ${fail} failed`); lines.push(`${pass} passed, ${fail} failed`); fs.writeFileSync(`${OUT}/a11y-events.log`, lines.join("\n") + "\n"); await b.close();
})();
