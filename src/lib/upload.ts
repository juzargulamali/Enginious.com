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
/** Files up to this size travel through the app itself. Hosting platforms cap a request body (about 4.5 MB on Vercel). */
export const SMALL_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Larger files go from the browser straight to private storage and are processed there. These are the ceilings the app accepts. */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
/** What the storage buckets accept until the media_phase2 migration raises them (private and documents: 15 MB). */
export const LEGACY_BUCKET_BYTES = 15 * 1024 * 1024;

export interface BucketLimits { private: number; documents: number; /** false: the database has not been updated yet, the older limits apply. */ raised: boolean }
export const LEGACY_LIMITS: BucketLimits = { private: LEGACY_BUCKET_BYTES, documents: LEGACY_BUCKET_BYTES, raised: false };

/** The largest file of one kind that can be stored right now: the app's ceiling, cut down to what the buckets accept. */
export function uploadLimit(isDocument: boolean, limits: BucketLimits = LEGACY_LIMITS): number {
  return isDocument ? Math.min(MAX_PDF_BYTES, limits.private, limits.documents) : Math.min(MAX_IMAGE_BYTES, limits.private);
}

/** A plain message for a file that is too large, saying which limit applies and why. */
export function tooLargeMessage(size: number, isDocument: boolean, limits: BucketLimits = LEGACY_LIMITS): string {
  const limit = uploadLimit(isDocument, limits), ceiling = isDocument ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  const base = `That file is ${formatBytes(size)}. The limit for ${isDocument ? "PDF documents" : "images"} is ${formatBytes(limit)}.`;
  if (limit < ceiling && size <= ceiling) return `${base} Storage accepts files up to ${formatBytes(limit)} for now; this rises to ${formatBytes(ceiling)} once the pending database update (media_phase2) is applied.`;
  return `${base}${isDocument ? " Export a smaller PDF." : " Export a smaller version (about 2400 px wide is plenty)."}`;
}

/** Where a direct upload waits in the private bucket until the server has checked and processed it. */
export const INCOMING_PATH = /^incoming\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
