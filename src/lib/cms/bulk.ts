export type BulkKind = "done" | "unchanged" | "skipped" | "failed";
export interface BulkLike { ok: boolean; message?: string }
/** done = changed or published now; unchanged = already live or already had the value; skipped = archived; failed = blocked or errored. */
export const bulkKind = (r: BulkLike): BulkKind => !r.ok ? (/^Archived/.test(r.message ?? "") ? "skipped" : "failed") : /already live|Already had|Did not have|unchanged/i.test(r.message ?? "") ? "unchanged" : "done";
/** The most records one bulk action may touch, in the page, the confirmation and the server. */
export const BULK_MAX = 50;
