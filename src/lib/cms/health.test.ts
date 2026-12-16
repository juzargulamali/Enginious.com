import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHealth, categoryIssues, draftIssues } from "./health.ts";
import type { HealthItem, HealthSnapshot } from "./health-types.ts";
import type { ContentType, Data } from "./schema.ts";

let n = 0;
const item = (type: ContentType, slug: string, draft: Data, o: Partial<HealthItem> = {}): HealthItem => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, type, slug, title: o.title ?? slug, status: "published", version: 2, publishedVersion: 2, updatedAt: "2026-12-01T00:00:00Z", sortOrder: 0, featured: false, draft, live: draft, liveSlug: slug, liveTitle: slug, ...o });
const snap = (items: HealthItem[], o: Partial<HealthSnapshot> = {}): HealthSnapshot => ({ items, media: [], redirects: [], slugHistory: [], initialised: ["project", "technology", "client", "setting", "solution", "region", "person"], complete: { items: true, published: true, media: true, redirects: true, history: true, adoption: true }, ...o });
const codes = (xs: { code: string }[]) => xs.map((x) => x.code).sort();

test("categories are told apart by cause", () => {
  const site = item("setting", "site", { technology_categories: [{ label: "Kinetic" }, { label: "Holograms" }] }, { live: { technology_categories: [{ label: "Kinetic" }, { label: "Robotics" }] } });
  const s = snap([site,
    item("technology", "ok", { category: "kinetic", summary: "s" }),
    item("technology", "live-bad", { category: "lasers", summary: "s" }),
    item("technology", "draft-only", { category: "holograms", summary: "s" }, { status: "draft", live: null, publishedVersion: null }),
    item("technology", "going", { category: "robotics", summary: "s" }),
    item("technology", "none", { summary: "s" }, { status: "draft", live: null, publishedVersion: null }),
    item("technology", "fixing", { category: "nonsense", summary: "s" }, { live: { category: "kinetic", summary: "s" }, version: 3 }),
  ]);
  const by = Object.fromEntries(categoryIssues(s).map((i) => [i.record!.slug, i]));
  assert.equal(by.ok, undefined);
  assert.equal(by["live-bad"].code, "category.live_invalid"); assert.equal(by["live-bad"].visitorsAffected, true);
  assert.equal(by["draft-only"].code, "category.draft_settings_only");
  assert.equal(by.going.code, "category.scheduled_removal");
  assert.equal(by.none.code, "category.not_selected");
  assert.equal(by.fixing.code, "category.unavailable");
});

test("never healthy when a source was not read; counts are computed, with no score", () => {
  const items = [item("project", "p1", { summary: "s" }), item("client", "c1", { projects: ["p1", "ghost"] })];
  const full = buildHealth(snap(items));
  assert.equal(full.linkCounts.valid, 1); assert.equal(full.linkCounts.missing, 1);
  assert.equal(full.issues.filter((i) => i.code === "ref.missing").length, 1);
  assert.ok(full.groups.find((g) => g.group === "regional"));
  assert.equal("score" in full, false);
  const partial = buildHealth(snap(items, { complete: { items: true, published: true, media: false, redirects: true, history: true, adoption: true } }));
  assert.ok(partial.issues.some((i) => i.code === "health.unverified"));
  assert.ok(partial.groups.every((g) => !g.healthy));
  const unread = buildHealth(snap(items, { complete: { items: false, published: true, media: true, redirects: true, history: true, adoption: true } }));
  assert.equal(unread.linkCounts.valid, 0); assert.equal(unread.linkCounts.unverified, 2);
});

test("draft queue: blocked drafts, pending edits and imports awaiting review", () => {
  const s = snap([
    item("project", "blocked", {}, { status: "draft", live: null, publishedVersion: null }),
    item("project", "pending", { summary: "new" }, { version: 5, publishedVersion: 4, live: { summary: "old" } }),
    item("project", "imported", { summary: "s" }, { status: "draft", live: null, publishedVersion: null, importedAt: "2026-12-01T00:00:00Z" }),
    item("project", "fine", { summary: "s" }),
  ]);
  assert.deepEqual(codes(draftIssues(s)), ["draft.blocked", "draft.import_review", "draft.pending"]);
});
