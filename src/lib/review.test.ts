import test from "node:test";
import assert from "node:assert/strict";
import { sectorKey, sectorOptions, titleYearConflict, coverFor } from "./listing.ts";
import { reviewNotes, publishBlocks, projectMediaState } from "./cms/review.ts";
import { TYPE_DEFS } from "./cms/schema.ts";
import { resolveClientProjects } from "./content/links.ts";
import { liveTechCategories, publishErrors, type PublishCheckClient } from "./cms/publish-check.ts";
import { effectiveTechCategories, TECH_CATEGORIES } from "../content/technologies.ts";

test("sector spellings that differ only by case or spacing are one filter option", () => {
  const fixture = ["Sport & Entertainment", "Sport & Entertainment", "Sport &  entertainment ", "Healthcare", "Health care", "", undefined];
  const opts = sectorOptions(fixture);
  assert.deepEqual(opts.map((o) => [o.label, o.count]), [["Health care", 1], ["Healthcare", 1], ["Sport & Entertainment", 3]]);
  const key = opts[2].key;
  assert.equal(fixture.filter((x) => sectorKey(x) === key).length, 3, "the filter finds all three");
  assert.notEqual(sectorKey("Sport & Entertainment"), sectorKey("Sport and Entertainment"), "genuinely different text is not merged");
});

test("a single clear year in the title that differs from Year is reported, nothing else", () => {
  assert.equal(titleYearConflict("Aldar Wilds 2025", 2020), 2025);
  assert.equal(titleYearConflict("Aldar Wilds 2025", 2025), null);
  assert.equal(titleYearConflict("Expo 2020 Dubai at GITEX 2025", 2024), null, "two years: not clear");
  assert.equal(titleYearConflict("Money 20/20", 2025), null);
  assert.equal(titleYearConflict("Stand 12025 build", 2024), null);
  assert.equal(titleYearConflict("Aldar Wilds 2025", undefined), null);
});

