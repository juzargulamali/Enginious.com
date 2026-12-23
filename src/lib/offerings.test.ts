import { test } from "node:test";
import assert from "node:assert/strict";
import { assignOfferings } from "./offerings";

const s = (slug: string, title: string, kind?: string) => ({ slug, title, kind });
test("explicit kinds fill their own slot and nothing repeats under supporting", () => {
  const r = assignOfferings([s("a", "A", "event"), s("b", "B", "centre"), s("c", "C", "permanent"), s("d", "Software")]);
  assert.deepEqual(r.slots.map((x) => x.record?.slug), ["a", "b", "c"]);
  assert.deepEqual(r.supporting.map((x) => x.slug), ["d"]);
  assert.equal(r.diagnostics.length, 0);
});
test("an older combined record fills one slot only, is not repeated, and is flagged", () => {
  const r = assignOfferings([s("experience-centres-and-permanent-installations", "Experience Centre & Permanent Installations"), s("x", "Other")]);
  assert.equal(r.slots.filter((x) => x.record?.slug === "experience-centres-and-permanent-installations").length, 1);
  assert.equal(r.slots[2].record, null);
  assert.ok(!r.supporting.some((x) => x.slug === "experience-centres-and-permanent-installations"));
  const codes = r.diagnostics.map((d) => d.code);
  assert.ok(codes.includes("combined_title") && codes.includes("missing_assignment") && codes.includes("legacy_only"));
});
test("a second record of the same kind is supporting, with a warning", () => {
  const r = assignOfferings([s("a", "A", "event"), s("a2", "A2", "event")]);
  assert.deepEqual(r.supporting.map((x) => x.slug), ["a2"]);
  assert.ok(r.diagnostics.some((d) => d.code === "duplicate_kind"));
});
test("nothing assigned: three missing, no crash", () => assert.equal(assignOfferings([]).diagnostics.filter((d) => d.code === "missing_assignment").length, 3));
