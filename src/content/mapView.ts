// Which marker the map may show as selected for a given zoom view and layer choice. Pure and import-free so a test can run it.
import type { Place } from "./places.ts";

export type ViewKey = "world" | "gulf" | "uae" | "europe";
export type Rect = { x: number; y: number; w: number; h: number };
export type Layers = { offices: boolean; projects: boolean };
type Pt = readonly [number, number];
type P = Pick<Place, "id" | "office" | "project" | "group">;

export const inView = (pt: Pt | undefined, v: Rect) => !!pt && pt[0] >= v.x && pt[0] <= v.x + v.w && pt[1] >= v.y && pt[1] <= v.y + v.h;
/** A marker is drawn as an office when the place has one, otherwise as a project location; the layer switch follows the same rule (home.css). */
export const layerOf = (p: P): keyof Layers => (p.office ? "offices" : "projects");
export const shown = (p: P, pt: Pt | undefined, v: Rect, layers: Layers) => layers[layerOf(p)] && inView(pt, v);

/**
 * The selection after the view or the layers change: keep it while its marker is still drawn inside the view; otherwise the
 * headquarters or another office drawn in the view; otherwise nothing (the panel then shows a neutral overview).
 */
export function selectionFor(sel: string | null, places: P[], pos: Record<string, Pt>, v: Rect, layers: Layers): string | null {
  const ok = (p: P) => shown(p, pos[p.id], v, layers);
  const cur = places.find((p) => p.id === sel);
  if (cur && ok(cur)) return cur.id;
  const offices = places.filter((p) => p.office && ok(p));
  return (offices.find((p) => p.office!.role === "hq") ?? offices[0])?.id ?? null;
}

/** The view that shows a place picked from the list: stay when it is already in view (zooming in from World as before), otherwise its regional view or World. */
export function viewFor(p: P, pt: Pt | undefined, view: ViewKey, views: Record<ViewKey, Rect>): ViewKey {
  const regional: ViewKey = p.group === "world" ? "world" : p.group;
  if (view === "world") return regional;
  if (inView(pt, views[view])) return view;
  return inView(pt, views[regional]) ? regional : "world";
}
