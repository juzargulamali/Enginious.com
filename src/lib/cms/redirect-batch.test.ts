import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_BATCH, livePathSet, planRedirects } from "./redirect-batch.ts";

const live = livePathSet(["/", "/work", "/company"], [{ type: "project", slug: "alpha" }, { type: "client", slug: "nopage" }], (t, s) => (t === "project" ? `/work/${s}` : null));
const ctx = (extra: Partial<Parameters<typeof planRedirects>[1]> = {}) => ({ existing: [], livePaths: live, ...extra });
const row = (...c: string[]) => c.join("\t");
const reason = (line: string, c = ctx()) => planRedirects(line, c).rows[0].reason;

test("a clean approved row is valid and nothing is inferred", () => {
  const p = planRedirects(row("/old", "/work/alpha", "Approved", "legacy page"), ctx());
  assert.deepEqual([p.valid, p.invalid, p.ok], [1, 0, true]); assert.equal(p.rows[0].note, "legacy page");
  assert.match(reason(row("/old", "/work/alpha")), /Approved/, "no approval column");
  assert.match(reason(row("/old", "/work/alpha", "Pending")), /Approved/);
  assert.equal(planRedirects(row("/old", "/work/alpha", "approved"), ctx()).ok, true, "case-insensitive marker, never inferred when absent");
});
test("invalid paths, reserved routes, files and PDFs", () => {
  for (const bad of ["old", "/a b", "/a//b", "/../x", "/a/./b", "/%2e/x"]) assert.match(reason(row(bad, "/work/alpha", "Approved")), /not a valid/, bad);
  assert.match(reason(row("/admin/x", "/work/alpha", "Approved")), /Admin, API/);
  assert.match(reason(row("/api/x", "/work/alpha", "Approved")), /Admin, API/);
  assert.match(reason(row("/_next/x", "/work/alpha", "Approved")), /Admin, API/);
  assert.match(reason(row("/files/brochure.pdf", "/work/alpha", "Approved")), /PDF/);
  assert.match(reason(row("/old", "/x.pdf", "Approved")), /PDF|not a published/);
  assert.match(reason(row("/old?x=1", "/work/alpha", "Approved")), /without \? or #/);
  assert.match(reason(row("/old", "/work/alpha#a", "Approved")), /without \? or #/);
});
test("external, pending and unpublished targets are refused", () => {
  assert.match(reason(row("/old", "https://example.org/x", "Approved")), /External/);
  assert.match(reason(row("/old", "//example.org/x", "Approved")), /External/);
  assert.match(reason(row("/old", "/work/beta-pending", "Approved")), /not a published page/);
  assert.match(reason(row("/old", "/clients/nopage", "Approved")), /not a published page/);
});
test("an existing page is not a redirect decision; an existing rule is not duplicated", () => {
  assert.match(reason(row("/work", "/company", "Approved")), /live page/);
  assert.match(reason(row("/old", "/work/alpha", "Approved"), ctx({ existing: [{ source: "/old", target: "/company", enabled: false }] })), /already exists/);
  assert.match(reason(row("/old/", "/work/alpha", "Approved"), ctx({ existing: [{ source: "/old", target: "/company", enabled: true }] })), /already exists/, "trailing slash is the same path");
});
test("duplicate sources are an error but duplicate targets are fine", () => {
  const dupSrc = planRedirects([row("/a", "/work/alpha", "Approved"), row("/a", "/company", "Approved")].join("\n"), ctx());
  assert.deepEqual(dupSrc.rows.map((r) => !!r.reason), [false, true]); assert.match(dupSrc.rows[1].reason, /also on row 1/);
  const dupTarget = planRedirects([row("/a", "/work/alpha", "Approved"), row("/b", "/work/alpha", "Approved")].join("\n"), ctx());
  assert.equal(dupTarget.ok, true);
});
test("loops and chains (in the batch and against existing rules)", () => {
  const live2 = livePathSet(["/p", "/q"], [], () => null);
  const c = { existing: [], livePaths: live2 };
  assert.equal(planRedirects(row("/p", "/p", "Approved"), c).rows[0].reason !== "", true);
  // sources that are live pages are refused first; use a context where the old paths are not live
  const c2 = { existing: [], livePaths: new Set(["/final"]) };
  assert.match(planRedirects(row("/a", "/a", "Approved"), c2).rows[0].reason, /same as the old/);
  const chain = planRedirects([row("/a", "/b", "Approved"), row("/b", "/final", "Approved")].join("\n"), { existing: [], livePaths: new Set(["/b", "/final"]) });
  assert.match(chain.rows[1].reason, /live page/, "a redirect source that is also a destination page is refused on its own");
  const chain2 = planRedirects([row("/a", "/b", "Approved"), row("/b", "/final", "Approved")].join("\n"), { existing: [], livePaths: new Set(["/b", "/final"]).add("/b") });
  assert.ok(chain2.rows.some((r) => r.reason));
  const viaExisting = planRedirects(row("/a", "/b", "Approved"), { existing: [{ source: "/b", target: "/final", enabled: true }], livePaths: new Set(["/b", "/final"]) });
  assert.match(viaExisting.rows[0].reason, /Chain/);
  const loop = planRedirects([row("/a", "/b", "Approved"), row("/b", "/a", "Approved")].join("\n"), { existing: [], livePaths: new Set(["/a", "/b"]) });
  assert.ok(loop.rows.every((r) => r.reason), "both rows refused");
});
test("size limits, empty input and counts", () => {
  assert.equal(planRedirects("", ctx()).ok, false);
  const many = Array.from({ length: MAX_BATCH + 1 }, (_, i) => row("/o" + i, "/work/alpha", "Approved")).join("\n");
  const p = planRedirects(many, ctx()); assert.equal(p.tooMany, true); assert.equal(p.ok, false);
  const exactly = Array.from({ length: MAX_BATCH }, (_, i) => row("/o" + i, "/work/alpha", "Approved")).join("\n");
  assert.equal(planRedirects(exactly, ctx()).ok, true);
  const mixed = planRedirects([row("/ok", "/work/alpha", "Approved"), row("/bad", "/zzz", "Approved")].join("\n"), ctx());
  assert.deepEqual([mixed.valid, mixed.invalid, mixed.ok], [1, 1, false], "one bad row blocks the batch");
});
