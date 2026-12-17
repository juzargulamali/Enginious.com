import type { CSSProperties } from "react";
import { DIAGRAMS } from "./diagrams";

/** True when a built-in drawing exists for this diagram key ("none" and unknown keys have none). */
export const hasStageDiagram = (kind: string) => Object.hasOwn(DIAGRAMS, kind);

/**
 * The built-in line drawing for a stage. Decorative (aria-hidden): the caller frames it and labels it "Illustration".
 * Each path carries --i (its order) so build.css can stagger the draw-in; without JS or with reduced motion it is simply drawn.
 */
export function StageDiagram({ kind }: { kind: string }) {
  if (!hasStageDiagram(kind)) return null;
  return (
    <svg className="ib-dgm" viewBox="0 0 400 250" fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {DIAGRAMS[kind].map((d, i) => {
        const dim = d.startsWith("~");
        return <path key={i} className={dim ? "ib-d ib-d-dim" : "ib-d"} d={dim ? d.slice(1) : d} pathLength={1} style={{ "--i": i } as CSSProperties} />;
      })}
    </svg>
  );
}
