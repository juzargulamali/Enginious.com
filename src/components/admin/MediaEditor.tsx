"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useTransition } from "react";
import { deleteMedia, setMediaVisibility, updateMedia } from "@/app/(admin)/admin/actions/media";
import { formatBytes, LEGACY_LIMITS, limitCaveat, tooLargeMessage, uploadLimit, type BucketLimits } from "@/lib/upload";
import { describeUses, isUsedLive, KIND_LABEL, usesByRecord, WHERE_LABEL, type MediaUse } from "@/lib/cms/media-usage";
import { stockReview } from "@/lib/cms/media-stock";
import { TransferStatus, useMediaTransfer } from "./MediaTransfer";

interface M { id: string; kind: string; status: string; published: boolean; alt: string; title: string | null; caption: string | null; credit: string | null; source_url: string | null; licence: string | null; focal_x: number; focal_y: number; width: number | null; height: number | null; bytes: number | null; visibility: string; mime: string | null; original_name: string | null; created_at: string; updated_at?: string | null; variants?: number[] | null }

const clamp01 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
const day = (s?: string | null) => (s ? s.slice(0, 10) : "");

/**
 * One media asset: details, focal point with truthful crop previews, replace the file (same id), public/private, where it is
 * used, delete. `uses` comes from the usage index (records and fields); `usageKnown` is false when that index could not be read
 * completely, in which case the list may be short and the database remains the judge of whether the file can be deleted.
 */
