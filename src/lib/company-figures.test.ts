import { test } from "node:test";
import assert from "node:assert/strict";
import { approveFigure, clearFigureApprovals, figureFingerprint, followRenames, saveFigures, unverifiedFigureApprovals, figureRowProblem, figuresStatus, formatFigure, publicFigures, validateFigures } from "./company-figures";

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
const T = { id: "fg_aaaaaaaaaaaa", label: "Team members", value: 30, kind: "number", suffix: "", unit: "", visible: true, approved: false };
// Approve through the same path the server uses: save, then approve the saved row.
function approved(rows: Record<string, unknown>[]) {
  let d: Record<string, unknown> = { company_figures: [], _figures_approved: [] };
  d = { company_figures: saveFigures(d, rows.map((r) => ({ ...r, id: undefined }))).rows };
  for (const r of d.company_figures as Record<string, unknown>[]) { const a = approveFigure(d, r.id as string, figureFingerprint(r), true, Y); assert.ok(a.ok); if (a.ok) d = { company_figures: a.rows, _figures_approved: a.ledger }; }
  return d;
}
test("saving never grants approval, even for an administrator ticking the box", () => {
  const r = saveFigures({}, [{ ...T, id: undefined, approved: true }]);
  assert.equal(r.rows[0].approved, false); assert.equal(r.notes.length, 1); assert.ok(/^fg_/.test(r.rows[0].id as string));
});
test("explicit approval: administrators only, saved row only, exact claim, valid values", () => {
  const d = saveFigures({}, [{ ...T, id: undefined }]); const saved = { company_figures: d.rows };
  const id = d.rows[0].id as string, fp = figureFingerprint(d.rows[0]);
  assert.equal(approveFigure(saved, id, fp, false, Y).ok, false);
  assert.equal(approveFigure(saved, "fg_missingmissing", fp, true, Y).ok, false);
  assert.equal(approveFigure(saved, id, "00000000", true, Y).ok, false);
  assert.equal(approveFigure({ company_figures: [{ ...d.rows[0], value: -1 }] }, id, figureFingerprint({ ...d.rows[0], value: -1 }), true, Y).ok, false);
  assert.equal(approveFigure(saved, id, fp, true, Y).ok, true);
});
test("R3: changing only the value clears approval; renaming clears it; rename AND change clears it; stale checkbox cannot bring it back", () => {
  const d = approved([T]); const id = (d.company_figures as { id: string }[])[0].id;
  const cur = (o: Record<string, unknown>) => saveFigures(d, [{ ...(d.company_figures as object[])[0], ...o, approved: true }]);
  for (const o of [{ value: 42 }, { label: "Countries served" }, { label: "Projects delivered", value: 99 }, { suffix: "+" }, { unit: "in total" }, { kind: "year", value: 2015 }]) {
    const r = cur(o); assert.equal(r.rows[0].approved, false, JSON.stringify(o)); assert.equal(r.rows[0].id, id); assert.equal(r.ledger.length, 0);
  }
  const same = cur({}); assert.equal(same.rows[0].approved, true); assert.equal(same.ledger.length, 1);
});
test("R3: reorder, hide and case or spacing in the label keep a genuine approval; new, copied and re-added rows do not inherit one", () => {
  const d = approved([T, { ...T, label: "Countries served", value: 9 }]); const [a, b] = d.company_figures as Record<string, unknown>[];
  const reorder = saveFigures(d, [b, a].map((r) => ({ ...r, approved: true })));
  assert.deepEqual(reorder.rows.map((r) => r.approved), [true, true]);
  assert.equal(saveFigures(d, [{ ...a, visible: false, approved: true }]).rows[0].approved, true);
  assert.equal(saveFigures(d, [{ ...a, label: "  TEAM   members ", approved: true }]).rows[0].approved, true);
  const copied = saveFigures(d, [a, { ...a }].map((r) => ({ ...r, approved: true })));
  assert.equal(copied.rows[0].approved, true); assert.equal(copied.rows[1].approved, false); assert.notEqual(copied.rows[0].id, copied.rows[1].id);
  const removedThenAdded = saveFigures(saveFigures(d, []) as never, [{ ...a, approved: true }]);
  assert.equal(removedThenAdded.rows[0].approved, false);
  const forged = saveFigures(d, [{ ...a, id: "fg_forgedforged1", approved: true }]);
  assert.equal(forged.rows[0].approved, false); assert.notEqual(forged.rows[0].id, "fg_forgedforged1");
});
test("R3: swapping two labels clears both approvals", () => {
  const d = approved([T, { ...T, label: "Countries served", value: 9 }]); const [a, b] = d.company_figures as Record<string, unknown>[];
  const r = saveFigures(d, [{ ...a, label: b.label, approved: true }, { ...b, label: a.label, approved: true }]);
  assert.deepEqual(r.rows.map((x) => x.approved), [false, false]);
});
test("R3: legacy approved rows without an id or ledger are unverified and cleared", () => {
  const legacy = { company_figures: [{ ...T, id: undefined, approved: true }, { ...T, label: "B", id: undefined, approved: true }] };
  assert.deepEqual(unverifiedFigureApprovals(legacy), ["Team members", "B"]);
  const cleared = clearFigureApprovals(legacy, true); assert.deepEqual(unverifiedFigureApprovals(cleared), []);
  assert.equal((cleared.company_figures as { approved: boolean }[]).some((r) => r.approved), false);
  assert.equal(saveFigures(legacy, legacy.company_figures as never).rows.some((r) => r.approved), false);
});
test("R3: evidence rows follow a rename by figure id", () => {
  const d = approved([T]); const a = (d.company_figures as Record<string, unknown>[])[0];
  const ev = followRenames(d, [{ ...a, label: "Countries served" }], [{ label: "Team members", source_ref: "LOG-1" }, { label: "Other", source_ref: "LOG-2" }]);
  assert.deepEqual(ev.map((e) => e.label), ["Countries served", "Other"]);
});
test("public projection still needs 2 to 4 eligible rows and never carries ids, ledger or evidence", () => {
  const d = approved([T, { ...T, label: "Countries served", value: 9 }]);
  const p = publicFigures({ figures_show: true, ...d, _figures_evidence: [{ source_ref: "LOG-1" }] }, Y)!;
  assert.equal(p.items.length, 2); assert.equal(/fg_|LOG-1|fp/.test(JSON.stringify(p)), false);
  assert.equal(publicFigures({ figures_show: true, company_figures: [(d.company_figures as object[])[0]] }, Y), null);
});
test("editor status explains fewer than two", () => {
  assert.match(figuresStatus(data([row()]), Y).message, /At least 2/);
  assert.match(figuresStatus({}, Y).message, /switched off/);
});
test("formatting", () => {
  assert.equal(formatFigure({ label: "x", value: 1200, kind: "number", suffix: "+" }), "1,200+");
  assert.equal(formatFigure({ label: "x", value: 2014, kind: "year", suffix: "" }), "2014");
});

