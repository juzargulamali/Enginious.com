// Dry run for a pasted batch of APPROVED legacy redirects (tab separated: old path, new path, Approved[, note]).
// Pure. The server action runs the same function again with context read from the database before it creates anything, and it only
// ever creates DISABLED 301 rules. Nothing here infers approval, enables a rule, or imports a real register.
import { FILE_LIKE, RESERVED, cleanPath } from "../redirect-resolve.ts";

export const MAX_BATCH = 50;
export interface BatchContext {
  /** Sources of every rule that exists now (enabled or not). */
  existing: { source: string; target: string; enabled: boolean }[];
  /** Internal addresses that are published pages today: the fixed pages and the published records that have a page. */
  livePaths: ReadonlySet<string>;
}
export interface BatchRow { line: number; source: string; target: string; note: string; reason: string }
export interface BatchPlan { rows: BatchRow[]; valid: number; invalid: number; tooMany: boolean; ok: boolean }

const PATH = /^\/[A-Za-z0-9_.~-]+(?:\/[A-Za-z0-9_.~-]+)*$/;
const dot = (s: string) => /(^|\/)\.{1,2}(\/|$)/.test(s);

export function planRedirects(text: string, ctx: BatchContext): BatchPlan {
  const lines = String(text ?? "").split(/\r?\n/).map((raw, i) => ({ raw, line: i + 1 })).filter((l) => l.raw.trim());
  const existingBySource = new Map(ctx.existing.map((r) => [cleanPath(r.source), r]));
  const firstBySource = new Map<string, number>();
  const parsed = lines.map(({ raw, line }) => {
    const cols = raw.split("\t").map((v) => v.trim());
    const [from = "", to = "", approval = "", note = "", ...extra] = cols;
    return { line, from, to, approval, note, extra, columns: cols.length, source: from.length > 1 ? from.replace(/\/+$/, "") : from };
  });
  for (const r of parsed) if (!firstBySource.has(r.source)) firstBySource.set(r.source, r.line);
  const sources = new Set(parsed.map((r) => r.source));
  const rows: BatchRow[] = parsed.map((r) => {
    const why = (() => {
      if (r.columns < 3 || r.extra.length || r.approval.toLowerCase() !== "approved") return "Expected: old path, new path, Approved (tab separated). Rows not marked Approved are never created.";
      if (/^https?:|^\/\//i.test(r.to) || /^https?:/i.test(r.from)) return "External addresses are not part of this batch. Add those one by one.";
      if (/[?#]/.test(r.from) || /[?#]/.test(r.to)) return "Use a plain path without ? or # in this batch.";
      if (!PATH.test(r.source) || dot(r.source) || r.source.length > 200) return "The old path is not a valid internal path.";
      if (!PATH.test(r.to) || dot(r.to) || r.to.length > 500) return "The new path is not a valid internal path.";
      if (RESERVED.test(r.source) || RESERVED.test(r.to)) return "Admin, API and framework paths cannot be used.";
      if (FILE_LIKE.test(r.source) || FILE_LIKE.test(r.to)) return "File and PDF addresses are handled separately and cannot be redirected here.";
      const first = firstBySource.get(r.source);
      if (first !== undefined && first !== r.line) return `Duplicate old path (also on row ${first}). One rule per old path.`;
      if (existingBySource.has(r.source)) return "A rule for this old path already exists.";
      if (ctx.livePaths.has(r.source)) return "This old path is a live page today. Retire or rename the page first; a page is not a redirect decision.";
      if (r.to === r.source) return "The new path is the same as the old path.";
      if (!ctx.livePaths.has(r.to)) return "The new path is not a published page (it may be pending, unpublished or misspelt).";
      return "";
    })();
    return { line: r.line, source: r.source, target: r.to, note: r.note.slice(0, 300), reason: why };
  });
  // Chains and loops among the valid rows and against existing rules: a destination must not itself be redirected.
  const batchSource = new Map(rows.filter((r) => !r.reason).map((r) => [r.source, r.target]));
  for (const r of rows) {
    if (r.reason) continue;
    const next = batchSource.get(r.target);
    if (next !== undefined) r.reason = next === r.source ? "Loop: the new path redirects back to the old path (also in this batch)." : "Chain: the new path is itself redirected in this batch. Point to the final page.";
    else if (existingBySource.get(r.target)?.enabled || existingBySource.has(r.target)) r.reason = "Chain: the new path already has a redirect rule. Point to the final page.";
  }
  void sources;
  const valid = rows.filter((r) => !r.reason).length;
  const tooMany = rows.length > MAX_BATCH;
  return { rows, valid, invalid: rows.length - valid, tooMany, ok: rows.length > 0 && !tooMany && valid === rows.length };
}

/** Internal addresses that are published pages: fixed pages plus published records with a page. */
export function livePathSet(fixed: Iterable<string>, published: { type: string; slug: string }[], pathOf: (type: string, slug: string) => string | null): Set<string> {
  const out = new Set<string>();
  for (const f of fixed) out.add(f.length > 1 ? f.replace(/\/+$/, "") : f);
  for (const p of published) { const path = pathOf(p.type, p.slug); if (path) out.add(path); }
  return out;
}
