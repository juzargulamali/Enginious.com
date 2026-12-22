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

test("categories: an uncategorised working copy of a live record is not a live problem", async () => {
  const { GROUP_LABEL, GROUP_DESCRIPTION } = await import("./health-types.ts");
  const site = item("setting", "site", { technology_categories: [{ label: "Interactive" }, { label: "Interactive Digital Games", key: "games" }] });
  const s = snap([site,
    // (a) live copy is fine, working copy lost its category: visitors are not affected.
    item("technology", "batak", { summary: "edited" }, { title: "Basketball Batak", live: { category: "interactive", summary: "s" }, version: 4, publishedVersion: 3 }),
    item("technology", "quiet", { summary: "s" }, { live: { category: "interactive", summary: "s" } }),
    item("technology", "stale", { category: "gone", summary: "s" }, { live: { category: "interactive", summary: "s" }, version: 3 }),
    // (b) the live copy itself has no category, or an unknown one: visitors are affected.
    item("technology", "live-none", { summary: "s" }),
    item("technology", "live-unknown", { category: "lasers", summary: "s" }),
    item("technology", "new", { summary: "s" }, { status: "draft", live: null, publishedVersion: null }),
    item("technology", "old", { summary: "s" }, { status: "archived", live: null, publishedVersion: null }),
  ]);
  const all = categoryIssues(s);
  const of = (slug: string) => all.filter((i) => i.record?.slug === slug);
  const [batak] = of("batak");
  assert.equal(of("batak").length, 1);
  assert.equal(batak.code, "category.live_ok_draft_none"); assert.equal(batak.visitorsAffected, false); assert.equal(batak.group, "draft"); assert.equal(batak.scope, "draft");
  assert.equal(batak.severity, "attention"); // it has unpublished edits that cannot go live
  assert.match(batak.why, /Visitors are not affected/); assert.match(batak.what, /live under "Interactive"/);
  assert.equal(of("quiet")[0].code, "category.live_ok_draft_none"); assert.equal(of("quiet")[0].severity, "recommended");
  assert.equal(of("stale")[0].code, "category.unavailable"); assert.equal(of("stale")[0].visitorsAffected, false); assert.match(of("stale")[0].why, /Visitors are not affected/);
  assert.deepEqual(codes(of("live-none")), ["category.live_invalid"]); assert.equal(of("live-none")[0].visitorsAffected, true); assert.equal(of("live-none")[0].group, "live");
  assert.equal(of("live-unknown")[0].code, "category.live_invalid"); assert.match(of("live-unknown")[0].why, /Visitors are affected/);
  assert.deepEqual(codes(of("new")), ["category.not_selected"]);
  assert.equal(of("old").length, 0);
  // An empty published category is expected to be hidden publicly: reported once, as information, never as a live problem.
  const empty = all.filter((i) => i.code === "category.empty");
  assert.deepEqual(empty.map((i) => i.id), ["category.empty:games"]);
  assert.equal(empty[0].visitorsAffected, false); assert.equal(empty[0].severity, "recommended"); assert.match(empty[0].why, /not shown to visitors/);
  assert.equal(empty[0].href, "/admin/content/technology?f=category&v=games");
  // Only issues the public site shows count as "affecting visitors", whatever queue they are in.
  const report = buildHealth(s);
  assert.equal(report.totals.visitors, report.issues.filter((i) => i.visitorsAffected === true).length);
  assert.ok(report.issues.filter((i) => i.code.startsWith("category.") && i.visitorsAffected === true).every((i) => i.code === "category.live_invalid"));
  assert.notEqual(GROUP_LABEL.live, "Live website issues");
  for (const g of Object.keys(GROUP_LABEL)) assert.ok(GROUP_DESCRIPTION[g as keyof typeof GROUP_DESCRIPTION].length > 10);
});