import { figuresFlow } from "./company-figures";
{
  const row = (label: string, extra: Record<string, unknown> = {}) => ({ id: "fg_" + label.toLowerCase().replace(/\W/g, ""), label, value: 10, kind: "number", suffix: "", visible: true, ...extra });
  test("figures flow: off, 1 of 2, approve next, ready to publish, published", () => {
    const off = figuresFlow({ figures_show: false, company_figures: [row("Team")] }, null, null);
    assert.equal(off.draft.state, "off"); assert.match(off.summary, /Live: figures hidden\. Draft: switched off/);
    const one = { figures_show: true, company_figures: [row("Team", { approved: true }), row("Countries")] };
    const f1 = figuresFlow(one, one, null);
    assert.equal(f1.draft.state, "hidden"); assert.equal(f1.next, "approve"); assert.match(f1.summary, /Live: figures hidden\. Draft: 1 of 2 required figures ready\. Approve Countries to continue\./);
    const two = { figures_show: true, company_figures: [row("Team", { approved: true }), row("Countries", { approved: true })] };
    const f2 = figuresFlow(two, two, null); assert.equal(f2.next, "publish"); assert.equal(f2.needsPublish, true);
    const f3 = figuresFlow(two, two, two); assert.equal(f3.next, "none"); assert.equal(f3.live.state, "shown"); assert.equal(f3.needsPublish, false);
  });
  test("figures flow: unsaved edit, changed since approval, invalid, hidden row, live row would drop below two", () => {
    const live = { figures_show: true, company_figures: [row("Team", { approved: true }), row("Countries", { approved: true })] };
    const edited = { figures_show: true, company_figures: [row("Team", { approved: true }), row("Countries", { value: 11 })] };
    const f = figuresFlow(edited, edited, live); assert.equal(f.rows[1].state, "changed"); assert.equal(f.wouldHideLive, true); assert.equal(f.needsPublish, true);
    const unsaved = figuresFlow({ ...edited, company_figures: [row("Team", { approved: true }), row("Countries", { value: 12, approved: true })] }, edited, live);
    assert.equal(unsaved.rows[1].state, "unsaved"); assert.equal(unsaved.next, "save");
    const bad = figuresFlow({ figures_show: true, company_figures: [row("Team", { approved: true }), row("Bad", { value: -3 })] }, null, null); assert.equal(bad.rows[1].state, "problem");
    const hid = figuresFlow({ figures_show: true, company_figures: [row("Team", { approved: true }), row("Hid", { visible: false })] }, null, null); assert.equal(hid.rows[1].state, "hidden");
    assert.equal(figuresFlow(edited, edited, live, { liveReadable: false }).live.state, "unavailable");
  });
}
