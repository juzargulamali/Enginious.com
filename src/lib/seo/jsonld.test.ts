// VideoObject structured data through the real published-content assembly: rows + media -> assemble() -> projectLd / technologyVideoLd.
// Run: node --import ./scripts/test/alias-hooks.mjs --test src/lib/seo/jsonld.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.NEXT_PUBLIC_SITE_URL = "https://www.example.org";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://media.example.org"; // pinned, not defaulted: a local stand-in URL from the shell (scripts/test/env.sh) must not change what the thumbnails assert
const { assemble } = await import("../content/assemble.ts");
const { projectLd, recordVideoLd, technologyVideoLd, videoLd } = await import("./jsonld.ts");
import type { MediaRow, PublishedRow } from "../content/types.ts";

const img = (id: string, visibility: string): MediaRow => ({ id, kind: "image", status: "approved", storage_path: `m/${id}`, width: 1600, height: 900, focal_x: 0.5, focal_y: 0.5, alt: id, caption: null, credit: null, source_url: null, licence: null, mime: "image/webp", variants: [480, 960, 1600], visibility } as unknown as MediaRow);
const row = (type: string, slug: string, data: Record<string, unknown>): PublishedRow => ({ item_id: `id-${slug}`, type, locale: "en", slug, title: `Title ${slug}`, data, sort_order: 0, featured: false, version: 1, published_at: "2026-01-01T00:00:00Z" } as unknown as PublishedRow);
const YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const FULL = { summary: "A kinetic wall.", category: "kinetic", video_url: YT, video_poster: "cover-pub", video_date: "2025-03-14" };
const without = (k: string) => Object.fromEntries(Object.entries(FULL).filter(([x]) => x !== k));
const cases: Record<string, Record<string, unknown>> = {
  complete: FULL,
  "no-date": without("video_date"),
  "bad-date": { ...FULL, video_date: "2025-02-30" },
  "text-date": { ...FULL, video_date: "March 2025" },
  "future-date": { ...FULL, video_date: "2999-01-01" },
  "no-cover": without("video_poster"),
  "private-cover": { ...FULL, video_poster: "cover-priv" },
  "no-video": without("video_url"),
  "bad-video": { ...FULL, video_url: "https://example.com/share/page" },
  "no-description": { ...FULL, summary: "" },
  file: { ...FULL, video_url: "https://cdn.example.com/film.mp4" },
  drive: { ...FULL, video_url: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view" },
};
const rows = (["project", "technology"] as const).flatMap((t) => Object.entries(cases).map(([slug, d]) => row(t, slug, d)));
const c = assemble(rows, new Set(["project", "technology"]) as never, [img("cover-pub", "public"), img("cover-priv", "private")]);
const project = (slug: string) => c.projects.find((p) => p.slug === slug)!;
const tech = (slug: string) => c.technologies.find((t) => t.slug === slug)!;
const OMITTED = ["no-date", "bad-date", "text-date", "future-date", "no-cover", "private-cover", "no-video", "bad-video", "no-description"];

test("a project with a valid video, a public cover, a description and an editor-entered date carries a complete VideoObject", () => {
  const ld = projectLd(c, project("complete")) as { video?: Record<string, unknown> };
  assert.ok(ld.video, "video present");
  assert.deepEqual(Object.keys(ld.video).sort(), ["@type", "description", "embedUrl", "name", "thumbnailUrl", "uploadDate"]);
  assert.equal(ld.video["@type"], "VideoObject");
  assert.equal(ld.video.name, "Title complete");
  assert.equal(ld.video.description, "A kinetic wall.");
  assert.equal(ld.video.uploadDate, "2025-03-14");
  assert.equal(ld.video.embedUrl, "https://www.youtube.com/embed/dQw4w9WgXcQ");
  const [thumb] = ld.video.thumbnailUrl as string[];
  assert.match(thumb, /^https:\/\/.+cover-pub.*\.webp$/);
});

test("the date is the editor's field only: the record's own publish time is never used", () => {
  assert.equal(c.videoDates.project["no-date"], undefined);
  assert.equal(JSON.stringify(projectLd(c, project("no-date"))).includes("2026-01-01"), false);
});

test("omitted when anything is missing or not real (date, cover, video, description)", () => {
  for (const slug of OMITTED) {
    assert.equal("video" in projectLd(c, project(slug)), false, `project ${slug}`);
    assert.equal(technologyVideoLd(c, tech(slug)), null, `technology ${slug}`);
  }
});

test("a technology gets the same object on its own; a direct file is a contentUrl and a Drive file a player address", () => {
  const t = technologyVideoLd(c, tech("complete"))!;
  assert.equal(t["@context"], "https://schema.org");
  assert.equal(t["@type"], "VideoObject");
  assert.equal(t.uploadDate, "2025-03-14");
  const f = technologyVideoLd(c, tech("file"))!;
  assert.equal(f.contentUrl, "https://cdn.example.com/film.mp4"); assert.equal("embedUrl" in f, false);
  const d = technologyVideoLd(c, tech("drive"))!;
  assert.equal(d.embedUrl, "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/preview");
});

test("videoLd refuses each missing or invalid fact on its own", () => {
  const ok = { name: "n", description: "d", thumbnailUrl: "https://x.test/a.webp", uploadDate: "2025-03-14", embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ" };
  assert.ok(videoLd(ok));
  for (const bad of [{ name: " " }, { description: "" }, { thumbnailUrl: undefined }, { thumbnailUrl: "/relative.webp" }, { thumbnailUrl: "http://x.test/a.webp" }, { uploadDate: undefined }, { uploadDate: "2025-13-01" }, { uploadDate: "2025-03-14T10:00:00" }, { embedUrl: undefined }]) assert.equal(videoLd({ ...ok, ...bad }), null, JSON.stringify(bad));
  assert.equal(recordVideoLd(c, "project", { slug: "complete", name: "x", description: "d", cover: "cover-pub" }), null);
});
