import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeRepeatedSteps } from "./steps.ts";

test("a heading entered twice is shown once, in its first place, with the fuller description", () => {
  const out = mergeRepeatedSteps([
    { title: "Installation", body: "On site." },
    { title: "Support", body: "Operation and maintenance." },
    { title: "Support", body: "We operate, maintain and update what we built, for one event or for years." },
  ]);
  assert.deepEqual(out.map((s) => s.title), ["Installation", "Support"]);
  assert.equal(out[1].body, "We operate, maintain and update what we built, for one event or for years.");
});

test("case and spacing do not make a heading different; the first spelling is kept", () => {
  const out = mergeRepeatedSteps([{ title: "Support", body: "A longer description here." }, { title: "  support ", body: "Short." }, { title: "Hardware  &  engineering" }, { title: "Hardware & engineering", body: "Built in-house." }]);
  assert.deepEqual(out, [{ title: "Support", body: "A longer description here." }, { title: "Hardware  &  engineering", body: "Built in-house." }]);
});

test("different headings are never combined, order is kept, and the input is not changed", () => {
  const input = [{ title: "Strategy", body: "a" }, { title: "Software", body: "b" }, { title: "Support", body: "c" }, { title: "Support & training", body: "d" }];
  const copy = JSON.parse(JSON.stringify(input));
  assert.deepEqual(mergeRepeatedSteps(input), input);
  assert.deepEqual(input, copy);
  assert.deepEqual(mergeRepeatedSteps([]), []);
});
