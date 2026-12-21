"use server";

import { revalidatePath, updateTag } from "next/cache";
import { newInvalidRefs, refFieldsOf, refIdsOf, storedSlugs, type TargetLite } from "@/lib/cms/refs";
import { readSlugEvidence } from "@/lib/cms/slug-evidence";
import { readAll } from "@/lib/cms/media-list";
import { CONTENT_TYPES } from "@/lib/cms/schema";
import { supabaseUser } from "@/lib/supabase/server";
import { AuthError, assertAdministrator, assertStaff } from "@/lib/cms/auth";
import { cleanData, typeDef } from "@/lib/cms/schema";
import { fail, friendlyDbError, type ActionResult } from "@/lib/cms/result";
import { canImport, seedItems } from "@/lib/content/seed";
import { liveTechCategories, publishErrors, type PublishCheckClient } from "@/lib/cms/publish-check";
import { sameReviewed, selectionError, type Reason, type ReviewRow } from "@/lib/cms/activation";

/**
 * Copy the built-in starter content for one type into the CMS as DRAFTS ONLY. Nothing is published, so the live site keeps
 * showing the built-in starter content until an administrator reviews the drafts and runs publishReviewedImport().
 * Existing CMS items are never overwritten.
 */
export async function importStarterContent(type: string): Promise<ActionResult<{ created: number; skipped: number }>> {
  try { await assertStaff(); } catch (e) {
    if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "You do not have permission to do that.", e.kind);
    throw e;
  }
  const def = typeDef(type);
  if (!def) return fail("Unknown content type.", "validation");
  const seeds = seedItems(def.type);
  if (!seeds.length) return fail("There is no starter content for this type.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");

  const previous = await readAll<{slug:string; imported_at:string|null}>((from,to)=>
    sb.from("content_items").select("slug,imported_at").eq("type",def.type).order("id").range(from,to));
  const source = await sb.from("cms_type_adoption").select("type").eq("type",def.type).maybeSingle();
  if(!previous.complete || source.error) return fail("Could not verify existing content. Import stopped.", "unavailable");
  if(source.data || previous.rows.some(r=>r.imported_at)) return fail("Starter import was already run. Review existing records instead.", "validation");
  const existing=previous.rows;
  const have = new Set((existing ?? []).map((r: { slug: string }) => r.slug));
  const todo = seeds.filter((s) => !have.has(s.slug));
  if (!todo.length) return { ok: true, data: { created: 0, skipped: seeds.length } };

  const rows = todo.map((s) => ({ type: def.type, slug: s.slug, title: s.title, draft: cleanData(def, s.data).data, sort_order: s.sort_order, featured: s.featured, imported_at: new Date().toISOString() }));
  const { error } = await sb.from("content_items").insert(rows);
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  revalidatePath("/admin", "layout");
  return { ok: true, data: { created: rows.length, skipped: seeds.length - todo.length } };
}

type Review = { rows: ReviewRow[]; published?: number; canStart?: boolean; replaces?: string[] };
type Mode = "preview" | "publish";

/** Is the database function for first activation installed? Probed with a refused call (not confirmed): nothing can change. */
async function startFunctionInstalled(sb: Awaited<ReturnType<typeof supabaseUser>>): Promise<boolean | null> {
  if (!sb) return null;
  const { error } = await sb.rpc("cms_start_clients", { p_rows: [], p_reviewed: false, p_all: false });
  if (!error) return true;
  if (error.code === "PGRST202" || error.code === "42883") return false;
  return error.code === "P0001" || error.code === "42501" ? true : null;
}

