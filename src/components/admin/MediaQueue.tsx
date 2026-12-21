"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { checkDuplicate } from "@/app/(admin)/admin/actions/media";
import { formatBytes, LEGACY_LIMITS, tooLargeMessage, uploadLimit, type BucketLimits } from "@/lib/upload";
import { initialQueue, isReady, nextToUpload, queueReducer, summary, MAX_QUEUE, type QFields, type QItem } from "@/lib/cms/media-queue";
import { fileHash, TransferStatus, useMediaTransfer, type TransferResult } from "./MediaTransfer";

const STATUS_OPTIONS = ["real", "stock", "concept", "preview-portrait", "fictional-portrait"];
const LABEL: Record<QItem["status"], string> = { awaiting: "Needs a description", ready: "Ready", uploading: "Uploading", uploaded: "Uploaded", failed: "Failed" };

/** Several files at once: each row keeps its own description, rights, visibility and source. Files are sent one at a time; a failure never stops the others. */
export function MediaQueue({ files, limits = LEGACY_LIMITS, onClose }: { files: File[]; limits?: BucketLimits; onClose: () => void }) {
  const router = useRouter();
  const [q, dispatch] = useReducer(queueReducer, initialQueue);
  const byKey = useRef(new Map<string, File>());
  const current = useRef<string | null>(null);
  const [requested, setRequested] = useState(false);
  const running = requested && (q.items.some((i) => i.status === "ready" || i.status === "uploading"));
  const [shared, setShared] = useState<Partial<QFields>>({ status: "real", visibility: "public" });
  const onDone = useCallback((r: TransferResult) => { const k = current.current; current.current = null; if (k) dispatch({ type: "uploaded", key: k, mediaId: r.id }); }, []);
  const t = useMediaTransfer(onDone, limits);

  // Add the chosen files once.
  const added = useRef(false);
  useEffect(() => {
    if (added.current) return; added.current = true;
    const rows = files.slice(0, MAX_QUEUE).map((f, n) => {
      const key = `${Date.now().toString(36)}-${n}`; byKey.current.set(key, f);
      const doc = f.type === "application/pdf";
      return { key, name: f.name, size: f.size, mime: f.type, tooLarge: f.size > uploadLimit(doc, limits) ? tooLargeMessage(f.size, doc, limits) : undefined };
    });
    dispatch({ type: "add", files: rows, defaults: { status: "real", visibility: "public" } });
    // Duplicate check by fingerprint, one file at a time: a warning only, never a block.
    const seenHash = new Map<string, string>();
    void (async () => { for (const r of rows) { const f = byKey.current.get(r.key)!; try { const h = await fileHash(f); if (h) { const first = seenHash.get(h); if (first) dispatch({ type: "same", key: r.key, other: first }); else seenHash.set(h, r.key); } const res = h ? await checkDuplicate(h) : null; if (res?.matches.length) dispatch({ type: "dups", key: r.key, matches: res.matches }); } catch { /* a failed check is not a reason to block */ } } })();
  }, [files, limits]);

  // The driver: one transfer at a time, in list order.
  useEffect(() => {
    if (!running || t.busy || current.current) return;
    const next = nextToUpload(q);
    if (!next) return;
    const file = byKey.current.get(next.key); if (!file) { dispatch({ type: "failed", key: next.key, error: "The file is no longer available. Remove it and choose it again." }); return; }
    current.current = next.key; dispatch({ type: "start", key: next.key });
    const fields: Record<string, string> = { kind: next.fields.kind, status: next.fields.status, visibility: next.fields.visibility, alt: next.fields.alt, credit: next.fields.credit, licence: next.fields.licence, source_url: next.fields.source_url, caption: next.fields.caption };
    void t.start(file, fields, next.fields.kind === "document");
  }, [running, t, q, router]);
  useEffect(() => {
    if ((t.state.phase === "error" || t.state.phase === "cancelled") && current.current) {
      const k = current.current; current.current = null;
      dispatch({ type: "failed", key: k, error: t.state.phase === "cancelled" ? "Cancelled. Nothing was saved." : (t.state.error ?? "The upload failed. Nothing was saved.") });
      t.reset();
    }
  }, [t, t.state.phase, t.state.error]);

  const wasRunning = useRef(false);
  useEffect(() => { if (wasRunning.current && !running) router.refresh(); wasRunning.current = running; }, [running, router]);
  const s = summary(q);
  const finished = s.total > 0 && !running && s.uploading === 0 && s.ready === 0 && s.awaiting === 0;
  return (
    <section className="adm-card" aria-labelledby="mq-h" data-media-queue>
      <h2 id="mq-h">Upload queue ({s.total} file{s.total === 1 ? "" : "s"})</h2>
      <p className="adm-help">Each file has its own description, rights and visibility. Nothing is sent until you press Upload. Files go one at a time; if one fails, the others continue and you can retry it alone.</p>
      <fieldset className="adm-field" style={{ border: 0, padding: 0 }}>
        <legend>Same for every file that has not started (not the description)</legend>
        <div className="adm-grid-2">
          <label>Status <select data-q-shared-status value={shared.status} onChange={(e) => setShared({ ...shared, status: e.target.value })}>{STATUS_OPTIONS.map((o) => <option key={o}>{o}</option>)}</select></label>
          <label>Visibility <select data-q-shared-visibility value={shared.visibility} onChange={(e) => setShared({ ...shared, visibility: e.target.value as "public" | "private" })}><option value="public">Public</option><option value="private">Private (staff only)</option></select></label>
          <label>Credit <input data-q-shared-credit type="text" maxLength={200} value={shared.credit ?? ""} onChange={(e) => setShared({ ...shared, credit: e.target.value })} /></label>
          <label>Licence <input data-q-shared-licence type="text" maxLength={200} value={shared.licence ?? ""} onChange={(e) => setShared({ ...shared, licence: e.target.value })} /></label>
        </div>
        <button type="button" className="adm-btn adm-btn-sm" data-q-apply-all disabled={running} onClick={() => dispatch({ type: "applyAll", patch: shared })}>Apply to all waiting files</button>
      </fieldset>
      <ol className="mq-list" style={{ listStyle: "none", padding: 0 }}>
        {q.items.map((i, n) => {
          const locked = i.status === "uploading" || i.status === "uploaded";
          const edit = (patch: Partial<QFields>) => dispatch({ type: "edit", key: i.key, patch });
          const doc = i.fields.kind === "document";
          return (
            <li key={i.key} className="adm-card" data-q-item={i.status} data-q-name={i.name} style={{ marginBottom: 10 }}>
              <p><b>{n + 1}. {i.name}</b> · {formatBytes(i.size)} · <span data-q-status>{LABEL[i.status]}</span>{i.mediaId && <> · <Link href={`/admin/media/${i.mediaId}`} target="_blank">Open</Link></>}</p>
              {i.tooLarge && <p className="adm-alert adm-alert-error" role="alert">{i.tooLarge} Remove it and export a smaller file.</p>}
              {i.sameBatchAs && <p className="adm-alert adm-alert-warn" role="status" data-q-same>This looks like another file in this queue. Remove one of them if it is a repeat.</p>}
              {i.dups.length > 0 && <p className="adm-alert adm-alert-warn" role="status" data-q-dup>Already in the library: {i.dups.map((d, k) => <span key={d.id}>{k > 0 && ", "}<Link href={`/admin/media/${d.id}`} target="_blank">{d.title}</Link></span>)}. Upload this copy only if you mean to.</p>}
              {i.error && <p className="adm-alert adm-alert-error" role="alert" data-q-error>{i.error}</p>}
              {!locked && <div className="adm-grid-2">
                <label>What is it? <select value={i.fields.kind} onChange={(e) => edit({ kind: e.target.value as QFields["kind"] })}><option value="scene">Image: scene, project or environment</option><option value="portrait">Image: portrait of a person</option><option value="logo">Image: logo</option><option value="document">Document (PDF)</option></select></label>
                <label>{doc ? "Description" : "Alt text (required)"} <input data-q-alt type="text" maxLength={300} value={i.fields.alt} onChange={(e) => edit({ alt: e.target.value })} aria-invalid={!doc && !i.fields.alt.trim()} /></label>
                <label>Status <select value={i.fields.status} onChange={(e) => edit({ status: e.target.value })}>{STATUS_OPTIONS.map((o) => <option key={o}>{o}</option>)}</select></label>
                <label>Visibility <select value={i.fields.visibility} onChange={(e) => edit({ visibility: e.target.value as "public" | "private" })}><option value="public">Public</option><option value="private">Private (staff only)</option></select></label>
                {!doc && <><label>Credit <input type="text" maxLength={200} value={i.fields.credit} onChange={(e) => edit({ credit: e.target.value })} /></label>
                  <label>Licence <input type="text" maxLength={200} value={i.fields.licence} onChange={(e) => edit({ licence: e.target.value })} /></label>
                  <label>Source address <input type="url" maxLength={500} value={i.fields.source_url} onChange={(e) => edit({ source_url: e.target.value })} /></label>
                  <label>Caption <input type="text" maxLength={400} value={i.fields.caption} onChange={(e) => edit({ caption: e.target.value })} /></label></>}
              </div>}
              <div className="adm-actions">
                {i.status === "failed" && <button type="button" className="adm-btn adm-btn-sm" data-q-retry disabled={running} onClick={() => { setRequested(false); dispatch({ type: "retry", key: i.key }); }}>Retry this file</button>}
                {i.status !== "uploading" && i.status !== "uploaded" && <button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" data-q-remove onClick={() => { byKey.current.delete(i.key); dispatch({ type: "remove", key: i.key }); }}>Remove</button>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="adm-actions">
        <button type="button" className="adm-btn adm-btn-primary" data-q-start disabled={running || s.ready === 0} onClick={() => setRequested(true)}>{running ? "Uploading..." : `Upload ${s.ready} ready file${s.ready === 1 ? "" : "s"}`}</button>
        {running && <button type="button" className="adm-btn" onClick={() => { t.cancel(); setRequested(false); }}>Stop</button>}
        {!running && <button type="button" className="adm-btn adm-btn-ghost" data-q-close onClick={() => { if (s.ready + s.awaiting + s.failed === 0 || window.confirm("Leave the queue? Files that were not uploaded will be dropped.")) onClose(); }}>Close queue</button>}
      </div>
      {s.awaiting > 0 && !running && <p className="adm-help" data-q-waiting>{s.awaiting} file{s.awaiting === 1 ? " needs" : "s need"} a description (or is too large) before it can be uploaded.</p>}
      <TransferStatus state={t.state} onCancel={t.cancel} onRetry={t.retry} />
      <p role="status" data-q-summary>{s.uploaded} uploaded · {s.failed} failed · {s.ready + s.awaiting} not sent yet{finished ? (s.failed ? ". Retry the failed files or close the queue." : ". All files uploaded.") : ""}</p>
    </section>
  );
}

export { isReady };
