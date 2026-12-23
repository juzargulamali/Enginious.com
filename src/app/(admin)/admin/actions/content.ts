"use server";


import { followRenames, saveFigures } from "@/lib/company-figures";
import { savePrivacy } from "@/lib/privacy-text";
import { FIT_SPACES, finderDefaultDraft, resolveFinder } from "@/lib/finder";
import { readSlugEvidence } from "@/lib/cms/slug-evidence";
import { revalidatePath, updateTag } from "next/cache";
import { supabaseUser } from "@/lib/supabase/server";
import { AuthError, assertAdministrator, assertStaff } from "@/lib/cms/auth";
import { cleanData, SLUG_RE, slugify, typeDef, type Data } from "@/lib/cms/schema";
import { fail, friendlyDbError, type ActionResult } from "@/lib/cms/result";
import { getItem } from "@/lib/cms/items";
import { remeasureDisplay } from "@/lib/cms/logo-bounds";
import { INDUSTRY_KIND, TAG_KIND, dictionaryProblems, industryOf, keepRenamedLabels, resolveIndustries } from "@/lib/cms/dictionary";
import { liveTechCategories, publishErrors, type PublishCheckClient } from "@/lib/cms/publish-check";
import { resolveTechCategories, resolveTechTags } from "@/content/technologies";
import { bindLookups, bindRefIds, newInvalidRefs, refFieldsOf, refIdsOf, storedSlugs, type TargetLite } from "@/lib/cms/refs";
import { CONTENT_TYPES, type ContentType } from "@/lib/cms/schema";
import { readAll } from "@/lib/cms/media-list";
import { BULK_MAX, bulkKind, type BulkKind } from "@/lib/cms/bulk";

const authFail = (e: unknown) => {
  if (e instanceof AuthError) return fail(e.kind === "unauthenticated" ? "Your session has expired. Sign in again." : "You do not have permission to do that.", e.kind);
  throw e;
};

/** Publishing, unpublishing and archiving change the public site: drop the cached content straight away. */
function refreshPublic() {
  updateTag("content");
  revalidatePath("/", "layout");
}

export async function createItem(input: { type: string; title: string; slug?: string }): Promise<ActionResult<{ id: string }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const def = typeDef(input.type);
  if (!def) return fail("Unknown content type.", "validation");
  const title = (input.title ?? "").trim().slice(0, 200);
  if (!title) return fail(`${def.titleLabel} is required.`, "validation", { title: `${def.titleLabel} is required.` });
  const slug = (input.slug ?? "").trim() || slugify(title);
  if (!SLUG_RE.test(slug) || slug.length > 80) return fail("The slug can only contain lowercase letters, numbers and single hyphens.", "validation", { slug: "Use lowercase letters, numbers and hyphens, for example my-new-page." });
  if (def.fixedSlugs && !def.fixedSlugs.includes(slug)) return fail(`This type only allows the slugs: ${def.fixedSlugs.join(", ")}.`, "validation", { slug: `Allowed: ${def.fixedSlugs.join(", ")}` });
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  // A new Finder record starts from the answers the owner specified, so nothing has to be retyped; every one stays editable.
  const { data, error } = await sb.from("content_items").insert({ type: def.type, slug, title, draft: def.type === "finder" ? finderDefaultDraft() : {}, sort_order: 0, featured: false }).select("id").single();
  if (error) {
    if (error.code === "23514" && (def.type === "build_stage" || def.type === "finder")) return fail("This content type needs the Phase 5 database migration, which has not been applied to this database yet (docs/cms-setup.md, section 15). Nothing was created.", "unavailable");
    const f = friendlyDbError(error);
    return fail(f.code === "conflict" ? `The slug "${slug}" is already used by another ${def.label.toLowerCase()}.` : f.error, f.code, f.code === "conflict" ? { slug: "Already in use. Choose another slug." } : undefined);
  }
  return { ok: true, data: { id: data.id as string } };
}

export interface SavePayload {
  id: string;
  expectedVersion: number;
  title: string;
  slug: string;
  data: Data;
  sortOrder?: number;
  featured?: boolean;
}

type Sb = NonNullable<Awaited<ReturnType<typeof supabaseUser>>>;
/**
 * Which records carry each tag key / belong to each industry: working copies, published copies and archived records alike
 * (an archived record can be restored, so its tags and industry still count). Null when a read failed: callers then refuse the change.
 */
async function listUsage(sb: Sb, prevSettings: Data | null | undefined): Promise<{ tags: Map<string, string[]>; industries: Map<string, string[]> } | null> {
  const [items, live] = await Promise.all([
    sb.from("content_items").select("id,type,title,status,draft").in("type", ["technology", "project"]).limit(3000),
    sb.from("content_published").select("item_id,type,title,data").in("type", ["technology", "project"]).limit(3000),
  ]);
  if (items.error || live.error) return null;
  const tags = new Map<string, string[]>(), industries = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, key: string, name: string) => { const l = m.get(key) ?? []; if (!l.includes(name)) l.push(name); m.set(key, l); };
  const list = resolveIndustries(prevSettings?.industries);
  const see = (type: string, name: string, d: Data | null | undefined) => {
    if (!d) return;
    if (type === "technology" && Array.isArray(d.tags)) for (const k of d.tags) if (typeof k === "string" && k) add(tags, k, name);
    if (type === "project") { const hit = industryOf(typeof d.sector === "string" ? d.sector : "", list); if (hit) add(industries, hit.key, name); }
  };
  const seen = new Map<string, string>();
  for (const r of (items.data ?? []) as { id: string; type: string; title: string; status: string; draft: Data | null }[]) { const name = r.status === "archived" ? `${r.title} (archived)` : r.title; seen.set(r.id, name); see(r.type, name, r.draft); }
  for (const r of (live.data ?? []) as { item_id: string; type: string; title: string; data: Data | null }[]) see(r.type, seen.get(r.item_id) ?? r.title, r.data);
  return { tags, industries };
}
/** Integrity of the two managed lists in Site settings: `prev` is what they replace, `next` the submitted rows (before any trimming). */
async function settingListErrors(sb: Sb, prev: Data | null | undefined, next: { technology_tags?: unknown; industries?: unknown }, opts: { newKeys?: boolean } = {}): Promise<Record<string, string> | null> {
  const usage = await listUsage(sb, prev);
  if (!usage) return null;
  const out: Record<string, string> = {};
  const t = dictionaryProblems(TAG_KIND, prev?.technology_tags, next.technology_tags, usage.tags, opts);
  const i = dictionaryProblems(INDUSTRY_KIND, prev?.industries, next.industries, usage.industries, opts);
  if (t.length) out.technology_tags = t.join(" ");
  if (i.length) out.industries = i.join(" ");
  return out;
}
const LISTS_UNREADABLE = "The records that use these lists could not be read, so nothing was changed. Try again in a moment.";

