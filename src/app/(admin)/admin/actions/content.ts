"use server";

import { readSlugEvidence } from "@/lib/cms/slug-evidence";
import { revalidatePath, updateTag } from "next/cache";
import { supabaseUser } from "@/lib/supabase/server";
import { AuthError, assertAdministrator, assertStaff } from "@/lib/cms/auth";
import { cleanData, SLUG_RE, slugify, typeDef, type Data } from "@/lib/cms/schema";
import { fail, friendlyDbError, type ActionResult } from "@/lib/cms/result";
import { getItem } from "@/lib/cms/items";
import { liveTechCategories, publishErrors, type PublishCheckClient } from "@/lib/cms/publish-check";
import { resolveTechCategories, resolveTechTags } from "@/content/technologies";
import { bindLookups, bindRefIds, newInvalidRefs, refFieldsOf, refIdsOf, storedSlugs, type TargetLite } from "@/lib/cms/refs";
import { CONTENT_TYPES, type ContentType } from "@/lib/cms/schema";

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
  const { data, error } = await sb.from("content_items").insert({ type: def.type, slug, title, draft: {}, sort_order: 0, featured: false }).select("id").single();
  if (error) {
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

export async function saveDraft(p: SavePayload): Promise<ActionResult<{ version: number; updatedAt: string }>> {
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
  const { data, errors: fieldErrors } = cleanData(def, p.data);
  Object.assign(errors, fieldErrors);
  if (Object.keys(errors).length) return fail("Some fields need attention before this can be saved.", "validation", errors);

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
  return { ok: true, data: { version: rows[0].version as number, updatedAt: rows[0].updated_at as string } };
}

type Sb = NonNullable<Awaited<ReturnType<typeof supabaseUser>>>;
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

export async function restoreRevision(id: string, revisionId: number): Promise<ActionResult> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { error } = await sb.rpc("cms_restore_revision", { p_id: id, p_revision_id: revisionId });
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  return { ok: true };
}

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

/** Apply the current order and featured flags of already-published items to the live site (does not publish text edits). */
export async function applyOrder(type: string): Promise<ActionResult<{ changed: number }>> {
  try { await assertStaff(); } catch (e) { return authFail(e); }
  const def = typeDef(type);
  if (!def) return fail("Unknown content type.", "validation");
  const sb = await supabaseUser();
  if (!sb) return fail("The CMS is not connected to its database.", "unavailable");
  const { data, error } = await sb.rpc("cms_apply_order", { p_type: def.type });
  if (error) { const f = friendlyDbError(error); return fail(f.error, f.code); }
  refreshPublic();
  return { ok: true, data: { changed: Number(data) || 0 } };
}

export interface BulkResult { id: string; title: string; ok: boolean; message?: string }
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
  if (ids.length > 50) return fail("Select at most 50 records at a time.", "validation");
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
  return { ok: true, data: { results } };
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
  const rows = (Array.isArray(input.tags) ? input.tags : []).slice(0, 40).map((t) => ({ label: String(t.label ?? "").trim(), ...(t.key ? { key: String(t.key) } : {}), ...(t.retired ? { retired: true } : {}) }));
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
