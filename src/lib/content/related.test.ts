// Relationships, recommendations and tags. Run: node --import ./scripts/test/alias-hooks.mjs --test src/lib/content/related.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { faqsFor, projectsForSolution, projectsForTechnology, relatedTechnologies, sameApplicationTechnologies, similarProjects, technologiesForProject, technologiesForSolution, testimonialForProject } from "./related.ts";
import { assemble } from "./assemble.ts";
import { publicTechTags, resolveTechTags, techTagCounts, type Technology } from "../../content/technologies.ts";
import type { Project } from "../../content/projects.ts";
import { TYPE_DEFS, cleanData, validateForPublish } from "../cms/schema.ts";
import type { PublishedRow } from "./types.ts";

const P = (slug: string, o: Partial<Project> = {}): Project => ({ slug, title: slug, client: "", event: "", location: "", region: "uae", year: 2024, sector: "", summary: "s", technologies: [], ...o });
const T = (slug: string, o: Partial<Technology> = {}): Technology => ({ slug, name: slug, category: "", summary: "s", projects: [], ...o });

test("a technology lists the projects that name it, without repeating the link on the technology", () => {
  const projects = [P("old", { technologies: ["wall"], year: 2021 }), P("new", { technologies: ["wall", "arm"], year: 2025 }), P("other", { technologies: ["arm"] }), P("extra")];
  assert.deepEqual(projectsForTechnology(T("wall", { projects: ["extra", "new", "gone"] }), projects).map((p) => p.slug), ["new", "old", "extra"]);
  assert.deepEqual(technologiesForProject(P("extra"), [T("wall", { projects: ["extra"] }), T("arm")]).map((t) => t.slug), ["wall"]);
});

test("similar projects: editor picks first, then shared technology, industry and type; never itself, never on region alone", () => {
  const me = P("me", { technologies: ["wall", "arm"], sector: "Healthcare", projectType: "event", related: ["picked", "me", "missing"] });
  const all = [me, P("picked"), P("two-tech", { technologies: ["wall", "arm"], year: 2020 }), P("sector", { sector: "healthcare " }), P("type-and-tech", { technologies: ["arm"], projectType: "event" }), P("region-only"), P("elsewhere", { region: "ksa", technologies: ["wall"] })];
  const r = similarProjects(me, all, 10);
  assert.deepEqual(r.map((x) => x.item.slug), ["picked", "two-tech", "type-and-tech", "elsewhere", "sector"]);
  assert.equal(new Set(r.map((x) => x.item.slug)).size, r.length);
  assert.deepEqual(r[1].why, ["2 shared technologies", "same region"]);
  assert.equal(similarProjects(me, all, 2).length, 2);
  assert.deepEqual(similarProjects(P("lonely"), all), []);
});

test("related technologies: picks first, then shared tags, then the category", () => {
  const me = T("booth", { category: "ai", tags: ["photography", "sports"], related: ["chosen"] });
  const all = [me, T("chosen"), T("cam", { category: "ai", tags: ["photography"] }), T("keeper", { category: "robotics", tags: ["sports", "photography"] }), T("same-cat", { category: "ai" }), T("unrelated", { category: "kinetic", tags: ["motion"] })];
  assert.deepEqual(relatedTechnologies(me, all, 10).map((x) => x.item.slug), ["chosen", "keeper", "cam", "same-cat"]);
  assert.deepEqual(relatedTechnologies(T("none"), all), []);
});

test("a commercial offering gathers matching projects and technologies; a supporting service only shows its picks", () => {
  const projects = [P("fair", { projectType: "event", year: 2023 }), P("launch", { projectType: "activation", year: 2025 }), P("museum", { projectType: "permanent" }), P("untyped")];
  const techs = [T("wall", { eventTypes: ["event", "permanent"] }), T("arm", { eventTypes: ["permanent"] }), T("booth")];
  assert.deepEqual(projectsForSolution({ projects: ["untyped"], kind: "event" }, projects).map((p) => p.slug), ["untyped", "launch", "fair"]);
  assert.deepEqual(projectsForSolution({ projects: [], kind: "permanent" }, projects).map((p) => p.slug), ["museum"]);
  assert.deepEqual(projectsForSolution({ projects: ["fair"], kind: undefined }, projects).map((p) => p.slug), ["fair"]);
  assert.deepEqual(technologiesForSolution({ technologies: ["booth"], kind: "permanent" }, techs).map((t) => t.slug), ["booth", "wall", "arm"]);
  assert.deepEqual(sameApplicationTechnologies(techs[1], techs, []).map((t) => t.slug), ["wall"]);
  assert.deepEqual(sameApplicationTechnologies(techs[2], techs), []);
});