test("card cover: poster, then a usable project image, then the video thumbnail, then none", () => {
  const has = (id: string) => id !== "private";
  assert.deepEqual(coverFor({ poster: "p", media: ["m"], parsed: { kind: "youtube", id: "y" } }, has), { kind: "image", id: "p", from: "poster" });
  assert.deepEqual(coverFor({ poster: "private", media: ["private", "m2"] }, has), { kind: "image", id: "m2", from: "media" });
  assert.deepEqual(coverFor({ media: ["private"], parsed: { kind: "drive", id: "d" } }, has), { kind: "drive", id: "d" });
  assert.deepEqual(coverFor({ parsed: { kind: "file" } }, has), { kind: "none" });
  const st = projectMediaState({ video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
  assert.deepEqual([st.photos, st.cover.kind, st.video], [0, "youtube", true], "a video without photos still has a (potential) cover: not 'no media'");
});

test("review notes: stale and unpublished links, year, sector spelling, map and category", () => {
  const refs = { project: [{ slug: "f1-f1-etihad-airways-abu-dhabi-grand-prix-2025", title: "F1 Etihad", status: "published" }, { slug: "gitex", title: "GITEX", status: "draft" }] };
  const client = reviewNotes(TYPE_DEFS.client, { title: "Etihad Airways", data: { projects: ["f1-etihad", "gitex", "f1-f1-etihad-airways-abu-dhabi-grand-prix-2025"] } }, { refs });
  assert.deepEqual(client.map((n) => [n.field, n.level]), [["projects", "warn"], ["projects", "info"]]);
  assert.match(client[0].text, /"f1-etihad" does not match any current project/);

  const project = reviewNotes(TYPE_DEFS.project, { title: "Aldar Wilds 2025", data: { year: 2020, sector: "Sport & entertainment", location: "Qatar", media: ["a"] } }, { sectors: ["Sport & Entertainment", "Sport & Entertainment"] });
  assert.deepEqual(project.map((n) => n.field), ["year", "sector", "location"]);
  assert.ok(project.every((n) => n.level !== "block"), "none of these stop saving or publishing");
  assert.match(project[2].text, /only a country.*Doha/);
  assert.equal(reviewNotes(TYPE_DEFS.project, { title: "X", data: { location: "Atlantis", media: ["a"] } }, {})[0].field, "location");

  const cats = [{ key: "kinetic", label: "Kinetic" }];
  const tech = (category?: string) => reviewNotes(TYPE_DEFS.technology, { title: "T", data: { category } }, { categories: cats });
  assert.deepEqual(publishBlocks(tech("kinetic")), {});
  assert.deepEqual(tech(undefined).map((n) => n.level), ["warn"]);
  assert.deepEqual(Object.keys(publishBlocks(tech("retired"))), ["category"]);
});

test("a technology's category is judged against the PUBLISHED list; the working copy of Site settings only changes the wording", () => {
  const published = [{ key: "kinetic", label: "Kinetic" }, { key: "ai", label: "AI" }];
  const working = [{ key: "kinetic", label: "Kinetic" }, { key: "holo", label: "Holographic" }]; // "holo" added and "ai" removed, neither published
  const notes = (category: string, withWorking = true) => reviewNotes(TYPE_DEFS.technology, { title: "T", data: { category } }, { publishedCategories: published, ...(withWorking ? { categories: working } : {}) });
  assert.deepEqual(notes("kinetic"), []);
  assert.match(publishBlocks(notes("holo")).category, /"Holographic" is in Site settings but has not been published/, "a draft-only category cannot go live");
  assert.match(publishBlocks(notes("holo", false)).category, /not in the published category list/, "the server (published list only) refuses it too");
  assert.deepEqual(publishBlocks(notes("ai")), {}, "a category that is still published stays publishable");
  assert.deepEqual(notes("ai").map((n) => n.level), ["warn"], "but its pending removal is pointed out");
  assert.match(publishBlocks(notes("gone")).category, /not in the published category list/);
});

test("the live category list follows the public pipeline's fallback rules, and a failed settings read is an explicit refusal", async () => {
  const custom = { technology_categories: [{ label: "Holographic" }] };
  assert.deepEqual(effectiveTechCategories(false, custom), TECH_CATEGORIES, "settings not served from the CMS: the built-in list, whatever the row says");
  assert.deepEqual(effectiveTechCategories(true, custom).map((c) => c.key), ["holographic"]);
  assert.deepEqual(effectiveTechCategories(true, { technology_categories: [] }), TECH_CATEGORIES, "an empty published list falls back to the built-in one");
  assert.deepEqual(effectiveTechCategories(true, null), TECH_CATEGORIES);

  const client = (init: { data: unknown; error: unknown }, site: { data: unknown; error: unknown } | "throw"): PublishCheckClient => ({
    rpc: async () => init,
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => { if (site === "throw") throw new Error("network"); return site; } }) }) }) }) }),
  });
  const ok = { data: ["setting", "technology"], error: null };
  const keys = async (c: PublishCheckClient) => { const r = await liveTechCategories(c); return r.ok ? r.value.map((x) => x.key) : r.error; };
  assert.deepEqual(await keys(client({ data: ["technology"], error: null }, { data: { data: custom }, error: null })), TECH_CATEGORIES.map((c) => c.key));
  assert.deepEqual(await keys(client(ok, { data: { data: custom }, error: null })), ["holographic"]);
  assert.deepEqual(await keys(client(ok, { data: null, error: null })), TECH_CATEGORIES.map((c) => c.key), "adopted but no published settings row: built-in list, as on the public site");
  for (const broken of [client({ data: null, error: { message: "x" } }, { data: null, error: null }), client(ok, { data: null, error: { message: "x" } }), client(ok, "throw")]) {
    assert.match(String(await keys(broken)), /could not be read, so this was not published/);
    const r = await publishErrors(broken, TYPE_DEFS.technology, "T", { category: "kinetic", summary: "S" });
    assert.equal(r.ok, false, "publishing is refused, not waved through, when the list cannot be read");
  }
  const good = await publishErrors(client(ok, { data: { data: custom }, error: null }), TYPE_DEFS.technology, "T", { category: "kinetic", summary: "S" });
  assert.ok(good.ok && /not in the published category list/.test(good.value.errors.category), "a built-in category that the published list dropped is refused");
  const fine = await publishErrors(client(ok, { data: { data: custom }, error: null }), TYPE_DEFS.technology, "T", { category: "holographic", summary: "S" });
  assert.ok(fine.ok && Object.keys(fine.value.errors).length === 0);
});