test("category counts: live and working copies are counted separately; an empty category is visible as empty", async () => {
  const { techCategoryCounts } = await import("../../content/technologies.ts");
  const live = [{ key: "interactive", label: "Interactive", blurb: "" }, { key: "games", label: "Interactive Digital Games", blurb: "" }, { key: "old", label: "Old", blurb: "" }];
  const work = [{ key: "interactive", label: "Interactive", blurb: "" }, { key: "games", label: "Interactive Digital Games", blurb: "" }, { key: "next", label: "Next", blurb: "" }];
  const c = techCategoryCounts(live, work, [
    { draftCategory: "interactive", liveCategory: "interactive" },
    { draftCategory: "", liveCategory: "interactive" },          // uncategorised draft of a live record
    { draftCategory: "gone", liveCategory: "interactive" },      // invalid draft of a live record
    { draftCategory: "next", liveCategory: "interactive" },      // moved to a category that is not published yet: a pending change, not a fault
    { draftCategory: undefined, liveCategory: "" },              // live with no category
    { draftCategory: "lasers", liveCategory: "lasers" },         // live with an unknown category
    { draftCategory: "games", liveCategory: null },              // draft only
    { draftCategory: " ", liveCategory: null },
  ]);
  const row = (k: string) => c.rows.find((r) => r.key === k)!;
  assert.deepEqual(c.rows.map((r) => r.key), ["interactive", "games", "old", "next", "gone", "lasers"]);
  assert.deepEqual([row("interactive").published, row("interactive").working], [4, 1]);
  assert.deepEqual([row("games").published, row("games").working, row("games").inLive], [0, 1, true]); // empty publicly, so hidden
  assert.deepEqual([row("old").inLive, row("old").inWork, row("next").inLive, row("next").inWork], [true, false, false, true]);
  assert.deepEqual([row("lasers").inLive, row("lasers").inWork, row("lasers").published], [false, false, 1]);
  assert.deepEqual(c.none, { published: 1, working: 3 });
  assert.equal(c.uncategorisedDraftOfLive, 2); assert.equal(c.liveInvalid, 2);
  // Totals add up: nothing is dropped and nothing is counted twice.
  assert.equal(c.rows.reduce((n, r) => n + r.working, 0) + c.none.working, 8);
  assert.equal(c.rows.reduce((n, r) => n + r.published, 0) + c.none.published, 6);
});

test("return links: only Content health is accepted as a return target; links keep their own query and anchor", async () => {
  const { safeHealthReturn, withFrom, issueDomId, singularLabel } = await import("./admin-helpers.ts");
  for (const good of ["/admin/health", "/admin/health?group=draft&q=batak&visitors=1#hi-category-live_invalid-1", "/admin/health/relationships?scope=live", "/admin/health#hi-x"]) assert.equal(safeHealthReturn(good), good);
  for (const bad of [undefined, null, 5, "", "/admin", "/admin/healthy", "/admin/health.evil", "https://evil.example/admin/health", "//evil.example/admin/health", "/admin/health//evil.example", "/admin/health/../users", "/admin/health?x=\\evil", "/admin/health?q=a b", " /admin/health", "/admin/health\n", "javascript:alert(1)", `/admin/health?q=${"a".repeat(2100)}`]) assert.equal(safeHealthReturn(bad), null, String(bad).slice(0, 40));
  assert.equal(withFrom("/admin/content/technology/1", null), "/admin/content/technology/1");
  assert.equal(withFrom("/admin/content/technology/1#f-category", "/admin/health?group=draft#hi-a"), "/admin/content/technology/1?from=%2Fadmin%2Fhealth%3Fgroup%3Ddraft%23hi-a#f-category");
  assert.equal(withFrom("/admin/content/project/2?compare=1", "/admin/health"), "/admin/content/project/2?compare=1&from=%2Fadmin%2Fhealth");
  const u = new URL(withFrom("/admin/content/technology/1#f-category", "/admin/health?q=basketball+batak&n=80#hi-a"), "https://cms.example");
  assert.equal(safeHealthReturn(u.searchParams.get("from")), "/admin/health?q=basketball+batak&n=80#hi-a"); assert.equal(u.hash, "#f-category");
  assert.equal(issueDomId("category.live_invalid:0000-1"), "hi-category-live_invalid-0000-1");
  assert.match(issueDomId("ref.missing:client/c1/projects/ghost slug"), /^hi-[A-Za-z0-9_-]+$/);
  assert.deepEqual(["Technology categories", "Verified outcomes", "Confirmed specifications", "Process", "Steps (for the process section)", "Extra map locations", "Delivery process for this region"].map(singularLabel),
    ["technology category", "verified outcome", "confirmed specification", "process", "step", "extra map location", "delivery process for this region"]);
});

