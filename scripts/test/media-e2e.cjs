// Media library end to end (LOCAL stand-in with real storage policies): validation, derivatives, privacy, selection in editors,
// public delivery, and delete protection. Phase 2: direct upload of large files (browser -> private storage -> server ingest),
// cancel, duplicate warning, search and filters, where-used and "unused", replace keeping the id, public/private switch.
const { chromium } = require("playwright");
const sharp = require("sharp");
const { reviewAndPublish } = require("./lib-adopt.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const MOCK = "http://127.0.0.1:54321";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + (extra ? "  -> " + extra : "")); } };
const sql = (q) => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "editor@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await p.waitForURL(/\/admin\/?$/);

  const big = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: { r: 20, g: 120, b: 140 } } }).composite([{ input: await sharp({ create: { width: 800, height: 400, channels: 3, background: "#ffffff" } }).png().toBuffer(), left: 300, top: 200 }]).jpeg({ quality: 82 }).toBuffer();
  const small = await sharp({ create: { width: 700, height: 500, channels: 3, background: "#aa3366" } }).png().toBuffer();
  const pdfOk = Buffer.from("%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n");
  const pdfJs = Buffer.from("%PDF-1.4\n1 0 obj<< /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>endobj\n%%EOF\n");

  const upload = async (file, { kind = "scene", status = "concept", alt = "A test image", visibility = "public" } = {}) => {
    await p.goto(BASE + "/admin/media", { waitUntil: "load" });
    await p.selectOption("#up-kind", kind); await p.selectOption("#up-status", status); await p.selectOption("#up-vis", visibility);
    await p.fill("#up-alt", alt);
    await p.locator("#up-file").setInputFiles(file);
    await p.getByRole("button", { name: "Upload", exact: true }).click();
    // An upload ends on the new asset's page or with a message; large files take longer than small ones.
    await Promise.race([p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 45000 }), p.locator(".adm-alert-error").first().waitFor({ timeout: 45000 })]).catch(() => {});
    await sleep(600);
  };
  const alerts = async () => (await p.locator(".adm-alert").allInnerTexts()).join(" | ");
  const calls = []; p.on("request", (r) => { const u = r.url(); if (r.method() !== "OPTIONS" && /\/api\/admin\/media|\/storage\/v1\/object\/upload\/sign\//.test(u)) calls.push(`${r.method()} ${new URL(u).pathname.replace(/incoming\/.*/, "incoming/x")}`); });
  // Photographic noise does not compress: a real-sized camera JPEG, well above what may pass through the app itself (4 MB).
  const noise = Buffer.alloc(2600 * 1800 * 3); for (let i = 0; i < noise.length; i++) noise[i] = (Math.imul(i, 2654435761) >>> 24) & 255;
  const camera = await sharp(noise, { raw: { width: 2600, height: 1800, channels: 3 } }).jpeg({ quality: 100, chromaSubsampling: "4:4:4" }).toBuffer();

  // ---- refused uploads
  await upload({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>") });
  ok("an SVG upload is refused", /not allowed|Only JPEG|SVG/i.test(await p.locator("body").innerText()));
  ok("the wrong-type message is plain and useful, and the file never left the browser", /This file type is not allowed\. Only JPEG, PNG and WebP images and PDF documents are accepted/.test(await alerts()) && calls.length === 0, (await alerts()) + " calls=" + calls.join(","));
  await upload({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("MZ\u0090\u0000this is an executable pretending to be a photo") });
  ok("an executable renamed .jpg is refused by its signature", /could not be read|Only JPEG, PNG and WebP/i.test(await p.locator("body").innerText()), (await p.locator(".adm-alert").allInnerTexts()).join("|"));
  await upload({ name: "huge.png", mimeType: "image/png", buffer: Buffer.concat([small, Buffer.alloc(26.5 * 1024 * 1024)]) });
  ok("a file over the limit is refused with the size and the limit stated", /That file is 26\.\d MB\. The limit for images is 25\.0 MB/.test(await alerts()), await alerts());
  await upload({ name: "really-a.pdf.png", mimeType: "image/png", buffer: pdfOk });
  ok("a PDF offered as an image is refused with a message that says what to do", /This is a PDF, not an image/.test(await alerts()), await alerts());
  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  await p.selectOption("#up-kind", "scene"); await p.fill("#up-alt", ""); await p.locator("#up-file").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: small });
  await p.getByRole("button", { name: "Upload", exact: true }).click(); await sleep(1500);
  ok("alt text is required for images", /Add alt text/i.test(await p.locator("body").innerText()));
  await upload({ name: "evil.pdf", mimeType: "application/pdf", buffer: pdfJs }, { kind: "document", status: "real", alt: "Evil" });
  ok("a PDF containing scripts is refused", /scripts or launch actions/i.test(await p.locator("body").innerText()));
  // ---- cancel a direct upload half way: nothing is kept
  { await p.route("**/storage/v1/object/upload/sign/**", async (route) => { await sleep(4000); await route.continue().catch(() => {}); });
    await p.goto(BASE + "/admin/media", { waitUntil: "load" });
    await p.selectOption("#up-kind", "scene"); await p.fill("#up-alt", "Cancelled upload"); await p.locator("#up-file").setInputFiles({ name: "cancel-me.jpg", mimeType: "image/jpeg", buffer: camera });
    await p.getByRole("button", { name: "Upload", exact: true }).click();
    await p.getByRole("button", { name: "Cancel upload" }).click({ timeout: 15000 });
    await sleep(1200);
    ok("a large upload shows progress and can be cancelled", /Upload cancelled\. Nothing was saved/.test(await alerts()) && (await p.getByRole("button", { name: "Upload again" }).count()) === 1, await alerts());
    await p.unroute("**/storage/v1/object/upload/sign/**"); await sleep(4200); }
  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  ok("nothing was stored for any refused upload", sql("select count(*) from media_assets") === "0" && sql("select count(*) from storage.objects") === "0");

  // ---- a valid large image: responsive derivatives only
  await upload({ name: "stand.jpg", mimeType: "image/jpeg", buffer: big }, { alt: "A kinetic stand on an exhibition floor", status: "concept" });
  await p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 15000 }).catch(() => {});
  const id1 = p.url().split("/").pop();
  ok("a valid image uploads and opens its detail page", /\/admin\/media\/stand-[a-z0-9]{6}$/.test(p.url()), p.url());
  const row = sql(`select width || 'x' || height || '|' || variants::text || '|' || visibility || '|' || storage_path from media_assets where id = '${id1}'`).split("|");
  ok("original dimensions are recorded and derivatives are 480, 960 and 1600 px", row[0] === "2400x1600" && row[1] === "{480,960,1600}", row.join(" "));
  const base = `${MOCK}/storage/v1/object/public/media/${row[3]}`;
  const sizes = [];
  for (const w of [480, 960, 1600]) { const r = await fetch(`${base}-${w}.webp`); const buf = Buffer.from(await r.arrayBuffer()); const m = await sharp(buf).metadata(); sizes.push([r.status, m.format, m.width]); }
  ok("the public derivatives are WebP at the stated widths (never the 2400 px original)", sizes.every(([s, f]) => s === 200 && f === "webp") && sizes[0][2] === 480 && sizes[1][2] === 960 && sizes[2][2] === 1600, JSON.stringify(sizes));
  const origs = sql("select name from storage.objects where bucket_id = 'private'");
  ok("the original is kept in the PRIVATE bucket only", /originals\//.test(origs) && (await fetch(`${MOCK}/storage/v1/object/public/private/${origs.split("\n")[0]}`)).status !== 200);
  ok("exif/metadata is stripped (re-encoded)", !(await sharp(Buffer.from(await (await fetch(`${base}-1600.webp`)).arrayBuffer())).metadata()).exif);

  // ---- small image: no upscaling
  await upload({ name: "small.png", mimeType: "image/png", buffer: small }, { alt: "A small test image", status: "preview-portrait", kind: "portrait" });
  await p.waitForURL(/\/admin\/media\/small-/, { timeout: 15000 }).catch(() => {});
  const id2 = p.url().split("/").pop();
  ok("small images are not upscaled (variants stop at the original width)", sql(`select variants::text from media_assets where id = '${id2}'`) === "{480,700}");

  // ---- a file above the old 4 MB limit: browser -> private storage (one-time address) -> server ingest
  calls.length = 0;
  await upload({ name: "camera original.jpg", mimeType: "image/jpeg", buffer: camera }, { alt: "A full size camera photograph", status: "real" });
  const bigId = p.url().split("/").pop();
  const brow = sql(`select width || 'x' || height || '|' || variants::text || '|' || storage_path || '|' || coalesce(original_path, '') || '|' || coalesce(length(content_hash), 0) from media_assets where id = '${bigId}'`).split("|");
  ok(`a ${(camera.length / 1048576).toFixed(1)} MB image uploads (above the old 4 MB limit)`, camera.length > 4.5 * 1048576 && /\/admin\/media\/camera-original-[a-z0-9]{6}$/.test(p.url()) && brow[0] === "2600x1800" && brow[1] === "{480,960,1600}", p.url() + " " + brow.join(" "));
  ok("it went straight to storage, not through the app's upload route", calls.join(",") === "POST /api/admin/media/sign,PUT /storage/v1/object/upload/sign/private/incoming/x,POST /api/admin/media/ingest", calls.join(","));
  ok("the waiting file is gone, the original is private, the derivatives are public", sql("select count(*) from storage.objects where name like 'incoming/%'") === "0" && sql(`select bucket_id from storage.objects where name = '${brow[3]}'`) === "private" && (await fetch(`${MOCK}/storage/v1/object/public/private/${brow[3]}`)).status !== 200 && (await fetch(`${MOCK}/storage/v1/object/public/media/${brow[2]}-1600.webp`)).status === 200);
  ok("the detail page shows dimensions, size, kind and visibility", /2600 × 1800 px/.test(await p.locator(".adm-sidepanel").innerText()) && /Image: scene/.test(await p.locator(".adm-sidepanel").innerText()) && /Public/.test(await p.locator('.adm-sidepanel [data-k="visibility"]').first().innerText()) && /\d+ KB|\d\.\d MB/.test(await p.locator(".adm-sidepanel").innerText()));

  // ---- duplicate warning: the same file again
  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  await p.locator("#up-file").setInputFiles({ name: "small-copy.png", mimeType: "image/png", buffer: small });
  await p.locator(".adm-alert-warn", { hasText: "already in the library" }).waitFor({ timeout: 8000 }).catch(() => {});
  ok("choosing a file that is already in the library warns before uploading", /already in the library: .*small/i.test(await alerts()), await alerts());
  await p.selectOption("#up-kind", "portrait"); await p.fill("#up-alt", "The same small image again"); await p.getByRole("button", { name: "Upload", exact: true }).click();
  await p.waitForURL(/\/admin\/media\/small-copy-/, { timeout: 15000 }).catch(() => {});
  const dupId = p.url().split("/").pop();
  ok("the copy's page says which file it duplicates", /Possible duplicate of/.test(await p.locator('[data-testid="duplicate"]').innerText().catch(() => "")) && (await p.locator(`[data-testid="duplicate"] a[href="/admin/media/${id2}"]`).count()) === 1);

  // ---- transparent cut-outs and animated WebP (technology showroom): alpha and animation must survive processing
  { const alphaPng = await sharp({ create: { width: 800, height: 800, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: await sharp({ create: { width: 300, height: 400, channels: 4, background: { r: 140, g: 240, b: 250, alpha: 1 } } }).png().toBuffer(), left: 250, top: 200 }]).png().toBuffer();
    const alphaWebp = await sharp(alphaPng).webp({ lossless: true }).toBuffer();
    const animBuf = require("fs").readFileSync(require("path").join(__dirname, "fixtures", "test-anim-transparent.webp"));
    const alphaAt = async (url) => { const m = await sharp(Buffer.from(await (await fetch(url)).arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return m.data[3]; }; // alpha of the top-left pixel
    for (const [label, file, expectPages] of [["png", { name: "cut.png", mimeType: "image/png", buffer: alphaPng }, 1], ["webp", { name: "cut.webp", mimeType: "image/webp", buffer: alphaWebp }, 1], ["animated webp", { name: "anim.webp", mimeType: "image/webp", buffer: animBuf }, 12]]) {
      await upload(file, { alt: `Test asset (${label}), not a real product`, status: "concept" });
      await p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 15000 }).catch(() => {});
      const mid = p.url().split("/").pop();
      const r = sql(`select width || 'x' || height || '|' || variants::text || '|' || storage_path from media_assets where id = '${mid}'`).split("|");
      const ws = r[1].replace(/[{}]/g, "").split(",").map(Number); const big = ws[ws.length - 1];
      const url = `${MOCK}/storage/v1/object/public/media/${r[2]}-${big}.webp`;
      const meta = await sharp(Buffer.from(await (await fetch(url)).arrayBuffer()), { animated: true }).metadata();
      ok(`${label}: transparency is preserved (corner pixel stays transparent)`, meta.hasAlpha === true && (await alphaAt(url)) === 0, `alpha=${meta.hasAlpha}`);
      ok(`${label}: ${expectPages > 1 ? "animation is kept (all " + expectPages + " frames), not flattened to a still" : "stays a single still image"}`, (meta.pages ?? 1) === expectPages, `pages=${meta.pages ?? 1} variants=${r[1]} dims=${r[0]}`);
    }
  }

  // ---- metadata editing, focal point
  await p.goto(`${BASE}/admin/media/${id1}`, { waitUntil: "load" });
  await p.locator('div[role="presentation"] img').click({ position: { x: 100, y: 60 } });
  { const crops = await p.locator('[data-testid="crops"] img').evaluateAll((els) => els.map((e) => e.style.objectPosition));
    ok("the landscape and portrait previews follow the focal point", crops.length === 3 && crops[1] === crops[0] && crops[0] !== "50% 50%" && parseFloat(crops[0]) < 50, crops.join(" / "));
    // Showroom: the whole image stands on the bottom centre of its box (placed by the stylesheet, like its animation); the focal point must not move it.
    const sp = await p.locator('[data-testid="crop-showroom"]').evaluate((e) => [e.style.objectPosition, getComputedStyle(e).objectPosition, getComputedStyle(e).objectFit]);
    ok("the showroom preview ignores the focal point and stands on the bottom centre", sp[0] === "" && sp[1] === "50% 100%" && sp[2] === "contain", sp.join(" / ")); }
  await p.fill("#m-credit", "Test Studio"); await p.fill("#m-licence", "Supplied for testing"); await p.fill("#m-cap", "A caption");
  await p.getByRole("button", { name: "Save changes" }).click(); await sleep(1500);
  const meta = sql(`select credit || '|' || licence || '|' || caption || '|' || (focal_x < 0.5)::text || '|' || (focal_y < 0.5)::text from media_assets where id = '${id1}'`);
  ok("alt, credit, licence, caption and focal point are saved", meta === "Test Studio|Supplied for testing|A caption|true|true", meta);
  await p.fill("#m-alt", ""); await p.getByRole("button", { name: "Save changes" }).click(); await sleep(1200);
  ok("clearing the alt text of an image is refused", /Alt text is required/i.test(await p.locator("body").innerText()));
  await p.goto(`${BASE}/admin/media/${id1}`, { waitUntil: "load" });

  // ---- documents and private media
  await upload({ name: "profile.pdf", mimeType: "application/pdf", buffer: pdfOk }, { kind: "document", status: "real", alt: "Company profile 2026" });
  await p.waitForURL(/\/admin\/media\/profile-/, { timeout: 15000 }).catch(() => {});
  const docId = p.url().split("/").pop();
  ok("a plain PDF is accepted as a document", sql(`select kind || '|' || visibility from media_assets where id = '${docId}'`) === "document|public");
  await upload({ name: "secret.jpg", mimeType: "image/jpeg", buffer: big }, { alt: "Confidential render", status: "real", visibility: "private" });
  await p.waitForURL(/\/admin\/media\/secret-/, { timeout: 15000 }).catch(() => {});
  const privId = p.url().split("/").pop();
  const prow = sql(`select storage_path from media_assets where id = '${privId}'`);
  ok("private media has NO public derivatives", (await fetch(`${MOCK}/storage/v1/object/public/media/${prow}-960.webp`)).status !== 200 && (await fetch(`${MOCK}/storage/v1/object/public/private/${prow}-960.webp`)).status !== 200);
  ok("staff can still preview private media (signed link)", (await p.locator('div[role="presentation"] img').count()) === 1);
  const keys = await (await fetch(MOCK + "/__mock/keys")).json();
  const anonList = await (await fetch(`${MOCK}/rest/v1/media_assets?select=id`, { headers: { apikey: keys.anon, Authorization: `Bearer ${keys.anon}` } })).json();
  ok("the public database API lists only published public media (not the private asset)", Array.isArray(anonList) && !anonList.some((m) => m.id === privId) && anonList.some((m) => m.id === id1));

  // ---- choose media in editors; public delivery with labels
  await p.goto(BASE + "/admin/content/setting", { waitUntil: "load" });
  p.once("dialog", (d) => d.accept()); await p.getByRole("button", { name: "Import starter content as drafts" }).click(); await p.waitForSelector("table.adm-table");
  { const actx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const ap = await actx.newPage();
    await ap.goto(BASE + "/admin/login", { waitUntil: "load" }); await ap.fill("#email", "admin@test.local"); await ap.fill("#password", "correct-horse-battery"); await ap.click('button[type="submit"]'); await ap.waitForURL(/\/admin\/?$/);
    await reviewAndPublish(ap, BASE, "setting"); await actx.close(); }
  await p.goto(BASE + "/admin/content/setting", { waitUntil: "load" });
  await p.locator("table.adm-table a.t", { hasText: "Site settings" }).first().click(); await p.waitForSelector("#ed-title");
  await p.locator('[data-field="company_profile"]').getByRole("button", { name: /^Choose / }).click();
  await p.getByRole("dialog").getByRole("button", { name: /Company profile 2026/ }).click();
  await p.locator('[data-field="slot_cap_events"]').getByRole("button", { name: /^Choose / }).click();
  ok("the picker offers images for image fields and documents only for document fields", (await p.getByRole("dialog").getByRole("button", { name: /Company profile 2026/ }).count()) === 0 && (await p.getByRole("dialog").getByRole("button", { name: /kinetic stand/ }).count()) === 1);
  await p.getByRole("dialog").getByRole("button", { name: /kinetic stand/ }).click();
  await p.getByRole("button", { name: /Save and (publish|update live page)/ }).click();
  await p.waitForFunction(() => /Published\. The public page/.test(document.body.innerText), null, { timeout: 20000 });
  await sleep(800);
  const home = await (await fetch(BASE + "/")).text();
  // The footer link is the stable public address of the profile (the website serves the chosen file there); it never shows a storage address.
  const profileLink = /<a[^>]*href="(\/company-profile\.pdf)"[^>]*>Company profile \(PDF\)<\/a>/.exec(home);
  ok("the footer offers the company profile download only once a PDF is chosen, at the stable address", !!profileLink);
  const served = profileLink ? await fetch(BASE + profileLink[1]) : null; const servedBytes = served ? Buffer.from(await served.arrayBuffer()) : Buffer.alloc(0);
  ok("the profile link serves exactly the chosen PDF (application/pdf, same bytes)", !!served && served.status === 200 && served.headers.get("content-type") === "application/pdf" && servedBytes.equals(pdfOk), served ? `${served.status} ${served.headers.get("content-type")} ${servedBytes.length} bytes` : "no link");
  ok("the page never shows the storage address of the profile", !/\/storage\/v1\/object\/public\/documents\//.test(home));
  ok("the capability card shows the chosen image with srcset and an 'Illustrative image' label", /srcSet="[^"]*-480\.webp 480w[^"]*-960\.webp 960w/i.test(home.replace(/srcset=/g, "srcSet=")) && /Illustrative image/.test(home));

  // ---- where it is used; delete protection with the records named
  await p.goto(`${BASE}/admin/media/${id1}`, { waitUntil: "load" });
  const usage = await p.locator('[data-testid="usage"]').innerText().catch(() => "");
  ok("the asset page lists the record, its type, the field and live/draft, linking to the editor", /Site settings/.test(usage) && /Capability card: Events and exhibitions/.test(usage) && /live/.test(usage) && (await p.locator('[data-testid="usage"] a[href^="/admin/content/setting/"]').count()) === 1, usage);
  ok("media used by live content cannot be deleted: the button is disabled and the record is named", (await p.getByRole("button", { name: "Delete media" }).isDisabled()) && /cannot be deleted while it is used\. Remove it from Site settings \([^)]*live[^)]*\) first/.test(await p.locator('[data-testid="delete-blocked"]').innerText()), await p.locator('[data-testid="delete-blocked"]').innerText().catch(() => "missing"));

  // ---- search, filters, counts, "unused"
  const cards = async (query) => { await p.goto(`${BASE}/admin/media${query}`, { waitUntil: "load" }); return p.locator(".adm-mcard").evaluateAll((els) => els.map((e) => e.getAttribute("data-id"))); };
  const total = +sql("select count(*) from media_assets");
  ok("search finds an asset by words in its description", JSON.stringify(await cards("?q=kinetic+stand")) === JSON.stringify([id1]) && new RegExp(`1 of ${total} files match`).test(await p.locator('[data-testid="media-count"]').innerText()), await p.locator('[data-testid="media-count"]').innerText());
  ok("search finds an asset by its original file name and by its id", (await cards("?q=camera+original")).includes(bigId) && JSON.stringify(await cards(`?q=${id2}`)) === JSON.stringify([id2]));
  ok("filter: private only", JSON.stringify(await cards("?visibility=private")) === JSON.stringify([privId]));
  ok("filter: documents only", JSON.stringify(await cards("?kind=document")) === JSON.stringify([docId]));
  ok("filter: status", (await cards("?status=preview-portrait")).includes(id2) && !(await cards("?status=preview-portrait")).includes(id1));
  const unused = await cards("?show=unused");
  ok("filter: not used anywhere leaves out the two assets that Site settings uses", !unused.includes(id1) && !unused.includes(docId) && unused.includes(id2) && unused.includes(privId) && unused.length === total - 2, `${unused.length} of ${total}`);
  ok("filter: missing caption lists images without one (never the PDF, never the captioned image)", !(await cards("?show=no-caption")).includes(id1) && !(await cards("?show=no-caption")).includes(docId) && (await cards("?show=no-caption")).includes(id2));
  sql(`update media_assets set alt = '' where id = '${dupId}'`);
  ok("filter: missing alt text", JSON.stringify(await cards("?show=no-alt")) === JSON.stringify([dupId]));
  await cards("");
  const card1 = await p.locator(`.adm-mcard[data-id="${id1}"]`).innerText().catch(() => ""), cardP = await p.locator(`.adm-mcard[data-id="${privId}"]`).innerText().catch(() => "");
  ok("every card shows type, visibility, size and use", /Image: scene/.test(card1) && /Public/.test(card1) && /2400 × 1600 px/.test(card1) && /used in 1 record \(live\)/.test(card1) && /Private/.test(cardP) && /not used/.test(cardP), card1 + " || " + cardP);
  ok("the list says how many files there are and how many are unused", new RegExp(`^${total} files · ${total - 2} not used anywhere · 1 without alt text`).test(await p.locator('[data-testid="media-count"]').innerText()), await p.locator('[data-testid="media-count"]').innerText());

  // ---- replace the file: same id, every reference keeps working, the public page shows the new picture
  { const before = sql(`select storage_path || '|' || alt || '|' || focal_x || '|' || focal_y || '|' || coalesce(caption, '') from media_assets where id = '${id1}'`).split("|");
    const newPic = await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 200, g: 60, b: 20 } } }).jpeg().toBuffer();
    await p.goto(`${BASE}/admin/media/${id1}`, { waitUntil: "load" });
    ok("replacing an asset in use warns and names the records", /used by 1 record[\s\S]*including the live site[\s\S]*Site settings/.test(await p.locator('[data-testid="replace-warning"]').innerText().catch(() => "")));
    await p.locator("#m-replace").setInputFiles({ name: "new-stand.jpg", mimeType: "image/jpeg", buffer: newPic });
    await p.getByRole("button", { name: "Replace file" }).click();
    await p.locator(".adm-alert-ok", { hasText: "Replaced." }).waitFor({ timeout: 20000 }).catch(() => {});
    const after = sql(`select storage_path || '|' || alt || '|' || focal_x || '|' || focal_y || '|' || coalesce(caption, '') || '|' || width || 'x' || height || '|' || variants::text from media_assets where id = '${id1}'`).split("|");
    ok("replace keeps the same id and the alt text, caption and focal point, with the new file's size", after[0] !== before[0] && after.slice(1, 5).join("|") === before.slice(1, 5).join("|") && after[5] === "1200x800" && after[6] === "{480,960,1200}", after.join(" "));
    ok("the old files are removed and the new ones are served", (await fetch(`${MOCK}/storage/v1/object/public/media/${before[0]}-960.webp`)).status === 404 && (await fetch(`${MOCK}/storage/v1/object/public/media/${after[0]}-960.webp`)).status === 200 && sql(`select count(*) from storage.objects where name like '%${before[0].split("/")[1]}%'`) === "0");
    await sleep(800);
    const home2 = await (await fetch(BASE + "/")).text();
    ok("the public page shows the new picture without anyone touching the record", home2.includes(`${after[0]}-960.webp`) && !home2.includes(before[0]));
    const px = await sharp(Buffer.from(await (await fetch(`${MOCK}/storage/v1/object/public/media/${after[0]}-480.webp`)).arrayBuffer())).raw().toBuffer();
    ok("and it really is the new picture (orange, not teal)", px[0] > 150 && px[2] < 90, `${px[0]},${px[1]},${px[2]}`);
    await p.locator("#m-replace").setInputFiles({ name: "not-an-image.pdf", mimeType: "application/pdf", buffer: pdfOk });
    await p.getByRole("button", { name: "Replace file" }).click(); await sleep(1200);
    ok("an image cannot be replaced with a PDF", /This is a PDF, not an image/.test(await alerts()) && sql(`select storage_path from media_assets where id = '${id1}'`) === after[0], await alerts()); }

  // ---- public / private
  await p.goto(`${BASE}/admin/media/${id1}`, { waitUntil: "load" });
  await p.getByRole("button", { name: "Make private" }).click();
  ok("making an asset that is live private warns first and names the pages", /disappears from these pages straight away[\s\S]*Site settings/.test(await p.getByRole("alertdialog").innerText().catch(() => "")));
  await p.getByRole("button", { name: "Keep it public" }).click();
  ok("backing out leaves it public", sql(`select visibility from media_assets where id = '${id1}'`) === "public");
  { const vrow = sql(`select storage_path from media_assets where id = '${id2}'`);
    await p.goto(`${BASE}/admin/media/${id2}`, { waitUntil: "load" });
    await p.getByRole("button", { name: "Make private" }).click();
    await p.locator(".adm-alert-ok", { hasText: "now private" }).waitFor({ timeout: 15000 }).catch(() => {});
    ok("an unused asset becomes private at once: its public address stops working and the files are in the private bucket", sql(`select visibility from media_assets where id = '${id2}'`) === "private" && (await fetch(`${MOCK}/storage/v1/object/public/media/${vrow}-480.webp`)).status === 404 && (await fetch(`${MOCK}/storage/v1/object/public/private/${vrow}-480.webp`)).status !== 200 && sql(`select count(*) from storage.objects where bucket_id = 'private' and name like '${vrow}-%'`) === "2" && sql(`select count(*) from storage.objects where bucket_id = 'media' and name like '${vrow}-%'`) === "0");
    const anon2 = await (await fetch(`${MOCK}/rest/v1/media_assets?select=id&id=eq.${id2}`, { headers: { apikey: keys.anon, Authorization: `Bearer ${keys.anon}` } })).json();
    ok("the public database API no longer lists it", Array.isArray(anon2) && anon2.length === 0);
    await p.goto(`${BASE}/admin/media/${id2}`, { waitUntil: "load" });
    ok("staff still see a preview of the private asset", (await p.locator('div[role="presentation"] img').count()) === 1 && /Private/.test(await p.locator('.adm-sidepanel [data-k="visibility"]').first().innerText()));
    await p.getByRole("button", { name: "Make public" }).click();
    await p.locator(".adm-alert-ok", { hasText: "now public" }).waitFor({ timeout: 15000 }).catch(() => {});
    ok("and it can be made public again", sql(`select visibility from media_assets where id = '${id2}'`) === "public" && (await fetch(`${MOCK}/storage/v1/object/public/media/${vrow}-480.webp`)).status === 200); }

  // ---- delete
  await p.goto(`${BASE}/admin/media/${privId}`, { waitUntil: "load" });
  p.once("dialog", (d) => d.accept()); await p.getByRole("button", { name: "Delete media" }).click(); await p.waitForURL(/\/admin\/media$/, { timeout: 15000 });
  ok("unreferenced media deletes, along with its files", sql(`select count(*) from media_assets where id = '${privId}'`) === "0" && sql(`select count(*) from storage.objects where name like '%${prow.split("/")[1]}%' and bucket_id = 'private'`) === "0");

  // ---- the stated upload limit is the real one: min(what the buckets accept, the app's ceiling); never more than is confirmed
  { const setLimits = async (mode) => (await fetch(`${MOCK}/__mock/media-limits`, { method: "POST", body: JSON.stringify({ mode }) })).json();
    const hint = async () => { await p.goto(BASE + "/admin/media", { waitUntil: "load" }); const el = p.locator('[data-testid="upload-limit"]'); return { text: await el.innerText(), image: +(await el.getAttribute("data-image-limit")), pdf: +(await el.getAttribute("data-pdf-limit")), confirmed: await el.getAttribute("data-confirmed"), caveat: await p.locator('[data-testid="limit-unconfirmed"]').innerText().catch(() => "") }; };
    const mb = (n) => (n / 1048576).toFixed(1) + " MB";
    const rows = () => sql("select count(*) from media_assets"), waiting = () => sql("select count(*) from storage.objects where bucket_id = 'private' and name like 'incoming/%'");
    try {
      await setLimits("ok");
      const bucket = +sql("select file_size_limit from storage.buckets where id = 'private'"), docs = +sql("select file_size_limit from storage.buckets where id = 'documents'");
      const h = await hint();
      ok("limits readable: the uploader states min(bucket, 25 MB) and marks it confirmed", h.confirmed === "yes" && h.image === Math.min(bucket, 25 * 1048576) && h.pdf === Math.min(bucket, docs, 25 * 1048576) && h.text.includes(`up to ${mb(h.image)}`) && h.caveat === "", JSON.stringify(h));

      for (const mode of ["missing", "error"]) {
        await setLimits(mode);
        const u = await hint();
        ok(`limits ${mode}: the uploader falls back to 15 MB, says it could not be confirmed, and does not advertise 25 MB as the limit`, u.confirmed === "no" && u.image === 15 * 1048576 && u.pdf === 15 * 1048576 && /up to 15\.0 MB/.test(u.text) && !/25\.0 MB/.test(u.text) && /could not be confirmed/.test(u.caveat) && /15\.0 MB/.test(u.caveat), JSON.stringify(u));
      }
      // still "error": a 16 MB image is refused in the browser, before anything is sent
      const before = rows(), n = calls.length;
      await p.selectOption("#up-kind", "scene"); await p.fill("#up-alt", "Too large while unconfirmed");
      await p.locator("#up-file").setInputFiles({ name: "sixteen.png", mimeType: "image/png", buffer: Buffer.concat([small, Buffer.alloc(16 * 1024 * 1024)]) });
      const early = await p.locator('[data-testid="too-large"]').innerText({ timeout: 10000 }).catch(() => "");
      ok("an oversized file is refused as soon as it is chosen, with the effective limit stated", /That file is 16\.\d MB\. The limit for images is 15\.0 MB\./.test(early) && /could not be confirmed/.test(early) && /Nothing was uploaded/.test(early), early);
      await p.getByRole("button", { name: "Upload", exact: true }).click(); await sleep(1500);
      ok("pressing Upload sends nothing and saves nothing", calls.length === n && rows() === before && waiting() === "0", calls.slice(n).join(","));
      const signed = await p.evaluate(async () => { const r = await fetch("/api/admin/media/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ size: 16 * 1024 * 1024, document: false }) }); return { status: r.status, body: await r.json() }; });
      ok("the server refuses it as well (the browser is not trusted), with the same limit", signed.status === 413 && signed.body.limit === 15 * 1048576 && signed.body.confirmed === false && /The limit for images is 15\.0 MB/.test(signed.body.error) && waiting() === "0", JSON.stringify(signed));
      const pageId = sql("select id from media_assets where kind <> 'document' order by created_at limit 1");
      await p.goto(`${BASE}/admin/media/${pageId}`, { waitUntil: "load" });
      ok("\"Replace file\" states the same limit", /At most 15\.0 MB\..*could not be confirmed/.test(await p.locator('[data-testid="replace-limit"]').innerText()), await p.locator('[data-testid="replace-limit"]').innerText().catch(() => "missing"));
    } finally { await setLimits("ok"); }

    // ---- a failed direct upload or a failed ingest: said plainly, retryable where a retry can work, and nothing is left behind
    const startLarge = async (alt) => { await p.goto(BASE + "/admin/media", { waitUntil: "load" }); await p.selectOption("#up-kind", "scene"); await p.selectOption("#up-status", "concept"); await p.fill("#up-alt", alt); await p.locator("#up-file").setInputFiles({ name: "retry-me.jpg", mimeType: "image/jpeg", buffer: camera }); await p.getByRole("button", { name: "Upload", exact: true }).click(); await p.locator(".adm-xfer .adm-alert-error").waitFor({ timeout: 45000 }).catch(() => {}); await sleep(1200); };
    const xfer = async () => ({ text: await p.locator(".adm-xfer .adm-alert-error").innerText().catch(() => ""), retry: await p.locator(".adm-xfer").getByRole("button", { name: "Try again" }).count() });
    const before = rows();
    const PUT = "**/storage/v1/object/upload/sign/**";
    const cors = { "Access-Control-Allow-Origin": "*" };
    await p.route(PUT, (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 400, headers: cors, contentType: "application/json", body: JSON.stringify({ statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" }) }) : route.continue()));
    await startLarge("Storage says too large");
    { const x = await xfer(); ok("storage refusing the file as too large (HTTP 400 carrying 413) is explained with the limit, and no pointless retry is offered", /Storage refused the file because it is too large \(the limit is \d+\.\d MB\)\. Nothing was saved/.test(x.text) && x.retry === 0 && rows() === before && waiting() === "0", JSON.stringify(x)); }
    await p.unroute(PUT);
    await p.route(PUT, (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 500, headers: cors, contentType: "application/json", body: "{}" }) : route.continue()));
    await startLarge("Storage is down");
    { const x = await xfer(); ok("a failed direct upload shows a clear message with Try again, and leaves no row and no waiting file", /Storage did not accept the file \(error 500\)\. Nothing was saved\. Try again/.test(x.text) && x.retry === 1 && rows() === before && waiting() === "0", JSON.stringify(x) + ` rows=${rows()} waiting=${waiting()}`); }
    await p.unroute(PUT);
    const INGEST = "**/api/admin/media/ingest";
    await p.route(INGEST, (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad gateway</h1>" }));
    await startLarge("Ingest never answered");
    { const x = await xfer(); ok("a failed ingest shows a clear message with Try again, and leaves no row and no waiting file", /The upload failed\. Nothing was saved\. Please try again/.test(x.text) && x.retry === 1 && rows() === before && waiting() === "0", JSON.stringify(x) + ` rows=${rows()} waiting=${waiting()}`); }
    await p.unroute(INGEST);
    await p.locator(".adm-xfer").getByRole("button", { name: "Try again" }).click();
    await p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 45000 }).catch(() => {});
    ok("Try again then completes the same upload: exactly one new row, nothing waiting", /\/admin\/media\/retry-me-[a-z0-9]{6}$/.test(p.url()) && +rows() === +before + 1 && waiting() === "0", p.url() + ` rows=${rows()}`);
  }

  // ---- review note: an image marked REAL that may be a stock picture (never reclassified automatically)
  { const pic = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#3a6f8f" } }).jpeg().toBuffer();
    await upload({ name: "shutterstock_1234567890.jpg", mimeType: "image/jpeg", buffer: pic }, { status: "real", alt: "Reception desk with a screen" });
    await p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 15000 }).catch(() => {});
    const sid = p.url().split("/").pop();
    const note = p.locator('[data-testid="stock-review"]');
    ok("the asset page warns that a 'real' image may be stock, and says the evidence is a filename hint only", (await note.getAttribute("data-evidence").catch(() => "")) === "filename" && /Filename hint only/.test(await note.innerText()) && /shutterstock/.test(await note.innerText()) && /Nothing is changed automatically/.test(await note.innerText()), await note.innerText().catch(() => "missing"));
    await p.fill("#m-licence", "Unsplash License");
    ok("a licence naming a stock library is labelled as evidence from the file's details", (await note.getAttribute("data-evidence")) === "field" && /the licence names Unsplash/.test(await note.innerText()), await note.innerText().catch(() => "missing"));
    await p.fill("#m-licence", "");
    await p.selectOption("#m-status", "stock");
    ok("the note goes away once the editor sets the status to stock", (await note.count()) === 0);
    ok("nothing was reclassified by the check itself", sql(`select status from media_assets where id = '${sid}'`) === "real");
    const listed = await cards("?show=stock-check");
    ok("the library can list images marked real that may be stock, with the evidence on the card", listed.includes(sid) && /filename hint only/.test(await p.locator(`.adm-mcard[data-id="${sid}"] [data-k="stock-check"]`).innerText().catch(() => "")), listed.join(","));
    await p.goto(BASE + "/admin/health", { waitUntil: "load" });
    await p.getByRole("searchbox", { name: "Search issues" }).fill("stock picture"); await sleep(500);
    const issue = p.locator('li[data-code="media.stock_as_real"]').filter({ hasText: "filename hint only" }).first();
    ok("Content Health lists it as a recommended review with a link to the file", (await issue.getAttribute("data-severity").catch(() => "")) === "recommended" && (await issue.locator(`a[href="/admin/media/${sid}#m-status"]`).count()) === 1, await issue.innerText().catch(() => "missing"));
  }

  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  await p.screenshot({ path: "/tmp/claude-0/adm/media-library.png" });
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
