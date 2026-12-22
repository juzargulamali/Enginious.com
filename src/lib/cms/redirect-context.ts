import { PAGE_SEO_PATHS, TYPE_DEFS, type ContentType } from "./schema";
import { livePathSet, type BatchContext } from "./redirect-batch";
import { readAll } from "./media-list";

/** Reads the rules and the published pages a batch is checked against. Null when either read is incomplete (nothing is then created). */
export async function loadBatchContext(sb: any): Promise<BatchContext | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const [rules, pub] = await Promise.all([
    readAll<{ source_path: string; target: string; enabled: boolean }>((a, b) => sb.from("redirects").select("source_path,target,enabled").order("source_path", { ascending: true }).range(a, b)),
    readAll<{ type: string; slug: string }>((a, b) => sb.from("content_published").select("item_id,type,slug").order("item_id", { ascending: true }).range(a, b)),
  ]);
  if (!rules.complete || !pub.complete) return null;
  const livePaths = livePathSet(Object.values(PAGE_SEO_PATHS), pub.rows, (t, s) => {
    const def = TYPE_DEFS[t as ContentType];
    return def?.path ? def.path(s) : null;
  });
  return { existing: rules.rows.map((r) => ({ source: r.source_path, target: r.target, enabled: r.enabled })), livePaths };
}
