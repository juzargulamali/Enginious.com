import assert from "node:assert/strict";
import { test } from "node:test";
import { badgeText, enquiryScope, scopeSentence } from "./briefScope.ts";

const project = Array.from({ length: 14 }, (_, i) => `p${i + 1}`); // a project with fourteen technologies

test("own picks and project suggestions add up once: 2 own (both on the project) + 12 suggestions = 14", () => {
  const s = enquiryScope(["p1", "p2"], project, []);
  assert.equal(s.own.length, 2);
  assert.equal(s.suggestions.length, 12);
  assert.equal(s.total, 14);
  assert.equal(new Set(s.selected).size, 14, "nothing is counted twice");
  assert.equal(scopeSentence(s, "Global Health Exhibition 2025"), "14 technologies: 2 personally selected, 12 from Global Health Exhibition 2025");
  assert.equal(badgeText(s.total, true), "14");
});

test("a suggestion that was left out stays out and nothing takes its place", () => {
  const s = enquiryScope(["p1"], project, ["p3", "p4"]);
  assert.deepEqual(s.leftOut, ["p3", "p4"]);
  assert.equal(s.total, 12);
  assert.ok(!s.selected.includes("p3") && !s.selected.includes("p4"));
});

test("an own pick outside the project is added to the project's list, not merged into it", () => {
  const s = enquiryScope(["other"], ["p1", "p2"], []);
  assert.deepEqual(s.selected, ["other", "p1", "p2"]);
});

test("a reference project with every suggestion left out is not shown as empty", () => {
  const s = enquiryScope([], ["p1", "p2"], ["p1", "p2"]);
  assert.equal(s.total, 0);
  assert.equal(badgeText(s.total, true), "Ref");
  assert.equal(scopeSentence(s, "Cityscape"), "Reference project Cityscape, no technologies selected");
  assert.equal(badgeText(0, false), "", "no decorative zero counter");
});

test("more than forty is reported, never cut", () => {
  const big = Array.from({ length: 45 }, (_, i) => `b${i}`);
  const s = enquiryScope(["x"], big, []);
  assert.equal(s.total, 46);
  assert.equal(s.over, 6);
});

test("without a reference project only the own selection counts", () => {
  const s = enquiryScope(["a", "b", "a"], [], ["a"]);
  assert.deepEqual(s.selected, ["a", "b"]);
  assert.equal(scopeSentence(s), "2 technologies selected");
});
