// Phase 6 targeted accessibility, analytics-event and screenshot pass. Local build, labelled fixtures, headless Chromium EMULATION only.
// usage: node scripts/test/phase6-checks.cjs <out-dir>   (app on :3300 after seed-rich.cjs, BUILT WITH
// NEXT_PUBLIC_ANALYTICS_SRC=http://127.0.0.1:54398/adapter.js so a fixture provider is configured; needs `npm i axe-core` inside <out-dir>/axe:
// a test tool kept outside the website, not a site dependency; create <out-dir>/shots first)
const { chromium } = require("playwright"); const fs = require("fs");
const BASE = "http://localhost:3300", OUT = process.argv[2]; const axe = fs.readFileSync(require.resolve(OUT + "/axe/node_modules/axe-core/axe.min.js"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0; const lines = [];
const ok = (c, m, d = "") => { c ? pass++ : fail++; lines.push(`${c ? "PASS" : "FAIL"} ${m}${d ? " :: " + d : ""}`); console.log(lines[lines.length - 1]); };
const note = (m) => { lines.push("NOTE " + m); console.log("NOTE " + m); };
const { execSync } = require("child_process");
const sql = (q) => { try { execSync(`psql -h /var/tmp/pgtest -p 54329 -U postgres -d enginious_test -q -At -c "${q}"`, { stdio: "pipe" }); } catch { /* local stand-in only */ } };
// Fixture analytics adapter (stands in for a provider script). Served from localhost only; counts how often it is requested.
let hits = 0, delayMs = 0; // delayMs holds the adapter response back, to test events that come before the provider has loaded
const ADAPTER = `window.__adapterCalls = 0; window.__enginiousTrack = function (n, p) { window.__adapterCalls++; if (window.__adapterMode === "throw") throw new Error("fixture provider failure"); if (window.__adapterMode === "reject") return Promise.reject(new Error("fixture provider rejection")); if (window.__cap) window.__cap(n, p); };`;
const srv = require("http").createServer((q, r) => { if (q.url.startsWith("/adapter.js")) { hits++; r.setHeader("Content-Type", "application/javascript"); setTimeout(() => r.end(ADAPTER), delayMs); } else r.end(""); });
(async () => {
  await new Promise((r) => srv.listen(54398, "127.0.0.1", r));
  const b = await chromium.launch();
  note(`browser: Chromium ${b.version()} (headless, emulation); axe-core ${(require(OUT + "/axe/node_modules/axe-core/package.json")).version}; rules: color-contrast, image-alt, label, button-name, link-name, aria-valid-attr-value and the others named in the run; none disabled`);
  const html = await (await fetch(BASE + "/work")).text(); const slug = (html.match(/href="\/work\/([a-z0-9-]+)"/) || [])[1];
  const ROUTES = [["home", "/"], ["work", "/work"], ["case-study", "/work/" + slug], ["uae", "/uae"], ["contact", "/contact"], ["finder", "/experience-finder"], ["technologies", "/technologies"]];
  if (process.env.ONLY_ANALYTICS) ROUTES.length = 0; // focused run: skip the accessibility pass
  for (const [name, path] of ROUTES) {
    // desktop: keyboard, focus, sticky, contrast
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" }); await c.addInitScript(() => localStorage.setItem("enginious-consent-v1", "denied")); const p = await c.newPage();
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
    ok(ax.violations.length === 0, `${name}: automated checks (contrast, names, labels, alt, heading order) report nothing`, v.join(" || "));
    const hs = await p.evaluate(() => [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => h.getClientRects().length).map((h) => +h.tagName[1])); let skip = ""; for (let i = 1; i < hs.length; i++) if (hs[i] > hs[i - 1] + 1) { skip = `h${hs[i - 1]} then h${hs[i]} at position ${i}`; break; }
    ok(hs[0] === 1 && !skip, `${name}: headings start at h1 and never skip a level (${hs.length} headings)`, skip || "first is h" + hs[0]);
    await c.close();
    // 200% zoom equivalent (1280 wide at 200% = 640 CSS px) and 320 px reflow
    for (const [w, label] of [[640, "200% zoom (640 CSS px)"], [320, "320 px reflow"]]) { const z = await b.newContext({ viewport: { width: w, height: 600 } }); const q = await z.newPage(); await q.goto(BASE + path, { waitUntil: "load" }); await sleep(900);
      const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(over <= 1, `${name}: no horizontal scrolling at ${label}`, over + "px"); await z.close(); }
    // mobile: touch targets
    const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await m.addInitScript(() => localStorage.setItem("enginious-consent-v1", "denied")); const mp = await m.newPage(); await mp.goto(BASE + path, { waitUntil: "load" }); await sleep(1200);
    await mp.screenshot({ path: `${OUT}/shots/${name}-mobile.jpg`, type: "jpeg", quality: 70 });
    const small = await mp.evaluate(() => [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]")].filter((e) => { const q = e.getBoundingClientRect(), s = getComputedStyle(e); if (!q.width || !q.height || s.visibility === "hidden" || s.display === "none") return false; if (e.closest(".skip-link,.sr-only,[aria-hidden=true]")) return false; if (e.tagName === "A" && s.display === "inline" && e.closest("p,li,dd,small,span")) return false; return q.width < 24 || q.height < 24; }).map((e) => e.tagName + "." + String(e.className).slice(0, 24) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
    ok(small.length === 0, `${name}: mobile touch targets are at least 24 by 24 CSS px (inline text links excepted)`, [...new Set(small)].slice(0, 5).join(" | "));
    await m.close();
  }
  // form errors: empty contact submit
  if (!process.env.ONLY_ANALYTICS) { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + "/contact", { waitUntil: "load" }); await sleep(900);
    await p.locator(".ct-form button[type=submit]").first().click().catch(() => {}); await sleep(700);
    const r = await p.evaluate(() => ({ invalid: document.querySelectorAll(".ct-form [aria-invalid=true], .ct-form :invalid").length, alert: !!document.querySelector(".ct-form [role=alert], .ct-form [aria-live]"), focus: document.activeElement ? document.activeElement.tagName : "" }));
    ok(r.invalid > 0 && /INPUT|TEXTAREA|SELECT/.test(r.focus), "contact: empty submit marks the invalid fields and moves focus to the first one", JSON.stringify(r)); await c.close(); }
  // ---- analytics. This build has a provider CONFIGURED: NEXT_PUBLIC_ANALYTICS_SRC points at the fixture adapter served below from
  // localhost (never a real service). The adapter defines window.__enginiousTrack, as a real provider script would.
  const journey = async (p, { enquiry = true } = {}) => {
    await p.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(900);
    await p.goto(BASE + "/uae", { waitUntil: "load" }); await sleep(700); await p.locator("[data-track='regional_cta']").first().click(); await p.waitForURL(/contact/).catch(() => {}); await sleep(600);
    await p.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(800); await p.locator(".tcard-brief[data-brief-state='none']").first().click().catch(() => {}); await sleep(500);
    await p.goto(BASE + "/experience-finder", { waitUntil: "load" }); await sleep(1200);
    for (let i = 0; i < 8 && !(await p.locator("[data-finder-results]").count()); i++) { const o = p.locator("[data-finder-option]").first(); if (i < 2 && await o.count()) await o.click().catch(() => {}); await p.locator("[data-finder-next], [data-finder-skip]").first().click().catch(() => {}); await sleep(400); }
    await p.waitForSelector("[data-finder-results]", { timeout: 5000 }).catch(() => {}); await sleep(600);
    if (!enquiry) return;
    await p.evaluate(() => localStorage.setItem("enginious.brief.v1", JSON.stringify(["tri-helix", "holofan"])));
    await p.goto(BASE + "/project-brief", { waitUntil: "load" }); await sleep(1500); await p.locator("[data-brief-next]").click(); await sleep(1000); await p.fill("#pb-city", "Dubai"); await p.fill("#pb-venue", "FIXTURE Hall 3"); await p.locator("[data-brief-next]").click(); await sleep(700);
    await p.fill("#pb-message", "FIXTURE enquiry from a local analytics check. Not a real project."); await p.fill("#pb-name", "Fixture Visitor"); await p.fill("#pb-email", "analytics-check@example.test"); await p.locator("[data-brief-next]").click(); await sleep(1500);
  };
  const open = async (consent, mode) => { const ev = [], errs = [], posts = [];
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); await c.exposeFunction("__cap", (n, pr) => ev.push([n, pr]));
    await c.addInitScript(([k, m]) => { if (k && !sessionStorage.getItem("__seeded")) { localStorage.setItem("enginious-consent-v1", k); sessionStorage.setItem("__seeded", "1"); } window.__adapterMode = m; }, [consent, mode || ""]);
    const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("request", (r) => { if (r.method() === "POST" && /\/api\/enquiries$/.test(new URL(r.url()).pathname)) posts.push(1); });
    return { c, p, ev, errs, posts }; };
  const send = async (p) => { sql("delete from rate_limits"); await p.locator("[data-brief-send]").click(); await Promise.race([p.waitForSelector("[data-brief-reference]", { timeout: 15000 }), p.waitForSelector("[data-brief-error]", { timeout: 15000 })]).catch(() => {}); await sleep(1200); };
  const names = (ev) => ev.map((e) => e[0]);

  { const g = await open("granted"); await journey(g.p); await send(g.p); await g.p.reload({ waitUntil: "load" }); await sleep(800);
    const n = names(g.ev), flat = JSON.stringify(g.ev); fs.writeFileSync(`${OUT}/events-granted.json`, JSON.stringify(g.ev, null, 1));
    for (const e of ["project_view", "regional_cta", "brief_add", "finder_completed", "brief_review", "enquiry_success"]) ok(n.includes(e), `events (provider configured, consent granted): ${e} is sent by a real browser interaction`, n.join(","));
    ok(n.filter((x) => x === "finder_completed").length === 1, "events: finder_completed is sent once for one set of results", String(n.filter((x) => x === "finder_completed").length));
    ok(n.filter((x) => x === "enquiry_success").length === 1 && g.posts.length === 1, "events: exactly one enquiry_success after storage, from exactly one submission", `${n.filter((x) => x === "enquiry_success").length} event(s), ${g.posts.length} POST(s)`);
    ok(!/example\.test|Fixture Visitor|FIXTURE|ENQ-|Hall 3|Dubai|http|@/.test(flat), "events: no name, email, free text, venue, reference or URL in any payload", flat.slice(0, 400));
    ok(g.errs.length === 0, "events: no page error during the journey", g.errs.join(" | ")); await g.c.close(); }
  { const d = await open(null); await journey(d.p); await send(d.p); ok(d.ev.length === 0 && (await d.p.locator("script[data-enginious-analytics]").count()) === 0, "events (no choice made): nothing is sent and the provider script is not loaded", JSON.stringify(d.ev).slice(0, 120)); ok((await d.p.locator("[data-brief-reference]").count()) === 1, "enquiry still succeeds with no consent choice"); await d.c.close(); }
  { const d = await open("denied"); await journey(d.p, { enquiry: false }); ok(d.ev.length === 0 && (await d.p.locator("script[data-enginious-analytics]").count()) === 0, "events (refused): nothing is sent and the provider script is not loaded", JSON.stringify(d.ev).slice(0, 120)); await d.c.close(); }
  // withdrawal and re-grant, in one page lifetime and across a reload
  { const w = await open("granted"); await w.p.goto(`${BASE}/work/${slug}`, { waitUntil: "load" }); await sleep(900); const before = w.ev.length;
    ok(before === 1 && (await w.p.locator("script[data-enginious-analytics]").count()) === 1, "withdrawal: before it, one event and one provider script", `${before} event(s)`);
    await w.p.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(900); const h0 = hits;
    await w.p.locator("[data-consent-toggle='granted']").click(); await sleep(400);
    ok((await w.p.evaluate(() => localStorage.getItem("enginious-consent-v1"))) === "denied", "withdrawal: the footer control records the refusal");
    await w.p.locator(".tcard-brief[data-brief-state='none']").first().click(); await sleep(500);
    ok(w.ev.length === before, "withdrawal: no event is dispatched afterwards in the same page (the adapter is still loaded, and is not called)", JSON.stringify(w.ev.slice(before)));
    ok((await w.p.evaluate(() => typeof window.__enginiousTrack)) === "function", "withdrawal (documented limit): the already-loaded provider script stays in the open page until it is reloaded");
    await w.p.locator("[data-consent-toggle='denied']").click(); await sleep(500);
    await w.p.locator(".tcard-brief[data-brief-state='none']").first().click(); await sleep(500);
    ok(w.ev.length === before + 1 && w.ev[w.ev.length - 1][0] === "brief_add", "re-grant: dispatch resumes and one action sends exactly one event (no double registration)", JSON.stringify(w.ev.slice(before)));
    ok((await w.p.locator("script[data-enginious-analytics]").count()) === 1 && hits === h0, "re-grant: the provider script is not added or requested a second time", `tags ${await w.p.locator("script[data-enginious-analytics]").count()}, extra requests ${hits - h0}`);
    await w.p.locator("[data-consent-toggle='granted']").click(); await sleep(300); const h1 = hits; await w.p.reload({ waitUntil: "load" }); await sleep(900);
    ok(hits === h1 && (await w.p.locator("script[data-enginious-analytics]").count()) === 0 && (await w.p.evaluate(() => typeof window.__enginiousTrack)) === "undefined", "withdrawal: after a full page load the provider script is neither requested nor present");
    await w.c.close(); }
  // ---- events queued BEFORE the provider has loaded, across a withdrawal (the provider script is held back for 5 s)
  const techLink = async (p) => { await p.evaluate(() => { const a = [...document.querySelectorAll("a[href='/technologies']")].find((x) => x.getClientRects().length); a && a.click(); }); await p.waitForURL(/\/technologies$/, { timeout: 8000 }).catch(() => {}); await p.waitForSelector(".tcard-brief", { timeout: 8000 }).catch(() => {}); await sleep(500); };
  const loadedYet = (p) => p.evaluate(() => typeof window.__enginiousTrack === "function");
  { delayMs = 5000; const q = await open("granted"); const h0 = hits; await q.p.goto(`${BASE}/work/${slug}`, { waitUntil: "domcontentloaded" }); await sleep(1200);
    ok(!(await loadedYet(q.p)) && q.ev.length === 0, "queue: a project view before the provider has loaded is held back, not sent", `${q.ev.length} event(s)`);
    await q.p.locator("[data-consent-toggle='granted']").click(); await sleep(250); await q.p.locator("[data-consent-toggle='denied']").click(); await sleep(250);
    ok((await q.p.evaluate(() => localStorage.getItem("enginious-consent-v1"))) === "granted" && !(await loadedYet(q.p)), "queue: consent withdrawn and granted again while the provider is still loading");
    await techLink(q.p); const btn = q.p.locator(".tcard-brief[data-brief-state='none']").first(); await btn.click(); await sleep(300); const still = !(await loadedYet(q.p));
    ok((await q.p.locator(".tcard-brief[data-brief-state='own']").count()) >= 1, "queue: Add to brief works while the provider is still loading");
    await q.p.waitForFunction(() => typeof window.__enginiousTrack === "function", null, { timeout: 15000 }).catch(() => {}); await sleep(600);
    ok(still && JSON.stringify(names(q.ev)) === JSON.stringify(["brief_add"]), "queue: after re-grant only the NEW event is delivered when the provider loads; the one queued before the withdrawal is gone", `still loading at click: ${still}; delivered: ${names(q.ev).join(",") || "nothing"}`);
    await sleep(800); ok(q.ev.length === 1 && hits === h0 + 1 && (await q.p.locator("script[data-enginious-analytics]").count()) === 1, "queue: one delivery, one provider script, one request (no duplicate registration)", `${q.ev.length} event(s), ${hits - h0} request(s)`);
    fs.writeFileSync(`${OUT}/events-queue-regrant.json`, JSON.stringify(q.ev, null, 1)); ok(q.errs.length === 0, "queue: no page error", q.errs.join(" | ")); await q.c.close(); }
  { delayMs = 4000; const q = await open("granted"); await q.p.goto(`${BASE}/work/${slug}`, { waitUntil: "domcontentloaded" }); await sleep(1000);
    await q.p.locator("[data-consent-toggle='granted']").click(); await sleep(200);
    await q.p.waitForFunction(() => typeof window.__enginiousTrack === "function", null, { timeout: 15000 }).catch(() => {}); await sleep(600);
    ok(q.ev.length === 0, "queue: withdrawal while the provider loads is respected (nothing delivered when it arrives)", JSON.stringify(q.ev));
    await techLink(q.p); await q.p.locator(".tcard-brief[data-brief-state='none']").first().click(); await sleep(400);
    ok(q.ev.length === 0 && (await q.p.locator(".tcard-brief[data-brief-state='own']").count()) >= 1, "queue: still withdrawn after the provider loaded: the action works and nothing is sent"); await q.c.close(); }
  { delayMs = 4000; const q = await open("granted", "throw"); await q.p.goto(`${BASE}/work/${slug}`, { waitUntil: "domcontentloaded" }); await sleep(800); await techLink(q.p);
    const btn = q.p.locator(".tcard-brief[data-brief-state='none']").first(); await btn.click(); await sleep(300);
    await q.p.waitForFunction(() => typeof window.__enginiousTrack === "function", null, { timeout: 15000 }).catch(() => {}); await sleep(600);
    ok((await q.p.evaluate(() => window.__adapterCalls)) === 2 && q.errs.length === 0 && (await q.p.locator(".tcard-brief[data-brief-state='own']").count()) >= 1, "queue: a provider that throws on the queued events is offered each once, and neither the page nor the brief is affected", `adapter calls ${await q.p.evaluate(() => window.__adapterCalls)}, errors ${q.errs.length}`); await q.c.close(); }
  delayMs = 0;
  // failed storage: no success event, the visitor sees the error, a retry stores once and counts once
  { const f = await open("granted"); await journey(f.p); const base = f.ev.length;
    await f.p.route("**/api/enquiries", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "fixture storage failure" }) })); await send(f.p);
    ok((await f.p.locator("[data-brief-error]").count()) === 1 && (await f.p.locator("[data-brief-reference]").count()) === 0, "failed storage: the visitor sees an error, not a confirmation");
    ok(!names(f.ev.slice(base)).includes("enquiry_success"), "failed storage: no enquiry_success is sent", names(f.ev.slice(base)).join(","));
    await f.p.unroute("**/api/enquiries"); const p0 = f.posts.length; await send(f.p);
    ok((await f.p.locator("[data-brief-reference]").count()) === 1 && f.posts.length === p0 + 1 && names(f.ev).filter((x) => x === "enquiry_success").length === 1, "retry after the failure: stored by one request and counted once", `${f.posts.length - p0} POST(s), ${names(f.ev).filter((x) => x === "enquiry_success").length} success event(s)`);
    await f.c.close(); }
  // a provider that throws, and one that rejects, must not touch the visitor's action
  for (const mode of ["throw", "reject"]) { const t = await open("granted", mode); await t.p.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(900);
    const btn = t.p.locator(".tcard-brief").first(); await btn.click(); await sleep(500);
    ok((await btn.getAttribute("data-brief-state")) === "own" && /\w/.test((await t.p.evaluate(() => localStorage.getItem("enginious.brief.v1"))) || "") && (await t.p.evaluate(() => window.__adapterCalls)) >= 1, `provider that ${mode}s: Add to brief still succeeds (the provider was called and failed)`, `state ${await btn.getAttribute("data-brief-state")}, adapter calls ${await t.p.evaluate(() => window.__adapterCalls)}`);
    await journey(t.p); await send(t.p);
    ok((await t.p.locator("[data-brief-reference]").count()) === 1 && t.posts.length === 1, `provider that ${mode}s: the enquiry is stored and confirmed by exactly one submission`, `${t.posts.length} POST(s)`);
    ok(t.errs.length === 0, `provider that ${mode}s: no uncaught error or unhandled rejection reaches the page`, t.errs.join(" | ")); await t.c.close(); }
  note("third-party hosts: the fixture adapter on 127.0.0.1 is the only analytics endpoint; no real provider is configured anywhere");
  console.log(`\n${pass} passed, ${fail} failed`); lines.push(`${pass} passed, ${fail} failed`); fs.writeFileSync(`${OUT}/a11y-events.log`, lines.join("\n") + "\n"); await b.close(); srv.close();
  process.exitCode = fail > 0 ? 1 : 0; // evidence is written and the browser and server are closed first; a failed assertion fails the run
})().catch((e) => { console.error("phase6-checks crashed:", e); try { srv.close(); } catch { /* already closed */ } process.exit(2); });
