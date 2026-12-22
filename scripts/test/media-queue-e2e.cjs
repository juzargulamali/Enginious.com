// Browser tests for finding 12 (staged multi-file upload queue) against the LOCAL stand-in with real storage policies. Synthetic images only.
//   bash scripts/test/e2e.sh media-queue-e2e
const { chromium } = require("playwright");
const sharp = require("sharp");
const { sql } = require("./lib-fixtures.cjs");
const BASE = process.argv[2] || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { if (c) { pass++; console.log("  PASS " + n); } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
const count = () => Number(sql("select count(*) from media_assets"));

(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "editor@test.local"); await p.fill("#password", "correct-horse-battery"); await p.click('button[type="submit"]'); await sleep(1500);
  const img = (c) => sharp({ create: { width: 600, height: 400, channels: 3, background: c } }).jpeg().toBuffer();
  const png = await sharp({ create: { width: 500, height: 300, channels: 3, background: "#336699" } }).png().toBuffer();
  const a = await img("#aa3366"), c = await img("#33aa66");
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n");
  const bad = Buffer.from("this is not an image at all");
  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  const before = count();
  await p.locator("#up-file").setInputFiles([
    { name: "one.jpg", mimeType: "image/jpeg", buffer: a }, { name: "two.png", mimeType: "image/png", buffer: png },
    { name: "three.jpg", mimeType: "image/jpeg", buffer: c }, { name: "profile.pdf", mimeType: "application/pdf", buffer: pdf },
    { name: "fake.jpg", mimeType: "image/jpeg", buffer: bad },
  ]);
  await p.waitForSelector("[data-media-queue]");
  const items = p.locator("[data-q-item]");
  ok("a visible queue lists every selected file with its own state", (await items.count()) === 5 && (await p.locator('[data-q-item="awaiting"]').count()) === 4 && (await p.locator('[data-q-item="ready"]').count()) === 1);
  ok("nothing is uploaded on selection", count() === before);
  const row = (name) => p.locator(`[data-q-name="${name}"]`);
  // Per-file metadata: different description, rights and visibility per file; one attempt at the wrong file's text is corrected.
  await row("one.jpg").locator("[data-q-alt]").fill("Stage with blue light");
  await row("two.png").locator("[data-q-alt]").fill("Wrong text for another file");
  await row("two.png").locator("[data-q-alt]").fill("Entrance arch");
  await row("three.jpg").locator("[data-q-alt]").fill("Private rehearsal");
  await row("three.jpg").locator("select").nth(2).selectOption("private");
  await row("one.jpg").locator('input[type=text]').nth(1).fill("Photographer A");
  await row("fake.jpg").locator("[data-q-alt]").fill("Not really an image");
  ok("files with a description become ready; the PDF needs none", (await p.locator('[data-q-item="ready"]').count()) === 5);
  // Remove one file before sending.
  await row("fake.jpg").locator("[data-q-remove]").click();
  ok("a file can be removed before upload", (await items.count()) === 4 && count() === before);
  // Mixed batch plus a bad one added back: re-add via a second selection is not offered mid-queue; keep fake to test failure instead.
  await p.locator("[data-q-start]").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-q-item="uploaded"]').length === 4, null, { timeout: 90000 });
  ok("four files uploaded one by one", count() === before + 4);
  const rows = sql("select title||'|'||coalesce(alt,'')||'|'||visibility||'|'||coalesce(credit,'') from media_assets order by created_at desc limit 4");
  ok("each asset kept its own alt text, visibility and credit", /Entrance arch/.test(rows) && /Private rehearsal\|private/.test(rows) && /Stage with blue light\|public\|Photographer A/.test(rows) && !/Wrong text/.test(rows), rows);
  ok("summary reports the outcome", /4 uploaded · 0 failed · 0 not sent yet\. All files uploaded\./.test(await p.locator("[data-q-summary]").innerText()), await p.locator("[data-q-summary]").innerText());
  // Failure and retry: a file whose bytes are not an image fails alone.
  await p.reload({ waitUntil: "load" });
  await p.locator("#up-file").setInputFiles([{ name: "ok.jpg", mimeType: "image/jpeg", buffer: await img("#884400") }, { name: "broken.jpg", mimeType: "image/jpeg", buffer: bad }]);
  await p.waitForSelector("[data-media-queue]");
  await row("ok.jpg").locator("[data-q-alt]").fill("Works"); await row("broken.jpg").locator("[data-q-alt]").fill("Broken");
  const b2 = count();
  await p.locator("[data-q-start]").click();
  await p.waitForSelector('[data-q-item="failed"]', { timeout: 60000 }); await p.waitForSelector('[data-q-item="uploaded"]', { timeout: 60000 });
  ok("a failed file does not stop the others, and says why", count() === b2 + 1 && (await row("broken.jpg").locator("[data-q-error]").count()) === 1, await p.locator("[data-q-summary]").innerText());
  ok("failed file is retryable on its own; the uploaded one is not re-sent", (await row("broken.jpg").locator("[data-q-retry]").count()) === 1 && (await row("ok.jpg").locator("[data-q-retry]").count()) === 0);
  await row("broken.jpg").locator("[data-q-retry]").click();
  ok("retry returns the file to ready without sending anything yet", (await row("broken.jpg").getAttribute("data-q-item")) === "awaiting" || (await row("broken.jpg").getAttribute("data-q-item")) === "ready");
  ok("summary after the failure counts one uploaded", /1 uploaded/.test(await p.locator("[data-q-summary]").innerText()));
  // Duplicates are flagged (the same bytes uploaded above).
  await p.reload({ waitUntil: "load" });
  await p.locator("#up-file").setInputFiles([{ name: "again.jpg", mimeType: "image/jpeg", buffer: a }, { name: "again2.jpg", mimeType: "image/jpeg", buffer: a }]);
  await p.waitForSelector("[data-media-queue]"); await sleep(2500);
  ok("a file already in the library is flagged, not blocked", (await p.locator("[data-q-dup]").count()) >= 1);
  ok("the same file twice in one queue is flagged", (await p.locator("[data-q-same]").count()) === 1);
  // Single file path is unchanged.
  await p.reload({ waitUntil: "load" });
  await p.locator("#up-file").setInputFiles({ name: "solo.png", mimeType: "image/png", buffer: png });
  ok("one file still uses the ordinary form", (await p.locator("[data-media-queue]").count()) === 0 && (await p.locator("#up-alt").count()) === 1);
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
