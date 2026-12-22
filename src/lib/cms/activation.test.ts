import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SELECTED, initialReview, reviewReducer, sameReviewed, selectionError, summarise, type ReviewRow } from "./activation.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (n: number, reasons: string[] = []): ReviewRow => ({ id: id(n), title: "C" + n, version: 1, sort_order: n, featured: false, reasons: reasons.map((text) => ({ field: null, text })) });

test("selection ids: zero, one, 50, 51, duplicates, malformed, wrong type", () => {
  assert.match(selectionError("client", [])!, /at least one/);
  assert.equal(selectionError("client", [id(1)]), null);
  assert.equal(selectionError("client", Array.from({ length: MAX_SELECTED }, (_, i) => id(i))), null);
  assert.match(selectionError("client", Array.from({ length: 51 }, (_, i) => id(i)))!, /at most 50/);
  assert.match(selectionError("client", [id(1), id(1).toUpperCase()])!, /twice/);
  assert.match(selectionError("client", ["", id(2)])!, /invalid/);
  assert.match(selectionError("client", [123 as never])!, /invalid/);
  assert.match(selectionError("client", "x")!, /at least one/);
  assert.match(selectionError("project", [id(1)])!, /Clients only/);
});

test("35 inputs: 27 blocked records with 28 reasons are 27 records and 28 reasons, one record has two reasons", () => {
  const rows = Array.from({ length: 35 }, (_, i) => row(i + 1, i < 27 ? (i === 0 ? ["no name permission", "bad link"] : ["no name permission"]) : []));
  const s = summarise(rows);
  assert.deepEqual(s, { reviewed: 35, blockedRecords: 27, reasons: 28, passed: 8 });
  assert.equal(summarise([row(1)]).blockedRecords, 0);
});

test("the reviewed list must match exactly", () => {
  const cur = [row(1), row(2)];
  assert.ok(sameReviewed(cur, JSON.parse(JSON.stringify(cur))));
  assert.ok(!sameReviewed(cur, [row(1)]));
  assert.ok(!sameReviewed(cur, [row(2), row(1)]));
  assert.ok(!sameReviewed(cur, [{ ...row(1), version: 2 }, row(2)]));
  assert.ok(!sameReviewed(cur, [{ ...row(1), sort_order: 9 }, row(2)]));
  assert.ok(!sameReviewed(cur, [{ ...row(1), featured: true }, row(2)]));
  assert.ok(!sameReviewed(cur, null));
});

test("review state: open, approve, publish; blocked rows cannot be approved", () => {
  let s = reviewReducer(initialReview, { type: "check", scope: "selected" });
  assert.equal(s.phase, "checking");
  s = reviewReducer(s, { type: "checked", epoch: s.epoch, rows: [row(1, ["x"])] });
  assert.equal(s.phase, "reviewed"); s = reviewReducer(s, { type: "approve", value: true }); assert.equal(s.approved, false);
  s = reviewReducer(s, { type: "publish" }); assert.equal(s.phase, "reviewed");
  s = reviewReducer(initialReview, { type: "check", scope: "all" }); s = reviewReducer(s, { type: "checked", epoch: s.epoch, rows: [row(1)] });
  s = reviewReducer(s, { type: "publish" }); assert.equal(s.phase, "reviewed", "needs approval first");
  s = reviewReducer(s, { type: "approve", value: true }); s = reviewReducer(s, { type: "publish" }); assert.equal(s.phase, "publishing");
  s = reviewReducer(s, { type: "published", epoch: s.epoch, count: 1 }); assert.equal(s.phase, "done"); assert.equal(s.published, 1);
});

test("a selection change discards an open review, and late responses from the old epoch are ignored", () => {
  let s = reviewReducer(initialReview, { type: "check", scope: "all" });
  const e = s.epoch;
  s = reviewReducer(s, { type: "reset" });                                   // a client was ticked
  const late = reviewReducer(s, { type: "checked", epoch: e, rows: [row(1)] });
  assert.equal(late.phase, "idle", "late preview must not resurrect the full review");
  assert.deepEqual(late.rows, []);
  // approved, then the selection changes before publishing: approval is gone
  s = reviewReducer(initialReview, { type: "check", scope: "all" }); s = reviewReducer(s, { type: "checked", epoch: s.epoch, rows: [row(1)] }); s = reviewReducer(s, { type: "approve", value: true });
  s = reviewReducer(s, { type: "reset" }); assert.equal(s.approved, false); assert.equal(reviewReducer(s, { type: "publish" }).phase, "idle");
  // a response arriving after publish was requested under an old epoch
  s = reviewReducer(initialReview, { type: "check", scope: "selected" }); s = reviewReducer(s, { type: "checked", epoch: s.epoch, rows: [row(1)] }); s = reviewReducer(s, { type: "approve", value: true }); s = reviewReducer(s, { type: "publish" });
  const old = s.epoch; s = reviewReducer(s, { type: "reset" });
  assert.equal(reviewReducer(s, { type: "published", epoch: old, count: 1 }).phase, "idle");
  // clearing and reselecting starts from nothing
  s = reviewReducer(s, { type: "check", scope: "selected" }); assert.deepEqual(s.rows, []); assert.equal(s.approved, false);
});

import { importBlock } from "./activation.ts";
test("repeat import is blocked after adoption or a prior import (finding 10)", () => {
  assert.equal(importBlock({ adopted: false, importedBefore: false }), null);
  assert.match(importBlock({ adopted: true, importedBefore: true })!, /already published from the CMS/);
  assert.match(importBlock({ adopted: false, importedBefore: true })!, /already run/);
});
