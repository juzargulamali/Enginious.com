"use server";

import { updateTag } from "next/cache";
import { supabaseUser } from "@/lib/supabase/server";
import { AuthError, assertStaff } from "@/lib/cms/auth";
import { fail, friendlyDbError, type ActionResult } from "@/lib/cms/result";
import { lookup } from "node:dns/promises";
import { typeDef } from "@/lib/cms/schema";
import { measureMedia } from "@/lib/cms/logo-bounds";
import { checkVideoSource, type VideoCheckResult } from "@/lib/cms/video-check";

const authFail = (e: unknown) => {
  if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "You do not have permission to do that.", e.kind);
  throw e;
};
const STATUSES = ["real", "stock", "preview-portrait", "concept", "fictional-portrait"];

export interface MediaPatch { alt: string; title?: string; caption?: string; credit?: string; sourceUrl?: string; licence?: string; status: string; published: boolean; focalX: number; focalY: number; kind?: string }

export async function updateMedia(id: string, p: MediaPatch): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return fail("Invalid request.", "validation");
  const errors: Record<string, string> = {};
  if (!STATUSES.includes(p.status)) errors.status = "Choose a status.";
  if ((p.alt ?? "").length > 300) errors.alt = "Alt text is limited to 300 characters.";
  if (p.sourceUrl && !/^https?:\/\/[^\s]+$/.test(p.sourceUrl)) errors.sourceUrl = "Use a web address starting with http:// or https://.";
  if (!(p.focalX >= 0 && p.focalX <= 1 && p.focalY >= 0 && p.focalY <= 1)) errors.focal = "Focal point must be inside the image.";
  if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", "validation", errors);
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data: cur } = await sb.from("media_assets").select("kind").eq("id", id).maybeSingle();
  if (!cur) return fail("That media no longer exists.", "not_found");
  if (cur.kind !== "document" && !(p.alt ?? "").trim()) return fail("Alt text is required for images.", "validation", { alt: "Describe the image for people who cannot see it." });
  const { data, error } = await sb.from("media_assets").update({
    alt: p.alt.trim(), title: p.title?.trim() || null, caption: p.caption?.trim() || null, credit: p.credit?.trim() || null, source_url: p.sourceUrl?.trim() || null,
    licence: p.licence?.trim() || null, status: p.status, published: p.published, focal_x: p.focalX, focal_y: p.focalY, updated_at: new Date().toISOString(),
  }).eq("id", id).select("id");
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  if (!data?.length) return fail("You do not have permission to do that.", "forbidden");
  updateTag("content");
  return { ok: true };
}

const MEDIA_ID = /^[a-z0-9-]{1,80}$/;
const bucketOf = (kind: string, visibility: string) => (visibility === "private" ? "private" : kind === "document" ? "documents" : "media");
const filePaths = (m: { kind: string; storage_path: string; variants: number[] | null }) => (m.kind === "document" ? [m.storage_path] : (m.variants ?? []).map((w) => `${m.storage_path}-${w}.webp`));

/**
 * Delete only when nothing references the asset (published or draft); the database function enforces this. Files are removed afterwards.
 * When the database refuses, the message names the records that still use the file, so the editor knows where to go.
 */
export async function deleteMedia(id: string): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  if (!MEDIA_ID.test(id)) return fail("Invalid request.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data, error } = await sb.rpc("cms_delete_media", { p_id: id });
  if (error) {
    if (error.code === "P0001") {
      const { data: refs } = await sb.rpc("cms_media_references", { p_id: id });
      const list = ((refs ?? []) as { type: string; title: string; in_published: boolean }[]).slice(0, 8).map((r) => `${r.title} (${typeDef(r.type)?.label ?? r.type}, ${r.in_published ? "live" : "draft only"})`);
      if (list.length) return fail(`This file was not deleted because it is still used by: ${list.join(", ")}. Remove it from ${list.length === 1 ? "that record" : "those records"} first${((refs ?? []) as unknown[]).length > list.length ? " (there are more)" : ""}. A live record must be published again after the change.`, "conflict");
    }
    const f = friendlyDbError(error); return fail(f.error, f.code);
  }
  const m = data as { storage_path: string; visibility: string; kind: string; variants: number[]; original_path: string | null };
  const paths = filePaths(m);
  if (paths.length) await sb.storage.from(bucketOf(m.kind, m.visibility)).remove(paths);
  if (m.original_path) await sb.storage.from("private").remove([m.original_path]);
  updateTag("content");
  return { ok: true };
}

