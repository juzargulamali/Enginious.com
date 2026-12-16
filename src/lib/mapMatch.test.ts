import test from "node:test";
import assert from "node:assert/strict";
import { PLACES_DATA } from "../content/places.ts";
import { PROJECTS } from "../content/projects.ts";
import { norm, mentions, projectsAt, matchLevel } from "../content/mapMatch.ts";
import { selectionFor, viewFor, type ViewKey, type Rect } from "../content/mapView.ts";
import { MAP } from "../content/map.ts";
import { mapPoint } from "../content/mapProject.ts";

const placesOf = (slug: string) => {
  const proj = PROJECTS.map((p) => ({ slug: p.slug, location: p.location }));
  return PLACES_DATA.filter((pl) => pl.project && projectsAt(pl, proj).includes(slug)).map((pl) => pl.name);
};

test("every published project with a city or country in its Location appears on the map (only the unlocated one does not)", () => {
  const unplaced = PROJECTS.filter((p) => placesOf(p.slug).length === 0).map((p) => `${p.slug} (${p.location})`);
  console.log("project locations -> map places:\n" + PROJECTS.map((p) => `  ${p.location.padEnd(34)} -> ${placesOf(p.slug).join(", ") || "(not on map)"}`).join("\n"));
  assert.deepEqual(unplaced.map((u) => u.replace(/^[^ ]+ /, "")), ["(UAE (multi-location))"]); // "UAE (multi-location)" names no city, so it has no pin
});

test("common city-name variants find the same place", () => {
  const at = (id: string, loc: string) => projectsAt(PLACES_DATA.find((p) => p.id === id)!, [{ slug: "x", location: loc }]).length === 1;
  for (const [id, loc] of [
    ["abu-dhabi", "Abu-Dhabi, UAE"], ["abu-dhabi", "ABU DHABI"], ["abu-dhabi", "AbuDhabi"], ["dubai", "Dubai,UAE"], ["dubai", "WTC, Dubai, UAE"],
    ["riyadh", "Riyadh City, KSA"], ["riyadh", "Ar-Riyadh"], ["jeddah", "Jiddah"], ["jeddah", "Jedda, Saudi Arabia"],
    ["madinah", "Medina, Saudi Arabia"], ["madinah", "Al-Madinah"], ["madinah", "Madina"], ["doha", "Qatar"], ["doha", "Doha, Qatar"],
    ["muscat", "Muscat, Oman"], ["brazil", "Belém, Brazil"], ["brazil", "Belem"], ["hannover", "Hanover, Germany"], ["vienna", "Wien"], ["poland", "Poznań"],
  ] as const) assert.ok(at(id, loc), `${id} should match "${loc}"`);
});

test("the European branch office is Poznań, a city-level office marker at the city's coordinates", () => {
  const o = PLACES_DATA.find((p) => p.id === "poland")!;
  assert.deepEqual([o.name, o.country, o.precision, o.office?.label, o.office?.region, o.office?.note, o.project], ["Poznań", "Poland", "city", "European Branch", "europe", undefined, undefined]);
  assert.deepEqual(PLACES_DATA.filter((p) => p.office).map((p) => `${p.name}: ${p.office!.label}`), ["Dubai: Global Headquarters", "Riyadh: Saudi Arabia Branch", "Poznań: European Branch"]);
  const [x, y] = mapPoint(16.9252, 52.4064); const [px, py] = MAP.points.poland; // Poznań, 52.4064 N 16.9252 E
  assert.ok(Math.abs(x - px) < 0.01 && Math.abs(y - py) < 0.01, `marker ${px},${py} should be at ${x.toFixed(3)},${y.toFixed(3)}`);
  assert.equal(matchLevel(o, "Poznań, Poland"), "place"); assert.equal(matchLevel(o, "Poznan"), "place");
  assert.equal(matchLevel(o, "Warsaw, Poland"), "country", "another Polish city is country-level evidence, never shown as Poznań");
});

test("matching is whole word: no false matches", () => {
  const at = (id: string, loc: string) => projectsAt(PLACES_DATA.find((p) => p.id === id)!, [{ slug: "x", location: loc }]).length === 1;
  assert.ok(!at("muscat", "Romania"), "Oman must not match inside Romania");
  assert.ok(!at("dubai", "UAE"), "Dubai must not claim every UAE project");
  assert.ok(!at("riyadh", "Jeddah, Saudi Arabia"));
  assert.equal(norm("Belém,  Brazil"), "belem brazil");
  assert.ok(mentions("Tabuk, Saudi Arabia", ["Tabuk"]) && !mentions("Tabukistan", ["Tabuk"]));
});

test("a spelling added in Site settings is honoured", () => {
  const tabuk = { id: "cms-tabuk", name: "Tabuk" };
  assert.deepEqual(projectsAt(tabuk, [{ slug: "a", location: "Tabouk, KSA" }], ["Tabouk"]), ["a"]);
});

test("a country-only Location is country-level evidence, never the city itself", () => {
  const place = (id: string) => PLACES_DATA.find((p) => p.id === id)!;
  assert.equal(matchLevel(place("doha"), "Qatar"), "country");
  assert.equal(matchLevel(place("doha"), "Doha, Qatar"), "place");
  assert.equal(matchLevel(place("muscat"), "Oman"), "country");
  assert.equal(matchLevel(place("muscat"), "Romania"), null);
  assert.equal(matchLevel(place("dubai"), "UAE"), null);
});

test("view and layer changes keep a selection that is drawn, otherwise an office in view, otherwise none", () => {
  const views = MAP.views as Record<ViewKey, Rect>, pos = MAP.points as unknown as Record<string, readonly [number, number]>;
  const all = { offices: true, projects: true };
  const after = (sel: string | null, view: ViewKey, layers = all) => selectionFor(sel, PLACES_DATA, pos, views[view], layers);
  assert.equal(after("hannover", "uae"), "dubai", "Hannover then UAE must not keep showing Germany");
  assert.equal(after("dubai", "europe"), "poland", "Dubai then Europe must not keep Dubai");
  assert.equal(after("hannover", "europe"), "hannover");
  assert.equal(after("abu-dhabi", "uae"), "abu-dhabi");
  assert.equal(after("riyadh", "uae"), "dubai");
  assert.equal(after("shanghai", "world"), "shanghai");
  assert.equal(after("hannover", "gulf"), "dubai", "the headquarters is preferred over the Riyadh branch");
  assert.equal(after("poland", "europe", { offices: false, projects: true }), null, "an office is not selected while offices are switched off");
  assert.equal(after("paris", "europe", { offices: true, projects: false }), "poland");
  assert.equal(after("dubai", "world", { offices: false, projects: false }), null);
  assert.equal(selectionFor("dubai", [], {}, views.world, all), null, "no locations at all");
  const to = (id: string, view: ViewKey) => viewFor(PLACES_DATA.find((p) => p.id === id)!, pos[id], view, views);
  assert.equal(to("riyadh", "uae"), "gulf", "a list pick outside the zoom brings its pin into view");
  assert.equal(to("dubai", "europe"), "gulf");
  assert.equal(to("paris", "gulf"), "europe");
  assert.equal(to("miami", "europe"), "world");
  assert.equal(to("abu-dhabi", "uae"), "uae");
  assert.equal(to("paris", "world"), "europe");
});
