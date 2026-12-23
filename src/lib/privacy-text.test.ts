import { test } from "node:test";
import assert from "node:assert/strict";
import { privacyMaterial, privacyPairComplete, privacyView, savePrivacy } from "./privacy-text";

const base = { privacy_notice_text: "Notice.", privacy_retention_text: "Kept 12 months." };
// A stored draft an administrator approved through cms_approve_site_setting (proven against Postgres in scripts/test/approvals-db.cjs).
const approvedDraft = () => ({ ...base, privacy_status: "approved" });

test("saving never approves, even when the request says approved and an administrator saves", () => {
  const r = savePrivacy({ privacy_status: "provisional", ...base }, { ...base, privacy_status: "approved" });
  assert.equal(r.data.privacy_status, "provisional"); assert.equal(r.notes.length, 1);
});
test("only a complete pair counts as approvable material", () => {
  assert.equal(privacyPairComplete(base), true);
  assert.equal(privacyPairComplete({ privacy_notice_text: "Only a notice" }), false, "partial");
  assert.equal(privacyPairComplete({ privacy_notice_text: "  ", privacy_retention_text: "\n" }), false, "whitespace only");
  assert.notEqual(privacyMaterial("a", "b"), privacyMaterial("a", "c"));
  assert.equal(privacyMaterial(" a ", "b\r\n"), privacyMaterial("a", "b\n"));
});
test("R2: an approved pair edited by an administrator becomes provisional and a stale 'approved' resubmission cannot reapprove it", () => {
  const first = savePrivacy(approvedDraft(), { ...approvedDraft(), privacy_retention_text: "Kept 24 months.", privacy_status: "approved" });
  assert.equal(first.data.privacy_status, "provisional");
  const second = savePrivacy(first.data, { ...first.data, privacy_status: "approved" }); // the stale form sends the old flag again
  assert.equal(second.data.privacy_status, "provisional");
});
test("an unrelated save keeps a genuine approval; client-supplied bookkeeping is ignored", () => {
  const d = approvedDraft();
  assert.equal(savePrivacy(d, { ...d, default_seo_title: "x" }).data.privacy_status, "approved");
  const forged = savePrivacy({ ...base, privacy_status: "provisional" }, { ...base, privacy_status: "approved", _privacy_text_hash: "x", _approvals: { privacy: "x" } });
  assert.equal(forged.data.privacy_status, "provisional"); assert.equal(forged.data._privacy_text_hash, undefined); assert.equal(forged.data._approvals, undefined);
});
test("an approved flag with no stored approval, or with the database update missing, is not carried over", () => {
  assert.equal(savePrivacy({ privacy_status: "provisional" }, { privacy_status: "approved" }).data.privacy_status, "provisional");
  assert.equal(savePrivacy(approvedDraft(), { ...approvedDraft() }, false).data.privacy_status, "provisional");
});
test("the public view uses custom wording only when approved and complete", () => {
  assert.deepEqual(privacyView({ privacyStatus: "approved", privacyNotice: "N", privacyRetention: "R" }), { provisional: false, notice: "N", retention: "R" });
  assert.deepEqual(privacyView({ privacyStatus: "provisional", privacyNotice: "N", privacyRetention: "R" }), { provisional: true });
  assert.deepEqual(privacyView({ privacyStatus: "approved", privacyNotice: "N" }), { provisional: true });
  assert.equal(privacyPairComplete({ privacy_notice_text: "a", privacy_retention_text: " " }), false);
});
