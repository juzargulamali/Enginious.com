import { test } from "node:test";
import assert from "node:assert/strict";
import { assignSlots, compactPlan, groupFamily, surfaceNote, buildGallery, planGroups, pruneOrder, makeLead, tileFit, filmRatio, photoRef, filmRef, MAIN_FILM, type GalleryInput } from "./gallery.ts";

const PICS: Record<string, [number, number]> = { a: [1920, 1080], b: [1080, 1920], c: [1200, 1200], d: [1800, 1200], w: [1920, 1080] };
const pic = (id: string) => (PICS[id] ? { width: PICS[id][0], height: PICS[id][1], focal: [0.5, 0.5] as [number, number] } : undefined);
const film = (url: string, poster?: string) => ({ url, start: 0, seconds: 10, poster });
const MP4 = "https://cdn.example.test/a.mp4", MP4B = "https://cdn.example.test/b.mp4", SHORT = "https://www.youtube.com/shorts/AbCdEfGh123";
const refs = (i: GalleryInput) => buildGallery(i).map((x) => x.ref);
const base = (o: Partial<GalleryInput> = {}): GalleryInput => ({ photos: [], pic, ...o });

test("legacy record: main film, then photos in saved order, then more videos", () => {
  assert.deepEqual(refs(base({ video: film(MP4), photos: [{ id: "a" }, { id: "b" }], videos: [{ video: film(MP4B) }] })), [MAIN_FILM, "img:a", "img:b", filmRef({ video: { url: MP4B } })]);
});
test("no main film: the cover leads when it is one of the photos, otherwise the first photo", () => {
  assert.deepEqual(refs(base({ photos: [{ id: "a" }, { id: "b" }, { id: "c" }], cover: "c" })), ["img:c", "img:a", "img:b"]);
  assert.deepEqual(refs(base({ photos: [{ id: "a" }, { id: "b" }], cover: "zzz" })), ["img:a", "img:b"]);
});
test("a main film leads even when the cover is a photo", () => { assert.equal(refs(base({ video: film(MP4), photos: [{ id: "a" }], cover: "a" }))[0], MAIN_FILM); });
test("a photo listed twice shows once without an order, twice with explicit references", () => {
  assert.deepEqual(refs(base({ photos: [{ id: "a" }, { id: "a" }] })), ["img:a"]);
  assert.deepEqual(refs(base({ photos: [{ id: "a" }, { id: "b" }, { id: "a" }], order: ["img:a", "img:b", "img:a~2"] })), ["img:a", "img:b", "img:a~2"]);
});
test("stored order wins; unnamed items append in legacy order; stale references are ignored", () => {
  const i = base({ video: film(MP4), photos: [{ id: "a" }, { id: "b" }, { id: "c" }], order: ["img:c", "img:gone", MAIN_FILM, "img:c"] });
  assert.deepEqual(refs(i), ["img:c", MAIN_FILM, "img:a", "img:b"]);
  assert.deepEqual(pruneOrder(i.order, buildGallery(i)), ["img:c", MAIN_FILM]);
});
test("round trip: the order we would store reproduces exactly the same sequence", () => {
  const i = base({ video: film(MP4), photos: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }], videos: [{ uid: "abcd1234", video: film(MP4B) }], order: ["img:d", "film:abcd1234", "img:a"] });
  const first = refs(i); assert.deepEqual(refs({ ...i, order: first }), first);
});
test("changing the lead moves it to the front and loses nothing", () => {
  const r = makeLead(["img:a", "img:b", "img:c"], "img:c"); assert.deepEqual(r, ["img:c", "img:a", "img:b"]); assert.equal(makeLead(r, "img:zz").length, 3);
});
test("metadata follows identity, not position", () => {
  const framing = [{ ref: "img:b", fit: "fill" as const, caption: "Second" }];
  const one = buildGallery(base({ photos: [{ id: "a" }, { id: "b" }], framing }));
  const two = buildGallery(base({ photos: [{ id: "a" }, { id: "b" }], framing, order: ["img:b", "img:a"] }));
  assert.equal(one.find((x) => x.ref === "img:b")!.caption, "Second"); assert.equal(two[0].caption, "Second"); assert.equal(two[0].fit, "fill"); assert.equal(two[1].fit, "auto");
});
test("unavailable pictures and unsupported videos are skipped safely", () => {
  assert.deepEqual(refs(base({ photos: [{ id: "private" }, { id: "a" }], video: film("https://example.test/page.html"), videos: [{ video: film("not a url") }] })), ["img:a"]);
});
test("a poster that is not public is dropped, the film stays", () => {
  const g = buildGallery(base({ video: film(MP4, "nope") })); assert.equal(g.length, 1); assert.equal(g[0].image, undefined);
});
test("film shape: explicit format wins, Shorts are portrait, everything else is 16:9; never stretched", () => {
  assert.equal(filmRatio("auto", film(SHORT)), 9 / 16); assert.equal(filmRatio("auto", film(MP4)), 16 / 9);
  assert.equal(filmRatio("portrait", film(MP4)), 9 / 16); assert.equal(filmRatio("square", film(SHORT)), 1); assert.equal(filmRatio("original", film(MP4), 0.8), 0.8);
  const g = buildGallery(base({ video: film(MP4, "w"), framing: [{ ref: MAIN_FILM, format: "portrait" }] }));
  assert.equal(g[0].orient, "portrait"); assert.equal(g[0].stillRatio, 1920 / 1080); // a wide cover for an upright film stays a wide cover
});
test("a film row without an id keeps a stable reference derived from its address", () => {
  const f = { video: film(MP4) }; assert.equal(filmRef(f), filmRef({ video: film(MP4) })); assert.notEqual(filmRef(f), filmRef({ video: film(MP4B) }));
});
test("layout plan: sizes 1..6 are single groups; larger sets never end with one orphan tile", () => {
  for (let n = 1; n <= 6; n++) assert.deepEqual(planGroups(n), [n]);
  for (let n = 2; n <= 60; n++) { const g = planGroups(n); assert.equal(g.reduce((a, b) => a + b, 0), n); assert.ok(g.every((x) => x >= 2 && x <= 6), `n=${n} -> ${g}`); }
  assert.deepEqual(planGroups(7), [4, 3]); assert.deepEqual(planGroups(12), [6, 6]); assert.deepEqual(planGroups(13), [6, 4, 3]);
});
test("tile framing: explicit choices win; automatic fills only when the shape already matches", () => {
  assert.equal(tileFit({ fit: "fit" }), "fit"); assert.equal(tileFit({ fit: "fill" }), "fill");
  assert.equal(tileFit({ fit: "auto" }), "fit", "Automatic never crops, even when the shapes are close (16:9 in 16:10)");
});
test("references have a safe shape", () => { assert.match(photoRef("abc", 2), /^img:abc~2$/); });
test("compact arrangement: orientation-aware, complete rows, no holes", () => {
  assert.deepEqual(compactPlan(["landscape", "portrait", "landscape", "landscape", "landscape"]), ["wide", "tall", "stack", "stack", "wide"]);
  assert.deepEqual(compactPlan(["landscape"]), ["wide"]);
  assert.deepEqual(compactPlan(["landscape", "landscape", "landscape"]), ["wide", "halfl", "halfl"]);
  assert.deepEqual(compactPlan(["portrait", "landscape", "landscape"]), ["leadtall", "halfl", "halfl"], "an upright lead is never put in the wide 16:10 cell");
  assert.deepEqual(compactPlan(["portrait", "portrait", "portrait", "portrait", "portrait"]), ["leadtall", "halfp", "halfp", "halfp", "halfp"]);
  assert.deepEqual(compactPlan(["landscape", "portrait", "landscape"]), ["wide", "halfm", "halfm"], "a mixed pair is square so both rows align");
  for (let n = 1; n <= 30; n++) for (const o of [["portrait"], ["landscape"], ["portrait", "landscape", "square"]] as const) {
    const plan = compactPlan(Array.from({ length: n }, (_, i) => o[i % o.length])).join(" ");
    assert.match(plan, /^(wide|leadtall|halfp halfp|halfl halfl|halfm halfm|tall stack stack)( (wide|leadtall|halfp halfp|halfl halfl|halfm halfm|tall stack stack))*$/, `n=${n}: ${plan}`);
    assert.equal(plan.split(" ").length, n);
  }
});
test("group family: all upright = tall columns, no upright = wide, otherwise the approved mixed mosaic", () => {
  assert.equal(groupFamily(["portrait", "portrait", "portrait"]), "tall");
  assert.equal(groupFamily(["portrait", "square", "portrait"]), "tall");
  assert.equal(groupFamily(["landscape", "landscape", "square"]), "wide");
  assert.equal(groupFamily(["landscape", "portrait", "landscape"]), "mixed");
  assert.equal(groupFamily(["portrait"]), "mixed");
});
test("framing: each axis resolves on its own (an explicit 0 counts), then the picture's point, then the centre", () => {
  const pic = () => ({ width: 1600, height: 900, focal: [0.3, 0.7] as [number, number] });
  const one = (fr: Parameters<typeof buildGallery>[0]["framing"]) => buildGallery({ photos: [{ id: "a" }], pic, framing: fr })[0];
  assert.deepEqual(one([]).focal, [0.3, 0.7], "no setting: the library point");
  assert.deepEqual(one([{ ref: "img:a", fx: 0 }]).focal, [0, 0.7], "X alone, and 0 is a real value");
  assert.deepEqual(one([{ ref: "img:a", fy: 1 }]).focal, [0.3, 1], "Y alone, and 1 is a real value");
  assert.deepEqual(one([{ ref: "img:a", fx: 0.2, fy: 0.9 }]).focal, [0.2, 0.9]);
  assert.deepEqual(buildGallery({ photos: [{ id: "a" }], pic: () => ({ width: 10, height: 10, focal: undefined as unknown as [number, number] }) })[0].focal, [0.5, 0.5], "nothing known: the centre");
  assert.deepEqual(one([{ ref: "img:a", fx: 0 }]).explicit, { x: true, y: false });
});
test("surface notes tell the truth about the selected item", () => {
  const pic = () => ({ width: 1600, height: 900, focal: [0.5, 0.5] as [number, number] });
  const it = buildGallery({ photos: [{ id: "a" }], pic, framing: [{ ref: "img:a", fit: "fill", fx: 0, fy: 0.5 }] })[0];
  assert.match(surfaceNote(it, "work-tile", 1), /crops the picture around the focal point/); assert.match(surfaceNote(it, "work-tile", 1), /about 44%/);
  assert.match(surfaceNote({ ...it, fit: "auto" }, "work-tile"), /whole picture/); assert.doesNotMatch(surfaceNote({ ...it, fit: "auto" }, "work-tile"), /crops? the picture/);
  assert.match(surfaceNote(it, "tech-previews", 0.6), /side previews/);
});
test("wide mosaic: an upright item takes the tall slot; the lead and the page order never change", () => {
  const L = "landscape" as const, P = "portrait" as const;
  assert.deepEqual(assignSlots("six", [L, L, L, L, P, L]), [0, 1, 2, 4, 3, 5]);
  assert.deepEqual(assignSlots("six", [L, L, L, P, L, L]), [0, 1, 2, 3, 4, 5]); // already upright: unchanged
  assert.deepEqual(assignSlots("six", [P, L, L, L, L, L]), [0, 1, 2, 3, 4, 5]); // an upright lead stays the lead
  assert.deepEqual(assignSlots("three", [L, P, L]), [0, 1, 2]);
});

import { listingMedia } from "./listing.ts";
test("listingMedia: the earlier list when it has entries, else gallery photographs in STORED order (Make lead changes only gallery_order)", () => {
  const stored = { gallery: [{ image: "a" }, { image: "b" }], gallery_order: [{ ref: "img:b" }, { ref: "img:a" }] };
  assert.deepEqual(listingMedia(stored), ["a", "b"]);
  assert.deepEqual(listingMedia({ ...stored, media: ["c"] }), ["c"]);
  assert.deepEqual(listingMedia({}), []);
});
