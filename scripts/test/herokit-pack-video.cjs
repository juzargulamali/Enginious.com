// Short interaction recordings for the review pack (LOCAL stand-in, fixtures loaded). Playwright recordVideo, .webm, one file per flow and device.
// Env: BASE, OUT. Flows: map (location changes and closing), solutions (marker to offering, Back/Forward), company (callouts, mobile key).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:3300", OUT = process.env.OUT || "/tmp/hk-video";
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = { desktop: { viewport: { width: 1440, height: 900 }, hasTouch: false }, mobile: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } };

async function flow(b, dev, name, fn) {
  const tmp = path.join(OUT, `.tmp-${dev}-${name}`); fs.rmSync(tmp, { recursive: true, force: true });
  const o = DEVICES[dev];
  const ctx = await b.newContext({ ...o, recordVideo: { dir: tmp, size: o.viewport } });
  const p = await ctx.newPage(); await p.route(/ytimg|youtube/, (r) => r.abort());
  const click = async (loc) => (dev === "mobile" ? loc.tap() : loc.click());
  await fn(p, click, dev);
  const v = p.video(); await ctx.close(); const src = await v.path();
  fs.renameSync(src, path.join(OUT, `${dev}-${name}.webm`)); fs.rmSync(tmp, { recursive: true, force: true });
  console.log("saved", `${dev}-${name}.webm`);
}

const map = async (p, click, dev) => {
  await p.goto(BASE + "/#global", { waitUntil: "load" }); await p.waitForSelector(".pm-list"); await p.locator("#global").scrollIntoViewIfNeeded(); await sleep(3200);
  const li = (id) => p.locator(`.pm-li[data-place="${id}"]`).first();
  await sleep(1200);
  for (const id of ["riyadh", "london", "dubai"]) { if (await li(id).count()) { await click(li(id)); await sleep(1700); } }
  const places = await p.evaluate(() => [...document.querySelectorAll(".pm-cols .pm-li")].map((e) => e.getAttribute("data-place")));
  for (const id of places.slice(0, 3)) { await click(li(id)); await sleep(1500); }
  await click(p.locator("[data-map-close]").first()); await sleep(1800);            // close with the labelled control
  await click(li("dubai")); await sleep(1400);
  if (dev === "desktop") { await p.keyboard.press("Escape"); await sleep(1500); }   // first Escape closes the rail
  else { await click(p.locator(".pm-summary .chip", { hasText: "Change place" })); await sleep(1500); }
  await p.locator('[data-map-view="gulf"]').click().catch(() => {}); await sleep(1500);
  await click(li("dubai")); await sleep(1500);
};
const solutions = async (p, click) => {
  await p.goto(BASE + "/solutions", { waitUntil: "load" }); await sleep(2200);
  for (const k of ["events", "experience-centres", "permanent-installations"]) {
    await click(p.locator(`.sx-mk[data-k="${k}"]`)); await sleep(1700);
    await p.goBack(); await sleep(1300);
  }
  await click(p.locator('.sx-strip a[data-k="experience-centres"]')); await sleep(1700);
  await p.goBack(); await sleep(900); await p.goForward(); await sleep(1500);
};
const company = async (p, click, dev) => {
  await p.goto(BASE + "/company", { waitUntil: "load" }); await sleep(2600);
  if (dev === "desktop") { await p.locator(".cx-art").scrollIntoViewIfNeeded(); await sleep(1500); await p.evaluate(() => window.scrollBy(0, 160)); await sleep(2200); }
  else { await p.locator(".cx-art").scrollIntoViewIfNeeded(); await sleep(1200); await p.evaluate(() => window.scrollBy(0, 220)); await sleep(2200); }
  await p.locator("#story-h").scrollIntoViewIfNeeded(); await sleep(1500);
};

(async () => {
  const b = await chromium.launch();
  for (const dev of ["desktop", "mobile"]) { await flow(b, dev, "map-location-changes-and-closing", map); await flow(b, dev, "solutions-marker-to-offering-back-forward", solutions); await flow(b, dev, "company-callouts" + (dev === "mobile" ? "-and-numbered-key" : ""), company); }
  await b.close();
})();
