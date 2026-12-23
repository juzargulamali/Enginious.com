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

/** What an approval covers: the claim as a visitor reads it. Label case and spacing do not matter; value, kind, suffix and note do. */
export function figureFingerprint(r: Row): string {
  const kind = r.kind === "year" ? "year" : "number";
  const s = [norm(text(r.label, 200)), String(r.value ?? ""), kind, r.suffix === "+" ? "+" : "", text(r.unit, 200)].join("\u0000");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

const ID_RE = /^fg_[a-z0-9]{10,24}$/;
const newId = () => "fg_" + (globalThis.crypto?.randomUUID?.().replace(/-/g, "").slice(0, 14) ?? Math.random().toString(36).slice(2, 16).padEnd(14, "0"));
/** The server-held record of which exact claim an administrator approved, per stable row id. Internal; never public. */
export type FigureLedger = { id: string; fp: string }[];
const ledgerOf = (v: unknown): FigureLedger => (Array.isArray(v) ? v.filter((e): e is { id: string; fp: string } => typeof e?.id === "string" && typeof e?.fp === "string") : []);

/**
 * Server-owned approval rule, applied at every save of Site settings. The browser cannot grant an approval here.
 *  - Every row gets a stable id. An id the stored draft does not know, or one used twice, is replaced (a copied or new row is a new row).
 *  - A row keeps its approval only while its claim is exactly the one approved (checked against the server's ledger, not the checkbox).
 *  - Renaming, changing the value, kind, suffix or note, or any approval that has no ledger entry (legacy rows) clears it.
 *  - New approval happens only through approveFigure (an explicit administrator action on the SAVED claim).
 */
export function saveFigures(prevData: Row | null | undefined, next: Row[]): { rows: Row[]; ledger: FigureLedger; notes: string[] } {
  const before = rows(prevData?.company_figures);
  const known = new Set(before.map((b) => b.id).filter((i): i is string => typeof i === "string" && ID_RE.test(i)));
  const led = ledgerOf(prevData?._figures_approved);
  const used = new Set<string>();
  const notes: string[] = [];
  const ledger: FigureLedger = [];
  const out = next.map((r) => {
    let id = typeof r.id === "string" && ID_RE.test(r.id) && known.has(r.id) && !used.has(r.id) ? r.id : "";
    if (!id) { do id = newId(); while (used.has(id) || known.has(id)); }
    used.add(id);
    const entry = led.find((e) => e.id === id);
    const wasApproved = !!entry && before.some((b) => b.id === id && figureFingerprint(b) === entry.fp);
    const row: Row = { ...r, id, approved: false };
    if (wasApproved && entry!.fp === figureFingerprint(row)) { row.approved = true; ledger.push({ id, fp: entry!.fp }); }
    else if (r.approved === true || wasApproved) notes.push(wasApproved ? `"${text(r.label, 40)}" changed, so its approval was cleared. Save it, then approve the saved figure.` : `"${text(r.label, 40)}" was not approved. Approving is a separate step: save the figure, then use Approve (administrators only).`);
    return row;
  });
  return { rows: out, ledger, notes };
}

/** Explicit administrator approval of one SAVED figure, identified by id and the fingerprint the administrator saw. */
export function approveFigure(data: Row, rowId: string, seenFp: string, isAdministrator: boolean, year = new Date().getUTCFullYear()): { ok: true; rows: Row[]; ledger: FigureLedger } | { ok: false; error: string } {
  if (!isAdministrator) return { ok: false, error: "Only an administrator can approve a company figure." };
  const list = rows(data.company_figures);
  const row = list.find((r) => r.id === rowId);
  if (!row) return { ok: false, error: "That figure is not in the saved draft. Save it first." };
  const problem = figureRowProblem(row, year);
  if (problem) return { ok: false, error: `It cannot be approved yet: ${problem}` };
  if (figureFingerprint(row) !== seenFp) return { ok: false, error: "The saved figure is different from the one you reviewed. Reload and review it again." };
  const ledger = ledgerOf(data._figures_approved).filter((e) => e.id !== rowId);
  ledger.push({ id: rowId, fp: seenFp });
  return { ok: true, rows: list.map((r) => (r.id === rowId ? { ...r, approved: true } : r)), ledger };
}

/** Approvals that are ticked but not backed by the server's record of an administrator approval of this exact claim (legacy, imported, restored or edited elsewhere). */
export function unverifiedFigureApprovals(data: Row | null | undefined): string[] {
  const led = ledgerOf(data?._figures_approved);
  return rows(data?.company_figures).filter((r) => r.approved === true && !(typeof r.id === "string" && led.some((e) => e.id === r.id && e.fp === figureFingerprint(r)))).map((r) => text(r.label, 40) || "(no label)");
}
export function clearFigureApprovals(data: Row, onlyUnverified = true): Row {
  const led = ledgerOf(data._figures_approved);
  const list = rows(data.company_figures).map((r) => (r.approved === true && (!onlyUnverified || !(typeof r.id === "string" && led.some((e) => e.id === r.id && e.fp === figureFingerprint(r)))) ? { ...r, approved: false } : r));
  const keep = onlyUnverified ? led.filter((e) => list.some((r) => r.id === e.id && r.approved === true)) : [];
  return { ...data, company_figures: list, _figures_approved: keep };
}

/** Restricted evidence rows follow a figure when it is renamed (same id), so a source reference never ends up under the wrong or no figure. */
export function followRenames(prevData: Row | null | undefined, nextRows: Row[], evidence: unknown): Row[] {
  const prevById = new Map(rows(prevData?.company_figures).filter((r) => typeof r.id === "string").map((r) => [r.id as string, norm(text(r.label, 200))]));
  const rename = new Map<string, string>();
  for (const r of nextRows) { const old = typeof r.id === "string" ? prevById.get(r.id) : undefined; const now = norm(text(r.label, 200)); if (old && old !== now) rename.set(old, text(r.label, 40)); }
  return rows(evidence).map((e) => { const k = norm(text(e.label, 200)); return rename.has(k) ? { ...e, label: rename.get(k) } : e; });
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

export type FigureRowState = "approved" | "awaiting" | "changed" | "hidden" | "problem" | "unsaved";
export interface FiguresFlow {
  /** What visitors see now, from the published copy ("unavailable" when it could not be read). */
  live: { state: "shown" | "hidden" | "unavailable"; count: number };
  /** What a publish of the SAVED draft would show. */
  draft: { state: "off" | "hidden" | "ready"; count: number; eligible: number };
  rows: { id: string; label: string; state: FigureRowState; detail: string }[];
  /** One sentence: live state, draft state and the next action. */
  summary: string;
  next: "switch-on" | "add" | "save" | "approve" | "publish" | "none";
  /** True when the draft would change what visitors see (so a publish is needed). */
  needsPublish: boolean;
  /** Publishing while the live row is shown and the draft would drop below two. */
  wouldHideLive: boolean;
}

/** The whole figures journey in one place. `draft` is the working copy as shown in the form, `saved` the last saved draft, `live` the published copy. */
export function figuresFlow(draft: Row, saved: Row | null | undefined, live: Row | null | undefined, opts: { liveReadable?: boolean; unsaved?: boolean; year?: number } = {}): FiguresFlow {
  const year = opts.year ?? new Date().getUTCFullYear();
  const base = saved ?? draft;
  const liveReadable = opts.liveReadable !== false;
  const liveFigs = liveReadable ? publicFigures(live ?? null, year) : null;
  const liveInfo: FiguresFlow["live"] = !liveReadable ? { state: "unavailable", count: 0 } : liveFigs ? { state: "shown", count: liveFigs.items.length } : { state: "hidden", count: 0 };
  const liveRows = new Map(rows(live?.company_figures).filter((r) => typeof r.id === "string").map((r) => [r.id as string, r]));
  const savedRows = rows(base.company_figures);
  const formRows = rows(draft.company_figures);
  const unsavedIds = new Set<string>();
  formRows.forEach((r, i) => { const s = savedRows.find((x) => x.id && x.id === r.id); if (!r.id || !s || figureFingerprint(s) !== figureFingerprint(r) || s.visible !== r.visible) unsavedIds.add(String(r.id ?? `new-${i}`)); });
  const out: FiguresFlow["rows"] = formRows.map((r, i) => {
    const id = String(r.id ?? `new-${i}`); const label = text(r.label, 40) || `Figure ${i + 1}`;
    if (unsavedIds.has(id)) return { id, label, state: "unsaved", detail: "Not saved yet. Save the draft first." };
    const problem = figureRowProblem(r, year);
    if (r.visible !== true) return { id, label, state: "hidden", detail: "Switched off for the homepage (Visible is not ticked)." };
    if (problem) return { id, label, state: "problem", detail: problem };
    if (r.approved === true) return { id, label, state: "approved", detail: "Approved." };
    const was = typeof r.id === "string" ? liveRows.get(r.id) : undefined;
    return was && was.approved === true ? { id, label, state: "changed", detail: "Changed since it was approved. Approve the saved version again." } : { id, label, state: "awaiting", detail: "Waiting for administrator approval." };
  });
  const ready = out.filter((r) => r.state === "approved").length;
  const eligible = publicFigures({ ...base, figures_show: true }, year)?.items.length ?? 0;
  const on = base.figures_show === true;
  const draftInfo: FiguresFlow["draft"] = !on ? { state: "off", count: 0, eligible } : eligible >= FIGURE_MIN_SHOWN ? { state: "ready", count: eligible, eligible } : { state: "hidden", count: 0, eligible };
  const awaiting = out.find((r) => r.state === "awaiting" || r.state === "changed");
  const liveText = liveInfo.state === "unavailable" ? "Live: could not be read." : liveInfo.state === "shown" ? `Live: ${liveInfo.count} figures shown.` : "Live: figures hidden.";
  let next: FiguresFlow["next"] = "none"; let tail = "";
  if (opts.unsaved || out.some((r) => r.state === "unsaved") || (draft.figures_show === true) !== on) { next = "save"; tail = "Save the draft to continue."; }
  else if (!on) { next = out.length ? "switch-on" : "add"; tail = out.length ? "Switch the row on to continue." : "Switch the row on and add figures."; }
  else if (draftInfo.state === "ready") {
    const same = JSON.stringify(liveFigs?.items ?? null) === JSON.stringify(publicFigures({ ...base, figures_show: true }, year)?.items) && (liveFigs?.heading ?? "") === text(base.figures_heading, 60) && live?.figures_show === true;
    next = same ? "none" : "publish"; tail = same ? "Nothing to publish for the figures." : "Publish Site settings to show them.";
  } else if (awaiting) { next = "approve"; tail = `Approve ${awaiting.label} to continue.`; }
  else { next = "add"; tail = "Make at least two figures visible, valid and approved."; }
  const draftText = draftInfo.state === "off" ? "Draft: switched off." : draftInfo.state === "ready" ? `Draft: ${draftInfo.count} figures ready.` : `Draft: ${Math.min(ready, FIGURE_MIN_SHOWN)} of ${FIGURE_MIN_SHOWN} required figures ready.`;
  const needsPublish = next === "publish" || (liveInfo.state === "shown" && draftInfo.state !== "ready") || (liveInfo.state === "hidden" && draftInfo.state === "ready");
  return { live: liveInfo, draft: draftInfo, rows: out, summary: `${liveText} ${draftText} ${tail}`, next, needsPublish, wouldHideLive: liveInfo.state === "shown" && draftInfo.state !== "ready" && ready >= 0 };
}
