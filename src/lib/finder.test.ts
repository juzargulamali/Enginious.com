import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_ANSWERS, FINDER_DEFAULTS, cleanAnswers, finderReadiness, assessSpace, fitsMinimum, hasFitData, minimumText, recommend, resolveFinder, techFit, type FinderTech, type TechFit } from "./finder.ts";

const config = { ...resolveFinder({ enabled: true }) };
const fit = (o: Partial<TechFit> = {}): TechFit => ({ events: [], objectives: [], preferences: [], spaces: [], pairs: [], avoid: [], ...o });
const tech = (slug: string, o: Partial<TechFit> = {}, more: Partial<FinderTech> = {}): FinderTech => ({ slug, name: slug.toUpperCase(), category: "interactive", tags: [], eventTypes: [], fit: fit(o), ...more });
const ev = FINDER_DEFAULTS.events[0].key, ev2 = FINDER_DEFAULTS.events[1].key, ob = FINDER_DEFAULTS.objectives[0].key;
const neutralEvent = FINDER_DEFAULTS.events.find((x) => x.neutral)!.key;
const A = (o: object) => ({ ...EMPTY_ANSWERS, ...o });

test("the built-in configuration carries the owner's questions, and a record overrides a question only when it was edited", () => {
  assert.equal(FINDER_DEFAULTS.events.length, 8); assert.equal(FINDER_DEFAULTS.objectives.length, 8); assert.equal(FINDER_DEFAULTS.preferences.length, 8);
  const c = resolveFinder({ enabled: true, events: [{ label: "Museum Night" }, { label: "Museum night" }, { label: "" }, { label: "Hidden one", hidden: true }] });
  assert.deepEqual(c.events.map((x) => x.key), ["museum-night", "hidden-one"], "keys come from labels; a duplicate key and an empty row are dropped");
  assert.equal(c.objectives.length, 8);
  assert.equal(resolveFinder(null).enabled, false);
});

test("confirmed suitability outranks related, and unknown never counts as a match", () => {
  const cat = [tech("plain"), tech("related", {}, { eventTypes: ["event"] }), tech("confirmed", { events: [ev] }), tech("other-event", { events: [ev2] })];
  const r = recommend(config, cat, A({ event: ev }));
  assert.equal(r.state, "matches");
  assert.deepEqual(r.results.map((x) => [x.slug, x.tier]), [["confirmed", "match"], ["related", "related"]]);
  assert.ok(!r.results.some((x) => x.slug === "plain"), "a technology with nothing recorded is not recommended");
  assert.ok(!r.results.some((x) => x.slug === "other-event"), "recorded for a different answer: not a match, and not excluded either");
  assert.deepEqual(r.excluded, []);
  assert.match(r.results[0].reasons[0].text, /Marked as suitable for/);
  assert.equal(r.results[1].reasons[0].kind, "related");
});

test("what is not recorded is reported as unknown beside a real reason", () => {
  const r = recommend(config, [tech("a", { events: [ev] })], A({ event: ev, objectives: [ob], space: "small" }));
  assert.equal(r.results[0].tier, "match");
  assert.deepEqual(r.results[0].unknown, ["Objectives are not recorded", "Space suitability is not recorded"]);
});

test("only related results gives the state 'related'; nothing honest gives 'none'; no answers gives 'unanswered'", () => {
  assert.equal(recommend(config, [tech("a", {}, { eventTypes: ["event"] })], A({ event: ev })).state, "related");
  assert.equal(recommend(config, [tech("a")], A({ event: ev })).state, "none");
  assert.equal(recommend(config, [tech("a", { events: [ev] })], A({})).state, "unanswered");
  const neutral = recommend(config, [tech("a", { events: [ev] })], A({ event: neutralEvent, space: "unsure" }));
  assert.equal(neutral.criteria, 0, "'Other / not sure' and 'Not sure' add no criterion");
  assert.equal(neutral.state, "unanswered");
});

