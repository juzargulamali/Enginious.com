// Finding 15: audit filters, parsed once and tested. Dates are UTC days, inclusive at both ends; a bad value is reported, never silently ignored.
export const AUDIT_PAGE = 50;
export interface AuditParams { page?: string; who?: string; action?: string; target?: string; day?: string; from?: string; to?: string }
export interface AuditFilters { who: string; action: string; target: string; from: string; to: string; page: number; errors: string[]; fromIso?: string; toIso?: string }

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = (d: string) => { if (!DAY.test(d)) return NaN; const ms = Date.parse(d + "T00:00:00Z"); return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== d ? NaN : ms; }; // a calendar overflow such as 02-30 is invalid
const clean = (v: string | undefined, max: number) => (v ?? "").trim().slice(0, max);

export function parseAudit(q: AuditParams): AuditFilters {
  const errors: string[] = [];
  // "day" (older links) means a single day: from = to.
  let from = clean(q.from ?? q.day, 10), to = clean(q.to ?? q.day, 10);
  const f = from ? dayMs(from) : NaN, t = to ? dayMs(to) : NaN;
  if (from && Number.isNaN(f)) { errors.push("The start date is not a valid date (use YYYY-MM-DD). It was ignored."); from = ""; }
  if (to && Number.isNaN(t)) { errors.push("The end date is not a valid date (use YYYY-MM-DD). It was ignored."); to = ""; }
  if (from && to && dayMs(from) > dayMs(to)) { errors.push("The start date is after the end date, so no entries can match."); }
  const page = Math.min(100000, Math.max(1, parseInt(q.page ?? "1", 10) || 1));
  return {
    who: clean(q.who, 200), action: clean(q.action, 80), target: clean(q.target, 200), from, to, page, errors,
    fromIso: from ? new Date(dayMs(from)).toISOString() : undefined,
    toIso: to ? new Date(dayMs(to) + 86_400_000).toISOString() : undefined, // exclusive upper bound = the whole end day is included
  };
}
export const auditActive = (f: AuditFilters) => !!(f.who || f.action || f.target || f.from || f.to);
export const auditPages = (total: number) => Math.max(1, Math.ceil(total / AUDIT_PAGE));
