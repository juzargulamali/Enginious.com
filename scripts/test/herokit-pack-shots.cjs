// Visual review pack (LOCAL stand-in, fixtures loaded): original screenshots at 1920, 1440, 1280, 1024, 768, 390 and 320 of every state the review asks for.
// Env: BASE, OUT, LABEL (final|baseline), WIDTHS. The Our Story photo states are taken by herokit-pack-story.cjs (it changes the local fixture and restores it).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:3300", OUT = process.env.OUT || "/tmp/hk-pack", LABEL = process.env.LABEL || "final";
const WIDTHS = (process.env.WIDTHS || "1920,1440,1280,1024,768,390,320").split(",").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [];
const snap = async (p, dir, name, loc) => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `${name}.png`); try { await (loc ?? p).screenshot({ path: f, animations: "disabled" }); log.push("ok " + f); } catch (e) { log.push("MISS " + f + " " + String(e.message).split("\n")[0]); } };

(async () => {
  const b = await chromium.launch();
  for (const w of WIDTHS) {
    const dir = path.join(OUT, LABEL, String(w));
    const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, deviceScaleFactor: w < 500 ? 2 : 1 });
    const p = await ctx.newPage(); await p.route(/ytimg|youtube/, (r) => r.abort());
    // ---- Global presence
    await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await p.locator("#global").scrollIntoViewIfNeeded(); await sleep(3200);
    const G = p.locator("#global");
    await snap(p, dir, "01-map-dubai-long-projects", G);
    if (w < 900) { await p.locator("[data-map-summary-toggle]").click(); await sleep(300); await snap(p, dir, "01b-map-dubai-expanded-summary", G); await p.locator("[data-map-summary-toggle]").click(); }
    const one = await p.evaluate(() => [...document.querySelectorAll(".pm-cols .pm-li")].find((e) => e.querySelector(".pm-n")?.textContent.trim() === "1")?.getAttribute("data-place") ?? null);
    const zero = await p.evaluate(() => [...document.querySelectorAll(".pm-cols .pm-li")].find((e) => !e.querySelector(".pm-n"))?.getAttribute("data-place") ?? null);
    if (one) { await p.locator(`.pm-cols .pm-li[data-place="${one}"]`).click(); await sleep(900); await snap(p, dir, "02-map-one-project", G); }
    if (zero) { await p.locator(`.pm-cols .pm-li[data-place="${zero}"]`).click(); await sleep(900); await snap(p, dir, "03-map-zero-projects", G); }
    await p.locator('.pm-offices .pm-li[data-place="dubai"]').click(); await sleep(700);
    await p.locator("[data-map-close]").first().click(); await sleep(900);
    await snap(p, dir, "04-map-closed-full-width", G);
    await p.locator('[data-map-view="gulf"]').click(); await sleep(900);
    await p.locator('.pm-offices .pm-li[data-place="dubai"]').click(); await sleep(900);
    await snap(p, dir, "05-map-gulf-region-dubai-selected", G);
    // ---- Solutions
    await p.goto(BASE + "/solutions", { waitUntil: "load" }); await sleep(1800);
    await snap(p, dir, "10-solutions-hero-complete", p.locator(".sx-hero"));
    await snap(p, dir, "11-solutions-strip", p.locator(".sx-strip"));
    for (const [n, id] of [["12-solutions-offering-1-events", "events"], ["13-solutions-offering-2-experience-centres", "experience-centres"], ["14-solutions-offering-3-permanent-installations", "permanent-installations"]]) { await p.locator(`#${id}`).scrollIntoViewIfNeeded(); await sleep(500); await snap(p, dir, n, p.locator(`#${id}`)); }
    await snap(p, dir, "15-solutions-supporting-services", p.locator(".sx-svcs"));
    // ---- Company
    await p.goto(BASE + "/company", { waitUntil: "load" }); await sleep(2200);
    await snap(p, dir, "20-company-hero-complete", p.locator(".co-hero"));
    await snap(p, dir, "21-company-callouts-detail", p.locator(".cx-art"));
    await p.locator("#story-h").scrollIntoViewIfNeeded(); await sleep(600);
    await snap(p, dir, "22-company-story-with-photo", p.locator("#story-h").locator("xpath=ancestor::section[1]"));
    await snap(p, dir, "23-company-mission-vision", p.locator(".co-mv2"));
    await p.locator(".co-how").scrollIntoViewIfNeeded(); await sleep(600);
    await snap(p, dir, "24-company-process", p.locator(".co-how"));
    await ctx.close();
  }
  await b.close();
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${LABEL}-shots.log`), log.join("\n") + "\n");
  console.log(`${log.filter((l) => l.startsWith("ok")).length} saved, ${log.filter((l) => l.startsWith("MISS")).length} missing`); if (log.some((l) => l.startsWith("MISS"))) console.log(log.filter((l) => l.startsWith("MISS")).join("\n"));
})();