/**
 * Public or private. The files physically move between the public bucket and the private one (run as the signed-in user, so the
 * storage policies decide): a private asset has NO public address at all, it is not merely hidden. The id stays the same.
 * Copy first, switch the row, then remove the old copies; a failure part way leaves the asset exactly as it was.
 */
export async function setMediaVisibility(id: string, visibility: "public" | "private"): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  if (!MEDIA_ID.test(id) || (visibility !== "public" && visibility !== "private")) return fail("Invalid request.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data: m } = await sb.from("media_assets").select("id,kind,visibility,storage_path,variants").eq("id", id).maybeSingle();
  if (!m) return fail("That media no longer exists.", "not_found");
  if (m.visibility === visibility) return { ok: true };
  const from = bucketOf(m.kind, m.visibility), to = bucketOf(m.kind, visibility), paths = filePaths(m as never);
  const copied: string[] = [];
  const undo = async () => { if (copied.length) await sb.storage.from(to).remove(copied).then(() => null, () => null); };
  for (const path of paths) {
    const dl = await sb.storage.from(from).download(path);
    if (dl.error || !dl.data) { await undo(); return fail("One of this asset's files could not be read from storage, so nothing was changed.", "unavailable"); }
    const up = await sb.storage.from(to).upload(path, Buffer.from(await dl.data.arrayBuffer()), { contentType: m.kind === "document" ? "application/pdf" : "image/webp", upsert: true, cacheControl: "31536000" });
    if (up.error) { await undo(); return fail("The files could not be moved. You may not have permission, or storage is unavailable. Nothing was changed.", "unavailable"); }
    copied.push(path);
  }
  const { data, error } = await sb.from("media_assets").update({ visibility, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) { await undo(); if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); } return fail("You do not have permission to do that.", "forbidden"); }
  if (paths.length) await sb.storage.from(from).remove(paths).then(() => null, () => null);
  await sb.rpc("cms_audit_log", { p_action: "media.visibility", p_target: id, p_detail: { visibility } }).then(() => null, () => null);
  updateTag("content");
  return { ok: true };
}

/**
 * Before an upload: has this exact file been uploaded already? The browser sends the file's sha-256 fingerprint (never the file).
 * `available: false` means the database does not store fingerprints yet (pending migration); the check is then skipped, not failed.
 */
export async function checkDuplicate(hash: string, exclude?: string): Promise<{ available: boolean; matches: { id: string; title: string }[] }> {
  try { await assertStaff(); } catch { return { available: false, matches: [] }; }
  if (!/^[0-9a-f]{64}$/.test(hash)) return { available: false, matches: [] };
  const sb = await supabaseUser();
  if (!sb) return { available: false, matches: [] };
  const { data, error } = await sb.from("media_assets").select("id,title,alt").eq("content_hash", hash).limit(6);
  if (error) return { available: false, matches: [] };
  return { available: true, matches: ((data ?? []) as { id: string; title: string | null; alt: string }[]).filter((r) => r.id !== exclude).slice(0, 5).map((r) => ({ id: r.id, title: r.title || r.alt || r.id })) };
}

/**
 * "Check this video": one request to the video's own source, made only when an editor asks. Staff only. Direct files get a HEAD
 * request to public https hosts only (private, loopback and internal addresses are refused, before and after DNS lookup).
 */
export async function verifyVideoSource(url: string): Promise<VideoCheckResult> {
  try { await assertStaff(); } catch { return { status: "not_verified", source: null, message: "Your session has expired. Sign in again, then check the video." }; }
  return checkVideoSource(String(url ?? "").slice(0, 2000), {
    fetch: (u, init) => fetch(u, { ...init, cache: "no-store" }),
    lookup: async (host) => (await lookup(host, { all: true })).map((a) => a.address),
    timeoutMs: 6000,
  });
}

/**
 * Client Logo Display Manager: where the visible artwork of a logo is (see lib/cms/logo-bounds.ts). Read only; changes nothing.
 * The editor calls it when a logo is chosen so the preview can show the transparent-margin adjustment before anything is saved.
 */
export async function measureLogo(id: string): Promise<ActionResult<{ bounds: import("@/lib/client-logo").LogoBounds | null; margin: number; reason: string }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return fail("Invalid request.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const m = await measureMedia(sb, id);
  return { ok: true, data: m.ok ? { bounds: m.bounds, margin: m.margin, reason: "" } : { bounds: null, margin: 0, reason: m.reason } };
}
