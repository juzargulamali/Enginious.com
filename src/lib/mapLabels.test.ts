import assert from "node:assert/strict";
import { test } from "node:test";
import { hitSize, labelBox, placeLabels, type LabelItem } from "../content/mapLabels.ts";
import { MAP } from "../content/map.ts";

const overlap = (a: ReturnType<typeof labelBox>, b: ReturnType<typeof labelBox>) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
/** The real marker positions in a zoom view, in pixels of a frame of the given width (the same arithmetic as PlacesMap). */
function inView(view: keyof typeof MAP.views, fw: number, names: Record<string, string>, selected: string) {
  const fh = (fw * MAP.height) / MAP.width, v = MAP.views[view], k = Math.min(100 / v.w, 100 / v.h);
  const tx = 50 - (v.x + v.w / 2) * k, ty = 50 - (v.y + v.h / 2) * k;
  const items: LabelItem[] = [];
  for (const [id, name] of Object.entries(names)) {
    const p = (MAP.points as Record<string, readonly [number, number]>)[id];
    const x = ((p[0] * k + tx) / 100) * fw, y = ((p[1] * k + ty) / 100) * fh;
    if (x < 0 || y < 0 || x > fw || y > fh) continue;
    items.push({ id, x, y, w: name.length * 7.4, priority: id === "dubai" || id === "riyadh" ? 50 : 10, force: id === selected });
  }
  return { items, frame: { w: fw, h: fh } };
}
const GULF = { dubai: "DUBAI · HQ", riyadh: "RIYADH · BRANCH", doha: "DOHA", bahrain: "BAHRAIN", "abu-dhabi": "ABU DHABI", muscat: "MUSCAT", kuwait: "KUWAIT", jeddah: "JEDDAH", madinah: "MADINAH" };

for (const fw of [760, 560, 350]) {
  test(`Gulf view at ${fw}px: no label touches another label or another marker, and none leaves the map`, () => {
    const { items, frame } = inView("gulf", fw, GULF, "dubai");
    const sides = placeLabels(items, frame);
    const boxes = items.filter((i) => sides[i.id]).map((i) => ({ id: i.id, b: labelBox(i, sides[i.id]!) }));
    for (const a of boxes) {
      assert.ok(a.b.x0 >= 0 && a.b.y0 >= 0 && a.b.x1 <= frame.w && a.b.y1 <= frame.h, `${a.id} inside the frame`);
      for (const b of boxes) if (a.id < b.id) assert.ok(!overlap(a.b, b.b), `${a.id} and ${b.id} do not overlap`);
      for (const m of items) if (m.id !== a.id) assert.ok(!overlap(a.b, { x0: m.x - 7, x1: m.x + 7, y0: m.y - 7, y1: m.y + 7 }), `${a.id} label is clear of the ${m.id} marker`);
    }
    assert.ok(sides.dubai && sides.riyadh, "the selected place and the offices are labelled");
  });
}

test("Riyadh's branch label no longer runs into Doha (the reported defect)", () => {
  const { items, frame } = inView("gulf", 760, GULF, "riyadh");
  const sides = placeLabels(items, frame);
  const riyadh = labelBox(items.find((i) => i.id === "riyadh")!, sides.riyadh!);
  const doha = items.find((i) => i.id === "doha")!;
  assert.ok(!overlap(riyadh, { x0: doha.x - 7, x1: doha.x + 7, y0: doha.y - 7, y1: doha.y + 7 }));
  if (sides.doha) assert.ok(!overlap(riyadh, labelBox(doha, sides.doha)));
});

test("UAE view: labels stay inside the map and markers outside the view get none", () => {
  const { items, frame } = inView("uae", 760, GULF, "dubai");
  assert.deepEqual(items.map((i) => i.id).sort(), ["abu-dhabi", "doha", "dubai", "muscat"].filter((id) => items.some((i) => i.id === id)).sort());
  const sides = placeLabels(items, frame);
  for (const i of items) if (sides[i.id]) { const b = labelBox(i, sides[i.id]!); assert.ok(b.x0 >= 0 && b.x1 <= frame.w && b.y0 >= 0 && b.y1 <= frame.h, `${i.id} label inside`); }
  assert.ok(sides.dubai && sides["abu-dhabi"], "Dubai and Abu Dhabi are both labelled in the UAE view");
});

test("a label with no free side is hidden unless it is the selected place", () => {
  const crowd: LabelItem[] = [
    { id: "a", x: 100, y: 100, w: 60, priority: 5 }, { id: "b", x: 104, y: 102, w: 60, priority: 4 },
    { id: "c", x: 98, y: 97, w: 60, priority: 3 }, { id: "d", x: 103, y: 96, w: 60, priority: 2 }, { id: "e", x: 99, y: 104, w: 60, priority: 1 },
  ];
  const quiet = placeLabels(crowd, { w: 220, h: 200 });
  assert.ok(Object.values(quiet).some((s) => s === null), "some labels are hidden in a dense cluster");
  const forced = placeLabels(crowd.map((c) => (c.id === "e" ? { ...c, force: true } : c)), { w: 220, h: 200 });
  assert.ok(forced.e, "the selected place is always labelled");
});

test("click targets: the centre of each marker belongs to that marker, Dubai and Abu Dhabi included", () => {
  for (const [view, fw] of [["gulf", 760], ["gulf", 350], ["uae", 350]] as const) {
    const { items } = inView(view, fw, GULF, "dubai");
    const size = hitSize(items);
    for (const a of items) for (const b of items) if (a.id !== b.id) {
      const half = size[b.id] / 2; // targets are round
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > half, `${view} ${fw}px: centre of ${a.id} is outside the ${b.id} target`);
    }
  }
});
