"use server";

import { supabaseUser } from "@/lib/supabase/server";
import { AuthError, assertAdministrator, assertStaff } from "@/lib/cms/auth";
import { fail, friendlyDbError, type ActionResult } from "@/lib/cms/result";
import { cleanData, typeDef, type ContentType, type Data } from "@/lib/cms/schema";
import { UUID_RE, applyRepairs, refFieldsOf, type RefFinding, type RepairChoice } from "@/lib/cms/refs";
import { healthOptions, loadHealthSnapshot } from "@/lib/cms/health-load";
import { relationshipFindings } from "@/lib/cms/health";

const authFail = (e: unknown) => {
  if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "You do not have permission to do that.", e.kind);
  throw e;
};

/** `verified: true` = the reviewer accepted the system's proposal: the server recomputes the evidence and applies it only if the same record is still proposed. */
export interface RepairRequest { itemId: string; expectedVersion: number; choices: ({ field: string; stored: string } & ({ action: "replace"; targetId: string; verified?: boolean } | { action: "remove" }))[] }
export interface RepairOutcome { itemId: string; title: string; type: string; status: "applied" | "conflict" | "skipped" | "failed"; applied: number; message?: string; previousVersion?: number }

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
  // Accepted proposals are checked against the evidence as it is NOW, not as it was when the review page was opened.
  let fresh: Map<string, RefFinding> | null = null;
  if (reqs.some((r) => r.choices.some((c) => c.action === "replace" && c.verified))) {
    const snap = await loadHealthSnapshot();
    if (!snap) return fail("The evidence could not be checked again, so nothing was changed. Try again in a moment.", "unavailable");
    fresh = new Map(relationshipFindings(snap, healthOptions()).map((f) => [f.key, f]));
  }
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
      if (c.verified) {
        const now = fresh?.get(`${item.id}:${c.field}:${c.stored}`);
        if (!now || !now.proposal || now.proposal.target.id.toLowerCase() !== c.targetId.toLowerCase()) { bad = `The evidence for "${c.stored}" has changed since the review was opened, so the proposed replacement was not applied. Reload the review to see the current evidence.`; break; }
      }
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
    outcomes.push({ ...base, status: "applied", applied: res.applied.length, previousVersion: r.expectedVersion, message: res.skipped.length ? `${res.skipped.length} selected link${res.skipped.length === 1 ? " was" : "s were"} no longer present and skipped.` : undefined });
    const detail = { version: (saved[0] as { version: number }).version, from_version: r.expectedVersion, changes: res.applied.slice(0, 12).map((c) => ({ field: c.field, from: c.stored, to: c.action === "replace" ? c.target.slug : null })) };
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

export interface DismissRequest { key: string; sig: string; target: string; stored: string }
/**
 * Remember that a reviewer dismissed (or wants to reconsider) a proposal. Stored in the audit log only: no content record changes,
 * no version is created and nothing is published. A dismissal holds while the evidence is the same (`sig`).
 */
export async function setRepairDismissed(items: DismissRequest[], dismissed: boolean): Promise<ActionResult<{ saved: number }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const list = (Array.isArray(items) ? items : []).filter((i) => i && typeof i.key === "string" && /^[0-9a-f-]{36}:[a-z_]+:[a-z0-9-]+$/i.test(i.key) && typeof i.sig === "string" && i.sig.length <= 600 && /^[a-z_]+\/[a-z0-9-]+$/.test(i.target ?? "")).slice(0, 200);
  if (!list.length) return fail("Nothing was selected.", "validation");
  let saved = 0;
  for (const i of list) {
    const { error } = await sb.rpc("cms_audit_log", { p_action: dismissed ? "content.repair_dismiss" : "content.repair_reconsider", p_target: i.target, p_detail: { key: i.key, sig: i.sig, stored: String(i.stored ?? "").slice(0, 120) } });
    if (error) return fail(saved ? `${saved} saved, then the rest could not be saved. Reload and try again.` : friendlyDbError(error).error, "unavailable");
    saved++;
  }
  return { ok: true, data: { saved } };
}
