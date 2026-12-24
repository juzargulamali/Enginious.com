"use client";

// CMS "Experience gallery" panel for Work and Technologies. It edits the EXISTING fields (Photo gallery, More videos, Main video, Card cover) plus the two
// optional ones (gallery_order, gallery_framing) through the pure operations in lib/gallery-edit.ts, so order and per-use choices follow item identity.
// Tabs are views of the same record, not separate stores. The live preview renders the same components as the public pages from the unsaved form state.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WorkGallery } from "@/components/gallery/WorkGallery";
import { TechStage } from "@/components/gallery/TechStage";
import { buildGallery, FILM_FORMATS, FIT_OPTIONS, MAIN_FILM, surfaceNote, type Framing, type GalleryItem } from "@/lib/gallery";
import { addFilm, addPhotos, docRefs, filmRefs, photoRefs, lead, moveBy, move, patchFraming, removeRef, replacePhoto, resetFraming, setCaption, setFilmPoster, setFilmTitle, setFilmUrl, reusePhoto, withOrder, type Doc, type FilmRow, type PhotoRow } from "@/lib/gallery-edit";
import type { GalleryAsset, GalleryData } from "@/lib/gallery-data";
import { listingMedia } from "@/lib/listing";
import { cardCover, coverIdOf, parseVideoUrl, toVideoSpec } from "@/lib/video";
import { GImg } from "@/components/gallery/media";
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
  const framing: Framing[] = recs(d.gallery_framing).map((r) => ({ ref: s(r.ref) ?? "", poster: s(r.poster), format: s(r.format) as Framing["format"], fit: s(r.fit) as Framing["fit"], fx: n(r.fx), fy: n(r.fy), alt: s(r.alt), caption: s(r.caption), seconds: n(r.seconds) })).filter((f) => f.ref);
  return { photos, films, hasMain: !!toVideoSpec(d), order, framing };
}
/** The five stored fields this panel writes, and one comparable signature of them (a missing list and an empty one are the same). */
const snapOf = (d: Rec): Rec => ({ gallery: d.gallery, media: d.media, videos: d.videos, gallery_order: d.gallery_order, gallery_framing: d.gallery_framing });
const sigOf = (d: Rec) => JSON.stringify(["gallery", "media", "videos", "gallery_order", "gallery_framing"].map((k) => (Array.isArray(d[k]) ? d[k] : [])));
const strip = <T extends Rec>(o: T): Rec => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));

