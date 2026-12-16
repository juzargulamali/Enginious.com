import { MAX_UPLOAD_BYTES } from "@/lib/cms/media-process";
import { formatBytes, hasBlockedExtension } from "@/lib/upload";
import { failure, guard, json, readFields, storeUpload } from "./_lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Upload a SMALL file to the media library through the app (larger files go straight to storage: see ./sign and ./ingest).
 * Staff only (checked here AND by RLS/storage policies, because every storage and database call runs as the signed-in user,
 * not with the service key). Validates by file signature, re-encodes images (removing metadata and any embedded payload),
 * writes only to random generated paths, and keeps originals in the private bucket.
 * With a `replace` field the file replaces an existing asset and keeps its id.
 */
export async function POST(request: Request) {
  const g = await guard(request);
  if ("refuse" in g) return g.refuse;
  if (Number(request.headers.get("content-length") ?? "0") > MAX_UPLOAD_BYTES + 256 * 1024) return json({ error: `Files sent this way can be at most ${formatBytes(MAX_UPLOAD_BYTES)}. Reload the page and try again: larger files are uploaded a different way.` }, 413);

  let form: FormData;
  try { form = await request.formData(); } catch { return json({ error: "The upload could not be read. The connection may have dropped: try again." }, 400); }
  const file = form.get("file");
  if (!file || typeof file === "string") return json({ error: "Choose a file." }, 400);
  if (file.size === 0) return json({ error: "That file is empty." }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: `That file is ${formatBytes(file.size)}. Files sent this way can be at most ${formatBytes(MAX_UPLOAD_BYTES)}.` }, 413);
  if (hasBlockedExtension(file.name)) return json({ error: "This file type is not allowed. Use JPEG, PNG or WebP images, or PDF documents." }, 415);

  try {
    const replace = String(form.get("replace") ?? "").trim();
    const out = await storeUpload(g.sb, Buffer.from(await file.arrayBuffer()), file.name, replace ? { replace } : { fields: readFields((k) => form.get(k)) });
    return json({ ok: true, ...out }, out.replaced ? 200 : 201);
  } catch (e) { return failure(e); }
}
