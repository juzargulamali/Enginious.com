// First activation of a starter-backed section (Clients first): the pure rules shared by the server action, the screen and the tests.
// No I/O here. The database re-checks everything at commit time (cms_start_clients); nothing in this file is authority.

export const MAX_SELECTED = 50;
export interface Reason { field: string | null; text: string }
export interface ReviewRow { id: string; title: string; version: number; sort_order: number; featured: boolean; reasons: Reason[] }
export type Scope = "selected" | "all";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validates the ids of a selected-scope request. Returns an error sentence or null. */
export function selectionError(type: string, ids: unknown): string | null {
  if (type !== "client") return "Starting with a selection is available for Clients only.";
  if (!Array.isArray(ids) || !ids.length) return "Select at least one client draft.";
  if (ids.length > MAX_SELECTED) return `Select at most ${MAX_SELECTED} clients at a time.`;
  if (ids.some((id) => typeof id !== "string" || !UUID.test(id))) return "The selection contains an invalid record.";
  if (new Set(ids.map((i: string) => i.toLowerCase())).size !== ids.length) return "The selection lists a client twice.";
  return null;
}

export interface Summary { reviewed: number; blockedRecords: number; reasons: number; passed: number }
/** Unique records versus reasons: 27 blocked records with 28 reasons are 27 records and 28 reasons, never "28 drafts". */
export function summarise(rows: ReviewRow[]): Summary {
  const blocked = rows.filter((r) => r.reasons.length);
  return { reviewed: rows.length, blockedRecords: blocked.length, reasons: blocked.reduce((n, r) => n + r.reasons.length, 0), passed: rows.length - blocked.length };
}

/** The reviewed list must be exactly the list the database will be asked to publish (same records, order, versions, order flags). */
export function sameReviewed(current: ReviewRow[], confirmed: unknown): boolean {
  if (!Array.isArray(confirmed) || confirmed.length !== current.length) return false;
  return current.every((r, i) => { const c = confirmed[i] as Partial<ReviewRow> | undefined; return !!c && c.id === r.id && c.version === r.version && c.title === r.title && c.sort_order === r.sort_order && c.featured === r.featured; });
}

/** Whether a field anchor can be linked in the editor (public fields and approvals are real fields; link labels are not). */
export const fieldAnchor = (type: string, id: string, field: string | null) => `/admin/content/${type}/${id}${field ? `#f-${field}` : ""}`;

// ---------------------------------------------------------------------------------------------- confirmation state machine
// One state for the review of a scope. The selection can change, the user can cancel, navigate back or refresh while a request is
// in flight: a response only counts if the epoch it was started under is still current. Nothing here is persisted, so a refresh
// or Back navigation starts at "idle" and no stale approval can come back.
export type Phase = "idle" | "checking" | "reviewed" | "publishing" | "done";
export interface ReviewState { phase: Phase; epoch: number; scope: Scope | null; rows: ReviewRow[]; approved: boolean; error: string; published: number }
export const initialReview: ReviewState = { phase: "idle", epoch: 0, scope: null, rows: [], approved: false, error: "", published: 0 };
export type ReviewAction =
  | { type: "check"; scope: Scope }
  | { type: "checked"; epoch: number; rows: ReviewRow[] }
  | { type: "failed"; epoch: number; error: string }
  | { type: "approve"; value: boolean }
  | { type: "publish" }
  | { type: "published"; epoch: number; count: number }
  | { type: "reset" };       // cancel, selection changed, scope changed, page shown from the back/forward cache

export function reviewReducer(s: ReviewState, a: ReviewAction): ReviewState {
  switch (a.type) {
    case "check": return { ...initialReview, epoch: s.epoch + 1, phase: "checking", scope: a.scope };
    case "checked": return a.epoch !== s.epoch || s.phase !== "checking" ? s : { ...s, phase: "reviewed", rows: a.rows, approved: false, error: "" };
    case "failed": return a.epoch !== s.epoch ? s : { ...initialReview, epoch: s.epoch, error: a.error };
    case "approve": return s.phase === "reviewed" && !s.rows.some((r) => r.reasons.length) ? { ...s, approved: a.value } : s;
    case "publish": return s.phase === "reviewed" && s.approved && !s.rows.some((r) => r.reasons.length) ? { ...s, phase: "publishing" } : s;
    case "published": return a.epoch !== s.epoch || s.phase !== "publishing" ? s : { ...initialReview, epoch: s.epoch, phase: "done", published: a.count };
    case "reset": return { ...initialReview, epoch: s.epoch + 1 };
  }
}

/** Repeat import is blocked once a section was imported or has adopted the CMS (finding 10). Pure so the server action and tests share it. */
export function importBlock(state: { adopted: boolean; importedBefore: boolean }): string | null {
  if (state.adopted) return "This section is already published from the CMS. Starter import is closed; publish records one by one from the list.";
  if (state.importedBefore) return "Starter import was already run. Review the existing drafts instead; importing again could duplicate renamed records.";
  return null;
}
