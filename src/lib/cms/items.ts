import "server-only";
import { supabaseUser } from "@/lib/supabase/server";
import type { ContentType } from "./schema";

export type Status = "draft" | "published" | "archived";

export interface ItemRow {
  id: string;
  type: ContentType;
  locale: string;
  slug: string;
  title: string;
  status: Status;
  draft: Record<string, unknown>;
  sort_order: number;
  featured: boolean;
  version: number;
  published_version: number | null;
  published_at: string | null;
  updated_at: string;
  created_at: string;
  updated_by: string | null;
}
export type ItemListRow = Omit<ItemRow, "draft"> & { draft: Record<string, unknown> };

export interface RevisionRow {
  id: number;
  kind: "draft" | "published";
  version: number;
  title: string;
  slug: string;
  created_at: string;
  created_by: string | null;
}

const LIST_COLUMNS = "id,type,locale,slug,title,status,draft,sort_order,featured,version,published_version,published_at,updated_at,created_at,updated_by";

export interface ListQuery {
  type: ContentType;
  status?: Status | "all" | "pending";
  q?: string;
  page?: number;
  pageSize?: number;
  sort?: "updated" | "created" | "title" | "order";
}

export async function listItems(q: ListQuery): Promise<{ rows: ItemListRow[]; count: number; error?: string }> {
  const sb = await supabaseUser();
  if (!sb) return { rows: [], count: 0, error: "not_configured" };
  const pageSize = Math.min(Math.max(q.pageSize ?? 20, 5), 100);
  const page = Math.max(q.page ?? 1, 1);
  let query = sb.from("content_items").select(LIST_COLUMNS, { count: "exact" }).eq("type", q.type);
  if (q.status && q.status !== "all" && q.status !== "pending") query = query.eq("status", q.status);
  if (q.status === "all" || !q.status) query = query.neq("status", "archived");
  const term = (q.q ?? "").trim().replace(/[%*,()]/g, " ").slice(0, 80);
  if (term) query = query.or(`title.ilike.*${term}*,slug.ilike.*${term}*`);
  if (q.sort === "title") query = query.order("title", { ascending: true });
  else if (q.sort === "order") query = query.order("sort_order", { ascending: true }).order("title", { ascending: true });
  else if (q.sort === "created") query = query.order("created_at", { ascending: false }).order("sort_order", { ascending: true }).order("title", { ascending: true });
  else query = query.order("updated_at", { ascending: false }).order("created_at", { ascending: false }).order("title", { ascending: true });
  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) return { rows: [], count: 0, error: error.message };
  let rows = (data ?? []) as ItemListRow[];
  if (q.status === "pending") rows = rows.filter((r) => r.status === "published" && r.published_version !== r.version);
  return { rows, count: count ?? rows.length };
}

export interface ListFilters { /** Exact match on a draft field, e.g. { region: "ksa" }. "" matches records where the field is empty. */ where?: Record<string, string>; /** A list field of the draft must contain this value, e.g. { tags: "sports" }. */ has?: Record<string, string>; featured?: boolean; ids?: ReadonlySet<string> }

/**
 * The same list with filters the database query cannot express simply (a field inside the draft, a set of ids from Content Health).
 * Reads the whole type in pages of 1,000 and filters, sorts and pages in memory; `complete: false` means the list may be partial.
 */
