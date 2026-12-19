// PR #27 review: the optional Our Story photograph through its states, on LOCAL fixtures only (draft, publish, replace, private, unpublished, missing).
// Content is cached for five minutes, so every state restarts the local app (scripts/test/restart-app.sh). Needs seed-rich + herokit-setup first.
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const { sql } = require("./lib-fixtures.cjs");
const { merge } = require("./lib-phase5.cjs");
const BASE = process.env.BASE || "http://localhost:3300";
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, detail = "") => { if (c) pass++; else { fail++; failures.push(name + (detail ? " :: " + detail : "")); } console.log(`${c ? "PASS" : "FAIL"}  ${name}${!c && detail ? "  [" + detail + "]" : ""}`); };
// /company is prerendered at build and served from that output for 300 s, so a database change would not show: drop that route's prerender (local build output only; Next 16.3 keeps it under .next/server/route-cache)
// and restart with an empty content cache, which renders the page on demand from the current rows.
const restart = () => { execSync("rm -rf .next/server/route-cache/APP_PAGE/*/\\$/company.html .next/server/route-cache/APP_PAGE/*/\\$/company.rsc .next/server/route-cache/APP_PAGE/*/\\$/company.segments .next/server/route-cache/APP_PAGE/*/\\$/company.meta", { stdio: "ignore", shell: "/bin/bash" }); execSync("bash scripts/test/restart-app.sh", { stdio: "ignore" }); execSync(`curl -s -o /dev/null ${BASE}/company; sleep 2; curl -s -o /dev/null ${BASE}/company`, { stdio: "ignore" }); }; // warm the route so the first measured visit is not a cold render
const id = (k) => sql(`select id from media_assets where id like 'fixture-${k}-%' limit 1`);
const [A, B] = [id("s1"), id("s2")];
const setPublished = (o) => sql(`update content_published set data = data || '${JSON.stringify(o)}'::jsonb where type='company_section' and slug='story'`);
const setDraft = (o) => sql(`update content_items set draft = draft || '${JSON.stringify(o)}'::jsonb where type='company_section' and slug='story'`);

async function look(b, label) {
  const out = {};
  for (const w of [1440, 390]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
    const bad = []; p.on("response", (r) => { if (r.status() >= 400 && /storage|media|\.webp|\.avif|\.jpg|\.png/.test(r.url())) bad.push(r.status() + " " + r.url().slice(-50)); });
    await p.goto(BASE + "/company", { waitUntil: "load" }); await p.locator(".co-tale").scrollIntoViewIfNeeded(); await p.waitForTimeout(900);
    const r = await p.evaluate(() => {
      const t = document.querySelector(".co-tale"), ph = document.querySelector(".co-photo"), img = ph?.querySelector("img");
      const tr = t.getBoundingClientRect(), txt = t.querySelector("p")?.getBoundingClientRect();
      return { has: !!ph, flag: t.hasAttribute("data-photo"), img: img ? { src: img.currentSrc.split("/").slice(-2).join("/"), ok: img.complete && img.naturalWidth > 0, alt: img.alt } : null, textW: txt ? Math.round(txt.width) : 0, taleW: Math.round(tr.width), broken: [...document.querySelectorAll(".co-tale img")].filter((i) => i.complete && i.naturalWidth === 0).length, sideways: document.scrollingElement.scrollWidth > innerWidth + 1, milestones: document.querySelectorAll(".co-tl li").length };
    });
    out[w] = { ...r, bad }; await ctx.close();
  }
  return out;
}

(async () => {
  const b = await chromium.launch();
  // 1. no photo at all: the section collapses to the text column
  setPublished({ photo: "" }); setDraft({ photo: "" }); restart();
  let r = await look(b, "none");
  for (const w of [1440, 390]) { ok(!r[w].has && !r[w].flag && r[w].broken === 0 && !r[w].sideways, `${w}: no photo set -> no figure, no broken image, no sideways scroll`, JSON.stringify(r[w])); ok(r[w].milestones >= 2, `${w}: milestones from the CMS still show (${r[w].milestones})`); }
  const base = { 1440: r[1440].textW, 390: r[390].textW };
  // 2. draft only: the editor has chosen a photo but not published
  setDraft({ photo: A }); restart(); r = await look(b, "draft");
  for (const w of [1440, 390]) ok(!r[w].has, `${w}: a photo that is only in the draft is not on the public page`);
  // 3. publish
  setPublished({ photo: A }); restart(); r = await look(b, "published");
  for (const w of [1440, 390]) ok(r[w].has && r[w].flag && r[w].img && r[w].img.ok && !r[w].sideways, `${w}: published photo shows and loads`, JSON.stringify(r[w].img));
  ok(r[1440].textW < base[1440] - 40, `1440: with a photo the text column is narrower than the full-width one (${r[1440].textW} < ${base[1440]})`);
  const srcA = r[1440].img?.src;
  // 4. replacement
  setPublished({ photo: B }); setDraft({ photo: B }); restart(); r = await look(b, "replaced");
  for (const w of [1440, 390]) ok(r[w].has && r[w].img?.ok && r[w].img.src !== srcA, `${w}: replacing the photo shows the new one (${r[w].img?.src})`);
  // 5. private: the media record is no longer public
  sql(`update media_assets set visibility='private' where id='${B}'`); restart(); r = await look(b, "private");
  for (const w of [1440, 390]) ok(!r[w].has && r[w].broken === 0 && !r[w].sideways && Math.abs(r[w].textW - base[w]) < 5, `${w}: a private photo falls back to the full-width text, no broken image`, JSON.stringify(r[w]));
  // 6. unpublished media
  sql(`update media_assets set visibility='public', published=false where id='${B}'`); restart(); r = await look(b, "unpublished");
  for (const w of [1440, 390]) ok(!r[w].has && r[w].broken === 0, `${w}: unpublished media falls back cleanly`, JSON.stringify(r[w]));
  // 7. the id points at nothing
  sql(`update media_assets set published=true, visibility='public' where id='${B}'`); setPublished({ photo: "fixture-does-not-exist" }); restart(); r = await look(b, "missing");
  for (const w of [1440, 390]) ok(!r[w].has && r[w].broken === 0 && !r[w].sideways, `${w}: a photo id that no longer exists falls back cleanly`, JSON.stringify(r[w]));
  // restore the fixture state used by the other suites
  setPublished({ photo: A }); setDraft({ photo: A }); restart();
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log(failures.map((f) => " - " + f).join("\n")); process.exit(1); }
})();
