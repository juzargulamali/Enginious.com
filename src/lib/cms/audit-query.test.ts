import { test } from "node:test";
import assert from "node:assert/strict";
import { auditActive, auditPages, parseAudit } from "./audit-query.ts";

test("date range is inclusive of both days and in UTC", () => {
  const f = parseAudit({ from: "2026-03-01", to: "2026-03-02" });
  assert.equal(f.fromIso, "2026-03-01T00:00:00.000Z");
  assert.equal(f.toIso, "2026-03-03T00:00:00.000Z", "exclusive bound is the start of the day after the end date");
  assert.deepEqual(f.errors, []);
});
test("an older single-day link still works", () => {
  const f = parseAudit({ day: "2026-03-01" });
  assert.equal(f.from, "2026-03-01"); assert.equal(f.to, "2026-03-01"); assert.equal(f.toIso, "2026-03-02T00:00:00.000Z");
});
test("bad dates are reported and ignored; a reversed range is explained", () => {
  const f = parseAudit({ from: "2026-02-30", to: "nope" });
  assert.equal(f.errors.length, 2); assert.equal(f.fromIso, undefined); assert.equal(f.toIso, undefined);
  assert.match(parseAudit({ from: "2026-03-05", to: "2026-03-01" }).errors[0], /after the end date/);
  assert.equal(parseAudit({ from: "2026-02-31" }).fromIso, undefined, "02-31 does not exist");
});
test("paging is clamped and filters are trimmed and capped", () => {
  assert.equal(parseAudit({ page: "-4" }).page, 1); assert.equal(parseAudit({ page: "abc" }).page, 1); assert.equal(parseAudit({ page: "999999999" }).page, 100000);
  assert.equal(parseAudit({ who: "  a@b.c  " }).who, "a@b.c"); assert.equal(parseAudit({ action: "x".repeat(500) }).action.length, 80);
  assert.equal(auditActive(parseAudit({})), false); assert.equal(auditActive(parseAudit({ target: "client" })), true);
  assert.equal(auditPages(0), 1); assert.equal(auditPages(50), 1); assert.equal(auditPages(51), 2); assert.equal(auditPages(260), 6);
});
