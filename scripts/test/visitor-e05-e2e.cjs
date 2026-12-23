// Enhancement 05 visitor regression, against the LOCAL stand-ins only. Starter content first (no CMS data), then the homepage company figures
// lifecycle (hidden by default, 3 -> 2 -> 0 approved, draft isolation, private evidence never public), then the map and navigation behaviour.
//   NODE_PATH=$(npm root -g) node scripts/test/visitor-e05-e2e.cjs [baseUrl]
const { chromium } = require("playwright");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const get = async (path) => { const r = await fetch(BASE + path, { redirect: "manual" }); return { status: r.status, text: await r.text() }; };
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

// Public marketing copy that must not carry publication counts or CMS wording (E05-01). Dated, named or technical numbers are not matched.
const FORBIDDEN = [
  [/\b\d+\s+published\b/i, "N published"], [/published projects?\b/i, "published project(s)"], [/Delivered projects\s*·/i, "Delivered projects ·"], [/View all \d+ projects/i, "View all N projects"],
  [/Technologies used here/i, "Technologies used here"], [/Every technology we build with/i, "Every technology we build with"], [/Only completed work/i, "Only completed work"],
  [/Projects delivered here/i, "Projects delivered here"], [/No articles have been published/i, "No articles have been published"], [/digital art/i, "DIGITAL ART suffix"],
  [/Completed project/i, "Completed project label"], [/not uploaded/i, "not uploaded"], [/\b\d+ delivery locations\b/i, "N delivery locations"], [/\b\d+ offices\b/i, "N offices"],
  [/Country level \(no city given\)/i, "Country level legend"], [/Move to explore/i, "pointer-only hint"], [/No technologies selected/i, "No technologies selected"],
  [/\b0 technologies\b/i, "0 technologies"], [/All \d+ projects/i, "All N projects"], [/Show all \d+ projects/i, "Show all N projects"],
];
const PAGES = ["/", "/work", "/technologies", "/company", "/solutions", "/uae", "/saudi-arabia", "/europe", "/contact", "/insights", "/careers", "/privacy", "/company/team", "/project-brief"];

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });

  // ---- 1. copy: no publication counts or CMS wording on any core page (starter content)
  for (const path of PAGES) {
    const r = await get(path);
    const t = strip(r.text);
    const hits = FORBIDDEN.filter(([re]) => re.test(t)).map(([, n]) => n);
    ok(`${path}: no publication counts or CMS wording`, r.status === 200 && hits.length === 0, `${r.status} ${hits.join("; ")}`);
  }

  // ---- 2. homepage: sequence, copy and the figures row hidden by default
  let r = await get("/"); let t = strip(r.text);
  ok("home: figures row is absent by default (no gap)", !/data-company-figures/.test(r.text));
  ok("home: the opening promise and new supporting copy", /We engineer experiences/.test(t) && /We design and build moving displays, interactive exhibits and immersive spaces/.test(t));
  ok("home: Explore our work link replaces the project total", /Explore our work/.test(t));
  const order = ["id=\"projects\"", "id=\"capabilities\"", "id=\"engineering\"", "id=\"technology\"", "id=\"global\"", "id=\"people\""].map((s) => r.text.indexOf(s));
  ok("home: selected work comes before the offers, then engineering and showroom, then the map and people", order.every((x) => x > 0) && order.every((x, i) => i === 0 || x > order[i - 1]), order.join(","));
  ok("home: the map intro uses the new sentence", /Our teams are based in Dubai, Riyadh and Poznań\. Explore where we.ve worked or choose an office to discuss your project\./.test(t));
  ok("starter mode keeps the built-in reel picks and shows no detached proof figures", (r.text.match(/data-home-project/g) || []).length >= 4 && !/data-home-proof/.test(r.text));
  ok("header and footer: Insights is hidden while there are no public articles", !/href="\/insights"/.test(r.text));
  r = await get("/insights"); ok("/insights stays reachable with Work and Technologies links", r.status === 200 && /href="\/work"/.test(r.text) && /href="\/technologies"/.test(r.text));
  r = await get("/privacy"); ok("/privacy keeps its Provisional warning and noindex", /Provisional/.test(r.text) && /noindex/.test(r.text));
  r = await get("/project-brief"); ok("/project-brief is noindex with no canonical", /noindex/.test(r.text) && !/rel="canonical"/.test(r.text));

  // ---- 3. map: no totals, no count pills, simplified legend, neutral labels
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(BASE + "/", { waitUntil: "load" });
  await p.locator("#global").scrollIntoViewIfNeeded();
  await sleep(1200);
  ok("map: no totals paragraph in any view", await p.locator("[data-map-totals]").count() === 0);
  for (const v of ["Gulf", "UAE", "Europe", "World"]) {
    await p.locator(".pm-views button, [role=tablist] button, .pm-view button").filter({ hasText: new RegExp(`^${v}$`) }).first().click({ timeout: 4000 }).catch(() => {});
    const txt = strip(await p.locator("#global").innerHTML());
    ok(`map ${v} view: no counts of offices, locations or projects`, !/\b\d+\s+(offices?|delivery locations?|published|projects?)\b/i.test(txt), txt.slice(0, 160));
  }
  ok("map: no numeric pills in the place lists", await p.locator(".pm-li .pm-n").count() === 0);
  const legend = strip(await p.locator(".pm-legend").innerHTML());
  ok("map legend: Office, Delivery location, Selected only", /Office/.test(legend) && /Delivery location/.test(legend) && /Selected/.test(legend) && !/published projects|Country level \(no city given\)/.test(legend), legend);
  const firstDelivery = p.locator(".pm-cols .pm-li").first();
  await firstDelivery.click(); await sleep(500);
  const panel = strip(await p.locator("#global").innerHTML());
  ok("map panel: no 'Delivered projects · N', no 'View all N projects'", !/Delivered projects\s*·|View all \d+ projects|Technologies used here/.test(panel));
  await p.keyboard.press("Escape"); await sleep(300);
  ok("map: Escape keeps focus inside the map region", await p.evaluate(() => !!document.activeElement && !!document.activeElement.closest("#global")));
  await ctx.close();

  // Company figures, privacy approval, editor reset flows and anonymous isolation: see visitor-e05-editor-e2e.cjs (real editor sessions).
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
