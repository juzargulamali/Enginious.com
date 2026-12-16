import { test } from "node:test";
import assert from "node:assert/strict";
import { TYPE_DEFS } from "./schema.ts";
import { compareDraftLive } from "./compare.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("draft versus live: text, media, links and internal fields", () => {
  const live = { title: "Expo Pavilion", slug: "expo-pavilion", data: { summary: "Old summary.", media: ["img-a", "img-b"], technologies: ["led-wall", "old-robot"], ref_ids: { technologies: { "old-robot": id(2) } }, year: 2020 } };
  const draft = { title: "Expo Pavilion 2020", slug: "expo-pavilion", data: { summary: "New summary.", media: ["img-b", "img-c"], technologies: ["led-wall", "robot-arm", "hologram"], ref_ids: { technologies: { "robot-arm": id(2), hologram: id(3) } }, year: 2020, _notes: "internal" } };
  const c = compareDraftLive(TYPE_DEFS.project, draft, live, { media: (m) => ({ "img-a": "Photo A", "img-c": "Photo C" })[m] });
  const by = Object.fromEntries(c.changes.map((x) => [x.field, x]));
  assert.deepEqual(Object.keys(by).sort(), ["media", "summary", "technologies", "title"]);
  assert.deepEqual(by.media.added, ["Photo C"]); assert.deepEqual(by.media.removed, ["Photo A"]);
  // old-robot -> robot-arm is the same record (same identity), so only "hologram" is new
  assert.deepEqual(by.technologies.added, ["hologram"]); assert.deepEqual(by.technologies.removed, []);
  assert.equal(by.summary.before, "Old summary."); assert.equal(by.summary.after, "New summary.");
  assert.equal(c.identical, false); assert.equal(c.counts.links, 1);
});

test("draft versus live: identical copies, reorder only, slug change", () => {
  const data = { summary: "Same.", media: ["a", "b"] };
  assert.equal(compareDraftLive(TYPE_DEFS.project, { title: "T", slug: "t", data }, { title: "T", slug: "t", data: { ...data } }).identical, true);
  const r = compareDraftLive(TYPE_DEFS.project, { title: "T", slug: "t2", data: { ...data, media: ["b", "a"] } }, { title: "T", slug: "t", data });
  assert.deepEqual(r.changes.map((x) => x.field), ["slug", "media"]);
  assert.equal(r.changes[1].reordered, true);
  // a renamed target whose stored text changed but identity did not is not a change
  const same = compareDraftLive(TYPE_DEFS.client, { title: "C", slug: "c", data: { projects: ["new"], ref_ids: { projects: { new: id(1) } } } }, { title: "C", slug: "c", data: { projects: ["old"], ref_ids: { projects: { old: id(1) } } } });
  assert.equal(same.identical, true);
});
