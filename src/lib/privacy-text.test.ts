import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPrivacyApproval, textFingerprint } from "./privacy-text";

const base = { privacy_notice_text: "Notice.", privacy_retention_text: "Kept 12 months." };
test("an administrator can approve complete wording and the fingerprint is stored", () => {
  const r = applyPrivacyApproval({ privacy_status: "provisional" }, { ...base, privacy_status: "approved" }, true);
  assert.equal(r.data.privacy_status, "approved"); assert.equal(r.data._privacy_text_hash, textFingerprint(base.privacy_notice_text, base.privacy_retention_text));
});
test("an editor cannot approve", () => assert.equal(applyPrivacyApproval({}, { ...base, privacy_status: "approved" }, false).data.privacy_status, "provisional"));
test("editing approved text clears the approval, whoever saves", () => {
  const approved = applyPrivacyApproval({}, { ...base, privacy_status: "approved" }, true).data;
  for (const admin of [true, false]) {
    const r = applyPrivacyApproval(approved, { ...approved, privacy_retention_text: "Kept 24 months.", privacy_status: "approved" }, admin);
    assert.equal(r.data.privacy_status, "provisional"); assert.equal(r.notes.length, 1);
  }
});
test("unchanged approved text stays approved", () => {
  const approved = applyPrivacyApproval({}, { ...base, privacy_status: "approved" }, true).data;
  assert.equal(applyPrivacyApproval(approved, { ...approved }, false).data.privacy_status, "approved");
});
test("incomplete custom wording cannot be approved", () => assert.equal(applyPrivacyApproval({}, { privacy_notice_text: "Only a notice", privacy_status: "approved" }, true).data.privacy_status, "provisional"));
test("a legacy approved record with no custom text keeps its approval; provisional is untouched", () => {
  assert.equal(applyPrivacyApproval({ privacy_status: "approved" }, { privacy_status: "approved" }, false).data.privacy_status, "approved");
  const r = applyPrivacyApproval({}, { privacy_status: "provisional", ...base }, false); assert.equal(r.notes.length, 0);
});
