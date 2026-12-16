// Where media is used. Pure: one pass over the content records (working copy and live copy) builds an index for the whole library,
// so the media list never asks the database once per asset. The CMS schema says which fields hold media ids.
import { TYPE_DEFS, type ContentType, type Data, type Field, type TypeDef } from "./schema.ts";

/** One content record with both copies. `live` is the published snapshot, or null when the record is not published. */
export interface UsageItem { id: string; type: string; title: string; slug?: string; status?: string; draft?: Data | null; live?: Data | null }
export type UsedIn = "live" | "draft" | "both";
export interface MediaUse {
  itemId: string; type: string; typeLabel: string; title: string; slug: string; status: string;
  /** Field key ("" when the id was found outside the fields the schema knows about). */
  field: string; fieldLabel: string;
  where: UsedIn;
}
export type MediaUsage = Map<string, MediaUse[]>;

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "");

/** Every media id in one copy of a record, with the field it sits in. Looks inside repeated rows ("records") as well. */
function idsIn(fields: Field[], data: Data | null | undefined, out: Map<string, Map<string, string>>, prefix = "", key0 = ""): void {
  if (!data || typeof data !== "object") return;
  const add = (id: string, key: string, label: string) => { if (!id) return; const m = out.get(id) ?? new Map<string, string>(); m.set(key, label); out.set(id, m); };
  for (const f of fields) {
    const v = (data as Data)[f.key], key = key0 || f.key, label = prefix ? `${prefix}: ${f.label}` : f.label;
    if (f.type === "media") add(str(v), key, label);
    else if (f.type === "mediaList" && Array.isArray(v)) for (const x of v) add(str(x), key, label);
    else if (f.type === "records" && f.fields && Array.isArray(v)) for (const row of v) idsIn(f.fields, row as Data, out, label, key);
  }
}

/** Any other exact mention of a known id (the database counts those too when it refuses to delete an asset). */
function looseIds(v: unknown, known: Set<string>, out: Set<string>, depth = 0): void {
  if (typeof v === "string") { if (known.has(v)) out.add(v); return; }
  if (!v || typeof v !== "object" || depth > 6) return;
  for (const x of Array.isArray(v) ? v : Object.values(v as Data)) looseIds(x, known, out, depth + 1);
}

/**
 * The usage index: media id -> the records and fields that use it, and in which copy (live, draft or both).
 * `knownIds` (optional) also reports an id mentioned outside a media field, so the list agrees with the database's delete check.
 */
export function mediaUsage(items: UsageItem[], defs: Partial<Record<string, TypeDef>> = TYPE_DEFS, knownIds?: Iterable<string>): MediaUsage {
  const usage: MediaUsage = new Map();
  const known = knownIds ? new Set(knownIds) : null;
  for (const it of items) {
    const def = defs[it.type as ContentType];
    const draft = new Map<string, Map<string, string>>(), live = new Map<string, Map<string, string>>();
    if (def) { idsIn(def.fields, it.draft, draft); idsIn(def.fields, it.live, live); }
    if (known) {
      for (const [copy, into] of [[it.draft, draft], [it.live, live]] as const) {
        const loose = new Set<string>(); looseIds(copy, known, loose);
        for (const id of loose) if (!into.has(id)) into.set(id, new Map([["", "Another field"]]));
      }
    }
    for (const id of new Set([...draft.keys(), ...live.keys()])) {
      const d = draft.get(id), l = live.get(id);
      const list = usage.get(id) ?? [];
      for (const key of new Set([...(d?.keys() ?? []), ...(l?.keys() ?? [])])) {
        list.push({ itemId: it.id, type: it.type, typeLabel: def?.label ?? it.type, title: it.title, slug: it.slug ?? "", status: it.status ?? "", field: key, fieldLabel: (l?.get(key) ?? d?.get(key))!, where: d?.has(key) && l?.has(key) ? "both" : l?.has(key) ? "live" : "draft" });
      }
      usage.set(id, list);
    }
  }
  return usage;
}