async function reviewImport(type: string, ids: string[] | null, confirmed?: ReviewRow[]): Promise<ActionResult<Review>> {
  try { await assertAdministrator(); } catch (e) {
    if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "Only an administrator can publish imported content.", e.kind);
    throw e;
  }
  const def = typeDef(type);
  if (!def || !canImport(def.type)) return fail("This content type has no starter content.", "validation");
  if (ids !== null) { const bad = selectionError(type, ids); if (bad) return fail(bad, "validation"); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const adopted = await sb.from("cms_type_adoption").select("type").eq("type", def.type).maybeSingle();
  if (adopted.error) return fail("Could not check whether this section is already published from the CMS. Nothing was published.", "unavailable");
  if (adopted.data) return fail("This section is already published from the CMS. Publish records one by one from the list.", "conflict");
  type Draft = Omit<ReviewRow, "reasons"> & { draft: unknown };
  const batch = await readAll<Draft>((from, to) => {
    const query = sb.from("content_items").select("id,title,version,sort_order,featured,draft").eq("type", def.type).eq("status", "draft");
    return (ids ? query.in("id", ids) : query.not("imported_at", "is", null)).order("sort_order").order("id").range(from, to);
  });
  const drafts = batch.rows;
  if (!batch.complete || !drafts.length || (ids && drafts.length !== ids.length))
    return fail("Could not verify every draft (a selected record may have been published, archived or removed). Refresh the list and review again.", "unavailable");
  const rows: ReviewRow[] = drafts.map(({ id, title, version, sort_order, featured }) => ({ id, title, version, sort_order, featured, reasons: [] }));
  const issues = new Map(rows.map((r) => [r.id, r.reasons as Reason[]]));
  const client = sb as unknown as PublishCheckClient;
  let live;
  if (def.type === "technology") { const r = await liveTechCategories(client); if (!r.ok) return fail(r.error, "unavailable"); live = r.value; }
  for (const row of drafts) {
    const checked = await publishErrors(client, def, row.title, row.draft, live);
    if (!checked.ok) return fail(checked.error, "unavailable");
    for (const [field, text] of Object.entries(checked.value.errors)) issues.get(row.id)!.push({ field, text });
  }
  // Links: a draft may not go live pointing at a record that does not exist (same rule as the single Publish button).
  if (refFieldsOf(def.type).length) {
    const [all, red, init] = await Promise.all([
      readAll<TargetLite>((x, y) => sb.from("content_items").select("id,type,slug").order("id", { ascending: true }).range(x, y)),
      readAll<{ source_path: string; target: string }>((from, to) => sb.from("redirects").select("source_path,target").eq("enabled", true).order("id").range(from, to)),
      sb.rpc("cms_type_initialised"),
    ]);
    if (!all.complete || !red.complete || init.error || !Array.isArray(init.data)) return fail("The linked records could not be checked, so nothing was published. Try again in a moment.", "unavailable");
    const present = new Set(all.rows.map((r) => r.type));
    const unmanaged = new Set(CONTENT_TYPES.filter((t) => !present.has(t) && !(init.data as string[]).includes(t)));
    const cleaned = drafts.map((row) => ({ id: row.id, title: row.title, data: cleanData(def, row.draft).data }));
    const pairs = cleaned.flatMap((row) => refFieldsOf(def.type).flatMap((f) => { const ids2 = refIdsOf(row.data)[f.key] ?? {}; return storedSlugs(row.data, f.key).filter((sl) => !ids2[sl]).map((sl) => ({ type: f.target, slug: sl })); }));
    const ev = await readSlugEvidence(sb, pairs);
    for (const row of cleaned) for (const bad of newInvalidRefs(def.type, row.data, null, all.rows, red.rows, unmanaged, ev))
      issues.get(row.id)!.push({ field: bad.field, text: bad.why === "reused" ? `${bad.label}: the slug "${bad.stored}" has belonged to more than one record; open the draft and choose the record.` : `${bad.label}: "${bad.stored}" does not match any record.` });
  }
  const installed = type === "client" ? await startFunctionInstalled(sb) : true;
  if (!confirmed) return { ok: true, data: { rows, canStart: installed !== false, replaces: seedItems(def.type).map((x) => x.title) } };
  if (!sameReviewed(rows, confirmed)) return fail("The drafts changed since you reviewed them. Nothing was published. Review again.", "conflict");
  if (rows.some((r) => r.reasons.length)) return fail("Resolve the listed problems and review again.", "validation");
  // A selected request NEVER falls back to publishing everything. Only an explicit all-imported request may use the earlier
  // full function when the new one is not installed yet (same reviewed set, checked above).
  if (type === "client" && installed === false && ids !== null) return fail("Starting with selected clients is not installed on this database yet. Ask an administrator to apply the pending CMS migration. Nothing was published.", "unavailable");
  const { data, error } = type === "client" && installed !== false
    ? await sb.rpc("cms_start_clients", { p_rows: rows.map(({ id, version, sort_order, featured }) => ({ id, version, sort_order, featured })), p_reviewed: true, p_all: ids === null })
    : await sb.rpc("cms_publish_reviewed_import", { p_type: def.type, p_reviewed: true });
  if (error) {
    // An unclear answer (network, timeout): look at the real state before anyone retries, never publish twice.
    if (!error.code || error.code === "PGRST301" || /fetch|network|timeout/i.test(error.message ?? "")) {
      const again = await sb.from("cms_type_adoption").select("type").eq("type", def.type).maybeSingle();
      if (again.data) { try { updateTag("content"); revalidatePath("/", "layout"); } catch {} return { ok: true, data: { rows, published: rows.length } }; }
      return fail("No answer was received, and the section is not published yet. Refresh and check before trying again.", "unavailable");
    }
    const f = friendlyDbError(error); return fail(f.error, f.code);
  }
  // The data is committed. A failed cache refresh must not be reported as a failed publish, or someone would publish again.
  try { updateTag("content"); revalidatePath("/", "layout"); } catch { /* the public pages refresh on their next revalidation */ }
  return { ok: true, data: { rows, published: Number(data) } };
}

export async function previewImport(type: string, ids: string[] | null): Promise<ActionResult<Review>> {
  return reviewImport(type, ids);
}

export async function publishReviewedImport(type: string, reviewed: boolean, ids: string[] | null, confirmed: ReviewRow[]): Promise<ActionResult<Review>> {
  if (reviewed !== true || !Array.isArray(confirmed)) return fail("Review the listed drafts first.", "validation");
  return reviewImport(type, ids, confirmed);
}
