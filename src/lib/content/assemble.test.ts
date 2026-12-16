// The complete published-content path for a listing card: published rows + media rows -> assemble() -> toClientContent() -> cardCover().
// Run with the alias hooks: node --import ./scripts/test/alias-hooks.mjs --test src/lib/content/assemble.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { assemble } from "./assemble.ts";
import { toClientContent } from "./lean.ts";
import { cardCover } from "../video.ts";
import { reviewNotes, projectMediaState } from "../cms/review.ts";
import { TYPE_DEFS } from "../cms/schema.ts";
import type { MediaRow, PublishedRow } from "./types.ts";

const img = (id: string, visibility: string): MediaRow => ({ id, kind: "image", status: "approved", storage_path: `m/${id}`, width: 1600, height: 900, focal_x: 0.5, focal_y: 0.5, alt: id, caption: null, credit: null, source_url: null, licence: null, mime: "image/webp", variants: [480, 960, 1600], visibility } as unknown as MediaRow);
const row = (type: string, slug: string, data: Record<string, unknown>): PublishedRow => ({ item_id: `id-${slug}`, type, locale: "en", slug, title: slug, data, sort_order: 0, featured: false, version: 1, published_at: "2026-01-01T00:00:00Z" } as unknown as PublishedRow);
const YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const media = [img("poster-pub", "public"), img("photo-pub", "public"), img("poster-priv", "private")];
const cases: Record<string, Record<string, unknown>> = {
  "poster-only": { video_poster: "poster-pub" },
  "poster-and-photo": { video_poster: "poster-pub", media: ["photo-pub"] },
  "poster-and-video": { video_poster: "poster-pub", video_url: YT },
  "poster-with-bad-video-link": { video_poster: "poster-pub", video_url: "https://example.com/not-a-video" },
  "photo-only": { media: ["photo-pub"] },
  "video-only": { video_url: YT },
  "private-poster-only": { video_poster: "poster-priv" },
  "private-poster-then-photo": { video_poster: "poster-priv", media: ["photo-pub"] },
  "nothing": {},
};
const rows = [...Object.entries(cases).map(([slug, d]) => row("project", slug, d)), ...Object.entries(cases).map(([slug, d]) => row("technology", slug, d))];
const content = toClientContent(assemble(rows, new Set(["project", "technology"]) as never, media));
const has = (id: string) => !!content.images[id];
const want: Record<string, unknown> = {
  "poster-only": { kind: "image", id: "poster-pub", from: "poster" },
  "poster-and-photo": { kind: "image", id: "poster-pub", from: "poster" },
  "poster-and-video": { kind: "image", id: "poster-pub", from: "poster" },
  "poster-with-bad-video-link": { kind: "image", id: "poster-pub", from: "poster" },
  "photo-only": { kind: "image", id: "photo-pub", from: "media" },
  "video-only": { kind: "youtube", id: "dQw4w9WgXcQ" },
  "private-poster-only": { kind: "none" },
  "private-poster-then-photo": { kind: "image", id: "photo-pub", from: "media" },
  "nothing": { kind: "none" },
};

for (const [kind, list] of [["project", content.projects], ["technology", content.technologies]] as const) {
  test(`${kind}: the card cover survives the published-content assembly with or without a video`, () => {
    for (const slug of Object.keys(cases)) {
      const item = list.find((x) => x.slug === slug)!;
      assert.deepEqual(cardCover(item, has), want[slug], `${kind} ${slug}`);
    }
  });
  test(`${kind}: a cover never invents a video, and a video keeps its poster`, () => {
    const by = (slug: string) => list.find((x) => x.slug === slug)!;
    for (const slug of ["poster-only", "poster-and-photo", "poster-with-bad-video-link", "private-poster-only", "photo-only", "nothing"]) assert.equal(by(slug).video, undefined, `${slug} must have no video (no Preview button, no player)`);
    assert.equal(by("poster-and-video").video?.poster, "poster-pub");
    assert.equal(by("video-only").video?.poster, undefined);
  });
}

test("private media never reaches the public image list", () => { assert.equal(has("poster-priv"), false); assert.equal(has("poster-pub"), true); });

test("the CMS review reaches the same cover as the public card for every case", () => {
  const publicImages = new Set(Object.keys(content.images));
  for (const [slug, data] of Object.entries(cases)) {
    const cms = projectMediaState(data, (id) => publicImages.has(id)).cover;
    assert.deepEqual(cms, cardCover(content.projects.find((x) => x.slug === slug)!, has), slug);
  }
  assert.ok(reviewNotes(TYPE_DEFS.project, { title: "x", data: cases["private-poster-only"] }, { publicImages: [...publicImages] }).some((n) => n.field === "video_poster"));
});
