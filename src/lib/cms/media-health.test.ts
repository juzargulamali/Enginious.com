import test from "node:test";
import assert from "node:assert/strict";
import { mediaIssues, UNUSED_MEDIA_HREF } from "./media-health.ts";
import { mediaUsage, usesByRecord, describeUses } from "./media-usage.ts";
import { TYPE_DEFS } from "./schema.ts";
import type { HealthItem, HealthMedia, HealthSnapshot } from "./health-types.ts";

const item = (o: Partial<HealthItem> & Pick<HealthItem, "id" | "type" | "title">): HealthItem => ({ slug: o.id, status: "published", version: 1, publishedVersion: 1, updatedAt: "2026-01-01", sortOrder: 0, featured: false, draft: {}, live: null, liveSlug: null, liveTitle: null, ...o });
const media = (o: Partial<HealthMedia> & { id: string }): HealthMedia => ({ kind: "scene", status: "real", visibility: "public", published: true, alt: "A described picture", caption: null, title: null, width: 1600, height: 900, bytes: 1000, mime: "image/webp", ...o });
const snap = (o: Partial<HealthSnapshot>): HealthSnapshot => ({ items: [], media: [], redirects: [], slugHistory: [], initialised: ["project", "technology", "setting"], complete: { items: true, published: true, media: true, redirects: true, history: true, adoption: true }, ...o });
const codes = (s: HealthSnapshot) => mediaIssues(s, ["builtin-photo"]).map((i) => `${i.code}/${i.severity}/${i.scope}`).sort();

test("usage: media, mediaList and ids inside repeated rows are found, per copy", () => {
  const defs = { ...TYPE_DEFS, project: { ...TYPE_DEFS.project, fields: [...TYPE_DEFS.project.fields, { key: "steps_x", label: "Steps", type: "records" as const, fields: [{ key: "pic", label: "Picture", type: "media" as const }] }] } };
  const u = mediaUsage([{ id: "p1", type: "project", title: "Wall", status: "published", draft: { video_poster: "a", media: ["b", "c"], steps_x: [{ pic: "d" }] }, live: { video_poster: "a", media: ["b"] } }], defs);
  assert.deepEqual(u.get("a")!.map((x) => [x.field, x.where]), [["video_poster", "both"]]);
  assert.equal(u.get("b")![0].where, "both");
  assert.equal(u.get("c")![0].where, "draft");
  assert.deepEqual([u.get("d")![0].field, u.get("d")![0].fieldLabel, u.get("d")![0].where], ["steps_x", "Steps: Picture", "draft"]);
  assert.equal(u.has("zzz"), false);
});

test("usage: a slug in a link field is not a media use, unless the id is known and mentioned elsewhere", () => {
  const items = [{ id: "p1", type: "project", title: "Wall", draft: { client: "acme", notes_x: "logo-1" }, live: null }];
  assert.equal(mediaUsage(items).size, 0);
  const u = mediaUsage(items, TYPE_DEFS, ["logo-1"]);
  assert.deepEqual(u.get("logo-1")!.map((x) => [x.field, x.fieldLabel, x.where]), [["", "Another field", "draft"]]);
});

test("usage: one line per record, with every field named", () => {
  const u = mediaUsage([{ id: "t1", type: "technology", title: "Arm", draft: { showcase_image: "a", media: ["a"] }, live: { media: ["a"] } }]);
  const recs = usesByRecord(u.get("a")!);
  assert.equal(recs.length, 1); assert.equal(recs[0].fields.length, 2); assert.equal(recs[0].where, "both");
  assert.match(describeUses(u.get("a")!), /^Arm \(Technology, live and draft\)$/);
});

