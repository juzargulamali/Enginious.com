import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMOS, demoFor, fallbackArt, techVisual } from "./demos.ts";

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

test("mixed pictures: a tall photograph is shown whole, a wide one fills, a product stands on the stage, and the editor can overrule", () => {
  const has = () => true, aspect = (id: string) => ({ tall: 0.6, wide: 1.5, square: 1, cut: 1 } as Record<string, number>)[id];
  assert.equal((techVisual({ media: ["tall"] }, has, aspect) as { style: string }).style, "portrait");
  assert.equal((techVisual({ media: ["wide"] }, has, aspect) as { style: string }).style, "photo");
  assert.equal((techVisual({ media: ["square"] }, has, aspect) as { style: string }).style, "photo");
  assert.equal((techVisual({ showcaseImage: "cut" }, has, aspect) as { style: string }).style, "product");
  assert.equal((techVisual({ media: ["tall"], cardStyle: "photo" }, has, aspect) as { style: string }).style, "photo");
  assert.equal((techVisual({ media: ["tall"], cardStyle: "product" }, has, aspect) as { style: string }).style, "product");
  assert.equal((techVisual({ media: ["unknown-size"] }, has, aspect) as { style: string }).style, "photo");
});

test("a technology without a picture gets a drawing for what it is: its own, then by name, then by category, then the mark", () => {
  const own = (s: string) => s === "tri-helix";
  assert.equal(fallbackArt({ slug: "tri-helix", name: "Tri-Helix", category: "kinetic" }, own), "tri-helix");
  assert.equal(fallbackArt({ slug: "ai-music-mixer", name: "AI Music Mixer", category: "ai" }, own), "art-sound");
  assert.equal(fallbackArt({ slug: "360-photobooth", name: "360 Photobooth", category: "interactive" }, own), "art-capture");
  assert.equal(fallbackArt({ slug: "x1", name: "Aurora", category: "immersive" }, own), "art-holo");
  assert.equal(fallbackArt({ slug: "x2", name: "Aurora", category: "custom", }, own, "Kinetic systems"), "art-kinetic");
  assert.equal(fallbackArt({ slug: "x3", name: "Aurora", category: "other" }, own), "mark");
  const sixty = ["360 Photobooth", "AI Caricature Artist", "AI Music Mixer", "Air Hockey Wall", "Bubble Wall", "Gesture Table", "Hologram Pyramid", "Sketch Robot", "Kinetic Rings", "Aurora"];
  assert.ok(new Set(sixty.map((n, i) => fallbackArt({ slug: `s${i}`, name: n, category: "interactive" }, own))).size >= 6, "unrelated technologies do not share one symbol");
});
