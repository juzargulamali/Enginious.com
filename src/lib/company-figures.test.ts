import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFigureApproval, figureRowProblem, figuresStatus, formatFigure, publicFigures, validateFigures } from "./company-figures";

const Y = 2026;
const row = (o: Record<string, unknown> = {}) => ({ label: "Team members", value: 120, kind: "number", suffix: "+", unit: "across three offices", visible: true, approved: true, ...o });
const data = (rows: unknown[], extra: Record<string, unknown> = {}) => ({ figures_show: true, company_figures: rows, ...extra });

test("hidden by default: old records, empty and invalid payloads", () => {
  assert.equal(publicFigures(undefined, Y), null);
  assert.equal(publicFigures({}, Y), null);
  assert.equal(publicFigures({ figures_show: "yes", company_figures: [row(), row({ label: "B" })] }, Y), null);
  assert.equal(publicFigures({ figures_show: true, company_figures: "oops" }, Y), null);
});
test("two approved visible figures show; one does not", () => {
  assert.equal(publicFigures(data([row(), row({ label: "Countries served", value: 9, suffix: "" })]), Y)?.items.length, 2);
  assert.equal(publicFigures(data([row()]), Y), null);
});
test("unapproved or hidden figures never display", () => {
  const p = publicFigures(data([row(), row({ label: "B", value: 3 }), row({ label: "C", approved: false }), row({ label: "D", visible: false })]), Y);
  assert.deepEqual(p?.items.map((i) => i.label), ["Team members", "B"]);
});
test("at most four, in the stored order, duplicates dropped", () => {
  const p = publicFigures(data(["A", "B", "C", "D", "E"].map((l) => row({ label: l })).concat([row({ label: "a" })])), Y);
  assert.deepEqual(p?.items.map((i) => i.label), ["A", "B", "C", "D"]);
});
test("the public projection carries no private or approval fields", () => {
  const p = publicFigures(data([row({ source_ref: "secret", approver: "x" }), row({ label: "B" })], { _figures_evidence: [{ source_ref: "secret" }] }), Y)!;
  assert.equal(JSON.stringify(p).includes("secret"), false);
  assert.deepEqual(Object.keys(p.items[0]).sort(), ["kind", "label", "suffix", "unit", "value"]);
});
test("validation: blank, invalid, negative, zero, overlong, duplicate, future, decimals, markup", () => {
  for (const bad of [{ label: "" }, { value: undefined }, { value: "12" }, { value: -4 }, { value: 0 }, { value: 2.5 }, { label: "x".repeat(41) }, { unit: "y".repeat(41) }, { label: "<b>Hi</b>" }, { unit: "https://a.b" }, { kind: "year", value: 2027 }, { kind: "year", value: 1850 }, { kind: "year", value: 2015, suffix: "+" }, { unit: "over 100%" }])
    assert.notEqual(figureRowProblem(row(bad), Y), "", JSON.stringify(bad));
  assert.equal(figureRowProblem(row({ kind: "year", value: 2015, suffix: "" }), Y), "");
  assert.equal(figureRowProblem(row(), Y), "");
});
test("duplicate labels and more than four visible are reported", () => {
  assert.ok(validateFigures(data([row(), row({ value: 4 })]), Y)["company_figures.1.label"]);
  assert.ok(validateFigures(data(["A", "B", "C", "D", "E"].map((l) => row({ label: l }))), Y).company_figures);
});
test("a changed claim loses its approval, whoever saves", () => {
  const prev = [row()];
  for (const admin of [true, false]) {
    const r = applyFigureApproval(prev, [row({ value: 121 })], admin);
    assert.equal(r.rows[0].approved, false); assert.equal(r.notes.length, 1);
  }
  assert.equal(applyFigureApproval(prev, [row({ visible: false })], false).rows[0].approved, true); // visibility is not the claim
});
test("only an administrator can approve a new figure", () => {
  assert.equal(applyFigureApproval([], [row()], false).rows[0].approved, false);
  assert.equal(applyFigureApproval([row({ approved: false })], [row()], true).rows[0].approved, true);
  assert.equal(applyFigureApproval([row({ approved: false })], [row()], false).rows[0].approved, false);
});
test("editor status explains fewer than two", () => {
  assert.match(figuresStatus(data([row()]), Y).message, /At least 2/);
  assert.match(figuresStatus({}, Y).message, /switched off/);
});
test("formatting", () => {
  assert.equal(formatFigure({ label: "x", value: 1200, kind: "number", suffix: "+" }), "1,200+");
  assert.equal(formatFigure({ label: "x", value: 2014, kind: "year", suffix: "" }), "2014");
});
