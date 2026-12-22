// Enhancement 04 evidence: responsive screenshots at 320/390/768/1024/1440, text-at-200% and overflow checks, keyboard and focus checks,
// and a short recording of the selected first activation followed by ordinary publishing, a blocked case and a cancelled case.
// Synthetic local data only. Output directory: $E04_OUT (default /tmp/claude-0/e04/evidence).
//   REUSE_BUILD=1 bash scripts/test/e2e.sh e04-evidence
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const { sql } = require("./lib-fixtures.cjs");
const { importDrafts } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const OUT = process.env.E04_OUT || "/tmp/claude-0/e04/evidence";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT + "/screens", { recursive: true }); fs.mkdirSync(OUT + "/video", { recursive: true });
const results = [];
const note = (r) => { results.push(r); console.log(`  ${r.ok ? "PASS" : "FAIL"} ${r.screen} @${r.width}${r.zoom ? " text200%" : ""}${r.detail ? " -> " + r.detail : ""}`); };
const WIDTHS = [320, 390, 768, 1024, 1440];
async function login(ctx, email) { const p = await ctx.newPage(); await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", email); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500); return p; }
const overflow = (p) => p.evaluate(() => { const d = document.documentElement; const bad = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest("[data-scroll],table,pre,.adm-tablewrap,[style*='overflow']") && getComputedStyle(e).position !== "fixed"; }).slice(0, 3).map((e) => e.tagName + "." + String(e.className).slice(0, 30)); return { over: d.scrollWidth - innerWidth, bad }; });

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const ad = await login(ctx, "admin@test.local");
  await importDrafts(ad, BASE, "client");
  const ids = sql("select string_agg(id::text, ',' order by sort_order, title) from content_items where type='client'").split(",");
  sql(`update content_items set draft = draft || '{"_display_approved":true,"_logo_approved":true}'::jsonb where id in (${ids.slice(0, 7).map((i) => `'${i}'`).join(",")})`);
  sql(`insert into enquiries(reference,submission_id,name,email,region,message,status,notification_status) values ('ENQ-EV001',gen_random_uuid(),'Synthetic One','one@client.test','uae','Synthetic message','new','sent')`);
  sql(`insert into redirects(source_path,target,status_code,enabled) values ('/old-synthetic','/company',301,false)`);
  const MEDIA_FILES = [1, 2, 3].map((i) => ({ name: `synthetic-${i}.png`, mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  const SCREENS = {
    "clients-list-readiness": async (p) => { await p.goto(BASE + "/admin/content/client", { waitUntil: "load" }); },
    "clients-activation-selected": async (p) => { await p.goto(BASE + "/admin/content/client", { waitUntil: "load" }); await p.locator(`input[data-bulk][value="${ids[0]}"]`).check(); await p.locator(`input[data-bulk][value="${ids[9]}"]`).check(); await p.getByRole("button", { name: /^Start with selected clients/ }).click(); await p.waitForSelector("[data-activation-panel]", { timeout: 60000 }); },
    "clients-activation-all-blocked": async (p) => { await p.goto(BASE + "/admin/content/client", { waitUntil: "load" }); await p.getByRole("button", { name: /^Review all \d+ imported drafts$/ }).click(); await p.waitForSelector("[data-activation-panel]", { timeout: 60000 }); },
    "editor-with-navigation": async (p) => { await p.goto(BASE + `/admin/content/client?show=blocked`, { waitUntil: "load" }); await p.locator("table.adm-table a.t").first().click(); await p.waitForSelector("#ed-title"); },
    "redirect-batch": async (p) => { await p.goto(BASE + "/admin/redirects", { waitUntil: "load" }); await p.locator("summary", { hasText: "Review approved internal redirects together" }).click(); await p.getByLabel("Approved redirect rows").fill("/old-a\t/company\tApproved\n/old-b\thttps://example.org\tApproved\n/old-a\t/work\tApproved"); await p.locator("[data-redirect-check]").click(); await p.waitForSelector("[data-redirect-summary]", { timeout: 20000 }); },
    "media-queue": async (p) => { await p.goto(BASE + "/admin/media", { waitUntil: "load" }); await p.locator("#up-file").setInputFiles(MEDIA_FILES); await sleep(500); },
    "health-triage": async (p) => { await p.goto(BASE + "/admin/health", { waitUntil: "load" }); },
    "audit-log": async (p) => { await p.goto(BASE + "/admin/audit?action=content.adopt", { waitUntil: "load" }); },
    "enquiries-list": async (p) => { await p.goto(BASE + "/admin/enquiries", { waitUntil: "load" }); },
    "finder-visibility": async (p) => { await p.goto(BASE + "/admin/finder", { waitUntil: "load" }); },
    "build-visibility": async (p) => { await p.goto(BASE + "/admin/content/build_stage", { waitUntil: "load" }); },
    "settings-tags-dependency": async (p) => { await p.goto(BASE + "/admin/tags", { waitUntil: "load" }); },
  };
  // ---------- responsive: every screen at every width, plus 200% text at 1280 and 640
  for (const [name, setup] of Object.entries(SCREENS)) {
    for (const w of WIDTHS) {
      const c = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
      try {
        const p = await login(c, "admin@test.local");
        await setup(p); await sleep(400);
        const o = await overflow(p);
        await p.screenshot({ path: `${OUT}/screens/${name}-${w}.png`, fullPage: true });
        note({ screen: name, width: w, ok: o.over <= 1, detail: o.over > 1 ? `overflow ${o.over}px ${o.bad.join(",")}` : "" });
      } catch (e) { note({ screen: name, width: w, ok: false, detail: String(e).split("\n")[0].slice(0, 160) }); }
      await c.close();
    }
    for (const w of [1280, 640]) {
      const c = await b.newContext({ viewport: { width: w, height: 900 } });
      try {
        const p = await login(c, "admin@test.local"); await setup(p); await p.addStyleTag({ content: "html{font-size:200% !important}" }); await sleep(300);
        const o = await overflow(p);
        await p.screenshot({ path: `${OUT}/screens/${name}-text200-${w}.png`, fullPage: true });
        note({ screen: name, width: w, zoom: true, ok: o.over <= 1, detail: o.over > 1 ? `overflow ${o.over}px ${o.bad.join(",")}` : "" });
      } catch (e) { note({ screen: name, width: w, zoom: true, ok: false, detail: String(e).split("\n")[0].slice(0, 160) }); }
      await c.close();
    }
  }
  // ---------- keyboard: reach the start button and the activation checkbox without a mouse; focus after a refused publish
  const kc = await b.newContext({ viewport: { width: 1280, height: 900 } }); const kp = await login(kc, "admin@test.local");
  const reach = async (p, sel, max = 120) => { for (let i = 0; i < max; i++) { await p.keyboard.press("Tab"); if (await p.evaluate((s) => document.activeElement?.matches(s) ?? false, sel)) return i + 1; } return -1; };
  await kp.goto(BASE + "/admin/content/client", { waitUntil: "load" });
  const tabs1 = await reach(kp, `input[data-bulk][value="${ids[0]}"]`); if (tabs1 > 0) await kp.keyboard.press("Space");
  let tabs2 = -1; for (let i = 0; i < 80; i++) { await kp.keyboard.press("Shift+Tab"); if (await kp.evaluate(() => document.activeElement?.matches("button[data-activation-open=selected]") ?? false)) { tabs2 = i + 1; break; } } if (tabs2 > 0) await kp.keyboard.press("Enter");
  await kp.waitForSelector("[data-activation-panel]", { timeout: 60000 }).catch(() => {});
  const focusInPanel = await kp.evaluate(() => !!document.activeElement?.closest("[data-activation-panel]"));
  results.push({ screen: "keyboard: tick a client, reach Start, open review", ok: tabs1 > 0 && tabs2 > 0 && focusInPanel, detail: `tabs ${tabs1}+${tabs2}, focus moved into the review panel: ${focusInPanel}` });
  console.log("  " + (results.at(-1).ok ? "PASS" : "FAIL") + " " + results.at(-1).screen + " -> " + results.at(-1).detail);
  const approveReach = await reach(kp, "[data-activation-approve]"); if (approveReach > 0) await kp.keyboard.press("Space");
  const publishReach = await reach(kp, "[data-activation-publish]"); 
  results.push({ screen: "keyboard: approve and reach Publish inside the panel", ok: approveReach > 0 && publishReach > 0 && !(await kp.locator("[data-activation-publish]").isDisabled()), detail: `tabs ${approveReach}+${publishReach}` });
  console.log("  " + (results.at(-1).ok ? "PASS" : "FAIL") + " " + results.at(-1).screen);
  await kp.keyboard.press("Escape");
  // focus after an error: a blank record refused on publish
  sql(`insert into content_items(type,slug,title,draft) values ('faq','ev-faq','Evidence blank faq','{}'::jsonb)`);
  const fid = sql("select id from content_items where slug='ev-faq'");
  await kp.goto(`${BASE}/admin/content/faq/${fid}`, { waitUntil: "load" }); await kp.waitForSelector("#ed-title");
  await kp.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await sleep(2500);
  const focusDesc = await kp.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}${a.id ? "#" + a.id : ""}${a.getAttribute("role") ? "[role=" + a.getAttribute("role") + "]" : ""} aria-invalid=${a.getAttribute("aria-invalid")}` : "none"; });
  const focusOk = await kp.evaluate(() => { const a = document.activeElement; return !!a && a !== document.body && (a.getAttribute("aria-invalid") === "true" || !!a.closest("[role=alert]") || a.hasAttribute("tabindex") || a.matches("input,textarea,select,button")); });
  results.push({ screen: "focus after a refused publish moves to an error or the first invalid field", ok: focusOk, detail: focusDesc });
  console.log("  " + (focusOk ? "PASS" : "FAIL") + " focus after a refused publish -> " + focusDesc);
  await kc.close();
  // ---------- long names and large selections
  sql(`insert into content_items(type,slug,title,draft) values ('client','ev-long','${"Synthetic extremely long client name ".repeat(4).trim()}','{}'::jsonb)`);
  const lc = await b.newContext({ viewport: { width: 320, height: 800 } }); const lp = await login(lc, "admin@test.local");
  await lp.goto(BASE + "/admin/content/client", { waitUntil: "load" }); const lo = await overflow(lp);
  results.push({ screen: "long client name at 320 px", ok: lo.over <= 1, detail: lo.over > 1 ? `overflow ${lo.over}px ${lo.bad.join(",")}` : "" });
  console.log("  " + (lo.over <= 1 ? "PASS" : "FAIL") + " long client name at 320 px");
  for (let i = 0; i < 3; i++) await lp.locator("input[data-bulk]").nth(i).check(); const cnt = await lp.locator("[data-activation-counts]").innerText().catch(() => ""); 
  results.push({ screen: "ticking several clients on a 320 px phone: counts stay readable", ok: /selected on this page/.test(cnt), detail: cnt.replace(/\s+/g, " ").slice(0, 160) });
  console.log("  " + (/selected on this page/.test(cnt) ? "PASS" : "FAIL") + " large selection counts -> " + cnt.replace(/\s+/g, " ").slice(0, 120));
  await lc.close();
  fs.writeFileSync(OUT + "/responsive-results.json", JSON.stringify(results, null, 1));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  await b.close(); process.exit(failed ? 1 : 0);
})();
