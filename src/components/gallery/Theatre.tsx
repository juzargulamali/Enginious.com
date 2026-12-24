"use client";

// ONE shared immersive viewer for project and technology media. A native <dialog> opened with showModal(): focus is contained, the page behind is
// inert, Escape closes, and the browser returns focus to the opener. We add: arrows and swipe (never while a player or zoom owns the gesture),
// a filmstrip that keeps the active thumbnail in view, one player at a time (switching unmounts the old one), and Play only from a gesture.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { tileFit, type GalleryItem } from "@/lib/gallery";
import { parseVideoUrl } from "@/lib/video";
import { GImg, Still, PlayDisc, type Assets } from "./media";

const PLAYING = "enginious:video-playing";
const pad = (n: number) => String(n).padStart(2, "0");
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface TheatreProps {
  items: GalleryItem[]; assets: Assets; index: number; title: string;
  onIndex: (i: number) => void; onClose: () => void;
  /** Start the opened film at once (the visitor pressed Play on a tile). Only honoured for the item that was opened. */
  playOnOpen?: boolean;
  /** The CMS preview: nothing is played or loaded from a provider. */
  previewOnly?: boolean;
  /** Name of an untitled film: "Project film" on Work, "Technology demo" on Technologies. */
  filmLabel?: string;
}

function Film({ item, assets, autoplay, previewOnly, ratio, onRatio, filmLabel }: { item: GalleryItem; assets: Assets; autoplay: boolean; previewOnly: boolean; ratio: number; onRatio: (r: number) => void; filmLabel: string }) {
  const [on, setOn] = useState(autoplay && !previewOnly);
  const id = useId();
  const src = item.video ? parseVideoUrl(item.video.url) : null;
  const start = () => { if (previewOnly) return; window.dispatchEvent(new CustomEvent(PLAYING, { detail: id })); setOn(true); };
  useEffect(() => {
    if (on) window.dispatchEvent(new CustomEvent(PLAYING, { detail: id }));
    const other = (e: Event) => { if ((e as CustomEvent<string>).detail !== id) setOn(false); };
    window.addEventListener(PLAYING, other); return () => window.removeEventListener(PLAYING, other);
  }, [on, id]);
  if (!src) return null;
  const label = item.title || item.caption || filmLabel;
  return (
    <div className="xg-film" style={{ ["--r" as string]: ratio }} data-playing={on}>
      {on ? (
        src.kind === "file" ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video controls playsInline autoPlay preload="metadata" aria-label={`Video: ${label}`} onLoadedMetadata={(e) => { const v = e.currentTarget; if (item.format === "auto" && v.videoWidth && v.videoHeight) onRatio(v.videoWidth / v.videoHeight); }}>
            <source src={src.url} type={src.type} />
          </video>
        ) : (
          <iframe title={`Video: ${label}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
            src={src.kind === "drive" ? `https://drive.google.com/file/d/${src.id}/preview` : `https://www.youtube-nocookie.com/embed/${src.id}?autoplay=1&rel=0&playsinline=1&modestbranding=1`} />
        )
      ) : (
        <>
          <div className="xg-film-poster"><Still item={item} assets={assets} sizes="90vw" /></div>
          <button type="button" className="xg-film-play" onClick={start} aria-label={previewOnly ? `Play video: ${label} (playback is off in the editor preview)` : `Play video: ${label}`} aria-disabled={previewOnly || undefined}>
            <PlayDisc />
          </button>
          {previewOnly && <span className="xg-note">Preview only: playback is off in the editor</span>}
        </>
      )}
    </div>
  );
}