test("questions and quotes attach from their own record", () => {
  const faq = (slug: string, o: object) => ({ slug, question: slug, answer: "a", order: 0, solutions: [], technologies: [], regions: [], ...o });
  const faqs = [faq("b", { order: 2, solutions: ["events"] }), faq("a", { order: 1, solutions: ["events"], regions: ["ksa"] }), faq("empty", { solutions: ["events"], answer: "" })];
  assert.deepEqual(faqsFor(faqs, "solutions", "events").map((f) => f.slug), ["a", "b"]);
  assert.deepEqual(faqsFor(faqs, "regions", "ksa").map((f) => f.slug), ["a"]);
  const q = (id: string, o: object) => ({ id, quote: "q", name: "n", role: "r", organisation: "o", published: true, order: 1, ...o });
  assert.equal(testimonialForProject([q("x", { projectSlug: "p", order: 2 }), q("y", { projectSlug: "p", featured: true, order: 5 }), q("s", { projectSlug: "p", sample: true, order: 0 })], "p")?.id, "y");
  assert.equal(testimonialForProject([q("x", { projectSlug: "other" })], "p"), undefined);
});

test("tags: keys survive a rename, duplicates are dropped, retired and unpublished tags stay off the public site", () => {
  const work = [{ label: "Sports" }, { label: "sports" }, { label: "Motor Sport", key: "motorsport" }, { label: "Old", retired: true }, { label: "" }];
  assert.deepEqual(resolveTechTags(work), [{ key: "sports", label: "Sports" }, { key: "motorsport", label: "Motor Sport" }, { key: "old", label: "Old", retired: true }]);
  assert.deepEqual(publicTechTags(true, { technology_tags: work }).map((t) => t.key), ["sports", "motorsport"]);
  assert.deepEqual(publicTechTags(false, { technology_tags: work }), []);
  const live = resolveTechTags([{ label: "Sports" }, { label: "Removed" }]);
  const counts = techTagCounts(live, resolveTechTags(work), [{ draftTags: ["sports", "old", "ghost"], liveTags: ["sports"] }, { draftTags: ["motorsport", "sports"], liveTags: null }]);
  assert.deepEqual(counts.map((c) => `${c.key}:${c.state}:${c.published}/${c.working}`), ["sports:live:1/2", "motorsport:draft:0/1", "old:retired:0/1", "removed:unknown:0/0", "ghost:unknown:0/1"]);
});

test("the public mapping shows only public tags, verified figures and confirmed specifications, and hides internal evidence", () => {
  const row = (type: string, slug: string, data: Record<string, unknown>, featured = false): PublishedRow => ({ item_id: `id-${slug}`, type: type as never, locale: "en", slug, title: slug, data, sort_order: 0, featured, version: 1, published_at: "2026-01-01T00:00:00Z" });
  const c = assemble([
    row("setting", "site", { technology_tags: [{ label: "Sports" }, { label: "Retired", retired: true }] }),
    row("technology", "keeper", { category: "robotics", summary: "s", tags: ["sports", "retired", "ghost"], event_types: ["event", "nonsense"], markets: ["uae", "mars"], related: ["keeper", "wall"], specs: [{ label: "Footprint", value: "3 x 2", unit: "m", confirmed: true }, { label: "Weight", value: "90", confirmed: false }] }),
    row("technology", "wall", { category: "kinetic", summary: "s" }),
    row("project", "fair", { summary: "s", project_type: "event", technologies: ["keeper"], related: ["fair"], gallery: [{ image: "g1", caption: "On site" }, { caption: "no image" }], outcomes: [{ label: "Visitors", value: "12,000", verified: true }, { label: "Guess", value: "1", verified: false }], videos: [{ title: "Film", video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }, { title: "Bad", video_url: "https://example.com/x" }] }),
    row("faq", "q1", { answer: "a", technologies: ["keeper", "missing"], regions: ["ksa", "moon"] }),
    row("client", "acme", { relationship: "partner", attribution: "Partner", logo_dark: "ld" }, true),
  ], new Set(["setting", "technology", "project", "faq", "client"]) as never, [{ id: "g1", kind: "image", status: "ready", storage_path: "images/g1/img", width: 1600, height: 900, focal_x: 0.5, focal_y: 0.5, alt: null, caption: null, credit: null, source_url: null, licence: null, mime: "image/webp", variants: [1600], visibility: "public" } as never]);
  const k = c.technologies.find((t) => t.slug === "keeper")!;
  assert.deepEqual(k.tags, ["sports"]); assert.deepEqual(k.eventTypes, ["event"]); assert.deepEqual(k.markets, ["uae"]); assert.deepEqual(k.related, ["wall"]);
  assert.deepEqual(k.specs, [{ label: "Footprint", value: "3 x 2", unit: "m" }]);
  const p = c.projects[0];
  assert.deepEqual(p.gallery, [{ id: "g1", caption: "On site" }]); assert.deepEqual(p.media, ["g1"]); assert.deepEqual(p.related, []);
  assert.deepEqual(p.outcomes?.map((o) => o.label), ["Visitors"]); assert.equal(p.videos?.length, 1);
  assert.deepEqual(c.faqs[0].technologies, ["keeper"]); assert.deepEqual(c.faqs[0].regions, ["ksa"]);
  assert.equal(c.clients[0].relationship, "partner"); assert.equal(c.clients[0].featured, true);
  assert.deepEqual(c.techTags, [{ key: "sports", label: "Sports" }]);
});

