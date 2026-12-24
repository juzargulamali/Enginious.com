import { test } from "node:test";
import assert from "node:assert/strict";
import { assignSlots, compactPlan, buildGallery, planGroups, pruneOrder, makeLead, tileFit, filmRatio, photoRef, filmRef, MAIN_FILM, type GalleryInput } from "./gallery.ts";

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
  assert.equal(tileFit({ fit: "fit", stillRatio: 1.7 }, 1.7), "fit"); assert.equal(tileFit({ fit: "fill", stillRatio: 0.5 }, 1.7), "fill");
  assert.equal(tileFit({ fit: "auto", stillRatio: 1.78 }, 1.6), "fill"); assert.equal(tileFit({ fit: "auto", stillRatio: 0.56 }, 1.6), "fit");
});
test("references have a safe shape", () => { assert.match(photoRef("abc", 2), /^img:abc~2$/); });
test("compact arrangement: lead wide, upright beside two stacked details, pairs, no holes", () => {
  assert.deepEqual(compactPlan(["landscape", "portrait", "landscape", "landscape", "landscape"]), ["wide", "tall", "stack", "stack", "wide"]);
  assert.deepEqual(compactPlan(["landscape"]), ["wide"]);
  assert.deepEqual(compactPlan(["landscape", "landscape", "landscape"]), ["wide", "half", "half"]);
  for (let n = 1; n <= 30; n++) for (const o of [["portrait"], ["landscape"], ["portrait", "landscape", "square"]] as const) {
    const plan = compactPlan(Array.from({ length: n }, (_, i) => o[i % o.length])).join(" ");
    assert.match(plan, /^(wide|half half|tall stack stack)( (wide|half half|tall stack stack))*$/, `n=${n}: ${plan}`); // only complete rows: no holes
    assert.equal(plan.split(" ").length, n);
  }
});
test("wide mosaic: an upright item takes the tall slot; the lead and the page order never change", () => {
  const L = "landscape" as const, P = "portrait" as const;
  assert.deepEqual(assignSlots("six", [L, L, L, L, P, L]), [0, 1, 2, 4, 3, 5]);
  assert.deepEqual(assignSlots("six", [L, L, L, P, L, L]), [0, 1, 2, 3, 4, 5]); // already upright: unchanged
  assert.deepEqual(assignSlots("six", [P, L, L, L, L, L]), [0, 1, 2, 3, 4, 5]); // an upright lead stays the lead
  assert.deepEqual(assignSlots("three", [L, P, L]), [0, 1, 2]);
});
