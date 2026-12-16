import { test } from "node:test";
import assert from "node:assert/strict";
import { INDUSTRY_KIND, TAG_KIND, dictionaryProblems, industryCounts, industryOf, keepRenamedLabels, resolveIndustries } from "./dictionary.ts";

const prev = [{ label: "Sports", key: "sports" }, { label: "Photography", key: "photography" }, { label: "Unused", key: "unused" }];
const usage = new Map([["sports", ["Arc Shift", "DNA XS (archived)"]], ["gone", ["Old Thing"]]]);

test("tags: a used tag cannot be deleted or re-keyed; an unused one can; rename and retire are fine", () => {
  assert.deepEqual(dictionaryProblems(TAG_KIND, prev, [{ label: "Sport and games", key: "sports" }, { label: "Photography", key: "photography", retired: true }], usage), []);
  const del = dictionaryProblems(TAG_KIND, prev, [{ label: "Photography", key: "photography" }], usage);
  assert.equal(del.length, 1); assert.match(del[0], /"Sports" is still used by 2 records \(Arc Shift, DNA XS \(archived\)\)/);
  const rekey = dictionaryProblems(TAG_KIND, prev, [{ label: "Sports", key: "sport" }, ...prev.slice(1)], usage);
  assert.ok(rekey.some((m) => /cannot be deleted and its key cannot be changed/.test(m)));
  assert.ok(rekey.some((m) => /key of a new tag is made from its name/.test(m)));
});

test("tags: a new row cannot be typed onto a key that old records still carry; too many is an error, not a cut", () => {
  const hijack = dictionaryProblems(TAG_KIND, prev, [...prev, { label: "Simulation", key: "gone" }], usage);
  assert.equal(hijack.length, 1); assert.match(hijack[0], /still carried by Old Thing/);
  assert.deepEqual(dictionaryProblems(TAG_KIND, prev, [...prev, { label: "Gone" }], usage), []); // same word, made from the name: bringing a tag back
  const many = Array.from({ length: 41 }, (_, i) => ({ label: `Tag ${i}` }));
  assert.match(dictionaryProblems(TAG_KIND, [], many, new Map())[0], /at most 40 tags; 41 were submitted/);
  assert.ok(dictionaryProblems(TAG_KIND, [], [{ label: "A" }, { label: "a" }], new Map()).some((m) => /listed twice/.test(m)));
});

test("industries: values resolve by key, name or other spelling; a renamed label keeps the old one as a spelling", () => {
  const list = resolveIndustries([{ label: "Defence & aviation", aliases: "Defense, Defense & Aviation" }, { label: "Real estate & development" }, { label: "Sport & entertainment" }]);
  assert.equal(list[0].key, "defence-and-aviation");
  assert.equal(industryOf("  DEFENSE ", list)?.key, "defence-and-aviation");
  assert.equal(industryOf("defence & aviation", list)?.key, "defence-and-aviation");
  assert.equal(industryOf("Real Estate", list), undefined); // not a listed spelling: reported, never guessed
  const c = industryCounts(list, [{ draft: "Defense", live: "Defense" }, { draft: "Real Estate", live: "Real Estate" }, { draft: "Sports & Gaming", live: null }, { draft: "Healthcare", live: null }]);
  assert.deepEqual(c.rows.map((r) => [r.key, r.published, r.working]), [["defence-and-aviation", 1, 1], ["real-estate-and-development", 0, 0], ["sport-and-entertainment", 0, 0]]);
  assert.equal(c.strays.find((s) => s.value === "Real Estate")?.suggestion?.key, "real-estate-and-development");
  assert.equal(c.strays.find((s) => s.value === "Sports & Gaming")?.suggestion, undefined); // "gaming" is in no industry name
  assert.equal(c.strays.find((s) => s.value === "Healthcare")?.suggestion, undefined);
  const renamed = keepRenamedLabels([{ label: "Sport & entertainment", key: "sport-and-entertainment" }], [{ label: "Sports", key: "sport-and-entertainment" }]) as { aliases: string }[];
  assert.equal(renamed[0].aliases, "Sport & entertainment");
  assert.match(dictionaryProblems(INDUSTRY_KIND, [{ label: "Energy" }], [], new Map([["energy", ["IKTVA"]]]))[0], /Move those records to another industry first/);
  // Publishing compares with the PUBLISHED list: a tag renamed before its first publish keeps its key and is not mistaken for a hand-typed one.
  const unpublished = [{ label: "Temporary", key: "temp" }];
  assert.equal(dictionaryProblems(TAG_KIND, [], unpublished, new Map([["temp", ["Tri-Helix"]]])).length, 1, "a save from an empty working list would refuse it");
  assert.deepEqual(dictionaryProblems(TAG_KIND, [], unpublished, new Map([["temp", ["Tri-Helix"]]]), { newKeys: false }), []);
});