test("health: a private or unpublished file on a live record needs attention and affects visitors", () => {
  const s = snap({ items: [item({ id: "p1", type: "project", title: "Wall", draft: { media: ["priv", "hid"] }, live: { media: ["priv", "hid"] } })], media: [media({ id: "priv", visibility: "private" }), media({ id: "hid", published: false })] });
  const iss = mediaIssues(s, []);
  assert.deepEqual(iss.map((i) => [i.code, i.severity, i.visitorsAffected, i.group]), [["media.not_public", "attention", true, "media"], ["media.not_public", "attention", true, "media"]]);
  assert.match(iss[0].what, /private/); assert.match(iss[1].what, /not available to public pages/);
  assert.equal(new Set(iss.map((i) => i.id)).size, 2);
});

test("health: the same private file used only in a working copy is not reported", () => {
  const s = snap({ items: [item({ id: "p1", type: "project", title: "Wall", status: "draft", draft: { media: ["priv"] } })], media: [media({ id: "priv", visibility: "private" })] });
  assert.deepEqual(codes(s), []);
});

test("health: a missing id is attention when live, recommended when only in the draft; built-in images are never missing", () => {
  const s = snap({ items: [
    item({ id: "p1", type: "project", title: "Live one", draft: { video_poster: "gone" }, live: { video_poster: "gone" } }),
    item({ id: "p2", type: "project", title: "Draft one", status: "draft", draft: { video_poster: "gone2", media: ["builtin-photo"] } }),
  ] });
  assert.deepEqual(codes(s), ["media.missing/attention/both", "media.missing/recommended/draft"]);
  const live = mediaIssues(s, ["builtin-photo"]).find((i) => i.severity === "attention")!;
  assert.equal(live.href, "/admin/content/project/p1#f-video_poster"); assert.equal(live.visitorsAffected, true);
});

test("health: a published record of a type the site does not serve from the CMS yet counts as draft use", () => {
  const s = snap({ initialised: [], items: [item({ id: "p1", type: "project", title: "Wall", draft: { media: ["priv", "gone"] }, live: { media: ["priv", "gone"] } })], media: [media({ id: "priv", visibility: "private" })] });
  assert.deepEqual(codes(s), ["media.missing/recommended/draft"]);
});

test("health: live image without alt text is one issue per image; a missing caption is not an issue", () => {
  const s = snap({ items: [item({ id: "p1", type: "project", title: "A", draft: {}, live: { media: ["noalt", "fine"] } }), item({ id: "p2", type: "project", title: "B", draft: {}, live: { video_poster: "noalt" } })], media: [media({ id: "noalt", alt: " " }), media({ id: "fine", caption: null })] });
  assert.deepEqual(codes(s), ["media.alt_missing/attention/live"]);
});

test("health: unused files are ONE site-wide note with the count and a link to the filtered list", () => {
  const s = snap({ items: [item({ id: "p1", type: "project", title: "A", draft: { media: ["used"] } })], media: [media({ id: "used" }), media({ id: "u1" }), media({ id: "u2" })] });
  const iss = mediaIssues(s, []);
  assert.equal(iss.length, 1);
  assert.deepEqual([iss[0].code, iss[0].severity, iss[0].scope, iss[0].record, iss[0].href, iss[0].visitorsAffected], ["media.unused", "recommended", "site", null, UNUSED_MEDIA_HREF, false]);
  assert.match(iss[0].what, /^2 files/);
});

test("health: an incomplete read is reported as unverified; nothing is guessed", () => {
  const base = { items: [item({ id: "p1", type: "project", title: "A", draft: { media: ["gone"] }, live: { media: ["gone", "priv"] } })], media: [media({ id: "priv", visibility: "private" }), media({ id: "u1" })] };
  const noMedia = mediaIssues(snap({ ...base, complete: { items: true, published: true, media: false, redirects: true, history: true, adoption: true } }), []);
  assert.deepEqual(noMedia.map((i) => i.code), ["media.unverified", "media.not_public"]); // no "missing", no "unused"
  assert.equal(noMedia[0].severity, "unverified"); assert.equal(noMedia[0].visitorsAffected, null);
  const noItems = mediaIssues(snap({ ...base, complete: { items: false, published: true, media: true, redirects: true, history: true, adoption: true } }), []);
  assert.deepEqual(noItems.map((i) => i.code).sort(), ["media.missing", "media.not_public", "media.unverified"]); // facts about records that WERE read, but no "unused"
});