/** True when the database update that records administrator approvals (migration 20261223000000_site_approvals.sql) is installed. */
async function approvalsReady(sb: Sb): Promise<boolean> {
  const { data, error } = await sb.rpc("cms_site_approvals_ready");
  return !error && data === true;
}
export const APPROVALS_SETUP_MESSAGE = "Approvals are paused: the database update that records administrator approvals has not been applied here yet. Nothing was changed. Figures and wording can still be saved as drafts. Ask the person who looks after the database to apply the \"Site approvals\" update (see docs/cms-setup.md), then reload this page.";

/** What the server decided for the approval fields of Site settings, returned after every save so the editor shows exactly that. Public-safe: no fingerprints, no evidence. */
export type Authoritative = { privacy_status: string; company_figures: unknown[] };

export async function saveDraft(p: SavePayload): Promise<ActionResult<{ version: number; updatedAt: string; notes?: string[]; authoritative?: Authoritative }>> {
  
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const item = await getItem(p.id);
  if (!item) return fail("That item no longer exists.", "not_found");
  const def = typeDef(item.type)!;
  const title = (p.title ?? "").trim().slice(0, 200);
  const slug = (p.slug ?? "").trim();
  const errors: Record<string, string> = {};
  if (!title) errors.title = `${def.titleLabel} is required.`;
  if (!SLUG_RE.test(slug) || slug.length > 80) errors.slug = "Use lowercase letters, numbers and single hyphens.";
  if (def.fixedSlugs && !def.fixedSlugs.includes(slug)) errors.slug = `This type only allows: ${def.fixedSlugs.join(", ")}.`;
  let raw = p.data;
  if (def.type === "setting" && item.slug === "site") {
    // Tags and industries: a row that records still use cannot be removed or re-keyed here either (same rule as the Tag manager).
    const src = (typeof raw === "object" && raw !== null ? raw : {}) as Data;
    const listErrors = await settingListErrors(sb, item.draft, src);
    if (listErrors === null) return fail(LISTS_UNREADABLE, "unavailable");
    Object.assign(errors, listErrors);
    raw = { ...src, industries: keepRenamedLabels(item.draft?.industries, src.industries) };
  }
  const { data, errors: fieldErrors } = cleanData(def, raw);
  Object.assign(errors, fieldErrors);
  if (def.type === "technology" && !errors.tags) {
    // A tag can only be ADDED from the current tag list; tags the record already carries are kept (a retired tag stays attached).
    const had = new Set(Array.isArray(item.draft?.tags) ? (item.draft!.tags as unknown[]) : []);
    const added = (Array.isArray(data.tags) ? (data.tags as string[]) : []).filter((k) => !had.has(k));
    if (added.length) {
      const { data: st, error: stError } = await sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle();
      if (stError) return fail("The tag list could not be read, so nothing was saved. Try again in a moment.", "unavailable");
      const known = resolveTechTags((st?.draft as Data | undefined)?.technology_tags);
      const bad = added.filter((k) => { const d = known.find((x) => x.key === k); return !d || d.retired; });
      if (bad.length) errors.tags = `${bad.map((k) => `"${known.find((x) => x.key === k)?.label ?? k}"`).join(", ")} cannot be added: ${bad.length === 1 ? "it is" : "they are"} retired or no longer in the tag list. Reload the page to see the current tags.`;
    }
  }
  if (Object.keys(errors).length) return fail("Some fields need attention before this can be saved.", "validation", errors);

  // Company figures and privacy wording: approval is decided here from the stored draft, never from the browser. A save can keep an approval
  // (only while the claim is exactly the approved one) or clear it; it never grants one. Approving is a separate administrator action.
  let figureNotes: string[] = [];
  let authoritative: Authoritative | undefined;
  if (def.type === "setting" && item.slug === "site") {
    const prevD = (item.draft ?? null) as Data | null;
    const ready = await approvalsReady(sb);
    const f = saveFigures(prevD, Array.isArray(data.company_figures) ? (data.company_figures as Data[]) : [], ready);
    if (f.rows.length) data.company_figures = f.rows as unknown as Data[string]; else delete data.company_figures;
    if (Array.isArray(data._figures_evidence)) data._figures_evidence = followRenames(prevD, f.rows, data._figures_evidence) as unknown as Data[string];
    const r = savePrivacy(prevD, data, ready);
    for (const k of Object.keys(data)) if (!(k in r.data)) delete data[k];
    Object.assign(data, r.data);
    figureNotes = [...f.notes, ...r.notes];
    authoritative = { privacy_status: (data.privacy_status as string) ?? "provisional", company_figures: (data.company_figures as unknown[]) ?? [] };
  }

  // A client's logo display settings: the measured visible areas are measured again here from the stored files, never taken from the browser.
  if (def.type === "client" && data.logo_display) {
    const again = await remeasureDisplay(sb, data.logo_display, typeof data.logo === "string" ? data.logo : undefined, typeof data.logo_dark === "string" ? data.logo_dark : undefined);
    if (again) data.logo_display = again as unknown as Data[string]; else delete data.logo_display;
  }

  // Tie each link to the stable identity of its record (two batched reads; a failed read keeps the links exactly as they were sent).
  const bound = await bindLinks(sb, def.type, data, item.draft);
  const update: Record<string, unknown> = { title, slug, draft: bound };
  if (def.orderable && Number.isFinite(p.sortOrder)) update.sort_order = Math.trunc(p.sortOrder!);
  if (def.featurable && typeof p.featured === "boolean") update.featured = p.featured;
  // Optimistic concurrency: only save if nobody else changed the item since it was loaded.
  const { data: rows, error } = await sb.from("content_items").update(update).eq("id", p.id).eq("version", p.expectedVersion).select("version,updated_at");
  if (error) {
    const f = friendlyDbError(error);
    return fail(f.code === "conflict" ? `The slug "${slug}" is already used.` : f.error, f.code, f.code === "conflict" ? { slug: "Already in use. Choose another slug." } : undefined);
  }
  if (!rows || rows.length === 0) return fail("Someone else saved changes to this item after you opened it. Reload to see their version before saving yours.", "conflict");
  if (authoritative) {
    // What the database actually stored is the authority (its trigger decides approvals), not the prediction above.
    const { data: back } = await sb.from("content_items").select("draft").eq("id", p.id).maybeSingle();
    const stored = (back?.draft ?? null) as Data | null;
    if (stored) {
      const before = JSON.stringify(authoritative);
      authoritative = { privacy_status: (stored.privacy_status as string) ?? "provisional", company_figures: (stored.company_figures as unknown[]) ?? [] };
      if (JSON.stringify(authoritative) !== before) figureNotes.push("An approval was withdrawn by the database because the saved claim is not exactly what an administrator approved.");
    }
  }
  return { ok: true, data: { version: rows[0].version as number, updatedAt: rows[0].updated_at as string, ...(figureNotes.length ? { notes: figureNotes } : {}), ...(authoritative ? { authoritative } : {}) } };
}