test("Phase 3 fields: few aggregated reminders, never one per optional field", async () => {
  const { enrichmentIssues } = await import("./health.ts");
  const site = (live: Data, draft: Data) => item("setting", "site", draft, { live });
  const tech = (id: string, tags: string[], live: boolean) => item("technology", id, { tags }, live ? {} : { status: "draft", live: null });
  const client = (id: string, d: Data) => item("client", id, d);
  const tags = [{ label: "LED", key: "led" }];
  // A bare technology with none of the new optional fields raises nothing.
  assert.deepEqual(enrichmentIssues(snap([site({ technology_tags: tags }, { technology_tags: tags }), tech("a", [], true), tech("b", ["led"], true)])), []);
  // A tag only in the working list, used on a live technology: one site-wide reminder, however many records use it.
  const work = [...tags, { label: "Touch", key: "touch" }];
  const pending = enrichmentIssues(snap([site({ technology_tags: tags }, { technology_tags: work }), tech("a", ["touch"], true), tech("b", ["touch"], true), tech("c", ["gone"], false)]));
  assert.deepEqual(codes(pending), ["tag.pending", "tag.unknown"]);
  assert.ok(pending.every((i) => i.severity === "recommended" && i.visitorsAffected === false));
  // Clients: one line per kind of missing approval, not one per client.
  const cl = enrichmentIssues(snap([client("x", { logo: "m1" }), client("y", { logo: "m2", _logo_approved: true, _display_approved: true }), client("z", {})]));
  assert.deepEqual(codes(cl), ["client.display_unrecorded", "client.logo_unrecorded"]);
  assert.match(cl.find((i) => i.code === "client.display_unrecorded")!.what, /^2 published clients/);
  // Correction pass: grouped reminders, one line per kind, for client credits, industries, countries and filter data.
  const proj = (id: string, d: Data) => item("project", id, { sector: "Aviation", year: 2025, location: "Dubai, UAE", ...d });
  const okClient = item("client", "acme", { _display_approved: true });
  assert.deepEqual(enrichmentIssues(snap([okClient, proj("p1", { client: "acme" }), proj("p2", {})])), [], "a complete project with an approved client raises nothing");
  const grouped = enrichmentIssues(snap([
    site({ industries: [{ label: "Defence & Aviation", aliases: "Defense" }] }, { industries: [{ label: "Defence & Aviation", aliases: "Defense" }] }),
    proj("p1", { client: "Unknown Co", sector: "Defense" }), proj("p2", { client: "Other Co", sector: "Real Estate", client_attribution: "Delivered for X" }),
    proj("p3", { location: "Middle East roadshow", sector: "" , year: 0 }), proj("p4", { location: "UAE, Qatar, Oman, Bahrain, KSA" }), proj("p5", { location: "somewhere", countries: ["ae"] }),
  ]));
  assert.deepEqual(codes(grouped), ["industry.unlisted", "project.attribution_unrecorded", "project.client_unconfirmed", "project.country_unclear", "project.filter_data"]);
  assert.match(grouped.find((i) => i.code === "project.client_unconfirmed")!.what, /^2 published projects/);
  assert.match(grouped.find((i) => i.code === "industry.unlisted")!.what, /^2 industry texts .*\(3 projects\)/, "an alias (Defense) is in the list; Real Estate and Aviation are not");
  assert.match(grouped.find((i) => i.code === "project.country_unclear")!.what, /^1 published project/, "only the ambiguous Location; a multi-country string and chosen countries are understood");
  assert.ok(grouped.every((i) => i.severity === "recommended" && i.visitorsAffected === false));
  // Unreadable data: says nothing rather than something wrong.
  assert.deepEqual(enrichmentIssues(snap([client("x", {})], { complete: { items: false, published: true, media: true, redirects: true, history: true, adoption: true } })), []);
});

import { triage } from "./health.ts";
test("triage separates visitor impact, publication blockers, review work and optional improvements (finding 14)", () => {
  const rec = (id: string, type: string) => ({ id, type, title: id, slug: id, status: "draft" });
  const mk = (code: string, group: string, severity: string, visitorsAffected: boolean | null, type = "client") => ({ id: code + Math.random(), code, group, severity, visitorsAffected, record: rec("r" + Math.random(), type), scope: "draft", what: "", why: "", fix: "", href: "" });
  const issues = [
    mk("ref.missing", "relationships", "attention", true),
    mk("draft.blocked", "draft", "recommended", false), mk("draft.blocked", "draft", "recommended", false, "project"), mk("draft.blocked", "draft", "recommended", false),
    mk("draft.pending", "draft", "recommended", false), mk("draft.import_review", "draft", "recommended", false),
    mk("seo.description_missing", "seo", "recommended", false), mk("seo.title_short", "seo", "recommended", false), mk("media.alt_missing", "media", "recommended", false),
    mk("ref.unverified", "relationships", "unverified", null),
  ] as never;
  const findings = [
    { cls: "unpublished", target: { id: "t1", type: "project", title: "Alpha", slug: "a", status: "draft" } }, { cls: "unpublished", target: { id: "t1", type: "project", title: "Alpha", slug: "a", status: "draft" } },
    { cls: "unpublished", target: { id: "t2", type: "client", title: "Beta", slug: "b", status: "draft" } }, { cls: "valid" },
  ] as never;
  const t = triage({ issues, findings });
  assert.equal(t.visitors, 1); assert.equal(t.blockers.total, 3); assert.deepEqual(t.blockers.byType.map((b) => [b.type, b.count]), [["client", 2], ["project", 1]]);
  assert.equal(t.review, 2); assert.deepEqual(t.optional, { total: 3, search: 2 }); assert.equal(t.unverified, 1);
  assert.deepEqual(t.unpublishedTargets.map((x) => [x.title, x.usedBy]), [["Alpha", 2], ["Beta", 1]]);
  assert.equal(t.visitors + t.blockers.total + t.review + t.optional.total + t.unverified, 10, "every issue lands in exactly one queue");
});
