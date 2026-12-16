"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { useContent } from "./ContentProvider";
import { Photo } from "./Photo";
import type { LightboxSlide } from "./ProjectLightbox";

const ProjectLightbox = dynamic(() => import("./ProjectLightbox"), { ssr: false });

/**
 * The photographs of a project: a grid of lazy-loaded thumbnails (small files from the responsive set) that open a lightbox.
 * The lightbox code and the full-size pictures are requested only when a thumbnail is opened. Closing returns focus to the
 * thumbnail that opened it (the library does this too; doing it here as well covers browsers that do not focus a clicked button).
 * Only ids present in the public image registry are drawn; anything else is skipped.
 */
export function ProjectGallery({ items, title }: { items: { id: string; caption?: string }[]; title: string }) {
  const { imageById } = useContent();
  const [at, setAt] = useState<number | null>(null); // null: the lightbox is not mounted
  const opener = useRef(0);
  const thumbs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = items.map((it) => ({ ...it, asset: imageById(it.id) })).filter((x): x is typeof x & { asset: NonNullable<typeof x.asset> } => !!x.asset);
  if (shown.length === 0) return null;

  const slides: LightboxSlide[] = at === null ? [] : shown.map(({ asset: a, caption }) => {
    const h = (w: number) => Math.round((w * a.height) / a.width);
    const largest = a.widths[a.widths.length - 1];
    return { src: `${a.src}-${largest}.webp`, alt: a.alt, width: largest, height: h(largest), srcSet: a.widths.map((w) => ({ src: `${a.src}-${w}.webp`, width: w, height: h(w) })), description: caption || undefined };
  });

  return (
    <>
      <ul className="pg-grid">
        {shown.map(({ id, caption, asset }, i) => (
          <li key={`${id}-${i}`}>
            <button ref={(el) => { thumbs.current[i] = el; }} type="button" className="pg-item" data-gallery-item={i} aria-haspopup="dialog"
              aria-label={`Open photograph ${i + 1} of ${shown.length}: ${caption || asset.alt || title}`} onClick={() => { opener.current = i; setAt(i); }}>
              <Photo id={id} sizes="(max-width: 520px) 50vw, (max-width: 1100px) 33vw, 260px" label={false} />
              {caption && <span className="cap" aria-hidden="true">{caption}</span>}
            </button>
          </li>
        ))}
      </ul>
      {at !== null && (
        <ProjectLightbox slides={slides} index={at} onClose={() => { setAt(null); thumbs.current[opener.current]?.focus(); }} />
      )}
    </>
  );
}
