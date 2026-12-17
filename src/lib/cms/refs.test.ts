import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanData, TYPE_DEFS, type Data } from "./schema.ts";
import { allRefFields, applyRepairs, auditRefs, bindRefIds, followRedirect, newInvalidRefs, pickRefIds, publicResolver, redirectIndex, refIdsOf, showCurrentSlugs, slugEvidence, slugStanding, type AuditInput, type AuditItem } from "./refs.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, type: AuditItem["type"], slug: string, o: Partial<AuditItem> = {}): AuditItem => ({ id: id(n), type, slug, title: o.title ?? slug.replace(/-/g, " "), status: "published", version: 3, draft: {}, live: {}, liveSlug: slug, ...o });
const input = (items: AuditItem[], o: Partial<AuditInput> = {}): AuditInput => ({ items, redirects: [], slugHistory: [], initialised: ["project", "technology", "client", "solution", "region", "article", "person", "testimonial"], complete: { items: true, redirects: true, history: true }, ...o });
const only = (f: ReturnType<typeof auditRefs>, stored: string) => { const hit = f.filter((x) => x.stored === stored); assert.equal(hit.length, 1, `one finding for ${stored}`); return hit[0]; };

test("every link field of the schema is covered, and cleanData keeps ids only for slugs still stored", () => {
  const keys = allRefFields().map((f) => `${f.type}.${f.key}`).sort();
  assert.deepEqual(keys, ["article.author", "article.projects", "article.technologies", "build_stage.projects", "build_stage.technologies", "client.projects", "faq.solutions", "faq.technologies", "project.related", "project.technologies", "region.projects", "region.services_dubai", "region.services_local", "region.team", "region.technologies", "solution.projects", "solution.technologies", "technology.avoid_with", "technology.pairs_with", "technology.projects", "technology.related", "testimonial.client", "testimonial.project"]);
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

const pj = (n: number, slug: string) => ({ id: id(n), type: "project" as const, slug });
const clear = slugEvidence([], [], true);

test("save: a stored identity is never replaced by the current holder of its slug (deleted, renamed or reused target)", () => {
  // The client was tied to project 3 under the slug "beta". Project 3 was deleted and a new, unrelated project 9 took the slug.
  const prev: Data = { projects: ["alpha", "beta"], ref_ids: { projects: { alpha: id(1), beta: id(3) } } };
  const known = [pj(1, "alpha"), pj(9, "beta")];
  // Sent back unchanged, with the ids...
  assert.deepEqual(bindRefIds("client", { ...prev }, known, prev, clear).ref_ids, { projects: { alpha: id(1), beta: id(3) } });
  // ...or with the ids stripped by an old browser tab: the stored identity still wins.
  assert.deepEqual(bindRefIds("client", { projects: ["alpha", "beta"] }, known, prev, clear).ref_ids, { projects: { alpha: id(1), beta: id(3) } });
  // ...or with a made-up id for a slug it does not hold: ignored.
  assert.deepEqual(bindRefIds("client", { projects: ["beta"], ref_ids: { projects: { beta: id(1) } } }, known, prev, clear).ref_ids, { projects: { beta: id(3) } });
  // Only an explicit choice of the record that holds the slug now replaces it (the editor removed the link and picked project 9).
  assert.deepEqual(bindRefIds("client", { projects: ["beta"], ref_ids: { projects: { beta: id(9) } } }, known, prev, clear).ref_ids, { projects: { beta: id(9) } });
  // Removing the link removes the identity.
  assert.equal(bindRefIds("client", { projects: [] as string[] }, known, prev, clear).ref_ids, undefined);
  // The public site shows nothing for the unresolved identity rather than project 9.
  const rel = publicResolver(() => [{ item_id: id(1), type: "project", slug: "alpha" }, { item_id: id(9), type: "project", slug: "beta" }], []);
  assert.deepEqual(rel.list(bindRefIds("client", { ...prev }, known, prev, clear), "projects", "project"), ["alpha"]);
});

test("save: a slug-only link is tied to the current holder only when the slug never belonged to anything else", () => {
  const known = [pj(1, "alpha"), pj(9, "beta"), pj(5, "gamma"), { id: id(2), type: "technology" as const, slug: "delta" }];
  const prev: Data = { projects: ["alpha", "beta", "gamma", "delta", "nobody"] };
  const ev = slugEvidence([{ item_id: id(1), type: "project", slug: "alpha" }, { item_id: id(9), type: "project", slug: "beta" }, { item_id: id(3), type: "project", slug: "beta" }, { item_id: "deleted:41", type: "project", slug: "gamma" }], [], true);
  // alpha: only ever project 1. beta: project 3 held it before project 9. gamma: a deleted record held it. delta: a technology, not a project.
  assert.deepEqual(bindRefIds("client", { ...prev }, known, prev, ev).ref_ids, { projects: { alpha: id(1) } });
  // History unread or not supplied: nothing is assumed.
  assert.equal(bindRefIds("client", { ...prev }, known, prev, slugEvidence([], [], false)).ref_ids, undefined);
  assert.equal(bindRefIds("client", { ...prev }, known, prev).ref_ids, undefined);
  // The slug's own address redirects elsewhere: it used to be something else.
  assert.equal(bindRefIds("client", { projects: ["alpha"] }, known, { projects: ["alpha"] }, slugEvidence([], [{ source_path: "/work/alpha", target: "/work/other" }], true)).ref_ids, undefined);
  assert.equal(slugStanding(ev, "project", "beta", id(9)), "reused");
  assert.equal(slugStanding(ev, "project", "alpha", id(1)), "clear");
  // A link chosen in the editor arrives with the identity of the record that was picked, ambiguous slug or not.
  const picked = pickRefIds({ projects: ["alpha", "beta"] }, "projects", ["alpha"], ["alpha", "beta"], [{ id: id(1), slug: "alpha" }, { id: id(9), slug: "beta" }]);
  assert.deepEqual(picked.ref_ids, { projects: { beta: id(9) } }); // alpha was already there and had no identity: untouched
  assert.deepEqual(bindRefIds("client", picked, known, { projects: ["alpha"] }, ev).ref_ids, { projects: { alpha: id(1), beta: id(9) } });
  // Removing a link in the editor drops its identity; re-adding the same slug takes the identity of the record picked now.
  const removed = pickRefIds({ ref_ids: { projects: { beta: id(3) } } }, "projects", ["beta"], undefined, []);
  assert.equal(removed.ref_ids, undefined);
  assert.deepEqual(pickRefIds({ projects: ["beta"] }, "projects", undefined, ["beta"], [{ id: id(9), slug: "beta" }]).ref_ids, { projects: { beta: id(9) } });
});

test("the editor shows a bound link under its record's current slug and saving keeps the identity", () => {
  const known = [pj(1, "alpha"), pj(3, "beta-renamed")];
  const stored: Data = { projects: ["alpha", "beta", "legacy"], ref_ids: { projects: { alpha: id(1), beta: id(3) } } };
  const shown = showCurrentSlugs("client", stored, new Map(known.map((t) => [t.id, t])));
  assert.deepEqual(shown.projects, ["alpha", "beta-renamed", "legacy"]);
  assert.deepEqual(refIdsOf(shown).projects, { alpha: id(1), "beta-renamed": id(3) });
  const saved = bindRefIds("client", shown, known, stored, clear);
  assert.deepEqual(saved.projects, ["alpha", "beta-renamed", "legacy"]);
  assert.deepEqual(saved.ref_ids, { projects: { alpha: id(1), "beta-renamed": id(3) } }); // "legacy" matches nothing: stays text
});

test("audit: never healthy on unread data; deleted bound target; built-in targets; two past owners", () => {
  const items = [item(1, "project", "a"), item(2, "project", "b"), item(10, "client", "acme", { draft: { projects: ["a", "zzz", "twice", "was-deleted"], ref_ids: { projects: { "was-deleted": id(99) } } }, live: null, status: "draft", liveSlug: null }), item(11, "testimonial", "t1", { draft: { client: "starter-co" }, live: null, status: "draft", liveSlug: null })];
  assert.ok(auditRefs(input(items, { complete: { items: false, redirects: true, history: true } })).every((x) => x.cls === "unverified"));
  const partial = auditRefs(input(items, { complete: { items: true, redirects: true, history: false } }));
  assert.equal(only(partial, "a").cls, "unverified"); assert.equal(only(partial, "zzz").cls, "unverified"); // even a matching slug is not called valid while its history is unread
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

test("audit: a slug reused after its first owner was renamed or deleted is ambiguous, and affects visitors when live", () => {
  const client = (draft: Data, live: Data | null) => item(10, "client", "acme", { draft, live, status: live ? "published" : "draft", liveSlug: live ? "acme" : null });
  const items = [item(1, "project", "old-name-2"), item(9, "project", "reused"), client({ projects: ["reused"] }, { projects: ["reused"] })];
  const renamed = only(auditRefs(input(items, { slugHistory: [{ item_id: id(1), type: "project", slug: "reused" }, { item_id: id(9), type: "project", slug: "reused" }] })), "reused");
  assert.equal(renamed.cls, "ambiguous"); assert.equal(renamed.visitorsAffected, true); assert.equal(renamed.proposal, undefined);
  assert.deepEqual(renamed.candidates.map((c) => c.id).sort(), [id(1), id(9)]);
  const deleted = only(auditRefs(input(items, { slugHistory: [{ item_id: id(404), type: "project", slug: "reused" }, { item_id: id(9), type: "project", slug: "reused" }] })), "reused");
  assert.equal(deleted.cls, "ambiguous"); assert.match(deleted.evidence.join(" "), /since been deleted/);
  const viaAudit = only(auditRefs(input(items, { slugHistory: [{ item_id: "deleted:7", type: "project", slug: "reused" }] })), "reused");
  assert.equal(viaAudit.cls, "ambiguous");
  // No current holder, only a deleted one: missing, with the reason, and no proposal.
  const gone = only(auditRefs(input([client({ projects: ["was-here"] }, null)], { slugHistory: [{ item_id: id(404), type: "project", slug: "was-here" }] })), "was-here");
  assert.equal(gone.cls, "missing"); assert.equal(gone.proposal, undefined);
  // Once tied to an identity, the same text is no longer ambiguous: it follows the record.
  const bound = only(auditRefs(input([item(1, "project", "old-name-2"), item(9, "project", "reused"), client({ projects: ["reused"], ref_ids: { projects: { reused: id(1) } } }, null)], { slugHistory: [{ item_id: id(1), type: "project", slug: "reused" }] })), "reused");
  assert.equal(bound.cls, "outdated"); assert.equal(bound.proposal?.target.id, id(1)); assert.equal(bound.proposal?.basis, "identity");
});

test("publish safeguard: exemption compares identity, not slug text", () => {
  const known = [pj(1, "real"), pj(2, "target"), pj(9, "reused")];
  const redirects = [{ source_path: "/work/moved", target: "/work/target" }];
  const ev = slugEvidence([{ item_id: id(3), type: "project", slug: "reused" }], [], true);
  const bad = (draft: Data, live: Data | null) => newInvalidRefs("client", draft, live, known, redirects, new Set(), ev).map((b) => `${b.stored}:${b.why}`);
  assert.deepEqual(bad({ projects: ["real", "moved", "ghost"] }, null), ["ghost:missing"]);
  assert.deepEqual(bad({ projects: ["real", "ghost"] }, { projects: ["ghost"] }), []); // the same unbound link is already live: reported by Content Health, not a block on unrelated edits
  assert.deepEqual(bad({ projects: ["x"], ref_ids: { projects: { x: id(1) } } }, null), []);
  assert.deepEqual(bad({ projects: ["real"], ref_ids: { projects: { real: id(50) } } }, null), ["real:missing"]); // bound to a deleted record
  // Same slug text live, but the identity changed: this is a different link and is judged.
  assert.deepEqual(bad({ projects: ["real"], ref_ids: { projects: { real: id(50) } } }, { projects: ["real"], ref_ids: { projects: { real: id(1) } } }), ["real:missing"]);
  assert.deepEqual(bad({ projects: ["real"], ref_ids: { projects: { real: id(50) } } }, { projects: ["real"] }), ["real:missing"]);
  assert.deepEqual(bad({ projects: ["real"], ref_ids: { projects: { real: id(2) } } }, { projects: ["real"], ref_ids: { projects: { real: id(1) } } }), []); // changed to another real record: allowed
  // The same broken identity is already live: unchanged, so not blocked here.
  assert.deepEqual(bad({ projects: ["real"], ref_ids: { projects: { real: id(50) } } }, { projects: ["real"], ref_ids: { projects: { real: id(50) } } }), []);
  // A slug-only link to a reused slug: refused when new, left alone when it is already live unchanged.
  assert.deepEqual(bad({ projects: ["reused"] }, null), ["reused:reused"]);
  assert.deepEqual(bad({ projects: ["reused"] }, { projects: ["reused"] }), []);
  assert.deepEqual(bad({ projects: ["reused"], ref_ids: { projects: { reused: id(9) } } }, { projects: ["reused"] }), []); // decided by a person: allowed
  assert.deepEqual(newInvalidRefs("testimonial", { client: "anything" }, null, [], [], new Set(["client"] as const)), []);
});
