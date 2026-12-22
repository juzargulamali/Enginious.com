import { test } from "node:test";
import assert from "node:assert/strict";
import { BULK_MAX, bulkKind } from "./bulk.ts";

test("bulk outcomes are named without guessing from success alone", () => {
  assert.equal(bulkKind({ ok: true, message: "Published." }), "done");
  assert.equal(bulkKind({ ok: true, message: "Already live; nothing to publish." }), "unchanged");
  assert.equal(bulkKind({ ok: true, message: "Already had this tag; unchanged." }), "unchanged");
  assert.equal(bulkKind({ ok: false, message: "Archived: restore it first." }), "skipped");
  assert.equal(bulkKind({ ok: false, message: "Category is required to publish." }), "failed");
  assert.equal(bulkKind({ ok: false }), "failed");
  assert.equal(BULK_MAX, 50);
});
