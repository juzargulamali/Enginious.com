// Server-side helper: turns a project or technology into what the gallery components need. Only pictures present in the PUBLIC image
// registry are resolved, so a private, deleted or unpublished picture can never reach a visitor through a tile, poster, thumbnail or payload.
import type { ImageAsset } from "@/content/images";
import { buildGallery, type Framing, type GalleryItem, type MoreFilm } from "./gallery";
import type { VideoSpec } from "./video";

export interface GalleryAsset { src: string; widths: number[]; width: number; height: number; focal: [number, number]; alt: string; tag?: string }
export interface GalleryData { items: GalleryItem[]; assets: Record<string, GalleryAsset> }
export interface GalleryRecord {
  video?: VideoSpec; videos?: MoreFilm[]; gallery?: { id: string; caption?: string }[]; media?: string[]; cover?: string; galleryOrder?: string[]; galleryFraming?: Framing[];
}
export const toGalleryAsset = (a: ImageAsset): GalleryAsset => ({
  src: a.src, widths: a.widths, width: a.width, height: a.height, focal: a.focal, alt: a.alt,
  tag: a.status === "stock" || a.status === "concept" ? "Illustrative image" : a.status === "preview-portrait" || a.status === "fictional-portrait" ? "Preview" : undefined,
});

export function galleryData(rec: GalleryRecord, images: Record<string, ImageAsset | undefined>): GalleryData {
  const photos = rec.gallery?.length ? rec.gallery : (rec.media ?? []).map((id) => ({ id, caption: undefined as string | undefined }));
  const items = buildGallery({
    video: rec.video, videos: rec.videos, photos, cover: rec.cover, order: rec.galleryOrder, framing: rec.galleryFraming,
    pic: (id) => { const a = images[id]; return a ? { width: a.width, height: a.height, focal: a.focal, alt: a.alt } : undefined; },
  });
  const assets: Record<string, GalleryAsset> = {};
  for (const it of items) if (it.image && images[it.image]) assets[it.image] = toGalleryAsset(images[it.image]!);
  return { items, assets };
}
