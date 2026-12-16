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

  const { data: existing } = await sb.from("content_items").select("slug").eq("type", def.type).limit(2000);
  const have = new Set((existing ?? []).map((r: { slug: string }) => r.slug));
  const todo = seeds.filter((s) => !have.has(s.slug));
  if (!todo.length) return { ok: true, data: { created: 0, skipped: seeds.length } };

  const rows = todo.map((s) => ({ type: def.type, slug: s.slug, title: s.title, draft: cleanData(def, s.data).data, sort_order: s.sort_order, featured: s.featured, imported_at: new Date().toISOString() }));
  const { error } = await sb.from("content_items").insert(rows);
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  revalidatePath("/admin", "layout");
  return { ok: true, data: { created: rows.length, skipped: seeds.length - todo.length } };
}

/**
 * The explicit, reviewed publishing step (administrators only, enforced by the database). Publishes every imported draft of
 * the type in one all-or-nothing step and makes the CMS the source for that type on the live site.
 */
export async function publishReviewedImport(type: string, reviewed: boolean): Promise<ActionResult<{ published: number }>> {
  try { await assertAdministrator(); } catch (e) {
    if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "Only an administrator can publish imported content.", e.kind);
    throw e;
  }
  const def = typeDef(type);
  if (!def || !canImport(def.type)) return fail("This content type has no starter content.", "validation");
  if (!reviewed) return fail("Confirm that you have reviewed the imported content.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  // The database publishes every imported draft of the type in one step. Check each of them first with the same rules as the single
  // publish action (publishErrors), so the bulk step cannot put live anything that "Save and publish" would refuse, such as a
  // technology whose category is not in the published list. All or nothing: one failing record stops the whole step.
  const { data: drafts, error: readError } = await sb.from("content_items").select("title,draft").eq("type", def.type).eq("status", "draft").not("imported_at", "is", null).order("sort_order").limit(2000);
  if (readError) return fail("The imported drafts could not be read, so nothing was published. Try again in a moment.", "unavailable");
  const client = sb as unknown as PublishCheckClient;
  let live;
  if (def.type === "technology") { const r = await liveTechCategories(client); if (!r.ok) return fail(r.error, "unavailable"); live = r.value; }
  const problems: string[] = [];
  for (const row of (drafts ?? []) as { title: string; draft: unknown }[]) {
    const checked = await publishErrors(client, def, row.title, row.draft, live);
    if (!checked.ok) return fail(checked.error, "unavailable");
    const first = Object.values(checked.value.errors)[0];
    if (first) problems.push(`"${row.title}": ${first}`);
  }
  // Links: an imported draft may not go live pointing at a record that does not exist (same rule as the single Publish button).
  if (refFieldsOf(def.type).length) {
    const [all, red, init] = await Promise.all([
      readAll<TargetLite>((x, y) => sb.from("content_items").select("id,type,slug").order("id", { ascending: true }).range(x, y)),
      sb.from("redirects").select("source_path,target").eq("enabled", true).limit(3000),
      sb.rpc("cms_type_initialised"),
    ]);
    if (!all.complete || red.error || init.error || !Array.isArray(init.data)) return fail("The linked records could not be checked, so nothing was published. Try again in a moment.", "unavailable");
    const present = new Set(all.rows.map((r) => r.type));
    const unmanaged = new Set(CONTENT_TYPES.filter((t) => !present.has(t) && !(init.data as string[]).includes(t)));
    const cleaned = ((drafts ?? []) as { title: string; draft: unknown }[]).map((row) => ({ title: row.title, data: cleanData(def, row.draft).data }));
    // Slug-only links: the history of every such slug decides whether the text may be taken to mean the record that holds it today.
    const pairs = cleaned.flatMap((row) => refFieldsOf(def.type).flatMap((f) => { const ids = refIdsOf(row.data)[f.key] ?? {}; return storedSlugs(row.data, f.key).filter((sl) => !ids[sl]).map((sl) => ({ type: f.target, slug: sl })); }));
    const ev = await readSlugEvidence(sb, pairs);
    for (const row of cleaned) {
      const bad = newInvalidRefs(def.type, row.data, null, all.rows, (red.data ?? []) as { source_path: string; target: string }[], unmanaged, ev)[0];
      if (bad) problems.push(bad.why === "reused" ? `"${row.title}": ${bad.label}: the slug "${bad.stored}" has belonged to more than one record; open the draft and choose the record.` : `"${row.title}": ${bad.label}: "${bad.stored}" does not match any record.`);
    }
  }
  if (problems.length) return fail(`Nothing was published. ${problems.length === 1 ? "One imported draft" : `${problems.length} imported drafts`} cannot be published yet. ${problems.slice(0, 5).join(" ")}${problems.length > 5 ? ` (and ${problems.length - 5} more)` : ""}`, "validation");
  const { data, error } = await sb.rpc("cms_publish_reviewed_import", { p_type: def.type, p_reviewed: true });
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  updateTag("content");
  revalidatePath("/", "layout");
  return { ok: true, data: { published: Number(data) || 0 } };
}
