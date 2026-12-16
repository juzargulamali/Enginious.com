// Where each map label goes so that labels do not sit on each other, on another marker, or outside the map. Pure and import-free so a
// test can run it. Root cause this replaces: every label was drawn to the right of its marker, whatever stood there (Riyadh's label ran
// into Doha; labels near the right edge were clipped when the map zoomed).

export type Side = "r" | "l" | "t" | "b";
export interface LabelItem {
  id: string;
  /** Marker centre in frame pixels. */
  x: number; y: number;
  /** Width of the label text in pixels. */
  w: number;
  /** Higher is placed first. The selected place is forced: it always gets a label. */
  priority: number;
  force?: boolean;
  /** False for markers that are drawn but get no standing label in this view (they still block others). */
  wants?: boolean;
}
type Box = { x0: number; y0: number; x1: number; y1: number };

const LABEL_H = 14, GAP = 13, MARK = 8, PAD = 4;
const hit = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
export const labelBox = (it: Pick<LabelItem, "x" | "y" | "w">, side: Side): Box =>
  side === "r" ? { x0: it.x + GAP, x1: it.x + GAP + it.w, y0: it.y - LABEL_H / 2, y1: it.y + LABEL_H / 2 }
  : side === "l" ? { x0: it.x - GAP - it.w, x1: it.x - GAP, y0: it.y - LABEL_H / 2, y1: it.y + LABEL_H / 2 }
  : side === "t" ? { x0: it.x - it.w / 2, x1: it.x + it.w / 2, y0: it.y - GAP - LABEL_H, y1: it.y - GAP }
  : { x0: it.x - it.w / 2, x1: it.x + it.w / 2, y0: it.y + GAP, y1: it.y + GAP + LABEL_H };

/**
 * Greedy placement in priority order. For each label the four sides are tried (right, left, above, below); a side is taken when the
 * label stays inside the frame and touches neither a label already placed nor another marker. A label with no free side is hidden
 * (the place stays reachable through its marker and the list). The forced label (the selected place) is placed first and always shown:
 * if no side is entirely free it takes the side with the most room.
 */
export function placeLabels(items: LabelItem[], frame: { w: number; h: number }): Record<string, Side | null> {
  const out: Record<string, Side | null> = {};
  const placed: Box[] = [];
  const marks = items.map((it) => ({ id: it.id, box: { x0: it.x - MARK, x1: it.x + MARK, y0: it.y - MARK, y1: it.y + MARK } }));
  const inside = (b: Box) => b.x0 >= PAD && b.y0 >= PAD && b.x1 <= frame.w - PAD && b.y1 <= frame.h - PAD;
  const order = [...items].sort((a, b) => Number(!!b.force) - Number(!!a.force) || b.priority - a.priority || a.id.localeCompare(b.id));
  const SIDES: Side[] = ["r", "l", "t", "b"];
  for (const it of order) {
    if (it.wants === false && !it.force) { out[it.id] = null; continue; }
    const free = (side: Side, strict: boolean) => {
      const b = labelBox(it, side);
      return inside(b) && !placed.some((p) => hit(p, b)) && (!strict || !marks.some((m) => m.id !== it.id && hit(m.box, b)));
    };
    let side: Side | null = SIDES.find((s) => free(s, true)) ?? null;
    if (!side && it.force) {
      side = SIDES.find((s) => free(s, false)) ?? SIDES.find((s) => inside(labelBox(it, s))) ?? (it.x + GAP + it.w <= frame.w - PAD ? "r" : "l");
    }
    out[it.id] = side;
    if (side) placed.push(labelBox(it, side));
  }
  return out;
}

/** The largest click target (px) a marker can have while the centre of every marker still belongs to that marker alone. */
export function hitSize(items: Pick<LabelItem, "id" | "x" | "y">[], max = 32, min = 14): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of items) {
    let d = Infinity;
    for (const b of items) if (b.id !== a.id) d = Math.min(d, Math.hypot(a.x - b.x, a.y - b.y));
    out[a.id] = Math.round(Math.max(min, Math.min(max, 2 * d - 2)));
  }
  return out;
}
