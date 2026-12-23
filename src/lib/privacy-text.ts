// Editable privacy wording and its approval (E05-11). The status switch is not a copy editor, and a save never grants approval:
//  - "approved" survives a save only while the wording is exactly what an administrator approved (the server's fingerprint, never the browser's);
//  - NEW approval happens only through approvePrivacy (an explicit administrator action on the SAVED wording, and only for a complete pair);
//  - restore, import and legacy flags never carry an approval (see clearPrivacyApproval / privacyApprovalProblem).
// Wording is plain text or the site's small safe markdown; no HTML is ever rendered. Nothing here writes policy.
type Row = Record<string, unknown>;
const t = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\r\n/g, "\n") : "");

/** A short fingerprint of the two texts (FNV-1a). Not a secret: it only detects that the text changed after approval. */
export function textFingerprint(notice: unknown, retention: unknown): string {
  const s = `${t(notice)}\u0000${t(retention)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
/** Both the notice and the retention wording are written (whitespace only counts as empty). Only a complete pair can be approved. */
export const privacyPairComplete = (d: Row | null | undefined) => !!t(d?.privacy_notice_text) && !!t(d?.privacy_retention_text);

/** Applied at every save of Site settings. Never grants approval; keeps it only while the stored fingerprint still matches. */
export function savePrivacy(prev: Row | null | undefined, next: Row): { data: Row; notes: string[] } {
  const notes: string[] = [];
  const { _privacy_text_hash: _client, ...rest } = next; void _client; // bookkeeping is never taken from the browser
  const fp = textFingerprint(next.privacy_notice_text, next.privacy_retention_text);
  const keeps = prev?.privacy_status === "approved" && typeof prev._privacy_text_hash === "string" && prev._privacy_text_hash === fp && privacyPairComplete(next);
  if (keeps) return { data: { ...rest, privacy_status: "approved", _privacy_text_hash: fp }, notes };
  if (prev?.privacy_status === "approved") notes.push("The privacy wording changed after it was approved, so the notice is back to Provisional. Save it, then an administrator must approve the saved wording again.");
  else if (next.privacy_status === "approved") notes.push("Approving is a separate step. The notice stays Provisional until an administrator approves the saved wording.");
  return { data: { ...rest, privacy_status: "provisional" }, notes };
}

/** Explicit administrator approval of the SAVED wording, identified by the fingerprint the administrator reviewed. */
export function approvePrivacy(saved: Row, seenFp: string, isAdministrator: boolean): { ok: true; data: Row } | { ok: false; error: string } {
  if (!isAdministrator) return { ok: false, error: "Only an administrator can approve the privacy notice." };
  if (!privacyPairComplete(saved)) return { ok: false, error: "Write both the notice and the retention wording, save, then approve. A partial or empty pair cannot be approved." };
  const fp = textFingerprint(saved.privacy_notice_text, saved.privacy_retention_text);
  if (fp !== seenFp) return { ok: false, error: "The saved wording is different from the one you reviewed. Reload and review it again." };
  return { ok: true, data: { ...saved, privacy_status: "approved", _privacy_text_hash: fp } };
}

/** Why a draft's "approved" flag cannot be trusted. Empty when it is absent or genuinely verified (complete pair, matching fingerprint). */
export function privacyApprovalProblem(d: Row | null | undefined): string {
  if (d?.privacy_status !== "approved") return "";
  if (!privacyPairComplete(d)) return "The privacy notice is marked approved but the notice and retention wording are not both written.";
  if (d._privacy_text_hash !== textFingerprint(d.privacy_notice_text, d.privacy_retention_text)) return "The privacy notice is marked approved, but the wording is not the wording an administrator approved.";
  return "";
}
export function clearPrivacyApproval(d: Row): Row { const { _privacy_text_hash: _h, ...rest } = d; void _h; return { ...rest, privacy_status: "provisional" }; }

/** What the public privacy page shows. Custom wording is used only when it is approved AND complete; otherwise the built-in notice and the pending-retention warning stay. */
export function privacyView(s: { privacyStatus?: string; privacyNotice?: string; privacyRetention?: string }): { provisional: boolean; notice?: string; retention?: string } {
  const ok = s.privacyStatus === "approved" && !!t(s.privacyNotice) && !!t(s.privacyRetention);
  return ok ? { provisional: false, notice: t(s.privacyNotice), retention: t(s.privacyRetention) } : { provisional: true };
}
