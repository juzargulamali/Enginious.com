"use client";

import { useCallback, useRef, useState } from "react";
import { formatBytes, hasBlockedExtension, LEGACY_LIMITS, MAX_IMAGE_BYTES, SMALL_UPLOAD_BYTES, sniffType, storageRefusal, tooLargeMessage, uploadLimit, type BucketLimits, type SniffedType } from "@/lib/upload";

// One upload, from the browser's side: check the file, send it with progress, let the editor cancel or try again, and explain
// failures in plain words. Small files go through the app; larger ones go straight to private storage (a one-time address from
// /api/admin/media/sign) and are then processed by /api/admin/media/ingest. Used by the uploader and by "Replace file".

export interface TransferResult { id: string; replaced: boolean; duplicates: { id: string; title: string }[] }
export interface TransferState {
  phase: "idle" | "checking" | "uploading" | "processing" | "done" | "error" | "cancelled";
  sent: number; total: number;
  error?: string;
  /** false: trying the same file again cannot work (wrong type, too large); choose another file instead. */
  canRetry?: boolean;
}
const IDLE: TransferState = { phase: "idle", sent: 0, total: 0 };

class Refusal extends Error { canRetry: boolean; constructor(message: string, canRetry: boolean) { super(message); this.canRetry = canRetry; } }
class Aborted extends Error {}

/** The file's real type, from its first bytes (never from its name or what the browser claims). */
export async function fileSignature(file: Blob): Promise<SniffedType | null> {
  try { return sniffType(new Uint8Array(await file.slice(0, 16).arrayBuffer())); } catch { return null; }
}
/** sha-256 of the file, to ask "was this uploaded before?" without sending it. null where the browser cannot compute it. */
export async function fileHash(file: Blob): Promise<string | null> {
  try {
    if (!globalThis.crypto?.subtle || file.size > MAX_IMAGE_BYTES) return null;
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

/**
 * Check a chosen file before anything is sent. Returns a message when it cannot be uploaded as it is.
 * `limits` is what the whole route to storage accepts right now (read by the page on the server); without it the known earlier
 * limit applies, never the app's larger ceiling.
 */
export async function precheck(file: File, wantDocument: boolean, limits: BucketLimits = LEGACY_LIMITS): Promise<{ type: SniffedType } | { error: string }> {
  if (file.size === 0) return { error: "That file is empty." };
  const type = await fileSignature(file);
  if (hasBlockedExtension(file.name) || !type) return { error: "This file type is not allowed. Only JPEG, PNG and WebP images and PDF documents are accepted (checked by the file's content, not its name). SVG and other formats are refused." };
  if (wantDocument && type !== "application/pdf") return { error: "This is an image, not a PDF. Choose a PDF, or change \"What is it?\" to an image." };
  if (!wantDocument && type === "application/pdf") return { error: "This is a PDF, not an image. Choose a JPEG, PNG or WebP image, or change \"What is it?\" to Document." };
  if (file.size > uploadLimit(wantDocument, limits)) return { error: tooLargeMessage(file.size, wantDocument, limits) };
  return { type };
}

type Reply = { status: number; body: Record<string, unknown> };
function send(hold: { xhr: XMLHttpRequest | null }, method: string, url: string, body: XMLHttpRequestBodyInit, headers: Record<string, string>, onProgress?: (sent: number) => void, timeoutMs = 0, onSent?: () => void): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest(); hold.xhr = xhr;
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.timeout = timeoutMs;
    if (onProgress) xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
    if (onSent) xhr.upload.onload = () => onSent(); // every byte has left the browser: from here the server is working and cancelling can no longer stop it
    xhr.onload = () => { let j: unknown = null; try { j = JSON.parse(xhr.responseText); } catch { /* not JSON */ } resolve({ status: xhr.status, body: j && typeof j === "object" ? (j as Record<string, unknown>) : {} }); };
    xhr.onerror = () => reject(new Refusal("The connection dropped before the upload finished. Nothing was saved. Check your connection and try again.", true));
    xhr.ontimeout = () => reject(new Refusal("The server took too long to answer, so it is not known whether the file was saved. Look in the media library before you try again; if it keeps happening, export a smaller file.", true));
    xhr.onabort = () => reject(new Aborted());
    xhr.send(body);
  });
}
/** A refusal from our own routes: use the server's sentence when it sent one. */
function refusal(r: Reply, fallback: string): Refusal {
  const said = typeof r.body.error === "string" ? r.body.error : "";
  if (r.status === 401) return new Refusal(said || "Your session has expired. Sign in again in another tab, then press Try again.", true);
  if (r.status === 413 && !said) return new Refusal("The file is too large for the server to accept. Nothing was saved.", false);
  if (r.status === 504 || r.status === 408) return new Refusal("The server ran out of time while processing the file, so it is not known whether it was saved. Look in the media library before you try again; if it keeps happening, export a smaller file.", true);
  return new Refusal(said || fallback, r.status >= 500 || r.status === 409 || r.status === 0);
}

