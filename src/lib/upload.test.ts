import test from "node:test";
import assert from "node:assert/strict";
import { hasBlockedExtension, LEGACY_LIMITS, limitCaveat, limitsFromRpc, MAX_IMAGE_BYTES, MAX_PDF_BYTES, safeDisplayName, SMALL_UPLOAD_BYTES, sniffType, storageRefusal, tooLargeMessage, uploadLimit } from "./upload.ts";

const bytes = (...a: number[]) => new Uint8Array(a);

test("file type comes from the signature, not the name", () => {
  assert.equal(sniffType(bytes(0xff, 0xd8, 0xff, 0xe0, 0)), "image/jpeg");
  assert.equal(sniffType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)), "image/png");
  assert.equal(sniffType(new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ")), "image/webp");
  assert.equal(sniffType(new TextEncoder().encode("%PDF-1.7\n")), "application/pdf");
});

test("executables, scripts, svg and html are not recognised", () => {
  assert.equal(sniffType(new TextEncoder().encode("MZ\u0090\u0000")), null);
  assert.equal(sniffType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")), null);
  assert.equal(sniffType(new TextEncoder().encode("<html><script>alert(1)</script></html>")), null);
  assert.equal(sniffType(new TextEncoder().encode("#!/bin/sh\nrm -rf /")), null);
  assert.equal(sniffType(new Uint8Array(0)), null);
});

test("a disguised file is judged by content: svg renamed .jpg is still rejected", () => {
  assert.equal(sniffType(new TextEncoder().encode("<?xml version='1.0'?><svg/>")), null);
});

test("blocked extensions", () => {
  for (const n of ["a.exe", "b.SVG", "c.html", "d.js", "e.php", "f.sh"]) assert.equal(hasBlockedExtension(n), true, n);
  for (const n of ["a.pdf", "b.png", "c.jpeg", "d.webp"]) assert.equal(hasBlockedExtension(n), false, n);
});

test("display names are stripped of paths and control characters", () => {
  assert.equal(safeDisplayName("../../etc/passwd"), "passwd");
  assert.equal(safeDisplayName("C:\\Users\\x\\brief.pdf"), "brief.pdf");
  assert.equal(safeDisplayName("a\u0000b\nc.pdf"), "abc.pdf");
  assert.equal(safeDisplayName("   "), "file");
});

// ---- the effective upload limit: min(app ceiling, what the buckets accept), never more than is confirmed
const MB = 1024 * 1024;

test("limits: read from cms_media_limits() when it answers (after the migration: 25 MB)", () => {
  const l = limitsFromRpc({ data: { media: 4 * MB, private: 25 * MB, documents: 25 * MB }, error: null });
  assert.deepEqual(l, { private: 25 * MB, documents: 25 * MB, confirmed: true, raised: true });
  assert.equal(uploadLimit(false, l), 25 * MB);
  assert.equal(uploadLimit(true, l), 25 * MB);
  assert.equal(limitCaveat(l), "");
});

test("limits: function missing (before the migration) falls back to 15 MB and says it is not confirmed", () => {
  const l = limitsFromRpc({ data: null, error: { code: "PGRST202", message: "Could not find the function public.cms_media_limits" } });
  assert.deepEqual(l, LEGACY_LIMITS);
  assert.equal(l.confirmed, false);
  assert.equal(uploadLimit(false, l), 15 * MB);
  assert.equal(uploadLimit(true, l), 15 * MB);
  assert.match(limitCaveat(l), /could not be confirmed/);
  assert.match(limitCaveat(l), /15\.0 MB/);
});

test("limits: an error, an empty answer or an unusable shape is never read as the larger limit", () => {
  for (const res of [{ data: null, error: { message: "timeout" } }, { data: { private: 25 * MB, documents: 25 * MB }, error: { message: "half an answer" } }, { data: null, error: null }, { data: {}, error: null },
    { data: { private: "26214400", documents: 26214400 }, error: null }, { data: { private: 25 * MB }, error: null }, { data: { private: 0, documents: -1 }, error: null }, { data: { private: NaN, documents: Infinity }, error: null }, { data: "26214400", error: null }, null, undefined]) {
    const l = limitsFromRpc(res as never);
    assert.equal(l.confirmed, false, JSON.stringify(res));
    assert.equal(uploadLimit(false, l), 15 * MB);
    assert.equal(uploadLimit(true, l), 15 * MB);
  }
  assert.equal(uploadLimit(false), 15 * MB, "no limits given: the default is the unconfirmed earlier limit, never the app ceiling");
});

test("limits: a bucket smaller than the app's ceiling wins, a larger one does not raise the ceiling", () => {
  const hosted = limitsFromRpc({ data: { private: 15 * MB, documents: 15 * MB }, error: null });
  assert.deepEqual([hosted.confirmed, hosted.raised, uploadLimit(false, hosted), uploadLimit(true, hosted)], [true, false, 15 * MB, 15 * MB]);
  const tight = limitsFromRpc({ data: { private: 20 * MB, documents: 6 * MB }, error: null });
  assert.equal(uploadLimit(false, tight), 20 * MB, "images are limited by the private bucket (the original is kept there)");
  assert.equal(uploadLimit(true, tight), 6 * MB, "a PDF may go to either bucket, so the smaller one decides");
  const generous = limitsFromRpc({ data: { private: 50 * MB, documents: 50 * MB }, error: null });
  assert.equal(uploadLimit(false, generous), MAX_IMAGE_BYTES);
  assert.equal(uploadLimit(true, generous), MAX_PDF_BYTES);
  assert.ok(SMALL_UPLOAD_BYTES < 4.5 * MB, "the small route stays under the platform's request-body cap");
});

test("oversize refusal: the message states the file size and the limit that really applies", () => {
  const confirmed25 = limitsFromRpc({ data: { private: 25 * MB, documents: 25 * MB }, error: null });
  const over = tooLargeMessage(26.5 * MB, false, confirmed25);
  assert.match(over, /^That file is 26\.5 MB\. The limit for images is 25\.0 MB\. Export a smaller version/);
  assert.doesNotMatch(over, /confirmed|at present/);

  const unconfirmed = tooLargeMessage(20 * MB, false, LEGACY_LIMITS);
  assert.match(unconfirmed, /^That file is 20\.0 MB\. The limit for images is 15\.0 MB\./);
  assert.match(unconfirmed, /could not be confirmed/);
  assert.equal(tooLargeMessage(20 * MB, false), unconfirmed, "the default never assumes the larger limit");

  const hosted = tooLargeMessage(20 * MB, true, limitsFromRpc({ data: { private: 15 * MB, documents: 15 * MB }, error: null }));
  assert.match(hosted, /^That file is 20\.0 MB\. The limit for PDF documents is 15\.0 MB\. That is what storage accepts at present\. Export a smaller PDF\.$/);
  assert.doesNotMatch(hosted, /could not be confirmed/);
});

test("a refused direct upload is explained, and only a retry that can work is offered", () => {
  const a = storageRefusal(413, {}, 15 * MB);
  assert.match(a.message, /too large \(the limit is 15\.0 MB\)\. Nothing was saved/); assert.equal(a.canRetry, false);
  const b = storageRefusal(400, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" }, 15 * MB);
  assert.match(b.message, /too large \(the limit is 15\.0 MB\)/); assert.equal(b.canRetry, false);
  assert.equal(storageRefusal(415, {}).canRetry, false);
  const c = storageRefusal(400, { statusCode: "403", error: "InvalidSignature", message: "Invalid or expired upload token" });
  assert.match(c.message, /expired|permission/); assert.equal(c.canRetry, true);
  const d = storageRefusal(500, null);
  assert.match(d.message, /error 500\)\. Nothing was saved\. Try again/); assert.equal(d.canRetry, true);
});