test("space: a recorded size that does not include the answer excludes with a reason; an unrecorded size never excludes", () => {
  const cat = [tech("big", { events: [ev], spaces: ["large"] }), tech("any", { events: [ev] }), tech("small", { events: [ev], spaces: ["small", "medium"] })];
  const r = recommend(config, cat, A({ event: ev, space: "small" }));
  assert.deepEqual(r.results.map((x) => x.slug), ["small", "any"]);
  assert.deepEqual(r.excluded.map((x) => x.slug), ["big"]);
  assert.match(r.excluded[0].reason, /large spaces, not small/);
});

test("custom dimensions exclude only against a CONFIRMED minimum; an unconfirmed minimum is not used at all", () => {
  const confirmed = techFit({ fit_events: [ev], min_width: 6, min_depth: 4, min_height: 3, min_space_confirmed: true });
  const unconfirmed = techFit({ fit_events: [ev], min_width: 60, min_depth: 40 });
  assert.deepEqual(confirmed.min, { width: 6, depth: 4, height: 3 });
  assert.equal(unconfirmed.min, undefined);
  const cat = [{ ...tech("c"), fit: confirmed }, { ...tech("u"), fit: unconfirmed }];
  const tooSmall = recommend(config, cat, A({ event: ev, space: "custom", dims: { width: 3, depth: 3 } }));
  assert.deepEqual(tooSmall.excluded.map((x) => x.slug), ["c"]);
  assert.match(tooSmall.excluded[0].reason, /floor dimensions you gave are below the recorded minimum.*Minimum installation space: 6 × 4 m, with 3 m clearance\./);
  assert.deepEqual(tooSmall.results.map((x) => x.slug), ["u"]);
  assert.ok(tooSmall.results[0].unknown.includes("A minimum installation space is not confirmed for this technology"));
  assert.equal(tooSmall.results[0].space!.state, "confirm", "no minimum on the record: the space is marked for confirmation, never confirmed");
  const turned = recommend(config, cat, A({ event: ev, space: "custom", dims: { width: 4, depth: 6 } }));
  assert.deepEqual(turned.excluded, [], "a footprint may be turned");
  const c = turned.results.find((x) => x.slug === "c")!;
  assert.ok(!c.reasons.some((x) => /dimensions/i.test(x.text)), "the height was not given: the floor alone is not a confirmed fit");
  assert.equal(c.space!.state, "confirm");
  assert.equal(fitsMinimum({ height: 2 }, { height: 3 }), false);
  assert.equal(fitsMinimum({ width: 2 }, { height: 3 }), true, "nothing comparable is never a failure");
});

test("explicit rules: incompatible with something in the brief is left out (either direction); curated partners are favoured and explained", () => {
  const cat = [tech("a", { events: [ev], avoid: ["x"] }), tech("b", { events: [ev] }), tech("x", { events: [ev], avoid: ["b"], pairs: ["p"] }), tech("p", { events: [ev] }), tech("q", { events: [ev], pairs: ["a"] })];
  const r = recommend(config, cat, A({ event: ev }), { selected: ["x"] });
  assert.deepEqual(r.excluded.map((x) => x.slug).sort(), ["a", "b"]);
  assert.equal(r.results[0].slug, "p", "the curated partner of a selected technology comes first");
  assert.ok(r.results[0].reasons.some((x) => /curated combination with X/.test(x.text)));
  const plain = recommend(config, cat, A({ event: ev }));
  assert.deepEqual(plain.results.find((x) => x.slug === "q")!.pairsWith, ["a"]);
  assert.deepEqual(plain.results.find((x) => x.slug === "a")!.pairsWith, ["q"], "a combination is shown from both sides");
  assert.ok(!plain.results.find((x) => x.slug === "x")!.pairsWith.includes("b"));
});

test("a pair that is also marked incompatible is never offered as a combination", () => {
  const cat = [tech("a", { events: [ev], pairs: ["b"], avoid: ["b"] }), tech("b", { events: [ev] })];
  assert.deepEqual(recommend(config, cat, A({ event: ev })).results.map((x) => x.pairsWith), [[], []]);
});

