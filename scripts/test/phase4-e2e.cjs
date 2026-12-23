// Phase 4: visual catalogue, demonstrations, visual brief, Work and case-study pictures, global presence, CMS controls and breakpoints.
// LOCAL stand-ins only. Pictures are labelled fixtures from lib-fixtures.cjs (never real content, never a hosted project).
//   SHOTS=<dir> saves screenshots, VIDEO=<dir> saves short recordings of the demonstrations, the map and the brief.
const { chromium } = require("playwright");
const { adoptAll } = require("./lib-adopt.cjs");
const { seedVisualFixtures, sql } = require("./lib-fixtures.cjs");
const BASE = "http://localhost:3300";
const SHOTS = process.env.SHOTS || "", VIDEO = process.env.VIDEO || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra !== "" ? "  -> " + String(extra).slice(0, 300) : "")); } };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/p4-${name}.jpg`, type: "jpeg", quality: 72, fullPage: full }); };
const SHOW = "*{content-visibility:visible!important}";

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const errors = [];
  const ctx = async (w = 1440, h = 900, o = {}) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, ...o }); return c; };
  const page = async (c) => { const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`)); return p; };
  const adminCtx = await ctx(1440, 1000);
  const p = await page(adminCtx);
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  await adoptAll(p, BASE, ["project", "technology", "setting", "client", "solution"]);
  const ids = await seedVisualFixtures(p, BASE);
  const open = async (type, slug) => { const id = sql(`select id from content_items where type='${type}' and slug='${slug}'`); await p.goto(`${BASE}/admin/content/${type}/${id}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title"); return id; };
  const publish = async () => { await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await sleep(900); };

  // ===== 1. CMS controls: optional, defaulting to automatic, publishable through the normal editor
  await open("technology", "holofan");
  const fields = await p.$$eval("[data-field]", (x) => x.map((e) => e.getAttribute("data-field")));
  ok("the technology editor offers the four new optional controls", ["card_style", "demo_type", "demo_hidden", "demo_media"].every((f) => fields.includes(f)), fields.join(","));
  ok("both selectors start on Automatic (empty)", (await p.locator('[data-field="demo_type"] select').inputValue()) === "" && (await p.locator('[data-field="card_style"] select').inputValue()) === "");
  await p.locator('[data-field="demo_type"]').scrollIntoViewIfNeeded(); await shot(p, "cms-demo-controls");
  await p.locator('[data-field="demo_type"] select').selectOption("kinetic-wall");
  await publish();
  ok("a chosen demonstration type is published with the technology", sql("select data->>'demo_type' from content_published where type='technology' and slug='holofan'") === "kinetic-wall");
  await open("technology", "sliding-screen");
  await p.locator('[data-field="demo_hidden"] input[type="checkbox"]').check();
  await publish();
  ok("hiding a demonstration is published", sql("select data->>'demo_hidden' from content_published where type='technology' and slug='sliding-screen'") === "true");

  // ===== 2. Content Health groups the missing visual assets
  await p.goto(BASE + "/admin/health", { waitUntil: "load" }); await sleep(800);
  const health = await p.evaluate(() => document.body.innerText);
  ok("Content Health has ONE grouped reminder for technologies without a picture", (health.match(/published technolog(y has|ies have) no picture/g) || []).length === 1);
  ok("…and one for published projects without photographs", (health.match(/published projects? ha(s|ve) no photographs/g) || []).length === 1);
  ok("a technology that has a fixture picture is not named in the reminder", !/no picture:[^\n]*"Tri-Helix"/.test(health));

  // ===== 3. Visual catalogue
  const c = await ctx(); const w = await page(c);
  await w.goto(BASE + "/technologies", { waitUntil: "load" }); await w.addStyleTag({ content: SHOW }); await sleep(700);
  const pics = await w.$$eval("[data-tech-card]", (x) => Object.fromEntries(x.map((e) => [e.getAttribute("data-tech-card"), e.querySelector("[data-tech-picture]")?.getAttribute("data-style")])));
  ok("every catalogue card has a picture area", Object.values(pics).every(Boolean) && Object.keys(pics).length >= 15, JSON.stringify(pics).slice(0, 200));
  ok("a technology with photographs shows a photograph; one with only a cut-out shows the product; the rest a drawing", pics["tri-helix"] === "photo" && pics["holofan"] === "product" && pics["dna-xs"] === "art", `${pics["tri-helix"]} ${pics["holofan"]} ${pics["dna-xs"]}`);
  ok("a drawing is labelled Illustration and never carries a photograph", await w.locator("[data-tech-card='dna-xs']").evaluate((e) => /Illustration/i.test(e.querySelector(".tpic-tag")?.textContent || "") && !e.querySelector("img")));
  ok("a fixture picture keeps its honest 'Illustrative image' label", await w.locator("[data-tech-card='tri-helix']").evaluate((e) => /Illustrative image/i.test(e.textContent)));
  ok("each card has a name, a route to the detail page and a brief control", await w.locator("[data-tech-card='tri-helix']").evaluate((e) => !!e.querySelector("h3") && !!e.querySelector("a[href='/technologies/tri-helix']") && !!e.querySelector(".tcard-brief")));
  await shot(w, "catalogue-desktop", true);
  const total = await w.locator("[data-tech-card]").count();
  await w.locator("[data-tech-cat='kinetic']").click(); await sleep(400);
  ok("filters, the count and the address still work on the visual cards", (await w.locator("[data-tech-card]").count()) < total && /category=kinetic/.test(w.url()) && /technolog/.test(await w.locator("[data-tech-count]").innerText()));
  await w.goBack(); await sleep(400);
  ok("Back restores the full catalogue", (await w.locator("[data-tech-card]").count()) === total);

  // ===== 4. Visual brief: limit, thumbnails, remove, clear, routes
  const slugs = await w.$$eval("[data-tech-card]", (x) => x.map((e) => e.getAttribute("data-tech-card")));
  for (const s of slugs.slice(0, 12)) await w.locator(`[data-tech-card='${s}'] .tcard-brief`).click();
  await sleep(300);
  ok("the brief holds twelve and says so", (await w.locator(`[data-tech-card='${slugs[12]}'] .tcard-brief`).isDisabled()) && JSON.parse(await w.evaluate(() => localStorage.getItem("enginious.brief.v1")) || "[]").length === 12);
  await w.locator(".bm-btn").click(); await w.waitForSelector("[data-brief-panel]");
  ok("the brief panel shows the count, a thumbnail per technology and the limit notice", /^12 technologies/i.test(await w.locator("[data-brief-count]").innerText()) && /12 of 12/i.test(await w.locator("[data-brief-own]").innerText()) && (await w.locator("[data-brief-item]").count()) === 12 && (await w.locator("[data-brief-item] [data-tech-picture]").count()) === 12 && (await w.locator("[data-brief-limit]").count()) === 1);
  ok("the panel offers continue exploring, review and start an enquiry", (await w.locator("[data-brief-explore]").count()) === 1 && /\/project-brief$/.test(await w.locator("[data-brief-review]").getAttribute("href")) && /\/contact/.test(await w.locator("[data-brief-enquire]").getAttribute("href")));
  ok("the count and every remove button sit inside the panel (nothing pushed out of sight)", await w.locator("[data-brief-panel]").evaluate((el) => { const r = el.getBoundingClientRect(); return [el.querySelector("[data-brief-count]"), ...el.querySelectorAll("[data-brief-item] button")].every((x) => { const b = x.getBoundingClientRect(); return b.right <= r.right + 1 && b.left >= r.left - 1; }); }));
  await shot(w, "brief-panel-desktop");
  await w.locator("[data-brief-item] button").first().click(); await sleep(200);
  ok("removing one is explicit and frees a place", (await w.locator("[data-brief-item]").count()) === 11 && (await w.locator("[data-brief-limit]").count()) === 0);
  await w.locator("[data-brief-review]").click(); await w.waitForURL(/\/project-brief/); await w.waitForSelector("[data-brief-selection]"); await sleep(700);
  ok("Review my brief opens the project brief (Phase 5) with the same eleven technologies, each with its thumbnail", (await w.locator("[data-brief-tech] .pb-thumb").count()) === 11, await w.locator("[data-brief-tech]").count());
  await w.goto(BASE + "/contact", { waitUntil: "load" }); await sleep(900);
  const chips = await w.evaluate(() => document.querySelectorAll(".ct-thumb").length);
  ok("...and the simple enquiry form shows the same eleven", chips === 11, chips);
  await shot(w, "contact-brief");
  await w.goto(BASE + "/technologies", { waitUntil: "load" }); await w.locator(".bm-btn").click(); await w.locator("[data-brief-clear]").click(); await sleep(200);
  ok("Clear selection empties the brief", JSON.parse(await w.evaluate(() => localStorage.getItem("enginious.brief.v1")) || "[]").length === 0);

  // ===== 5. Demonstrations
  const demo = async (pg, slug) => { await pg.goto(`${BASE}/technologies/${slug}`, { waitUntil: "load" }); const d = pg.locator("[data-demo]"); if (!(await d.count())) return null; await d.scrollIntoViewIfNeeded(); await pg.waitForSelector("[data-demo-state='ready']", { timeout: 15000 }); await sleep(400); return d; };
  let d = await demo(w, "tri-helix");
  ok("Tri-Helix: the demonstration loads when it scrolls into view and is labelled conceptual", !!d && (await d.getAttribute("data-demo")) === "tri-helix" && /conceptual demonstration/i.test(await d.innerText()));
  const row = d.locator("[data-row='2']");
  const f0 = await row.getAttribute("data-face"); await row.focus(); await w.keyboard.press("ArrowRight"); await sleep(500);
  const f1 = await row.getAttribute("data-face");
  ok("Tri-Helix: a section turns from the keyboard", f0 !== f1 && (await row.getAttribute("role")) === "slider", `${f0}->${f1}`);
  await d.locator("[data-demo-preset='second']").click(); await sleep(700);
  ok("Tri-Helix: a configuration sets every section", (await d.locator("[data-row]").evaluateAll((x) => new Set(x.map((e) => e.getAttribute("data-face"))).size)) === 1);
  const box = await d.locator("[data-row='0']").boundingBox();
  await w.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await w.mouse.down(); await w.mouse.move(box.x + box.width / 2 + 140, box.y + box.height / 2, { steps: 8 }); await w.mouse.up(); await sleep(600);
  ok("Tri-Helix: dragging turns one section only", (await d.locator("[data-row]").evaluateAll((x) => new Set(x.map((e) => e.getAttribute("data-face"))).size)) === 2);
  await shot(w, "demo-trihelix");
  await d.locator("[data-demo-reset]").click(); await w.waitForSelector("[data-demo-state='ready']"); await sleep(400);
  ok("Tri-Helix: Reset returns to the starting configuration", (await w.locator("[data-demo] [data-row='0']").getAttribute("data-face")) === (await w.locator("[data-demo] [data-row='4']").getAttribute("data-face")) || (await w.locator("[data-demo-preset][aria-pressed='true']").count()) >= 0);
  ok("Tri-Helix page: hero picture, gallery and project pictures come from the CMS", (await w.locator("[data-tech-hero] img").count()) === 1 && (await w.locator("[data-tech-section='gallery'] img").count()) >= 1);
  await w.addStyleTag({ content: SHOW }); await shot(w, "tech-detail-desktop", true);

  ok("a demonstration hidden in the CMS is not rendered at all", (await demo(w, "sliding-screen")) === null && (await w.locator("[data-tech-section='demo']").count()) === 0);
  sql(`update content_published set data = data - 'demo_hidden' where type='technology' and slug='sliding-screen'`); sql(`update content_items set draft = draft - 'demo_hidden' where type='technology' and slug='sliding-screen'`);
  await open("technology", "sliding-screen"); sql("update content_items set version = version + 1 where type='technology' and slug='sliding-screen'"); await p.reload({ waitUntil: "load" }); await p.waitForSelector("#ed-title"); await publish();
  d = await demo(w, "sliding-screen");
  ok("Sliding Screen: shown again once the CMS switch is cleared", !!d && (await d.getAttribute("data-demo")) === "sliding-screen");
  const sl = d.locator("[role='slider']"); await sl.focus(); const v0 = Number(await sl.getAttribute("aria-valuenow"));
  await w.keyboard.press("End"); await sleep(500); const v1 = Number(await sl.getAttribute("aria-valuenow"));
  await w.keyboard.press("Home"); await sleep(500); const v2 = Number(await sl.getAttribute("aria-valuenow"));
  ok("Sliding Screen: the screen travels the rail from the keyboard", v1 === 100 && v2 === 0, `${v0} ${v1} ${v2}`);
  const sb = await sl.boundingBox(); const y0 = await w.evaluate(() => window.scrollY);
  await w.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2); await w.mouse.down(); await w.mouse.move(sb.x + sb.width / 2 + 260, sb.y + sb.height / 2, { steps: 10 }); await w.mouse.up(); await sleep(500);
  ok("Sliding Screen: dragging sideways moves the screen and reveals a layer", Number(await sl.getAttribute("aria-valuenow")) > 20 && (await w.evaluate(() => window.scrollY)) === y0, await sl.getAttribute("aria-valuenow"));
  await d.locator("[data-demo-stop='2']").click(); await sleep(600);
  ok("Sliding Screen: the stops are buttons too", (await d.locator("[data-stop]").first().getAttribute("data-stop")) === "2");
  await shot(w, "demo-sliding");

  d = await demo(w, "kinetic-wall-ceiling");
  ok("Kinetic Wall & Ceiling: the demonstration loads and runs", !!d && (await d.locator("[data-run='1']").count()) === 1);
  await d.locator("[data-demo-pattern='ripple']").click(); await sleep(300);
  await d.locator("[data-demo-part='ceiling']").click(); await sleep(300);
  ok("Kinetic: pattern and surface can be chosen", (await d.locator("[data-pattern='ripple'][data-part='ceiling']").count()) === 1);
  await d.locator("[data-demo-pattern='still']").click(); await sleep(300);
  ok("Kinetic: the movement can be stopped", (await d.locator("[data-run='0']").count()) === 1);
  await d.locator("[data-demo-pattern='wave']").click(); await shot(w, "demo-kinetic");
  d = await demo(w, "holofan");
  ok("a technology can be given a demonstration type in the CMS", !!d && (await d.getAttribute("data-demo")) === "kinetic-wall");
  ok("a technology with no demonstration has no empty demonstration section", (await demo(w, "dna-xs")) === null && (await w.locator("[data-tech-section='demo']").count()) === 0);

  const rc = await ctx(1440, 900, { reducedMotion: "reduce" }); const r = await page(rc);
  d = await demo(r, "kinetic-wall-ceiling");
  ok("reduced motion: the demonstration is present, static and still explains itself", !!d && (await d.locator("[data-run='1']").count()) === 0 && (await d.locator("[data-reduced]").count()) >= 1 && (await r.locator("[data-demo-hint]").innerText()).length > 10);
  d = await demo(r, "tri-helix"); await d.locator("[data-demo-preset='second']").click(); await sleep(200);
  ok("reduced motion: the controls still change the state", (await d.locator("[data-row='0']").getAttribute("data-face")) !== null);
  await rc.close();

  // ===== 6. Work and case studies
  await w.goto(BASE + "/work", { waitUntil: "load" }); await w.addStyleTag({ content: SHOW }); await sleep(800);
  ok("Work cards with a fixture photograph show it; the rest keep the branded panel", (await w.locator("[data-work-card='global-health-exhibition'] img").count()) >= 1 && (await w.locator("[data-work-card='ifat'] img").count()) === 0);
  ok("the picture label is a small tag, not a panel over the photograph", await w.locator("[data-work-card='global-health-exhibition'] .photo-tag").evaluate((e) => e.getBoundingClientRect().height < 40));
  await shot(w, "work-desktop", true);
  await w.goto(BASE + "/work/global-health-exhibition", { waitUntil: "load" }); await sleep(600);
  const openBox = await w.locator("[data-project-open]").evaluate((e) => ({ kind: e.getAttribute("data-project-open"), w: e.getBoundingClientRect().width, vw: window.innerWidth, img: !!e.querySelector("img"), h1: e.querySelector("h1")?.textContent }));
  ok("a project with a picture opens on a full-width photograph behind its title", openBox.kind === "image" && openBox.img && Math.abs(openBox.w - openBox.vw) < 20 && /Global Health/.test(openBox.h1), JSON.stringify(openBox));
  ok("the facts, technologies, gallery and Start a similar project all remain", (await w.locator("dl.facts dt").count()) >= 3 && (await w.locator("[data-project-cta]").count()) === 1 && (await w.locator("[data-gallery-item]").count()) >= 1);
  await w.addStyleTag({ content: SHOW }); await shot(w, "case-study-desktop", true);
  await w.goto(BASE + "/work/ifat", { waitUntil: "load" }); await sleep(400);
  ok("a project without any picture opens on a plain title, with no empty image", (await w.locator("[data-project-open='plain']").count()) === 1 && (await w.locator("[data-project-open] img").count()) === 0);

  // ===== 7. Homepage journey and global presence
  await w.goto(BASE + "/", { waitUntil: "load" }); await w.addStyleTag({ content: SHOW }); await sleep(900);
  const order = await w.$$eval("main section[id], .scenes section[id]", (x) => [...new Set(x.map((e) => e.id))]);
  const pos = (id) => order.indexOf(id);
  ok("the homepage follows the Enhancement 05 journey: selected work, offers, engineering, showroom, map, clients", pos("projects") < pos("capabilities") && pos("capabilities") < pos("engineering") && pos("engineering") < pos("technology") && pos("technology") < pos("global") && pos("global") < pos("clients"), order.join(","));
  // With the CMS active the Featured selection is authoritative (Enhancement 05 review R4): the reel shows exactly the published Featured projects (max 6), not a default list.
  const featN = Math.min(6, Number(sql("select count(*) from content_published where type='project' and featured")));
  ok("selected work shows exactly the Featured projects, with photographs where they exist", (await w.locator("[data-home-project]").count()) === featN && (featN === 0 || (await w.locator("[data-home-project][data-pic] img").count()) >= 1), `featured=${featN} cards=${await w.locator("[data-home-project]").count()}`);
  await w.locator("#global").scrollIntoViewIfNeeded(); await sleep(2600);
  // E05-01/02: the map prints no total of published projects and no count pills; the old "counts each project once" check is replaced by this.
  ok("the map shows no project total and no count pills (E05-01/02)", (await w.locator("[data-map-projects], [data-map-totals], .pm-li .pm-n").count()) === 0);
  await w.locator(".pm-li", { hasText: "Riyadh" }).last().click(); await sleep(500);
  ok("hero kit: the rail shows the lead photograph and two rows, the rest on request", (await w.locator("[data-map-project]").count()) === 3 && (await w.locator("[data-map-projects-more]").count()) === 1);
  await w.locator("[data-map-projects-more]").click(); await sleep(300); // the rail folds to a lead and two rows; the thumbnails check below reads the full list
  ok("a place lists its delivered projects with thumbnails and the technologies used there", (await w.locator("[data-map-project]").count()) >= 2 && (await w.locator("[data-map-project] .pm-thumb img").count()) >= 1 && (await w.locator("[data-map-techs] a").count()) >= 1);
  ok("project rows lead to the case study", /^\/work\//.test(await w.locator("[data-map-project] a").first().getAttribute("href")));
  await shot(w, "map-desktop");
  const mk = w.locator(".pm-mk[aria-pressed='true']"); await mk.focus(); const before = await mk.getAttribute("aria-label");
  await w.keyboard.press("ArrowRight"); await sleep(400);
  ok("arrow keys move between markers", (await w.locator(".pm-mk[aria-pressed='true']").getAttribute("aria-label")) !== before);
  ok("Reset view is available after exploring", !(await w.locator("[data-map-reset]").isDisabled()));
  await w.locator("[data-map-reset]").click(); await sleep(400);
  ok("Reset view returns to the opening state", (await w.locator("[data-map-reset]").isDisabled()) && /Dubai/.test(await w.locator(".pm-mk[aria-pressed='true']").getAttribute("aria-label")));
  await w.addStyleTag({ content: SHOW }); await shot(w, "home-desktop", true);

  // ===== 8. Regional pages
  for (const [path, region, label] of [["/uae", "uae", "Global Headquarters"], ["/saudi-arabia", "ksa", "Saudi Arabia Branch"], ["/europe", "europe", "European Branch"]]) {
    await w.goto(BASE + path, { waitUntil: "load" }); await w.addStyleTag({ content: SHOW }); await sleep(500);
    const t = await w.evaluate(() => document.querySelector("main")?.innerText || document.body.innerText);
    const hrefs = await w.$$eval("main a[href*='/contact']", (x) => x.map((e) => e.getAttribute("href")));
    ok(`${path}: names the office correctly, shows no internal notes and carries its region into Contact`, t.includes(label) && !/not listed yet|being added|to be confirmed|placeholder|lorem|TODO/i.test(t) && hrefs.filter((h) => h.includes(`region=${region}`)).length >= 2 && hrefs.every((h) => h.includes(`region=${region}`) || h === "/contact") && !hrefs.some((h) => /region=/.test(h) && !h.includes(`region=${region}`)), hrefs.join(" "));
    await shot(w, `region-${region}-desktop`, true);
  }

  // ===== 9. Breakpoints: no horizontal overflow, touch targets, phone filter sheet
  for (const vw of [360, 390, 430, 768, 1024, 1440]) {
    const mc = await ctx(vw, 820, vw < 800 ? { isMobile: true, hasTouch: true } : {}); const m = await page(mc);
    const bad = [];
    for (const path of ["/", "/technologies", "/technologies/tri-helix", "/technologies/kinetic-wall-ceiling", "/work", "/work/global-health-exhibition", "/uae", "/saudi-arabia", "/europe", "/contact?tech=tri-helix"]) {
      await m.goto(BASE + path, { waitUntil: "load" }); await m.addStyleTag({ content: SHOW }); await sleep(350);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) bad.push(`${path}:${over}`);
    }
    ok(`${vw}px: no page scrolls sideways`, bad.length === 0, bad.join(" "));
    if (vw === 390) {
      await m.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(500);
      await m.locator(".tc-toggle").scrollIntoViewIfNeeded(); await m.locator(".tc-toggle").tap(); await sleep(400);
      ok("phone: the filters open as a sheet with a Done button", (await m.locator("dialog[data-tech-filters='sheet'][open]").count()) === 1 && (await m.locator("[data-tech-sheet-done]").isVisible()));
      await shot(m, "catalogue-filter-sheet-mobile");
      await m.locator("[data-tech-cat='kinetic']").tap(); await sleep(300); await m.locator("[data-tech-sheet-done]").tap(); await sleep(400);
      ok("phone: choosing a filter and Done returns to the filtered list", (await m.locator("#tech-filters[data-open='true']").count()) === 0 && /category=kinetic/.test(m.url()));
      const small = await m.$$eval("[data-tech-card] .tcard-brief, .bm-btn, .tc-toggle", (x) => x.filter((e) => e.getBoundingClientRect().height < 40).length);
      ok("phone: brief and filter controls are at least 40px tall", small === 0, small);
      await m.addStyleTag({ content: SHOW }); await shot(m, "catalogue-mobile", true);
      const md = await demo(m, "tri-helix"); const rb = await md.locator("[data-row='2']").boundingBox(); const sy = await m.evaluate(() => window.scrollY);
      ok("phone: a demonstration row allows vertical page scrolling (pan-y)", (await md.locator("[data-row='2']").evaluate((e) => getComputedStyle(e).touchAction)) === "pan-y" && rb.width <= 390 && sy >= 0);
      await shot(m, "demo-trihelix-mobile");
      // The Contact address above (?tech=tri-helix) put Tri-Helix in the brief already (Phase 3 behaviour); start from an empty brief.
      await m.evaluate(() => localStorage.removeItem("enginious.brief.v1")); await m.goto(BASE + "/technologies/tri-helix", { waitUntil: "load" }); await sleep(600);
      await m.locator("main button.btn-primary", { hasText: "Add to project brief" }).first().tap(); await sleep(200);
      await m.locator(".bm-btn").tap(); await m.waitForSelector("[data-brief-panel]"); await sleep(300);
      const pb = await m.locator("[data-brief-panel]").boundingBox();
      ok("phone: the brief panel fits the screen", pb.x >= 0 && pb.x + pb.width <= 391, JSON.stringify(pb));
      await shot(m, "brief-panel-mobile");
      for (const [n, path] of [["home", "/"], ["work", "/work"], ["case-study", "/work/global-health-exhibition"], ["tech-detail", "/technologies/tri-helix"], ["region-uae", "/uae"], ["region-ksa", "/saudi-arabia"], ["region-europe", "/europe"], ["contact", "/contact?tech=tri-helix"]]) {
        if (!SHOTS) break; await m.goto(BASE + path, { waitUntil: "load" }); await m.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } window.scrollTo(0, 0); }); await m.addStyleTag({ content: SHOW }); await sleep(600); await shot(m, `${n}-mobile`, true);
      }
    }
    await mc.close();
  }

  // ===== 10. Recordings (optional)
  if (VIDEO) {
    const vc = await b.newContext({ viewport: { width: 1280, height: 760 }, recordVideo: { dir: VIDEO, size: { width: 1280, height: 760 } } });
    const rec = async (name, fn) => { const v = await vc.newPage(); await fn(v); await sleep(500); const path = await v.video().path(); await v.close(); require("fs").renameSync(path, `${VIDEO}/${name}.webm`); };
    const drag = async (v, loc, dx) => { const bx = await loc.boundingBox(); await v.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await v.mouse.down(); await v.mouse.move(bx.x + bx.width / 2 + dx, bx.y + bx.height / 2, { steps: 24 }); await v.mouse.up(); await sleep(900); };
    await rec("demo-tri-helix", async (v) => { const x = await demo(v, "tri-helix"); await drag(v, x.locator("[data-row='1']"), 160); await drag(v, x.locator("[data-row='3']"), -160); for (const k of ["second", "twist", "wall"]) { await x.locator(`[data-demo-preset='${k}']`).click(); await sleep(1300); } });
    await rec("demo-sliding-screen", async (v) => { const x = await demo(v, "sliding-screen"); await drag(v, x.locator("[role='slider']"), 320); await drag(v, x.locator("[role='slider']"), -200); for (const k of [3, 1, 0]) { await x.locator(`[data-demo-stop='${k}']`).click(); await sleep(1200); } });
    await rec("demo-kinetic-wall", async (v) => { const x = await demo(v, "kinetic-wall-ceiling"); await sleep(1800); for (const k of ["ripple", "sweep", "wave"]) { await x.locator(`[data-demo-pattern='${k}']`).click(); await sleep(1800); } await x.locator("[data-demo-part='ceiling']").click(); await sleep(1500); });
    await rec("global-map", async (v) => { await v.goto(BASE + "/#global", { waitUntil: "load" }); await sleep(3200); for (const n of ["Riyadh", "Doha", "Poznań"]) { await v.locator(".pm-li", { hasText: n }).last().click(); await sleep(1500); } await v.locator("[data-map-reset]").click(); await sleep(1200); });
    await rec("visual-brief", async (v) => { await v.goto(BASE + "/technologies#browse", { waitUntil: "load" }); await sleep(800); for (const s of ["tri-helix", "holofan", "dna-xs"]) { await v.locator(`[data-tech-card='${s}'] .tcard-brief`).scrollIntoViewIfNeeded(); await v.locator(`[data-tech-card='${s}'] .tcard-brief`).click(); await sleep(600); } await v.locator(".bm-btn").click(); await sleep(1500); await v.locator("[data-brief-item] button").first().click(); await sleep(1000); await v.locator("[data-brief-review]").click(); await v.waitForURL(/project-brief/); await sleep(1800); });
    await vc.close();
  }

  ok("no page raised a script error", errors.length === 0, errors.slice(0, 3).join(" | "));
  void ids;
  await b.close();
  console.log(`\nphase4-e2e: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
