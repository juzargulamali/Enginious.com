import { test } from "node:test";
import assert from "node:assert/strict";
import { listChanges, splitSettingsChanges } from "./settings-dependency.ts";
import type { FieldChange } from "./compare.ts";

const fc = (field: string): FieldChange => ({ field, label: field, group: "g", kind: "list", before: "a", after: "b" });
test("settings changes split into the managed list and everything else that would publish with it", () => {
  const s = splitSettingsChanges([fc("technology_tags"), fc("contact_email"), fc("_internal"), fc("industries")], ["technology_tags"]);
  assert.deepEqual(s.related.map((c) => c.field), ["technology_tags"]);
  assert.deepEqual(s.unrelated.map((c) => c.field), ["contact_email", "industries"]);
});
test("list changes by stable key: add, rename, retire, restore, spellings, remove", () => {
  const live = [{ key: "a", label: "A" }, { key: "b", label: "B" }, { key: "c", label: "C", retired: true }, { key: "d", label: "D", aliases: ["x"] }, { key: "e", label: "E" }];
  const work = [{ key: "a", label: "A2" }, { key: "b", label: "B", retired: true }, { key: "c", label: "C" }, { key: "d", label: "D", aliases: ["x", "y"] }, { key: "f", label: "F" }];
  const out = Object.fromEntries(listChanges(work, live).map((c) => [c.key, c.what]));
  assert.deepEqual(out, { a: "renamed", b: "retired", c: "restored", d: "spellings changed", f: "added", e: "removed" });
  assert.deepEqual(listChanges(live, live), []);
});