export function useMediaTransfer(onDone: (r: TransferResult) => void, limits: BucketLimits = LEGACY_LIMITS) {
  const [state, setState] = useState<TransferState>(IDLE);
  const hold = useRef<{ xhr: XMLHttpRequest | null }>({ xhr: null });
  const incoming = useRef<string | null>(null);
  const last = useRef<{ file: File; fields: Record<string, string> } | null>(null);
  const discard = () => { const p = incoming.current; incoming.current = null; if (p) void fetch(`/api/admin/media/sign?path=${encodeURIComponent(p)}`, { method: "DELETE", keepalive: true }).catch(() => null); };

  /** `fields`: the form values of a new asset, or `{ replace: id }` to replace an existing one. `kind: "document"` decides which type is expected. */
  const start = useCallback(async (file: File, fields: Record<string, string>, wantDocument: boolean) => {
    last.current = { file, fields: { ...fields, __doc: wantDocument ? "1" : "" } };
    setState({ phase: "checking", sent: 0, total: file.size });
    try {
      const pre = await precheck(file, wantDocument, limits);
      if ("error" in pre) throw new Refusal(pre.error, false);
      let reply: Reply;
      if (file.size <= SMALL_UPLOAD_BYTES) {
        const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); fd.set("file", file);
        setState({ phase: "uploading", sent: 0, total: file.size });
        reply = await send(hold.current, "POST", "/api/admin/media", fd, {}, (sent) => setState((s) => (s.phase === "uploading" ? { ...s, sent: Math.min(sent, file.size) } : s)), 120_000, () => setState((s) => (s.phase === "uploading" ? { ...s, phase: "processing", sent: file.size } : s)));
      } else {
        const sign = await send(hold.current, "POST", "/api/admin/media/sign", JSON.stringify({ size: file.size, document: wantDocument }), { "Content-Type": "application/json" }, undefined, 30_000);
        if (sign.status !== 200 || typeof sign.body.url !== "string" || typeof sign.body.path !== "string") throw refusal(sign, "The upload could not be started. Please try again.");
        incoming.current = sign.body.path;
        setState({ phase: "uploading", sent: 0, total: file.size });
        // The one-time token in the address is the permission. The public anon key only identifies the project to the storage gateway (it is not a secret).
        const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        const put = await send(hold.current, "PUT", sign.body.url, file, { "Content-Type": pre.type, "x-upsert": "false", ...(anon ? { apikey: anon } : {}) }, (sent) => setState((s) => (s.phase === "uploading" ? { ...s, sent: Math.min(sent, file.size) } : s)));
        if (put.status < 200 || put.status >= 300) {
          // Nothing reached the library: the waiting file (if any) is thrown away below, and no row was written.
          const why = storageRefusal(put.status, put.body, typeof sign.body.limit === "number" ? sign.body.limit : uploadLimit(wantDocument, limits));
          throw new Refusal(why.message, why.canRetry);
        }
        setState({ phase: "processing", sent: file.size, total: file.size });
        reply = await send(hold.current, "POST", "/api/admin/media/ingest", JSON.stringify({ ...fields, path: sign.body.path, name: file.name }), { "Content-Type": "application/json" }, undefined, 120_000);
        // The server removes the waiting file whatever the outcome. If its answer is not a success (or never arrived), the catch
        // below asks for the removal once more, so a request that never reached the server leaves nothing waiting in storage.
      }
      if ((reply.status !== 200 && reply.status !== 201) || typeof reply.body.id !== "string") throw refusal(reply, reply.status === 413 ? "That file is too large. Nothing was saved." : "The upload failed. Nothing was saved. Please try again.");
      incoming.current = null;
      setState({ phase: "done", sent: file.size, total: file.size });
      onDone({ id: reply.body.id, replaced: reply.body.replaced === true, duplicates: Array.isArray(reply.body.duplicates) ? (reply.body.duplicates as TransferResult["duplicates"]) : [] });
    } catch (e) {
      discard();
      if (e instanceof Aborted) setState({ phase: "cancelled", sent: 0, total: file.size });
      else setState((s) => ({ phase: "error", sent: s.sent, total: file.size, error: e instanceof Refusal ? e.message : "Something unexpected went wrong in the browser. Nothing was saved. Please try again.", canRetry: e instanceof Refusal ? e.canRetry : true }));
    } finally { hold.current.xhr = null; }
  }, [onDone, limits]);

  const cancel = useCallback(() => { hold.current.xhr?.abort(); }, []);
  const retry = useCallback(() => { const l = last.current; if (l) { const { __doc, ...fields } = l.fields; void start(l.file, fields, __doc === "1"); } }, [start]);
  const reset = useCallback(() => setState(IDLE), []);
  const busy = state.phase === "checking" || state.phase === "uploading" || state.phase === "processing";
  return { state, busy, start, cancel, retry, reset };
}

