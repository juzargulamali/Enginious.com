import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanData, TYPE_DEFS, type Data } from "./schema.ts";
import { allRefFields, applyRepairs, auditRefs, bindRefIds, followRedirect, newInvalidRefs, publicResolver, redirectIndex, refIdsOf, showCurrentSlugs, type AuditInput, type AuditItem } from "./refs.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, type: AuditItem["type"], slug: string, o: Partial<AuditItem> = {}): AuditItem => ({ id: id(n), type, slug, title: o.title ?? slug.replace(/-/g, " "), status: "published", version: 3, draft: {}, live: {}, liveSlug: slug, ...o });
const input = (items: AuditItem[], o: Partial<AuditInput> = {}): AuditInput => ({ items, redirects: [], slugHistory: [], initialised: ["project", "technology", "client", "solution", "region", "article", "person", "testimonial"], complete: { items: true, redirects: true, history: true }, ...o });
const only = (f: ReturnType<typeof auditRefs>, stored: string) => { const hit = f.filter((x) => x.stored === stored); assert.equal(hit.length, 1, `one finding for ${stored}`); return hit[0]; };

test("every link field of the schema is covered, and cleanData keeps ids only for slugs still stored", () => {
  const keys = allRefFields().map((f) => `${f.type}.${f.key}`).sort();
  assert.deepEqual(keys, ["article.author", "article.projects", "article.technologies", "client.projects", "project.technologies", "region.projects", "region.services_dubai", "region.services_local", "solution.projects", "solution.technologies", "technology.projects", "testimonial.client", "testimonial.project"]);
  const { data, errors } = cleanData(TYPE_DEFS.client, { projects: ["a", "b"], ref_ids: { projects: { a: id(1), gone: id(2), b: "not-an-id" }, nonsense: { a: id(1) } }, junk: 1 });
  assert.deepEqual(errors, {});
  assert.deepEqual(data.ref_ids, { projects: { a: id(1) } });
  assert.equal(cleanData(TYPE_DEFS.client, { projects: ["a"] }).data.ref_ids, undefined);
});

test("public resolution: id first, then slug, then redirect; never an unpublished target; slug reuse cannot capture a bound link", () => {
  const rows = [{ item_id: id(1), type: "project" as const, slug: "new-name" }, { item_id: id(2), type: "project" as const, slug: "old-name" }, { item_id: id(3), type: "project" as const, slug: "plain" }];
  const r = publicResolver((t) => (t === "project" ? rows : []), [{ source_path: "/work/moved", target: "/work/plain" }, { source_path: "/work/chain-a", target: "/work/chain-b" }, { source_path: "/work/chain-b", target: "/work/new-name" }]);
  // "old-name" was item 1's slug when linked; item 1 was renamed and item 2 took the slug. The id keeps the link on item 1.
  const data: Data = { projects: ["old-name", "plain", "moved", "nowhere", "chain-a", "draft-only"], ref_ids: { projects: { "old-name": id(1), "draft-only": id(9) } } };
  assert.deepEqual(r.list(data, "projects", "project"), ["new-name", "plain"]); // moved -> plain and chain-a -> new-name are duplicates of links already shown
  assert.deepEqual(r.list({ projects: ["old-name"] }, "projects", "project"), ["old-name"]); // legacy text follows the current holder
  assert.equal(r.one({ project: "moved" }, "project", "project"), "plain");
  assert.equal(r.one({ project: "draft-only", ref_ids: { project: { "draft-only": id(9) } } }, "project", "project"), undefined);
  assert.deepEqual(r.list({ projects: ["b", "a"] , ref_ids: { projects: { a: id(3), b: id(1) } } }, "projects", "project"), ["new-name", "plain"]); // order kept
});

test("redirect chains, loops, conflicts and targets elsewhere", () => {
  const ix = redirectIndex([{ source_path: "/work/a", target: "/work/b" }, { source_path: "/work/b", target: "/work/c/" }, { source_path: "/work/x", target: "/work/y" }, { source_path: "/work/y", target: "/work/x" }, { source_path: "/work/two", target: "/work/p" }, { source_path: "/work/two", target: "/work/q" }, { source_path: "/work/out", target: "/contact" }, { source_path: "/work/off", target: "/work/z", enabled: false }]);
  assert.deepEqual(followRedirect(ix, "project", "a"), { kind: "ok", slug: "c", hops: 2 });
  assert.equal(followRedirect(ix, "project", "x").kind, "loop");
  assert.equal(followRedirect(ix, "project", "two").kind, "conflict");
  assert.equal(followRedirect(ix, "project", "out").kind, "outside");
  assert.equal(followRedirect(ix, "project", "off").kind, "none");
  assert.equal(followRedirect(ix, "client", "a").kind, "none"); // clients have no public address, so no redirects
});

