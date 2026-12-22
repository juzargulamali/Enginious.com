"use server";

import { MAX_BATCH, planRedirects, type BatchPlan } from "@/lib/cms/redirect-batch";
import { loadBatchContext } from "@/lib/cms/redirect-context";
import { revalidatePath } from "next/cache";
import { supabaseUser } from "@/lib/supabase/server";
import { AuthError, assertStaff } from "@/lib/cms/auth";
import { fail, friendlyDbError, type ActionResult } from "@/lib/cms/result";

const authFail = (e: unknown) => {
  if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "You do not have permission to do that.", e.kind);
  throw e;
};

export async function saveRedirect(input: { id?: string; source: string; target: string; status: number; enabled: boolean; note?: string }): Promise<ActionResult> {
  let staff;
  try { staff = await assertStaff(); } catch (e) { return authFail(e); }
  const source = (input.source ?? "").trim();
  const target = (input.target ?? "").trim();
  const errors: Record<string, string> = {};
  if (!/^\/[A-Za-z0-9/_.~%-]*$/.test(source) || source.length > 200) errors.source = "Start with / and use only letters, numbers and - _ . ~ / %.";
  if (/^\/(admin|api|_next)(\/|$)/.test(source)) errors.source = "Admin, API and internal paths cannot be redirected.";
  const internal = /^\/[A-Za-z0-9/_.~%?=&#-]*$/.test(target) && !target.startsWith("//");
  const external = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?(\/[^\s@\\]*)?$/.test(target);
  if (!internal && !external) errors.target = "Use a path on this site (starting with a single /) or a plain https:// address (no @ or backslashes).";
  if (![301, 302, 307, 308].includes(input.status)) errors.status = "Choose a redirect type.";
  if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", "validation", errors);
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const row = { source_path: source.length > 1 ? source.replace(/\/+$/, "") : source, target, status_code: input.status, enabled: input.enabled, note: (input.note ?? "").slice(0, 300) || null };
  const { error } = input.id ? await sb.from("redirects").update(row).eq("id", input.id) : await sb.from("redirects").insert({ ...row, created_by: staff.id });
  if (error) {
    const f = friendlyDbError(error);
    return fail(f.code === "conflict" ? "A redirect from that address already exists." : f.error, f.code, f.code === "conflict" ? { source: "Already exists." } : /target|host|loop|itself/i.test(f.error) ? { target: f.error } : undefined);
  }
  revalidatePath("/admin/redirects");
  return { ok: true };
}

export async function deleteRedirect(id: string): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { error } = await sb.from("redirects").delete().eq("id", id);
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  revalidatePath("/admin/redirects");
  return { ok: true };
}

/** Dry run: read-only, checked against the database as it is now. Creates nothing. */
export async function previewRedirects(text: string): Promise<{ ok: true; plan: BatchPlan } | { ok: false; error: string }> {
  try { await assertStaff(); } catch (e) { const r = authFail(e); return { ok: false, error: r.error }; }
  if (typeof text !== "string" || text.length > 40000) return { ok: false, error: "Check the batch size." };
  const sb = await supabaseUser();
  if (!sb) return { ok: false, error: "The CMS is not connected to its database." };
  const ctx = await loadBatchContext(sb);
  if (!ctx) return { ok: false, error: "Could not read the current redirects and pages. Try again." };
  return { ok: true, plan: planRedirects(text, ctx) };
}

/** Creates DISABLED 301 rules only, after checking the whole batch again against the database. One insert: all rows or none. */
export async function stageRedirects(text: string): Promise<ActionResult> {
  let staff;
  try { staff = await assertStaff(); } catch (e) { return authFail(e); }
  if (typeof text !== "string" || text.length > 40000) return fail("Check the batch size.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("Database unavailable.", "unavailable");
  const ctx = await loadBatchContext(sb);
  if (!ctx) return fail("Could not read the current redirects and pages. Nothing was saved.", "unavailable");
  const plan = planRedirects(text, ctx);
  if (!plan.ok) return fail(plan.tooMany ? `Use at most ${MAX_BATCH} rows.` : plan.rows.length ? `${plan.invalid} of ${plan.rows.length} rows need attention. Nothing was saved.` : "Paste at least one row.", "validation");
  const { error } = await sb.from("redirects").insert(plan.rows.map((r) => ({
    source_path: r.source, target: r.target, status_code: 301, enabled: false, note: r.note || null, created_by: staff.id,
  })));
  if (error) return fail("Could not save the batch (a rule may have been added meanwhile). Nothing was saved. Check it again.", "validation");
  revalidatePath("/admin/redirects");
  return { ok: true };
}
