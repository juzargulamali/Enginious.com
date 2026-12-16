import { hasBlockedExtension, INCOMING_PATH, tooLargeMessage, uploadLimit } from "@/lib/upload";
import { failure, guard, json, mediaLimits, readFields, storeUpload, StoreError } from "../_lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60; // the largest accepted photograph (lib/upload.ts) takes a few seconds to download and re-encode

/**
 * Step 2 of a large upload: the file is already in private storage under `incoming/` (see ../sign). Fetch it server-side as the
 * signed-in user, check it exactly like a small upload (signature, size, pixels, PDF content), produce the optimised variants,
 * keep the original privately and write the library row. The `incoming/` object is removed on EVERY path, success or failure.
 */
export async function POST(request: Request) {
  const g = await guard(request);
  if ("refuse" in g) return g.refuse;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const path = String(body.path ?? "");
  if (!INCOMING_PATH.test(path)) return json({ error: "Invalid request." }, 400);
  const discard = () => g.sb.storage.from("private").remove([path]).then(() => null, () => null);
  try {
    const name = String(body.name ?? "file").slice(0, 300);
    if (hasBlockedExtension(name)) throw new StoreError("This file type is not allowed. Use JPEG, PNG or WebP images, or PDF documents.", 415);
    const replace = String(body.replace ?? "").trim();
    const target = replace ? { replace } : { fields: readFields((k) => body[k]) }; // validate the form BEFORE downloading anything
    const { data, error } = await g.sb.storage.from("private").download(path);
    if (error || !data) throw new StoreError("The uploaded file could not be found in storage. The upload may not have finished: try again.", 409);
    const buf = Buffer.from(await data.arrayBuffer());
    // The size the browser declared is not trusted: measure what actually arrived (a PDF is told apart by its first bytes inside storeUpload).
    const isDoc = buf.subarray(0, 5).toString("latin1") === "%PDF-";
    const limits = await mediaLimits(g.sb);
    if (buf.length > uploadLimit(isDoc, limits)) throw new StoreError(tooLargeMessage(buf.length, isDoc, limits), 413);
    const out = await storeUpload(g.sb, buf, name, target);
    return json({ ok: true, ...out }, out.replaced ? 200 : 201);
  } catch (e) { return failure(e); }
  finally { await discard(); }
}
