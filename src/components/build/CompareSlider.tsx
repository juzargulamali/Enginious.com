"use client";

import { useRef, type CSSProperties } from "react";
import { Photo } from "@/components/Photo";

/**
 * Before / after comparison of two photographs in one frame. The "before" picture lies on top and is clipped at --pos; a native range
 * input is stretched over the whole frame, so mouse, touch drag and the arrow keys all work without any pointer code. The input handler
 * writes --pos straight onto the frame (no state, no re-render); only clip-path and transform change, never layout.
 */
export function CompareSlider({ before, after, beforeLabel, afterLabel, sizes, priority = false }: { before: string; after: string; beforeLabel: string; afterLabel: string; sizes: string; priority?: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  return (
    <div ref={frame} className="ib-frame ib-cmp" data-build-compare style={{ "--pos": "50%" } as CSSProperties}>
      <div className="ib-cmp-layer">
        <Photo id={after} sizes={sizes} priority={priority} />
        <span className="ib-cmp-label ib-cmp-label-after" aria-hidden="true">{afterLabel}</span>
      </div>
      <div className="ib-cmp-layer ib-cmp-top">
        <Photo id={before} sizes={sizes} priority={priority} />
        <span className="ib-cmp-label ib-cmp-label-before" aria-hidden="true">{beforeLabel}</span>
      </div>
      <span className="ib-cmp-handle" aria-hidden="true"><span className="ib-cmp-grip" /></span>
      <input
        className="ib-cmp-range"
        type="range"
        min={0}
        max={100}
        step={1}
        defaultValue={50}
        aria-label={`Reveal: ${beforeLabel} to ${afterLabel}`}
        onChange={(e) => frame.current?.style.setProperty("--pos", `${e.currentTarget.value}%`)}
      />
    </div>
  );
}