export function MediaEditor({ media, preview, docUrl, uses, usageKnown, duplicates, limits = LEGACY_LIMITS }: { media: M; preview: string | null; docUrl: string | null; uses: MediaUse[]; usageKnown: boolean; duplicates: { id: string; title: string }[]; limits?: BucketLimits }) {
  const router = useRouter();
  const [f, setF] = useState({ alt: media.alt, title: media.title ?? "", caption: media.caption ?? "", credit: media.credit ?? "", sourceUrl: media.source_url ?? "", licence: media.licence ?? "", status: media.status, published: media.published, focalX: Number(media.focal_x), focalY: Number(media.focal_y) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [side, setSide] = useState<{ ok: boolean; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [askPrivate, setAskPrivate] = useState(false);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [pending, start] = useTransition();
  const img = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof f>) => { setF((s) => ({ ...s, ...patch })); setDirty(true); };
  const isDoc = media.kind === "document", isPrivate = media.visibility === "private";
  const records = usesByRecord(uses), liveRecords = usesByRecord(uses.filter((u) => u.where !== "draft")), usedLive = isUsedLive(uses);
  const what = isDoc ? "document" : "picture";
  // A review note only: follows what is in the form now, so it goes away when the status is changed and never changes anything itself.
  const stock = stockReview({ kind: media.kind, status: f.status, licence: f.licence, source_url: f.sourceUrl, credit: f.credit, original_name: media.original_name });

  const onReplaced = useCallback(() => { setNewFile(null); if (fileInput.current) fileInput.current.value = ""; router.refresh(); }, [router]);
  const t = useMediaTransfer(onReplaced, limits);
  const replaceLimit = uploadLimit(media.kind === "document", limits);
  const replaceTooLarge = newFile && newFile.size > replaceLimit ? tooLargeMessage(newFile.size, media.kind === "document", limits) : null;

  const save = () => start(async () => {
    const r = await updateMedia(media.id, f);
    if (r.ok) { setMsg({ ok: true, text: "Saved." }); setErrors({}); setDirty(false); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); setMsg({ ok: false, text: r.error }); }
  });
  const remove = () => {
    if (!window.confirm("Delete this media and its files permanently?")) return;
    start(async () => { const r = await deleteMedia(media.id); if (r.ok) router.push("/admin/media"); else setSide({ ok: false, text: r.error }); });
  };
  const changeVisibility = (to: "public" | "private") => start(async () => {
    const r = await setMediaVisibility(media.id, to);
    setAskPrivate(false);
    if (r.ok) { setSide({ ok: true, text: to === "private" ? "This file is now private. It has no public address." : "This file is now public." }); router.refresh(); } else setSide({ ok: false, text: r.error });
  });
  const pick = (e: React.MouseEvent) => {
    const r = img.current?.getBoundingClientRect(); if (!r) return;
    set({ focalX: clamp01((e.clientX - r.left) / r.width), focalY: clamp01((e.clientY - r.top) / r.height) });
  };
  const pos = `${f.focalX * 100}% ${f.focalY * 100}%`;

  return (
    <div className="adm-editor">
      <div>
        <section className="adm-card">
          {isDoc ? (
            <p>{docUrl ? <a className="adm-btn" href={docUrl} target="_blank" rel="noopener">Open PDF</a> : <span className="adm-hint">Private document: not publicly available.</span>}</p>
          ) : preview ? (
            <>
              <div ref={img} onClick={pick} role="presentation" className="adm-focal">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt={f.alt || "Uploaded image"} style={{ width: "100%", height: "auto", display: "block" }} />
                <span aria-hidden="true" className="adm-focal-dot" style={{ left: `${f.focalX * 100}%`, top: `${f.focalY * 100}%` }} />
              </div>
              <p className="adm-help" style={{ marginTop: 8 }}>Click the image to set the focal point (the part that must stay visible when it is cropped). Now: {Math.round(f.focalX * 100)}% across, {Math.round(f.focalY * 100)}% down.</p>
              <div className="adm-focal-sliders">
                <label htmlFor="m-fx">Across<input id="m-fx" type="range" min={0} max={100} step={1} value={Math.round(f.focalX * 100)} onChange={(e) => set({ focalX: clamp01(Number(e.target.value) / 100) })} /></label>
                <label htmlFor="m-fy">Down<input id="m-fy" type="range" min={0} max={100} step={1} value={Math.round(f.focalY * 100)} onChange={(e) => set({ focalY: clamp01(Number(e.target.value) / 100) })} /></label>
                <button type="button" className="adm-btn adm-btn-sm" onClick={() => set({ focalX: 0.5, focalY: 0.5 })}>Centre</button>
                <button type="button" className="adm-btn adm-btn-sm" onClick={() => set({ focalX: 0.5, focalY: 1 })} title="Keeps the bottom edge in view when the picture is cropped">Bottom centre</button>
              </div>

              <h3 style={{ marginTop: 18 }}>How it will be cropped</h3>
              <p className="adm-help">These use the same rules as the public pages: a cropping frame is filled and the focal point decides which part stays; the showroom shows the whole picture. {dirty ? "Showing your unsaved focal point." : ""}</p>
              <div className="adm-crops" data-testid="crops">
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <div className="adm-crop" style={{ aspectRatio: "16 / 9" }}><img src={preview} alt="" style={{ objectPosition: pos }} /></div>
                  <figcaption>Landscape 16:9<span>headers, cards, sharing image</span></figcaption>
                </figure>
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <div className="adm-crop" style={{ aspectRatio: "4 / 5" }}><img src={preview} alt="" style={{ objectPosition: pos }} /></div>
                  <figcaption>Portrait 4:5<span>team portraits, tall cards</span></figcaption>
                </figure>
                <figure>
                  <div className="adm-sp adm-crop-sp">
                    <span className="adm-sp-light" aria-hidden="true" />
                    {/* The showroom never crops: the whole image is fitted inside the figure box and stands on its bottom centre, as on the site (the stylesheet places it; the focal point is not used). */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <span className="adm-sp-fig"><img className="adm-sp-img" src={preview} alt="" data-testid="crop-showroom" /></span>
                    <span className="adm-sp-pod" aria-hidden="true" />
                  </div>
                  <figcaption>Showroom<span>whole image, standing on the plinth</span></figcaption>
                </figure>
              </div>
              <p className="adm-help" style={{ marginTop: 8 }}>Showroom images (still or animated) are shown whole and always stand on the bottom centre of the plinth, so a still and its animation line up. The focal point is not used there: to make the object larger or move it up or down, use <b>Showroom size</b> and <b>Showroom height offset</b> on the technology.</p>
            </>
          ) : <p className="adm-hint">No preview available.</p>}
        </section>

        <section className="adm-card">
          <h2>Details</h2>
          <form className="adm-form" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
            <div className="adm-field" data-invalid={!!errors.alt}><label htmlFor="m-alt">{isDoc ? "Description" : "Alt text"}{!isDoc && <span className="req">*</span>}</label><textarea id="m-alt" value={f.alt} maxLength={300} onChange={(e) => set({ alt: e.target.value })} aria-invalid={!!errors.alt} />{errors.alt && <p className="adm-err">{errors.alt}</p>}{!isDoc && !f.alt.trim() && !errors.alt && <p className="adm-help" data-flag="warn">No alt text yet. Describe what the picture shows for people who cannot see it.</p>}</div>
            <div className="adm-field"><label htmlFor="m-title">Name (for finding it in the library)</label><input id="m-title" type="text" value={f.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} /></div>
            {!isDoc && <div className="adm-field"><label htmlFor="m-cap">Caption</label><input id="m-cap" type="text" value={f.caption} maxLength={400} onChange={(e) => set({ caption: e.target.value })} />{!f.caption.trim() && <p className="adm-help">No caption. That is fine: a caption is optional and shown only where a page has room for one.</p>}</div>}
            <div className="adm-grid-2">
              <div className="adm-field"><label htmlFor="m-credit">Credit</label><input id="m-credit" type="text" value={f.credit} maxLength={200} onChange={(e) => set({ credit: e.target.value })} /></div>
              <div className="adm-field"><label htmlFor="m-licence">Licence</label><input id="m-licence" type="text" value={f.licence} maxLength={200} onChange={(e) => set({ licence: e.target.value })} /></div>
            </div>
            <div className="adm-field" data-invalid={!!errors.sourceUrl}><label htmlFor="m-src">Source address</label><input id="m-src" type="url" value={f.sourceUrl} onChange={(e) => set({ sourceUrl: e.target.value })} aria-invalid={!!errors.sourceUrl} />{errors.sourceUrl && <p className="adm-err">{errors.sourceUrl}</p>}</div>
            <div className="adm-field" data-invalid={!!errors.status}><label htmlFor="m-status">Status</label><select id="m-status" value={f.status} onChange={(e) => set({ status: e.target.value })}>{["real", "stock", "concept", "preview-portrait", "fictional-portrait"].map((s) => <option key={s} value={s}>{s}</option>)}</select><p className="adm-help">Only mark an image <b>real</b> if it genuinely is. Concepts and previews are labelled on the public site.</p></div>
            {stock && <div className="adm-alert adm-alert-warn" role="status" data-testid="stock-review" data-evidence={stock.filenameOnly ? "filename" : "field"}><b>Check: possibly a stock picture marked as real</b> <span className="adm-badge" data-s="draft">{stock.basis}</span><br />{stock.summary} If it is stock, set the status to <b>stock</b> so the public site labels it &quot;Illustrative image&quot;; if it is your own photograph, leave it as it is. Nothing is changed automatically.</div>}
            <label className="adm-check"><input type="checkbox" checked={f.published} onChange={(e) => set({ published: e.target.checked })} /><span>Available to public pages<br /><span className="adm-help">Untick to keep this file off the public site without moving it. Pages that use it show their fallback instead.</span></span></label>
            {!f.published && media.published && usedLive && <p className="adm-alert adm-alert-warn" role="status">This {what} is on the live site now ({describeUses(uses.filter((u) => u.where !== "draft"))}). If you save with the box unticked it disappears from those pages straight away.</p>}
            <div className="adm-actions"><button className="adm-btn adm-btn-primary" type="submit" disabled={pending || !dirty}>Save changes</button><span className="adm-help" role="status">{dirty ? "Unsaved changes" : ""}</span></div>
            {msg && <p className={`adm-alert ${msg.ok ? "adm-alert-ok" : "adm-alert-error"}`} role="status">{msg.text}</p>}
          </form>
        </section>

        <section className="adm-card" aria-labelledby="rep-h">
          <h2 id="rep-h">Replace the file</h2>
          <p className="adm-hint" style={{ margin: "6px 0 12px" }}>Upload a new {isDoc ? "PDF" : "image"} in place of this one. Every record that uses it keeps working, because the library entry stays the same and only the file changes. The {isDoc ? "description and name are" : "alt text, caption and focal point are"} kept.{!isDoc && " Check the focal point afterwards if the new picture is framed differently."}</p>
          {records.length > 0 && <div className="adm-alert adm-alert-warn" role="status" data-testid="replace-warning">This {what} is used by {records.length} {records.length === 1 ? "record" : "records"}. Replacing it changes all of them at once{usedLive ? ", including the live site, as soon as the upload finishes" : ""}:<ul className="adm-uselist">{records.map((r) => <li key={r.itemId}>{r.title} <span className="adm-help">({r.typeLabel}, {WHERE_LABEL[r.where]})</span></li>)}</ul></div>}
          <div className="adm-field" style={{ marginTop: 12 }}><label htmlFor="m-replace">New file</label><input ref={fileInput} id="m-replace" type="file" accept={isDoc ? "application/pdf" : "image/jpeg,image/png,image/webp"} disabled={t.busy} onChange={(e) => { setNewFile(e.target.files?.[0] ?? null); t.reset(); }} />{newFile && <p className="adm-help">{newFile.name} · {formatBytes(newFile.size)}</p>}<p className="adm-help" data-testid="replace-limit">At most {formatBytes(replaceLimit)}.{limits.confirmed ? "" : ` ${limitCaveat(limits)}`}</p></div>
          {replaceTooLarge && <p className="adm-alert adm-alert-error" role="alert" data-testid="too-large">{replaceTooLarge} Nothing was uploaded.</p>}
          <div className="adm-actions"><button type="button" className="adm-btn" disabled={!newFile || t.busy} onClick={() => newFile && !replaceTooLarge && void t.start(newFile, { replace: media.id }, isDoc)}>{t.busy ? "Replacing..." : "Replace file"}</button></div>
          <TransferStatus state={t.state} onCancel={t.cancel} onRetry={t.retry} doneText={`Replaced. Every place that uses this ${what} now shows the new file.`} />
        </section>
      </div>

      <aside className="adm-sidepanel" aria-label="File information">
        <section className="adm-card">
          <h2>File</h2>
          <p style={{ margin: "10px 0 0", display: "flex", gap: 6, flexWrap: "wrap" }}><span className="adm-badge" data-k="kind">{KIND_LABEL[media.kind] ?? media.kind}</span><span className="adm-badge" data-s={isPrivate ? "archived" : "published"} data-k="visibility">{isPrivate ? "Private" : "Public"}</span>{!media.published && <span className="adm-badge" data-s="archived">hidden from pages</span>}</p>
          <dl className="adm-kv" style={{ marginTop: 10 }}>
            {media.width && <><dt>Dimensions</dt><dd>{media.width} × {media.height} px</dd></>}
            {media.bytes != null && <><dt>{isDoc ? "File size" : "Size on the site"}</dt><dd>{formatBytes(media.bytes)}</dd></>}
            {!isDoc && media.variants?.length ? <><dt>Versions</dt><dd>{media.variants.map((w) => `${w} px`).join(", ")}</dd></> : null}
            {media.mime && <><dt>Format</dt><dd>{media.mime === "image/webp" ? "WebP" : media.mime === "application/pdf" ? "PDF" : media.mime}</dd></>}
            {media.original_name && <><dt>Original name</dt><dd>{media.original_name}</dd></>}
            <dt>Uploaded</dt><dd>{day(media.created_at)}</dd>
            {media.updated_at && day(media.updated_at) !== day(media.created_at) && <><dt>Last changed</dt><dd>{day(media.updated_at)}</dd></>}
            {!isDoc && <><dt>Alt text</dt><dd data-flag={media.alt.trim() ? "ok" : "warn"}>{media.alt.trim() ? "Written" : "Missing"}</dd><dt>Caption</dt><dd>{(media.caption ?? "").trim() ? "Written" : "None (optional)"}</dd></>}
          </dl>
          {duplicates.length > 0 && <p className="adm-alert adm-alert-warn" style={{ marginTop: 12 }} role="status" data-testid="duplicate">Possible duplicate of {duplicates.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link href={`/admin/media/${d.id}`}>{d.title}</Link></span>)}. If they are the same file, keep one and use it everywhere.</p>}
        </section>

        <section className="adm-card" aria-labelledby="vis-h">
          <h2 id="vis-h">Visibility</h2>
          <p className="adm-hint" style={{ marginTop: 8 }}>{isPrivate ? <><b>Private.</b> Stored where only signed-in staff can open it. It has no public address, so public pages cannot show it.</> : <><b>Public.</b> Public pages can show it, and anyone who has its address can open it. The original upload always stays private.</>}</p>
          {isPrivate && records.length > 0 && <p className="adm-alert adm-alert-warn" style={{ marginTop: 10 }} role="status">{usedLive ? "Live pages use this file but visitors cannot see it while it is private." : "Records use this file. It will not appear on the public site while it is private."}</p>}
          {askPrivate ? (
            <div className="adm-alert adm-alert-warn" style={{ marginTop: 10 }} role="alertdialog" aria-label="Confirm making this file private">
              {liveRecords.length > 0 ? <>This {what} is on the live site. If you make it private it disappears from these pages straight away:<ul className="adm-uselist">{liveRecords.map((r) => <li key={r.itemId}>{r.title} <span className="adm-help">({r.typeLabel}: {r.fields.join(", ")})</span></li>)}</ul>Cards fall back to their next picture or the plain panel; a download link is removed.</> : <>Records that use this {what} will not show it on the public site while it is private.</>}
              <div className="adm-actions" style={{ marginTop: 10 }}><button type="button" className="adm-btn adm-btn-danger" disabled={pending} onClick={() => changeVisibility("private")}>Make private anyway</button><button type="button" className="adm-btn" onClick={() => setAskPrivate(false)}>Keep it public</button></div>
            </div>
          ) : (
            <div style={{ marginTop: 12 }}>{isPrivate
              ? <button type="button" className="adm-btn" disabled={pending} onClick={() => changeVisibility("public")}>Make public</button>
              : <button type="button" className="adm-btn" disabled={pending} onClick={() => (records.length > 0 ? setAskPrivate(true) : changeVisibility("private"))}>Make private</button>}</div>
          )}
        </section>

        <section className="adm-card" aria-labelledby="use-h">
          <h2 id="use-h">Where it is used</h2>
          {!usageKnown && <p className="adm-alert adm-alert-info" style={{ marginTop: 8 }} role="status">The content records could not all be read just now, so this list may be incomplete.</p>}
          {records.length === 0 ? <p className="adm-hint" style={{ marginTop: 8 }}>{usageKnown ? "Not used by any content." : "No uses found in the records that could be read."}</p> : (
            <ul className="adm-uselist" data-testid="usage" style={{ marginTop: 10 }}>
              {records.map((r) => <li key={r.itemId}><Link href={`/admin/content/${r.type}/${r.itemId}`}>{r.title}</Link> <span className="adm-badge" data-s={r.where === "draft" ? "draft" : "published"}>{WHERE_LABEL[r.where]}</span><br /><span className="adm-help">{r.typeLabel} · {r.fields.join(", ")}</span></li>)}
            </ul>
          )}
          <div style={{ marginTop: 14 }}>
            <button type="button" className="adm-btn adm-btn-danger" onClick={remove} disabled={pending || records.length > 0}>Delete media</button>
            {records.length > 0 && <p className="adm-help" style={{ marginTop: 6 }} data-testid="delete-blocked">This file cannot be deleted while it is used. Remove it from {describeUses(uses)} first.{usedLive ? " A live record must be published again after you remove it." : ""}</p>}
          </div>
          {side && <p className={`adm-alert ${side.ok ? "adm-alert-ok" : "adm-alert-error"}`} style={{ marginTop: 12 }} role="status">{side.text}</p>}
        </section>
      </aside>
    </div>
  );
}
