import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_QUEUE, initialQueue, nextToUpload, queueReducer, summary, type QAction } from "./media-queue.ts";

const f = (n: number, mime = "image/jpeg", extra = {}) => ({ key: "k" + n, name: `file${n}.jpg`, size: 1000 + n, mime, ...extra });
const run = (...a: QAction[]) => a.reduce(queueReducer, initialQueue);

test("files wait for their own description; PDFs need none", () => {
  const s = run({ type: "add", files: [f(1), f(2, "application/pdf")] });
  assert.deepEqual(s.items.map((i) => i.status), ["awaiting", "ready"]);
  assert.equal(s.items[1].fields.kind, "document");
  const s2 = queueReducer(s, { type: "edit", key: "k1", patch: { alt: "A stage" } });
  assert.equal(s2.items[0].status, "ready");
  assert.equal(queueReducer(s2, { type: "edit", key: "k1", patch: { alt: "  " } }).items[0].status, "awaiting");
});
test("metadata stays with its own file (no cross-contamination) and apply-to-all never copies alt text", () => {
  let s = run({ type: "add", files: [f(1), f(2)] }, { type: "edit", key: "k1", patch: { alt: "One", credit: "Photographer A" } });
  s = queueReducer(s, { type: "edit", key: "k2", patch: { alt: "Two" } });
  s = queueReducer(s, { type: "applyAll", patch: { licence: "Supplied by Enginious", alt: "WRONG", visibility: "private" } });
  assert.deepEqual(s.items.map((i) => [i.fields.alt, i.fields.credit, i.fields.licence, i.fields.visibility]), [["One", "Photographer A", "Supplied by Enginious", "private"], ["Two", "", "Supplied by Enginious", "private"]]);
});
test("too-large files are never ready; the queue is capped", () => {
  const s = run({ type: "add", files: [f(1, "image/jpeg", { tooLarge: "Too big." })] }, { type: "edit", key: "k1", patch: { alt: "x" } });
  assert.equal(s.items[0].status, "awaiting");
  const many = run({ type: "add", files: Array.from({ length: MAX_QUEUE + 5 }, (_, i) => f(i)) });
  assert.equal(many.items.length, MAX_QUEUE);
});
test("upload, failure, retry and removal each touch only their own row; uploads are not editable or removable mid-flight", () => {
  let s = run({ type: "add", files: [f(1), f(2), f(3)] });
  for (const k of ["k1", "k2", "k3"]) s = queueReducer(s, { type: "edit", key: k, patch: { alt: "a " + k } });
  assert.equal(nextToUpload(s)!.key, "k1");
  s = queueReducer(s, { type: "start", key: "k1" });
  assert.equal(queueReducer(s, { type: "remove", key: "k1" }).items.length, 3, "cannot remove a file while it uploads");
  assert.equal(queueReducer(s, { type: "edit", key: "k1", patch: { alt: "changed" } }).items[0].fields.alt, "a k1");
  s = queueReducer(s, { type: "uploaded", key: "k1", mediaId: "m1" });
  s = queueReducer(s, { type: "start", key: "k2" });
  s = queueReducer(s, { type: "failed", key: "k2", error: "Network lost" });
  assert.deepEqual(summary(s), { total: 3, uploaded: 1, failed: 1, ready: 1, awaiting: 0, uploading: 0 });
  assert.equal(nextToUpload(s)!.key, "k3", "a failure does not stop the next file");
  s = queueReducer(s, { type: "retry", key: "k2" });
  assert.equal(s.items[1].status, "ready");
  assert.equal(s.items[0].status, "uploaded", "retry never re-sends a successful file");
  s = queueReducer(s, { type: "remove", key: "k3" });
  assert.equal(s.items.length, 2);
});
test("the same file chosen twice is flagged against its first copy", () => {
  const s = run({ type: "add", files: [f(1)] }, { type: "add", files: [{ ...f(1), key: "again" }] });
  assert.equal(s.items[1].sameBatchAs, "k1");
});