/** The records a set of link slugs / ids could stand for: every item holding one of the slugs, plus the items with the given ids. Null when a read fails. */
async function linkTargets(sb: Sb, slugs: string[], ids: string[]): Promise<TargetLite[] | null> {
  const out = new Map<string, TargetLite>();
  for (const [col, values] of [["slug", slugs], ["id", ids]] as const) {
    for (let i = 0; i < values.length; i += 150) {
      const { data, error } = await sb.from("content_items").select("id,type,slug").in(col, values.slice(i, i + 150)).limit(2000);
      if (error) return null;
      for (const r of (data ?? []) as TargetLite[]) out.set(r.id, r);
    }
  }
  return [...out.values()];
}
async function bindLinks(sb: Sb, type: ContentType, data: Data, prev: Data | null): Promise<Data> {
  const { slugs, ids } = bindLookups(type, data);
  if (!slugs.length) return data;
  const known = await linkTargets(sb, slugs, ids);
  // A failed read binds nothing new: stored identities are kept as they were, links without one stay as text.
  if (!known) return bindRefIds(type, data, [], prev);
  const ev = await readSlugEvidence(sb, unboundPairs(type, data, prev));
  return bindRefIds(type, data, known, prev, ev);
}
/** The links that carry no identity yet (not stored with one, none supplied): the only ones whose slug history matters. */
function unboundPairs(type: ContentType, data: Data, prev: Data | null): { type: ContentType; slug: string }[] {
  const have = refIdsOf(data), before = refIdsOf(prev);
  return refFieldsOf(type).flatMap((f) => storedSlugs(data, f.key).filter((sl) => !have[f.key]?.[sl] && !before[f.key]?.[sl]).map((sl) => ({ type: f.target, slug: sl })));
}

export async function checkSlug(input: { type: string; slug: string; exceptId?: string }): Promise<{ ok: boolean; available?: boolean; message?: string }> {
  try { await assertStaff(); } catch { return { ok: false }; }
  const def = typeDef(input.type);
  if (!def) return { ok: false };
  if (!SLUG_RE.test(input.slug) || input.slug.length > 80) return { ok: true, available: false, message: "Use lowercase letters, numbers and single hyphens." };
  const sb = await supabaseUser();
  if (!sb) return { ok: false };
  const { data, error } = await sb.rpc("cms_slug_available", { p_type: def.type, p_slug: input.slug, p_locale: "en", p_except: input.exceptId ?? null });
  if (error) return { ok: false };
  return { ok: true, available: data === true, message: data === true ? undefined : "Already in use by another item of this type." };
}

