"use client";

// Project detail media: a cinematic mosaic (named layouts), All / Photos / Films filters, and the shared theatre. The same component renders the
// CMS preview. Tiles are ONE button each (no nested controls); nothing but posters and photographs loads until a visitor opens something.
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { assignSlots, compactPlan, LAYOUT_BY_SIZE, planGroups, tileFit, type GalleryItem } from "@/lib/gallery";
import type { GalleryData } from "@/lib/gallery-data";
import { ExpandIcon, FilmMeta, itemLabel, PlayDisc, Still } from "./media";

const Theatre = dynamic(() => import("./Theatre"), { ssr: false });
type Filter = "all" | "photo" | "film";
const SIZES = "(max-width: 700px) 92vw, (max-width: 1200px) 60vw, 760px";
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function WorkGallery({ data, title, previewOnly = false }: { data: GalleryData; title: string; previewOnly?: boolean }) {
  const { items, assets } = data;
  const [filter, setFilter] = useState<Filter>("all");
  const hasBoth = items.some((i) => i.kind === "photo") && items.some((i) => i.kind === "film");
  const active: Filter = hasBoth ? filter : "all";
  const shown = useMemo(() => (active === "all" ? items : items.filter((i) => i.kind === (active === "photo" ? "photo" : "film"))), [items, active]);
  const [open, setOpen] = useState<{ ref: string; play: boolean } | null>(null);
  const tiles = useRef(new Map<string, HTMLButtonElement>());
  const last = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => { const sizes = planGroups(shown.length); return sizes.map((sz, gi) => { const from = sizes.slice(0, gi).reduce((a, c) => a + c, 0); return shown.slice(from, from + sz); }); }, [shown]);

  // Automatic framing: whole picture unless the picture already matches the tile (measured here, so it follows the real layout at any width).
  useIso(() => {
    const el = root.current; if (!el) return;
    const apply = () => el.querySelectorAll<HTMLElement>(".xg-tile").forEach((t) => {
      const w = t.clientWidth, h = t.clientHeight; if (!w || !h) return;
      t.dataset.fit = tileFit({ fit: (t.dataset.pref as "auto" | "fit" | "fill") ?? "auto", stillRatio: Number(t.dataset.r) || 1.78 }, w / h);
    });
    apply(); const ro = new ResizeObserver(apply); ro.observe(el); return () => ro.disconnect();
  }, [shown]);
  useEffect(() => { if (!open && last.current) { tiles.current.get(last.current)?.focus({ preventScroll: true }); last.current = null; } }, [open]);

  if (items.length === 0) return null;
  const idx = open ? Math.max(0, shown.findIndex((i) => i.ref === open.ref)) : 0;
  const FILTERS: [Filter, string][] = [["all", "All"], ["photo", "Photos"], ["film", "Films"]];
  return (
    <div className="xg xg-work" ref={root} data-count={shown.length} data-single={items.length === 1 || undefined}>
      <div className="xg-bar">
        <h2 className="xg-h">Gallery</h2>
        {hasBoth && (
          <div className="xg-filter" role="group" aria-label="Show">
            {FILTERS.map(([k, label]) => <button key={k} type="button" aria-pressed={active === k} data-filter={k} onClick={() => setFilter(k)}>{label}</button>)}
          </div>
        )}
      </div>
      <div className="xg-groups" data-n={items.length}>
        {groups.map((g, gi) => {
          const plan = compactPlan(g.map((i) => i.orient));
          const slots = assignSlots(LAYOUT_BY_SIZE[g.length], g.map((i) => i.orient));
          return (
            <div key={gi} className="xg-group" data-layout={LAYOUT_BY_SIZE[g.length]} data-first={gi === 0 || undefined} data-group={gi}>
              {g.map((it, i) => <Tile key={it.ref} item={it} cell={plan[i]} slot={slots[i]} n={shown.indexOf(it) + 1} total={shown.length} data={data} title={title} eager={gi === 0 && i === 0}
                refCb={(el) => { if (el) tiles.current.set(it.ref, el); else tiles.current.delete(it.ref); }}
                onOpen={(play) => { last.current = it.ref; setOpen({ ref: it.ref, play }); }} />)}
            </div>
          );
        })}
      </div>
      {open && <Theatre items={shown} assets={assets} index={idx} title={title} playOnOpen={open.play} previewOnly={previewOnly} onIndex={(i) => { last.current = shown[i].ref; setOpen({ ref: shown[i].ref, play: false }); }} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Tile({ item, cell, slot, n, total, data, title, eager, refCb, onOpen }: { item: GalleryItem; cell: string; slot: number; n: number; total: number; data: GalleryData; title: string; eager: boolean; refCb: (el: HTMLButtonElement | null) => void; onOpen: (play: boolean) => void }) {
  const film = item.kind === "film";
  return (
    <button type="button" ref={refCb} className="xg-tile" data-kind={item.kind} data-role={item.role} data-orient={item.orient} data-cell={cell} data-slot={slot} data-ref={item.ref} data-pref={item.fit} data-r={item.stillRatio.toFixed(3)} data-fit="fit" style={{ ["--sr" as string]: (film ? item.ratio : item.stillRatio).toFixed(3) }}
      aria-haspopup="dialog" aria-label={itemLabel(item, data.assets, n, total, title)} onClick={() => onOpen(film)}>
      <span className="xg-tile-media"><Still item={item} assets={data.assets} sizes={SIZES} eager={eager} /></span>
      {film ? <PlayDisc /> : <ExpandIcon />}
      <FilmMeta item={item} />
      {film && <ExpandIcon />}
    </button>
  );
}