export default function Theatre({ items, assets, index, title, onIndex: onIndexProp, onClose, playOnOpen = false, previewOnly = false, filmLabel = "Project film" }: TheatreProps) {
  const dlg = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [opened] = useState(() => items[index]?.ref);
  const [moved, setMoved] = useState(false); // once the visitor navigates, no film ever starts by itself again (including a return to the first one)
  const onIndex = useCallback((i: number) => { setMoved(true); onIndexProp(i); }, [onIndexProp]);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const total = items.length, item = items[index];
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  const go = useCallback((d: number) => { if (total > 1) onIndex((index + d + total) % total); }, [index, total, onIndex]);

  useEffect(() => {
    const d = dlg.current; if (!d) return;
    const prevOverflow = document.documentElement.style.overflow;
    if (!d.open) d.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = prevOverflow; if (d.open) d.close(); };
  }, []);
  useEffect(() => { // keep the active thumbnail in view (strip scrolls sideways; the page behind never moves)
    const el = strip.current?.querySelector<HTMLElement>("[aria-current='true']"); if (!el || !strip.current) return;
    const s = strip.current; const left = el.offsetLeft - (s.clientWidth - el.clientWidth) / 2;
    s.scrollTo({ left, behavior: reduced() ? "auto" : "smooth" });
  }, [index]);

  const onKey = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    if (t.closest("video, input, select, textarea")) return; // a player's own keys (seek, volume) are left alone
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
  };
  const down = (e: React.PointerEvent) => { if (e.pointerType === "mouse" || (e.target as HTMLElement).closest("video, iframe, .xg-film-play")) return; swipe.current = { x: e.clientX, y: e.clientY, t: Date.now() }; };
  const up = (e: React.PointerEvent) => {
    const s = swipe.current; swipe.current = null; if (!s) return;
    if ((window.visualViewport?.scale ?? 1) > 1.02) return; // zoomed in: the gesture belongs to panning
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - s.t < 900) go(dx < 0 ? 1 : -1);
  };
  if (!item) return null;
  const ratio = ratios[item.ref] ?? item.ratio;
  const a = item.image ? assets[item.image] : undefined;
  const text = item.caption || item.title || "";
  const kindWord = item.kind === "film" ? "Film" : "Photograph";
  return (
    <dialog ref={dlg} className="xg-th" aria-label={`${title}: ${kindWord.toLowerCase()} ${index + 1} of ${total}`} onKeyDown={onKey} onCancel={(e) => { e.preventDefault(); onClose(); }} data-theatre>
      <div className="xg-th-bg" aria-hidden="true" />
      <header className="xg-th-top">
        <div className="xg-th-brand"><img src="/brand/enginious-horizontal-dark.svg" alt="" width={391} height={63} /><span className="xg-th-title">{title}</span></div>
        <div className="xg-th-pos"><span aria-hidden="true" data-theatre-position>{total > 1 ? `${pad(index + 1)} / ${pad(total)}` : ""}</span>
          <button type="button" className="xg-th-close" onClick={onClose} autoFocus aria-label="Close viewer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg><span className="xg-vh">Close</span></button></div>
      </header>
      <p className="xg-vh" role="status" aria-live="polite">{`${kindWord} ${index + 1} of ${total}${text ? `: ${text}` : ""}`}</p>
      <div className="xg-th-main" onPointerDown={down} onPointerUp={up}>
        {total > 1 && <button type="button" className="xg-th-nav xg-th-prev" onClick={() => go(-1)} aria-label="Previous"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5m6-6-6 6 6 6" /></svg></button>}
        <div className="xg-th-stage" key={item.ref} data-kind={item.kind}>
          {item.kind === "photo" && a ? (
            <GImg asset={a} sizes="100vw" alt={item.alt || a.alt} className="xg-th-photo" eager style={{ objectPosition: "50% 50%" }} />
          ) : item.kind === "film" ? (
            <Film item={item} assets={assets} autoplay={!!playOnOpen && !moved && opened === item.ref} previewOnly={previewOnly} filmLabel={filmLabel} ratio={ratio} onRatio={(r) => setRatios((m) => ({ ...m, [item.ref]: r }))} />
          ) : null}
        </div>
        {total > 1 && <button type="button" className="xg-th-nav xg-th-next" onClick={() => go(1)} aria-label="Next"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></button>}
      </div>
      <p className="xg-th-cap" data-theatre-caption>{text}{a?.tag ? <small> {a.tag}</small> : null}</p>
      {total > 1 && (
        <div className="xg-th-strip" ref={strip} role="group" aria-label="All media">
          {items.map((it, i) => (
            <button key={it.ref} type="button" className="xg-th-thumb" style={{ ["--tr" as string]: Math.min(2.2, Math.max(0.5, it.stillRatio)) }} data-fit={tileFit(it)} aria-current={i === index ? "true" : undefined} aria-label={`${it.kind === "film" ? "Film" : "Photograph"} ${i + 1}: ${it.caption || it.title || "no caption"}`} onClick={() => onIndex(i)} data-role={it.role}>
              <Still item={it} assets={assets} sizes="160px" />{it.kind === "film" && <i className="xg-th-mini" aria-hidden="true" />}
              {it.role === "main" && <i className="xg-diamond xg-th-flag" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </dialog>
  );
}
