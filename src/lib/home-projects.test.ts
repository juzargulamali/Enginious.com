import { test } from "node:test";
import assert from "node:assert/strict";
import { HOME_PROJECT_CAP, homeProjects, homeProof } from "./home-projects";

const mk = (n: number, o: Record<string, unknown> = {}) => ({ slug: `p${n}`, title: `P${n}`, featured: true, outcomes: [{ value: `${n}0`, label: `result ${n}` }], ...o });
const many = (n: number) => Array.from({ length: n }, (_, i) => mk(i + 1));
const STARTER = ["s1", "s2"] as const;

test("the cap is six", () => assert.equal(HOME_PROJECT_CAP, 6));
test("CMS mode, 0 Featured: nothing is added", () => assert.deepEqual(homeProjects([mk(1, { featured: false }), mk(2, { featured: false })], "cms", STARTER), []));
test("CMS mode, 1 Featured: exactly that one", () => assert.deepEqual(homeProjects([mk(1), mk(2, { featured: false })], "cms", STARTER).map((p) => p.slug), ["p1"]));
test("CMS mode, exactly 6 Featured: all six, in the display order", () => assert.deepEqual(homeProjects(many(6), "cms", STARTER).map((p) => p.slug), ["p1", "p2", "p3", "p4", "p5", "p6"]));
test("CMS mode, 7 or more Featured: the first six in display order, the rest are left out", () => {
  assert.deepEqual(homeProjects(many(7), "cms", STARTER).map((p) => p.slug), ["p1", "p2", "p3", "p4", "p5", "p6"]);
  assert.equal(homeProjects(many(12), "cms", STARTER).length, 6);
});
test("reorder: moving a project up puts it first; one that drops out of the six is replaced by the next Featured one", () => {
  const list = many(7); const moved = [list[6], ...list.slice(0, 6)];
  assert.deepEqual(homeProjects(moved, "cms", STARTER).map((p) => p.slug), ["p7", "p1", "p2", "p3", "p4", "p5"]);
});
test("unpublish (the project is no longer in the list): the next Featured one moves in", () => {
  const list = many(7).filter((p) => p.slug !== "p2");
  assert.deepEqual(homeProjects(list, "cms", STARTER).map((p) => p.slug), ["p1", "p3", "p4", "p5", "p6", "p7"]);
});
test("a duplicate slug counts once", () => assert.deepEqual(homeProjects([mk(1), mk(1), mk(2)], "cms", STARTER).map((p) => p.slug), ["p1", "p2"]));
test("starter mode (no CMS project records) tops up with the built-in picks, still capped", () => {
  const list = [mk(1), { slug: "s1", featured: false }, { slug: "s2", featured: false }];
  assert.deepEqual(homeProjects(list, "starter", STARTER).map((p) => p.slug), ["p1", "s1", "s2"]);
  assert.equal(homeProjects([...many(6), { slug: "s1", featured: false }], "starter", STARTER).length, 6);
});
test("proof: first verified outcome of each selected project, at most two, never invented", () => {
  const sel = [mk(1), mk(2, { outcomes: [] }), mk(3, { outcomes: undefined }), mk(4), mk(5)];
  const proof = homeProof(sel);
  assert.deepEqual(proof.map((x) => x.value), ["10", "40"]);
  assert.deepEqual(proof.map((x) => x.project.slug), ["p1", "p4"]);
});
test("proof: no verified outcomes means no proof block; incomplete outcomes are ignored", () => {
  assert.deepEqual(homeProof([mk(1, { outcomes: [] }), mk(2, { outcomes: null })]), []);
  assert.deepEqual(homeProof([mk(1, { outcomes: [{ value: "", label: "x" }, { value: "5", label: "" }] })]), []);
});
