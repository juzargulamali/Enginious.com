// Editable privacy wording and its approval (E05-11). The status switch is not a copy editor, and a save never grants approval:
//  - "approved" survives a save only while the wording is exactly what an administrator approved. The DATABASE decides (trigger content_items_a_site_approvals,
//    migration 20261223000000_site_approvals.sql); this file only predicts that for the editor's notes and never trusts the browser;
//  - NEW approval happens only through cms_approve_site_setting (an explicit administrator action on the SAVED wording, and only for a complete pair);
//  - restore, import, creation and direct writes never carry an approval (the database clears them).
// Wording is plain text or the site's small safe markdown; no HTML is ever rendered. Nothing here writes policy.
type Row = Record<string, unknown>;
const t = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\r\n/g, "\n") : "");

/** What an approval of the wording covers: the two texts as written. (The database applies the same rule and is the authority.) */
export const privacyMaterial = (notice: unknown, retention: unknown) => `${t(notice)}\u0000${t(retention)}`;
/** Both the notice and the retention wording are written (whitespace only counts as empty). Only a complete pair can be approved. */
export const privacyPairComplete = (d: Row | null | undefined) => !!t(d?.privacy_notice_text) && !!t(d?.privacy_retention_text);

/**
 * Applied at every save of Site settings. Predicts what the database does (it is the authority, and never grants approval on a save): "approved" is
 * kept only while the stored notice was approved and the wording is exactly what it was. `keepApprovals` is false when the approvals database update is not installed.
 */
export function savePrivacy(prev: Row | null | undefined, next: Row, keepApprovals = true): { data: Row; notes: string[] } {
  const notes: string[] = [];
  const { _privacy_text_hash: _client, _approvals: _a, _figures_approved: _f, ...rest } = next as Row; void _client; void _a; void _f; // bookkeeping is never taken from the browser
  const keeps = keepApprovals && prev?.privacy_status === "approved" && privacyMaterial(prev.privacy_notice_text, prev.privacy_retention_text) === privacyMaterial(next.privacy_notice_text, next.privacy_retention_text) && privacyPairComplete(next);
  if (keeps) return { data: { ...rest, privacy_status: "approved" }, notes };
  if (prev?.privacy_status === "approved") notes.push("The privacy wording changed after it was approved, so the notice is back to Provisional. Save it, then an administrator must approve the saved wording again.");
  else if (next.privacy_status === "approved") notes.push("Approving is a separate step. The notice stays Provisional until an administrator approves the saved wording.");
  return { data: { ...rest, privacy_status: "provisional" }, notes };
}

export function privacyView(s: { privacyStatus?: string; privacyNotice?: string; privacyRetention?: string }): { provisional: boolean; notice?: string; retention?: string } {
  const ok = s.privacyStatus === "approved" && !!t(s.privacyNotice) && !!t(s.privacyRetention);
  return ok ? { provisional: false, notice: t(s.privacyNotice), retention: t(s.privacyRetention) } : { provisional: true };
}