export async function publishItem(id: string): Promise<ActionResult<{ version: number }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const item = await getItem(id);
  if (!item) return fail("That item no longer exists.", "not_found");
  const def = typeDef(item.type)!;
  // Same rules as the bulk reviewed-import publish. A technology's category is checked against the PUBLISHED category list.
  const checked = await publishErrors(sb as unknown as PublishCheckClient, def, item.title, item.draft);
  if (!checked.ok) return fail(checked.error, "unavailable");
  const { errors } = checked.value;
  // Site settings may not remove a category that a published technology still uses (the database applies the same rule).
  if (def.type === "setting" && item.slug === "site") {
    const live = await liveTechCategories(sb as unknown as PublishCheckClient);
    const used = await sb.from("content_published").select("title,data").eq("type", "technology").limit(1000);
    if (!live.ok || used.error) return fail("The published technologies could not be checked, so Site settings were not published. Nothing has changed. Try again in a moment.", "unavailable");
    const keep = new Set(resolveTechCategories(checked.value.data.technology_categories).map((c) => c.key));
    const blocked = live.value.filter((c) => !keep.has(c.key)).map((c) => ({ c, names: ((used.data ?? []) as { title: string; data: Data }[]).filter((t) => t.data?.category === c.key).map((t) => t.title) })).filter((x) => x.names.length);
    if (blocked.length) errors.technology_categories = blocked.map((x) => `The category "${x.c.label}" is still used by ${x.names.length} published technolog${x.names.length === 1 ? "y" : "ies"} (${x.names.slice(0, 6).join(", ")}${x.names.length > 6 ? ", ..." : ""}). Move ${x.names.length === 1 ? "it" : "them"} to another category first, or keep this category.`).join(" ");
  }
  if (def.type === "setting" && item.slug === "site") {
    // Approvals are checked by the database in the final locked publication step (cms_publish_guard: nothing goes live as approved unless an administrator
    // approved this exact saved version). Where that update is not installed the application cannot vouch for an approval, so it refuses rather than guess.
    const d = (item.draft ?? {}) as Data;
    const marked = (Array.isArray(d.company_figures) ? (d.company_figures as Data[]) : []).some((r) => r?.approved === true) || d.privacy_status === "approved";
    if (marked && !(await approvalsReady(sb))) return fail(`Not published. ${APPROVALS_SETUP_MESSAGE}`, "unavailable");
  }
  if (def.type === "setting" && item.slug === "site") {
    // Publishing may not take a tag or an industry away from records that carry it (compared with what is public now).
    const pub = await sb.from("content_published").select("data").eq("type", "setting").eq("slug", "site").maybeSingle();
    const listErrors = pub.error ? null : await settingListErrors(sb, (pub.data as { data?: Data } | null)?.data ?? null, checked.value.data, { newKeys: false });
    if (listErrors === null) return fail("The records that use the tag and industry lists could not be checked, so Site settings were not published. Nothing has changed. Try again in a moment.", "unavailable");
    Object.assign(errors, listErrors);
  }
  // Links: a publish may not put a NEW link live that points at nothing. Links that are already live are left to Content Health.
  const linkErrors = await newLinkErrors(sb, item.id, def.type, checked.value.data);
  if (linkErrors === null) return fail("The linked records could not be checked, so this was not published. Nothing has changed. Try again in a moment.", "unavailable");
  Object.assign(errors, linkErrors);
  if (Object.keys(errors).length) return fail("This cannot be published yet. Fix the highlighted fields first.", "validation", errors);
  const { data: res, error } = await sb.rpc("cms_publish", { p_id: id });
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  refreshPublic();
  return { ok: true, data: { version: (res as { version: number }).version } };
}

/** Field errors for links this publish would newly put live that match no record (by identity, slug or redirect). Null when it cannot be checked. */
async function newLinkErrors(sb: Sb, id: string, type: ContentType, draft: Data): Promise<Record<string, string> | null> {
  const fields = refFieldsOf(type);
  if (!fields.some((f) => storedSlugs(draft, f.key).length)) return {};
  const { slugs, ids } = bindLookups(type, draft);
  const [known, live, redirects, init] = await Promise.all([
    linkTargets(sb, slugs, ids),
    sb.from("content_published").select("data").eq("item_id", id).maybeSingle(),
    sb.from("redirects").select("source_path,target").eq("enabled", true).limit(3000),
    sb.rpc("cms_type_initialised"),
  ]);
  if (!known || live.error || redirects.error || init.error || !Array.isArray(init.data)) return null;
  // A target type the site still serves from built-in content has no records to check against: its links are not judged here.
  const { data: have } = await sb.from("content_items").select("type").in("type", [...new Set(fields.map((f) => f.target))]).limit(5000);
  const present = new Set(((have ?? []) as { type: ContentType }[]).map((r) => r.type));
  const unmanaged = new Set(CONTENT_TYPES.filter((t) => !present.has(t) && !(init.data as string[]).includes(t)));
  const ev = await readSlugEvidence(sb, unboundPairs(type, draft, null));
  const bad = newInvalidRefs(type, draft, ((live.data as { data?: Data } | null)?.data) ?? null, known, (redirects.data ?? []) as { source_path: string; target: string }[], unmanaged, ev);
  const out: Record<string, string> = {};
  for (const b of bad) out[b.field] = b.why === "reused"
    ? `${b.label}: the slug "${b.stored}" has belonged to more than one record, so it is not certain which one this link means. Remove it and choose the record again from the list (or decide it in Content health), then publish.`
    : `${b.label}: "${b.stored}" does not match any record (it may have been renamed or deleted). Remove it or choose the current record, then publish. Content Health can suggest the replacement.`;
  return out;
}

async function simple(fn: "cms_unpublish" | "cms_archive" | "cms_restore", id: string): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { error } = await sb.rpc(fn, { p_id: id });
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  refreshPublic();
  return { ok: true };
}
export const unpublishItem = async (id: string) => simple("cms_unpublish", id);
export const archiveItem = async (id: string) => simple("cms_archive", id);
export const restoreItem = async (id: string) => simple("cms_restore", id);

export async function restoreRevision(id: string, revisionId: number, expectedVersion?: number): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const item = await getItem(id);
  if (!item) return fail("That item no longer exists.", "not_found");
  const siteSettings = item.type === "setting" && item.slug === "site";
  // ONE database call: the restore and, for Site settings, the discarding of figure and privacy approvals happen in the same transaction (no second step).
  const { error } = await sb.rpc("cms_restore_revision", { p_id: id, p_revision_id: revisionId, ...(typeof expectedVersion === "number" ? { p_expected_version: expectedVersion } : {}) });
  if (error) {
    // Database without the update: Site settings are never restored by the old two-step path (it can leave approvals behind); other types have no approvals.
    if (isMissingFunction(error)) {
      if (siteSettings) return fail(`Restoring Site settings is paused. ${APPROVALS_SETUP_MESSAGE}`, "unavailable");
      const old = await sb.rpc("cms_restore_revision", { p_id: id, p_revision_id: revisionId });
      if (old.error) { const f = friendlyDbError(old.error); return fail(f.error, f.code); }
      return { ok: true };
    }
    const f = friendlyDbError(error); return fail(f.error, f.code);
  }
  return { ok: true };
}
const isMissingFunction = (e: { code?: string; message?: string }) => e.code === "PGRST202" || e.code === "42883" || /could not find the function|does not exist/i.test(e.message ?? "");