export async function listItemsFiltered(q: ListQuery, f: ListFilters): Promise<{ rows: ItemListRow[]; count: number; error?: string; complete: boolean }> {
  const sb = await supabaseUser();
  if (!sb) return { rows: [], count: 0, error: "not_configured", complete: false };
  const { readAll } = await import("./media-list");
  const all = await readAll<ItemListRow>((a, b) => sb.from("content_items").select(LIST_COLUMNS).eq("type", q.type).order("id", { ascending: true }).range(a, b));
  const term = (q.q ?? "").trim().toLowerCase();
  let rows = all.rows.filter((r) => {
    if (q.status === "pending") { if (!(r.status === "published" && r.published_version !== r.version)) return false; }
    else if (q.status && q.status !== "all") { if (r.status !== q.status) return false; }
    else if (r.status === "archived") return false;
    if (term && !`${r.title} ${r.slug}`.toLowerCase().includes(term)) return false;
    if (f.featured !== undefined && r.featured !== f.featured) return false;
    if (f.ids && !f.ids.has(r.id)) return false;
    for (const [k, v] of Object.entries(f.where ?? {})) { const have = typeof r.draft?.[k] === "string" ? (r.draft[k] as string) : ""; if (have !== v) return false; }
    for (const [k, v] of Object.entries(f.has ?? {})) { const list = r.draft?.[k]; if (!Array.isArray(list) || !list.includes(v)) return false; }
    return true;
  });
  const t = (x: string) => new Date(x).getTime();
  rows = rows.sort(q.sort === "title" ? (a, b) => a.title.localeCompare(b.title) : q.sort === "order" ? (a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title) : q.sort === "created" ? (a, b) => t(b.created_at) - t(a.created_at) : (a, b) => t(b.updated_at) - t(a.updated_at));
  const pageSize = Math.min(Math.max(q.pageSize ?? 20, 5), 100), page = Math.max(q.page ?? 1, 1);
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize), count: rows.length, complete: all.complete };
}

/** Light rows of one type (no draft): for duplicate detection and the public order preview. */
export async function typeOutline(type: ContentType): Promise<{ id: string; title: string; slug: string; status: Status; sort_order: number; featured: boolean; version: number; published_version: number | null }[]> {
  const sb = await supabaseUser();
  if (!sb) return [];
  const { data } = await sb.from("content_items").select("id,title,slug,status,sort_order,featured,version,published_version").eq("type", type).neq("status", "archived").order("sort_order", { ascending: true }).order("title", { ascending: true }).limit(1000);
  return (data ?? []) as never;
}

export async function getItem(id: string): Promise<ItemRow | null> {
  const sb = await supabaseUser();
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from("content_items").select(LIST_COLUMNS).eq("id", id).maybeSingle();
  return (data as ItemRow | null) ?? null;
}

export async function getRevisions(id: string): Promise<RevisionRow[]> {
  const sb = await supabaseUser();
  if (!sb) return [];
  const { data } = await sb.from("content_revisions").select("id,kind,version,title,slug,created_at,created_by").eq("item_id", id).order("id", { ascending: false }).limit(40);
  return (data ?? []) as RevisionRow[];
}

/** Titles of items of the given types, for reference pickers (refs fields). */
export async function listOptions(type: ContentType): Promise<{ id: string; slug: string; title: string; status: Status }[]> {
  const sb = await supabaseUser();
  if (!sb) return [];
  const { data } = await sb.from("content_items").select("id,slug,title,status").eq("type", type).neq("status", "archived").order("title").limit(500);
  return (data ?? []) as { id: string; slug: string; title: string; status: Status }[];
}

export interface Counts { total: number; draft: number; published: number; pending: number; archived: number }

/** Dashboard counts per type, computed from compact rows. */
export async function countsByType(): Promise<Record<string, Counts>> {
  const sb = await supabaseUser();
  const out: Record<string, Counts> = {};
  if (!sb) return out;
  const { data } = await sb.from("content_items").select("type,status,version,published_version").limit(5000);
  for (const r of (data ?? []) as { type: string; status: Status; version: number; published_version: number | null }[]) {
    const c = (out[r.type] ??= { total: 0, draft: 0, published: 0, pending: 0, archived: 0 });
    c.total++;
    if (r.status === "draft") c.draft++;
    else if (r.status === "archived") c.archived++;
    else { c.published++; if (r.published_version !== r.version) c.pending++; }
  }
  return out;
}

export async function recentEdits(limit = 8): Promise<Pick<ItemRow, "id" | "type" | "title" | "slug" | "status" | "updated_at" | "updated_by">[]> {
  const sb = await supabaseUser();
  if (!sb) return [];
  const { data } = await sb.from("content_items").select("id,type,title,slug,status,updated_at,updated_by").order("updated_at", { ascending: false }).limit(limit);
  return (data ?? []) as never;
}
