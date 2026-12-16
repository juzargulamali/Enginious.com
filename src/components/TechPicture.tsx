"use client";

import { fallbackArt, techVisual } from "@/lib/demos";
import { useContent } from "./ContentProvider";
import { Photo } from "./Photo";
import { TechForm, hasTechForm } from "./TechForm";
import "./visual.css";

type T = { slug: string; name: string; category?: string; cover?: string; media?: string[]; showcaseImage?: string; cardStyle?: string };

/**
 * The one picture of a technology, used by the catalogue card, the visual brief, the map and the top of the technology page.
 * Every kind of asset sits on the same stage, so a mixed catalogue reads as one set:
 *   a landscape photograph fills the frame; a tall photograph is shown whole (never cut to a strip); a transparent product picture
 *   stands whole with a ground shadow; with no public picture (or when the picture fails to load) a line drawing for that kind of
 *   technology is shown and labelled as an illustration, never as the product.
 * While a picture loads the drawing stays faintly visible, so the frame is never an empty panel.
 * The decisions are `techVisual` and `fallbackArt` in lib/demos.ts.
 */
export function TechPicture({ tech, sizes = "(max-width: 700px) 100vw, 420px", priority = false, tag = true, className = "" }: { tech: T; sizes?: string; priority?: boolean; tag?: boolean; className?: string }) {
  const { imageById, techCategories } = useContent();
  const v = techVisual(tech, (id) => !!imageById(id), (id) => { const a = imageById(id); return a && a.height ? a.width / a.height : undefined; });
  const art = fallbackArt(tech, hasTechForm, techCategories.find((c) => c.key === tech.category)?.label);
  return (
    <span className={`tpic ${className}`} data-style={v.kind === "image" ? v.style : "art"} data-art={art} data-media={v.kind === "image" ? "pending" : undefined} data-priority={priority || undefined} data-tech-picture={tech.slug}>
      <span className="tpic-art" aria-hidden="true"><TechForm slug={art} size={160} /></span>
      {v.kind === "image" && <Photo id={v.id} className="tpic-img" sizes={sizes} priority={priority} label={tag} position={v.style === "photo" ? "focal" : "css"} />}
      {tag && <span className="tpic-tag" aria-hidden="true">Illustration</span>}
    </span>
  );
}