export async function deleteItem(id: string): Promise<ActionResult> {
  try { await assertAdministrator(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const item = await getItem(id);
  if (!item) return fail("That item no longer exists.", "not_found");
  if (typeDef(item.type)?.fixedSlugs) return fail("This item is part of the fixed site structure and cannot be deleted. Edit it instead.", "validation");
  const { data, error } = await sb.from("content_items").delete().eq("id", id).select("id");
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  if (!data?.length) return fail("You do not have permission to do that.", "forbidden");
  await sb.rpc("cms_audit_log", { p_action: "content.delete", p_target: `${item.type}/${item.slug}`, p_detail: { title: item.title } });
  refreshPublic();
  return { ok: true };
}

/** Move an item up or down within its type by swapping sort_order with its neighbour. */
export async function moveItem(id: string, direction: "up" | "down"): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const item = await getItem(id);
  if (!item) return fail("That item no longer exists.", "not_found");
  const { data } = await sb.from("content_items").select("id,sort_order,title").eq("type", item.type).neq("status", "archived").order("sort_order", { ascending: true }).order("title", { ascending: true });
  const list = (data ?? []) as { id: string; sort_order: number }[];
  const i = list.findIndex((x) => x.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  // Renumber the whole list so ties never leave an item stuck.
  const order = list.map((x) => x.id);
  [order[i], order[j]] = [order[j], order[i]];
  for (let n = 0; n < order.length; n++) {
    const target = list.find((x) => x.id === order[n])!;
    if (target.sort_order !== (n + 1) * 10) {
      const { error } = await sb.from("content_items").update({ sort_order: (n + 1) * 10 }).eq("id", order[n]);
      if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
    }
  }
  return { ok: true };
}

export async function setFeatured(id: string, featured: boolean): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { error } = await sb.from("content_items").update({ featured }).eq("id", id);
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  return { ok: true };
}

export interface OrderChange { id: string; title: string; liveRank: number; newRank: number; liveFeatured: boolean; newFeatured: boolean }
export interface OrderPreview { live: number; changes: OrderChange[]; pendingText: number; signature: string }

/** Read-only: what "apply order" would change on the live site. Only published records count; draft text is never touched. */
async function orderPreview(type: ContentType): Promise<OrderPreview | { error: string }> {
  const sb = await supabaseUser();
  if (!sb) return { error: "The CMS is not connected to its database." };
  const [items, pub] = await Promise.all([
    readAll<{ id: string; title: string; sort_order: number; featured: boolean; status: string; version: number; published_version: number | null }>((a, b) =>
      sb.from("content_items").select("id,title,sort_order,featured,status,version,published_version").eq("type", type).eq("status", "published").order("id").range(a, b)),
    readAll<{ item_id: string; sort_order: number; featured: boolean; title: string }>((a, b) => sb.from("content_published").select("item_id,sort_order,featured,title").eq("type", type).order("item_id").range(a, b)),
  ]);
  if (!items.complete || !pub.complete) return { error: "Could not read every record, so the order cannot be compared. Nothing was changed. Try again." };
  const live = new Map(pub.rows.map((r) => [r.item_id, r]));
  const rows = items.rows.filter((r) => live.has(r.id));
  const rank = (key: (r: (typeof rows)[number]) => number) => new Map([...rows].sort((x, y) => key(x) - key(y) || x.title.localeCompare(y.title) || x.id.localeCompare(y.id)).map((r, i) => [r.id, i + 1]));
  const liveRank = rank((r) => live.get(r.id)!.sort_order), newRank = rank((r) => r.sort_order);
  const changes = rows.filter((r) => live.get(r.id)!.sort_order !== r.sort_order || live.get(r.id)!.featured !== r.featured)
    .map((r) => ({ id: r.id, title: r.title, liveRank: liveRank.get(r.id)!, newRank: newRank.get(r.id)!, liveFeatured: live.get(r.id)!.featured, newFeatured: r.featured }))
    .sort((a, b) => a.newRank - b.newRank);
  const signature = changes.map((c) => `${c.id}:${c.newRank}:${c.newFeatured}`).join("|");
  return { live: rows.length, changes, pendingText: rows.filter((r) => r.published_version !== r.version).length, signature };
}

export async function previewOrder(type: string): Promise<ActionResult<OrderPreview>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const def = typeDef(type);
  if (!def) return fail("Unknown content type.", "validation");
  const r = await orderPreview(def.type);
  return "error" in r ? fail(r.error, "unavailable") : { ok: true, data: r };
}

/** Apply the order and featured flags of already-published items (never draft text). Only what the person previewed is applied. */
export async function applyOrder(type: string, reviewed?: string): Promise<ActionResult<{ changed: number }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const def = typeDef(type);
  if (!def) return fail("Unknown content type.", "validation");
  const now = await orderPreview(def.type);
  if ("error" in now) return fail(now.error, "unavailable");
  if (!now.live) return fail("No records of this type are live yet, so there is no live order to change.", "validation");
  if (typeof reviewed !== "string" || reviewed !== now.signature) return fail("The order changed since you previewed it. Nothing was applied. Review the changes again.", "conflict");
  if (!now.changes.length) return { ok: true, data: { changed: 0 } };
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data, error } = await sb.rpc("cms_apply_order", { p_type: def.type });
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  refreshPublic();
  return { ok: true, data: { changed: Number(data) || 0 } };
}

export interface BulkResult { id: string; title: string; ok: boolean; message?: string; kind?: BulkKind }
const BULK_FIELDS: Partial<Record<ContentType, string[]>> = { technology: ["category"], project: ["region"], client: ["relationship"] };

