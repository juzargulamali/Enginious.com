// Company figures for the homepage (Enhancement 05, E05-04).
// Every number is typed in by a person and approved by an administrator. Nothing here counts projects, offices, people, clients or years:
// adding or removing records elsewhere never changes a figure. Pure functions, no server imports, so the editor, the saver and the page share one rule.

export const FIGURE_MAX = 4;
export const FIGURE_MIN_SHOWN = 2;
export const FIGURE_SUFFIXES = ["", "+"] as const;
export const FIGURE_KINDS = ["number", "year"] as const;
export type FigureKind = (typeof FIGURE_KINDS)[number];
export type FigureSuffix = (typeof FIGURE_SUFFIXES)[number];

/** What the public page may know about a figure. Nothing else is ever projected. */
export interface PublicFigure { label: string; value: number; kind: FigureKind; suffix: FigureSuffix; unit?: string }
export interface PublicFigures { heading?: string; items: PublicFigure[] }

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((r): r is Row => typeof r === "object" && r !== null) : []);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const MARKUP = /[<>{}]|&[a-z#0-9]+;|https?:\/\//i;
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Why one row cannot be shown or published, in words for the editor. Empty when it is fine. */
export function figureRowProblem(r: Row, year = new Date().getUTCFullYear()): string {
  const label = text(r.label, 200);
  if (!label) return "Add a label.";
  if (label.length > 40) return "The label is longer than 40 characters.";
  if (MARKUP.test(label)) return "The label cannot contain markup or links.";
  const kind = r.kind === "year" ? "year" : "number";
  const v = r.value;
  if (typeof v !== "number" || !Number.isFinite(v)) return "Enter the value as a whole number.";
  if (!Number.isInteger(v)) return "Use a whole number, with no decimals.";
  if (v <= 0) return "The value must be greater than zero.";
  if (kind === "year") {
    if (v < 1900 || v > year) return `A year must be between 1900 and ${year}. It cannot be in the future.`;
    if (r.suffix === "+") return "A year cannot have a plus sign.";
  } else if (v > 9_999_999) return "The value is too large.";
  const unit = text(r.unit, 200);
  if (unit.length > 40) return "The note is longer than 40 characters.";
  if (MARKUP.test(unit)) return "The note cannot contain markup or links.";
  if (r.suffix !== undefined && r.suffix !== "" && r.suffix !== "+") return "The suffix must be empty or a plus sign.";
  if (/\d/.test(unit) && /[+%]/.test(unit)) return "Keep the note short and without a number or sign, so it cannot contradict the figure.";
  return "";
}

/** Row-level and list-level errors for a draft, keyed like the editor keys them (`company_figures.<index>.<field>`). */
export function validateFigures(data: Row, year = new Date().getUTCFullYear()): Record<string, string> {
  const errors: Record<string, string> = {};
  const list = rows(data.company_figures);
  const seen = new Map<string, number>();
  list.forEach((r, i) => {
    const p = figureRowProblem(r, year);
    if (p) errors[`company_figures.${i}.${r.label ? "value" : "label"}`] = p;
    const k = norm(text(r.label, 200));
    if (k) { if (seen.has(k)) errors[`company_figures.${i}.label`] = `Another figure already uses "${text(r.label, 40)}" (row ${seen.get(k)! + 1}). Labels must be different.`; else seen.set(k, i); }
  });
  if (list.filter((r) => r.visible === true).length > FIGURE_MAX) errors.company_figures = `Show at most ${FIGURE_MAX} figures. Hide the others.`;
  return errors;
}

const unchanged = (a: Row, b: Row) =>
  norm(text(a.label, 200)) === norm(text(b.label, 200)) && a.value === b.value && (a.kind === "year" ? "year" : "number") === (b.kind === "year" ? "year" : "number")
  && (a.suffix === "+" ? "+" : "") === (b.suffix === "+" ? "+" : "") && text(a.unit, 200) === text(b.unit, 200);

/**
 * The approval rule, applied on the server at every save of the settings (never trusted from the browser).
 *  - An approval stays only while the figure is exactly what was approved (same label, value, kind, suffix and note).
 *  - Changing any of those clears it, whoever saves.
 *  - Ticking "approved" on a figure that was not approved needs an administrator; an editor's tick is cleared.
 * Returns the rows to store and plain messages for anything that was cleared.
 */
export function applyFigureApproval(prev: unknown, next: Row[], isAdministrator: boolean): { rows: Row[]; notes: string[] } {
  const before = rows(prev);
  const notes: string[] = [];
  const out = next.map((r) => {
    const asked = r.approved === true;
    const old = before.find((b) => norm(text(b.label, 200)) === norm(text(r.label, 200)) && b.approved === true);
    if (!asked) return { ...r, approved: false };
    if (old) {
      if (unchanged(old, r)) return { ...r, approved: true };
      notes.push(`"${text(r.label, 40)}" changed, so its approval was cleared. It needs a fresh approval.`);
      return { ...r, approved: false };
    }
    // Same label seen as approved but renamed counts as new: the approval was for the old claim.
    if (!isAdministrator) { notes.push(`"${text(r.label, 40)}" was not approved: only an administrator can approve a company figure.`); return { ...r, approved: false }; }
    return { ...r, approved: true };
  });
  return { rows: out, notes };
}

/** Figures the public page may show. Hidden, unapproved, invalid, duplicate and surplus rows are dropped; fewer than two left means no row at all. */
export function publicFigures(data: Row | undefined | null, year = new Date().getUTCFullYear()): PublicFigures | null {
  if (!data || data.figures_show !== true) return null;
  const items: PublicFigure[] = [];
  const seen = new Set<string>();
  for (const r of rows(data.company_figures)) {
    if (r.visible !== true || r.approved !== true || figureRowProblem(r, year)) continue;
    const k = norm(text(r.label, 200));
    if (seen.has(k)) continue;
    seen.add(k);
    const kind: FigureKind = r.kind === "year" ? "year" : "number";
    const unit = text(r.unit, 40);
    items.push({ label: text(r.label, 40), value: r.value as number, kind, suffix: kind === "number" && r.suffix === "+" ? "+" : "", ...(unit ? { unit } : {}) });
    if (items.length === FIGURE_MAX) break;
  }
  if (items.length < FIGURE_MIN_SHOWN) return null;
  const heading = text(data.figures_heading, 60);
  return { ...(heading && !MARKUP.test(heading) ? { heading } : {}), items };
}

/** What the editor should tell the team about the current draft. */
export function figuresStatus(data: Row | undefined | null, year = new Date().getUTCFullYear()): { shown: number; message: string } {
  const d = data ?? {};
  const list = rows(d.company_figures);
  const eligible = publicFigures({ ...d, figures_show: true }, year)?.items.length ?? 0;
  const ok = list.filter((r) => r.visible === true && r.approved === true && !figureRowProblem(r, year)).length;
  if (d.figures_show !== true) return { shown: 0, message: "The figures row is switched off, so nothing shows on the homepage." };
  if (eligible >= FIGURE_MIN_SHOWN) return { shown: eligible, message: `The homepage shows ${eligible} figures.` };
  return { shown: 0, message: `Only ${ok} figure${ok === 1 ? " is" : "s are"} visible, approved and valid. At least ${FIGURE_MIN_SHOWN} are needed, so no figures row is shown on the homepage.` };
}

export function formatFigure(f: PublicFigure): string { return f.kind === "year" ? String(f.value) : `${f.value.toLocaleString("en-GB")}${f.suffix}`; }