/** Progress bar, cancel, retry and the failure message for one transfer. Renders nothing while idle. */
export function TransferStatus({ state, onCancel, onRetry, doneText = "Uploaded." }: { state: TransferState; onCancel: () => void; onRetry: () => void; doneText?: string }) {
  if (state.phase === "idle") return <div aria-live="polite" />;
  const pct = state.total ? Math.round((state.sent / state.total) * 100) : 0;
  const working = state.phase === "checking" || state.phase === "uploading" || state.phase === "processing";
  return (
    <div className="adm-xfer" aria-live="polite">
      {working && (
        <>
          <div className="adm-xfer-row">
            <span role="status">{state.phase === "checking" ? "Checking the file..." : state.phase === "uploading" ? `Uploading: ${pct}% (${formatBytes(state.sent)} of ${formatBytes(state.total)})` : "Uploaded. Checking and optimising the file..."}</span>
            {state.phase === "uploading" && <button type="button" className="adm-btn adm-btn-sm" onClick={onCancel}>Cancel upload</button>}
          </div>
          <progress className="adm-progress" max={100} value={state.phase === "processing" ? undefined : pct} aria-label="Upload progress" />
        </>
      )}
      {state.phase === "done" && <p className="adm-alert adm-alert-ok" role="status">{doneText}</p>}
      {state.phase === "cancelled" && <div className="adm-xfer-row"><p className="adm-alert adm-alert-info" role="status">Upload cancelled. Nothing was saved.</p><button type="button" className="adm-btn adm-btn-sm" onClick={onRetry}>Upload again</button></div>}
      {state.phase === "error" && <div className="adm-xfer-row"><p className="adm-alert adm-alert-error" role="alert">{state.error}</p>{state.canRetry && <button type="button" className="adm-btn adm-btn-sm" onClick={onRetry}>Try again</button>}</div>}
    </div>
  );
}