/**
 * Act on the records a person ticked, and only those. Publishing uses the same checks as the single Publish button, one record at a
 * time, and reports each result; a record that fails is left as it was and does not stop the others. Setting a field saves a new
 * draft version (it does not publish).
 */
export async function bulkUpdate(input: { type: string; ids: string[]; action: "publish" | "feature" | "unfeature" | "set" | "tag_add" | "tag_remove"; field?: string; value?: string }): Promise<ActionResult<{ results: BulkResult[] }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const def = typeDef(input.type);
  if (!def) return fail("Unknown content type.", "validation");
  const ids = [...new Set((Array.isArray(input.ids) ? input.ids : []).filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))];
  if (!ids.length) return fail("Select at least one record.", "validation");
  if (ids.length > BULK_MAX) return fail(`Select at most ${BULK_MAX} records at a time. Nothing was changed. Use a filter or the next page for the rest.`, "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data, error } = await sb.from("content_items").select("id,title,status,version,published_version,draft").eq("type", def.type).in("id", ids).limit(100);
  if (error) return fail("The selected records could not be read, so nothing was changed.", "unavailable");
  const rows = (data ?? []) as { id: string; title: string; status: string; version: number; published_version: number | null; draft: Data | null }[];
  const results: BulkResult[] = [];
  if (input.action === "publish") {
    for (const r of rows) {
      if (r.status === "archived") { results.push({ id: r.id, title: r.title, ok: false, message: "Archived: restore it first." }); continue; }
      if (r.status === "published" && r.published_version === r.version) { results.push({ id: r.id, title: r.title, ok: true, message: "Already live; nothing to publish." }); continue; }
      const res = await publishItem(r.id);
      results.push({ id: r.id, title: r.title, ok: res.ok, message: res.ok ? "Published." : `${res.error} ${Object.values(res.fieldErrors ?? {}).slice(0, 2).join(" ")}`.trim() });
    }
  } else if (input.action === "feature" || input.action === "unfeature") {
    if (!def.featurable) return fail("This content type has no featured flag.", "validation");
    const { error: e2 } = await sb.from("content_items").update({ featured: input.action === "feature" }).eq("type", def.type).in("id", rows.map((r) => r.id));
    if (e2) { const f = friendlyDbError(e2); return fail(f.error, f.code); }
    for (const r of rows) results.push({ id: r.id, title: r.title, ok: true, message: input.action === "feature" ? "Marked." : "Unmarked." });
  } else if (input.action === "tag_add" || input.action === "tag_remove") {
    // Adds or removes ONE tag on the ticked working copies. Every other tag, and every other field, is left exactly as it is.
    const field = def.fields.find((f) => f.key === "tags" && f.optionsFrom === "tech_tags");
    const key = (input.value ?? "").trim();
    if (!field) return fail("This content type has no tags.", "validation");
    if (!/^[a-z0-9-]{1,40}$/.test(key)) return fail("Choose a tag.", "validation");
    if (input.action === "tag_add") {
      const { data: st } = await sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle();
      const known = resolveTechTags((st?.draft as Data | undefined)?.technology_tags).find((t) => t.key === key);
      if (!known || known.retired) return fail("That tag is not in the tag list, or it is retired. Nothing was changed.", "validation");
    }
    for (const r of rows) {
      if (r.status === "archived") { results.push({ id: r.id, title: r.title, ok: false, message: "Archived: restore it first." }); continue; }
      const have = Array.isArray(r.draft?.tags) ? (r.draft!.tags as unknown[]).filter((x): x is string => typeof x === "string") : [];
      const next = input.action === "tag_add" ? (have.includes(key) ? have : [...have, key]) : have.filter((x) => x !== key);
      if (next.length === have.length) { results.push({ id: r.id, title: r.title, ok: true, message: input.action === "tag_add" ? "Already had this tag; unchanged." : "Did not have this tag; unchanged." }); continue; }
      const { data: cleaned, errors } = cleanData(def, { ...(r.draft ?? {}), tags: next });
      if (Object.keys(errors).length) { results.push({ id: r.id, title: r.title, ok: false, message: "This record has other fields that need attention; open it in the editor." }); continue; }
      const { data: saved, error: e3 } = await sb.from("content_items").update({ draft: cleaned }).eq("id", r.id).eq("version", r.version).select("version");
      results.push(e3 ? { id: r.id, title: r.title, ok: false, message: friendlyDbError(e3).error } : !saved?.length ? { id: r.id, title: r.title, ok: false, message: "Changed by someone else at the same moment; left untouched." } : { id: r.id, title: r.title, ok: true, message: r.status === "published" ? "Saved as an unpublished edit (not live yet)." : "Saved." });
    }
  } else {
    const field = def.fields.find((f) => f.key === input.field);
    if (!field || !BULK_FIELDS[def.type]?.includes(field.key)) return fail("That field cannot be set in bulk.", "validation");
    const value = (input.value ?? "").trim();
    for (const r of rows) {
      const { data: cleaned, errors } = cleanData(def, { ...(r.draft ?? {}), [field.key]: value });
      if (errors[field.key]) { results.push({ id: r.id, title: r.title, ok: false, message: errors[field.key] }); continue; }
      if (Object.keys(errors).length) { results.push({ id: r.id, title: r.title, ok: false, message: "This record has other fields that need attention; open it in the editor." }); continue; }
      const { data: saved, error: e3 } = await sb.from("content_items").update({ draft: cleaned }).eq("id", r.id).eq("version", r.version).select("version");
      results.push(e3 ? { id: r.id, title: r.title, ok: false, message: friendlyDbError(e3).error } : !saved?.length ? { id: r.id, title: r.title, ok: false, message: "Changed by someone else at the same moment; left untouched." } : { id: r.id, title: r.title, ok: true, message: r.status === "published" ? "Saved as an unpublished edit." : "Saved." });
    }
  }
  for (const id of ids) if (!rows.some((r) => r.id === id)) results.push({ id, title: "(not found)", ok: false, message: "This record no longer exists." });
  await sb.rpc("cms_audit_log", { p_action: `content.bulk_${input.action}`, p_target: def.type, p_detail: { selected: ids.length, ok: results.filter((r) => r.ok).length, field: input.field ?? null, value: input.value ?? null } });
  return { ok: true, data: { results: results.map((r) => ({ ...r, kind: bulkKind(r) })) } };
}