test("client links resolve only to published projects: exact slug, else one unambiguous redirect; never by name", () => {
  const published = new Set(["whx", "f1-f1-etihad-airways-abu-dhabi-grand-prix-2025", "b"]);
  const redirects = new Map([["/work/f1-etihad", "/work/f1-f1-etihad-airways-abu-dhabi-grand-prix-2025"], ["/work/a", "/work/b"], ["/work/gone", "/work/unpublished"], ["/work/out", "https://example.com/x"]]);
  const r = (slugs: string[]) => resolveClientProjects(slugs, published, redirects);
  assert.deepEqual(r(["whx"]), ["whx"]);
  assert.deepEqual(r(["f1-etihad"]), ["f1-f1-etihad-airways-abu-dhabi-grand-prix-2025"]);
  assert.deepEqual(r(["a", "b"]), ["b"], "no duplicates");
  assert.deepEqual(r(["gone", "out", "etihad", "f1"]), [], "drafts, external targets and look-alike names are never linked");
});

test("work filters: read from and written to the address, other parameters kept", async () => {
  const { readWorkFilters, writeWorkFilters, EMPTY_WORK_FILTERS } = await import("./listing.ts");
  const f = readWorkFilters("?sector=probe+sector&region=uae&year=2025&utm_source=x&q=%20kinetic%20");
  assert.deepEqual(f, { ...EMPTY_WORK_FILTERS, sector: "probe sector", region: "uae", year: "2025", q: "kinetic" });
  assert.equal(writeWorkFilters("?utm_source=x&sector=old", { ...EMPTY_WORK_FILTERS, tech: "triaxis" }), "?utm_source=x&tech=triaxis");
  assert.equal(writeWorkFilters("?sector=old", EMPTY_WORK_FILTERS), "");
  assert.deepEqual(readWorkFilters(writeWorkFilters("", f)), f, "round trip");
});

test("work filters: every chosen filter must match; search covers title, client, event, location, sector and technology names", async () => {
  const { matchesWork, featuredFirst, EMPTY_WORK_FILTERS: E } = await import("./listing.ts");
  const p = { title: "World Defense Show 2026", client: "SAMI", event: "WDS", location: "Riyadh, Saudi Arabia", countries: ["sa"], sector: "Defence &  Aviation", region: "ksa", year: 2026, projectType: "event", technologies: ["triaxis"], techNames: ["TriAxis"] };
  assert.equal(matchesWork(p, E), true);
  assert.equal(matchesWork(p, { ...E, sector: "defence & aviation", region: "ksa", country: "sa", tech: "triaxis", type: "event", year: "2026" }), true);
  for (const miss of [{ sector: "healthcare" }, { region: "uae" }, { country: "ae" }, { tech: "dna-xs" }, { type: "permanent" }, { year: "2025" }, { q: "hologram" }]) assert.equal(matchesWork(p, { ...E, ...miss }), false, JSON.stringify(miss));
  for (const q of ["defense", "sami", "RIYADH  triaxis", "aviation", "wds", "Défense"]) assert.equal(matchesWork(p, { ...E, q }), true, q);
  assert.equal(matchesWork(p, { ...E, q: "riyadh hologram" }), false, "every word must match");
  // A project in several countries matches each of them, and counts for the UAE and Saudi Arabia regions whatever its Region field says.
  const tour = { title: "Roadshow", location: "UAE, Qatar, Oman, Bahrain, KSA", countries: ["ae", "qa", "om", "bh", "sa"], region: "international", technologies: [] };
  for (const country of ["ae", "qa", "om", "bh", "sa"]) assert.equal(matchesWork(tour, { ...E, country }), true, country);
  assert.equal(matchesWork(tour, { ...E, country: "kw" }), false);
  for (const region of ["uae", "ksa", "international"]) assert.equal(matchesWork(tour, { ...E, region }), true, region);
  assert.equal(matchesWork(tour, { ...E, region: "europe" }), false);
  assert.equal(matchesWork(tour, { ...E, q: "bahrain" }), true);
  assert.deepEqual(featuredFirst([{ id: 1 }, { id: 2, featured: true }, { id: 3 }, { id: 4, featured: true }]).map((x) => x.id), [2, 4, 1, 3]);
});
