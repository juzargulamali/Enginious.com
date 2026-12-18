import "server-only";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import { assertStaff, AuthError } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { checkPdf, contentHash, MIN_EDGE_LOGO, processImage, UploadError } from "@/lib/cms/media-process";
import { safeDisplayName, sniffType } from "@/lib/upload";
import { slugify } from "@/lib/cms/schema";

// Shared by the three upload routes (small file through the app, signed direct upload, ingest of a direct upload).
// Everything here runs as the signed-in staff user: storage policies and row level security decide, never a service key.

export type Sb = NonNullable<Awaited<ReturnType<typeof supabaseUser>>>;
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
/** A refusal with a message that is safe and useful to show the editor. */
export class StoreError extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status; } }

export const STATUSES = ["real", "stock", "preview-portrait", "concept", "fictional-portrait"];
export const KINDS = ["scene", "portrait", "logo", "document"];
export const MEDIA_ID = /^[a-z0-9-]{1,80}$/;

/** Same-origin and staff check for every upload route. Returns the refusal, or the database client to use. */
export async function guard(request: Request): Promise<{ sb: Sb } | { refuse: NextResponse }> {
  const origin = request.headers.get("origin"), host = request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return { refuse: json({ error: "Forbidden." }, 403) };
  try { await assertStaff(); } catch (e) { const forbidden = e instanceof AuthError && e.kind === "forbidden"; return { refuse: json({ error: forbidden ? "You do not have permission to upload media." : "Your session has expired. Sign in again." }, forbidden ? 403 : 401) }; }
  const sb = await supabaseUser();
  if (!sb) return { refuse: json({ error: "The CMS is not connected to its database." }, 503) };
  return { sb };
}

/** Turn any failure into a response. Unknown errors are logged without file names or user data. */
export function failure(e: unknown): NextResponse {
  if (e instanceof StoreError) return json({ error: e.message }, e.status);
  if (e instanceof UploadError) return json({ error: e.message }, 400);
  console.error("media upload failed:", e instanceof Error ? `${e.name}: ${e.message}` : "unknown");
  return json({ error: "The upload failed on the server. Nothing was saved. Please try again." }, 500);
}

export interface NewFields { kind: string; status: string; alt: string; visibility: "public" | "private"; title: string; caption: string; credit: string; sourceUrl: string; licence: string; published: boolean; focalX: number; focalY: number }
/** Read and validate the descriptive fields of a NEW asset from a form or a JSON body. */
export function readFields(get: (key: string) => unknown): NewFields {
  const field = (k: string, max: number) => String(get(k) ?? "").trim().slice(0, max);
  const f: NewFields = { kind: field("kind", 20), status: field("status", 30), alt: field("alt", 300), visibility: field("visibility", 10) === "private" ? "private" : "public", title: field("title", 200), caption: field("caption", 400), credit: field("credit", 200), sourceUrl: field("source_url", 500), licence: field("licence", 200), published: field("published", 5) !== "false",
    focalX: Math.min(1, Math.max(0, Number(get("focal_x") ?? 0.5) || 0.5)), focalY: Math.min(1, Math.max(0, Number(get("focal_y") ?? 0.5) || 0.5)) };
  if (!KINDS.includes(f.kind)) throw new StoreError("Choose what kind of media this is.");
  if (!STATUSES.includes(f.status)) throw new StoreError("Choose a status (real, stock, concept ...).");
  if (f.kind !== "document" && !f.alt) throw new StoreError("Add alt text describing the image.");
  if (f.sourceUrl && !/^https?:\/\/[^\s]+$/.test(f.sourceUrl)) throw new StoreError("The source must be a web address starting with http:// or https://.");
  return f;
}

/** The content_hash column arrives with the media_phase2 migration. Until then every query that names it must fall back. */
export const missingColumn = (e: { code?: string; message?: string } | null | undefined) => !!e && (e.code === "42703" || e.code === "PGRST204" || /content_hash/.test(e.message ?? ""));

export { mediaLimits } from "@/lib/cms/media-limits";

