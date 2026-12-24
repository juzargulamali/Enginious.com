import "server-only";
import { supabaseUser } from "@/lib/supabase/server";
import { IMAGES } from "@/content/images";
import { publicUrl, variantUrl } from "@/lib/media";
import type { MediaOption } from "@/components/admin/fields/types";
import { mediaUsage, type MediaUsage, type UsageItem } from "./media-usage";
import { TYPE_DEFS, type Data } from "./schema";

/** One library row as staff see it. `content_hash` exists only once the media_phase2 migration is applied. */
export interface MediaRow {
  id: string; kind: string; status: string; published: boolean; visibility: string; alt: string; title: string | null; caption: string | null;
  credit: string | null; source_url: string | null; licence: string | null; focal_x: number; focal_y: number; width: number | null; height: number | null;
  bytes: number | null; mime: string | null; original_name: string | null; original_path: string | null; storage_path: string; variants: number[] | null;
  created_at: string; updated_at: string; content_hash?: string | null;
}

const PAGE = 1000; // the database API returns at most 1000 rows per request, whatever limit is asked for
/**
 * Read a whole table by asking for page after page until a short page arrives. `complete: false` means a request failed (or the
 * safety ceiling was hit) and the rows are only PART of the table: callers must say so instead of presenting them as everything.
 */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>, ceiling = 50_000): Promise<{ rows: T[]; complete: boolean }> {
  const rows: T[] = [];
  for (let from = 0; from < ceiling; from += PAGE) {
    let res: { data: unknown; error: unknown };
    try { res = await page(from, from + PAGE - 1); } catch { return { rows, complete: false }; }
    if (res.error || !Array.isArray(res.data)) return { rows, complete: false };
    rows.push(...(res.data as T[]));
    if (res.data.length < PAGE) return { rows, complete: true };
  }
  return { rows, complete: false };
}

/** Every media row, newest first. (`select *` on purpose: a column added by a later migration simply appears when it exists.) */
export async function loadMediaRows(): Promise<{ rows: MediaRow[]; complete: boolean }> {
  const sb = await supabaseUser();
  if (!sb) return { rows: [], complete: false };
  return readAll<MediaRow>((from, to) => sb.from("media_assets").select("*").order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to));
}

/** Every content record with its working copy and its live copy, for the usage index. Two table reads in total, however many assets there are. */
export async function loadUsageItems(): Promise<{ items: UsageItem[]; complete: boolean }> {
  const sb = await supabaseUser();
  if (!sb) return { items: [], complete: false };
  const [items, live] = await Promise.all([
    readAll<{ id: string; type: string; slug: string; title: string; status: string; draft: Data | null }>((from, to) => sb.from("content_items").select("id,type,slug,title,status,draft").order("id", { ascending: true }).range(from, to)),
    readAll<{ item_id: string; data: Data | null }>((from, to) => sb.from("content_published").select("item_id,data").order("item_id", { ascending: true }).range(from, to)),
  ]);
  const liveById = new Map(live.rows.map((r) => [r.item_id, r.data]));
  return { items: items.rows.map((i) => ({ ...i, live: liveById.get(i.id) ?? null })), complete: items.complete && live.complete };
}

export interface Library { media: MediaRow[]; mediaComplete: boolean; usage: MediaUsage; usageComplete: boolean }
/** The library and where everything is used, in three table reads. */
export async function loadLibrary(): Promise<Library> {
  const [m, c] = await Promise.all([loadMediaRows(), loadUsageItems()]);
  return { media: m.rows, mediaComplete: m.complete, usage: mediaUsage(c.items, TYPE_DEFS, m.rows.map((r) => r.id)), usageComplete: c.complete };
}

/** Media the editors can pick from: the library (RLS: staff see everything) plus the built-in registered photos. */
export async function listMediaOptions(): Promise<MediaOption[]> {
  const out: MediaOption[] = [];
  const { rows } = await loadMediaRows(); // every row: the picker must not silently lose the oldest files
  for (const m of rows) out.push({ id: m.id, alt: m.alt, kind: m.kind, status: m.status, visibility: m.visibility, title: m.title ?? "", thumb: m.kind === "document" || m.visibility !== "public" ? null : variantUrl(m, 480),
    width: m.width, height: m.height, src: m.kind === "document" || m.visibility !== "public" ? null : publicUrl("media", m.storage_path), widths: (m.variants && m.variants.length ? m.variants : [480, 960, 1600]).slice().sort((a, b) => a - b), focal: [m.focal_x, m.focal_y] });
  for (const a of Object.values(IMAGES)) {
    if (out.some((o) => o.id === a.id)) continue;
    out.push({ id: a.id, alt: a.alt, kind: a.kind, status: a.status, visibility: "public", title: "Built-in", thumb: `${a.src}-${a.widths[0]}.webp`, width: a.width, height: a.height, src: a.src, widths: a.widths, focal: a.focal });
  }
  return out;
}
