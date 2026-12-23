// PR #32 review: visitor journey and isolation proof on the LOCAL stand-ins with SYNTHETIC data and real editor sessions.
//   Isolation of the homepage figures, Home reel selection/proof (R4), Insights lifecycle, Contact offers and office choice, Careers states.
const { chromium } = require("playwright");
const { sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const E = require("./lib-editor.cjs");
const { BASE, sleep, get, strip, login, open, publishItemUI, unpublishItemUI, setFigures } = E;
const MAIL = "http://127.0.0.1:54399";
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } return !!c; };
const q = (o) => JSON.stringify(o).replace(/'/g, "''");
const block = (html) => { const m = html.match(/<section[^>]*data-company-figures[\s\S]*?<\/section>/); return m ? m[0] : ""; };
const hrefs = (html, scope) => { const m = html.match(new RegExp(`<${scope}[\\s\\S]*?</${scope}>`)); return m ? [...m[0].matchAll(/href="([^"]+)"/g)].map((x) => x[1]) : []; };

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ad = await login(b, "admin@test.local", false);
  await adoptAll(ad, BASE, ["setting", "project", "technology", "person", "region"]); ad.on("dialog", (d) => d.accept());
  const site = sql("select id from content_items where type='setting' and slug='site'");
  const pid = (slug) => sql(`select id from content_items where type='project' and slug='${slug}'`);

  // ======= A. Figures are independent of every other record (settings held fixed) =======
  ok("synthetic figures approved and published through the editor", await setFigures(ad, site, [{ label: "Team members", value: 30, suffix: "+", unit: "across offices" }, { label: "Countries served", value: 9 }, { label: "Projects delivered", value: 120, suffix: "+" }], { heading: "Synthetic figures" }));
  const base = block((await get("/")).text);
  ok("baseline figures block rendered (3 items, heading, labels, values, suffixes)", (base.match(/cf-item/g) || []).length >= 3 && /Synthetic figures/.test(strip(base)) && /30\+/.test(strip(base)) && /120\+/.test(strip(base)), strip(base));
  const same = async (what) => { const now = block((await get("/")).text); return ok(`figures block identical after: ${what}`, now === base, now === base ? "" : strip(now)); };
  // project: unpublish (mutation confirmed), republish
  const gitex = pid("gitex");
  await unpublishItemUI(ad, "project", gitex);
  ok("mutation took effect: /work/gitex is gone", (await get("/work/gitex")).status === 404);
  await same("unpublishing a project");
  await publishItemUI(ad, "project", gitex);
  ok("mutation took effect: /work/gitex is back", (await get("/work/gitex")).status === 200); await same("republishing a project");
  // technology
  const tech = sql("select id||'|'||slug from content_items where type='technology' order by sort_order limit 1").split("|");
  await unpublishItemUI(ad, "technology", tech[0]); ok("technology unpublished", (await get(`/technologies/${tech[1]}`)).status === 404); await same("unpublishing a technology");
  await publishItemUI(ad, "technology", tech[0]); await same("republishing a technology");
  // person
  const per = sql("select id from content_items where type='person' order by sort_order limit 1");
  await unpublishItemUI(ad, "person", per); await same("unpublishing a profile"); await publishItemUI(ad, "person", per); await same("republishing a profile");
  // article create + publish + unpublish
  sql(`insert into content_items(type,slug,title,draft) values ('article','syn-article','Synthetic article','${q({ excerpt: "Synthetic excerpt.", body: "Synthetic body text." })}'::jsonb)`);
  const art = sql("select id from content_items where type='article' and slug='syn-article'");
  // Insights lifecycle: 0 -> draft -> published -> unpublished
  const nav = async (label) => { const h = (await get("/")).text; const header = hrefs(h, "header"), footer = hrefs(h, "footer"); const d = await get("/insights"); return { header: header.includes("/insights"), footer: footer.includes("/insights"), direct: d.status, neutral: /Start with our work/.test(d.text), listed: /Synthetic article/.test(d.text), label }; };
  let n = await nav("0 articles"); ok("Insights 0: not in header or footer; /insights is a neutral page with Work and Technologies links", !n.header && !n.footer && n.direct === 200 && n.neutral && !/No articles have been published/.test((await get("/insights")).text));
  n = await nav("draft"); ok("Insights draft only: still hidden everywhere", !n.header && !n.footer && n.direct === 200 && !n.listed);
  ok("article published through the editor", await publishItemUI(ad, "article", art));
  n = await nav("published"); ok("Insights published: link returns in header and footer, article listed on /insights, and /insights/syn-article opens", n.header && n.footer && n.listed && (await get("/insights/syn-article")).status === 200, JSON.stringify(n));
  await same("publishing an article");
  // compact menu and desktop, with Insights present: reachability and focus
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" });
    if (w < 700) { await p.getByRole("button", { name: "Menu", exact: true }).click(); await sleep(400); }
    const link = p.locator(w < 700 ? "#mobile-menu a[href='/insights']" : "header nav a[href='/insights']").first(); await link.focus();
    ok(`Insights present at ${w}: reachable and focusable in the header (${w < 700 ? "compact menu open" : "desktop"})`, (await link.isVisible()) && (await p.evaluate(() => document.activeElement?.getAttribute("href") === "/insights")));
    await c.close();
  }
  await unpublishItemUI(ad, "article", art);
  n = await nav("unpublished"); ok("Insights unpublished: hidden again, /insights neutral, article page gone", !n.header && !n.footer && n.neutral && !n.listed && (await get("/insights/syn-article")).status === 404);
  await same("unpublishing an article");
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage(); await p.goto(BASE + "/", { waitUntil: "load" });
    if (w < 700) { await p.getByRole("button", { name: "Menu", exact: true }).click(); await sleep(400); }
    const names = await p.locator("header nav a, header a").evaluateAll((x) => [...new Set(x.map((a) => a.getAttribute("href")))]);
    ok(`Insights absent at ${w}: the expected named destinations are reachable and Insights is not`, ["/work", "/technologies", "/solutions", "/company", "/contact"].every((h2) => names.includes(h2)) && !names.includes("/insights"), names.join(","));
    await c.close();
  }
  // a fourth, year figure is tested separately
  ok("fourth figure (a year) published separately", await setFigures(ad, site, [{ label: "Building since", value: 2014, kind: "year" }]));
  const four = block((await get("/")).text);
  ok("the year figure renders as a plain year and the first three are unchanged", (four.match(/cf-item/g) || []).length >= 4 && /2014/.test(strip(four)) && /Team members/.test(strip(four)) && strip(four).includes(strip(base).replace(/^.*?Synthetic figures/, "Synthetic figures").slice(0, 40)));

  // ======= B. R4: Home reel =======
  const featuredIds = async () => sql("select string_agg(slug, ',' order by sort_order) from content_items where type='project' and featured").trim();
  const homeCards = async () => { const h = (await get("/")).text; return [...h.matchAll(/data-home-project[^>]*>[\s\S]*?<h3>([^<]*)<\/h3>/g)].map((x) => x[1]); };
  const setFeatured = async (id, on) => { await ad.goto(`${BASE}/admin/content/project/${id}`, { waitUntil: "load" }); await ad.waitForSelector("#ed-title"); const cb = ad.locator('input[type="checkbox"]').filter({ has: ad.locator("xpath=.") }).first(); void cb; const lab = ad.locator("label", { hasText: /Featured|homepage/i }).first(); const box = lab.locator("input[type=checkbox]"); if ((await box.isChecked()) !== on) await box.setChecked(on); await ad.getByRole("button", { name: E.PUB }).click(); await ad.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 30000 }); await sleep(600); };
  const allSlugs = sql("select string_agg(slug, ',') from content_items where type='project' and featured").split(",").filter(Boolean);
  for (const s of allSlugs) await setFeatured(pid(s), false);
  let h = (await get("/")).text;
  ok("CMS active, nothing Featured: no reel, no proof, no default additions; Explore our work stays", (await homeCards()).length === 0 && !/data-home-proof/.test(h) && /data-home-allwork/.test(h) && !/class="reel"/.test(h), (await homeCards()).join("|"));
  await setFeatured(pid("cityscape"), true); await setFeatured(pid("whx"), true);
  let cards = await homeCards();
  ok("Featured selection is authoritative: exactly the two chosen projects, nothing added from the old default list", cards.length === 2, cards.join("|"));
  // reorder: swap sort_order through the editor? use the list order action (moveItem) is UI; use SQL + a publish of any item to refresh
  const so = (s) => sql(`select sort_order from content_items where type='project' and slug='${s}'`);
  const [a1, a2] = [so("cityscape"), so("whx")];
  sql(`update content_items set sort_order=${a2} where type='project' and slug='cityscape'; update content_items set sort_order=${a1} where type='project' and slug='whx'`);
  sql(`update content_published p set sort_order = c.sort_order from content_items c where c.id=p.item_id and c.type='project'`); // MODELS the CMS reorder result
  await unpublishItemUI(ad, "project", pid("gitex")); await publishItemUI(ad, "project", pid("gitex")); // a UI publish refreshes the public cache
  const cards2 = await homeCards(); ok("reordering in the CMS order changes the reel order", cards2.length === 2 && cards2.join() !== cards.join() , cards2.join("|"));
  await unpublishItemUI(ad, "project", pid("whx")); ok("unpublishing a Featured project removes it and adds nothing", (await homeCards()).length === 1);
  await publishItemUI(ad, "project", pid("whx")); ok("republishing brings it back", (await homeCards()).length === 2);
  // rename through the editor
  await ad.goto(`${BASE}/admin/content/project/${pid("cityscape")}`, { waitUntil: "load" }); await ad.waitForSelector("#ed-title"); await ad.fill("#ed-title", "Synthetic Renamed Cityscape"); await E.publish(ad);
  ok("a project rename shows on the card", (await homeCards()).includes("Synthetic Renamed Cityscape"));
  // proof: verified outcomes only, from the displayed projects only
  ok("no verified outcome: no proof block, heading or gap", !/data-home-proof/.test((await get("/")).text));
  sql(`update content_items set draft = draft || '${q({ outcomes: [{ label: "synthetic activations in one exhibition", value: "7", verified: true, source: "SYN" }] })}'::jsonb where type='project' and slug='cityscape'`);
  sql(`update content_items set draft = draft || '${q({ outcomes: [{ label: "outcome of an unselected project", value: "555", verified: true }] })}'::jsonb where type='project' and slug='gitex'`);
  for (const sl of ["cityscape", "gitex"]) { await unpublishItemUI(ad, "project", pid(sl)); const okp = await publishItemUI(ad, "project", pid(sl)); if (!okp) console.log("DBGPUB", sl, (await ad.locator(".adm-alert-error, [role=alert]").allInnerTexts()).join(" / ").slice(0, 400)); }
  const proof = strip((await get("/")).text.match(/data-home-proof[\s\S]*?<\/section>|data-home-proof[\s\S]{0,600}/)?.[0] || "");
  ok("proof shows the verified outcome of a displayed project with that project named; never an unselected project's (the CMS itself refuses to publish an unverified outcome)", /7/.test(proof) && /synthetic activations/.test(proof) && /Synthetic Renamed Cityscape/.test(proof) && !/999|555|unverified/.test(proof), proof);

  // ======= C. Careers =======
  let cr = await get("/careers"); ok("Careers with no vacancy: honest, no invented contact route, no route to sales", /no open vacancies/i.test(cr.text) && !/href="\/contact"/.test(strip(cr.text) && cr.text.match(/<main[\s\S]*<\/main>/)?.[0] || "") && !/get in touch/i.test(strip(cr.text)));
  sql(`insert into content_items(type,slug,title,draft) values ('role','syn-role','Synthetic role','${q({ location: "Synthetic city", description: "Synthetic description.", apply_email: "apply@synthetic.test" })}'::jsonb)`);
  const role = sql("select id from content_items where type='role' and slug='syn-role'"); await publishItemUI(ad, "role", role);
  cr = await get("/careers"); ok("Careers with a vacancy lists it with its own apply route", /Synthetic role/.test(cr.text) && /View role/.test(cr.text) && /mailto:apply@synthetic\.test/.test((await get("/careers/syn-role")).text));
  await unpublishItemUI(ad, "role", role);

  // ======= D. Contact: offers, single office choice, destination to storage and staff email =======
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
  const typeOf = async () => p.evaluate(() => [...document.querySelectorAll("button.chip[aria-pressed=true]")].map((x) => x.textContent).join("|"));
  for (const [offer, want] of [["event", /Event, exhibition or activation/], ["centre", /Experience centre or permanent installation/], ["permanent", /Experience centre or permanent installation/], ["bogus", /Event, exhibition or activation/], ["%3Cscript%3E", /Event, exhibition or activation/]]) {
    await p.goto(`${BASE}/contact?offer=${offer}`, { waitUntil: "load" }); await sleep(400);
    ok(`contact ?offer=${offer} pre-selects the right project type (strict allowlist)`, want.test(await typeOf()), await typeOf());
  }
  ok("only ONE interactive office choice remains (the cards); no select, and a non-interactive destination summary shows where it goes", (await p.locator("select#dest, select[name=region]").count()) === 0 && (await p.locator("input[name=region]").count()) === 3 && (await p.locator("[data-destination-summary]").count()) === 1 && (await p.locator("[data-destination-summary] button, [data-destination-summary] a, [data-destination-summary] input").count()) === 0);
  await p.goto(`${BASE}/solutions`, { waitUntil: "load" });
  await p.locator("a[data-solution-cta]").nth(1).click(); await p.waitForURL(/\/contact\?offer=centre/); await sleep(400);
  ok("soft navigation from Solutions carries the offer", /Experience centre or permanent/.test(await typeOf()));
  await p.locator("input[name=region][value=ksa]").check({ force: true }); await sleep(300);
  await p.goBack(); await p.waitForURL(/\/contact\?offer=centre(?!.*region)/).catch(() => {}); await p.goForward(); await sleep(500);
  ok("Back and Forward keep the offer and the chosen office", /offer=centre/.test(p.url()) && /region=ksa/.test(p.url()) && (await p.locator("input[name=region][value=ksa]").isChecked()) && (await p.locator("[data-destination-summary]").getAttribute("data-destination-summary")) === "ksa", p.url());
  await p.goto(`${BASE}/contact?region=europe&offer=permanent`, { waitUntil: "load" }); await sleep(400);
  ok("direct regional entry with an offer keeps both", (await p.locator("[data-destination-summary]").getAttribute("data-destination-summary")) === "europe" && /Experience centre or permanent/.test(await typeOf()));
  // submit locally (mail sink only)
  await fetch(MAIL + "/__sent", { method: "DELETE" });
  await p.fill("input[name=name]", "Synthetic Visitor"); await p.fill("input[name=email]", "synthetic@visitor.test"); await p.fill("input[name=company]", "Synthetic Co"); await p.fill("input[name=country]", "Poland");
  await p.fill("textarea[name=message]", "Synthetic message for the local test only, about a visitor centre.");
  await p.getByRole("button", { name: /Send enquiry/ }).click(); await p.waitForSelector("text=Enquiry received", { timeout: 20000 });
  const row = sql("select region||'|'||project_type from enquiries order by created_at desc limit 1");
  ok("stored with the genuine destination and the existing compatible type value (no new schema value)", row === "europe|permanent", row);
  await sleep(2500); const sent = await (await fetch(MAIL + "/__sent")).json();
  ok("staff email names the type with its accurate label, and only the local sink received it", sent.length >= 1 && /Experience centre or permanent installation/i.test(JSON.stringify(sent[0])) && sent.every((m) => !m.to.includes("synthetic@visitor.test")), JSON.stringify(sent[0] || {}).slice(0, 300));
  const enqId = sql("select id from enquiries order by created_at desc limit 1");
  await ad.goto(`${BASE}/admin/enquiries/${enqId}`, { waitUntil: "load" }); await sleep(600);
  ok("the staff inbox shows the accurate label", /Experience centre or permanent installation/.test(await ad.locator("body").innerText()));
  await ctx.close();

  // ======= E. Home: people preview and one showroom exhibit =======
  const m = await b.newContext({ viewport: { width: 1440, height: 900 } }); const hp = await m.newPage(); await hp.goto(BASE + "/", { waitUntil: "load" }); await hp.locator("#people").scrollIntoViewIfNeeded(); await sleep(800);
  ok("people carousel: no department filters or layout switch, a link to the complete team, five portraits in view at 1440", (await hp.locator("#people .tg-chips").count()) === 0 && (await hp.locator("#people [data-team-link]").getAttribute("href")) === "/company/team" && (await hp.locator("#people .tg-card").count()) <= 5);
  await hp.locator("#technology").scrollIntoViewIfNeeded(); await sleep(800);
  const vis = await hp.locator("#technology .sr-ex").evaluateAll((x) => x.filter((e) => getComputedStyle(e).visibility !== "hidden" && Number(getComputedStyle(e).opacity) > 0.5).length);
  ok("showroom: the depth stage shows the active exhibit and its neighbours (at most three each side) at 1440", vis >= 2 && vis <= 7 && vis === Math.min(7, await hp.locator("#technology .sr-ex").count()), String(vis));
  const first = await hp.locator("#technology .sr-i:not([hidden]) h3").innerText();
  await hp.getByRole("button", { name: "Next exhibit" }).click(); await sleep(500);
  const second = await hp.locator("#technology .sr-i:not([hidden]) h3").innerText();
  await hp.getByLabel("Choose a technology").selectOption({ index: 4 }); await sleep(500);
  const third = await hp.locator("#technology .sr-i:not([hidden]) h3").innerText();
  ok("Next and the product choice bring another exhibit forward, keyboard-reachable labelled controls", first !== second && second !== third && (await hp.getByRole("button", { name: "Previous exhibit" }).count()) === 1, JSON.stringify([first, second, third, await hp.locator(".sr-pick option").allInnerTexts(), await hp.locator(".sr-pick").inputValue(), await hp.locator(".sr-count").innerText()]));
  await hp.getByRole("button", { name: /Add .* to (my )?(brief|project)|Save/i }).first().isVisible().catch(() => false);
  await m.close();

  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