test("save binds by current slug, keeps a verified id, drops an id whose record is gone; the editor shows the current slug", () => {
  const known = [{ id: id(1), type: "project" as const, slug: "alpha" }, { id: id(2), type: "technology" as const, slug: "alpha" }, { id: id(3), type: "project" as const, slug: "beta-renamed" }];
  const bound = bindRefIds("client", { projects: ["alpha", "beta", "legacy"], ref_ids: { projects: { beta: id(3), legacy: id(77) } } }, known);
  assert.deepEqual(bound.ref_ids, { projects: { alpha: id(1), beta: id(3) } }); // technology "alpha" is not a project; unknown id 77 dropped, "legacy" stays unbound text
  assert.deepEqual(bound.projects, ["alpha", "beta", "legacy"]);
  const shown = showCurrentSlugs("client", bound, new Map(known.map((t) => [t.id, t])));
  assert.deepEqual(shown.projects, ["alpha", "beta-renamed", "legacy"]);
  assert.deepEqual(refIdsOf(shown).projects, { alpha: id(1), "beta-renamed": id(3) });
  assert.equal(showCurrentSlugs("client", { projects: ["alpha"], ref_ids: { projects: { alpha: id(1) } } }, new Map(known.map((t) => [t.id, t]))).projects instanceof Array, true);
});

test("audit: the eight classes", () => {
  const items = [
    item(1, "project", "expo-pavilion", { title: "Expo Pavilion 2020" }),
    item(2, "project", "museum-wall-2024", { title: "Museum Wall" }),
    item(3, "project", "draft-project", { status: "draft", live: null, liveSlug: null }),
    item(4, "project", "old-show", { status: "archived", live: null, liveSlug: null }),
    item(5, "project", "city-walk", { title: "City Walk" }),
    item(6, "project", "city-walk-2023", { title: "City Walk 2023" }),
    item(10, "client", "acme", { draft: { projects: ["expo-pavilion", "museum-wall", "renamed-no-redirect", "draft-project", "old-show", "ghost-pavilion", "city-walk", "bound-old"], ref_ids: { projects: { "bound-old": id(2) } } }, live: { projects: ["expo-pavilion", "museum-wall", "ghost-pavilion"] } }),
  ];
  const f = auditRefs(input(items, {
    redirects: [{ source_path: "/work/museum-wall", target: "/work/museum-wall-2024" }, { source_path: "/work/city-walk", target: "/work/city-walk-2023" }],
    slugHistory: [{ item_id: id(5), type: "project", slug: "renamed-no-redirect" }],
  }));
  assert.equal(only(f, "expo-pavilion").cls, "valid");
  assert.equal(only(f, "expo-pavilion").scope, "both");
  const viaRedirect = only(f, "museum-wall");
  assert.equal(viaRedirect.cls, "redirect"); assert.equal(viaRedirect.visitorsAffected, false); assert.equal(viaRedirect.proposal?.target.slug, "museum-wall-2024"); assert.equal(viaRedirect.proposal?.basis, "redirect");
  const outdated = only(f, "renamed-no-redirect");
  assert.equal(outdated.cls, "outdated"); assert.equal(outdated.proposal?.target.id, id(5)); assert.equal(outdated.proposal?.basis, "history");
  assert.equal(only(f, "draft-project").cls, "unpublished");
  assert.equal(only(f, "old-show").cls, "archived");
  const missing = only(f, "ghost-pavilion");
  assert.equal(missing.cls, "missing"); assert.equal(missing.visitorsAffected, true); assert.equal(missing.proposal, undefined);
  assert.deepEqual(missing.hints.map((h) => h.target.slug), ["expo-pavilion"]); // a lookalike is a hint only
  const reused = only(f, "city-walk"); // the slug has a holder AND a redirect that says it used to be someone else
  assert.equal(reused.cls, "ambiguous"); assert.deepEqual(reused.candidates.map((c) => c.slug).sort(), ["city-walk", "city-walk-2023"]); assert.equal(reused.proposal, undefined);
  const bound = only(f, "bound-old");
  assert.equal(bound.cls, "outdated"); assert.equal(bound.proposal?.basis, "identity"); assert.equal(bound.visitorsAffected, false);
});