export function ExperienceGallery({ kind, title, data, setData, media, renderField, statusText }: {
  kind: "project" | "technology"; title: string; data: Rec; setData: (k: string, v: unknown) => void; media: MediaOption[]; renderField: (key: string) => ReactNode; statusText: string;
}) {
  const [tab, setTab] = useState<Tab>("gallery");
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<"desktop" | "phone">("desktop");
  const [showPreview, setShowPreview] = useState(false);
  const [pvMode, setPvMode] = useState<"gallery" | "card" | "full">("gallery");
  const [urlDraft, setUrlDraft] = useState<Record<string, string>>({});
  const [addingFilm, setAddingFilm] = useState(false);
  const [film, setFilm] = useState({ url: "", title: "" });
  const [undo, setUndo] = useState<{ label: string; patch: Rec; after: string } | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const byId = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);
  const isPublic = (id: string) => { const m = byId.get(id); return !!m && m.visibility === "public" && !!m.src && !!m.width && !!m.height; };

  const items: GalleryItem[] = useMemo(() => {
    const doc = readDoc(data);
    return buildGallery({
      video: toVideoSpec(data), videos: doc.films.map((f) => ({ uid: f.uid, title: f.title, video: toVideoSpec({ video_url: f.video_url, video_poster: f.video_poster })! })).filter((f) => f.video),
      photos: doc.photos.map((p) => ({ id: p.image, caption: p.caption })), cover: coverIdOf(data), order: doc.order, framing: doc.framing,
      // Photographs that visitors cannot see (private or missing in Media) stay in the editing list as placeholders, so they can be repaired in place. They never reach the preview or the page.
      pic: (id) => { const m = byId.get(id); if (m && isPublic(id)) return { width: m.width!, height: m.height!, focal: m.focal ?? [0.5, 0.5], alt: m.alt }; return doc.photos.some((p) => p.image === id) ? { width: 1, height: 1, focal: [0.5, 0.5] as [number, number] } : undefined; },
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, byId]);
  const displayed = items.map((i) => i.ref);
  const doc = withOrder(readDoc(data), displayed);
  const known = new Set(docRefs(doc));
  const implicit = displayed.filter((r) => !known.has(r)); // the Card cover leading the gallery when it is not also a gallery photo

  /** Writes a document back to the stored fields. The order is stored in full, so nothing re-sorts itself later. */
  const commit = (next: Doc, label?: string) => {
    const before = snapOf(data);
    const ord = [...implicit.filter((r) => displayed.indexOf(r) === 0), ...next.order.filter((r) => !implicit.includes(r))];
    const gallery = next.photos.map((p) => strip({ image: p.image, caption: p.caption }));
    // One editing route: the earlier media list is copied into Photo gallery by the first edit, and is cleared when the gallery ends up empty, so a removed picture can never come back from it.
    const clearLegacy = Array.isArray(data.media) && (data.media as unknown[]).length && (!recs(data.gallery).length || next.photos.length === 0);
    const videos = next.films.map((f) => strip({ uid: f.uid, title: f.title, video_url: f.video_url, video_poster: f.video_poster }));
    const gallery_order = ord.map((ref) => ({ ref })); const gallery_framing = next.framing.map((f) => strip(f as unknown as Rec));
    setData("gallery", gallery); if (clearLegacy) setData("media", []); setData("videos", videos); setData("gallery_order", gallery_order); setData("gallery_framing", gallery_framing);
    // Undo is only ever offered for the state this change produced: any later edit (here, on another tab, or elsewhere in the form) withdraws it, so it can never overwrite newer work.
    if (label) setUndo({ label, patch: before, after: sigOf({ gallery, media: clearLegacy ? [] : data.media, videos, gallery_order, gallery_framing }) });
    else if (undo) setUndo(null);
  };
  const reorder = (order: string[], ref: string, what: string) => { commit({ ...doc, order }); setLive(`${what}. Now item ${order.indexOf(ref) + 1} of ${order.length}.`); };
  const undoNow = () => { if (!undo || undo.after !== sigOf(snapOf(data))) { setUndo(null); return; } for (const [k, v] of Object.entries(undo.patch)) setData(k, v ?? []); setUndo(null); };

  const pRefs = photoRefs(doc.photos);
  const captionOf = (ref: string) => doc.photos[pRefs.indexOf(ref)]?.caption ?? "";
  const frame = (ref: string) => doc.framing.find((f) => f.ref === ref);
  const patch = (ref: string, p: Partial<Framing>) => commit({ ...doc, framing: patchFraming(doc.framing, ref, p) });
  const shown = items.filter((i) => (tab === "more" ? i.kind === "film" && i.ref !== MAIN_FILM : true));
  const legacyIds = Array.isArray(data.media) ? (data.media as unknown[]).filter((x): x is string => typeof x === "string" && !!x) : [];
  const unavailable = (it: GalleryItem) => it.kind === "photo" && !!it.image && !isPublic(it.image); // listed for repair, never shown to visitors
  const publicItems = items.filter((i) => !unavailable(i));
  const hiddenPhotos = doc.photos.filter((p) => !isPublic(p.image));

  const previewData: GalleryData = useMemo(() => {
    const assets: Record<string, GalleryAsset> = {};
    for (const it of publicItems) if (it.image && byId.get(it.image) && isPublic(it.image)) { const m = byId.get(it.image)!; assets[it.image] = { src: m.src!, widths: m.widths ?? [], width: m.width!, height: m.height!, focal: m.focal ?? [0.5, 0.5], alt: m.alt }; }
    return { items: publicItems, assets };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, byId]);

  const label = (it: GalleryItem, i: number) => unavailable(it) ? `${i + 1}. Unavailable photograph${it.caption ? ` (${it.caption})` : ""}` : `${i + 1}. ${it.caption || it.title || (it.kind === "film" ? (it.ref === MAIN_FILM ? "Main video" : "Video") : byId.get(it.image ?? "")?.alt || "Photograph")}`;
  const thumbOf = (it: GalleryItem) => { if (unavailable(it)) return null; const m = it.image ? byId.get(it.image) : undefined; return m?.thumb ?? null; };

  // ---- the selected item's controls (plain functions, not components: they use the panel's state and must not remount while typing)
  const surface = kind === "project" ? "work-tile" : "tech-previews";
  const pct = (v: number) => Math.round(v * 100);
  const posterChoices = media.filter((m) => m.kind !== "document" && isPublic(m.id));
  const framingControls = (it: GalleryItem, what: string) => {
    const fr = frame(it.ref);
    return (<>
      <label>{what}<select value={fr?.fit ?? "auto"} onChange={(e) => patch(it.ref, { fit: e.target.value === "auto" ? undefined : (e.target.value as Framing["fit"]) })} data-f="fit">{FIT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
      <FrameNote item={it} surface={surface} />
      {fr?.fit === "fill" && (<>
        <label>Focal point across ({pct(it.focal[0])}%{it.explicit.x ? "" : ", from the picture"})<input type="range" min={0} max={100} value={pct(it.focal[0])} data-f="fx" onChange={(e) => patch(it.ref, { fx: Number(e.target.value) / 100 })} /></label>
        <label>Focal point down ({pct(it.focal[1])}%{it.explicit.y ? "" : ", from the picture"})<input type="range" min={0} max={100} value={pct(it.focal[1])} data-f="fy" onChange={(e) => patch(it.ref, { fy: Number(e.target.value) / 100 })} /></label>
        <p className="adm-help">Only this use changes. The picture in Media and every other use of it keep their own point.</p>
      </>)}
    </>);
  };
  const photoDetail = (it: GalleryItem) => {
    const fr = frame(it.ref);
    if (unavailable(it)) return (<>
      <p className="adm-help" data-repair>Visitors cannot see this photograph (private or missing in Media). Replace it with a public photograph, or remove this reference. Its place, caption and settings are kept until you do. The original file in Media is not touched.</p>
      <label>Caption<input type="text" maxLength={200} value={captionOf(it.ref)} onChange={(e) => commit(setCaption(doc, it.ref, e.target.value))} /></label>
      <label>Replace with a public photograph<select value="" data-f="repair-replace" onChange={(e) => { if (e.target.value) { commit(replacePhoto(doc, it.ref, e.target.value)); setLive("Photograph replaced. Its place, caption and settings were kept."); } }}>
        <option value="">Choose from Media…</option>{media.filter((m) => m.kind !== "document" && isPublic(m.id)).map((m) => <option key={m.id} value={m.id}>{m.alt || m.title || m.id}</option>)}
      </select></label>
    </>);
    return (<>
      {framingControls(it, kind === "project" ? "Display in the gallery tile" : "Display in the side previews")}
      {kind === "technology" && <p className="adm-help" data-surface-help>On a technology page the main stage and full screen always show the whole picture at its own shape. Fill changes only the side previews.</p>}
      <label>Caption<input type="text" maxLength={200} value={captionOf(it.ref)} onChange={(e) => commit(setCaption(doc, it.ref, e.target.value))} /></label>
      <label>Description for this use (for screen readers)<input type="text" maxLength={300} value={fr?.alt ?? ""} onChange={(e) => patch(it.ref, { alt: e.target.value || undefined })} /></label>
      <label>Replace photograph<select value="" onChange={(e) => { if (e.target.value) { commit(replacePhoto(doc, it.ref, e.target.value)); setLive("Photograph replaced. Its place, caption and settings were kept."); } }}>
        <option value="">Choose from Media…</option>{media.filter((m) => m.kind !== "document" && m.id !== it.image).map((m) => <option key={m.id} value={m.id}>{m.alt || m.title || m.id}{m.visibility !== "public" ? " (private)" : ""}</option>)}
      </select></label>
    </>);
  };
  const filmDetail = (it: GalleryItem) => {
    const fr = frame(it.ref); const isMain = it.ref === MAIN_FILM;
    const fRefs = filmRefs(doc.films); const row = doc.films[fRefs.indexOf(it.ref)];
    const url = isMain ? s(data.video_url) ?? "" : row?.video_url ?? "";
    const draft = urlDraft[it.ref]; const shown = draft ?? url; const urlOk = !shown || !!parseVideoUrl(shown);
    const own = isMain ? fr?.poster : row?.video_poster; const ownMedia = own ? byId.get(own) : undefined; const ownBad = !!own && !isPublic(own);
    const provider = !!parseVideoUrl(url) && parseVideoUrl(url)?.kind !== "file";
    const finish = () => { if (isMain || draft === undefined) return; if (draft && parseVideoUrl(draft) && draft !== url) { commit(setFilmUrl(doc, it.ref, draft.trim())); setLive("Video link replaced. Its place, caption and settings were kept."); } if (!draft || parseVideoUrl(draft)) setUrlDraft((d) => { const n = { ...d }; delete n[it.ref]; return n; }); };
    return (<>
      <label>Shape of the film frame<select value={fr?.format ?? "auto"} onChange={(e) => patch(it.ref, { format: e.target.value === "auto" ? undefined : (e.target.value as Framing["format"]) })} data-f="format">{FILM_FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
      <p className="adm-help" data-format-help>{provider ? "YouTube and Google Drive links are never contacted to find out their shape, so choose it here. " : ""}{fr?.format === "original" ? "Match poster uses the shape of the poster picture. That is only right if the poster has the film's shape." : "Automatic treats a YouTube Shorts link as 9:16 and everything else as 16:9 (the shape is unknown)."} A direct video file reports its real shape once a visitor presses Play. The frame is never cropped or stretched.</p>
      <FrameNote item={it} surface={surface} />
      <label>Video link{isMain ? " (edit in the Main video tab)" : ""}
        <input type="url" data-f="url" value={shown} readOnly={isMain} aria-invalid={!urlOk} onChange={(e) => setUrlDraft((d) => ({ ...d, [it.ref]: e.target.value }))} onBlur={finish} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); finish(); } }} /></label>
      {!urlOk && <p className="adm-alert adm-alert-warn" role="status" data-warn="url">That is not a supported video address, so the saved link was kept. Use a YouTube link, a Google Drive file link or a direct video file.</p>}
      <div className="xeg-poster" data-poster>
        <span className="xeg-thumb" style={ownMedia?.thumb ? { backgroundImage: `url(${ownMedia.thumb})` } : undefined} aria-hidden="true" />
        <label>{isMain ? "Film poster for this gallery" : "Poster image"}
          <select value="" data-f="poster" onChange={(e) => { if (e.target.value) { commit(setFilmPoster(doc, it.ref, e.target.value)); setLive("Poster chosen."); } }}>
            <option value="">{own ? "Change poster…" : "Choose poster…"}</option>{posterChoices.filter((m) => m.id !== own).map((m) => <option key={m.id} value={m.id}>{m.alt || m.title || m.id}</option>)}
          </select></label>
        {own && <button type="button" className="adm-btn adm-btn-sm" data-clear-poster onClick={() => { commit(setFilmPoster(doc, it.ref, undefined)); setLive("Poster cleared."); }}>Clear poster</button>}
      </div>
      <p className="adm-help">{isMain ? (own ? "This poster is used in the gallery only. The wide listing cover is chosen separately on the Cover tab." : "No gallery poster chosen: the gallery uses the Card cover. Choose one here when the film is upright, so the wide cover is not squeezed into a tall frame.") : own ? "" : "No poster: the film shows its provider thumbnail or a quiet backdrop."}</p>
      {ownBad && <p className="adm-alert adm-alert-warn" role="status" data-warn="poster">The chosen poster is private or missing in Media, so visitors do not see it. Choose another, or clear it.</p>}
      {it.image && framingControls(it, "Poster display")}
      {!isMain && <label>Title (names the video for screen readers)<input type="text" maxLength={120} value={it.title ?? ""} onChange={(e) => commit(setFilmTitle(doc, it.ref, e.target.value))} /></label>}
      <label>Caption (shown with the video)<input type="text" maxLength={200} data-f="film-caption" value={fr?.caption ?? ""} onChange={(e) => patch(it.ref, { caption: e.target.value || undefined })} /></label>
      <label>Length in seconds (only if known)<input type="number" min={1} max={36000} value={fr?.seconds ?? ""} onChange={(e) => patch(it.ref, { seconds: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
    </>);
  };

  const sel = items.find((i) => i.ref === open) ?? null; const selP = sel && !unavailable(sel) ? sel : null; const selIdx = selP ? publicItems.indexOf(selP) : 0;
  const choose = (ref: string | null) => { setOpen(ref); if (ref) window.requestAnimationFrame(() => document.querySelector(`[data-live-preview] .xg-tile[data-ref="${ref}"]`)?.scrollIntoView({ block: "nearest" })); };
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
                    <li key={it.ref} className="xeg-row" data-ref={it.ref} data-unavailable={priv || undefined} data-open={isOpen || undefined} data-dragging={drag === it.ref || undefined}
                      onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (drag && drag !== it.ref) reorder(move(displayed, drag, full), drag, "Moved"); setDrag(null); }}>
                      <div className="xeg-rowbar">
                        <span className="xeg-handle" draggable aria-hidden="true" onDragStart={(e) => { setDrag(it.ref); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} title="Drag to reorder">⋮⋮</span>
                        <span className="xeg-thumb" style={thumbOf(it) ? { backgroundImage: `url(${thumbOf(it)})` } : undefined} data-film={isFilm || undefined}>{isFilm && <i aria-hidden="true">▶</i>}</span>
                        <button type="button" className="xeg-title" aria-expanded={isOpen} onClick={() => choose(isOpen ? null : it.ref)}>{label(it, tab === "more" ? i : full)}{it.ref === displayed[0] && <em> · lead</em>}</button>
                        <span className="xeg-move">
                          <button type="button" className="adm-btn adm-btn-sm" aria-label={`Move ${label(it, full)} up`} disabled={full === 0} onClick={() => reorder(moveBy(displayed, it.ref, -1), it.ref, "Moved up")}>↑</button>
                          <button type="button" className="adm-btn adm-btn-sm" aria-label={`Move ${label(it, full)} down`} disabled={full === displayed.length - 1} onClick={() => reorder(moveBy(displayed, it.ref, 1), it.ref, "Moved down")}>↓</button>
                        </span>
                      </div>
                      {priv && <p className="adm-alert adm-alert-warn" role="status" data-warn="private">This photograph is private or missing in Media, so visitors do not see it. Open the row to replace it or remove the reference.</p>}
                      {isOpen && (
                        <div className="xeg-detail" data-detail>
                          {isFilm ? filmDetail(it) : photoDetail(it)}
                          <span className="xeg-row-actions">
                            {!unavailable(it) && <button type="button" className="adm-btn adm-btn-sm" disabled={it.ref === displayed[0]} onClick={() => reorder(lead(displayed, it.ref), it.ref, "Made the lead")}>Make lead</button>}
                            {!isFilm && !unavailable(it) && known.has(it.ref) && <button type="button" className="adm-btn adm-btn-sm" onClick={() => commit(reusePhoto(doc, it.ref))}>Use again</button>}
                            {!unavailable(it) && <button type="button" className="adm-btn adm-btn-sm" onClick={() => commit({ ...doc, framing: resetFraming(doc.framing, it.ref) })} disabled={!fr}>Reset to automatic</button>}
                            {it.ref === MAIN_FILM ? <button type="button" className="adm-btn adm-btn-sm" onClick={() => setTab("main")}>Edit link in Main video</button>
                              : known.has(it.ref) ? <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" onClick={() => { commit(removeRef(doc, it.ref), "Removed"); setOpen(null); setLive("Removed. You can undo this."); }}>{unavailable(it) ? "Remove reference" : "Remove"}</button>
                              : <span className="adm-help">Set on the Cover tab.</span>}
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {undo && undo.after === sigOf(snapOf(data)) && <p className="adm-note" role="status" data-undo>{undo.label} one item. <button type="button" className="adm-btn adm-btn-sm" onClick={undoNow}>Undo</button></p>}
              {hiddenPhotos.length > 0 && <p className="adm-help" data-hidden-count>{hiddenPhotos.length} photograph{hiddenPhotos.length === 1 ? " is" : "s are"} not shown to visitors (private or missing in Media).</p>}
              <details className="xeg-legacy" open={(recs(data.gallery).length === 0 && legacyIds.length > 0) || undefined} data-legacy-media>
                <summary>{legacyIds.length > 0 ? `Earlier media list (${legacyIds.length}, read only)` : "Where photographs come from"}</summary>
                {legacyIds.length > 0 && (<>
                  <p className="adm-help" data-legacy>{recs(data.gallery).length === 0
                    ? `This ${kind} still uses the earlier photo list. The first change in this panel copies it into Photo gallery, in the same order, and clears the earlier list. Nothing is lost.`
                    : "The Photo gallery above is what visitors see. This earlier list is kept untouched for older cards and is not shown on the page. Remove an item there only by editing Photo gallery."}</p>
                  <ul className="xeg-legacy-list">{legacyIds.map((id, i) => <li key={`${id}${i}`}>{byId.get(id)?.alt || byId.get(id)?.title || id}{byId.get(id) && !isPublic(id) ? " (private)" : ""}</li>)}</ul>
                  {recs(data.gallery).length > 0 && <button type="button" className="adm-btn adm-btn-sm" data-stop-legacy onClick={() => { const before = snapOf(data); setData("media", []); setUndo({ label: "Cleared the earlier list for", patch: before, after: sigOf({ ...snapOf(data), media: [] }) }); }}>Stop keeping the earlier list</button>}
                </>)}
                <p className="adm-help" data-field="media">Photographs must be uploaded in Media first. A Google Drive or SharePoint page cannot be used as a photograph.</p>
              </details>
            </div>
          )}
          <p className="adm-help xeg-status" data-save-status>{statusText}</p>
        </div>
        <aside className={`xeg-preview${showPreview ? " is-open" : ""}`} aria-label="Live preview" data-live-preview>
          <div className="xeg-pv-head">
            <b>Live preview</b>
            <span role="group" aria-label="Preview of" data-pv-mode>
              <button type="button" aria-pressed={pvMode === "gallery"} onClick={() => setPvMode("gallery")}>{kind === "project" ? "Gallery" : "Stage"}</button>
              <button type="button" aria-pressed={pvMode === "card"} onClick={() => setPvMode("card")}>Listing card</button>
              <button type="button" aria-pressed={pvMode === "full"} onClick={() => setPvMode("full")}>Full frame</button>
            </span>
            <span role="group" aria-label="Preview size"><button type="button" aria-pressed={view === "desktop"} onClick={() => setView("desktop")}>Desktop</button><button type="button" aria-pressed={view === "phone"} onClick={() => setView("phone")}>Phone</button></span>
          </div>
          <p className="adm-help" data-preview-note aria-live="polite">{pvMode === "card"
            ? "Listing card: the cover is cropped to a 3:2 frame on the Work and Technologies lists. Choose it on the Cover tab; it is separate from the gallery. Without a Card cover, the list uses the first usable photograph in the order photographs were added: Make lead changes the detail page gallery only."
            : pvMode === "full"
              ? (sel && !selP ? "The selected photograph is unavailable to visitors, so there is nothing to show. Repair it in the list." : `Full screen: ${selP ? `item ${selIdx + 1}` : "the first item"} is always shown complete, never cropped.`)
              : sel && !selP ? `Selected: ${label(sel, items.indexOf(sel))}. Visitors cannot see this photograph (private or missing in Media), so it is not in the preview. Replace it or remove the reference.` : selP ? `Selected: ${label(selP, selIdx)}. ${surfaceNote(selP, surface)}` : "Choose a row to see exactly where it sits. Full screen always shows the complete frame."}</p>
          <Scaled width={view === "desktop" ? 1160 : 358}>
            {pvMode === "card" ? <ListingCard title={title} data={data} byId={byId} isPublic={isPublic} />
              : pvMode === "full" ? (publicItems.length ? <FullFrame item={selP ?? publicItems[0]} previewData={previewData} /> : <p className="adm-help" style={{ padding: 24 }}>Nothing to preview yet.</p>)
              : publicItems.length ? (kind === "project" ? <WorkGallery data={previewData} title={title || "Untitled"} previewOnly selectedRef={selP?.ref} /> : <TechStage key={selP?.ref ?? "none"} data={previewData} title={title || "Untitled"} previewOnly startAt={selIdx} />)
              : <p className="adm-help" style={{ padding: 24 }}>Nothing to preview yet.</p>}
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

/** What this surface does with the selected item, including how much a Fill crop hides in the frame as it is laid out now (measured in the live preview). */
function FrameNote({ item, surface }: { item: GalleryItem; surface: "work-tile" | "tech-previews" }) {
  const [ratio, setRatio] = useState<number | undefined>(undefined);
  useEffect(() => {
    const root = document.querySelector("[data-live-preview]"); if (!root) return;
    const measure = () => {
      const el = surface === "work-tile" ? root.querySelector<HTMLElement>(`.xg-tile[data-ref="${item.ref}"]`) : root.querySelector<HTMLElement>(".xg-wing-shell");
      if (el && el.clientWidth && el.clientHeight) setRatio(el.clientWidth / el.clientHeight); else setRatio(undefined);
    };
    const ro = new ResizeObserver(measure); ro.observe(root); const t = window.setTimeout(measure, 250);
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, [item.ref, surface, item.fit]);
  return <p className="adm-help" data-surface-note aria-live="polite">{surfaceNote(item, surface, ratio)}</p>;
}

/** The listing card as visitors see it on the Work or Technologies list: the cover cropped to 3:2, or the provider thumbnail, or the branded panel. */
function ListingCard({ title, data, byId, isPublic }: { title: string; data: Rec; byId: Map<string, MediaOption>; isPublic: (id: string) => boolean }) {
  const media = listingMedia(data); // the same list the public listings use
  const cover = cardCover({ cover: coverIdOf(data), video: toVideoSpec(data), media }, isPublic);
  const m = cover.kind === "image" ? byId.get(cover.id) : undefined;
  return (
    <div className="xeg-card" data-listing-card data-cover={cover.kind}>
      <div className="xeg-card-media">
        {m && m.src && m.width && m.height
          ? <GImg asset={{ src: m.src, widths: m.widths ?? [], width: m.width, height: m.height, focal: m.focal ?? [0.5, 0.5], alt: m.alt }} sizes="360px" alt="" style={{ objectFit: "cover" }} />
          : <span className="xeg-card-fb">{cover.kind === "youtube" ? "YouTube thumbnail" : cover.kind === "drive" ? "Google Drive thumbnail" : "No cover: branded text panel"}</span>}
      </div>
      <p className="xeg-card-title">{title || "Untitled"}</p>
      <p className="adm-help">{cover.kind === "image" ? (cover.from === "poster" ? "Cover: the Card cover / Video poster." : "Cover: the first project photograph (no Card cover chosen).") : "No picture cover is chosen."}</p>
    </div>
  );
}

/** The selected item in the complete frame, exactly as the full-screen viewer shows it: contained, never cropped. */
function FullFrame({ item, previewData }: { item: GalleryItem; previewData: GalleryData }) {
  const a = item.image ? previewData.assets[item.image] : undefined;
  return (
    <div className="xeg-full" data-full-frame style={{ ["--r" as string]: item.ratio }}>
      <div className="xeg-full-box">{a ? <GImg asset={a} sizes="800px" alt="" className="xeg-full-img" focal={[0.5, 0.5]} style={{ objectFit: "contain" }} /> : <span className="xeg-card-fb">{item.kind === "film" ? "Film (no poster)" : "Not available to visitors"}</span>}</div>
      <p className="adm-help">{item.kind === "film" ? `Film frame ${item.ratio > 1.1 ? "landscape" : item.ratio < 0.9 ? "portrait" : "square"} · poster shown whole` : `Photograph ${Math.round(item.stillRatio * 100) / 100}:1 · shown whole`}</p>
    </div>
  );
}
