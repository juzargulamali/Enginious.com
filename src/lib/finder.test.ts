import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_ANSWERS, FINDER_DEFAULTS, cleanAnswers, finderReadiness, fitsMinimum, hasFitData, recommend, resolveFinder, techFit, type FinderTech, type TechFit } from "./finder.ts";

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
  assert.match(tooSmall.excluded[0].reason, /confirmed minimum: width 6 m, depth 4 m, height 3 m/);
  assert.deepEqual(tooSmall.results.map((x) => x.slug), ["u"]);
  assert.ok(tooSmall.results[0].unknown.includes("A minimum space is not confirmed"));
  const turned = recommend(config, cat, A({ event: ev, space: "custom", dims: { width: 4, depth: 6 } }));
  assert.deepEqual(turned.excluded, [], "a footprint may be turned");
  assert.ok(turned.results.find((x) => x.slug === "c")!.reasons.some((x) => /Fits the dimensions you gave/.test(x.text)));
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
