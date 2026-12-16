import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { checkPdf, contentHash, processImage, UploadError } from "./media-process.ts";

// Showroom assets are cut-outs: the background must stay transparent, and an animated WebP must stay animated, through
// processing (first upload AND replacement go through the same processImage).
const alphaOf = async (buf: Buffer, x: number, y: number, page = 0) => {
  const { data, info } = await sharp(buf, { page }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return data[(y * info.width + x) * info.channels + 3];
};
const cutout = () => sharp({ create: { width: 900, height: 700, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: { create: { width: 300, height: 300, channels: 4, background: { r: 140, g: 240, b: 250, alpha: 1 } } }, left: 300, top: 200 }]);
const animation = (w = 240, h = 220, n = 4) => {
  const frames = Buffer.alloc(w * h * 4 * n); // transparent everywhere, one opaque block that moves each frame
  for (let f = 0; f < n; f++) for (let y = 60; y < 160; y++) for (let x = 20 + f * 30; x < 80 + f * 30; x++) { const o = (f * h * w + y * w + x) * 4; frames[o] = 200; frames[o + 1] = 40; frames[o + 2] = 40; frames[o + 3] = 255; }
  return sharp(frames, { raw: { width: w, height: h * n, channels: 4, pageHeight: h } }).webp({ loop: 0, delay: Array(n).fill(120), lossless: true }).toBuffer();
};

test("a transparent PNG keeps its alpha channel in every variant", async () => {
  const out = await processImage(await cutout().png().toBuffer());
  assert.deepEqual([out.width, out.height, out.animated ?? false], [900, 700, false]);
  assert.deepEqual(out.variants.map((v) => v.width), [480, 900]);
  for (const v of out.variants) {
    const m = await sharp(v.data).metadata();
    assert.equal(m.format, "webp"); assert.equal(m.hasAlpha, true);
    assert.equal(await alphaOf(v.data, 2, 2), 0, "corner stays transparent");
    assert.equal(await alphaOf(v.data, Math.round(v.width / 2), Math.round((v.width / 900) * 350)), 255, "subject stays opaque");
  }
  assert.equal(out.original.type, "image/png");
});

test("a transparent still WebP stays a transparent still", async () => {
  const out = await processImage(await cutout().webp({ lossless: true }).toBuffer());
  const big = out.variants[out.variants.length - 1].data, m = await sharp(big, { animated: true }).metadata();
  assert.equal(m.pages ?? 1, 1); assert.equal(m.hasAlpha, true); assert.equal(await alphaOf(big, 2, 2), 0);
});

test("an animated transparent WebP keeps every frame, its timing and its transparency", async () => {
  const src = await animation();
  const out = await processImage(src);
  assert.equal(out.animated, true); assert.deepEqual([out.width, out.height], [240, 220]); assert.equal(out.variants.length, 1);
  const m = await sharp(out.variants[0].data, { animated: true }).metadata();
  assert.equal(m.pages, 4); assert.equal(m.pageHeight, 220); assert.equal(m.hasAlpha, true); assert.equal(m.loop, 0);
  assert.deepEqual(m.delay, [120, 120, 120, 120]);
  for (const page of [0, 3]) assert.equal(await alphaOf(out.variants[0].data, 2, 2, page), 0, `frame ${page} corner stays transparent`);
  assert.equal(await alphaOf(out.variants[0].data, 50, 100, 0), 255); assert.equal(await alphaOf(out.variants[0].data, 50, 100, 3), 0, "the block has moved on by the last frame: frames are not merged");
  assert.equal(out.original.data, src, "the untouched upload is what gets kept privately");
});

test("the showroom fixture (12 frames) survives as an animation", async () => {
  const out = await processImage(readFileSync(new URL("../../../scripts/test/fixtures/test-anim-transparent.webp", import.meta.url)));
  const m = await sharp(out.variants[0].data, { animated: true }).metadata();
  assert.equal(out.animated, true); assert.equal(m.pages, 12); assert.equal(m.hasAlpha, true);
});

test("an opaque photo gets no alpha channel and is never upscaled", async () => {
  const out = await processImage(await sharp({ create: { width: 700, height: 500, channels: 3, background: "#aa3366" } }).jpeg().toBuffer());
  assert.deepEqual(out.variants.map((v) => v.width), [480, 700]);
  assert.equal((await sharp(out.variants[1].data).metadata()).hasAlpha, false);
});

test("wrong content is refused by signature with a plain message; the hash identifies the same bytes", async () => {
  await assert.rejects(processImage(Buffer.from("MZ\u0090\u0000 not an image")), (e: unknown) => e instanceof UploadError && /Only JPEG, PNG and WebP/.test(e.message));
  await assert.rejects(processImage(Buffer.from("%PDF-1.4\n")), UploadError);
  assert.throws(() => checkPdf(Buffer.from("\u0089PNG\r\n\u001a\n", "latin1")), /not a PDF/);
  const a = Buffer.from("same bytes"), b = Buffer.from("same bytes");
  assert.equal(contentHash(a), contentHash(b)); assert.match(contentHash(a), /^[0-9a-f]{64}$/); assert.notEqual(contentHash(a), contentHash(Buffer.from("other bytes")));
});
