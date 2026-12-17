import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_ENQUIRY_TECH, briefRows, labelBrief, legacyColumns, parseBrief, parseEnquiry, readEnquiry, referencePath, settleSelection, structuredColumns, type CatalogueRead } from "./enquiry.ts";

const ID = "11111111-2222-4333-8444-555555555555";
const slugs = (n: number) => Array.from({ length: n }, (_, i) => `tech-${String(i + 1).padStart(2, "0")}`);
const base = { submissionId: ID, region: "uae", name: "Test Person", email: "person@example.test", message: "A message long enough to pass." };
const readable = (ok: (s: string) => boolean, reference?: { slug: string; title: string; id?: string }): CatalogueRead => ({ readable: true, isTechnology: ok, reference });

test("an enquiry accepts 40 technologies in order and refuses 41 with a visible error", () => {
  const forty = parseEnquiry({ ...base, technologies: slugs(40) });
  assert.ok(forty.ok && !forty.honeypot); if (forty.ok && !forty.honeypot) assert.deepEqual(forty.value.technologies, slugs(40));
  const more = parseEnquiry({ ...base, technologies: slugs(41) });
  assert.ok(!more.ok); if (!more.ok) assert.match(more.errors.technologies ?? "", new RegExp(String(MAX_ENQUIRY_TECH)));
});

test("the project brief is optional, validated part by part, and a malformed part is an error, never a silent drop", () => {
  assert.deepEqual(parseBrief(undefined), { ok: true, value: null });
  assert.deepEqual(parseBrief({}), { ok: true, value: null });
  const ok = parseBrief({ event: "exhibition", objectives: ["leads", "leads"], space: { size: "custom", width: 6.004, depth: 4 }, city: " Riyadh ", attendance: 1200, finder: true, unknown: "x" });
  assert.deepEqual(ok, { ok: true, value: { event: "exhibition", objectives: ["leads"], space: { size: "custom", width: 6, depth: 4 }, city: "Riyadh", attendance: 1200, finder: true } });
  for (const bad of [{ event: "Not A Key" }, { objectives: "leads" }, { space: { size: "huge" } }, { space: { width: 0 } }, { space: { height: 1001 } }, { attendance: 1.5 }, { attendance: -3 }, { dateTo: "2027-99-99" }, { venue: "x".repeat(161) }, []]) assert.equal(parseBrief(bad).ok, false, JSON.stringify(bad));
  const whole = parseEnquiry({ ...base, brief: { space: { width: -1 } } });
  assert.ok(!whole.ok);
});

test("labels come from the configuration; an unknown key keeps its key; rows come in one fixed order", () => {
  const b = labelBrief({ event: "exhibition", objectives: ["leads", "gone"], space: { size: "medium" }, venue: "Hall 3", attendance: 500, finder: true }, (q, k) => (k === "gone" ? undefined : `${q}:${k}`));
  assert.deepEqual(b!.objectives, [{ key: "leads", label: "objectives:leads" }, { key: "gone", label: "gone" }]);
  assert.deepEqual(briefRows(b).map((r) => r.label), ["Planning", "Objectives", "Available space", "Venue", "Expected attendance", "Started in the Experience Finder"]);
  assert.deepEqual(briefRows(null), []);
});

test("settling: published kept, not-published recorded apart, unreadable catalogue keeps everything marked unchecked", () => {
  const v = { technologies: ["a", "gone", "b"], referenceProject: "expo", referenceProjectId: ID };
  const checked = settleSelection(v, readable((s) => s !== "gone", { slug: "expo-2", title: "  Expo \n Hall ", id: ID.toUpperCase() }));
  assert.deepEqual(checked, { technologies: ["a", "b"], unmatched: ["gone"], checked: true, reference: { state: "confirmed", slug: "expo-2", title: "Expo Hall", id: ID } });
  const lost = settleSelection(v, readable(() => true, undefined));
  assert.deepEqual(lost.reference, { state: "not_published", slug: "expo", id: ID });
  const outage = settleSelection(v, { readable: false });
  assert.deepEqual(outage, { technologies: ["a", "gone", "b"], unmatched: [], checked: false, reference: { state: "unchecked", slug: "expo", id: ID } });
  assert.equal(settleSelection({ technologies: [], referenceProject: null, referenceProjectId: null }, { readable: false }).reference, null);
});