test("audit: never healthy on unread data; deleted bound target; built-in targets; two past owners", () => {
  const items = [item(1, "project", "a"), item(2, "project", "b"), item(10, "client", "acme", { draft: { projects: ["a", "zzz", "twice", "was-deleted"], ref_ids: { projects: { "was-deleted": id(99) } } }, live: null, status: "draft", liveSlug: null }), item(11, "testimonial", "t1", { draft: { client: "starter-co" }, live: null, status: "draft", liveSlug: null })];
  assert.ok(auditRefs(input(items, { complete: { items: false, redirects: true, history: true } })).every((x) => x.cls === "unverified"));
  const partial = auditRefs(input(items, { complete: { items: true, redirects: true, history: false } }));
  assert.equal(only(partial, "a").cls, "valid"); assert.equal(only(partial, "zzz").cls, "unverified");
  const full = auditRefs(input(items, { slugHistory: [{ item_id: id(1), type: "project", slug: "twice" }, { item_id: id(2), type: "project", slug: "twice" }] }));
  assert.equal(only(full, "zzz").cls, "missing"); assert.equal(only(full, "twice").cls, "ambiguous"); assert.equal(only(full, "was-deleted").cls, "missing");
  // "client" here has one CMS record, so it is judged against the CMS. A type with no records and not adopted uses the built-in list.
  const starter = auditRefs(input([item(11, "testimonial", "t1", { draft: { client: "starter-co", project: "nope" }, live: null, status: "draft", liveSlug: null })], { initialised: ["testimonial"], starterSlugs: { client: ["starter-co"] } }));
  assert.equal(only(starter, "starter-co").cls, "valid"); assert.equal(only(starter, "nope").cls, "unverified");
});

test("repair: replace keeps order and other fields, binds the id, does not duplicate; a stale choice is skipped", () => {
  const data: Data = { name: "Acme", projects: ["one", "old", "three", "new"], ref_ids: { projects: { one: id(1) } }, _notes: "keep" };
  const r = applyRepairs("client", data, [{ field: "projects", stored: "old", action: "replace", target: { id: id(4), slug: "new" } }, { field: "projects", stored: "three", action: "remove" }, { field: "projects", stored: "not-there", action: "remove" }]);
  assert.deepEqual(r.data.projects, ["one", "new"]);
  assert.deepEqual(r.data.ref_ids, { projects: { one: id(1), new: id(4) } });
  assert.equal(r.data._notes, "keep"); assert.equal(r.data.name, "Acme");
  assert.equal(r.applied.length, 2); assert.equal(r.skipped.length, 1);
  const single = applyRepairs("testimonial", { client: "old-co" }, [{ field: "client", stored: "old-co", action: "replace", target: { id: id(7), slug: "new-co" } }]);
  assert.deepEqual(single.data, { client: "new-co", ref_ids: { client: { "new-co": id(7) } } });
  assert.equal(applyRepairs("client", data, []).data, data);
});

test("publish safeguard: only NEW links that match nothing are refused", () => {
  const known = [{ id: id(1), type: "project" as const, slug: "real" }, { id: id(2), type: "project" as const, slug: "target" }];
  const redirects = [{ source_path: "/work/moved", target: "/work/target" }];
  const bad = (draft: Data, live: Data | null) => newInvalidRefs("client", draft, live, known, redirects).map((b) => b.stored);
  assert.deepEqual(bad({ projects: ["real", "moved", "ghost"] }, null), ["ghost"]);
  assert.deepEqual(bad({ projects: ["real", "ghost"] }, { projects: ["ghost"] }), []); // already live: reported by Content Health, not a block on unrelated edits
  assert.deepEqual(bad({ projects: ["x"], ref_ids: { projects: { x: id(1) } } }, null), []);
  assert.deepEqual(bad({ projects: ["real"], ref_ids: { projects: { real: id(50) } } }, null), ["real"]); // bound to a deleted record
  assert.deepEqual(newInvalidRefs("testimonial", { client: "anything" }, null, [], [], new Set(["client"] as const)), []);
});
