// Editable privacy wording and its approval (E05-11). The status switch is not a copy editor: "approved" is only kept while it matches the exact text
// the owner approved. Wording is plain text or the site's small safe markdown; no HTML is ever rendered. Nothing here writes policy.
type Row = Record<string, unknown>;
const t = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\r\n/g, "\n") : "");

/** A short fingerprint of the two texts (FNV-1a). Not a secret: it only detects that the text changed after approval. */
export function textFingerprint(notice: unknown, retention: unknown): string {
  const s = `${t(notice)}\u0000${t(retention)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

export function applyPrivacyApproval(prev: Row | null | undefined, next: Row, isAdministrator: boolean): { data: Row; notes: string[] } {
  const notes: string[] = [];
  if (next.privacy_status !== "approved") return { data: next, notes };
  const fp = textFingerprint(next.privacy_notice_text, next.privacy_retention_text);
  const custom = !!t(next.privacy_notice_text) || !!t(next.privacy_retention_text);
  const wasApproved = prev?.privacy_status === "approved";
  const stored = typeof prev?._privacy_text_hash === "string" ? (prev._privacy_text_hash as string) : textFingerprint("", "");
  const reset = (why: string) => { notes.push(why); const { _privacy_text_hash: _drop, ...rest } = next; void _drop; return { data: { ...rest, privacy_status: "provisional" } as Row, notes }; };
  if (wasApproved) return stored === fp ? { data: { ...next, _privacy_text_hash: fp }, notes } : reset("The privacy wording changed after it was approved, so the notice is back to Provisional. The owner must approve the current wording again.");
  if (!isAdministrator) return reset("Only an administrator can mark the privacy notice as approved. It stays Provisional.");
  if (custom && (!t(next.privacy_notice_text) || !t(next.privacy_retention_text))) return reset("The notice and the retention wording must both be filled in before they can be approved. It stays Provisional.");
  return { data: { ...next, _privacy_text_hash: fp }, notes };
}