test("no duplicates, hidden technologies are never returned, and order is stable", () => {
  const cat = [tech("a", { events: [ev] }), tech("a", { events: [ev] }), tech("h", { events: [ev], hidden: true }), tech("b", { events: [ev] })];
  const one = recommend(config, cat, A({ event: ev })), two = recommend(config, cat, A({ event: ev }));
  assert.deepEqual(one.results.map((x) => x.slug), ["a", "b"]);
  assert.deepEqual(one, two);
});

test("location never excludes and adds a reason only where availability is confirmed on the record", () => {
  const cat = [tech("a", { events: [ev] }, { markets: ["ksa"] }), tech("b", { events: [ev] }), tech("c", {}, { markets: ["ksa"] })];
  const r = recommend(config, cat, A({ event: ev, market: "ksa" }));
  assert.deepEqual(r.results.map((x) => x.slug), ["a", "b"]);
  assert.ok(r.results[0].reasons.some((x) => /Availability confirmed for: Saudi Arabia/.test(x.text)));
  assert.equal(recommend(config, cat, A({ market: "ksa" })).state, "unanswered", "location alone recommends nothing");
});

test("answers from storage are cleaned: unknown keys, hidden options and malformed values are dropped", () => {
  const c = resolveFinder({ enabled: true, events: [{ label: "One" }, { label: "Two", hidden: true }] });
  const a = cleanAnswers({ event: "two", objectives: [ob, "nope", ob, 5], space: "custom", dims: { width: "4", depth: 5, height: -1 }, preferences: "x", market: "mars", date: "2027-13-45" }, c);
  assert.deepEqual(a, { objectives: [ob], preferences: [], space: "custom", dims: { width: undefined, depth: 5, height: undefined } });
  assert.deepEqual(cleanAnswers("junk", c), { objectives: [], preferences: [] });
});

