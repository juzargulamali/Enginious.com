import { test } from "node:test";
import assert from "node:assert/strict";
import { visualIssues } from "./visual-health.ts";
import type { HealthItem, HealthSnapshot } from "./health-types.ts";
import type { ContentType, Data } from "./schema.ts";

let n = 0;
const item = (type: ContentType, slug: string, draft: Data, o: Partial<HealthItem> = {}): HealthItem => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, type, slug, title: o.title ?? slug, status: "published", version: 2, publishedVersion: 2, updatedAt: "2026-12-01T00:00:00Z", sortOrder: 0, featured: false, draft, live: draft, liveSlug: slug, liveTitle: slug, ...o });
const snap = (items: HealthItem[], o: Partial<HealthSnapshot> = {}): HealthSnapshot => ({ items, media: [], redirects: [], slugHistory: [], initialised: ["project", "technology"], complete: { items: true, published: true, media: true, redirects: true, history: true, adoption: true }, ...o });

test("missing visual assets are grouped: one reminder per topic, with the names", () => {
  const out = visualIssues(snap([
    item("technology", "a", {}), item("technology", "b", {}, { featured: true }), item("technology", "c", { media: ["m1"] }, { featured: true }),
    item("technology", "d", { showcase_image: "s1" }, { featured: true }), item("technology", "e", {}, { status: "draft", live: null }),
    item("project", "p1", {}), item("project", "p2", { gallery: [{ image: "g" }] }), item("project", "p3", { case_study: true }),
  ]));
  const by = Object.fromEntries(out.map((x) => [x.code, x]));
  assert.deepEqual(Object.keys(by).sort(), ["visual.case_study_no_opening", "visual.project_no_photos", "visual.showroom_no_image", "visual.tech_no_picture"]);
  assert.match(by["visual.tech_no_picture"].what, /^2 published technologies have no picture: "a", "b"\.$/);
  assert.match(by["visual.showroom_no_image"].what, /^2 technologies starred for the showroom have no showroom image: "b", "c"\.$/);
  assert.match(by["visual.project_no_photos"].what, /^2 published projects/);
  assert.match(by["visual.case_study_no_opening"].what, /^1 case study opens without a picture: "p3"\.$/);
  assert.ok(out.every((x) => x.severity === "recommended" && x.group === "media" && x.visitorsAffected === false && x.record === null));
});

test("nothing is reported when everything has pictures, or when the records could not be read", () => {
  assert.deepEqual(visualIssues(snap([item("technology", "a", { media: ["m"] }), item("project", "p", { media: ["m"] })])), []);
  assert.deepEqual(visualIssues(snap([item("technology", "a", {})], { complete: { items: false, published: true, media: true, redirects: true, history: true, adoption: true } })), []);
});
