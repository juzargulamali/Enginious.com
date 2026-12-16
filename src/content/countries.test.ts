import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTRIES, countriesFromLocation, countryId, countryName, inRegion, projectCountries } from "./countries.ts";

test("countries: aliases resolve to one stable id", () => {
  for (const t of ["UAE", "uae", "United Arab Emirates", "U.A.E.", "ae"]) assert.equal(countryId(t), "ae", t);
  for (const t of ["KSA", "Saudi Arabia", "saudi-arabia", "Kingdom of Saudi Arabia", "sa"]) assert.equal(countryId(t), "sa", t);
  assert.equal(countryId("UK"), "gb"); assert.equal(countryId("Türkiye"), "tr"); assert.equal(countryId("Turkey"), "tr");
  assert.equal(countryId("Dubai"), undefined); assert.equal(countryId(""), undefined); assert.equal(countryId("zz"), undefined);
  assert.equal(countryName("sa"), "Saudi Arabia"); assert.equal(countryName("ae"), "UAE");
  assert.equal(new Set(COUNTRIES.map((c) => c[0])).size, COUNTRIES.length);
});

test("countries: Location text gives countries only when it names them", () => {
  assert.deepEqual(countriesFromLocation("Riyadh, Saudi Arabia"), ["sa"]);
  assert.deepEqual(countriesFromLocation("WTC, Dubai, UAE"), ["ae"]);
  assert.deepEqual(countriesFromLocation("UAE, Qatar, Oman, Bahrain, KSA"), ["ae", "qa", "om", "bh", "sa"]);
  assert.deepEqual(countriesFromLocation("UAE (multi-location)"), ["ae"]);
  assert.deepEqual(countriesFromLocation("KSA"), ["sa"]);
  assert.deepEqual(countriesFromLocation("Belém, Brazil"), ["br"]);
  assert.deepEqual(countriesFromLocation("UAE and Saudi Arabia"), ["ae", "sa"]);
  assert.deepEqual(countriesFromLocation("Dubai"), []);                      // a city alone is not guessed
  assert.deepEqual(countriesFromLocation("Georgia Street, Dubai Marina"), []); // a country word inside a longer part does not count
  assert.deepEqual(countriesFromLocation(""), []);
});

test("countries: the structured selection wins; invalid ids are dropped; regions follow countries", () => {
  assert.deepEqual(projectCountries(["qa", "om", "nope", "qa"], "Dubai, UAE"), ["qa", "om"]);
  assert.deepEqual(projectCountries([], "Dubai, UAE"), ["ae"]);
  assert.deepEqual(projectCountries(undefined, "Somewhere"), []);
  assert.equal(inRegion({ region: "international", countries: ["ae", "sa"] }, "ksa"), true);
  assert.equal(inRegion({ region: "international", countries: ["qa"] }, "ksa"), false);
  assert.equal(inRegion({ region: "europe", countries: [] }, "europe"), true);
});