/**
 * Central tag management: replace the tag list in the WORKING COPY of Site settings. Nothing is published here; visitors see a
 * change only after Site settings is published. Keys are never rewritten for existing rows, so a rename cannot break a record.
 */
export async function saveTechnologyTags(input: { tags: { label: string; key?: string; retired?: boolean }[]; expectedVersion: number }): Promise<ActionResult<{ version: number }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const def = typeDef("setting")!;
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data: row, error } = await sb.from("content_items").select("id,draft,version").eq("type", "setting").eq("slug", "site").maybeSingle();
  if (error) return fail("Site settings could not be read, so nothing was changed.", "unavailable");
  if (!row) return fail("Site settings has not been saved in the CMS yet. Open Site settings, save it once, then return here.", "validation");
  if (row.version !== input.expectedVersion) return fail("Site settings was changed by someone else since this page was opened. Reload the page and try again.", "conflict");
  // The interface disables Delete for a tag in use; the server decides independently, against the records as they are NOW.
  const listErrors = await settingListErrors(sb, row.draft as Data | null, { technology_tags: input.tags, industries: (row.draft as Data | null)?.industries });
  if (listErrors === null) return fail(LISTS_UNREADABLE, "unavailable");
  if (listErrors.technology_tags) return fail(listErrors.technology_tags, "validation");
  const rows = (Array.isArray(input.tags) ? input.tags : []).map((t) => ({ label: String(t.label ?? "").trim(), ...(t.key ? { key: String(t.key) } : {}), ...(t.retired ? { retired: true } : {}) }));
  if (rows.some((t) => !t.label)) return fail("Every tag needs a name.", "validation");
  const { data: cleaned, errors } = cleanData(def, { ...((row.draft as Data | null) ?? {}), technology_tags: rows });
  const tagError = Object.entries(errors).find(([k]) => k.startsWith("technology_tags"));
  if (tagError) return fail(tagError[1], "validation");
  if (Object.keys(errors).length) return fail("Site settings has other fields that need attention; open Site settings to correct them first.", "validation");
  const { data: saved, error: e2 } = await sb.from("content_items").update({ draft: cleaned }).eq("id", row.id).eq("version", row.version).select("version");
  if (e2) { const f = friendlyDbError(e2); return fail(f.error, f.code); }
  if (!saved?.length) return fail("Site settings was changed at the same moment; nothing was saved. Reload and try again.", "conflict");
  await sb.rpc("cms_audit_log", { p_action: "content.tags_save", p_target: "setting/site", p_detail: { tags: rows.length, retired: rows.filter((t) => t.retired).length } });
  revalidatePath("/admin/tags");
  return { ok: true, data: { version: (saved[0] as { version: number }).version } };
}

/**
 * Industries page: put a sector text that projects already carry into the managed list, either as a NEW industry or as another
 * spelling of an existing one. Only the working copy of Site settings changes; no project record is edited, nothing is published.
 */
export async function mapIndustryValue(input: { value: string; toKey: string | null; expectedVersion: number }): Promise<ActionResult<{ version: number }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const def = typeDef("setting")!;
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const value = String(input.value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!value) return fail("There is no industry text to add.", "validation");
  const { data: row, error } = await sb.from("content_items").select("id,draft,version").eq("type", "setting").eq("slug", "site").maybeSingle();
  if (error) return fail("Site settings could not be read, so nothing was changed.", "unavailable");
  if (!row) return fail("Site settings has not been saved in the CMS yet. Open Site settings, save it once, then return here.", "validation");
  if (row.version !== input.expectedVersion) return fail("Site settings was changed since this page was opened. Reload the page and try again.", "conflict");
  const draft = (row.draft as Data | null) ?? {};
  const list = resolveIndustries(draft.industries);
  const already = industryOf(value, list);
  if (already) return fail(`"${value}" already belongs to "${already.label}". Reload the page to see the current list.`, "conflict");
  const current = (Array.isArray(draft.industries) ? draft.industries : []) as Record<string, unknown>[];
  let next: Record<string, unknown>[];
  if (input.toKey === null) {
    if (list.length >= INDUSTRY_KIND.max) return fail(`The list already holds ${INDUSTRY_KIND.max} industries, which is the most it can hold.`, "validation");
    next = [...current, { label: value }];
  } else {
    const target = list.find((i) => i.key === input.toKey);
    if (!target) return fail("That industry is no longer in the list. Reload the page and choose again.", "conflict");
    const aliases = [...target.aliases, value].join(", ");
    if (aliases.length > 300) return fail(`"${target.label}" already holds as many other spellings as fit. Correct the Industry text on the projects instead.`, "validation");
    next = current.map((r) => (resolveIndustries([r])[0]?.key === target.key ? { ...r, aliases } : r));
  }
  const { data: cleaned, errors } = cleanData(def, { ...draft, industries: next });
  const own = Object.entries(errors).find(([k]) => k.startsWith("industries"));
  if (own) return fail(own[1], "validation");
  if (Object.keys(errors).length) return fail("Site settings has other fields that need attention; open Site settings to correct them first.", "validation");
  const { data: saved, error: e2 } = await sb.from("content_items").update({ draft: cleaned }).eq("id", row.id).eq("version", row.version).select("version");
  if (e2) { const f = friendlyDbError(e2); return fail(f.error, f.code); }
  if (!saved?.length) return fail("Site settings was changed at the same moment; nothing was saved. Reload and try again.", "conflict");
  await sb.rpc("cms_audit_log", { p_action: "content.industry_map", p_target: "setting/site", p_detail: { mode: input.toKey === null ? "add" : "alias" } });
  revalidatePath("/admin/industries");
  return { ok: true, data: { version: (saved[0] as { version: number }).version } };
}

