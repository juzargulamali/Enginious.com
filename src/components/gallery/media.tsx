"use client";

import type { CSSProperties } from "react";
import type { GalleryAsset } from "@/lib/gallery-data";
import { formatDuration, type GalleryItem } from "@/lib/gallery";
import { parseVideoUrl } from "@/lib/video";
import { YtThumb } from "@/components/video/YtThumb";
import { DriveThumb } from "@/components/video/DriveThumb";
import "./gallery.css";

export type Assets = Record<string, GalleryAsset>;

/** A responsive picture from the gallery's own asset list (no site context needed: the CMS preview uses the same component). */
export function GImg({ asset, sizes, className = "", eager = false, alt = "", style, focal }: { asset: GalleryAsset; sizes: string; className?: string; eager?: boolean; alt?: string; style?: CSSProperties; focal?: [number, number] }) {
  const f = focal ?? asset.focal; // the item's own resolved point; the shared asset is never changed
  const largest = asset.widths[asset.widths.length - 1];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={`xg-img ${className}`} src={`${asset.src}-${largest}.webp`} srcSet={asset.widths.map((w) => `${asset.src}-${w}.webp ${w}w`).join(", ")} sizes={sizes}
      width={asset.width} height={asset.height} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" fetchPriority={eager ? "high" : undefined}
      style={{ objectPosition: `${f[0] * 100}% ${f[1] * 100}%`, ...style }} />
  );
}

/** A soft, blurred copy of the same picture that fills the space around a whole (Fit) picture, so shape differences never leave empty panels. Decoration only: the sharp picture on top is never cropped. The same srcset and sizes make the browser fetch the same file once. */
function Backdrop({ asset, sizes }: { asset: GalleryAsset; sizes: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="xg-bg" aria-hidden="true" alt="" src={`${asset.src}-${asset.widths[0]}.webp`} srcSet={asset.widths.map((w) => `${asset.src}-${w}.webp ${w}w`).join(", ")} sizes={sizes} loading="lazy" decoding="async" />
  );
}

/** The still shown for an item in a tile, pane or filmstrip: the photograph, the film's poster, a provider thumbnail, or a quiet brand backdrop. */
export function Still({ item, assets, sizes, eager, backdrop = false }: { item: GalleryItem; assets: Assets; sizes: string; eager?: boolean; backdrop?: boolean }) {
  const a = item.image ? assets[item.image] : undefined;
  if (a) return <>{backdrop && <Backdrop asset={a} sizes={sizes} />}<GImg asset={a} sizes={sizes} eager={eager} alt="" focal={item.focal} />{a.tag && <span className="xg-tag">{a.tag}</span>}</>;
  const src = item.video ? parseVideoUrl(item.video.url) : null;
  return (
    <span className="xg-still-fb" aria-hidden="true">
      {src?.kind === "youtube" && <YtThumb id={src.id} className="xg-img" />}
      {src?.kind === "drive" && <DriveThumb id={src.id} className="xg-img" />}
      <i className="xg-brand-mark" />
    </span>
  );
}

export const PlayDisc = () => (
  <span className="xg-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span>
);
export const ExpandIcon = () => (
  <span className="xg-expand" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" /></svg></span>
);

/** The words a screen reader gets for an item's control. */
export function itemLabel(item: GalleryItem, assets: Assets, n: number, total: number, title: string): string {
  const text = item.caption || item.title || (item.image ? assets[item.image]?.alt : "") || title;
  if (item.kind === "film") return `Play film ${n} of ${total}: ${text}${item.seconds ? `, ${formatDuration(item.seconds)}` : ""}`;
  return `Open photograph ${n} of ${total}: ${text}`;
}

/** Lower-left label of a film tile: the main film is the "Project film"; a duration appears only when the editor entered one. */
export function FilmMeta({ item, label = "Project film" }: { item: GalleryItem; label?: string }) {
  if (item.kind !== "film") return null;
  const main = item.role === "main";
  if (!main && !item.seconds) return null;
  return (
    <span className="xg-meta" aria-hidden="true">
      {main && <><i className="xg-diamond" /><b>{label}</b></>}
      {main && item.seconds ? <em>|</em> : null}
      {item.seconds ? <span>{formatDuration(item.seconds)}</span> : null}
    </span>
  );
}
