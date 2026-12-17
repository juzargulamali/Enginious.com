import { test } from "node:test";
import assert from "node:assert/strict";
import { experienceIssues } from "./experience-health.ts";
import type { HealthItem, HealthSnapshot } from "./health-types.ts";
import type { ContentType, Data } from "./schema.ts";

let n = 0;
const item = (type: ContentType, slug: string, draft: Data, o: Partial<HealthItem> = {}): HealthItem => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, type, slug, title: o.title ?? slug, status: "published", version: 2, publishedVersion: 2, updatedAt: "2026-12-01T00:00:00Z", sortOrder: 0, featured: false, draft, live: draft, liveSlug: slug, liveTitle: slug, ...o });
const draftOnly = (type: ContentType, slug: string, draft: Data): HealthItem => item(type, slug, draft, { status: "draft", live: null, liveSlug: null, liveTitle: null, publishedVersion: null });
const snap = (items: HealthItem[], o: Partial<HealthSnapshot> = {}): HealthSnapshot => ({ items, media: [], redirects: [], slugHistory: [], initialised: ["project", "technology", "setting", "finder", "build_stage"], complete: { items: true, published: true, media: true, redirects: true, history: true, adoption: true }, ...o });
const codes = (s: HealthSnapshot) => experienceIssues(s).map((i) => i.code).sort();
const fitted = (k: number) => Array.from({ length: k }, (_, i) => item("technology", `t${i}`, { category: "interactive", fit_events: ["exhibition"] }));

test("a catalogue with no suitability and no Finder record raises nothing: optional fields are not warnings", () => {
  assert.deepEqual(codes(snap([item("technology", "a", { category: "interactive" }), item("technology", "b", { category: "kinetic" })])), []);
});

test("contradicting combination rules are reported once per pair, live apart from working copies", () => {
  const live = snap([item("technology", "a", { pairs_with: ["b"] }), item("technology", "b", { avoid_with: ["a"] }), item("technology", "c", { pairs_with: ["a"] })]);
  const out = experienceIssues(live);
  assert.deepEqual(out.map((i) => i.code), ["finder.rule_conflict"]);
  assert.match(out[0].what, /^1 pair of published technologies is marked both/);
  assert.equal(out[0].visitorsAffected, false, "the Finder is not public, so no visitor is affected");
  const draft = snap([item("technology", "a", { pairs_with: ["b"] }, { live: {} }), item("technology", "b", { avoid_with: ["a"] }, { live: {} })]);
  assert.deepEqual(codes(draft), ["finder.rule_conflict_draft"]);
});

test("minimum space: invalid numbers and unconfirmed numbers are told apart, grouped", () => {
  const out = experienceIssues(snap([item("technology", "a", { min_width: -2 }), item("technology", "b", { min_width: 4, min_depth: 3 }), item("technology", "c", { min_width: 4, min_space_confirmed: true }), item("technology", "d", { min_height: "tall" })]));
  assert.deepEqual(out.map((i) => i.code).sort(), ["finder.dimensions_invalid", "finder.dimensions_unconfirmed"]);
  assert.match(out.find((i) => i.code === "finder.dimensions_invalid")!.what, /^2 technologies have/);
  assert.match(out.find((i) => i.code === "finder.dimensions_unconfirmed")!.what, /"b"/);
});

test("an enabled Finder that is not ready is reported with the reasons, and is not said to affect visitors", () => {
  const out = experienceIssues(snap([item("finder", "experience-finder", { enabled: true }), ...fitted(2)]));
  assert.deepEqual(out.map((i) => i.code), ["finder.enabled_not_ready"]);
  assert.match(out[0].why, /2 published technologies carry suitability information; at least 5 are needed/);
  assert.equal(out[0].visitorsAffected, false);
  assert.deepEqual(codes(snap([item("finder", "experience-finder", { enabled: true }), ...fitted(5)])), []);
  assert.deepEqual(codes(snap([item("finder", "experience-finder", { enabled: false }), ...fitted(1)])), [], "switched off is a choice, not a fault");
  assert.deepEqual(codes(snap([draftOnly("finder", "experience-finder", { enabled: true }), ...fitted(5)])), ["finder.enabled_unpublished"]);
});

test("suitability recorded against an answer the Finder no longer offers is reported", () => {
  const out = experienceIssues(snap([item("finder", "experience-finder", { enabled: true, events: [{ label: "Exhibition", key: "exhibition" }, { label: "Launch", key: "launch" }] }), ...fitted(5), item("technology", "old", { fit_events: ["retired-answer"] })]));
  assert.deepEqual(out.map((i) => i.code), ["finder.fit_unknown_answer"]);
  assert.match(out[0].what, /"old"/);
});

test("Inside the Build switched on needs two published visible stages; switched off raises nothing", () => {
  const stage = (slug: string, d: Data = {}) => item("build_stage", slug, { summary: "Summary", ...d });
  const on = item("setting", "site", { build_enabled: true });
  assert.deepEqual(codes(snap([on, stage("one"), stage("two", { hidden: true }), draftOnly("build_stage", "three", {})])), ["build.enabled_not_ready", "build.stage_incomplete"]);
  assert.deepEqual(codes(snap([on, stage("one"), stage("two")])), []);
  assert.deepEqual(codes(snap([item("setting", "site", {}), stage("one")])), []);
});

test("nothing is called healthy when the records could not be read", () => {
  assert.deepEqual(experienceIssues(snap([item("technology", "a", { min_width: -2 })], { complete: { items: false, published: true, media: true, redirects: true, history: true, adoption: true } })), []);
});
