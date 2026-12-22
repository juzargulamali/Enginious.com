import { test } from "node:test";
import assert from "node:assert/strict";
import { buildView, finderView } from "./feature-visibility.ts";
import { resolveFinder, type FinderTech } from "../finder.ts";

const fit = (k: string) => ({ events: [k], objectives: ["engage"], preferences: ["play"], spaces: ["small"], pairs: [], avoid: [], hidden: false });
const techs = (n: number): FinderTech[] => Array.from({ length: n }, (_, i) => ({ slug: "t" + i, name: "T" + i, category: "c", tags: [], eventTypes: [], fit: fit("expo") } as unknown as FinderTech));
const cfg = (enabled: boolean) => resolveFinder({ enabled, ...{} });

test("Finder: empty, draft-only, published-off, published-on, published with edits", () => {
  const empty = finderView({ record: null, live: null, liveTechs: [], workTechs: techs(8) });
  assert.deepEqual([empty.config, empty.switch, empty.effective], ["none", "none", false]);
  assert.match(empty.previewUses, /simulation/);
  const draft = finderView({ record: { status: "draft", version: 2, publishedVersion: null }, live: null, liveTechs: [], workTechs: techs(8) });
  assert.deepEqual([draft.config, draft.switch, draft.effective], ["draft-only", "none", false]);
  const off = finderView({ record: { status: "published", version: 1, publishedVersion: 1 }, live: cfg(false), liveTechs: techs(8), workTechs: techs(8) });
  assert.deepEqual([off.config, off.switch, off.effective], ["published", "off", false]); assert.ok(off.reasons.some((r) => /switched off/.test(r)));
  const on = finderView({ record: { status: "published", version: 1, publishedVersion: 1 }, live: cfg(true), liveTechs: techs(8), workTechs: techs(8) });
  assert.deepEqual([on.config, on.switch, on.effective], ["published", "on", on.effective]);
  const edited = finderView({ record: { status: "published", version: 3, publishedVersion: 1 }, live: cfg(true), liveTechs: techs(8), workTechs: techs(8) });
  assert.equal(edited.config, "published-edited");
  assert.equal(edited.switch, "on", "the switch shown is the PUBLISHED one");
});
test("Finder: a ticked draft never makes it public; too few published technologies keeps it off", () => {
  const few = finderView({ record: { status: "published", version: 1, publishedVersion: 1 }, live: cfg(true), liveTechs: techs(2), workTechs: techs(40) });
  assert.equal(few.effective, false); assert.ok(few.reasons.some((r) => /suitability information/.test(r)));
  const unpublishedTick = finderView({ record: { status: "draft", version: 1, publishedVersion: null }, live: cfg(true), liveTechs: techs(40), workTechs: techs(40) });
  assert.equal(unpublishedTick.effective, false, "a draft record has no public effect even if the draft says enabled");
});
test("Build: empty, draft-only, published-off, published-on", () => {
  const empty = buildView({ siteDraftOn: false, siteLive: null, stagesPublished: 0, stagesTotal: 0, stagesDraftOnly: 0 });
  assert.deepEqual([empty.config, empty.switch, empty.effective], ["none", "none", false]);
  const draft = buildView({ siteDraftOn: true, siteLive: null, stagesPublished: 0, stagesTotal: 5, stagesDraftOnly: 5 });
  assert.deepEqual([draft.config, draft.switch, draft.effective], ["draft-only", "none", false]); assert.match(draft.configLabel, /draft Site settings only/);
  const off = buildView({ siteDraftOn: true, siteLive: { enabled: false }, stagesPublished: 5, stagesTotal: 5, stagesDraftOnly: 0 });
  assert.deepEqual([off.config, off.switch, off.effective], ["published", "off", false]);
  const on = buildView({ siteDraftOn: true, siteLive: { enabled: true }, stagesPublished: 5, stagesTotal: 5, stagesDraftOnly: 0 });
  assert.deepEqual([on.switch, on.effective, on.reasons], ["on", true, []]);
  const oneStage = buildView({ siteDraftOn: true, siteLive: { enabled: true }, stagesPublished: 1, stagesTotal: 5, stagesDraftOnly: 4 });
  assert.equal(oneStage.effective, false); assert.ok(oneStage.reasons.some((r) => /at least two/.test(r)));
});
