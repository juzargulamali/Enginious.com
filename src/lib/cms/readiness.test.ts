import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, countStates } from "./readiness.ts";

const draft = { status: "draft", version: 1, published_version: null };
test("states: ready, blocked, awaiting, unknown, live", () => {
  assert.equal(classify(draft, [], true).state, "ready");
  const b = classify(draft, [{ field: "_display_approved", text: "Confirm permission" }, { field: null, text: "link" }], true);
  assert.equal(b.state, "blocked"); assert.match(b.next, /Confirm permission \(and 1 more\)/);
  assert.equal(classify(draft, [], false).state, "awaiting", "passing record in a section not yet started");
  assert.equal(classify(draft, [{ field: null, text: "x" }], false).state, "blocked", "a failing record is blocked even before activation");
  assert.equal(classify(draft, null, true).state, "unknown", "a partial read is never ready");
  assert.equal(classify({ status: "published", version: 3, published_version: 3 }, [], true).state, "live");
  assert.equal(classify({ status: "published", version: 4, published_version: 3 }, [], true).state, "ready", "pending edit that passes");
  assert.match(classify({ status: "published", version: 4, published_version: 3 }, [], true).next, /publish the update/);
  assert.equal(classify({ status: "archived", version: 1, published_version: null }, [], true).state, "live");
});
test("counts ignore live records and keep unknown separate", () => {
  const c = countStates([{ state: "ready" }, { state: "ready" }, { state: "blocked" }, { state: "awaiting" }, { state: "unknown" }, { state: "live" }]);
  assert.deepEqual(c, { ready: 2, blocked: 1, awaiting: 1, unknown: 1 });
});