export interface Duplicate { id: string; title: string }
/**
 * Other assets that are probably the same file: the same fingerprint when the database stores one, otherwise the same
 * processed size and dimensions (processing is deterministic, so the same upload produces the same bytes).
 */
export async function findDuplicates(sb: Sb, x: { hash?: string | null; bytes?: number | null; width?: number | null; height?: number | null; document?: boolean; exclude?: string }): Promise<Duplicate[]> {
  const out = new Map<string, Duplicate>();
  const take = (rows: unknown) => { for (const r of (rows ?? []) as { id: string; title: string | null; alt: string }[]) if (r.id !== x.exclude) out.set(r.id, { id: r.id, title: r.title || r.alt || r.id }); };
  if (x.hash) { const r = await sb.from("media_assets").select("id,title,alt").eq("content_hash", x.hash).limit(6); if (!r.error) take(r.data); }
  if (x.bytes) {
    let q = sb.from("media_assets").select("id,title,alt").eq("bytes", x.bytes).limit(6);
    q = x.document ? q.eq("kind", "document") : q.neq("kind", "document");
    if (!x.document && x.width && x.height) q = q.eq("width", x.width).eq("height", x.height);
    if (x.document || (x.width && x.height)) { const r = await q; if (!r.error) take(r.data); }
  }
  return [...out.values()].slice(0, 5);
}

interface Row { id: string; kind: string; visibility: string; storage_path: string; variants: number[] | null; original_path: string | null }
const bucketOf = (kind: string, visibility: string) => (visibility === "private" ? "private" : kind === "document" ? "documents" : "media");
/** Every stored file of an asset except the private original. */
export const filePaths = (m: Pick<Row, "kind" | "storage_path" | "variants">) => (m.kind === "document" ? [m.storage_path] : (m.variants ?? []).map((w) => `${m.storage_path}-${w}.webp`));

export interface Stored { id: string; width: number | null; height: number | null; replaced: boolean; duplicates: Duplicate[] }

/**
 * Validate by signature, process, store and record one upload.
 *  - new asset: `{ fields }`
 *  - replacement: `{ replace: id }` keeps the SAME id (every reference keeps working) and the alt text, caption and focal point;
 *    the new files go to a NEW random path, the row is switched over, and only then are the old files removed.
 * Nothing is left behind on failure: every file written by this call is removed again.
 */