export const usesOf = (usage: MediaUsage, id: string): MediaUse[] => usage.get(id) ?? [];
export const isUsedLive = (uses: MediaUse[]) => uses.some((u) => u.where !== "draft");
export const WHERE_LABEL: Record<UsedIn, string> = { live: "live", draft: "draft only", both: "live and draft" };

export interface RecordUse { itemId: string; type: string; typeLabel: string; title: string; status: string; fields: string[]; where: UsedIn }
/** The same uses, one entry per record (a record that uses an asset in two fields is one line with both fields named). */
export function usesByRecord(uses: MediaUse[]): RecordUse[] {
  const out = new Map<string, RecordUse>();
  for (const u of uses) {
    const r = out.get(u.itemId);
    if (!r) out.set(u.itemId, { itemId: u.itemId, type: u.type, typeLabel: u.typeLabel, title: u.title, status: u.status, fields: [u.fieldLabel], where: u.where });
    else { if (!r.fields.includes(u.fieldLabel)) r.fields.push(u.fieldLabel); if (r.where !== u.where) r.where = "both"; }
  }
  return [...out.values()];
}
/** "Site settings (Setting, live), Kinetic wall (Project, draft only)": for messages that must name the records. */
export const describeUses = (uses: MediaUse[], max = 6): string => {
  const recs = usesByRecord(uses);
  return recs.slice(0, max).map((r) => `${r.title} (${r.typeLabel}, ${WHERE_LABEL[r.where]})`).join(", ") + (recs.length > max ? ` and ${recs.length - max} more` : "");
};

// ---- Library list: search, filters and counts (pure, so the list page and a unit test share the rules)
export interface ListMedia { id: string; kind: string; status: string; visibility: string; published: boolean; alt: string; title: string | null; caption: string | null; original_name?: string | null }
/** What an asset is, in the words the library uses on cards and on the detail page. */
export const KIND_LABEL: Record<string, string> = { scene: "Image: scene", portrait: "Image: portrait", logo: "Image: logo", document: "PDF document" };
export type MediaShow = "unused" | "no-alt" | "no-caption";
export interface MediaFilter { q?: string; kind?: string; visibility?: string; status?: string; show?: string }

/** Alt text and captions belong to pictures; a PDF has a description instead and is never "missing" either. */
export const missingAlt = (m: ListMedia) => m.kind !== "document" && !m.alt.trim();
export const missingCaption = (m: ListMedia) => m.kind !== "document" && !(m.caption ?? "").trim();

export function filterMedia<T extends ListMedia>(rows: T[], f: MediaFilter, usage: MediaUsage): T[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  return rows.filter((m) => {
    if (f.kind && f.kind !== "all" && m.kind !== f.kind) return false;
    if (f.visibility && m.visibility !== f.visibility) return false;
    if (f.status && m.status !== f.status) return false;
    if (f.show === "unused" && usage.has(m.id)) return false;
    if (f.show === "no-alt" && !missingAlt(m)) return false;
    if (f.show === "no-caption" && !missingCaption(m)) return false;
    if (words.length) { const hay = `${m.title ?? ""} ${m.alt} ${m.id} ${m.caption ?? ""} ${m.original_name ?? ""}`.toLowerCase(); if (!words.every((w) => hay.includes(w))) return false; }
    return true;
  });
}

export interface MediaCounts { all: number; kind: Record<string, number>; public: number; private: number; unused: number; noAlt: number; noCaption: number }
export function mediaCounts(rows: ListMedia[], usage: MediaUsage): MediaCounts {
  const c: MediaCounts = { all: rows.length, kind: {}, public: 0, private: 0, unused: 0, noAlt: 0, noCaption: 0 };
  for (const m of rows) {
    c.kind[m.kind] = (c.kind[m.kind] ?? 0) + 1;
    if (m.visibility === "private") c.private++; else c.public++;
    if (!usage.has(m.id)) c.unused++;
    if (missingAlt(m)) c.noAlt++;
    if (missingCaption(m)) c.noCaption++;
  }
  return c;
}
