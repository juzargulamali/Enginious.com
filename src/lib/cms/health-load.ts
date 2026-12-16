import "server-only";
import { cache } from "react";
import { supabaseUser } from "@/lib/supabase/server";
import { readAll } from "./media-list";
import { CONTENT_TYPES, type ContentType, type Data } from "./schema";
import { allRefFields, refIdsOf, storedSlugs } from "./refs";
import { slugHistoryFromRevisions } from "./slug-evidence";
import { seedItems } from "@/lib/content/seed";
import { buildHealth, type HealthOptions, type HealthReport } from "./health";
import type { HealthItem, HealthMedia, HealthRedirect, HealthSnapshot, ItemStatus, SlugOwnership } from "./health-types";

type ItemRow = { id: string; type: ContentType; slug: string; title: string; status: ItemStatus; draft: Data | null; sort_order: number; featured: boolean; version: number; published_version: number | null; updated_at: string; imported_at?: string | null };
type PubRow = { item_id: string; slug: string; title: string; data: Data | null };

/**
 * One snapshot of everything Content Health needs, read in pages of 1,000 (the API's row cap) with a fixed number of tables,
 * never one request per record. Each source reports whether it was read completely; nothing downstream may call an unread source healthy.
 * Slug history comes from content_slug_history when that migration is applied; otherwise from version history, for the unresolved slugs only.
 */
export const loadHealthSnapshot = cache(async (): Promise<HealthSnapshot | null> => {
  const sb = await supabaseUser();
  if (!sb) return null;
  const [items, pub, media, redirects, init, hist] = await Promise.all([
    readAll<ItemRow>((a, b) => sb.from("content_items").select("id,type,slug,title,status,draft,sort_order,featured,version,published_version,updated_at,imported_at").order("id", { ascending: true }).range(a, b)),
    readAll<PubRow>((a, b) => sb.from("content_published").select("item_id,slug,title,data").order("item_id", { ascending: true }).range(a, b)),
    readAll<HealthMedia>((a, b) => sb.from("media_assets").select("*").order("id", { ascending: true }).range(a, b)),
    readAll<HealthRedirect>((a, b) => sb.from("redirects").select("source_path,target,enabled,automatic,status_code").order("source_path", { ascending: true }).range(a, b)),
    sb.rpc("cms_type_initialised"),
    readAll<SlugOwnership>((a, b) => sb.from("content_slug_history").select("item_id,type,slug").order("item_id", { ascending: true }).order("slug", { ascending: true }).range(a, b)),
  ]);
  const live = new Map(pub.rows.map((p) => [p.item_id, p]));
  const list: HealthItem[] = items.rows.map((r) => {
    const p = r.status === "published" ? live.get(r.id) : undefined;
    return { id: r.id, type: r.type, slug: r.slug, title: r.title, status: r.status, version: r.version, publishedVersion: r.published_version, updatedAt: r.updated_at, sortOrder: r.sort_order, featured: r.featured, importedAt: r.imported_at ?? null,
      draft: r.draft ?? {}, live: p ? p.data ?? {} : null, liveSlug: p?.slug ?? null, liveTitle: p?.title ?? null };
  });
  let slugHistory = hist.rows, historyComplete = hist.complete;
  if (!hist.complete && items.complete) {
    // The history table is not there (migration not applied) or failed: fall back to version history for EVERY link that carries no
    // identity, including slugs that a record holds today (that is exactly the slug-reuse case that must be detected).
    const wanted = new Map<string, { type: ContentType; slug: string }>();
    for (const i of list) for (const f of allRefFields()) if (f.type === i.type) for (const d of [i.draft, i.live]) { if (!d) continue; const ids = refIdsOf(d)[f.key] ?? {}; for (const sl of storedSlugs(d, f.key)) if (!ids[sl]) wanted.set(`${f.target}/${sl}`, { type: f.target, slug: sl }); }
    const r = await slugHistoryFromRevisions(sb, [...wanted.values()]);
    slugHistory = r.rows; historyComplete = r.complete;
  }
  const adoption = !init.error && Array.isArray(init.data);
  return { items: list, media: media.rows, redirects: redirects.rows, slugHistory, initialised: adoption ? (init.data as ContentType[]) : [],
    complete: { items: items.complete, published: pub.complete, media: media.complete, redirects: redirects.complete, history: historyComplete, adoption } };
});

export const healthOptions = (): HealthOptions => ({ starterSlugs: Object.fromEntries(CONTENT_TYPES.map((t) => [t, seedItems(t).map((s) => s.slug)])) });

export const loadHealth = cache(async (): Promise<{ snap: HealthSnapshot; report: HealthReport } | null> => {
  const snap = await loadHealthSnapshot();
  return snap ? { snap, report: buildHealth(snap, healthOptions()) } : null;
});
