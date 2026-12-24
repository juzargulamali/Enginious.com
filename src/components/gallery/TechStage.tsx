"use client";

// Technology detail media: a demonstration stage. One active panel, the real neighbours as angled previews (CSS perspective on the preview
// shells only), previous/next buttons, a compact progress line, swipe on touch. Choosing a neighbour or an arrow only changes focus: nothing plays
// until the visitor presses Play in the active panel, which opens the shared theatre. Never auto-rotates.
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { tileFit, type GalleryItem } from "@/lib/gallery";
import type { GalleryData } from "@/lib/gallery-data";
import { ExpandIcon, FilmMeta, itemLabel, PlayDisc, Still } from "./media";

const Theatre = dynamic(() => import("./Theatre"), { ssr: false });
const pad = (n: number) => String(n).padStart(2, "0");

export function TechStage({ data, title, previewOnly = false, startAt = 0 }: { data: GalleryData; title: string; previewOnly?: boolean; startAt?: number }) {
  const { items, assets } = data;
  const n = items.length;
  const [atRaw, setAt] = useState(Math.min(startAt, Math.max(0, n - 1)));
  const [open, setOpen] = useState<{ i: number; play: boolean } | null>(null);
  const pane = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false); // a swipe that moved the stage must not also press Play
  useEffect(() => { if (!open && restore.current) { restore.current = false; pane.current?.focus({ preventScroll: true }); } }, [open]);
  if (n === 0) return null;
  const at = Math.min(atRaw, n - 1);
  const cur = items[at];
  const step = (d: number) => setAt((v) => (v + d + n) % n);
  // neighbours: 3+ wrap around; 2 show only the real alternate (on the side the arrow leads to); 1 stands alone
  const prev = n >= 3 ? items[(at - 1 + n) % n] : null;
  const next = n >= 3 ? items[(at + 1) % n] : n === 2 ? items[1 - at] : null;
  const nextSide = n === 2 && at === 1 ? "prev" : "next";
  const wing = (it: GalleryItem | null, side: "prev" | "next", d: number) => it && (n >= 3 || nextSide === side) ? (
    <div className="xg-wing" data-side={side} data-fit={tileFit(it)} aria-hidden="true" onClick={() => step(d)}><div className="xg-wing-shell"><Still item={it} assets={assets} sizes="30vw" backdrop /></div></div>
  ) : null;
  const total = n;
  return (
    <div className="xg xg-tech" data-count={n} data-orient={cur.orient}>
      <div className="xg-stage" style={{ ["--r" as string]: cur.ratio }}
        onPointerDown={(e) => { if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={(e) => { const s = swipe.current; swipe.current = null; if (!s || n < 2) return; const dx = e.clientX - s.x, dy = e.clientY - s.y; if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped.current = true; window.setTimeout(() => { swiped.current = false; }, 400); step(dx < 0 ? 1 : -1); } }}>
        {wing(prev, "prev", -1)}{wing(next, "next", 1)}
        <button type="button" ref={pane} className="xg-pane" data-fit="fit" data-kind={cur.kind} data-orient={cur.orient} data-ref={cur.ref} aria-haspopup="dialog" key={cur.ref}
          aria-label={itemLabel(cur, assets, at + 1, total, title)} onClick={() => { if (swiped.current) { swiped.current = false; return; } restore.current = true; setOpen({ i: at, play: cur.kind === "film" }); }}>
          <span className="xg-pane-shell"><Still item={cur} assets={assets} sizes="(max-width: 700px) 92vw, 72vw" eager={at === 0} backdrop /></span>
          {cur.kind === "film" ? <PlayDisc /> : null}<ExpandIcon /><FilmMeta item={cur} label="Technology demo" />
        </button>
        <span className="xg-ground" aria-hidden="true" />
      </div>
      {n > 1 && (
        <div className="xg-nav">
          <button type="button" className="xg-arrow" onClick={() => step(-1)} aria-label="Previous"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5m6-6-6 6 6 6" /></svg></button>
          <div className="xg-prog" aria-hidden="true">
            {n <= 10 ? <span className="xg-dashes">{items.map((it, i) => <i key={it.ref} data-on={i === at || undefined} />)}</span> : <span className="xg-line"><i style={{ width: `${((at + 1) / n) * 100}%` }} /></span>}
            <span className="xg-count">{pad(at + 1)} / {pad(n)}</span>
          </div>
          <button type="button" className="xg-arrow" onClick={() => step(1)} aria-label="Next"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></button>
          <p className="xg-vh" role="status" aria-live="polite">{`Item ${at + 1} of ${n}`}</p>
        </div>
      )}
      {open && <Theatre items={items} assets={assets} index={open.i} title={title} playOnOpen={open.play} previewOnly={previewOnly} filmLabel="Technology demo" onIndex={(i) => { setAt(i); setOpen({ i, play: false }); }} onClose={() => setOpen(null)} />}
    </div>
  );
}