test("list: search, filters and counts", async () => {
  const { filterMedia, mediaCounts } = await import("./media-usage.ts");
  const rows = [
    { id: "stand-a1", kind: "scene", status: "concept", visibility: "public", published: true, alt: "A kinetic stand", title: "Stand", caption: "At the show" },
    { id: "cut-b2", kind: "scene", status: "real", visibility: "private", published: true, alt: "", title: null, caption: null, original_name: "IMG_0042.png" },
    { id: "profile-c3", kind: "document", status: "real", visibility: "public", published: true, alt: "Company profile", title: "Profile", caption: null },
  ];
  const usage = mediaUsage([{ id: "s", type: "setting", title: "Site settings", draft: { company_profile: "profile-c3" }, live: null }]);
  const ids = (f: Parameters<typeof filterMedia>[1]) => filterMedia(rows, f, usage).map((r) => r.id);
  assert.deepEqual(ids({ q: "KINETIC stand" }), ["stand-a1"]);
  assert.deepEqual(ids({ q: "img_0042" }), ["cut-b2"]); assert.deepEqual(ids({ q: "b2" }), ["cut-b2"]);
  assert.deepEqual(ids({ kind: "document" }), ["profile-c3"]); assert.deepEqual(ids({ visibility: "private" }), ["cut-b2"]); assert.deepEqual(ids({ status: "real", kind: "scene" }), ["cut-b2"]);
  assert.deepEqual(ids({ show: "unused" }), ["stand-a1", "cut-b2"]);
  assert.deepEqual(ids({ show: "no-alt" }), ["cut-b2"]); assert.deepEqual(ids({ show: "no-caption" }), ["cut-b2"]); // a PDF is never "missing a caption"
  assert.deepEqual(mediaCounts(rows, usage), { all: 3, kind: { scene: 2, document: 1 }, public: 2, private: 1, unused: 2, noAlt: 1, noCaption: 1 });
});

test("health: an image marked real that may be stock is a review note with its evidence labelled and an editor link, never a reclassification", () => {
  const rows = [
    { ...media({ id: "by-name", title: "Lobby" }), original_name: "shutterstock_123.jpg" },
    { ...media({ id: "by-licence", title: "Wall" }), licence: "Unsplash License", original_name: "wall.jpg" },
    { ...media({ id: "labelled", status: "stock" }), licence: "Unsplash License", original_name: "x-unsplash.jpg" },
    { ...media({ id: "ours" }), licence: "Supplied by Enginious", original_name: "DSC_0042.jpg" },
  ];
  const before = JSON.stringify(rows);
  const s = snap({ items: [item({ id: "p1", type: "project", title: "Wall", draft: { media: ["by-name", "by-licence", "labelled", "ours"] }, live: { media: ["by-name", "by-licence", "labelled", "ours"] } })], media: rows });
  const iss = mediaIssues(s, []).filter((i) => i.code === "media.stock_as_real");
  assert.deepEqual(iss.map((i) => [i.id, i.severity, i.group, i.href]), [
    ["media.stock_as_real:site:by-name", "recommended", "media", "/admin/media/by-name#m-status"],
    ["media.stock_as_real:site:by-licence", "recommended", "media", "/admin/media/by-licence#m-status"]]);
  assert.match(iss[0].what, /"Lobby" is marked as a real photograph but may be a stock picture \(filename hint only\)/);
  assert.match(iss[0].why, /Filename hint only: the uploaded file's name contains "shutterstock"/);
  assert.match(iss[1].what, /\(from its licence, source or credit\)/);
  assert.match(iss[1].why, /the licence names Unsplash/);
  assert.match(iss[0].fix, /Nothing is changed automatically/);
  assert.equal(JSON.stringify(rows), before, "the library rows are not modified");
});
