"use client";

import { techVisual } from "@/lib/demos";
import { useContent } from "./ContentProvider";
import { Photo } from "./Photo";
import { TechForm } from "./TechForm";
import "./visual.css";

type T = { slug: string; name: string; cover?: string; media?: string[]; showcaseImage?: string; cardStyle?: string };

/**
 * The one picture of a technology, used by the catalogue card, the visual brief, the map and the top of the technology page.
 * A photograph fills the frame; a transparent product cut-out stands whole on a lit stage with a ground shadow; with no public picture
 * (or when the picture fails to load) the technology's own line drawing is shown and labelled as an illustration, never as the product.
 * The decision itself is `techVisual` in lib/demos.ts.
 */
export function TechPicture({ tech, sizes = "(max-width: 700px) 100vw, 420px", priority = false, tag = true, className = "" }: { tech: T; sizes?: string; priority?: boolean; tag?: boolean; className?: string }) {
  const { imageById } = useContent();
  const v = techVisual(tech, (id) => !!imageById(id));
  return (
    <span className={`tpic ${className}`} data-style={v.kind === "image" ? v.style : "art"} data-media={v.kind === "image" ? "pending" : undefined} data-tech-picture={tech.slug}>
      <span className="tpic-art" aria-hidden="true"><TechForm slug={tech.slug} size={160} /></span>
      {v.kind === "image" && <Photo id={v.id} className="tpic-img" sizes={sizes} priority={priority} label={tag} position={v.style === "product" ? "css" : "focal"} />}
      {tag && <span className="tpic-tag" aria-hidden="true">Illustration</span>}
    </span>
  );
}
