// The three commercial offerings on /solutions (events, experience centres, permanent installations) and which Solution record fills each one.
// One record fills at most one slot and is never listed again as a supporting service. Diagnostics are for editors only; visitors never see them.
export type OfferingKind = "event" | "centre" | "permanent";
export interface SolutionLike { slug: string; title: string; kind?: string }
export interface Slot { kind: OfferingKind; legacy: string[] }
export const OFFERING_SLOTS: Slot[] = [
  { kind: "event", legacy: ["events-exhibitions-and-activations"] },
  { kind: "centre", legacy: ["experience-centres", "experience-centres-and-permanent-installations"] },
  { kind: "permanent", legacy: ["permanent-installations"] },
];
/** A title that still names two jobs at once. It is a content problem for the team to fix in the record, never rewritten by code. */
export const COMBINED_TITLE = /experience\s+cent(?:re|er)s?\b.*(?:&|\band\b).*permanent|permanent\b.*(?:&|\band\b).*experience\s+cent(?:re|er)s?/i;

export interface Assignment<T> { kind: OfferingKind; record: T | null }
export interface Diagnostic { code: "combined_title" | "missing_assignment" | "duplicate_kind" | "legacy_only"; kind?: OfferingKind; slug?: string; message: string }

export function assignOfferings<T extends SolutionLike>(solutions: T[]): { slots: Assignment<T>[]; supporting: T[]; diagnostics: Diagnostic[] } {
  const used = new Set<string>();
  const diagnostics: Diagnostic[] = [];
  const slots = OFFERING_SLOTS.map((o) => {
    const explicit = solutions.find((s) => s.kind === o.kind && !used.has(s.slug));
    const legacy = explicit ? undefined : solutions.find((s) => !s.kind && o.legacy.includes(s.slug) && !used.has(s.slug));
    const record = explicit ?? legacy ?? null;
    if (record) used.add(record.slug);
    if (legacy) diagnostics.push({ code: "legacy_only", kind: o.kind, slug: legacy.slug, message: `"${legacy.title}" fills the ${o.kind} slot only because of its address. Set its Commercial offering to make that explicit.` });
    if (!record) diagnostics.push({ code: "missing_assignment", kind: o.kind, message: `No Solution record is assigned to the ${o.kind} offering, so the page uses its built-in text.` });
    return { kind: o.kind, record };
  });
  for (const o of OFFERING_SLOTS) {
    const dup = solutions.filter((s) => s.kind === o.kind);
    if (dup.length > 1) diagnostics.push({ code: "duplicate_kind", kind: o.kind, message: `${dup.length} Solution records are set to the ${o.kind} offering (${dup.map((d) => `"${d.title}"`).join(", ")}). Only the first is used as the offering; the rest appear as supporting services.` });
  }
  for (const s of solutions) if (COMBINED_TITLE.test(s.title)) diagnostics.push({ code: "combined_title", slug: s.slug, message: `"${s.title}" still names two jobs. Split it into one Experience centres record and one Permanent installations record, each with its own Commercial offering.` });
  return { slots, supporting: solutions.filter((s) => !used.has(s.slug)), diagnostics };
}