export async function storeUpload(sb: Sb, buf: Buffer, fileName: string, target: { fields: NewFields } | { replace: string }): Promise<Stored> {
  if (buf.length === 0) throw new StoreError("That file is empty.");
  let cur: Row | null = null;
  if ("replace" in target) {
    if (!MEDIA_ID.test(target.replace)) throw new StoreError("Invalid request.");
    const { data } = await sb.from("media_assets").select("id,kind,visibility,storage_path,variants,original_path").eq("id", target.replace).maybeSingle();
    if (!data) throw new StoreError("That media no longer exists, so it cannot be replaced.", 404);
    cur = data as Row;
  }
  const fields = "fields" in target ? target.fields : null;
  const kind = cur?.kind ?? fields!.kind, visibility = cur?.visibility ?? fields!.visibility, isDoc = kind === "document";
  const sniffed = sniffType(buf);
  if (cur && isDoc && sniffed !== "application/pdf") throw new StoreError("This entry is a PDF document, so it can only be replaced with another PDF.");
  if (cur && !isDoc && sniffed === "application/pdf") throw new StoreError("This entry is an image, so it can only be replaced with a JPEG, PNG or WebP image.");

  const name = safeDisplayName(fileName), hash = contentHash(buf);
  const stored: { bucket: string; path: string }[] = [];
  let saved = false, newRowId: string | null = null;
  const cleanup = async () => { for (const s of stored) await sb.storage.from(s.bucket).remove([s.path]).catch(() => null); };
  const put = async (bucket: string, path: string, data: Buffer, contentType: string) => {
    const { error } = await sb.storage.from(bucket).upload(path, data, { contentType, upsert: false, cacheControl: "31536000" });
    if (error) throw new StoreError(/exceeded the maximum allowed size|too large/i.test(error.message) ? "Storage refused the file because it is larger than the storage limit." : "The file could not be stored. You may not have permission, or storage is unavailable.", 500);
    stored.push({ bucket, path });
  };

  try {
    let file: Record<string, unknown>, width: number | null = null, height: number | null = null;
    if (isDoc) {
      checkPdf(buf);
      const path = `docs/${randomUUID()}.pdf`;
      await put(bucketOf(kind, visibility), path, buf, "application/pdf");
      file = { storage_path: path, width: null, height: null, mime: "application/pdf", bytes: buf.length, original_name: name, variants: [] };
    } else {
      const img = await processImage(buf, kind === "logo" ? { minEdge: MIN_EDGE_LOGO } : undefined);
      const base = `images/${img.uuid}/img`;
      for (const v of img.variants) await put(bucketOf(kind, visibility), `${base}-${v.width}.webp`, v.data, "image/webp");
      const originalPath = `originals/${img.uuid}.${img.original.ext}`;
      await put("private", originalPath, img.original.data, img.original.type); // the untouched upload is never public
      width = img.width; height = img.height;
      file = { storage_path: base, width, height, mime: "image/webp", bytes: img.variants[img.variants.length - 1].data.length, original_name: name, variants: img.variants.map((v) => v.width), original_path: originalPath };
    }

    let id: string, row: Record<string, unknown>;
    if (cur) { id = cur.id; row = { ...file, updated_at: new Date().toISOString() }; }
    else {
      const f = fields!, title = f.title || name.replace(/\.[^.]+$/, "");
      id = `${slugify(title).slice(0, 60) || (isDoc ? "document" : "image")}-${randomUUID().slice(0, 6)}`;
      row = { id, kind, status: f.status, published: f.published, visibility, alt: f.alt || title, title, ...file,
        ...(isDoc ? {} : { focal_x: f.focalX, focal_y: f.focalY, caption: f.caption || null, credit: f.credit || null, source_url: f.sourceUrl || null, licence: f.licence || null }) };
    }
    const write = (r: Record<string, unknown>) => (cur ? sb.from("media_assets").update(r).eq("id", id).select("id") : sb.from("media_assets").insert(r).select("id"));
    newRowId = cur ? null : id;
    let res = await write({ ...row, content_hash: hash });
    if (res.error && missingColumn(res.error)) res = await write(row); // database not updated yet: save without the fingerprint
    if (res.error) throw new StoreError(res.error.code === "42501" ? "You do not have permission to change media." : "The media could not be saved. Nothing was changed. Please try again.", res.error.code === "42501" ? 403 : 500);
    if (!res.data?.length) throw new StoreError("You do not have permission to change media.", 403);

    // From here the row exists and points at the new files, so NOTHING below may fail the upload: a failure would remove files a
    // saved row needs (or leave a row without files). Everything after the write is best effort.
    saved = true;
    if (cur) {
      // The row now points at the new files. Remove the old ones; a failure here only leaves unused files behind, never a broken asset.
      const old = filePaths(cur);
      if (old.length) await sb.storage.from(bucketOf(cur.kind, cur.visibility)).remove(old).catch(() => null);
      if (cur.original_path) await sb.storage.from("private").remove([cur.original_path]).catch(() => null);
      await sb.rpc("cms_audit_log", { p_action: "media.replace", p_target: id, p_detail: { path: file.storage_path } }).then(() => null, () => null);
    }
    try { revalidateTag("content", { expire: 0 }); } catch { /* route handlers cannot use updateTag; a stale cache corrects itself */ }
    const duplicates = await findDuplicates(sb, { hash, bytes: file.bytes as number, width, height, document: isDoc, exclude: id }).catch(() => []);
    return { id, width, height, replaced: !!cur, duplicates };
  } catch (e) {
    if (!saved) {
      await cleanup();
      // A NEW row whose write was refused or whose answer never arrived: make sure no row is left pointing at the removed files.
      // (The id is freshly generated, so this can only ever remove this call's own row. A replacement is never touched.)
      if (newRowId) await Promise.resolve(sb.from("media_assets").delete().eq("id", newRowId)).then(() => null, () => null);
    }
    throw e;
  }
}
