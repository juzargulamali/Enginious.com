import { test } from "node:test";
import assert from "node:assert/strict";
import { placeYear } from "./projectMeta";

test("place and year are joined once", () => assert.equal(placeYear({ title: "Expo stand", location: "Dubai, UAE", year: 2024 }), "Dubai, UAE · 2024"));
test("a year already in the title is not printed again", () => assert.equal(placeYear({ title: "Expo 2025 pavilion", location: "Riyadh", year: 2025 }), "Riyadh"));
test("no year recorded", () => assert.equal(placeYear({ title: "A", location: "Doha", year: 0 }), "Doha"));
test("nothing to show", () => assert.equal(placeYear({ title: "A" }), ""));
