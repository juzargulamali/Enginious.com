import { countryName, inRegion } from "../content/countries.ts";
// Small pure rules shared by the public listings and the CMS, so both sides agree. No imports: unit tests run this file directly.

/** One comparison key for a sector: surrounding space, repeated space and letter case are ignored. "&" and "and" stay different on purpose. */
export const sectorKey = (s: string | undefined | null) => (s ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export interface SectorOption { key: string; label: string; count: number }

/** Filter options from raw sector text: one option per key, labelled with its most used spelling (the first seen wins a tie). */
export function sectorOptions(sectors: (string | undefined | null)[]): SectorOption[] {
  const groups = new Map<string, Map<string, number>>();
  for (const raw of sectors) {
    const key = sectorKey(raw);
    if (!key) continue;
    const label = (raw as string).trim().replace(/\s+/g, " ");
    const g = groups.get(key) ?? new Map<string, number>();
    g.set(label, (g.get(label) ?? 0) + 1);
    groups.set(key, g);
  }
  return [...groups].map(([key, g]) => {
    let label = "", best = 0, count = 0;
    for (const [l, n] of g) { count += n; if (n > best) { best = n; label = l; } }
    return { key, label, count };
  }).sort((a, b) => a.label.localeCompare(b.label));
}

/** The year a title clearly states when it differs from the Year field: exactly one four-digit year in the title, and a Year that is set and different. */
export function titleYearConflict(title: string, year: unknown): number | null {
  if (typeof year !== "number" || !Number.isFinite(year)) return null;
  const found = [...new Set((title.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g) ?? []).map(Number))];
  return found.length === 1 && found[0] !== year ? found[0] : null;
}

export type Cover = { kind: "image"; id: string; from: "poster" | "media" } | { kind: "youtube" | "drive"; id: string } | { kind: "none" };

/**
 * The one decision for what a listing card shows: the chosen poster, then the first usable project/technology image, then the video's own
 * thumbnail (YouTube or Drive: an external address that may or may not answer), then nothing (the card draws its branded text panel).
 * `parsed` is the already parsed main video, so this file needs no imports.
 */
export function coverFor(x: { poster?: string; media?: string[]; parsed?: { kind: string; id?: string } | null }, hasImage: (id: string) => boolean): Cover {
  if (x.poster && hasImage(x.poster)) return { kind: "image", id: x.poster, from: "poster" };
  const m = (x.media ?? []).find(hasImage);
  if (m) return { kind: "image", id: m, from: "media" };
  if (x.parsed && (x.parsed.kind === "youtube" || x.parsed.kind === "drive") && x.parsed.id) return { kind: x.parsed.kind, id: x.parsed.id };
  return { kind: "none" };
}

/** Records whose titles are the same once case, punctuation and spacing are ignored. Returned as groups for a person to review; nothing is merged. */
export function duplicateGroups<T extends { id: string; title: string }>(rows: readonly T[]): T[][] {
  const by = new Map<string, T[]>();
  for (const r of rows) { const k = r.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim(); if (!k) continue; const l = by.get(k) ?? []; l.push(r); by.set(k, l); }
  return [...by.values()].filter((g) => g.length > 1);
}

// ----- Work listing: filters kept in the address (?q=&sector=&region=&country=&tech=&type=&year=), so a filtered view can be shared and Back/Forward work.

export const WORK_PARAMS = ["q", "sector", "region", "country", "tech", "type", "year"] as const;
export type WorkParam = (typeof WORK_PARAMS)[number];
export type WorkFilters = Record<WorkParam, string>;
export const EMPTY_WORK_FILTERS: WorkFilters = { q: "", sector: "", region: "", country: "", tech: "", type: "", year: "" };

/** Text folded for comparison: case, accents, punctuation and repeated spaces are ignored. */
export const foldText = (s: string | undefined | null) => (s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The filters an address asks for. Unknown parameters are ignored; the search text is trimmed to 80 characters. */
export function readWorkFilters(search: string): WorkFilters {
  const p = new URLSearchParams(search);
  const f = { ...EMPTY_WORK_FILTERS };
  for (const k of WORK_PARAMS) f[k] = (p.get(k) ?? "").trim().slice(0, 80);
  return f;
}

/** The query string for a set of filters ("" or "?..."). Parameters that are not filters (campaign tags and the like) are kept. */
export function writeWorkFilters(search: string, f: WorkFilters): string {
  const p = new URLSearchParams(search);
  for (const k of WORK_PARAMS) { const v = f[k].trim(); if (v) p.set(k, v); else p.delete(k); }
  const s = p.toString();
  return s ? `?${s}` : "";
}

export interface WorkFacets { title: string; client?: string; event?: string; location?: string; sector?: string; region?: string; year?: number; projectType?: string; technologies: string[]; /** Country ids of the project (a project can be in several). */ countries?: readonly string[]; /** Derived by the caller: names of the technologies. */ techNames?: string[] }

/** Whether a project passes every chosen filter. Every word of the search must appear in the title, client, event, location, sector or a technology name. */
export function matchesWork(p: WorkFacets, f: WorkFilters): boolean {
  if (f.sector && sectorKey(p.sector) !== f.sector) return false;
  if (f.region && !inRegion(p, f.region)) return false;
  if (f.country && !p.countries?.includes(f.country)) return false;
  if (f.tech && !p.technologies.includes(f.tech)) return false;
  if (f.type && p.projectType !== f.type) return false;
  if (f.year && String(p.year ?? "") !== f.year) return false;
  const words = foldText(f.q).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const hay = ` ${foldText([p.title, p.client, p.event, p.location, p.sector, ...(p.countries ?? []).map(countryName), ...(p.techNames ?? [])].join(" "))}`;
  return words.every((w) => hay.includes(` ${w}`) || (w.length > 2 && hay.includes(w)));
}

/** Featured projects first; everything else keeps the order it came in (the administrator's order). */
export function featuredFirst<T extends { featured?: boolean }>(rows: readonly T[]): T[] {
  return [...rows.filter((r) => r.featured), ...rows.filter((r) => !r.featured)];
}

/** The picture list the Work and Technologies listings (and the CMS card preview) use when choosing a card cover: the earlier media list when it has entries, otherwise the gallery photographs in their STORED row order.
 *  "Make lead" changes only the detail gallery's order (gallery_order), never this list, so existing listing cards do not change. Eligibility (public pictures only) is applied by the caller's cover rule. */
export function listingMedia(data: Record<string, unknown>): string[] {
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
  const old = strs(data.media);
  if (old.length) return old;
  return (Array.isArray(data.gallery) ? data.gallery : []).map((g) => (g && typeof g === "object" && typeof (g as Record<string, unknown>).image === "string" ? ((g as Record<string, unknown>).image as string) : "")).filter(Boolean);
}
