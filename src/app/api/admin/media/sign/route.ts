import { randomUUID } from "node:crypto";
import { INCOMING_PATH, tooLargeMessage, uploadLimit } from "@/lib/upload";
import { guard, json, mediaLimits, type Sb } from "../_lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Direct uploads that were never finished (closed tab, lost connection) are removed the next time anyone starts one. */
async function sweepIncoming(sb: Sb) {
  try {
    const { data } = await sb.storage.from("private").list("incoming", { limit: 100 });
    const stale = (data ?? []).filter((o) => o.name && o.created_at && Date.now() - new Date(o.created_at).getTime() > 6 * 3600e3).map((o) => `incoming/${o.name}`);
    if (stale.length) await sb.storage.from("private").remove(stale);
  } catch { /* housekeeping only */ }
}

/**
 * Step 1 of a large upload: hand the browser a one-time address to PUT the file straight into PRIVATE storage, under a random
 * `incoming/` path. The address is created as the signed-in staff user (storage policies apply; no service key is involved),
 * so the file never passes through the app's own request body. Nothing is public and nothing is in the library until
 * ./ingest has checked and processed the file.
 */
export async function POST(request: Request) {
  const g = await guard(request);
  if ("refuse" in g) return g.refuse;
  let body: { size?: unknown; document?: unknown };
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const size = Number(body.size), isDoc = body.document === true;
  if (!Number.isFinite(size) || size <= 0) return json({ error: "That file is empty." }, 400);
  const limits = await mediaLimits(g.sb), limit = uploadLimit(isDoc, limits);
  if (size > limit) return json({ error: tooLargeMessage(size, isDoc, limits), limit, confirmed: limits.confirmed }, 413);
  await sweepIncoming(g.sb);
  const path = `incoming/${randomUUID()}`;
  const { data, error } = await g.sb.storage.from("private").createSignedUploadUrl(path);
  if (error || !data?.signedUrl) return json({ error: "Storage would not accept an upload just now. Nothing was saved. You may not have permission, or storage is unavailable: try again in a moment." }, 502);
  return json({ ok: true, path, url: data.signedUrl, limit, confirmed: limits.confirmed });
}

/** Cancelled or failed in the browser: throw the partial upload away. */
export async function DELETE(request: Request) {
  const g = await guard(request);
  if ("refuse" in g) return g.refuse;
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!INCOMING_PATH.test(path)) return json({ error: "Invalid request." }, 400);
  await g.sb.storage.from("private").remove([path]).catch(() => null);
  return json({ ok: true });
}