test("structured storage keeps all 40 in order, the reference in its own columns, and only a pathname in source_path", () => {
  const s = settleSelection({ technologies: slugs(40), referenceProject: "expo", referenceProjectId: ID }, readable(() => true, { slug: "expo", title: "Expo", id: ID }));
  const c = structuredColumns(s, { v: 1, city: "Dubai" }, "/project-brief?ref=expo&also=x#top");
  assert.equal(c.storage_version, 2);
  assert.deepEqual(c.technologies, slugs(40));
  assert.equal(c.source_path, "/project-brief");
  assert.deepEqual([c.reference_project_id, c.reference_project_slug, c.reference_project_title, c.reference_project_state, c.catalogue_checked], [ID, "expo", "Expo", "confirmed", true]);
  const un = structuredColumns(settleSelection({ technologies: ["a"], referenceProject: "expo", referenceProjectId: null }, { readable: false }), null, "/contact");
  assert.deepEqual([un.reference_project_title, un.reference_project_state, un.catalogue_checked], [null, "unchecked", false], "a title is stored only when it was confirmed");
  const view = readEnquiry(c);
  assert.deepEqual(view.technologies, slugs(40));
  assert.deepEqual(view.reference, { state: "confirmed", slug: "expo", id: ID, title: "Expo" });
  assert.equal(view.legacy, false); assert.deepEqual(view.brief, { v: 1, city: "Dubai" });
});

test("earlier schema: 14 round-trip through the old form; an unchecked selection is refused, a general enquiry is not", () => {
  const s = settleSelection({ technologies: slugs(14), referenceProject: "expo", referenceProjectId: ID }, readable(() => true, { slug: "expo", title: "Expo", id: ID }));
  const l = legacyColumns(s, labelBrief({ city: "Dubai" }, () => undefined), "Hello there, a message.", "/project-brief");
  assert.ok(l.ok);
  if (l.ok) {
    assert.equal(l.columns.technologies.length, 12);
    assert.match(l.columns.message, /--- Project brief \(entered by the visitor\) ---\nCity: Dubai$/);
    const view = readEnquiry(l.columns);
    assert.deepEqual(view.technologies, slugs(14), "order is kept beyond twelve");
    assert.equal(view.reference?.slug, "expo"); assert.equal(view.legacy, true);
  }
  const outage = settleSelection({ technologies: ["a"], referenceProject: null, referenceProjectId: null }, { readable: false });
  assert.deepEqual(legacyColumns(outage, null, "A message.", "/contact"), { ok: false, reason: "catalogue_unavailable" });
  const general = settleSelection({ technologies: [], referenceProject: null, referenceProjectId: null }, { readable: false });
  assert.equal(legacyColumns(general, null, "A message.", "/contact").ok, true, "a general enquiry is still stored during an outage");
  const long = legacyColumns(s, labelBrief({ venue: "v".repeat(160) }, () => undefined), "m".repeat(4990), "/contact");
  assert.equal(long.ok, false); if (!long.ok) assert.equal(long.reason, "too_long");
});

test("historical rows stay readable exactly as before", () => {
  const old = { technologies: slugs(12), source_path: referencePath("expo", "Expo 2020", { id: ID, also: ["tech-13", "tech-14"] }) };
  const view = readEnquiry(old);
  assert.deepEqual(view.technologies, slugs(14));
  assert.deepEqual(view.reference, { state: "confirmed", slug: "expo", title: "Expo 2020", id: ID });
  assert.equal(view.checked, true); assert.equal(view.brief, null); assert.equal(view.legacy, true);
  assert.deepEqual(readEnquiry({ technologies: null, source_path: null }).technologies, []);
  assert.equal(readEnquiry({ storage_version: 2, technologies: ["a"], brief: "junk", reference_project_state: "weird", catalogue_checked: false }).checked, false);
});