test("readiness: not offered until published, switched on and at least five technologies carry suitability", () => {
  const five = [1, 2, 3, 4, 5].map((n) => tech(`t${n}`, { events: [ev] }));
  assert.equal(finderReadiness(null, five, false).ready, false);
  assert.equal(finderReadiness(resolveFinder({}), five).ready, false, "switched off");
  assert.equal(finderReadiness(config, five.slice(0, 4)).ready, false);
  assert.match(finderReadiness(config, five.slice(0, 4)).blockers.join(" "), /4 published technologies carry suitability information; at least 5/);
  assert.equal(finderReadiness(config, [...five.slice(0, 4), tech("h", { events: [ev], hidden: true })]).ready, false, "a technology kept out of the Finder does not count");
  const ok = finderReadiness(config, five);
  assert.equal(ok.ready, true);
  assert.ok(ok.notes.length > 0, "answers nothing is recorded for are noted, not blocking");
  const thin = resolveFinder({ enabled: true, events: [{ label: "Only" }, { label: "Not sure", neutral: true }] });
  assert.match(finderReadiness(thin, five).blockers.join(" "), /What are you planning\?" needs at least two visible options/);
  assert.equal(hasFitData(fit()), false);
});

// ---------------------------------------------------------------------------------------------- correction pass: regression tests
const MIN = { width: 6, depth: 4, height: 3 };
const withMin = (slug: string, o: Partial<TechFit> = {}) => tech(slug, { events: [ev], min: MIN, ...o });
const custom = (dims: object, more: object = {}) => A({ event: ev, space: "custom", dims, ...more });

test("space, three outcomes: assessSpace never infers a missing dimension", () => {
  assert.deepEqual(assessSpace({ height: 4 }, MIN), { state: "incomplete", ok: ["height"], needVisitor: ["floor"], needRecord: [] });
  assert.deepEqual(assessSpace({ width: 4 }, MIN), { state: "incomplete", ok: [], needVisitor: ["height", "floor-other"], needRecord: [] }, "4 m could be the short side once turned");
  assert.equal(assessSpace({ width: 3.9 }, MIN).state, "incompatible", "shorter than the shorter side: no orientation works");
  assert.equal(assessSpace({ depth: 5 }, MIN).state, "incomplete");
  assert.equal(assessSpace({ width: 4, depth: 6, height: 3 }, MIN).state, "fit", "turned footprint, every dimension given");
  assert.equal(assessSpace({ width: 6, depth: 4, height: 3 }, MIN).state, "fit");
  assert.deepEqual(assessSpace({ width: 10, depth: 10, height: 2.9 }, MIN), { state: "incompatible", ok: [], needVisitor: [], needRecord: [], failed: "height" });
  assert.equal(assessSpace({ height: 2 }, MIN).failed, "height", "a known height violation is enough on its own");
  assert.equal(assessSpace({ width: 5, depth: 5, height: 5 }, MIN).failed, "floor", "5 × 5 cannot hold 6 × 4 either way");
  assert.equal(assessSpace({ width: 8, depth: 3, height: 5 }, MIN).failed, "floor");
  // The record itself is incomplete: never a confirmed fit, and said to be the record's gap, not the visitor's.
  assert.deepEqual(assessSpace({ width: 8, depth: 8, height: 5 }, { width: 6, depth: 4 }), { state: "incomplete", ok: ["floor"], needVisitor: [], needRecord: ["height"] });
  assert.deepEqual(assessSpace({ width: 8, depth: 8, height: 5 }, { height: 3 }), { state: "incomplete", ok: ["height"], needVisitor: [], needRecord: ["floor"] });
  assert.equal(assessSpace({ width: 3, height: 5 }, { width: 6, height: 3 }).state, "incomplete", "one recorded floor side and one given side: the other side could be the long one");
  assert.equal(assessSpace({ width: 3, depth: 5, height: 5 }, { width: 6, height: 3 }).state, "incompatible", "both sides given and both shorter than the one recorded side");
  assert.equal(fitsMinimum({ width: 4 }, MIN), true); assert.equal(fitsMinimum({ height: 2 }, MIN), false);
  assert.equal(minimumText(MIN), "Minimum installation space: 6 × 4 m, with 3 m clearance.");
  assert.equal(minimumText({ height: 3 }), "Minimum installation space: 3 m clearance.");
});

test("REPRODUCED DEFECT 2a: height only is NOT a confirmed fit; the result says what is still needed", () => {
  const r = recommend(config, [withMin("t")], custom({ height: 4 }));
  const t = r.results[0];
  assert.deepEqual(r.excluded, []);
  assert.deepEqual(t.reasons.map((x) => x.text), [`Marked as suitable for: ${FINDER_DEFAULTS.events[0].label}`], "recommended for its other reason only");
  assert.equal(t.space!.state, "confirm");
  assert.equal(t.space!.text, "Your ceiling height is suitable. We still need the available floor dimensions.");
  assert.equal(t.space!.minimum, "Minimum installation space: 6 × 4 m, with 3 m clearance.");
  // Same score as the same technology with no space answer at all: partial information earns nothing.
  assert.equal(t.score, recommend(config, [withMin("t")], A({ event: ev })).results[0].score);
});

test("REPRODUCED DEFECT 2b: width 4 m only is NOT excluded (the footprint may be turned), and is not confirmed either", () => {
  const r = recommend(config, [withMin("t")], custom({ width: 4 }));
  assert.deepEqual(r.excluded, []);
  assert.equal(r.results[0].space!.state, "confirm");
  assert.equal(r.results[0].space!.text, "The floor dimension you gave could work. We still need the other floor dimension and the ceiling height.");
  assert.ok(!r.results[0].reasons.some((x) => /dimension/i.test(x.text)));
});

test("space: fully confirmed rotated dimensions are a reason; an insufficient height is a hard exclusion with the minimum stated", () => {
  const fitR = recommend(config, [withMin("t")], custom({ width: 4, depth: 6, height: 3 }));
  assert.ok(fitR.results[0].reasons.some((x) => x.kind === "confirmed" && x.text === "Your dimensions meet the recorded minimum installation space"));
  assert.equal(fitR.results[0].space!.state, "fit");
  assert.match(fitR.results[0].space!.text, /Our team confirms the final fit/, "never a guarantee");
  const low = recommend(config, [withMin("t")], custom({ width: 10, depth: 10, height: 2.5 }));
  assert.deepEqual(low.results, []);
  assert.match(low.excluded[0].reason, /^The ceiling height you gave is below the recorded minimum\. Minimum installation space: 6 × 4 m, with 3 m clearance\.$/);
});

test("space: a missing CMS minimum is told apart from missing visitor dimensions, and behaves as before", () => {
  const cat = [tech("none", { events: [ev] }), tech("floor-only", { events: [ev], min: { width: 6, depth: 4 } })];
  const r = recommend(config, cat, custom({ width: 8, depth: 8, height: 5 }));
  const none = r.results.find((x) => x.slug === "none")!, floor = r.results.find((x) => x.slug === "floor-only")!;
  assert.equal(none.space!.state, "confirm"); assert.ok(none.unknown.includes("A minimum installation space is not confirmed for this technology"));
  assert.match(none.space!.text, /could not be compared/, "missing record data is worded differently from missing visitor dimensions");
  assert.equal(floor.space!.state, "confirm");
  assert.equal(floor.space!.text, "Your floor dimensions are suitable. A minimum ceiling height is not confirmed for this technology yet: ask us and we will confirm.");
  assert.ok(!floor.reasons.some((x) => /dimension/i.test(x.text)), "an incomplete record never earns the confirmed-fit reason");
  // Dimensions alone, nothing else answered, and nothing complete: no technology is recommended on space it cannot confirm.
  assert.equal(recommend(config, [withMin("t")], A({ space: "custom", dims: { height: 4 } })).state, "none");
});

test("space: REPRODUCED, custom dimensions with no confirmed minimum require space confirmation, never a confirmed space", () => {
  const cat = [tech("none", { events: [ev] }), withMin("full", { events: [ev] }), tech("rel", {})];
  const answers = custom({ width: 8, depth: 8, height: 5 });
  const r = recommend(config, cat, answers);
  const none = r.results.find((x) => x.slug === "none")!, full = r.results.find((x) => x.slug === "full")!;
  // Legitimate reasons from other criteria are kept, it is not excluded, and it earns nothing for space.
  assert.equal(none.tier, "match"); assert.ok(none.reasons.length > 0);
  assert.ok(!none.reasons.some((x) => /dimension|space/i.test(x.text)), "no space reason without a recorded minimum");
  assert.ok(!r.excluded.some((x) => x.slug === "none"));
  // Marked for confirmation, with no invented measurement.
  assert.equal(none.space!.state, "confirm"); assert.equal(none.space!.minimum, "");
  assert.match(none.space!.text, /Enginious needs to confirm the installation requirements/);
  assert.doesNotMatch(none.space!.text, /\d/, "no figure appears for a technology with no recorded minimum");
  assert.ok(none.score < full.score, "a confirmed fit outranks an unconfirmed space");
  // No dimensions given: nothing to confirm, as before.
  assert.equal(recommend(config, cat, A({ event: ev })).results.find((x) => x.slug === "none")!.space, undefined);
  assert.equal(recommend(config, cat, A({ event: ev, space: "unsure" })).results.find((x) => x.slug === "none")!.space, undefined);
  // The tier is decided by the other criteria alone: the space state never promotes or demotes.
  for (const x of r.results) assert.equal(x.tier, recommend(config, cat, A({ event: ev })).results.find((y) => y.slug === x.slug)?.tier ?? x.tier);
});

test("space: a chosen size never confirms or overrides a confirmed physical minimum", () => {
  const r = recommend(config, [withMin("t", { spaces: ["small"] })], A({ event: ev, space: "small" }));
  assert.equal(r.results[0].space!.state, "info");
  assert.equal(r.results[0].space!.minimum, "Minimum installation space: 6 × 4 m, with 3 m clearance.");
  assert.ok(r.results[0].reasons.some((x) => x.text === "Recorded as suitable for a small space"), "what the record says is still reported as recorded");
});

test("REPRODUCED DEFECT 1: a partner left out by the answers never appears in 'works well with'", () => {
  const cat = [tech("a", { events: [ev], spaces: ["small"], pairs: ["b"] }), tech("b", { events: [ev], spaces: ["large"] })];
  const r = recommend(config, cat, A({ event: ev, space: "small" }));
  assert.deepEqual(r.excluded.map((x) => x.slug), ["b"]);
  assert.deepEqual(r.results.find((x) => x.slug === "a")!.pairsWith, [], "B is excluded, so it is not suggested beside A");
  // Without the space answer the combination is offered, from both sides.
  const open = recommend(config, cat, A({ event: ev }));
  assert.deepEqual(open.results.map((x) => [x.slug, x.pairsWith]), [["a", ["b"]], ["b", ["a"]]]);
  // The same for a confirmed minimum the dimensions cannot meet, and for a hidden partner.
  const cat2 = [tech("a", { events: [ev], pairs: ["b", "h"] }), withMin("b"), tech("h", { events: [ev], hidden: true })];
  assert.deepEqual(recommend(config, cat2, custom({ height: 2 })).results.find((x) => x.slug === "a")!.pairsWith, []);
  assert.deepEqual(recommend(config, cat2, custom({ height: 4 })).results.find((x) => x.slug === "a")!.pairsWith, ["b"], "incomplete space is not an exclusion");
  // A partner that is not in the catalogue passed in (unpublished) is never named.
  assert.deepEqual(recommend(config, [tech("a", { events: [ev], pairs: ["ghost"] })], A({ event: ev })).results[0].pairsWith, []);
});

test("a partner incompatible with ANOTHER technology in the brief is not suggested, in either direction", () => {
  // a pairs with p; p avoids s (recorded on p). Then the same with the rule recorded on s.
  for (const cat of [
    [tech("a", { events: [ev], pairs: ["p"] }), tech("p", { avoid: ["s"] }), tech("s", { events: [ev] })],
    [tech("a", { events: [ev], pairs: ["p"] }), tech("p"), tech("s", { events: [ev], avoid: ["p"] })],
  ]) {
    const r = recommend(config, cat, A({ event: ev }), { selected: ["s"] });
    assert.deepEqual(r.results.find((x) => x.slug === "a")!.pairsWith, []);
    assert.deepEqual(r.excluded.map((x) => x.slug), ["p"]);
    assert.deepEqual(recommend(config, cat, A({ event: ev })).results.find((x) => x.slug === "a")!.pairsWith, ["p"], "a partner needs no score of its own, only to pass the hard rules");
  }
});

test("the visitor's own selection is never removed: conflicts are explained instead", () => {
  const cat = [tech("a", { events: [ev], avoid: ["b"] }), tech("b", { events: [ev], pairs: ["c"] }), tech("c", { events: [ev] }), tech("big", { events: [ev], spaces: ["large"], pairs: ["c"] })];
  const r = recommend(config, cat, A({ event: ev, space: "small" }), { selected: ["a", "b", "big"] });
  assert.deepEqual(r.conflicts.map((x) => x.slug), ["a", "big"], "one line per conflicting pair, one for the space conflict");
  assert.match(r.conflicts[0].reason, /A and B are both in your brief and are recorded as not recommended together\. Nothing has been removed/);
  assert.match(r.conflicts[1].reason, /BIG is in your brief\. Recorded as suitable for large spaces, not small\. Nothing has been removed/);
  assert.deepEqual(r.excluded, [], "chosen technologies are not listed as left out");
  assert.ok(!r.results.some((x) => ["a", "b", "big"].includes(x.slug)), "and are not recommended again while they conflict");
  const c = r.results.find((x) => x.slug === "c")!;
  assert.ok(!c.reasons.some((x) => /curated combination/.test(x.text)), "a brief item that conflicts is not a reason to recommend its partner");
  assert.deepEqual(c.pairsWith, []);
});

test("CMS preview and public page: one function, so the same answers over the same records give the same result", () => {
  const cat = [tech("a", { events: [ev], spaces: ["small"], pairs: ["b"] }), tech("b", { events: [ev], spaces: ["large"] }), withMin("m")];
  const answers = custom({ width: 4 }, { objectives: [ob] });
  assert.deepEqual(recommend(config, cat, answers, { selected: ["a"] }), recommend(config, structuredClone(cat), structuredClone(answers), { selected: ["a"] }));
});
