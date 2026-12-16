// Managed lists that records refer to by a stable key: technology tags and industries (both live in Site settings).
// One set of integrity rules, pure, so the Tag manager, the Site settings editor and the publish step all refuse the same things:
//   - a key that records still use cannot disappear (deleting the row, or retyping its key, both make it disappear);
//   - a NEW row's key is always made from its name, so a hand-typed key cannot attach the row to records that carry an old key;
//   - too many rows is an error, never a silent cut.
// Renaming a label keeps the key. Retiring keeps the row and every association.
import { catSlug } from "../../content/technologies.ts";
import { sectorKey } from "../listing.ts";

export interface DictEntry { key: string; label: string }
export interface DictKind { one: string; many: string; max: number }
export const TAG_KIND: DictKind = { one: "tag", many: "tags", max: 40 };
export const INDUSTRY_KIND: DictKind = { one: "industry", many: "industries", max: 40 };

type Raw = { label?: unknown; key?: unknown };
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]).filter((r) => r && typeof r === "object") : []);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const keyOf = (r: Raw) => catSlug(str(r.key) || str(r.label));
const names = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 4).join(", ")} and ${xs.length - 4} more` : xs.join(", "));

/**
 * Why `next` may not replace `prev`. `usage` maps a key to the titles of the records that carry it (published copies, working
 * copies and archived records alike). Empty result = safe. Saving compares with the working list; publishing with the published list.
 */
export function dictionaryProblems(kind: DictKind, prev: unknown, next: unknown, usage: ReadonlyMap<string, readonly string[]>, opts: { /** Off when `prev` is the published list: a row renamed before its first publish legitimately has a key that differs from its name. */ newKeys?: boolean } = {}): string[] {
  const out: string[] = [];
  const before = rows(prev), after = rows(next);
  if (after.length > kind.max) out.push(`There can be at most ${kind.max} ${kind.many}; ${after.length} were submitted. Nothing was saved. Remove ${after.length - kind.max} first.`);
  const had = new Map(before.filter((r) => str(r.label)).map((r) => [keyOf(r), str(r.label)]));
  const have = new Set<string>();
  for (const r of after) {
    const label = str(r.label), key = keyOf(r);
    if (!label) { out.push(`Every ${kind.one} needs a name.`); continue; }
    if (!key) { out.push(`"${label}" cannot be used as a name: it needs at least one letter or number.`); continue; }
    if (have.has(key)) { out.push(`"${label}" is listed twice (each ${kind.one} exists once).`); continue; }
    have.add(key);
    if (opts.newKeys !== false && !had.has(key) && str(r.key) && catSlug(str(r.key)) !== catSlug(label))
      out.push(`"${label}": the key of a new ${kind.one} is made from its name. Leave Key empty${usage.get(catSlug(str(r.key)))?.length ? `; the key "${catSlug(str(r.key))}" is still carried by ${names([...usage.get(catSlug(str(r.key)))!])}` : ""}.`);
  }
  for (const [key, label] of had) {
    if (have.has(key)) continue;
    const used = usage.get(key) ?? [];
    if (used.length) out.push(`"${label}" is still used by ${used.length} record${used.length === 1 ? "" : "s"} (${names([...used])}), so it cannot be deleted and its key cannot be changed. ${kind.one === "tag" ? "Retire it instead, or remove it from those records first." : "Move those records to another industry first, or keep it."} To rename it, change the name only.`);
  }
  return [...new Set(out)];
}

// ---------- industries
export interface IndustryDef extends DictEntry { aliases: string[] }
const aliasList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\n]/) : []).map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean);

/** The industry list from Site settings (`industries`): label, stable key, and other spellings that mean the same industry. */
export function resolveIndustries(records: unknown): IndustryDef[] {
  const out: IndustryDef[] = [];
  for (const r of rows(records) as (Raw & { aliases?: unknown })[]) {
    const label = str(r.label), key = keyOf(r);
    if (!label || !key || out.some((x) => x.key === key)) continue;
    out.push({ key, label, aliases: aliasList(r.aliases) });
  }
  return out;
}
/** The industry a free-text value means: by key, by name, or by one of the other spellings. Never by similarity. */
export function industryOf(value: string | undefined | null, list: readonly IndustryDef[]): IndustryDef | undefined {
  const k = sectorKey(value);
  if (!k) return undefined;
  return list.find((i) => i.key === catSlug(k) || sectorKey(i.label) === k || i.aliases.some((a) => sectorKey(a) === k));
}
/** When a label is changed, the old label is kept as another spelling, so records that hold the old text stay in the industry. */
export function keepRenamedLabels(prev: unknown, next: unknown): unknown {
  if (!Array.isArray(next)) return next;
  const old = new Map(resolveIndustries(prev).map((i) => [i.key, i]));
  return (next as (Raw & { aliases?: unknown })[]).map((r) => {
    const was = old.get(keyOf(r)), label = str(r.label);
    if (!was || !label || sectorKey(was.label) === sectorKey(label)) return r;
    const aliases = aliasList(r.aliases);
    return aliases.some((a) => sectorKey(a) === sectorKey(was.label)) ? r : { ...r, aliases: [...aliases, was.label].join(", ") };
  });
}

export interface IndustryRow { key: string; label: string; aliases: string[]; published: number; working: number }
export interface IndustryStray { value: string; published: number; working: number; suggestion?: { key: string; label: string } }
const fold = (k: string) => catSlug(k).split("-").filter((w) => w && w !== "and").map((w) => (w === "defense" ? "defence" : w === "sports" ? "sport" : w));
/**
 * Usage of each industry and the values that are in no industry. A suggestion is offered only when every word of the stray value
 * (after two spelling folds: defense/defence, sports/sport) appears in exactly ONE industry's name; it is shown, never applied.
 */
export function industryCounts(list: readonly IndustryDef[], projects: readonly { draft: string; live: string | null }[]): { rows: IndustryRow[]; strays: IndustryStray[] } {
  const out: IndustryRow[] = list.map((i) => ({ key: i.key, label: i.label, aliases: i.aliases, published: 0, working: 0 }));
  const strays = new Map<string, IndustryStray>();
  const count = (value: string, which: "published" | "working") => {
    if (!sectorKey(value)) return;
    const hit = industryOf(value, list);
    if (hit) { out.find((r) => r.key === hit.key)![which]++; return; }
    const k = sectorKey(value);
    const s = strays.get(k) ?? { value: value.trim(), published: 0, working: 0 };
    s[which]++; strays.set(k, s);
  };
  for (const p of projects) { count(p.draft, "working"); if (p.live !== null) count(p.live, "published"); }
  for (const s of strays.values()) {
    const words = fold(s.value);
    const hits = list.filter((i) => { const w = fold(i.label); return words.length > 0 && words.every((x) => w.includes(x)); });
    if (hits.length === 1) s.suggestion = { key: hits[0].key, label: hits[0].label };
  }
  return { rows: out, strays: [...strays.values()].sort((a, b) => b.published + b.working - (a.published + a.working) || a.value.localeCompare(b.value)) };
}
