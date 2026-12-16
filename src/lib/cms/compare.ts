// Draft versus live: what would change on the public site if the working copy were published now. Pure and unit tested.
// The live snapshot holds public data only (keys starting with "_" are stripped when publishing), so internal fields are compared
// only for information ("staff only") and never counted as a public change.
import type { Data, Field, TypeDef } from "./schema.ts";
import { REF_IDS_KEY, refIdsOf, storedSlugs } from "./refs.ts";

export type ChangeKind = "text" | "media" | "links" | "list" | "setting";
export interface FieldChange {
  field: string; label: string; group: string; kind: ChangeKind;
  /** Short, plain descriptions of each side ("empty" when nothing is set). */
  before: string; after: string;
  /** For media and links: what was added, removed, or only moved. */
  added?: string[]; removed?: string[]; reordered?: boolean;
}
export interface Comparison { changes: FieldChange[]; counts: Record<ChangeKind, number>; identical: boolean }
export interface CompareNames { media?: (id: string) => string | undefined; ref?: (type: string, slug: string, id?: string) => string | undefined }

const empty = (v: unknown) => v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0);
const cut = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" && v ? [v] : []);

function show(f: Field, v: unknown, names: CompareNames): string {
  if (empty(v)) return "empty";
  if (f.type === "boolean") return v === true ? "yes" : "no";
  if (f.type === "media" || f.type === "mediaList") return list(v).map((id) => names.media?.(id) ?? id).join(", ");
  if (f.type === "ref" || f.type === "refs") return list(v).map((sl) => names.ref?.(f.refType ?? "", sl) ?? sl).join(", ");
  if (Array.isArray(v)) return v.every((x) => typeof x === "string") ? cut((v as string[]).join(", ")) : `${v.length} entr${v.length === 1 ? "y" : "ies"}`;
  if (f.type === "select" && f.options) return f.options.find((o) => o.value === v)?.label ?? String(v);
  return cut(String(v).replace(/\s+/g, " ").trim());
}

export function compareDraftLive(def: Pick<TypeDef, "fields" | "titleLabel">, draft: { title: string; slug: string; data: Data; sortOrder?: number; featured?: boolean }, live: { title: string; slug: string; data: Data; sortOrder?: number; featured?: boolean }, names: CompareNames = {}): Comparison {
  const changes: FieldChange[] = [];
  const push = (c: FieldChange) => changes.push(c);
  if (draft.title !== live.title) push({ field: "title", label: def.titleLabel, group: "Basics", kind: "text", before: cut(live.title), after: cut(draft.title) });
  if (draft.slug !== live.slug) push({ field: "slug", label: "Address (slug)", group: "Basics", kind: "setting", before: live.slug, after: `${draft.slug} (the old address will redirect)` });
  if (draft.sortOrder !== undefined && live.sortOrder !== undefined && draft.sortOrder !== live.sortOrder) push({ field: "sort_order", label: "Display order", group: "Order and featuring", kind: "setting", before: String(live.sortOrder), after: String(draft.sortOrder) });
  if (draft.featured !== undefined && live.featured !== undefined && draft.featured !== live.featured) push({ field: "featured", label: "Featured", group: "Order and featuring", kind: "setting", before: live.featured ? "yes" : "no", after: draft.featured ? "yes" : "no" });
  const dIds = refIdsOf(draft.data), lIds = refIdsOf(live.data);
  for (const f of def.fields) {
    if (f.key.startsWith("_") || f.key === REF_IDS_KEY) continue; // internal fields are never part of the live copy
    const a = live.data[f.key], b = draft.data[f.key];
    const group = f.group ?? "Details";
    if (f.type === "ref" || f.type === "refs") {
      // A link is the same link when it has the same identity, even if its stored text differs (a renamed target).
      const ident = (sl: string, ids: Record<string, string> | undefined) => ids?.[sl] ?? `slug:${sl}`;
      const la = storedSlugs(live.data, f.key), lb = storedSlugs(draft.data, f.key);
      const ia = la.map((sl) => ident(sl, lIds[f.key])), ib = lb.map((sl) => ident(sl, dIds[f.key]));
      if (same(ia, ib)) continue;
      const name = (sl: string) => names.ref?.(f.refType ?? "", sl) ?? sl;
      const added = lb.filter((_, n) => !ia.includes(ib[n])).map(name), removed = la.filter((_, n) => !ib.includes(ia[n])).map(name);
      push({ field: f.key, label: f.label, group, kind: "links", before: show(f, a, names), after: show(f, b, names), added, removed, reordered: !added.length && !removed.length });
      continue;
    }
    if (empty(a) && empty(b)) continue;
    if (same(a, b)) continue;
    if (f.type === "media" || f.type === "mediaList") {
      const la = list(a), lb = list(b);
      const name = (id: string) => names.media?.(id) ?? id;
      const added = lb.filter((x) => !la.includes(x)).map(name), removed = la.filter((x) => !lb.includes(x)).map(name);
      push({ field: f.key, label: f.label, group, kind: "media", before: show(f, a, names), after: show(f, b, names), added, removed, reordered: !added.length && !removed.length });
    } else if (Array.isArray(a) || Array.isArray(b)) push({ field: f.key, label: f.label, group, kind: "list", before: show(f, a, names), after: show(f, b, names) });
    else push({ field: f.key, label: f.label, group, kind: f.type === "boolean" || f.type === "select" || f.type === "number" ? "setting" : "text", before: show(f, a, names), after: show(f, b, names) });
  }
  const counts: Record<ChangeKind, number> = { text: 0, media: 0, links: 0, list: 0, setting: 0 };
  for (const c of changes) counts[c.kind]++;
  return { changes, counts, identical: changes.length === 0 };
}
