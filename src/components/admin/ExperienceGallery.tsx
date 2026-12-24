"use client";

// CMS "Experience gallery" panel for Work and Technologies. It edits the EXISTING fields (Photo gallery, More videos, Main video, Card cover) plus the two
// optional ones (gallery_order, gallery_framing) through the pure operations in lib/gallery-edit.ts, so order and per-use choices follow item identity.
// Tabs are views of the same record, not separate stores. The live preview renders the same components as the public pages from the unsaved form state.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WorkGallery } from "@/components/gallery/WorkGallery";
import { TechStage } from "@/components/gallery/TechStage";
import { buildGallery, FILM_FORMATS, FIT_OPTIONS, MAIN_FILM, type Framing, type GalleryItem } from "@/lib/gallery";
import { addFilm, addPhotos, docRefs, photoRefs, lead, moveBy, move, patchFraming, removeRef, replacePhoto, resetFraming, setCaption, reusePhoto, withOrder, type Doc, type FilmRow, type PhotoRow } from "@/lib/gallery-edit";
import type { GalleryAsset, GalleryData } from "@/lib/gallery-data";
import { coverIdOf, parseVideoUrl, toVideoSpec } from "@/lib/video";
import { AddSeveral } from "./fields/Fields";
import type { MediaOption } from "./fields/types";

type Rec = Record<string, unknown>;
type Tab = "cover" | "main" | "gallery" | "more";
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter((x): x is Rec => !!x && typeof x === "object") : []);
const s = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** The stored fields as one document. Earlier records that only have the caption-free media list are read as photos (first edit copies them into Photo gallery). */
function readDoc(d: Rec): Doc {
  const rows = recs(d.gallery).map((r) => ({ image: s(r.image) ?? "", caption: s(r.caption) })).filter((r) => r.image);
  const legacy = Array.isArray(d.media) ? (d.media as unknown[]).filter((x): x is string => typeof x === "string" && !!x) : [];
  const photos: PhotoRow[] = rows.length ? rows : legacy.map((image) => ({ image }));
  const films: FilmRow[] = recs(d.videos).map((r) => ({ uid: s(r.uid), title: s(r.title), video_url: s(r.video_url), video_poster: s(r.video_poster) })).filter((r) => r.video_url);
  const order = recs(d.gallery_order).map((r) => s(r.ref) ?? "").filter(Boolean);
  const framing: Framing[] = recs(d.gallery_framing).map((r) => ({ ref: s(r.ref) ?? "", format: s(r.format) as Framing["format"], fit: s(r.fit) as Framing["fit"], fx: n(r.fx), fy: n(r.fy), alt: s(r.alt), caption: s(r.caption), seconds: n(r.seconds) })).filter((f) => f.ref);
  return { photos, films, hasMain: !!toVideoSpec(d), order, framing };
}
const strip = <T extends Rec>(o: T): Rec => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));

