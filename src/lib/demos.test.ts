import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMOS, demoFor, techVisual } from "./demos.ts";

test("a demonstration is automatic by slug, can be chosen, and hiding always wins", () => {
  assert.equal(demoFor({ slug: "tri-helix" }), "tri-helix");
  assert.equal(demoFor({ slug: "sliding-screen" }), "sliding-screen");
  assert.equal(demoFor({ slug: "kinetic-wall-ceiling" }), "kinetic-wall");
  assert.equal(demoFor({ slug: "holofan" }), null);
  assert.equal(demoFor({ slug: "holofan", demoType: "kinetic-wall" }), "kinetic-wall");
  assert.equal(demoFor({ slug: "tri-helix", demoType: "sliding-screen" }), "sliding-screen");
  assert.equal(demoFor({ slug: "tri-helix", demoHidden: true }), null);
  assert.equal(demoFor({ slug: "holofan", demoType: "kinetic-wall", demoHidden: true }), null);
  assert.equal(demoFor({ slug: "tri-helix", demoType: "no-such-demo" }), null, "an unknown type shows nothing rather than a different demonstration");
  assert.equal(new Set(DEMOS.map((d) => d.key)).size, DEMOS.length);
});

test("the technology picture: cover, then first public photograph, then the showroom cut-out, then the labelled drawing", () => {
  const has = (id: string) => id !== "private";
  assert.deepEqual(techVisual({ cover: "c", media: ["m"], showcaseImage: "s" }, has), { kind: "image", id: "c", style: "photo" });
  assert.deepEqual(techVisual({ cover: "private", media: ["private", "m2"] }, has), { kind: "image", id: "m2", style: "photo" });
  assert.deepEqual(techVisual({ showcaseImage: "s" }, has), { kind: "image", id: "s", style: "product" });
  assert.deepEqual(techVisual({ cover: "private", showcaseImage: "private" }, has), { kind: "art" });
  assert.deepEqual(techVisual({}, has), { kind: "art" });
  assert.equal((techVisual({ cover: "c", cardStyle: "product" }, has) as { style: string }).style, "product");
  assert.equal((techVisual({ showcaseImage: "s", cardStyle: "photo" }, has) as { style: string }).style, "photo");
});