const FIT_FIELDS = ["fit_events", "fit_objectives", "fit_preferences", "fit_spaces"] as const;
export type FitField = (typeof FIT_FIELDS)[number];
/**
 * Bulk suitability editing (Finder preview and suitability): replaces ONE suitability list on each given technology's working copy.
 * Version-checked per record, validated like the editor, nothing is published. Values must be answers of the current Finder working
 * copy (or the fixed space sizes), so a stale page cannot write a key that no longer exists.
 */
export async function saveSuitability(input: { field: string; rows: { id: string; version: number; values: string[] }[] }): Promise<ActionResult<{ results: BulkResult[] }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const field = FIT_FIELDS.find((f) => f === input.field);
  if (!field) return fail("Unknown suitability list.", "validation");
  const rows = (Array.isArray(input.rows) ? input.rows : []).filter((r) => r && typeof r.id === "string" && /^[0-9a-f-]{36}$/i.test(r.id) && Number.isInteger(r.version) && Array.isArray(r.values));
  if (!rows.length) return fail("Nothing to save.", "validation");
  if (rows.length > 200) return fail("Save at most 200 technologies at a time.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const def = typeDef("technology")!;
  const { data: fr, error: fe } = await sb.from("content_items").select("draft").eq("type", "finder").eq("slug", "experience-finder").maybeSingle();
  if (fe) return fail("The Experience Finder answers could not be read, so nothing was saved. Try again in a moment.", "unavailable");
  const cfg = resolveFinder(fr?.draft as Data | undefined);
  const allowed = new Set(field === "fit_spaces" ? FIT_SPACES : (field === "fit_events" ? cfg.events : field === "fit_objectives" ? cfg.objectives : cfg.preferences).filter((x) => !x.neutral).map((x) => x.key));
  const { data, error } = await sb.from("content_items").select("id,title,status,version,draft").eq("type", "technology").in("id", rows.map((r) => r.id)).limit(300);
  if (error) return fail("The technologies could not be read, so nothing was changed.", "unavailable");
  const byId = new Map(((data ?? []) as { id: string; title: string; status: string; version: number; draft: Data | null }[]).map((r) => [r.id, r]));
  const results: BulkResult[] = [];
  for (const r of rows) {
    const it = byId.get(r.id);
    if (!it) { results.push({ id: r.id, title: "(missing)", ok: false, message: "No longer exists." }); continue; }
    if (it.status === "archived") { results.push({ id: it.id, title: it.title, ok: false, message: "Archived: restore it first." }); continue; }
    if (it.version !== r.version) { results.push({ id: it.id, title: it.title, ok: false, message: "Changed by someone else since this page was opened; left untouched. Reload and try again." }); continue; }
    const values = [...new Set(r.values.filter((v): v is string => typeof v === "string"))];
    // Keys the record already carries are kept even if the answer was since removed; only NEW keys must be in the current list.
    const had = new Set(Array.isArray(it.draft?.[field]) ? (it.draft![field] as unknown[]) : []);
    if (values.some((v) => !allowed.has(v) && !had.has(v))) { results.push({ id: it.id, title: it.title, ok: false, message: "An answer on this page is no longer in the Finder's list. Reload the page." }); continue; }
    const { data: cleaned, errors } = cleanData(def, { ...(it.draft ?? {}), [field]: values });
    if (Object.keys(errors).length) { results.push({ id: it.id, title: it.title, ok: false, message: "This record has other fields that need attention; open it in the editor." }); continue; }
    const { data: saved, error: e3 } = await sb.from("content_items").update({ draft: cleaned }).eq("id", it.id).eq("version", it.version).select("version");
    results.push(e3 ? { id: it.id, title: it.title, ok: false, message: friendlyDbError(e3).error } : !saved?.length ? { id: it.id, title: it.title, ok: false, message: "Changed by someone else at the same moment; left untouched." } : { id: it.id, title: it.title, ok: true, message: it.status === "published" ? "Saved as an unpublished edit (not live yet)." : "Saved." });
  }
  revalidatePath("/admin/finder");
  return { ok: true, data: { results: results.map((r) => ({ ...r, kind: bulkKind(r) })) } };
}


/** Explicit administrator approval of ONE saved company figure or of the saved privacy wording, on the exact saved version the administrator saw. Never part of a save. */
export async function approveSetting(input: { id: string; expectedVersion: number; kind: "privacy" | "figure"; rowId?: string }): Promise<ActionResult<{ version: number; authoritative: Authoritative }>> {
  let staff;
  try { staff = await assertStaff(); } catch (e) { return authFail(e); }
  if (staff.role !== "administrator") return fail("Only an administrator can approve this.", "forbidden");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data, error } = await sb.rpc("cms_approve_site_setting", { p_id: input.id, p_expected_version: input.expectedVersion, p_kind: input.kind, p_row_id: input.rowId ?? null });
  if (error) {
    if (isMissingFunction(error)) return fail(APPROVALS_SETUP_MESSAGE, "unavailable");
    const f = friendlyDbError(error); return fail(f.error, f.code);
  }
  const r = (data ?? {}) as { version?: number; privacy_status?: string; company_figures?: unknown[] };
  if (typeof r.version !== "number") return fail("The approval could not be confirmed. Reload and check before publishing.", "unavailable");
  return { ok: true, data: { version: r.version, authoritative: { privacy_status: r.privacy_status ?? "provisional", company_figures: r.company_figures ?? [] } } };
}