export function ExperienceGallery({ kind, title, data, setData, media, renderField, statusText }: {
  kind: "project" | "technology"; title: string; data: Rec; setData: (k: string, v: unknown) => void; media: MediaOption[]; renderField: (key: string) => ReactNode; statusText: string;
}) {
  const [tab, setTab] = useState<Tab>("gallery");
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<"desktop" | "phone">("desktop");
  const [showPreview, setShowPreview] = useState(false);
  const [addingFilm, setAddingFilm] = useState(false);
  const [film, setFilm] = useState({ url: "", title: "" });
  const [undo, setUndo] = useState<{ label: string; patch: Rec } | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const byId = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);
  const isPublic = (id: string) => { const m = byId.get(id); return !!m && m.visibility === "public" && !!m.src && !!m.width && !!m.height; };

  const items: GalleryItem[] = useMemo(() => {
    const doc = readDoc(data);
    return buildGallery({
      video: toVideoSpec(data), videos: doc.films.map((f) => ({ uid: f.uid, title: f.title, video: toVideoSpec({ video_url: f.video_url, video_poster: f.video_poster })! })).filter((f) => f.video),
      photos: doc.photos.map((p) => ({ id: p.image, caption: p.caption })), cover: coverIdOf(data), order: doc.order, framing: doc.framing,
      pic: (id) => { const m = byId.get(id); return m && isPublic(id) ? { width: m.width!, height: m.height!, focal: [0.5, 0.5], alt: m.alt } : undefined; },
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, byId]);
  const displayed = items.map((i) => i.ref);
  const doc = withOrder(readDoc(data), displayed);
  const known = new Set(docRefs(doc));
  const implicit = displayed.filter((r) => !known.has(r)); // the Card cover leading the gallery when it is not also a gallery photo

  /** Writes a document back to the stored fields. The order is stored in full, so nothing re-sorts itself later. */
  const commit = (next: Doc, label?: string) => {
    const before = { gallery: data.gallery, media: data.media, videos: data.videos, gallery_order: data.gallery_order, gallery_framing: data.gallery_framing };
    const ord = [...implicit.filter((r) => displayed.indexOf(r) === 0), ...next.order.filter((r) => !implicit.includes(r))];
    setData("gallery", next.photos.map((p) => strip({ image: p.image, caption: p.caption })));
    if (Array.isArray(data.media) && (data.media as unknown[]).length && !recs(data.gallery).length) setData("media", []);
    setData("videos", next.films.map((f) => strip({ uid: f.uid, title: f.title, video_url: f.video_url, video_poster: f.video_poster })));
    setData("gallery_order", ord.map((ref) => ({ ref })));
    setData("gallery_framing", next.framing.map((f) => strip(f as unknown as Rec)));
    if (label) setUndo({ label, patch: before });
  };
  const reorder = (order: string[], ref: string, what: string) => { commit({ ...doc, order }); setLive(`${what}. Now item ${order.indexOf(ref) + 1} of ${order.length}.`); };
  const undoNow = () => { if (!undo) return; for (const [k, v] of Object.entries(undo.patch)) setData(k, v ?? []); setUndo(null); };

  const pRefs = photoRefs(doc.photos);
  const captionOf = (ref: string) => doc.photos[pRefs.indexOf(ref)]?.caption ?? "";
  const frame = (ref: string) => doc.framing.find((f) => f.ref === ref);
  const patch = (ref: string, p: Partial<Framing>) => commit({ ...doc, framing: patchFraming(doc.framing, ref, p) });
  const shown = items.filter((i) => (tab === "more" ? i.kind === "film" && i.ref !== MAIN_FILM : true));
  const hiddenPhotos = doc.photos.filter((p) => !isPublic(p.image)); // listed but never shown to visitors

  const previewData: GalleryData = useMemo(() => {
    const assets: Record<string, GalleryAsset> = {};
    for (const it of items) if (it.image && byId.get(it.image) && isPublic(it.image)) { const m = byId.get(it.image)!; assets[it.image] = { src: m.src!, widths: m.widths ?? [], width: m.width!, height: m.height!, focal: [0.5, 0.5], alt: m.alt }; }
    return { items, assets };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, byId]);

  const label = (it: GalleryItem, i: number) => `${i + 1}. ${it.caption || it.title || (it.kind === "film" ? (it.ref === MAIN_FILM ? "Main video" : "Video") : byId.get(it.image ?? "")?.alt || "Photograph")}`;
  const thumbOf = (it: GalleryItem) => { const m = it.image ? byId.get(it.image) : undefined; return m?.thumb ?? null; };

  const tabs: [Tab, string][] = [["cover", "Cover"], ["main", "Main video"], ["gallery", "Gallery"], ["more", "More videos"]];
  const filmOk = !film.url || !!parseVideoUrl(film.url);
  return (
    <div className="xeg" data-experience-gallery data-kind={kind}>
      <div className="xeg-top">
        <div className="xeg-actions">
          <AddSeveral media={media.filter((m) => m.kind !== "document")} taken={[]} label="Experience gallery" buttonText="Add photos" onAdd={(ids) => { commit(addPhotos(doc, ids)); setTab("gallery"); setLive(`${ids.length} photograph${ids.length === 1 ? "" : "s"} added at the end.`); }} />
          <button type="button" className="adm-btn adm-btn-sm" onClick={() => setAddingFilm((v) => !v)} aria-expanded={addingFilm} data-add-video>Add video</button>
          <button type="button" className="adm-btn adm-btn-sm xeg-previewbtn" aria-pressed={showPreview} onClick={() => setShowPreview((v) => !v)} data-preview-toggle>{showPreview ? "Hide preview" : "Preview"}</button>
        </div>
        <div role="tablist" aria-label="Experience gallery views" className="xeg-tabs">
          {tabs.map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={tab === k} data-tab={k} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </div>
      {addingFilm && (
        <div className="xeg-add" data-add-video-form>
          <label>Video link (YouTube, Google Drive or a direct video file)<input type="url" value={film.url} onChange={(e) => setFilm({ ...film, url: e.target.value })} placeholder="https://" aria-invalid={!filmOk} /></label>
          <label>Title (optional)<input type="text" maxLength={120} value={film.title} onChange={(e) => setFilm({ ...film, title: e.target.value })} /></label>
          {!filmOk && <p className="adm-alert adm-alert-warn" role="status">That link is not a supported video address.</p>}
          <span className="xeg-row-actions"><button type="button" className="adm-btn adm-btn-sm adm-btn-primary" disabled={!film.url || !filmOk} onClick={() => { commit(addFilm(doc, { url: film.url.trim(), title: film.title.trim() || undefined })); setFilm({ url: "", title: "" }); setAddingFilm(false); setTab("more"); setLive("Video added at the end."); }}>Add video</button><button type="button" className="adm-btn adm-btn-sm" onClick={() => setAddingFilm(false)}>Cancel</button></span>
        </div>
      )}
      <div className="xeg-body">
        <div className="xeg-main">
          {tab === "cover" && <div className="xeg-fields" data-pane="cover">{renderField("video_poster")}<p className="adm-help">The Card cover is the picture on the listing card. It also leads the gallery when there is no Main video and it is a photograph.</p></div>}
          {tab === "main" && <div className="xeg-fields" data-pane="main">{["video_url", "video_preview_start", "video_preview_seconds", "video_preview_url", "video_date"].map((k) => <div key={k}>{renderField(k)}</div>)}</div>}
          {(tab === "gallery" || tab === "more") && (
            <div data-pane={tab}>
              <p className="adm-help" aria-live="polite" data-gallery-live>{live || `${shown.length} item${shown.length === 1 ? "" : "s"}. New items are added at the end. Drag the handle, or use the arrows, to reorder.`}</p>
              {shown.length === 0 && <p className="adm-note" data-empty>{tab === "more" ? "No more videos yet. Use Add video." : "No gallery items yet. Use Add photos or Add video. With none, the page shows no gallery."}</p>}
              <ol className="xeg-list">
                {shown.map((it, i) => {
                  const isOpen = open === it.ref; const fr = frame(it.ref); const full = displayed.indexOf(it.ref);
                  const isFilm = it.kind === "film"; const priv = !isFilm && it.image && !isPublic(it.image);
                  return (
                    <li key={it.ref} className="xeg-row" data-ref={it.ref} data-open={isOpen || undefined} data-dragging={drag === it.ref || undefined}
                      onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (drag && drag !== it.ref) reorder(move(displayed, drag, full), drag, "Moved"); setDrag(null); }}>
                      <div className="xeg-rowbar">
                        <span className="xeg-handle" draggable aria-hidden="true" onDragStart={(e) => { setDrag(it.ref); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} title="Drag to reorder">⋮⋮</span>
                        <span className="xeg-thumb" style={thumbOf(it) ? { backgroundImage: `url(${thumbOf(it)})` } : undefined} data-film={isFilm || undefined}>{isFilm && <i aria-hidden="true">▶</i>}</span>
                        <button type="button" className="xeg-title" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : it.ref)}>{label(it, tab === "more" ? i : full)}{it.ref === displayed[0] && <em> · lead</em>}</button>
                        <span className="xeg-move">
                          <button type="button" className="adm-btn adm-btn-sm" aria-label={`Move ${label(it, full)} up`} disabled={full === 0} onClick={() => reorder(moveBy(displayed, it.ref, -1), it.ref, "Moved up")}>↑</button>
                          <button type="button" className="adm-btn adm-btn-sm" aria-label={`Move ${label(it, full)} down`} disabled={full === displayed.length - 1} onClick={() => reorder(moveBy(displayed, it.ref, 1), it.ref, "Moved down")}>↓</button>
                        </span>
                      </div>
                      {priv && <p className="adm-alert adm-alert-warn" role="status" data-warn="private">This photograph is private or missing from Media, so visitors do not see it. Set it to Public in Media, or replace it.</p>}
                      {isOpen && (
                        <div className="xeg-detail" data-detail>
                          {isFilm ? (
                            <>
                              <label>Format<select value={fr?.format ?? "auto"} onChange={(e) => patch(it.ref, { format: e.target.value === "auto" ? undefined : (e.target.value as Framing["format"]) })} data-f="format">{FILM_FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
                              <p className="adm-help">The frame follows this choice without cropping. Automatic treats YouTube Shorts as portrait and everything else as landscape; the address is never fetched to find out.</p>
                              <label>Title<input type="text" maxLength={120} value={it.ref === MAIN_FILM ? "" : it.title ?? ""} disabled={it.ref === MAIN_FILM} onChange={(e) => commit(setCaption(doc, it.ref, e.target.value))} /></label>
                              <label>Length in seconds (only if known)<input type="number" min={1} max={36000} value={fr?.seconds ?? ""} onChange={(e) => patch(it.ref, { seconds: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
                            </>
                          ) : (
                            <>
                              <label>Display<select value={fr?.fit ?? "auto"} onChange={(e) => patch(it.ref, { fit: e.target.value === "auto" ? undefined : (e.target.value as Framing["fit"]) })} data-f="fit">{FIT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
                              {fr?.fit === "fill" && (<>
                                <label>Focal point across ({Math.round((fr.fx ?? 0.5) * 100)}%)<input type="range" min={0} max={100} value={Math.round((fr.fx ?? 0.5) * 100)} onChange={(e) => patch(it.ref, { fx: Number(e.target.value) / 100 })} /></label>
                                <label>Focal point down ({Math.round((fr.fy ?? 0.5) * 100)}%)<input type="range" min={0} max={100} value={Math.round((fr.fy ?? 0.5) * 100)} onChange={(e) => patch(it.ref, { fy: Number(e.target.value) / 100 })} /></label>
                              </>)}
                              <label>Caption<input type="text" maxLength={200} value={captionOf(it.ref)} onChange={(e) => commit(setCaption(doc, it.ref, e.target.value))} /></label>
                              <label>Description for this use (for screen readers)<input type="text" maxLength={300} value={fr?.alt ?? ""} onChange={(e) => patch(it.ref, { alt: e.target.value || undefined })} /></label>
                              <label>Replace photograph<select value="" onChange={(e) => { if (e.target.value) { commit(replacePhoto(doc, it.ref, e.target.value)); setLive("Photograph replaced. Its place, caption and settings were kept."); } }}>
                                <option value="">Choose from Media…</option>{media.filter((m) => m.kind !== "document" && m.id !== it.image).map((m) => <option key={m.id} value={m.id}>{m.alt || m.title || m.id}{m.visibility !== "public" ? " (private)" : ""}</option>)}
                              </select></label>
                            </>
                          )}
                          <span className="xeg-row-actions">
                            <button type="button" className="adm-btn adm-btn-sm" disabled={it.ref === displayed[0]} onClick={() => reorder(lead(displayed, it.ref), it.ref, "Made the lead")}>Make lead</button>
                            {!isFilm && known.has(it.ref) && <button type="button" className="adm-btn adm-btn-sm" onClick={() => commit(reusePhoto(doc, it.ref))}>Use again</button>}
                            <button type="button" className="adm-btn adm-btn-sm" onClick={() => commit({ ...doc, framing: resetFraming(doc.framing, it.ref) })} disabled={!fr}>Reset to automatic</button>
                            {it.ref === MAIN_FILM ? <button type="button" className="adm-btn adm-btn-sm" onClick={() => setTab("main")}>Edit in Main video</button>
                              : known.has(it.ref) ? <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" onClick={() => { commit(removeRef(doc, it.ref), "Removed"); setOpen(null); setLive("Removed. You can undo this."); }}>Remove</button>
                              : <span className="adm-help">Set on the Cover tab.</span>}
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {undo && <p className="adm-note" role="status" data-undo>{undo.label} one item. <button type="button" className="adm-btn adm-btn-sm" onClick={undoNow}>Undo</button></p>}
              {hiddenPhotos.length > 0 && <p className="adm-help" data-hidden-count>{hiddenPhotos.length} photograph{hiddenPhotos.length === 1 ? " is" : "s are"} not shown to visitors (private or missing in Media).</p>}
              <details className="xeg-legacy" open={Array.isArray(data.media) && (data.media as unknown[]).length > 0 || undefined} data-legacy-media><summary>Earlier media list</summary>{renderField("media")}</details>
              {Array.isArray(data.media) && (data.media as unknown[]).length > 0 && recs(data.gallery).length === 0 && <p className="adm-help" data-legacy>This {kind} still uses the earlier photo list. The first change here copies it into Photo gallery, in the same order.</p>}
            </div>
          )}
          <p className="adm-help xeg-status" data-save-status>{statusText}</p>
        </div>
        <aside className={`xeg-preview${showPreview ? " is-open" : ""}`} aria-label="Live preview" data-live-preview>
          <div className="xeg-pv-head">
            <b>Live preview</b>
            <span role="group" aria-label="Preview size"><button type="button" aria-pressed={view === "desktop"} onClick={() => setView("desktop")}>Desktop</button><button type="button" aria-pressed={view === "phone"} onClick={() => setView("phone")}>Phone</button></span>
            <span className="adm-help">Full frame · No cropping</span>
          </div>
          <Scaled width={view === "desktop" ? 1200 : 390}>
            {items.length ? (kind === "project" ? <WorkGallery data={previewData} title={title || "Untitled"} previewOnly /> : <TechStage data={previewData} title={title || "Untitled"} previewOnly />) : <p className="adm-help" style={{ padding: 24 }}>Nothing to preview yet.</p>}
          </Scaled>
        </aside>
      </div>
    </div>
  );
}

/** Renders children at a fixed design width and scales them to fit, so container-query layouts match the real page at that width. */
function Scaled({ width, children }: { width: number; children: ReactNode }) {
  const out = useRef<HTMLDivElement>(null); const inner = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1); const [h, setH] = useState(0);
  useEffect(() => {
    const o = out.current, i = inner.current; if (!o || !i) return;
    const f = () => { const sc = Math.min(1, o.clientWidth / width); setK(sc); setH(i.offsetHeight * sc); };
    f(); const ro = new ResizeObserver(f); ro.observe(o); ro.observe(i); return () => ro.disconnect();
  }, [width]);
  return <div ref={out} className="xeg-scale" data-width={width} style={{ height: h || undefined }}><div ref={inner} style={{ width, transform: `scale(${k})`, transformOrigin: "top left" }} data-site-preview>{children}</div></div>;
}
