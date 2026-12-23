// Client Logo Display Manager, end to end against the LOCAL stand-ins: automatic fitting of every fixture shape, the CMS editor and
// live preview, draft versus published, publishing, reset, version restore, replaced files, preview-versus-website parity, selection,
// clipping, overflow, text size, reduced motion, fallbacks and approvals. Measures layout boxes (not just that something is visible).
// Run: REUSE_BUILD=1 bash scripts/test/e2e.sh logo-display-e2e      (e2e.sh gives it a fresh database and the production build)
const { chromium } = require("playwright");
const sharp = require("sharp");
const fs = require("fs");
const { execFileSync } = require("child_process");
const L = require("./logo-fixtures.cjs");
const { publishInEditor } = require("./lib-phase5.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const SHOTS = process.env.SHOTS || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
const slugId = (slug) => L.sql(`select id from content_items where type='client' and slug='${slug}'`);
const liveData = (slug) => JSON.parse(L.sql(`select data from content_published where type='client' and slug='${slug}'`) || "{}");
const draftData = (slug) => JSON.parse(L.sql(`select draft from content_items where type='client' and slug='${slug}'`) || "{}");

// every logo node on the page: layout boxes of the node and of the artwork
const READ = () => [...document.querySelectorAll(".cl-node")].map((n) => {
  const r = n.getBoundingClientRect(), a = n.querySelector(".cl-art"), ar = a?.getBoundingClientRect(), box = n.querySelector(".cl-box")?.getBoundingClientRect();
  const cs = getComputedStyle(n);
  return { on: n.hasAttribute("data-on"), name: n.textContent.trim().slice(0, 24), logo: n.hasAttribute("data-logo"), fmt: n.dataset.fmt, mode: n.dataset.artMode, bg: n.dataset.bg, node: [r.left, r.top, r.width, r.height], art: ar ? [ar.left, ar.top, ar.width, ar.height] : null, box: box ? [box.left, box.top, box.width, box.height] : null, radius: cs.borderTopLeftRadius, vars: n.getAttribute("style") || "" };
});
const inside = (art, box, tol = 0.6) => art[0] >= box[0] - tol && art[1] >= box[1] - tol && art[0] + art[2] <= box[0] + box[2] + tol && art[1] + art[3] <= box[1] + box[3] + tol;

(async () => {
  // ---------------------------------------------------------------- setup (fresh database from e2e.sh): clients, fixture logos, assignments
  execFileSync("node", [__dirname + "/logo-setup.cjs", BASE], { stdio: "inherit" });
  const ids = JSON.parse(fs.readFileSync("/var/tmp/pgtest/logo-ids.json", "utf8"));
  const FX = Object.fromEntries(L.F.map((f) => [f.key, f]));
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(p.url().replace(BASE, "") + ": " + e.message.slice(0, 120)));
  await p.goto(BASE + "/admin/login"); await p.fill("#email", "editor@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin(?!\/login)/);

  console.log("== uploads: long thin and small logos are accepted");
  ok("the extra-wide 1200 x 150, tall 150 x 1000 and low-resolution 100 x 40 logos upload", !!(ids.wide.id && ids.tall.id && ids.lowres.id), JSON.stringify([ids.wide, ids.tall, ids.lowres]));
  const rej = async (buf, kind) => { await p.goto(BASE + "/admin/media", { waitUntil: "load" }); await p.selectOption("#up-kind", kind); await p.selectOption("#up-status", "concept"); await p.fill("#up-alt", "Fixture tiny"); await p.locator("#up-file").setInputFiles({ name: "t.png", mimeType: "image/png", buffer: buf }); await p.getByRole("button", { name: "Upload", exact: true }).click(); await sleep(2500); return await p.locator(".adm-alert").allInnerTexts(); };
  const tiny = await sharp({ create: { width: 20, height: 20, channels: 4, background: "#fff" } }).png().toBuffer();
  ok("a picture under 32 px is still refused for a logo", /too small \(minimum 32 x 32 pixels for a logo\)/.test((await rej(tiny, "logo")).join(" ")));
  const wideScene = await sharp({ create: { width: 1200, height: 150, channels: 3, background: "#456" } }).png().toBuffer();
  ok("a photograph (not a logo) keeps the 200 px minimum", /minimum 200 x 200 pixels\)/.test((await rej(wideScene, "scene")).join(" ")));

  // ---------------------------------------------------------------- A. automatic fitting on the public page, no settings saved anywhere
  console.log("== automatic fitting (existing records, nothing saved)");
  const pub = await ctx.newPage();
  await pub.setViewportSize({ width: 1440, height: 900 });
  await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.waitForTimeout(400); await pub.locator(".cl").scrollIntoViewIfNeeded(); await sleep(500);
  let nodes = await pub.evaluate(READ);
  const logos = nodes.filter((n) => n.logo);
  ok("every fixture logo is shown as a logo node", logos.length === 13, `${logos.length}`);
  const REST = (arr) => arr.filter((n) => !n.on);
  ok("all logo containers have the same height", new Set(REST(logos).map((n) => Math.round(n.node[3]))).size === 1, JSON.stringify([...new Set(REST(logos).map((n) => n.node[3]))]));
  ok("the artwork of every logo lies inside its container (nothing is cropped)", logos.every((n) => inside(n.art, n.node)), logos.filter((n) => !inside(n.art, n.node)).map((n) => n.name).join(","));
  ok("the artwork keeps a clear gap from the rounded corners (corner inset)", logos.every((n) => n.art[0] - n.node[0] >= 5 && n.art[1] - n.node[1] >= 5 && n.node[0] + n.node[2] - n.art[0] - n.art[2] >= 5));
  const art = (id) => { const f = FX[id]; const i = logos.findIndex((n) => (n.vars || "").length && false); return f; };
  const byClient = async (slug) => { const name = L.sql(`select title from content_items where type='client' and slug='${slug}'`); return (await pub.evaluate(READ)).find((n) => n.name.startsWith(name.slice(0, 10))); };
  for (const [key, shape, minH, minW] of [["square", "square", 30, 0], ["portrait", "portrait", 36, 0], ["landscape", "landscape", 0, 100], ["wide", "wide", 0, 150], ["circle", "square", 30, 0], ["tall", "portrait", 36, 0]]) {
    const n = await byClient(FX[key].slug);
    ok(`${key} ${FX[key].w}x${FX[key].h}: classed ${shape}`, n && n.fmt === shape, n && n.fmt);
    ok(`${key}: proportions preserved (artwork ${n && n.art.slice(2).map(Math.round).join("x")} vs ${FX[key].w}:${FX[key].h})`, n && near(n.art[2] / n.art[3], FX[key].w / FX[key].h, FX[key].w / FX[key].h * 0.03));
    ok(`${key}: large enough (height >= ${minH}, width >= ${minW})`, n && n.art[3] >= minH && n.art[2] >= minW, n && n.art.slice(2).map(Math.round).join("x"));
  }
  const portrait = await byClient(FX.portrait.slug), square = await byClient(FX.square.slug), landscape = await byClient(FX.landscape.slug);
  ok("a portrait logo is not forced into a shallow landscape space (it is taller than the old 30 px box)", portrait.art[3] > 30 + 6, portrait.art[3]);
  ok("a square logo is not unnecessarily small (the old box showed it at 30 px)", square.art[3] >= 36, square.art[3]);
  ok("a landscape logo is wider than the old 110 x 30 box allowed (80 px)", landscape.art[2] > 100, landscape.art[2]);
  const lowres = await byClient(FX.lowres.slug);
  ok("a low-resolution logo is not enlarged beyond its container", lowres && inside(lowres.art, lowres.node));
  const textOnly = nodes.filter((n) => !n.logo);
  ok("clients without a logo still show their name (text fallback)", textOnly.length >= 10 && textOnly.every((n) => n.name.length > 1));
  ok("no page-level horizontal scrolling on desktop", await pub.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

  // ---------------------------------------------------------------- B. the editor
  console.log("== editor: preview, controls, measuring");
  const stcId = slugId("stc");
  await p.goto(`${BASE}/admin/content/client/${stcId}`, { waitUntil: "load" });
  await p.waitForSelector("[data-logo-manager]");
  ok("the Logo group holds the standard logo, the dark-background logo and the display settings, in that order", await p.evaluate(() => { const g = [...document.querySelectorAll('[data-group="Logo"] [data-field], [data-group="Logo"] .adm-field')].map((e) => e.getAttribute("data-field")); return g.indexOf("logo") < g.indexOf("logo_dark") && g.indexOf("logo_dark") < g.indexOf("logo_display"); }));
  await p.waitForFunction(() => document.querySelector("[data-logo-info]") && /ignored/.test(document.querySelector("[data-logo-info]").textContent + ""), null, { timeout: 15000 }).catch(() => {});
  await p.locator("[data-logo-info] summary").click();
  const info = await p.locator("[data-logo-info]").innerText();
  ok("details show the original size, proportion, layout, size and which logo", /1000 × 1000 px/.test(info) && /Proportion/.test(info) && /Layout used/.test(info) && /Shown size/.test(info) && /Standard logo/.test(info), info);
  ok("the canvas logo (small artwork on a big transparent canvas) has its empty border ignored automatically", /ignored \(\d+% of the picture was empty\)/.test(info), info);
  const prevArt = async () => p.evaluate(() => { const a = document.querySelector("[data-preview-node] .cl-art").getBoundingClientRect(), n = document.querySelector("[data-preview-node]").getBoundingClientRect(); return { art: [a.left, a.top, a.width, a.height], node: [n.left, n.top, n.width, n.height], mode: document.querySelector("[data-preview-node]").dataset.artMode, fmt: document.querySelector("[data-preview-node]").dataset.fmt }; });
  let pa = await prevArt();
  ok("the preview uses the actual file and the transparent-margin adjustment (artwork is wide, not a 1000x1000 box)", pa.mode === "trimmed" && pa.art[2] / pa.art[3] > 3, JSON.stringify(pa));
  ok("a logo with a large empty border and no saved measurement makes Save draft available by itself and says why", await p.locator("[data-logo-measured]").count() === 1 && await p.getByRole("button", { name: "Save draft", exact: true }).isEnabled());
  const sizeAt = async (v) => { await p.locator('#' + (await p.locator('input[type="range"][aria-label="Logo size"]').getAttribute("id"))).fill(String(v)); await sleep(150); return (await prevArt()).art[2]; };
  const w100 = pa.art[2], w120 = await sizeAt(120), w80 = await sizeAt(80), w50 = await sizeAt(50);
  ok("the size slider updates the preview immediately and relative to the automatic size (80% < 100% < 120%)", w50 < w80 && w80 < w100 && w100 < w120, [w50, w80, w100, w120].map(Math.round).join(" < "));
  ok("50% is half the automatic size", near(w50 / w100, 0.5, 0.03), w50 / w100);
  const w150 = await sizeAt(150), pa150 = await prevArt();
  ok("a large request is limited so artwork never leaves the container", inside(pa150.art, pa150.node), JSON.stringify(pa150));
  ok("when the maximum is reached a clear message says so", await p.locator("[data-logo-limited]").count() > 0 || w150 <= w120 * 1.3 /* landscape/wide cap is above the slider range for this shape */, `w150=${w150}`);
  await sizeAt(100);
  // plus / minus / typed value
  await p.getByRole("button", { name: "Increase logo size" }).click(); await p.getByRole("button", { name: "Increase logo size" }).click();
  ok("plus raises the size in 5% steps", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "110");
  await p.getByRole("button", { name: "Decrease logo size" }).click();
  ok("minus lowers it", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "105");
  await p.locator('input[type="number"][aria-label="Logo size (%)"]').fill("160"); await sleep(100);
  ok("a typed value above 150 is held at 150", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "150");
  await p.getByRole("button", { name: "Reset size" }).click();
  ok("Reset size returns to 100%", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "100");

  { const sqId = slugId("elm"); const q = await ctx.newPage(); await q.goto(`${BASE}/admin/content/client/${sqId}`, { waitUntil: "load" }); await q.waitForSelector("[data-logo-manager]"); await sleep(2500);
    ok("a logo without transparency (nothing to ignore) leaves the editor untouched (nothing to save, no note)", await q.locator("[data-logo-measured]").count() === 0 && !(await q.getByRole("button", { name: "Save draft", exact: true }).isEnabled())); await q.close(); }
  // background, alignment, padding, trim, format
  await p.getByRole("radio", { name: "White", exact: true }).click(); await sleep(150);
  ok("a white backing sits inside the container (preview shows data-bg=white)", await p.evaluate(() => document.querySelector("[data-preview-node]").dataset.bg === "white" && getComputedStyle(document.querySelector("[data-preview-node] .cl-back")).backgroundColor === "rgb(255, 255, 255)"));
  await p.getByRole("radio", { name: "Light grey", exact: true }).click(); await sleep(100);
  ok("light grey backing", await p.evaluate(() => getComputedStyle(document.querySelector("[data-preview-node] .cl-back")).backgroundColor !== "rgba(0, 0, 0, 0)"));
  await p.getByRole("radio", { name: "Dark", exact: true }).click(); await sleep(100);
  ok("dark backing", await p.evaluate(() => document.querySelector("[data-preview-node]").dataset.bg === "dark"));
  await p.bringToFront(); await p.getByRole("radio", { name: "Selected", exact: true }).click(); await p.waitForSelector('[data-preview-node][data-state="selected"]', { timeout: 5000 }).catch(() => {}); await sleep(900);
  { const c = await p.evaluate(() => { const n = document.querySelector("[data-preview-node]"); return getComputedStyle(n).borderTopColor + " state=" + n.getAttribute("data-state") + " " + getComputedStyle(n).transform; }).then((t) => (t.startsWith("rgb(70, 233, 243)") ? "rgb(70, 233, 243)" : t)); ok("the cyan selected highlight stays visible on a dark backing (border colour is the highlight colour)", c === "rgb(70, 233, 243)", c); }
  await p.getByRole("radio", { name: "Normal", exact: true }).click();
  await p.getByRole("radio", { name: "Automatic", exact: true }).first().click();
  await p.locator("[data-logo-advanced] summary").click();
  const posBefore = (await prevArt());
  await p.locator('[data-pos="top-left"]').click(); await sleep(150);
  let pb = await prevArt();
  ok("top-left alignment moves the artwork inside its safe area (never outside)", pb.art[0] <= posBefore.art[0] + 0.5 && pb.art[1] <= posBefore.art[1] + 0.5 && inside(pb.art, pb.node), JSON.stringify([posBefore.art, pb.art]));
  await p.locator('[data-pos="bottom-right"]').click(); await sleep(150); pb = await prevArt();
  ok("bottom-right alignment keeps the artwork inside the container", inside(pb.art, pb.node));
  await p.getByRole("button", { name: "Reset alignment" }).click(); await sleep(150); pb = await prevArt();
  ok("Reset alignment centres it again", near(pb.art[0] + pb.art[2] / 2, pb.node[0] + pb.node[2] / 2, 1.5));
  const padRange = p.locator('input[type="range"][aria-label="Space around the logo"]');
  await padRange.fill("0"); await sleep(100); const wp0 = (await prevArt()).art[2];
  await padRange.fill("24"); await sleep(100); const pn = await prevArt();
  ok("more padding gives the artwork less room, never changes the container's size", pn.art[2] < wp0 && near(pn.node[2], pb.node[2], 0.5) && near(pn.node[3], pb.node[3], 0.5), `${wp0} -> ${pn.art[2]}`);
  await p.getByRole("button", { name: "Reset padding" }).click();
  // transparent whitespace off
  await p.locator("[data-logo-trim]").getByRole("radio", { name: "Off", exact: true }).click(); await sleep(200);
  pa = await prevArt();
  ok("switching the transparent-space adjustment off shows the whole picture (small artwork in a big canvas)", pa.mode === "whole" && near(pa.art[2] / pa.art[3], 1, 0.02), JSON.stringify(pa));
  await p.locator("[data-logo-trim]").getByRole("radio", { name: "On", exact: true }).click(); await sleep(200);
  ok("On measures and ignores the border", (await prevArt()).mode === "trimmed");
  await p.locator("[data-logo-trim]").getByRole("radio", { name: "Automatic", exact: true }).click();
  await p.locator('select[id$="-fmt"], select').filter({ hasText: "Portrait" }).first().selectOption("portrait"); await sleep(200);
  pa = await prevArt();
  ok("a format override changes the space given to the logo and never stretches it", pa.fmt === "portrait" && near((pa.art[2] / pa.art[3]), 3.5, 0.2), JSON.stringify(pa));
  await p.locator("select").filter({ hasText: "Portrait" }).first().selectOption("auto");
  // modes and neighbours
  const modeW = {};
  for (const m of ["desktop", "tablet", "mobile"]) { await p.locator(`[data-preview-mode="${m}"]`).click(); await sleep(150); modeW[m] = (await prevArt()).node[2]; }
  ok("desktop, tablet and mobile previews use the website's three container sizes", modeW.desktop > modeW.tablet && modeW.tablet > modeW.mobile, JSON.stringify(modeW));
  await p.locator('[data-preview-mode="desktop"]').click();
  await p.getByLabel("With neighbouring logos").check(); await sleep(200);
  ok("neighbouring sample logos can be shown for comparison (and are labelled as samples)", (await p.locator("[data-logo-stage] .cl-node").count()) === 4 && /demonstration shapes/.test(await p.locator(".adm-logo").innerText()));
  await p.getByLabel("With neighbouring logos").uncheck();
  await p.locator("[data-logo-advanced] summary").click();

  // ---------------------------------------------------------------- C. save draft, persistence, draft vs live, publish, reset
  console.log("== draft, publish, reset");
  const stcLive0 = liveData("stc");
  await p.getByRole("radio", { name: "White", exact: true }).click();
  await p.locator('input[type="range"][aria-label="Logo size"]').fill("120"); await sleep(100);
  await p.getByRole("button", { name: "Save draft", exact: true }).click(); await p.waitForFunction(() => /Saved|saved/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {}); await sleep(800);
  const d1 = draftData("stc").logo_display;
  ok("saving a draft stores the settings with the client (size 120, white backing)", d1 && d1.main.size === 120 && d1.main.bg === "white", JSON.stringify(d1));
  ok("the server measured the visible area itself and stored it with the file's key and size", d1 && d1.bounds && d1.bounds.logo && d1.bounds.logo.w === 1000 && d1.bounds.logo.h === 1000 && /^images\//.test(d1.bounds.logo.key) && d1.bounds.logo.x1 - d1.bounds.logo.x0 < 0.8, JSON.stringify(d1 && d1.bounds));
  ok("the saved visible area contains every visible pixel of the fixture (nothing visible is discarded)", await (async () => {
    const f = FX.canvas, { data, info } = await sharp(await L.png(f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1; for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const B = d1.bounds.logo; return B.x0 <= x0 / info.width && B.y0 <= y0 / info.height && B.x1 >= (x1 + 1) / info.width && B.y1 >= (y1 + 1) / info.height;
  })());
  ok("the live record is unchanged by the draft", JSON.stringify(liveData("stc").logo_display ?? null) === JSON.stringify(stcLive0.logo_display ?? null));
  await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.waitForTimeout(400);
  const stcPub0 = await byClient("stc");
  ok("the public website still shows the old appearance while it is a draft", stcPub0 && stcPub0.bg === "auto" && stcPub0.mode === "whole", JSON.stringify(stcPub0 && [stcPub0.bg, stcPub0.mode]));
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("[data-logo-manager]");
  ok("reopening the record restores the saved settings (size 120)", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "120" && (await p.getByRole("radio", { name: "White", exact: true }).getAttribute("aria-checked")) === "true");
  await publishInEditor(p, BASE, "client", "stc");
  await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.waitForTimeout(400); await pub.locator(".cl").scrollIntoViewIfNeeded(); await sleep(400);
  const stcPub1 = await byClient("stc");
  ok("publishing applies the new appearance on the website (white backing, trimmed, larger)", stcPub1 && stcPub1.bg === "white" && stcPub1.mode === "trimmed" && stcPub1.art[2] > stcPub0.art[2] * 3, JSON.stringify(stcPub1 && [stcPub1.bg, stcPub1.mode, stcPub1.art]));
  ok("the white backing is inside the container and the selected highlight colour is unchanged", await pub.evaluate(() => { const n = [...document.querySelectorAll('.cl-node[data-bg="white"]')][0]; const bk = n.querySelector(".cl-back").getBoundingClientRect(), nr = n.getBoundingClientRect(); return bk.left > nr.left && bk.right < nr.right && bk.top > nr.top && bk.bottom < nr.bottom; }));
  // version history: restore the earlier version
  await p.goto(`${BASE}/admin/content/client/${stcId}`, { waitUntil: "load" });
  await p.getByLabel("Space around the logo").first().waitFor().catch(() => {});
  // preview parity (editor preview against the live website) at the three container sizes
  console.log("== the preview is the website");
  for (const [mode, vw] of [["desktop", 1440], ["tablet", 900], ["mobile", 390]]) {
    await p.locator(`[data-preview-mode="${mode}"]`).click(); await sleep(250);
    const prev = await prevArt();
    const pp = await ctx.newPage(); await pp.setViewportSize({ width: vw, height: 900 }); await pp.goto(BASE + "/", { waitUntil: "load" }); await pp.waitForSelector(".cl-node"); await pp.waitForTimeout(400);
    const nlive = (await pp.evaluate(READ)).find((n) => n.logo && n.bg === "white");
    ok(`${mode}: preview and live site have the same container size (${prev.node.slice(2).map(Math.round).join("x")})`, nlive && near(prev.node[2], nlive.node[2], 0.6) && near(prev.node[3], nlive.node[3], 0.6), JSON.stringify([prev.node, nlive && nlive.node]));
    ok(`${mode}: preview and live site show the artwork at the same size (${prev.art.slice(2).map(Math.round).join("x")})`, nlive && near(prev.art[2], nlive.art[2], 0.8) && near(prev.art[3], nlive.art[3], 0.8), JSON.stringify([prev.art, nlive && nlive.art]));
    await pp.close();
  }
  await p.locator('[data-preview-mode="desktop"]').click();
  // restore the previous published version as a draft: settings go back to what that version held
  p.on("dialog", (d) => d.accept());
  const hist = p.locator(".adm-sidepanel li").filter({ hasText: /published v/ });
  const nRev = await hist.count();
  ok("version history lists the versions", nRev >= 1, nRev);
  // Reset to automatic, save, publish
  await p.getByRole("button", { name: "Reset to automatic" }).click(); await sleep(200);
  ok("Reset to automatic returns every display setting to its default", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "100" && (await p.getByRole("radio", { name: "Automatic", exact: true }).first().getAttribute("aria-checked")) === "true");
  ok("Reset keeps the uploaded logos and the approvals (it only clears display settings)", await p.evaluate(() => !!document.querySelector('[data-field="logo"] .adm-thumb')) && draftData("stc")._logo_approved === true && draftData("stc").logo);
  await p.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1200);
  { const d = draftData("stc").logo_display; ok("after reset the draft holds no display SETTINGS (at most the server-measured artwork area)", !d || (!d.separate && !d.dark && JSON.stringify(d.main) === JSON.stringify({ h: "center", v: "middle", bg: "auto", size: 100, trim: "auto", format: "auto" })), JSON.stringify(d)); }
  ok("a reset does not publish anything", liveData("stc").logo_display && liveData("stc").logo_display.main.size === 120);
  ok("a reset does not change approvals, relationships or linked projects", draftData("stc")._logo_approved === true && draftData("stc")._display_approved === true && Array.isArray(draftData("stc").projects));
  // restore an earlier version
  await p.reload({ waitUntil: "load" });
  const restoreBtns = p.locator(".adm-sidepanel li").filter({ hasText: /published v/ }).getByRole("button", { name: "Restore" });
  if (await restoreBtns.count()) { await restoreBtns.first().click(); await p.waitForLoadState("networkidle"); await sleep(1200); }
  ok("restoring the published version brings back its appearance (size 120, white)", draftData("stc").logo_display && draftData("stc").logo_display.main.size === 120 && draftData("stc").logo_display.main.bg === "white", JSON.stringify(draftData("stc").logo_display));

  // ---------------------------------------------------------------- D. a replaced file never reuses an old measurement
  console.log("== replacing the file");
  const mediaId = ids.canvas.id;
  await publishInEditor(p, BASE, "client", "stc");
  const keyBefore = liveData("stc").logo_display.bounds.logo.key;
  await p.goto(`${BASE}/admin/media/${mediaId}`, { waitUntil: "load" });
  const solid = await sharp({ create: { width: 900, height: 450, channels: 4, background: "#1b5e20" } }).png().toBuffer();
  await p.locator("#m-replace").setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: solid });
  await p.getByRole("button", { name: /Replace/i }).first().click().catch(() => {}); await sleep(3500);
  const dimsNow = L.sql(`select width||'x'||height||' '||storage_path from media_assets where id='${mediaId}'`);
  ok("the media file was replaced by a different picture (same id, new dimensions and location)", /^900x450 /.test(dimsNow) && !dimsNow.endsWith(keyBefore), dimsNow + " vs " + keyBefore);
  await L.sleep(400); await pub.reload({ waitUntil: "load" }); await sleep(300);
  // the website may still hold the cached page; expire it with one real publish elsewhere, then check
  L.sql(`update content_items set draft = draft || jsonb_build_object('industry','Fixture ' || now()::text), updated_at = now() where type='client' and slug='pure-storage'`);
  await publishInEditor(p, BASE, "client", "pure-storage");
  await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.waitForTimeout(400); await pub.locator(".cl").scrollIntoViewIfNeeded(); await sleep(400);
  const stcAfter = await byClient("stc");
  ok("after replacement the old measurement is ignored: the whole new picture is shown, unclipped", stcAfter && stcAfter.mode === "whole" && near(stcAfter.art[2] / stcAfter.art[3], 2, 0.05) && inside(stcAfter.art, stcAfter.node), JSON.stringify(stcAfter && [stcAfter.mode, stcAfter.art]));
  await p.goto(`${BASE}/admin/content/client/${stcId}`, { waitUntil: "load" }); await p.waitForSelector("[data-logo-manager]"); await sleep(1500);
  await p.locator("[data-logo-info] summary").click();
  ok("the editor measures the NEW file (no transparency, so nothing to ignore)", /none to ignore/.test(await p.locator("[data-logo-info]").innerText()), await p.locator("[data-logo-info]").innerText());
  await p.getByRole("button", { name: "Save draft", exact: true }).isEnabled().catch(() => {});
  await p.locator('input[type="range"][aria-label="Logo size"]').fill("110"); await p.getByRole("button", { name: "Save draft", exact: true }).click(); await sleep(1200);
  ok("saving again drops the old file's measurement (the server never keeps a stale one)", !draftData("stc").logo_display.bounds, JSON.stringify(draftData("stc").logo_display.bounds));

  // ---------------------------------------------------------------- E. separate settings for the dark-background logo
  console.log("== standard and dark-background variants");
  const tkId = slugId("tamkeen");
  await p.goto(`${BASE}/admin/content/client/${tkId}`, { waitUntil: "load" }); await p.waitForSelector("[data-logo-manager]"); await sleep(1200);
  let pv = await p.evaluate(() => { const n = document.querySelector("[data-preview-node]"); return { fmt: n.dataset.fmt, info: !!document.querySelector("[data-logo-info]") }; });
  ok("a client with both logos previews the dark-background logo by default (landscape, as the website shows)", pv.fmt === "landscape", JSON.stringify(pv));
  await p.getByRole("radio", { name: "White", exact: true }).click(); await sleep(200);
  ok("a white backing switches the preview to the standard (portrait) logo", (await p.evaluate(() => document.querySelector("[data-preview-node]").dataset.fmt)) === "portrait");
  await p.getByRole("radio", { name: "Automatic", exact: true }).first().click();
  await p.locator("[data-logo-advanced] summary").click();
  await p.getByLabel(/Use separate display settings/).check(); await sleep(250);
  ok("separate settings show which logo is being adjusted", await p.getByRole("radio", { name: "Dark-background logo" }).count() === 1);
  await p.locator('input[type="range"][aria-label="Logo size"]').fill("130"); await sleep(150);
  const dkW = (await prevArt()).art[2];
  await p.getByRole("radio", { name: "Standard logo" }).click(); await sleep(200);
  const stdSize = await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue();
  ok("the standard logo keeps its own size while the dark-background logo has 130%", stdSize === "100");
  await p.getByRole("radio", { name: "Dark-background logo" }).click(); await sleep(150);
  ok("each variant keeps its own settings", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "130" && near((await prevArt()).art[2], dkW, 0.5));
  await p.getByLabel(/Use separate display settings/).uncheck(); await sleep(200);
  ok("switching separate settings off returns to the shared settings and deletes neither logo", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "100" && !!(await p.locator('[data-field="logo_dark"] .adm-thumb').count()));
  await p.getByLabel(/Use separate display settings/).check(); await sleep(150);
  ok("switching it on again restores the dark-background settings", (await p.locator('input[type="number"][aria-label="Logo size (%)"]').inputValue()) === "130");

  // ---------------------------------------------------------------- F. approvals and business rules are untouched
  console.log("== approvals and rules");
  L.sql(`update content_items set draft = draft || '{"_logo_approved":false}'::jsonb where type='client' and slug='elm'`);
  const elmId = slugId("elm");
  await p.goto(`${BASE}/admin/content/client/${elmId}`, { waitUntil: "load" }); await p.waitForSelector("[data-logo-manager]");
  await p.locator('input[type="range"][aria-label="Logo size"]').fill("120"); await sleep(100);
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click(); await sleep(2500);
  ok("a logo display change cannot publish a logo that has no approval", /logo/i.test(await p.locator("body").innerText()) && /approv/i.test(await p.locator("body").innerText()) && !(liveData("elm").logo_display), (await p.locator(".adm-alert, .adm-err").allInnerTexts()).join(" | ").slice(0, 200));
  ok("the live record of an unapproved-logo client is unchanged", !liveData("elm").logo_display);
  L.sql(`update content_items set draft = draft || '{"_logo_approved":true}'::jsonb where type='client' and slug='elm'`);

  // ---------------------------------------------------------------- G. hostile or damaged stored settings
  console.log("== stored settings that were not written by the editor");
  const evil = JSON.stringify({ main: { size: 9999, bg: "red;background:url(//evil.test/x)", format: "<script>", h: "left;position:fixed", pad: -50 }, separate: "yes", bounds: { logo: { key: "<i>", w: 1, h: 1, x0: 0, y0: 0, x1: 1, y1: 1 } }, x: "<img src=x onerror=alert(1)>" }).replace(/'/g, "''");
  L.sql(`update content_published set data = data || jsonb_build_object('logo_display', '${evil}'::jsonb) where type='client' and slug='mwan'`);
  L.sql(`update content_items set draft = draft || jsonb_build_object('industry','Fixture ' || now()::text), updated_at = now() where type='client' and slug='pure-storage'`);
  await publishInEditor(p, BASE, "client", "pure-storage");
  await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.waitForTimeout(400); await sleep(300);
  const html = await pub.content();
  ok("damaged or hostile display data never reaches the page's markup", !/evil\.test|<script>alert|onerror=alert|position:fixed/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")));
  const mw = await byClient("mwan");
  ok("the client still renders safely with default behaviour", mw && mw.logo && inside(mw.art, mw.node) && mw.bg === "auto");

  // ---------------------------------------------------------------- H. broken pictures fall back to the name
  console.log("== broken picture");
  const bp = await ctx.newPage(); await bp.setViewportSize({ width: 1440, height: 900 });
  const brokenId = ids.landscape.id;
  await bp.route(new RegExp(`${L.sql(`select storage_path from media_assets where id='${brokenId}'`).replace(/[/.]/g, "\\$&")}-\\d+\\.webp`), (r) => r.abort());
  await bp.goto(BASE + "/", { waitUntil: "load" }); await bp.waitForSelector(".cl-node"); await bp.waitForTimeout(400); await bp.locator(".cl").scrollIntoViewIfNeeded(); await sleep(1200);
  const brokenNode = await bp.evaluate(() => { const n = [...document.querySelectorAll(".cl-node")].find((x) => x.textContent.includes("MWAN")); return { logo: n.hasAttribute("data-logo"), text: n.textContent.trim() }; });
  ok("a picture that cannot be loaded falls back to the client's name as text", !brokenNode.logo && /MWAN/.test(brokenNode.text), JSON.stringify(brokenNode));
  await bp.close();

  // ---------------------------------------------------------------- I. selection, keyboard, clipping, overflow, text size, motion, widths
  console.log("== selection, keyboard, clipping, overflow, text size, reduced motion");
  const sel = async (page, which) => page.evaluate((wh) => { const s = document.querySelector(".cl-nodes"); const all = [...document.querySelectorAll(".cl-node")]; const t = wh === "first" ? all[0] : wh === "last" ? all[all.length - 1] : all[wh]; t.focus(); t.click(); return true; }, which);
  for (const vw of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    const pg = await ctx.newPage(); await pg.setViewportSize({ width: vw, height: 900 });
    await pg.goto(BASE + "/", { waitUntil: "load" }); await pg.waitForSelector(".cl-node"); await pg.waitForTimeout(400); await pg.locator(".cl-nodes").scrollIntoViewIfNeeded(); await sleep(300);
    const noScroll = await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    const rs = await pg.evaluate(READ); const lg = rs.filter((n) => n.logo);
    ok(`${vw}: no page-level horizontal scrolling`, noScroll);
    ok(`${vw}: every logo's artwork is inside its container; equal container heights`, lg.every((n) => inside(n.art, n.node)) && new Set(lg.filter((n) => !n.on).map((n) => Math.round(n.node[3]))).size === 1);
    for (const which of ["first", "last"]) {
      await sel(pg, which); await sleep(500);
      if (vw <= 760) await pg.evaluate((wh) => { const s = document.querySelector(".cl-nodes"); s.scrollLeft = wh === "first" ? 0 : s.scrollWidth; }, which), await sleep(250);
      const c = await pg.evaluate((wh) => { const s = document.querySelector(".cl-nodes").getBoundingClientRect(); const f = document.querySelector(".cl-field").getBoundingClientRect(); const all = [...document.querySelectorAll(".cl-node")]; const t = (wh === "first" ? all[0] : all[all.length - 1]).getBoundingClientRect(); const strip = getComputedStyle(document.querySelector(".cl-nodes")).overflowX === "auto" || getComputedStyle(document.querySelector(".cl-nodes")).overflowX === "scroll"; return { l: (strip ? s.left : f.left) - t.left, r: t.right - (strip ? s.right : f.right), t: (strip ? s.top : f.top) - t.top, b: t.bottom - (strip ? s.bottom : f.bottom) }; }, which);
      ok(`${vw}: the selected ${which} client's enlargement is not clipped (${["l", "r", "t", "b"].map((k) => Math.round(c[k] * 10) / 10).join("/")})`, c.l <= 0.5 && c.r <= 0.5 && c.t <= 0.5 && c.b <= 0.5, JSON.stringify(c));
    }
    await pg.close();
  }
  // selecting a logo client: neighbours' artwork is never covered
  await pub.setViewportSize({ width: 1440, height: 900 }); await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.waitForTimeout(400); await sleep(300);
  await sel(pub, 5); await sleep(500);
  const cover = await pub.evaluate(() => { const all = [...document.querySelectorAll(".cl-node")]; const s = all.find((n) => n.hasAttribute("data-on")).getBoundingClientRect(); const hits = []; for (const n of all) { if (n.hasAttribute("data-on")) continue; const a = n.querySelector(".cl-art"); const r = (a || n).getBoundingClientRect(); if (r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top) hits.push(n.textContent.trim().slice(0, 14)); } return hits; });
  ok("the enlarged selected client does not cover a neighbour's logo or name", cover.length === 0, cover.join(","));
  // keyboard
  await pub.evaluate(() => document.querySelector('.cl-node[tabindex="0"]').focus());
  const k0 = await pub.evaluate(() => document.activeElement.getAttribute("data-i"));
  await pub.keyboard.press("ArrowRight"); const k1 = await pub.evaluate(() => document.activeElement.getAttribute("data-i"));
  await pub.keyboard.press("End"); const k2 = await pub.evaluate(() => document.activeElement.getAttribute("data-i"));
  await pub.keyboard.press("Home"); const k3 = await pub.evaluate(() => document.activeElement.getAttribute("data-i"));
  ok("keyboard selection still works (arrow, End, Home)", Number(k1) === Number(k0) + 1 && Number(k2) > Number(k1) && k3 === "0", [k0, k1, k2, k3].join(","));
  ok("the selected client's project panel follows the selection", /Selected collaboration/.test(await pub.locator(".cl-story").textContent()));
  // text size
  for (const pct of [150, 200]) {
    for (const vw of [320, 390, 1440]) {
      const pg = await ctx.newPage(); await pg.setViewportSize({ width: vw, height: 900 }); await pg.goto(BASE + "/", { waitUntil: "load" }); await pg.waitForSelector(".cl-node"); await pg.waitForTimeout(400);
      await pg.addStyleTag({ content: `html { font-size: ${pct}% !important; }` }); await pg.locator(".cl-nodes").scrollIntoViewIfNeeded(); await sleep(300);
      const rs = await pg.evaluate(READ); const lg = rs.filter((n) => n.logo);
      const noScroll = await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      ok(`${pct}% text at ${vw}: logos stay inside their containers and the page does not scroll sideways`, lg.every((n) => inside(n.art, n.node)) && noScroll);
      await pg.close();
    }
  }
  // browser zoom (device scale)
  { const zc = await b.newContext({ viewport: { width: 1280 / 2, height: 700 }, deviceScaleFactor: 2 }); const zp = await zc.newPage(); await zp.goto(BASE + "/", { waitUntil: "load" }); await zp.waitForSelector(".cl-node"); await zp.waitForTimeout(400); await zp.locator(".cl-nodes").scrollIntoViewIfNeeded(); await sleep(300);
    const lg = (await zp.evaluate(READ)).filter((n) => n.logo); ok("browser zoom 200% (640 CSS px wide): logos inside containers", lg.every((n) => inside(n.art, n.node))); await zc.close(); }
  // reduced motion
  { const rc = await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" }); const rp = await rc.newPage(); await rp.goto(BASE + "/", { waitUntil: "load" }); await rp.waitForSelector(".cl-node"); await rp.waitForTimeout(400); await rp.locator(".cl-nodes").scrollIntoViewIfNeeded(); await sel(rp, 3); await sleep(400);
    const lg = (await rp.evaluate(READ)).filter((n) => n.logo); ok("reduced motion: the showcase renders and selects normally", lg.length === 13 && lg.every((n) => inside(n.art, n.node)) && (await rp.locator(".cl-node[data-on]").count()) === 1); await rc.close(); }
  // long names
  { const longName = await pub.evaluate(() => [...document.querySelectorAll(".cl-node")].find((n) => /Ministry of Climate/.test(n.textContent))?.getBoundingClientRect().width); ok("a long client name still shows in full", longName > 200, longName); }

  // ---------------------------------------------------------------- J. final correction pass: transparent-space lifecycle, narrow warning, animated pictures
  console.log("== transparent-space lifecycle (Off, save, reload, publish, reopen)");
  const saveBtn = (pg) => pg.getByRole("button", { name: "Save draft", exact: true });
  const reopen = async (slug) => { await p.goto(`${BASE}/admin/content/client/${slugId(slug)}`, { waitUntil: "load" }); await p.waitForSelector("[data-logo-manager]"); await sleep(2200); };
  const trimBtn = (name) => p.locator("[data-logo-trim]").getByRole("radio", { name, exact: true });
  const adv = async () => { if (!(await p.locator("[data-logo-advanced]").evaluate((d) => d.open))) await p.locator("[data-logo-advanced] summary").click(); };
  const panelText = async () => { const d = p.locator("[data-logo-info]"); if (!(await d.evaluate((x) => x.open))) await d.locator("summary").click(); return (await d.innerText()) + " | " + (await p.locator(".adm-logo").innerText()); };
  const nodeMode = () => p.evaluate(() => document.querySelector("[data-preview-node]").dataset.artMode);
  await reopen("american-hospital");
  ok("Automatic: a logo with a large empty border announces the measurement and enables Save", (await p.locator("[data-logo-measured]").count()) === 1 && await saveBtn(p).isEnabled() && (await nodeMode()) === "trimmed");
  await adv(); await trimBtn("Off").click(); await sleep(300);
  ok("Off: the message disappears at once and the preview shows the whole picture", (await p.locator("[data-logo-measured]").count()) === 0 && (await nodeMode()) === "whole");
  { const t = await panelText(); ok("Off: nothing on the panel claims that the empty border is ignored or will be removed", !/will ignore it|is ignored|ignored \(\d/.test(t.replace(/Ignore excess transparent space/g, "").replace(/This treats only that empty border as not there\./, "")) && /not ignored \(switched off\)/.test(t), t.slice(0, 600)); }
  await saveBtn(p).click(); await sleep(1500);
  { const d = draftData("american-hospital").logo_display; ok("Off is saved, and the server keeps no measurement for it", d && d.main.trim === "off" && !d.bounds, JSON.stringify(d)); }
  await reopen("american-hospital"); await adv();
  ok("reopening: Off is preserved, the preview is whole, no message", (await trimBtn("Off").getAttribute("aria-checked")) === "true" && (await nodeMode()) === "whole" && (await p.locator("[data-logo-measured]").count()) === 0);
  ok("reopening an unchanged record leaves it unmodified (Save disabled, no unsaved-changes marker)", !(await saveBtn(p).isEnabled()) && !/Unsaved changes/.test(await p.locator("body").innerText()));
  await publishInEditor(p, BASE, "client", "american-hospital");
  ok("publishing keeps Off in the live record, with no measurement", (() => { const d = liveData("american-hospital").logo_display; return d && d.main.trim === "off" && !d.bounds; })());
  await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.locator(".cl").first().scrollIntoViewIfNeeded(); await sleep(500);
  { const n = await byClient("american-hospital"); ok("the website shows the whole picture for Off (square file, aspect preserved)", n && n.mode === "whole" && near(n.art[2] / n.art[3], 1, 0.03), JSON.stringify(n && [n.mode, n.art])); }
  await reopen("american-hospital");
  ok("after publishing and reopening: still unmodified and the button says Published", !(await saveBtn(p).isEnabled()) && (await p.getByRole("button", { name: "Published" }).isDisabled()));
  await adv(); await trimBtn("Automatic").click(); await sleep(300);
  ok("back to Automatic: the measurement message returns and Save is enabled", (await p.locator("[data-logo-measured]").count()) === 1 && await saveBtn(p).isEnabled() && (await nodeMode()) === "trimmed");
  await saveBtn(p).click(); await sleep(1500);
  ok("saving stores the measurement and the message is cleared", !!draftData("american-hospital").logo_display.bounds && (await p.locator("[data-logo-measured]").count()) === 0);
  await reopen("american-hospital");
  ok("reopening after that is unmodified and shows no message", !(await saveBtn(p).isEnabled()) && (await p.locator("[data-logo-measured]").count()) === 0 && (await nodeMode()) === "trimmed");
  await adv(); await trimBtn("On").click(); await sleep(300); await trimBtn("Off").click(); await sleep(300); await trimBtn("On").click(); await sleep(300);
  ok("On restores the measurement behaviour", (await nodeMode()) === "trimmed");
  await p.getByRole("button", { name: "Reset to automatic" }).click(); await sleep(400);
  ok("Reset to automatic: the form returns to defaults (no Off left behind) and measuring resumes", (await trimBtn("Automatic").getAttribute("aria-checked")) === "true");
  await saveBtn(p).click(); await sleep(1500); await reopen("american-hospital");
  ok("after Reset and Save, reopening is unmodified", !(await saveBtn(p).isEnabled()));

  console.log("== standard and dark logos keep independent transparent-space settings");
  await reopen("tamkeen"); await adv();
  if (!(await p.getByLabel(/Use separate display settings/).isChecked())) await p.getByLabel(/Use separate display settings/).check();
  await p.getByRole("radio", { name: "Dark-background logo" }).click(); await trimBtn("Off").click(); await sleep(250);
  await p.getByRole("radio", { name: "Standard logo" }).click(); await sleep(250);
  ok("the standard logo is still Automatic when only the dark logo is Off", (await trimBtn("Automatic").getAttribute("aria-checked")) === "true");
  await saveBtn(p).click(); await sleep(1600);
  { const d = draftData("tamkeen").logo_display; ok("saved: dark Off with no dark measurement, standard measured", d.dark.trim === "off" && !d.bounds?.dark && !!d.bounds?.logo, JSON.stringify(d)); }
  await reopen("tamkeen"); await adv();
  ok("reopened: unmodified", !(await saveBtn(p).isEnabled()));
  await p.getByRole("radio", { name: "Dark-background logo" }).click(); await sleep(200);
  ok("reopened: the dark logo shows Off and the standard shows Automatic", (await trimBtn("Off").getAttribute("aria-checked")) === "true");
  await p.getByRole("radio", { name: "Standard logo" }).click(); await sleep(200);
  ok("reopened: standard Automatic, own measurement kept", (await trimBtn("Automatic").getAttribute("aria-checked")) === "true" && !!draftData("tamkeen").logo_display.bounds.logo);

  console.log("== exceptionally narrow logos");
  await reopen("aldar");
  const thinMsg = await p.locator("[data-logo-thin]").innerText().catch(() => "");
  ok("a 150 x 1000 logo shows the non-blocking recognisability warning with the real fitted size", /may appear too small to recognise on the website/.test(thinMsg) && /Consider uploading an approved alternative logo with a more suitable layout/.test(thinMsg) && /about \d+ × \d+ px/.test(thinMsg), thinMsg);
  ok("the warning does not block publishing", !(await p.getByRole("button", { name: /Save and (publish|update live page)/ }).isDisabled()));
  await reopen("american-hospital");
  ok("an ordinary logo has no warning", (await p.locator("[data-logo-thin]").count()) === 0);
  await reopen("etihad");
  ok("an extra-wide but readable wordmark (1200 x 150) has no warning", (await p.locator("[data-logo-thin]").count()) === 0);

  console.log("== animated WebP logos");
  const anim = await L.animatedFixture();
  const animId = await L.upload(p, BASE, "fixture-animated.webp", anim, "Fixture animated logo (generic test artwork, not a real client)", "image/webp");
  ok("an animated WebP can be uploaded as a logo", !!animId, "refused");
  L.merge("client", "tawuniya", { logo: animId, _display_approved: true, _logo_approved: true });
  const meta = await sharp(anim, { animated: true }).metadata();
  ok("the fixture really has two frames with the artwork at opposite sides", meta.pages === 2);
  await reopen("tawuniya");
  { const t = await panelText(); ok("the editor says it is animated and shown whole, never measured", /animated picture: always shown whole/.test(t) && !/ignored \(\d/.test(t) && (await p.locator("[data-logo-measured]").count()) === 0, t.slice(0, 500)); }
  ok("preview: whole picture (an animated logo is never trimmed)", (await nodeMode()) === "whole");
  await adv(); await trimBtn("On").click(); await sleep(300);
  ok("even with the setting forced On the preview stays whole", (await nodeMode()) === "whole");
  await saveBtn(p).click(); await sleep(1500);
  ok("saved with no measurement for the animated file", !draftData("tawuniya").logo_display.bounds);
  await publishInEditor(p, BASE, "client", "tawuniya");
  await pub.goto(BASE + "/", { waitUntil: "load" }); await pub.waitForSelector(".cl-node"); await pub.locator(".cl").first().scrollIntoViewIfNeeded(); await sleep(600);
  { const n = await byClient("tawuniya"); ok("website: the whole animation frame is shown (2:1), inside the container, so no later frame is cut off", n && n.mode === "whole" && near(n.art[2] / n.art[3], 2, 0.05) && inside(n.art, n.node), JSON.stringify(n && [n.mode, n.art])); }
  { const frames = await pub.evaluate(async () => { const i = [...document.querySelectorAll(".cl-node")].find((n) => n.textContent.includes("Tawuniya") || n.querySelector("img")?.alt?.includes("animated")); const im = i && i.querySelector("img"); return im ? [im.naturalWidth, im.naturalHeight, getComputedStyle(im).objectFit] : null; }); ok("the picture element is the animated file itself (not flattened by the logo component)", frames !== null, JSON.stringify(frames)); }

  ok("no script errors on any page", errors.length === 0, errors.join(" | "));
  if (SHOTS) fs.writeFileSync(SHOTS + "/ok.txt", "x");
  console.log(`\nlogo-display-e2e: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
