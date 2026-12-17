// Phase 4 correction pass: brief totals, clean-up after a sent enquiry, map labels / scope / full lists, the filter sheet as a real
// modal, mixed catalogue pictures at catalogue scale, demonstration finish and the tower's stable height.
// LOCAL stand-ins only. Every record, picture and enquiry here is an isolated FIXTURE in the local test database and local mail stand-in.
//   SHOTS=<dir> saves screenshots, VIDEO=<dir> saves short recordings of the three demonstrations and the map.
const { chromium } = require("playwright");
const { adoptAll } = require("./lib-adopt.cjs");
const { seedVisualFixtures, seedCatalogueScale, sql } = require("./lib-fixtures.cjs");
const BASE = "http://localhost:3300";
const SHOTS = process.env.SHOTS || "", VIDEO = process.env.VIDEO || "";
const GHE = "global-health-exhibition";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra !== "" ? "  -> " + String(extra).slice(0, 320) : "")); } };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/fix-${name}.jpg`, type: "jpeg", quality: 74, fullPage: full }); };
const merge = (type, slug, obj) => sql(`update content_items set draft = draft || '${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb where type='${type}' and slug='${slug}'`);

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const errors = [];
  const fresh = async (w = 1440, h = 900, o = {}) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, ...o }); const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`)); return p; };
  const p = await fresh(1440, 1000);
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  await adoptAll(p, BASE, ["project", "technology", "setting", "client", "solution"]);
  const ids = await seedVisualFixtures(p, BASE);
  await seedCatalogueScale(p, BASE, ids);
  // Fixture: a Riyadh project with 13 published technologies, two of which the visitor will also choose personally.
  const others = sql("select string_agg(slug, ',') from (select slug from content_published where type='technology' and slug not in ('tri-helix','dna-xs') and slug not like 'fx-%' order by sort_order, title limit 11) x").split(",");
  const thirteen = ["tri-helix", "dna-xs", ...others];
  merge("project", GHE, { technologies: thirteen, region: "ksa", location: "Riyadh, Saudi Arabia", countries: ["sa"] });
  const gheId = sql(`select id from content_items where type='project' and slug='${GHE}'`);
  await p.goto(`${BASE}/admin/content/project/${gheId}`, { waitUntil: "load" }); await p.waitForSelector("#ed-title");
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 25000 }); await sleep(900);
  const published = Number(sql("select count(*) from content_published where type='technology'"));
  ok("fixture: a catalogue-size inventory and a 13-technology reference project", published >= 60 && thirteen.length === 13, published);

  // ===== 1. One consistent count: personal selection + the reference project's technologies, never counted twice
  const startSimilar = async (w, own) => {
    await w.goto(BASE + "/technologies", { waitUntil: "load" }); await w.evaluate((o) => localStorage.setItem("enginious.brief.v1", JSON.stringify(o)), own);
    await w.goto(`${BASE}/work/${GHE}`, { waitUntil: "load" }); await w.locator("a[data-project-cta]").first().click(); await w.waitForURL(/\/contact/); await w.waitForSelector("[data-tech-total]"); await sleep(700);
  };
  const badge = (w) => w.locator("[data-brief-badge]").innerText();
  const total = (w) => w.locator("[data-tech-total]").getAttribute("data-tech-total");
  const w = await fresh();
  await startSimilar(w, ["tri-helix", "dna-xs"]);
  const line = await w.locator("[data-enquiry-total]").innerText();
  ok("Contact: 13 technologies = 2 personally selected + 11 from the project (the two shared ones are counted once)", (await total(w)) === "13" && /13 technologies/i.test(line) && /2 personally selected/i.test(line) && /11 from Global Health/i.test(line), line);
  ok("the header badge shows the same total as Contact, not only the personal picks", (await badge(w)).trim() === "13", await badge(w));
  await w.locator(".bm-btn").click(); await w.waitForSelector("[data-brief-panel]");
  const split = await w.locator("[data-brief-breakdown]").innerText();
  ok("the brief panel gives the same total and the same breakdown", /^13 technologies/i.test(await w.locator("[data-brief-count]").innerText()) && /2\s+personally selected/i.test(split) && /11\s+from Global Health/i.test(split), split);
  ok("the brief panel lists the project technologies as their own group, all reachable", (await w.locator("[data-brief-project]").count()) === 1 && (await w.locator("[data-brief-project-more]").count()) === 1);
  await w.locator("[data-brief-project-more]").click(); await sleep(150);
  ok("View all shows every project technology in the brief", (await w.locator("[data-brief-project-item]").count()) === 11, await w.locator("[data-brief-project-item]").count());
  await shot(w, "brief-panel-with-reference");
  await w.keyboard.press("Escape"); await w.locator("#name").click().catch(() => {});
  // leave one suggestion out on Contact: it must stay out everywhere
  const dropped = others[0];
  await w.locator(`[data-tech-suggested] [data-ref-tech='${dropped}']`).click().catch(async () => { await w.locator("[data-suggest-more]").click(); await w.locator(`[data-tech-suggested] [data-ref-tech='${dropped}']`).click(); });
  await sleep(250);
  ok("leaving a project technology out lowers every total together", (await total(w)) === "12" && (await badge(w)).trim() === "12", `${await total(w)} ${await badge(w)}`);
  await shot(w, "contact-totals");
  await w.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(600);
  const st = (s) => w.locator(`[data-tech-card='${s}'] .tcard-brief`).getAttribute("data-brief-state");
  ok("catalogue: personal, from-project and left-out technologies are told apart; the removed one is not re-selected", (await st("tri-helix")) === "own" && (await st(others[1])) === "project" && (await st(dropped)) === "none" && (await badge(w)).trim() === "12", `${await st("tri-helix")} ${await st(others[1])} ${await st(dropped)}`);
  await w.goto(BASE + "/contact", { waitUntil: "load" }); await w.waitForSelector("[data-tech-total]"); await sleep(900);
  ok("returning to Contact without the link keeps the reference project and the same choices", /project=/.test(w.url()) && (await total(w)) === "12" && (await w.locator(`[data-tech-suggested] [data-ref-tech='${dropped}']`).first().getAttribute("data-selected").catch(() => "0")) === "0", w.url());

  const ro = await fresh();
  await startSimilar(ro, []);
  await ro.locator("[data-suggest-none]").click(); await sleep(250);
  const roLine = await ro.locator("[data-enquiry-total]").innerText();
  ok("reference-only enquiry: zero technologies does not look empty (badge says Ref, Contact says the project is still sent)", (await total(ro)) === "0" && /ref/i.test(await badge(ro)) && /reference project is still sent/i.test(roLine), `${await badge(ro)} | ${roLine}`);
  await shot(ro, "contact-reference-only");
  await ro.context().close();

  // ===== 2. Failure keeps everything; success clears everything except the chosen office
  const fill = async (x, email) => { await x.fill("#name", "Fixture Visitor"); await x.fill("#email", email); await x.fill("#message", "Fixture enquiry for the local test database."); };
  const stores = (x) => x.evaluate(() => ({ brief: JSON.parse(localStorage.getItem("enginious.brief.v1") || "[]").length, session: Object.keys(sessionStorage).filter((k) => /enginious\.(ref|brief)/.test(k) && !/region/.test(k)) }));
  const f = await fresh();
  await startSimilar(f, ["tri-helix", "dna-xs"]);
  await f.route("**/api/enquiries", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Fixture failure" }) }));
  await fill(f, "failure@client.test"); await f.getByRole("button", { name: /Send enquiry/ }).click(); await f.waitForSelector(".ct-form [role='alert'], form [role='alert']", { timeout: 15000 }).catch(() => {}); await sleep(400);
  const afterFail = await stores(f);
  ok("failed send: the message, the selection, the reference project and the address are all kept", (await f.inputValue("#message")).length > 10 && afterFail.brief === 2 && (await total(f)) === "13" && /project=/.test(f.url()), JSON.stringify(afterFail) + " " + f.url());
  await f.reload({ waitUntil: "load" }); await f.waitForSelector("[data-tech-total]"); await sleep(700);
  ok("failed send, then refresh: nothing was lost", (await total(f)) === "13" && (await badge(f)).trim() === "13");
  await f.context().close();

  await w.locator("input[name='region'][value='ksa']").check({ force: true }); await sleep(300);
  await fill(w, "success@client.test"); await w.getByRole("button", { name: /Send enquiry/ }).click();
  await w.waitForFunction(() => /Enquiry received/i.test(document.body.innerText), null, { timeout: 20000 }); await sleep(400);
  const ref = (await w.locator("strong.accent").first().innerText()).trim();
  const row = sql(`select region || '|' || coalesce(array_length(technologies, 1), 0) || '|' || coalesce(source_path,'') || '|' || coalesce(reference_project_id::text,'') from enquiries where reference='${ref}'`).split("|");
  ok("the stored enquiry carries the 12 chosen technologies, the office and the reference project's stable id", row[0] === "ksa" && row[1] === "12" && row[2] === "/contact" && row[3] === gheId, row.join(" | "));
  const afterOk = await stores(w);
  ok("sent: the success screen stays, and project and pid are gone from the address", /Enquiry received/i.test(await w.locator("body").innerText()) && !/project=|pid=/.test(w.url()) && /region=ksa/.test(w.url()), w.url());
  ok("sent: personal selection, reference project and left-out choices are cleared", afterOk.brief === 0 && afterOk.session.length === 0 && (await badge(w)).trim() === "0", JSON.stringify(afterOk) + " badge " + (await badge(w)));
  await shot(w, "contact-sent");
  await w.reload({ waitUntil: "load" }); await w.waitForSelector("[data-tech-total]"); await sleep(800);
  ok("refresh after sending: nothing comes back, the chosen office is kept", (await total(w)) === "0" && (await w.locator("[data-tech-suggested]").count()) === 0 && !/project=/.test(w.url()) && (await w.locator("[data-enquiry-destination]").getAttribute("data-enquiry-destination")) === "ksa", w.url());
  await w.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(500);
  ok("after sending, the catalogue shows nothing as selected", (await w.locator(".tcard-brief[data-brief-state='own'], .tcard-brief[data-brief-state='project']").count()) === 0);
  await w.locator("[data-tech-card='holofan'] .tcard-brief").click(); await sleep(200);
  await w.goto(BASE + "/contact", { waitUntil: "load" }); await w.waitForSelector("[data-tech-total]"); await sleep(800);
  ok("a new enquiry starts clean: one technology, no old reference project", (await total(w)) === "1" && !/project=/.test(w.url()) && (await w.locator("[data-tech-suggested]").count()) === 0, w.url());

  // ===== 3. Map: scope-accurate counters, labels that do not collide, every technology reachable, separate targets
  const m = await fresh();
  await m.goto(BASE + "/#global", { waitUntil: "load" }); await m.locator(".pm").scrollIntoViewIfNeeded(); await sleep(2500);
  const totals = async () => m.locator("[data-map-totals]").evaluate((el) => ({ scope: el.getAttribute("data-map-scope"), offices: el.querySelector("[data-map-offices]")?.textContent, delivery: el.querySelector("[data-map-delivery]")?.textContent, text: el.innerText }));
  const world = await totals();
  const overlaps = () => m.evaluate(() => {
    const frame = document.querySelector(".pm-frame").getBoundingClientRect();
    const labs = [...document.querySelectorAll(".pm-mk[data-side] .lab")].filter((e) => getComputedStyle(e).visibility !== "hidden" && getComputedStyle(e).opacity !== "0").map((e) => ({ id: e.closest("[data-place]").getAttribute("data-place"), r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.right > frame.left && x.r.left < frame.right && x.r.bottom > frame.top && x.r.top < frame.bottom);
    const hit = [], out = [];
    for (let i = 0; i < labs.length; i++) { const a = labs[i].r; if (a.left < frame.left - 1 || a.right > frame.right + 1 || a.top < frame.top - 1 || a.bottom > frame.bottom + 1) out.push(labs[i].id);
      for (let j = i + 1; j < labs.length; j++) { const c = labs[j].r; if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) hit.push(labs[i].id + "/" + labs[j].id); } }
    return { n: labs.length, hit, out, ids: labs.map((x) => x.id) };
  });
  const view = async (k) => { await m.locator(`[data-map-view='${k}']`).click(); await sleep(1500); };
  await view("gulf");
  const gulf = await totals(), g = await overlaps();
  ok("counters say what they count: Worldwide in the world view, the Gulf view's own numbers in the Gulf", world.scope === "world" && /worldwide/i.test(world.text) && gulf.scope === "gulf" && /gulf/i.test(gulf.text) && gulf.offices === "2" && Number(gulf.delivery) < Number(world.delivery), `${world.text} | ${gulf.text}`);
  ok("Gulf view: no two labels overlap and none leaves the map (Riyadh and Doha both shown)", g.hit.length === 0 && g.out.length === 0 && g.ids.includes("riyadh") && g.ids.includes("doha"), JSON.stringify(g));
  await shot(m, "map-gulf");
  await view("uae");
  const u = await overlaps();
  ok("UAE view: labels stay inside the map and clear of each other", u.hit.length === 0 && u.out.length === 0 && u.ids.includes("dubai") && u.ids.includes("abu-dhabi"), JSON.stringify(u));
  await m.locator(".pm-mk[data-place='abu-dhabi']").click(); await sleep(500);
  const ad = await m.locator("[data-map-panel]").getAttribute("data-map-panel");
  await m.locator(".pm-mk[data-place='dubai']").click(); await sleep(500);
  ok("Dubai and Abu Dhabi are separate click targets", ad === "abu-dhabi" && (await m.locator("[data-map-panel]").getAttribute("data-map-panel")) === "dubai", ad);
  await shot(m, "map-uae");
  await view("gulf");
  await m.locator(".pm-mk[data-place='riyadh']").focus(); await m.keyboard.press("Enter"); await sleep(900);
  const techs = m.locator("[data-map-techs]"); const all = Number(await techs.getAttribute("data-total"));
  const folded = await techs.locator("li").count();
  await m.locator("[data-map-techs-more]").click(); await sleep(200);
  const hrefs = await techs.locator("li a").evaluateAll((x) => x.map((a) => a.getAttribute("href")));
  ok("Riyadh (selected from the keyboard): every technology is reachable, not only the first eight", all >= 13 && folded === 8 && hrefs.length === all && new Set(hrefs).size === all && hrefs.every((h) => /^\/technologies\//.test(h)) && /show fewer/i.test(await m.locator("[data-map-techs-more]").innerText()), `${folded} of ${all}`);
  await shot(m, "map-riyadh-all-technologies");
  await m.locator(".pm-mk[data-place='doha']").click(); await sleep(600);
  await m.locator(".pm-mk[data-place='riyadh']").click(); await sleep(600);
  ok("the list folds again when another place is chosen", (await m.locator("[data-map-techs] li").count()) === 8 && (await m.locator("[data-map-techs-more]").getAttribute("aria-expanded")) === "false");
  const kinds = await m.$$eval(".pm-mk", (x) => [...new Set(x.map((e) => e.getAttribute("data-kind")))].sort());
  ok("offices, places with published projects and other delivery locations are three different markers with a legend", ["delivery", "office", "published"].every((k) => kinds.includes(k)) && (await m.locator(".pm-legend li").count()) >= 3, kinds.join(","));
  const mm = await fresh(390, 844, { isMobile: true, hasTouch: true });
  await mm.goto(BASE + "/#global", { waitUntil: "load" }); await mm.locator(".pm").scrollIntoViewIfNeeded(); await sleep(2000); await mm.locator("[data-map-view='gulf']").tap(); await sleep(1500);
  const mg = await mm.evaluate(() => { const f = document.querySelector(".pm-frame").getBoundingClientRect(); const l = [...document.querySelectorAll(".pm-mk[data-side] .lab")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.right > f.left && r.left < f.right && r.bottom > f.top && r.top < f.bottom); let hit = 0; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].left < l[j].right - 1 && l[j].left < l[i].right - 1 && l[i].top < l[j].bottom - 1 && l[j].top < l[i].bottom - 1) hit++; return { n: l.length, hit, wide: document.documentElement.scrollWidth > innerWidth + 1 }; });
  ok("phone, Gulf view: labels do not overlap and the page does not scroll sideways", mg.hit === 0 && mg.n >= 2 && !mg.wide, JSON.stringify(mg));
  await shot(mm, "map-gulf-phone");

  // ===== 4. Catalogue: mixed pictures at catalogue size, intentional fallbacks, discovery
  const c = await fresh();
  await c.goto(BASE + "/technologies", { waitUntil: "load" }); await c.addStyleTag({ content: "*{content-visibility:visible!important}" });
  await c.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 450) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 260)); } });
  await c.waitForFunction(() => [...document.querySelectorAll("[data-tech-card] [data-tech-picture] img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 }).catch(() => {}); await sleep(500);
  const pics = await c.$$eval("[data-tech-card] [data-tech-picture]", (x) => x.map((e) => { const img = e.querySelector("img"); const r = e.getBoundingClientRect(); return { style: e.getAttribute("data-style"), art: e.getAttribute("data-art"), state: e.getAttribute("data-media"), w: Math.round(r.width), h: Math.round(r.height), fit: img ? getComputedStyle(img).objectFit : "", nat: img ? img.naturalWidth : -1 }; }));
  const by = (s) => pics.filter((x) => x.style === s);
  ok(`the catalogue shows all ${published} published technologies and says so`, pics.length === published && new RegExp(`^${published} technologies`, "i").test(await c.locator("[data-tech-count]").innerText()), `${pics.length} | ${await c.locator("[data-tech-count]").innerText()}`);
  ok("every card picture sits in the same stage, whatever the file's shape", new Set(pics.map((x) => `${x.w}x${x.h}`)).size === 1, [...new Set(pics.map((x) => `${x.w}x${x.h}`))].join(" "));
  ok("portrait photographs and transparent product pictures are shown whole (never cropped or stretched)", by("portrait").length >= 2 && by("product").length >= 2 && [...by("portrait"), ...by("product")].every((x) => x.fit === "contain"), `${by("portrait").length} portrait, ${by("product").length} product`);
  ok("every assigned picture loaded (no blank frames)", pics.filter((x) => x.nat === 0 || x.state === "pending").length === 0, pics.filter((x) => x.nat === 0 || x.state === "pending").length);
  const arts = [...new Set(by("art").map((x) => x.art))];
  ok("technologies without a picture get a drawing that fits them, not one repeated symbol", by("art").length >= 10 && arts.length >= 5 && by("art").filter((x) => x.art === "mark").length <= by("art").length / 3, `${by("art").length} drawings, ${arts.join(",")}`);
  await shot(c, "catalogue-mixed-pictures");
  await c.locator("[data-tech-cat]").nth(2).click(); await sleep(400);
  ok("an active filter is visible, counted and can be reset in one step", /of \d+ technologies match/i.test(await c.locator("[data-tech-count]").innerText()) && (await c.locator("[data-tech-clear]").isVisible()) && /category=/.test(c.url()), await c.locator("[data-tech-count]").innerText());
  await c.locator("[data-tech-clear]").click(); await sleep(300);
  ok("Reset all returns the whole catalogue and a clean address", (await c.locator("[data-tech-card]").count()) === published && !/category=/.test(c.url()));
  await c.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.6)); await sleep(500);
  ok("deep in the list there is a way back to search and filters", await c.locator("[data-tech-back]").isVisible());

  // ===== 5. Phone: the filter sheet is a real modal
  const ph = await fresh(390, 844, { isMobile: true, hasTouch: true });
  await ph.goto(BASE + "/technologies", { waitUntil: "load" }); await sleep(500);
  await ph.locator("#tech-search, [data-tech-search], input[type='search']").first().fill("screen"); await sleep(300);
  const toggle = ph.locator("[data-tech-filters-open]"); await toggle.scrollIntoViewIfNeeded(); await toggle.focus(); await ph.keyboard.press("Enter"); await sleep(400);
  const modal = await ph.evaluate(() => { const d = document.querySelector("dialog[data-tech-filters='sheet']"); return { open: d.open, modal: d.matches(":modal"), inside: d.contains(document.activeElement), lock: getComputedStyle(document.documentElement).overflow }; });
  ok("the sheet opens from the keyboard as a modal dialog: focus moves in, the page behind cannot scroll", modal.open && modal.modal && modal.inside && modal.lock === "hidden", JSON.stringify(modal));
  let escaped = 0; for (let i = 0; i < 30; i++) { await ph.keyboard.press("Tab"); if (await ph.evaluate(() => { const a = document.activeElement; return !!a && a !== document.body && a !== document.documentElement && !document.querySelector("dialog[data-tech-filters='sheet']").contains(a); })) escaped++; }
  ok("Tab never reaches the page behind the sheet", escaped === 0, escaped);
  const behind = await ph.evaluate(() => { const d = document.querySelector("dialog[data-tech-filters='sheet']").getBoundingClientRect(); const dl = document.querySelector("dialog[data-tech-filters='sheet']"); const el = document.elementFromPoint(20, Math.max(4, d.top - 20)); return !!el && el !== dl && !dl.contains(el) && !!el.closest("header, main, footer"); });
  ok("the page behind is inert while the sheet is open", behind === false && (await ph.locator("[data-tech-sheet-close]").isVisible()));
  await shot(ph, "filter-sheet-phone");
  await ph.locator("dialog[data-tech-filters='sheet'] [data-tech-cat]").nth(1).tap(); await sleep(300);
  await ph.keyboard.press("Escape"); await sleep(400);
  const closed = await ph.evaluate(() => ({ open: !!document.querySelector("dialog[data-tech-filters='sheet']")?.open, focus: document.activeElement?.hasAttribute("data-tech-filters-open"), lock: getComputedStyle(document.documentElement).overflow, q: document.querySelector("input[type='search']")?.value }));
  ok("Escape closes it, focus returns to the Filters button, the filter and the search are kept", !closed.open && closed.focus && closed.lock !== "hidden" && /category=/.test(ph.url()) && closed.q === "screen", JSON.stringify(closed) + " " + ph.url());
  await toggle.tap(); await sleep(300); await ph.setViewportSize({ width: 1024, height: 800 }); await sleep(500);
  ok("turning to a desktop width closes the sheet and leaves the page usable", (await ph.evaluate(() => !document.querySelector("dialog[data-tech-filters='sheet']")?.open && getComputedStyle(document.documentElement).overflow !== "hidden")) && /category=/.test(ph.url()));

  // ===== 6. Demonstrations: immediate cue, touch / keyboard / pointer, reset, reduced motion, off-screen
  const demo = async (pg, slug) => { await pg.goto(`${BASE}/technologies/${slug}`, { waitUntil: "load" }); const d = pg.locator("[data-demo]"); await d.scrollIntoViewIfNeeded(); await pg.waitForSelector("[data-demo-state='ready']", { timeout: 15000 }); await sleep(500); return d; };
  const dw = await fresh();
  let d = await demo(dw, "tri-helix");
  ok("Tri-Helix: a cue on the stage says what to do first, and the label says it is conceptual", (await d.locator("[data-demo-cue]").isVisible()) && /drag/i.test(await d.locator("[data-demo-cue]").innerText()) && /conceptual/i.test(await d.innerText()));
  await d.locator("[data-demo-preset='wall']").click(); await sleep(1400);
  const one = await d.locator("[data-row]").evaluateAll((x) => new Set(x.map((e) => e.getAttribute("data-face"))).size);
  await d.locator("[data-demo-preset='third']").click(); await sleep(1400);
  const faces = await d.locator("[data-row]").evaluateAll((x) => [...new Set(x.map((e) => e.getAttribute("data-face")))]);
  ok("Tri-Helix: each configuration brings one picture to every section; the cue leaves after first use", one === 1 && faces.length === 1 && faces[0] === "C" && (await d.locator("[data-demo-cue]").count()) === 0, faces.join(","));
  await d.locator("[data-demo-reset]").click(); await sleep(500);
  ok("Reset brings back the starting state and the cue", (await d.locator("[data-demo-cue]").count()) === 1 && (await d.locator("[data-demo-preset='twist']").getAttribute("aria-pressed")) === "true");
  await shot(dw, "demo-trihelix");
  d = await demo(dw, "kinetic-wall-ceiling");
  await d.locator(".dkw-tile").nth(30).click({ force: true }); await sleep(300);
  ok("Kinetic: touching the surface sends a ripple from that point", (await d.locator(".dkw").getAttribute("data-pattern")) === "touch" && /ripple/i.test(await d.locator("[data-demo-status]").innerText()));
  await d.locator("[data-demo-pattern='sweep']").click(); await d.locator(".dkw-room").focus(); await dw.keyboard.press("Enter"); await sleep(300);
  ok("Kinetic: the same from the keyboard", (await d.locator(".dkw").getAttribute("data-pattern")) === "touch");
  for (const part of ["ceiling", "wall", "both"]) { await d.locator(`[data-demo-part='${part}']`).click(); await sleep(900);
    const free = await d.locator("[data-demo-pattern='wave']").evaluate((el) => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === el || el.contains(t); });
    ok(`Kinetic (${part} view): the surface never covers the controls`, free); }
  await shot(dw, "demo-kinetic");
  await d.locator("[data-demo-pattern='wave']").click(); await sleep(300);
  const running = await dw.locator(".dkw").getAttribute("data-run");
  await dw.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await sleep(800);
  ok("off screen, the demonstration stops moving", running === "1" && (await dw.locator("[data-demo]").evaluate((e) => e.getBoundingClientRect().bottom < 0)) && (await dw.locator("[data-demo]").getAttribute("data-demo-active")) === null && (await dw.locator(".dkw").getAttribute("data-run")) === "0");
  const dp = await fresh(390, 844, { isMobile: true, hasTouch: true });
  d = await demo(dp, "sliding-screen");
  const fits = await dp.evaluate(() => { const dm = document.querySelector("[data-demo]").getBoundingClientRect(); return [...document.querySelectorAll("[data-demo] .dss-track, [data-demo] .demo-status, [data-demo] .demo-controls")].every((e) => { const r = e.getBoundingClientRect(); return r.left >= dm.left - 1 && r.right <= dm.right + 1; }) && document.documentElement.scrollWidth <= innerWidth + 1; });
  ok("phone: the Sliding Screen stage, controls and text all fit the frame", fits);
  const sl = d.locator("[role='slider']"); const sb = await sl.boundingBox(); const y0 = await dp.evaluate(() => scrollY);
  const cdp = await dp.context().newCDPSession(dp); const tp = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await tp("touchStart", sb.x + sb.width / 2, sb.y + sb.height / 2); for (let i = 1; i <= 8; i++) await tp("touchMove", sb.x + sb.width / 2 + i * 22, sb.y + sb.height / 2); await tp("touchEnd"); await sleep(600);
  ok("phone: dragging the screen sideways moves it and does not scroll the page", Number(await sl.getAttribute("aria-valuenow")) > 20 && Math.abs((await dp.evaluate(() => scrollY)) - y0) < 2, await sl.getAttribute("aria-valuenow"));
  await shot(dp, "demo-sliding-phone");
  const dr = await fresh(1440, 900, { reducedMotion: "reduce" });
  for (const [slug, sel] of [["tri-helix", ".dth"], ["sliding-screen", ".dss"], ["kinetic-wall-ceiling", ".dkw"]]) {
    d = await demo(dr, slug); await sleep(2200);
    const still = await d.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
    ok(`reduced motion (${slug}): nothing animates, the controls and the instruction remain`, still === 0 && (await d.locator(`${sel}[data-reduced]`).count()) === 1 && (await d.locator("[data-demo-hint]").innerText()).length > 10 && (await d.locator(".demo-controls button").count()) >= 4, still);
  }

  // ===== 7. Homepage tower: changing stage never moves what follows; regional pages are connected
  const h = await fresh(390, 844, { isMobile: true, hasTouch: true });
  await h.goto(BASE + "/", { waitUntil: "load" }); await h.addStyleTag({ content: "*{content-visibility:visible!important}" }); await h.locator(".tw-panels").scrollIntoViewIfNeeded(); await sleep(600);
  const heights = []; for (let i = 0; i < 3; i++) { await h.locator(".tw-head").nth(i).tap(); await sleep(350); heights.push(await h.locator(".tw-panels").evaluate((e) => [e, ...e.querySelectorAll(".tw-head, #tw-detail")].map((x) => { const r = x.getBoundingClientRect(); return `${Math.round(r.top + scrollY)}:${Math.round(r.height)}`; }).join(" "))); }
  ok("phone: no part of the tower's text panel moves or changes height between stages", new Set(heights).size === 1 && (await h.locator("[data-stage-copy]").count()) === 1 && (await h.locator(".tw-head[aria-pressed='true']").count()) === 1, heights.join(" | "));
  ok("the hidden sizing copies are not read out or focusable", await h.evaluate(() => [...document.querySelectorAll(".tw-size")].every((e) => e.getAttribute("aria-hidden") === "true" && !e.querySelector("a, button") && getComputedStyle(e).visibility === "hidden")));
  for (const [path, here] of [["/uae", "Dubai"], ["/saudi-arabia", "Riyadh"], ["/europe", "Pozna"]]) {
    await dw.goto(BASE + path, { waitUntil: "load" }); await sleep(300);
    const net = await dw.locator("[data-region-net]").evaluate((el) => ({ cur: el.querySelector("[aria-current='page']")?.innerText || "", links: [...el.querySelectorAll("a")].map((a) => a.getAttribute("href")) }));
    ok(`${path}: shows where it sits among the three offices and links to the other two`, net.cur.includes(here) && net.links.length === 2 && !net.links.includes(path), JSON.stringify(net));
  }
  await shot(dw, "region-europe");

  // ===== 8. Sign-off: an explicit reference that is not valid never falls back to an earlier project; a completed enquiry leaves nothing
  {
    const WHX = "whx", whxId = sql("select id from content_items where type='project' and slug='whx'");
    const s8 = await fresh();
    const state = async () => { await s8.waitForSelector("[data-tech-total]"); await sleep(900); return s8.evaluate(() => ({ contact: document.querySelector("[data-ref-project]")?.getAttribute("data-ref-project") ?? null, stored: (() => { try { return JSON.parse(sessionStorage.getItem("enginious.enquiry.ref") || "null")?.slug ?? null; } catch { return "?"; } })(), badge: document.querySelector("[data-brief-badge]").textContent.trim(), total: document.querySelector("[data-tech-total]").getAttribute("data-tech-total"), own: JSON.parse(localStorage.getItem("enginious.brief.v1") || "[]").length, url: location.search })); };
    const header = async () => { await s8.locator(".bm-btn").click(); await s8.waitForSelector("[data-brief-panel]"); const r = await s8.locator("[data-brief-ref]").count() ? await s8.locator("[data-brief-ref]").getAttribute("data-brief-ref") : null; await s8.keyboard.press("Escape"); await s8.locator(".bm-btn").click().catch(() => {}); if (await s8.locator("[data-brief-panel]").count()) await s8.locator(".bm-btn").click(); return r; };
    const selectA = async () => { await startSimilar(s8, ["tri-helix", "dna-xs"]); await s8.locator("input[name='region'][value='ksa']").check({ force: true }); await sleep(300); };
    await selectA();
    let a = await state();
    ok("reference A: header, brief and Contact agree", a.contact === GHE && a.stored === GHE && (await header()) === GHE && a.badge === "13" && a.total === "13", JSON.stringify(a));
    const cases = [["an unknown project", `project=no-such-project-xyz`], ["an unknown record id", `project=${GHE}&pid=00000000-0000-4000-8000-000000000000`], ["a malformed record id", `project=${GHE}&pid=not-an-id`], ["an unknown address with an unknown id", `project=no-such-project-xyz&pid=11111111-1111-4111-8111-111111111111`]];
    for (const [label, q] of cases) {
      await selectA();
      await s8.goto(`${BASE}/contact?${q}`, { waitUntil: "load" }); const x = await state(); const h = await header();
      ok(`explicit reference to ${label}: project A is not reused anywhere; own selection and office are kept`, x.contact === null && h === null && x.stored === null && x.badge === "2" && x.total === "2" && x.own === 2 && /region=ksa/.test(x.url), JSON.stringify({ ...x, header: h }));
      await s8.goto(BASE + "/contact", { waitUntil: "load" }); const y = await state();
      ok(`...and A does not come back on the next plain visit to Contact (${label})`, y.contact === null && !/project=/.test(y.url) && y.total === "2", JSON.stringify(y));
    }
    await selectA();
    await s8.goto(`${BASE}/contact?project=${WHX}&pid=${gheId}`, { waitUntil: "load" }); a = await state();
    ok("conflicting address and id: the stable id decides, and header and Contact show the same project", a.contact === GHE && (await header()) === GHE, JSON.stringify(a));
    await s8.goto(`${BASE}/contact?project=${WHX}&pid=${whxId}`, { waitUntil: "load" }); a = await state();
    ok("an explicit valid reference to B replaces A everywhere", a.contact === WHX && a.stored === WHX && (await header()) === WHX, JSON.stringify(a));
    await s8.goto(BASE + "/contact", { waitUntil: "load" }); a = await state();
    ok("opening Contact with no reference in the address still restores the current one (B)", a.contact === WHX && /project=whx/.test(a.url) && /region=ksa/.test(a.url), JSON.stringify(a));
    await s8.context().close();

    // A with exclusions -> switch to B -> failed send keeps them -> sent -> a new enquiry about A starts with nothing left out
    const s9 = await fresh();
    const sugOff = () => s9.$$eval("[data-tech-suggested] [data-ref-tech][data-selected='0']", (x) => x.length);
    await startSimilar(s9, []);
    if (await s9.locator("[data-suggest-more]").count()) await s9.locator("[data-suggest-more]").click();
    for (const t of others.slice(0, 3)) await s9.locator(`[data-tech-suggested] [data-ref-tech='${t}']`).click();
    await sleep(200);
    ok("A: three suggestions left out", (await total(s9)) === "10" && (await sugOff()) === 3, await total(s9));
    await s9.goto(`${BASE}/contact?project=${WHX}&pid=${whxId}`, { waitUntil: "load" }); await s9.waitForSelector("[data-ref-project='whx']"); await sleep(700);
    await s9.goto(`${BASE}/contact?project=${GHE}&pid=${gheId}`, { waitUntil: "load" }); await s9.waitForSelector("[data-tech-total]"); await sleep(700);
    if (await s9.locator("[data-suggest-more]").count()) await s9.locator("[data-suggest-more]").click();
    ok("during the same enquiry, going to B and back to A keeps A's exclusions", (await total(s9)) === "10" && (await sugOff()) === 3, await total(s9));
    await s9.goto(`${BASE}/contact?project=${WHX}&pid=${whxId}`, { waitUntil: "load" }); await s9.waitForSelector("[data-ref-project='whx']"); await sleep(700);
    await s9.route("**/api/enquiries", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Fixture failure" }) }));
    await fill(s9, "switch-fail@client.test"); await s9.getByRole("button", { name: /Send enquiry/ }).click(); await sleep(1500);
    const kept = await s9.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("enginious.ref.dismissed.")).length);
    ok("a failed send keeps the exclusions and the reference", kept >= 1 && /project=whx/.test(s9.url()), kept);
    await s9.unroute("**/api/enquiries");
    await s9.getByRole("button", { name: /Send enquiry/ }).click(); await s9.waitForFunction(() => /Enquiry received/i.test(document.body.innerText), null, { timeout: 20000 }); await sleep(400);
    const left = await s9.evaluate(() => Object.keys(sessionStorage).filter((k) => /^enginious\.(ref\.dismissed\.|enquiry\.ref$)/.test(k)));
    ok("sent (about B): no exclusion of any project and no reference is left in the session", left.length === 0, left.join(","));
    await s9.goto(`${BASE}/work/${GHE}`, { waitUntil: "load" }); await s9.locator("a[data-project-cta]").first().click(); await s9.waitForURL(/\/contact/); await s9.waitForSelector("[data-tech-total]"); await sleep(800);
    if (await s9.locator("[data-suggest-more]").count()) await s9.locator("[data-suggest-more]").click();
    ok("a new enquiry about A offers all 13 technologies, none left out from the completed one", (await total(s9)) === "13" && (await sugOff()) === 0 && (await badge(s9)).trim() === "13", `${await total(s9)} off ${await sugOff()}`);
    await s9.context().close();
  }

  if (VIDEO) {
    const rec = async (name, fn, vp = { width: 1280, height: 800 }) => { const vc = await b.newContext({ viewport: vp, recordVideo: { dir: VIDEO, size: vp } }); const v = await vc.newPage(); await fn(v); const path = await v.video().path(); await vc.close(); require("fs").renameSync(path, `${VIDEO}/${name}.webm`); };
    const open = async (v, slug) => { await v.goto(`${BASE}/technologies/${slug}`, { waitUntil: "load" }); const x = v.locator("[data-demo]"); await x.scrollIntoViewIfNeeded(); await v.waitForSelector("[data-demo-state='ready']"); await v.evaluate(() => { const r = document.querySelector("[data-demo]").getBoundingClientRect(); scrollBy(0, r.top - 40); }); return x; };
    await rec("demo-tri-helix", async (v) => { const x = await open(v, "tri-helix"); await sleep(3200); for (const k of ["wall", "second", "third", "twist", "turn"]) { await x.locator(`[data-demo-preset='${k}']`).click(); await sleep(1700); } const r = await x.locator("[data-row='3']").boundingBox(); await v.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await v.mouse.down(); await v.mouse.move(r.x + r.width / 2 + 150, r.y + r.height / 2, { steps: 20 }); await v.mouse.up(); await sleep(1400); });
    await rec("demo-sliding-screen", async (v) => { const x = await open(v, "sliding-screen"); await sleep(3200); const r = await x.locator("[role='slider']").boundingBox(); await v.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await v.mouse.down(); await v.mouse.move(r.x + r.width / 2 + 560, r.y + r.height / 2, { steps: 45 }); await v.mouse.up(); await sleep(900); for (const k of [1, 3, 0]) { await x.locator(`[data-demo-stop='${k}']`).click(); await sleep(1300); } });
    await rec("demo-kinetic-wall", async (v) => { const x = await open(v, "kinetic-wall-ceiling"); await sleep(3400); for (const k of ["ripple", "sweep"]) { await x.locator(`[data-demo-pattern='${k}']`).click(); await sleep(3000); } await x.locator(".dkw-tile").nth(40).click({ force: true }); await sleep(2200); await x.locator(".dkw-tile").nth(8).click({ force: true }); await sleep(2200); await x.locator("[data-demo-pattern='wave']").click(); for (const k of ["ceiling", "wall", "both"]) { await x.locator(`[data-demo-part='${k}']`).click(); await sleep(2200); } });
    await rec("global-map", async (v) => { await v.goto(BASE + "/", { waitUntil: "load" }); await v.locator(".pm").scrollIntoViewIfNeeded(); await v.evaluate(() => { const r = document.querySelector(".pm").getBoundingClientRect(); scrollBy(0, r.top - 20); }); await sleep(3200); for (const k of ["gulf", "uae", "europe", "gulf"]) { await v.locator(`[data-map-view='${k}']`).click(); await sleep(2000); } await v.locator(".pm-mk[data-place='riyadh']").click(); await sleep(1600); await v.locator("[data-map-techs-more]").click(); await sleep(1500); await v.locator(".pm-mk[data-place='doha']").click(); await sleep(1600); await v.locator("[data-map-reset]").click(); await sleep(1800); }, { width: 1360, height: 860 });
    await rec("global-map-phone", async (v) => { await v.goto(BASE + "/", { waitUntil: "load" }); await v.locator(".pm").scrollIntoViewIfNeeded(); await sleep(2800); for (const k of ["gulf", "uae"]) { await v.locator(`[data-map-view='${k}']`).click(); await sleep(1900); } await v.locator(".pm-mk[data-place='dubai']").click(); await sleep(1500); }, { width: 390, height: 844 });
  }

  ok("no page raised a script error", errors.length === 0, errors.slice(0, 3).join(" | "));
  await b.close();
  console.log(`\nphase4-fix-e2e: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
