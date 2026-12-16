import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll } from "./media-list";
import type { ContentType } from "./schema";
import { PATH_PREFIX, slugEvidence, type RedirectLike, type SlugEvidence } from "./refs";

export interface SlugPair { type: ContentType; slug: string }
export interface SlugOwnerRow { item_id: string; type: ContentType; slug: string }
type Sb = SupabaseClient;
const chunks = <T,>(list: readonly T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

/**
 * Every record known to have held one of these slugs, WITHOUT the slug-history table (before the Phase 2 migration, or when it
 * cannot be read): version history (a revision is kept for every saved draft and every published version, each with the slug it
 * had), plus recorded deletions where the signed-in person may read the audit log (administrators). A deleted record's revisions
 * are gone with it, so for editors a slug reused after a deletion cannot be detected until the migration keeps that history.
 */
export async function slugHistoryFromRevisions(sb: Sb, pairs: readonly SlugPair[]): Promise<{ rows: SlugOwnerRow[]; complete: boolean }> {
  const slugs = [...new Set(pairs.map((p) => p.slug))];
  const rows: SlugOwnerRow[] = [];
  if (!slugs.length) return { rows, complete: true };
  const seen = new Map<string, string>();
  for (const part of chunks(slugs, 100)) {
    const r = await readAll<{ item_id: string; slug: string }>((a, b) => sb.from("content_revisions").select("item_id,slug").in("slug", part).order("id", { ascending: true }).range(a, b), 20_000);
    if (!r.complete) return { rows: [], complete: false };
    for (const row of r.rows) seen.set(`${row.item_id}/${row.slug}`, row.item_id);
  }
  const ids = [...new Set(seen.values())];
  const typeOf = new Map<string, ContentType>();
  for (const part of chunks(ids, 150)) {
    const { data, error } = await sb.from("content_items").select("id,type").in("id", part).limit(1000);
    if (error) return { rows: [], complete: false };
    for (const r of (data ?? []) as { id: string; type: ContentType }[]) typeOf.set(r.id, r.type);
  }
  for (const k of seen.keys()) { const cut = k.indexOf("/"); const id = k.slice(0, cut), t = typeOf.get(id); if (t) rows.push({ item_id: id, type: t, slug: k.slice(cut + 1) }); }
  // Recorded deletions (target "type/slug"). Readable by administrators only; an unreadable log simply adds nothing.
  const targets = [...new Set(pairs.map((p) => `${p.type}/${p.slug}`))];
  for (const part of chunks(targets, 100)) {
    const { data, error } = await sb.from("cms_audit").select("id,target").eq("action", "content.delete").in("target", part).limit(1000);
    if (error) break;
    for (const r of (data ?? []) as { id: number; target: string }[]) { const cut = r.target.indexOf("/"); rows.push({ item_id: `deleted:${r.id}`, type: r.target.slice(0, cut) as ContentType, slug: r.target.slice(cut + 1) }); }
  }
  return { rows, complete: true };
}

/** Slug history for a handful of slugs: the history table when it exists, otherwise version history. */
export async function readSlugHistory(sb: Sb, pairs: readonly SlugPair[]): Promise<{ rows: SlugOwnerRow[]; complete: boolean }> {
  const slugs = [...new Set(pairs.map((p) => p.slug))];
  if (!slugs.length) return { rows: [], complete: true };
  const rows: SlugOwnerRow[] = [];
  for (const part of chunks(slugs, 100)) {
    const r = await readAll<SlugOwnerRow>((a, b) => sb.from("content_slug_history").select("item_id,type,slug").in("slug", part).order("item_id", { ascending: true }).order("slug", { ascending: true }).range(a, b), 20_000);
    if (!r.complete) return slugHistoryFromRevisions(sb, pairs);
    rows.push(...r.rows);
  }
  return { rows, complete: true };
}

/** Everything needed to decide whether a slug-only link may be taken to mean the record that holds the slug today. */
export async function readSlugEvidence(sb: Sb, pairs: readonly SlugPair[]): Promise<SlugEvidence> {
  if (!pairs.length) return slugEvidence([], [], true);
  const sources = [...new Set(pairs.flatMap((p) => (PATH_PREFIX[p.type] ? [`${PATH_PREFIX[p.type]}${p.slug}`] : [])))];
  const redirects: RedirectLike[] = [];
  for (const part of chunks(sources, 100)) {
    const { data, error } = await sb.from("redirects").select("source_path,target,enabled").in("source_path", part).limit(1000);
    if (error) return slugEvidence([], [], false);
    redirects.push(...((data ?? []) as RedirectLike[]));
  }
  const hist = await readSlugHistory(sb, pairs);
  return slugEvidence(hist.rows, redirects, hist.complete);
}
