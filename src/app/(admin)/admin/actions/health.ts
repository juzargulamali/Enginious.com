"use server";

import { supabaseUser } from "@/lib/supabase/server";
import { AuthError, assertAdministrator, assertStaff } from "@/lib/cms/auth";
import { fail, friendlyDbError, type ActionResult } from "@/lib/cms/result";
import { cleanData, typeDef, type ContentType, type Data } from "@/lib/cms/schema";
import { UUID_RE, applyRepairs, refFieldsOf, type RepairChoice } from "@/lib/cms/refs";

const authFail = (e: unknown) => {
  if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "You do not have permission to do that.", e.kind);
  throw e;
};

export interface RepairRequest { itemId: string; expectedVersion: number; choices: ({ field: string; stored: string } & ({ action: "replace"; targetId: string } | { action: "remove" }))[] }
export interface RepairOutcome { itemId: string; title: string; type: string; status: "applied" | "conflict" | "skipped" | "failed"; applied: number; message?: string }

/**
 * Apply reviewed link corrections to WORKING COPIES only. Nothing is published. Each record is saved through the normal draft path:
 * the same cleaning, a new version (so History can restore the previous one) and the same "someone else changed it" check as the editor.
 * A record that changed since it was reviewed is skipped, never overwritten.
 */
export async function applyRelationshipRepairs(requests: RepairRequest[]): Promise<ActionResult<{ outcomes: RepairOutcome[] }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const reqs = (Array.isArray(requests) ? requests : []).filter((r) => r && UUID_RE.test(r.itemId) && Array.isArray(r.choices) && r.choices.length).slice(0, 200);
  if (!reqs.length) return fail("Nothing was selected.", "validation");
  const targetIds = [...new Set(reqs.flatMap((r) => r.choices.flatMap((c) => (c.action === "replace" && UUID_RE.test(c.targetId) ? [c.targetId] : []))))];
  const ids = [...new Set([...reqs.map((r) => r.itemId), ...targetIds])];
  const rows: { id: string; type: ContentType; slug: string; title: string; status: string; version: number; draft: Data | null }[] = [];
  for (let n = 0; n < ids.length; n += 150) {
    const { data, error } = await sb.from("content_items").select("id,type,slug,title,status,version,draft").in("id", ids.slice(n, n + 150)).limit(1000);
    if (error) return fail("The records could not be read, so nothing was changed. Try again in a moment.", "unavailable");
    rows.push(...((data ?? []) as typeof rows));
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const outcomes: RepairOutcome[] = [];
  for (const r of reqs) {
    const item = byId.get(r.itemId);
    if (!item) { outcomes.push({ itemId: r.itemId, title: "(deleted record)", type: "", status: "skipped", applied: 0, message: "This record no longer exists." }); continue; }
    const base = { itemId: item.id, title: item.title, type: item.type };
    if (item.version !== r.expectedVersion) { outcomes.push({ ...base, status: "conflict", applied: 0, message: "Someone changed this record after the review was opened. It was left untouched; reload the review to see its current links." }); continue; }
    const def = typeDef(item.type)!;
    const choices: RepairChoice[] = [];
    let bad = "";
    for (const c of r.choices) {
      const f = refFieldsOf(item.type).find((x) => x.key === c.field);
      if (!f) { bad = "A selected field does not hold links."; break; }
      if (c.action === "remove") { choices.push({ field: c.field, stored: c.stored, action: "remove" }); continue; }
      const t = byId.get(c.targetId);
      // The replacement must be a real record of the type this field links to, and not archived.
      if (!t || t.type !== f.target || t.status === "archived") { bad = `The replacement chosen for "${c.stored}" is no longer available.`; break; }
      choices.push({ field: c.field, stored: c.stored, action: "replace", target: { id: t.id, slug: t.slug } });
    }
    if (bad) { outcomes.push({ ...base, status: "skipped", applied: 0, message: bad }); continue; }
    const res = applyRepairs(item.type, item.draft ?? {}, choices);
    if (!res.applied.length) { outcomes.push({ ...base, status: "skipped", applied: 0, message: res.skipped[0]?.reason ?? "Nothing to change." }); continue; }
    // Same cleaning as the editor's save. Only the link fields and their identities differ from what was stored.
    const { data: cleaned, errors } = cleanData(def, res.data);
    if (Object.keys(errors).length) { outcomes.push({ ...base, status: "failed", applied: 0, message: "The record has other fields that need attention; open it in the editor and correct the link there." }); continue; }
    const { data: saved, error } = await sb.from("content_items").update({ draft: cleaned }).eq("id", item.id).eq("version", r.expectedVersion).select("version");
    if (error) { outcomes.push({ ...base, status: "failed", applied: 0, message: friendlyDbError(error).error }); continue; }
    if (!saved?.length) { outcomes.push({ ...base, status: "conflict", applied: 0, message: "Someone changed this record at the same moment. It was left untouched." }); continue; }
    outcomes.push({ ...base, status: "applied", applied: res.applied.length, message: res.skipped.length ? `${res.skipped.length} selected link${res.skipped.length === 1 ? " was" : "s were"} no longer present and skipped.` : undefined });
    const detail = { version: (saved[0] as { version: number }).version, changes: res.applied.slice(0, 12).map((c) => ({ field: c.field, from: c.stored, to: c.action === "replace" ? c.target.slug : null })) };
    await sb.rpc("cms_audit_log", { p_action: "content.repair_links", p_target: `${item.type}/${item.slug}`, p_detail: detail });
  }
  return { ok: true, data: { outcomes } };
}

/** Administrator: write stable identities next to links that still match a record by exact slug (database function from the Phase 2 migration). */
export async function bindReferenceIds(): Promise<ActionResult<{ drafts: number; published: number }>> {
  try { await assertAdministrator(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data, error } = await sb.rpc("cms_bind_reference_ids");
  if (error) {
    const missing = /cms_bind_reference_ids|PGRST202|42883/.test(`${(error as { code?: string }).code ?? ""} ${(error as { message?: string }).message ?? ""}`);
    return fail(missing ? "This needs the Phase 2 database migration, which has not been applied yet. Links keep working without it; each one is tied to its record the next time that record is saved." : friendlyDbError(error).error, "unavailable");
  }
  const d = (data ?? {}) as { drafts?: number; published?: number };
  return { ok: true, data: { drafts: Number(d.drafts) || 0, published: Number(d.published) || 0 } };
}