test("editor rules: duplicate tags are refused, unknown tag keys are kept, approvals gate credits and relationships", () => {
  const dup = cleanData(TYPE_DEFS.setting, { technology_tags: [{ label: "Sports" }, { label: "Games" }, { label: "sports" }] });
  assert.match(dup.errors["technology_tags.2.label"], /already in this list/);
  assert.deepEqual(cleanData(TYPE_DEFS.setting, { technology_tags: [{ label: "Sports" }, { label: "Games" }] }).errors, {});
  const t = cleanData(TYPE_DEFS.technology, { tags: ["sports", "retired-one", "sports", "Not A Key"] });
  assert.deepEqual(t.data.tags, ["sports", "retired-one"]); assert.ok(t.errors.tags);
  assert.ok(validateForPublish(TYPE_DEFS.project, "P", { summary: "s", partner_attribution: "With agency Y" })._partner_approved);
  assert.equal(validateForPublish(TYPE_DEFS.project, "P", { summary: "s", partner_attribution: "With agency Y", _partner_approved: true })._partner_approved, undefined);
  assert.ok(validateForPublish(TYPE_DEFS.client, "C", { relationship: "end_brand" })._relationship_approved);
  assert.deepEqual(validateForPublish(TYPE_DEFS.client, "C", { relationship: "unconfirmed", _display_approved: true }), {});
  // Nothing new is required to publish: a simple project still needs only its summary.
  assert.deepEqual(validateForPublish(TYPE_DEFS.project, "P", { summary: "s" }), {});
  assert.deepEqual(validateForPublish(TYPE_DEFS.technology, "T", { summary: "s", category: "ai" }), {});
});

test("public projection: a photograph that is not public (private, or no public row) never reaches a record's gallery or card list", () => {
  const mk = (id: string, visibility: string) => ({ id, kind: "image", status: "ready", storage_path: `images/${id}/img`, width: 1600, height: 900, focal_x: 0.5, focal_y: 0.5, alt: null, caption: null, credit: null, source_url: null, licence: null, mime: "image/webp", variants: [1600], visibility }) as never;
  const row = (type: string, slug: string, data: Record<string, unknown>): PublishedRow => ({ item_id: `id-${slug}`, type: type as never, locale: "en", slug, title: slug, data, sort_order: 0, featured: false, version: 1, published_at: "2026-01-01T00:00:00Z" });
  const c = assemble([row("project", "fair", { summary: "s", gallery: [{ image: "hid" }, { image: "ok" }, { image: "gone" }] })], new Set(["project"]) as never, [mk("hid", "private"), mk("ok", "public")]);
  const pr = c.projects[0]!; assert.deepEqual((pr.gallery ?? []).map((g) => g.id), ["ok"]); assert.deepEqual(pr.media, ["ok"]);
});

test("public projection: a photograph made private after ordering and framing leaves the order, the framing, every poster and the cover", () => {
  const mk = (id: string, visibility: string) => ({ id, kind: "image", status: "ready", storage_path: `images/${id}/img`, width: 1600, height: 900, focal_x: 0.5, focal_y: 0.5, alt: null, caption: null, credit: null, source_url: null, licence: null, mime: "image/webp", variants: [1600], visibility }) as never;
  const row = (type: string, slug: string, data: Record<string, unknown>): PublishedRow => ({ item_id: `id-${slug}`, type: type as never, locale: "en", slug, title: slug, data, sort_order: 0, featured: false, version: 1, published_at: "2026-01-01T00:00:00Z" });
  const data = { summary: "s", video_url: "https://youtu.be/dQw4w9WgXcQ", video_poster: "hid", gallery: [{ image: "hid", caption: "c" }, { image: "ok" }],
    videos: [{ uid: "fx000001", title: "F", video_url: "https://youtu.be/dQw4w9WgXcQ", video_poster: "hid" }],
    gallery_order: [{ ref: "img:hid" }, { ref: "film:fx000001" }, { ref: "img:ok" }, { ref: "img:hid~2" }],
    gallery_framing: [{ ref: "img:hid", fit: "fill", alt: "SECRET" }, { ref: "film:fx000001", poster: "hid", format: "portrait" }, { ref: "img:ok", fit: "fit" }] };
  const c = assemble([row("project", "p", data), row("technology", "t", data)], new Set(["project", "technology"]) as never, [mk("hid", "private"), mk("ok", "public")]);
  for (const rec of [c.projects[0]!, c.technologies[0]!]) {
    assert.ok(!JSON.stringify(rec).includes("hid"), "no trace of the private id");
    assert.deepEqual(rec.galleryOrder, ["film:fx000001", "img:ok"]);
    assert.deepEqual(rec.galleryFraming?.map((f) => f.ref), ["film:fx000001", "img:ok"]);
    assert.equal(rec.galleryFraming?.[0].poster, undefined); assert.equal(rec.cover, undefined); assert.equal(rec.video?.poster, undefined); assert.equal(rec.videos?.[0].video.poster, undefined);
    assert.equal(rec.videos?.length, 1, "the film itself stays");
  }
});
