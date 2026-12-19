// Review pack: Our Story WITHOUT the optional photograph, at every width. Clears the local fixture photo, renders, then restores it. LOCAL stand-in only.
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const { sql } = require("./lib-fixtures.cjs");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:3300", OUT = process.env.OUT || "/tmp/hk-pack", LABEL = process.env.LABEL || "final";
const WIDTHS = (process.env.WIDTHS || "1920,1440,1280,1024,768,390,320").split(",").map(Number);
const A = sql(`select id from media_assets where id like 'fixture-s1-%' limit 1`);
const set = (v) => { sql(`update content_published set data = data || '${JSON.stringify({ photo: v })}'::jsonb where type='company_section' and slug='story'`); sql(`update content_items set draft = draft || '${JSON.stringify({ photo: v })}'::jsonb where type='company_section' and slug='story'`); execSync("rm -rf .next/server/route-cache/APP_PAGE/*/\\$/company.html .next/server/route-cache/APP_PAGE/*/\\$/company.rsc .next/server/route-cache/APP_PAGE/*/\\$/company.segments .next/server/route-cache/APP_PAGE/*/\\$/company.meta", { stdio: "ignore", shell: "/bin/bash" }); execSync("bash scripts/test/restart-app.sh", { stdio: "ignore" }); };
(async () => {
  set(""); const b = await chromium.launch();
  for (const w of WIDTHS) { const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, deviceScaleFactor: w < 500 ? 2 : 1 }); const p = await ctx.newPage(); await p.goto(BASE + "/company", { waitUntil: "load" }); await p.locator("#story-h").scrollIntoViewIfNeeded(); await new Promise((r) => setTimeout(r, 700));
    const d = path.join(OUT, LABEL, String(w)); fs.mkdirSync(d, { recursive: true }); await p.locator("#story-h").locator("xpath=ancestor::section[1]").screenshot({ path: path.join(d, "22b-company-story-without-photo.png"), animations: "disabled" }); await ctx.close(); }
  await b.close(); set(A); console.log("story without photo saved; fixture restored");
})();
