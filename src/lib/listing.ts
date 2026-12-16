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
