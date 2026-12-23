import { test } from "node:test";
import assert from "node:assert/strict";
import { approvePrivacy, clearPrivacyApproval, privacyApprovalProblem, privacyPairComplete, privacyView, savePrivacy, textFingerprint } from "./privacy-text";

const base = { privacy_notice_text: "Notice.", privacy_retention_text: "Kept 12 months." };
const fp = textFingerprint(base.privacy_notice_text, base.privacy_retention_text);
const approvedDraft = () => { const r = approvePrivacy({ ...base, privacy_status: "provisional" }, fp, true); assert.ok(r.ok); return r.ok ? r.data : {}; };

test("saving never approves, even when the request says approved and an administrator saves", () => {
  const r = savePrivacy({ privacy_status: "provisional", ...base }, { ...base, privacy_status: "approved" });
  assert.equal(r.data.privacy_status, "provisional"); assert.equal(r.notes.length, 1);
});
test("approval: administrators only, complete pair only, exact saved wording only", () => {
  const saved = { ...base, privacy_status: "provisional" };
  assert.equal(approvePrivacy(saved, fp, false).ok, false);
  assert.equal(approvePrivacy({ privacy_status: "provisional" }, textFingerprint("", ""), true).ok, false, "both blank");
  assert.equal(approvePrivacy({ privacy_notice_text: "Only a notice" }, textFingerprint("Only a notice", ""), true).ok, false, "partial");
  assert.equal(approvePrivacy({ privacy_notice_text: "  ", privacy_retention_text: "\n" }, textFingerprint(" ", "\n"), true).ok, false, "whitespace only");
  assert.equal(approvePrivacy(saved, "deadbeef", true).ok, false, "a different wording than the one reviewed");
  assert.equal(approvePrivacy(saved, fp, true).ok, true);
});
test("R2: an approved pair edited by an administrator becomes provisional and a stale 'approved' resubmission cannot reapprove it", () => {
  const first = savePrivacy(approvedDraft(), { ...approvedDraft(), privacy_retention_text: "Kept 24 months.", privacy_status: "approved" });
  assert.equal(first.data.privacy_status, "provisional");
  const second = savePrivacy(first.data, { ...first.data, privacy_status: "approved" }); // the stale form sends the old flag again
  assert.equal(second.data.privacy_status, "provisional"); assert.equal(second.data._privacy_text_hash, undefined);
});
test("an unrelated save keeps a genuine approval; a client-supplied hash is ignored", () => {
  const d = approvedDraft();
  assert.equal(savePrivacy(d, { ...d, default_seo_title: "x" }).data.privacy_status, "approved");
  const forged = savePrivacy({ ...base, privacy_status: "provisional" }, { ...base, privacy_status: "approved", _privacy_text_hash: fp });
  assert.equal(forged.data.privacy_status, "provisional");
});
test("legacy flags: approved without a fingerprint, or with empty wording, is not trusted and not silently upgraded", () => {
  assert.notEqual(privacyApprovalProblem({ privacy_status: "approved" }), "");
  assert.notEqual(privacyApprovalProblem({ privacy_status: "approved", ...base }), "");
  assert.notEqual(privacyApprovalProblem({ privacy_status: "approved", ...base, _privacy_text_hash: "00000000" }), "");
  assert.equal(privacyApprovalProblem(approvedDraft()), "");
  assert.equal(savePrivacy({ privacy_status: "approved" }, { privacy_status: "approved" }).data.privacy_status, "provisional");
  assert.equal(clearPrivacyApproval(approvedDraft()).privacy_status, "provisional");
});
test("the public view uses custom wording only when approved and complete", () => {
  assert.deepEqual(privacyView({ privacyStatus: "approved", privacyNotice: "N", privacyRetention: "R" }), { provisional: false, notice: "N", retention: "R" });
  assert.deepEqual(privacyView({ privacyStatus: "provisional", privacyNotice: "N", privacyRetention: "R" }), { provisional: true });
  assert.deepEqual(privacyView({ privacyStatus: "approved", privacyNotice: "N" }), { provisional: true });
  assert.equal(privacyPairComplete({ privacy_notice_text: "a", privacy_retention_text: " " }), false);
});
