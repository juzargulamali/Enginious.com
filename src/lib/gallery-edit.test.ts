import { test } from "node:test";
import assert from "node:assert/strict";
import { addFilm, addPhotos, docRefs, lead, move, moveBy, patchFraming, removeRef, replacePhoto, reusePhoto, withOrder, type Doc } from "./gallery-edit.ts";
import { MAIN_FILM } from "./gallery.ts";

const doc = (o: Partial<Doc> = {}): Doc => ({ photos: [{ image: "a", caption: "A" }, { image: "b" }, { image: "c" }], films: [], hasMain: false, order: [], framing: [], ...o });

test("adding photos appends them last, defaults them to Fit, and keeps the displayed order", () => {
  const d = withOrder(doc({ hasMain: true }), [MAIN_FILM, "img:a", "img:b", "img:c"]);
  const r = addPhotos(d, ["x", "y"]);
  assert.deepEqual(r.order, [MAIN_FILM, "img:a", "img:b", "img:c", "img:x", "img:y"]);
  assert.deepEqual(r.framing.map((f) => [f.ref, f.fit]), [["img:x", "fit"], ["img:y", "fit"]]);
});
test("removing an item prunes its order and framing entries and keeps the others attached to their own picture", () => {
  const d = withOrder(doc({ framing: [{ ref: "img:b", caption: "B" }, { ref: "img:c", fit: "fill" }] }), ["img:c", "img:a", "img:b"]);
  const r = removeRef(d, "img:a");
  assert.deepEqual(r.order, ["img:c", "img:b"]); assert.deepEqual(r.framing.map((f) => f.ref), ["img:b", "img:c"]); assert.equal(r.photos.length, 2);
});
test("replacing a photograph keeps its place, caption and settings (they follow the item, not the file)", () => {
  const d = withOrder(doc({ framing: [{ ref: "img:b", fit: "fill", fx: 0.2, fy: 0.7 }] }), ["img:b", "img:a", "img:c"]);
  const r = replacePhoto(d, "img:b", "z");
  assert.deepEqual(r.order, ["img:z", "img:a", "img:c"]); assert.deepEqual(r.framing, [{ ref: "img:z", fit: "fill", fx: 0.2, fy: 0.7 }]);
});
test("a deliberate second use keeps its own settings and sits right after the original", () => {
  const d = withOrder(doc({ framing: [{ ref: "img:a", fit: "fill" }] }), ["img:a", "img:b", "img:c"]);
  const r = reusePhoto(d, "img:a");
  assert.deepEqual(r.order, ["img:a", "img:a~2", "img:b", "img:c"]);
  const r2 = patchFraming(r.framing, "img:a~2", { fit: "fit" });
  assert.equal(r2.find((f) => f.ref === "img:a")!.fit, "fill"); assert.equal(r2.find((f) => f.ref === "img:a~2")!.fit, "fit");
  // removing the FIRST use renames the second use to the first and carries its settings
  const r3 = removeRef({ ...r, framing: r2 }, "img:a");
  assert.deepEqual(r3.order, ["img:a", "img:b", "img:c"]); assert.equal(r3.framing.find((f) => f.ref === "img:a")!.fit, "fit");
});
test("films: added films get a stable id and append; removal prunes", () => {
  const d = withOrder(doc({ photos: [{ image: "a" }] }), ["img:a"]);
  const r = addFilm(d, { url: "https://cdn.example.test/a.mp4", title: "T" });
  assert.equal(r.films.length, 1); assert.match(r.films[0].uid!, /^[a-z0-9]{8}$/); assert.equal(r.order.length, 2);
  const ref = docRefs(r)[1]; assert.deepEqual(removeRef(r, ref).order, ["img:a"]);
});
test("reorder and lead never lose an item", () => {
  const o = ["a", "b", "c", "d"]; assert.deepEqual(moveBy(o, "c", -1), ["a", "c", "b", "d"]); assert.deepEqual(moveBy(o, "a", -1), o); assert.deepEqual(move(o, "a", 99), ["b", "c", "d", "a"]);
  assert.deepEqual(lead(o, "d"), ["d", "a", "b", "c"]); assert.equal(lead(o, "d").length, 4);
});
test("framing patches merge; an all-empty entry disappears (Reset to automatic)", () => {
  let f = patchFraming([], "img:a", { fit: "fill", fx: 0.3 }); f = patchFraming(f, "img:a", { fy: 0.6 }); assert.deepEqual(f, [{ ref: "img:a", fit: "fill", fx: 0.3, fy: 0.6 }]);
  f = patchFraming(f, "img:a", { fit: undefined, fx: undefined, fy: undefined }); assert.deepEqual(f, []);
});

import { setFilmUrl, setFilmPoster, setFilmTitle } from "./gallery-edit.ts";
const withFilm = () => doc({ photos: [{ image: "a" }, { image: "b" }], films: [{ uid: "u1abcdef", title: "Walk", video_url: "https://youtu.be/aaaaaaaaaaa" }], order: ["img:a", "film:u1abcdef", "img:b"], framing: [{ ref: "film:u1abcdef", format: "portrait", caption: "C" }] });
test("setFilmUrl replaces the link in place and keeps identity, order and framing", () => {
  const next = setFilmUrl(withFilm(), "film:u1abcdef", "https://youtu.be/bbbbbbbbbbb");
  assert.equal(next.films.length, 1); assert.equal(next.films[0].uid, "u1abcdef"); assert.equal(next.films[0].title, "Walk"); assert.match(String(next.films[0].video_url), /bbbbbbbbbbb/);
  assert.deepEqual(next.order, ["img:a", "film:u1abcdef", "img:b"]); assert.equal(next.framing.find((f) => f.ref === "film:u1abcdef")?.format, "portrait");
});
test("setFilmPoster: extra films keep it on the row, main film in framing; clearing removes it", () => {
  const a = setFilmPoster(withFilm(), "film:u1abcdef", "p1"); assert.equal(a.films[0].video_poster, "p1");
  const b = setFilmPoster(a, "film:u1abcdef", undefined); assert.equal(b.films[0].video_poster, undefined);
  const m = setFilmPoster(doc({ hasMain: true, order: [MAIN_FILM] }), MAIN_FILM, "p2"); assert.equal(m.framing.find((f) => f.ref === MAIN_FILM)?.poster, "p2");
  assert.equal(setFilmTitle(withFilm(), "film:u1abcdef", "New").films[0].title, "New");
});
