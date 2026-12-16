// File validation shared by the media library and enquiry attachments. Pure and self-contained (runs under `node --test`).
// We never trust the browser's Content-Type or the file extension: the type is decided from the file's own signature.

export type SniffedType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export function sniffType(buf: Uint8Array): SniffedType | null {
  const b = buf;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  return null;
}

export const EXTENSION: Record<SniffedType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/** Display-only name: strips paths and control characters, keeps it short. Storage paths never use this. */
export function safeDisplayName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  return cleaned || "file";
}

/** True for names that are clearly not an allowed upload, regardless of content (defence in depth, shown as a clear message). */
export function hasBlockedExtension(name: string): boolean {
  return /\.(exe|dll|bat|cmd|com|msi|scr|js|mjs|cjs|jar|vbs|ps1|sh|php|py|rb|html?|svg|svgz|xml|swf|lnk|apk|dmg|iso)$/i.test(name.trim());
}

export function formatBytes(n: number): string {
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}

// ---- Upload size limits, in one place (shared by the browser and the server).
// What a file passes through, end to end:
//   up to SMALL_UPLOAD_BYTES   browser -> the app's own route (the hosting platform caps a request body at about 4.5 MB) -> storage
//   larger                     browser -> PRIVATE storage directly (the bucket's own limit applies) -> the app downloads it from storage
//                              (no request-body cap on that leg) -> checked and re-encoded in memory (MAX_IMAGE_PIXELS bounds the memory)
// The limit that is shown and enforced is the SMALLEST of these: min(app ceiling, what the buckets accept right now).
/** Files up to this size travel through the app itself. Hosting platforms cap a request body (about 4.5 MB on Vercel). */
export const SMALL_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Larger files go from the browser straight to private storage and are processed there. These are the ceilings the app accepts. */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
/** Decoded size the image processor accepts (width x height; for an animation, every frame counts). Bounds memory while re-encoding. */
export const MAX_IMAGE_PIXELS = 40_000_000;
/** What the storage buckets accept until the media_phase2 migration raises them (private and documents: 15 MB). */
export const LEGACY_BUCKET_BYTES = 15 * 1024 * 1024;

export interface BucketLimits {
  private: number; documents: number;
  /** true: the database reported these numbers just now. false: it could not be asked (function missing, or the call failed), so the known earlier limit is assumed. */
  confirmed: boolean;
  /** true: the buckets accept more than the earlier 15 MB. */
  raised: boolean;
}
/** Used whenever the real limits cannot be read. Never more than is known to be accepted. */
export const LEGACY_LIMITS: BucketLimits = { private: LEGACY_BUCKET_BYTES, documents: LEGACY_BUCKET_BYTES, confirmed: false, raised: false };

/**
 * Read the answer of the database function `cms_media_limits()` (a `{ data, error }` pair). Anything other than two usable numbers
 * (function not there yet, an error, an unexpected shape) gives the earlier limits marked as NOT confirmed: the app never assumes
 * the larger limit.
 */
export function limitsFromRpc(res: { data?: unknown; error?: unknown } | null | undefined): BucketLimits {
  if (!res || res.error || !res.data || typeof res.data !== "object") return LEGACY_LIMITS;
  const d = res.data as { private?: unknown; documents?: unknown };
  const usable = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
  if (!usable(d.private) || !usable(d.documents)) return LEGACY_LIMITS;
  return { private: Math.floor(d.private), documents: Math.floor(d.documents), confirmed: true, raised: d.private > LEGACY_BUCKET_BYTES };
}

/** The largest file of one kind that can be stored right now: the app's ceiling, cut down to what the buckets accept. */
export function uploadLimit(isDocument: boolean, limits: BucketLimits = LEGACY_LIMITS): number {
  return isDocument ? Math.min(MAX_PDF_BYTES, limits.private, limits.documents) : Math.min(MAX_IMAGE_BYTES, limits.private);
}

/** One plain sentence for the case where the limit is assumed, not read. Empty when the limit was confirmed. */
export function limitCaveat(limits: BucketLimits = LEGACY_LIMITS): string {
  return limits.confirmed ? "" : `The storage limit could not be confirmed just now, so the earlier limit of ${formatBytes(LEGACY_BUCKET_BYTES)} is applied. Larger files (up to ${formatBytes(MAX_IMAGE_BYTES)}) are accepted once the pending database update (media_phase2) is applied and the limit can be read.`;
}

/** A plain message for a file that is too large, stating the limit that really applies and why. */
export function tooLargeMessage(size: number, isDocument: boolean, limits: BucketLimits = LEGACY_LIMITS): string {
  const limit = uploadLimit(isDocument, limits), ceiling = isDocument ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  const base = `That file is ${formatBytes(size)}. The limit for ${isDocument ? "PDF documents" : "images"} is ${formatBytes(limit)}.`;
  const advice = isDocument ? "Export a smaller PDF." : "Export a smaller version (about 2400 px wide is plenty).";
  if (!limits.confirmed) return `${base} ${limitCaveat(limits)} ${advice}`;
  if (limit < ceiling) return `${base} That is what storage accepts at present. ${advice}`;
  return `${base} ${advice}`;
}

/**
 * Why storage refused a direct upload, in plain words, and whether sending the SAME file again can work.
 * Storage answers "too large" either as HTTP 413 or as HTTP 400 with `statusCode: "413"` in the body, depending on its version.
 */
export function storageRefusal(status: number, body: Record<string, unknown> | null | undefined, limit?: number): { message: string; canRetry: boolean } {
  const said = `${String(body?.statusCode ?? "")} ${String(body?.error ?? "")} ${String(body?.message ?? "")}`;
  if (status === 413 || /\b413\b|maximum allowed size|too large/i.test(said)) return { message: `Storage refused the file because it is too large${typeof limit === "number" ? ` (the limit is ${formatBytes(limit)})` : ""}. Nothing was saved. Choose a smaller file.`, canRetry: false };
  if (status === 415 || /mime type|not supported/i.test(said)) return { message: "Storage refused this type of file. Nothing was saved.", canRetry: false };
  if (status === 401 || status === 403 || /\b40[13]\b|signature|expired/i.test(said)) return { message: "Storage refused the upload: the upload address has expired or you no longer have permission. Nothing was saved. Try again.", canRetry: true };
  return { message: `Storage did not accept the file (error ${status}). Nothing was saved. Try again in a moment.`, canRetry: true };
}

/** Where a direct upload waits in the private bucket until the server has checked and processed it. */
export const INCOMING_PATH = /^incoming\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
