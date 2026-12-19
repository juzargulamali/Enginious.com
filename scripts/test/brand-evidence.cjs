// Before/after screenshots for the brand alignment review (local stand-in, FIXTURE content): unchanged main on :3301 left, this branch on :3300 right.
//   OUT=dir node scripts/test/brand-evidence.cjs     (run seed-rich.cjs and responsive-setup.cjs first)
const { chromium } = require("playwright"); const sharp = require("sharp"); const fs = require("fs");
const B = process.env.BEFORE || "http://localhost:3301", A = process.env.AFTER || "http://localhost:3300", OUT = process.env.OUT || "/tmp/brand-evidence";
fs.mkdirSync(OUT, { recursive: true });
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
// target = { n: file prefix, title, route, sel (scroll to + clip this element, else the viewport), clip: "header"|"footer"|null, act: async(page) }
const T = [
  { n: "01-homepage-hero", title: "1 Homepage hero", route: "/" },
  { n: "02-header-navigation", title: "2 Header and navigation", route: "/", clip: "header" },
  { n: "03-capabilities", title: "3 Capabilities", route: "/", sel: "#capabilities" },
  { n: "04-technology-showroom", title: "4 Technology showroom", route: "/", sel: "#technology" },
  { n: "05a-technology-listing", title: "5 Technology listing", route: "/technologies" },
  { n: "05b-technology-detail", title: "5 Technology detail", route: "/technologies/tri-helix" },
  { n: "06a-work-listing", title: "6 Work listing", route: "/work" },
  { n: "06b-case-study", title: "6 Case study", route: "/work/gitex" },
  { n: "07-global-presence-map", title: "7 Global presence map", route: "/", sel: "#global" },
  { n: "08-client-showcase", title: "8 Client showcase", route: "/", sel: "#clients" },
  { n: "09-company-process", title: "9 Company process", route: "/company", sel: ".co-steps, [class*=co-step]" },
  { n: "10-leadership-team", title: "10 Leadership and team", route: "/", sel: "#people" },
  { n: "11a-region-uae", title: "11 Regional page: UAE", route: "/uae" },
  { n: "11b-region-europe", title: "11 Regional page: Europe (Poznań)", route: "/europe" },
  { n: "12-contact-enquiry", title: "12 Contact and enquiry form", route: "/contact", sel: "form" },
  { n: "13a-project-brief-dropdown", title: "13 Project Brief dropdown", route: "/technologies", clip: "header", act: async (p) => { await p.locator(".bm-btn").first().click(); await p.waitForTimeout(500); } },
  { n: "13b-project-brief-page", title: "13 Project Brief page", route: "/project-brief" },
  { n: "14-footer", title: "14 Footer", route: "/", clip: "footer" },
  { n: "15-mobile-navigation", title: "15 Mobile navigation (menu open)", route: "/", act: async (p) => { await p.locator(".menu-btn").click(); await p.waitForTimeout(500); }, mobileOnly: true },
  { n: "16-cms-editor", title: "16 CMS editor (client record, fixture)", route: "/admin/content/client", admin: true },
  { n: "17-enlarged-text-200", title: "Enlarged text 200%: home", route: "/", text: 200 },
  { n: "18-enlarged-text-150-contact", title: "Enlarged text 150%: contact", route: "/contact", text: 150 },
];
const VIEWS = [["desktop", 1440, 900, 1], ["mobile", 390, 844, 2]];
(async () => {
  const b = await chromium.launch(); const rows = [];
  for (const [vn, w, h, dpr] of VIEWS) for (const t of T) {
    if (t.mobileOnly && vn !== "mobile") continue;
    const shots = [];
    for (const base of [B, A]) {
      const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, reducedMotion: "reduce" }); const p = await c.newPage();
      if (t.text) await p.addInitScript((z) => { const put = () => { const s = document.createElement("style"); s.textContent = `html{font-size:${z}% !important}`; document.head.appendChild(s); }; document.head ? put() : document.addEventListener("DOMContentLoaded", put); }, t.text);
      try {
        if (t.admin) { await p.goto(base + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type=submit]'); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {}); }
        await p.goto(base + t.route, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(1200);
        if (t.admin) { const a = p.locator("table.adm-table a.t, table a").first(); if (await a.count()) { await a.click(); await p.waitForTimeout(1200); } }
        if (t.act) await t.act(p);
        let buf;
        if (t.clip === "header") buf = await p.screenshot({ clip: { x: 0, y: 0, width: w, height: t.act ? Math.min(h, 420) : 90 } });
        else if (t.clip === "footer") { await p.evaluate(() => document.querySelector(".site-footer").scrollIntoView()); await p.waitForTimeout(600); const el = await p.locator(".site-footer").boundingBox(); buf = await p.screenshot({ clip: { x: 0, y: Math.max(0, el.y), width: w, height: Math.min(el.height, 1400) } }); }
        else if (t.sel) { const el = p.locator(t.sel).first(); await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(900); const bb = await el.boundingBox(); const sy = await p.evaluate(() => scrollY); buf = bb ? await p.screenshot({ fullPage: true, clip: { x: 0, y: Math.max(0, bb.y + sy), width: w, height: Math.min(bb.height, 1500) } }) : await p.screenshot(); }
        else buf = await p.screenshot();
        shots.push(buf);
      } catch (e) { shots.push(await sharp({ create: { width: w * dpr, height: 100, channels: 4, background: "#400" } }).png().toBuffer()); console.log("  ! " + t.n, vn, String(e.message).split("\n")[0]); }
      await c.close();
    }
    const [lm, rm] = await Promise.all(shots.map((s) => sharp(s).metadata())); const H = Math.max(lm.height, rm.height) + 80, W = lm.width + rm.width + 30;
    const label = (txt, x) => ({ input: Buffer.from(`<svg width="${W}" height="70" xmlns="http://www.w3.org/2000/svg"><text x="${x}" y="46" font-family="Arial" font-size="${Math.round(24 * dpr)}" fill="#fff">${esc(txt)}</text></svg>`), top: 0, left: 0 });
    const out = `${OUT}/${t.n}-${vn}.png`;
    await sharp({ create: { width: W, height: H, channels: 4, background: "#333" } }).composite([label(`BEFORE (unchanged main)        ${t.title} - ${vn}${t.text ? ` - ${t.text}% text` : ""}        AFTER (branch)`, 10), { input: shots[0], left: 0, top: 80 }, { input: shots[1], left: lm.width + 30, top: 80 }]).png().toFile(out);
    rows.push(out.split("/").pop());
  }
  fs.writeFileSync(`${OUT}/index.txt`, rows.join("\n") + "\n"); console.log(rows.length + " comparison images in " + OUT); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
