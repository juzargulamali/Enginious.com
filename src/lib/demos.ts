/**
 * Interactive technology demonstrations: the registry of what exists and the one rule that decides which demonstration a technology shows.
 * Pure data (no React): the CMS schema, the public pipeline, the technology page and the tests all read it from here.
 *
 * Adding a demonstration: 1) add an entry here, 2) add the component in src/components/demos/ and register its loader in
 * src/components/demos/DemoFrame.tsx (LOADERS). Nothing else changes: the CMS option, the page and Content health follow this list.
 */
export interface DemoDef {
  key: string;
  /** Name in the CMS selector. */
  label: string;
  /** Technology slugs that show this demonstration when the editor leaves the type on "Automatic". */
  defaultFor: readonly string[];
  /** One line for visitors: how to operate it. */
  hint: string;
  /** How many optional images (CMS "Demonstration images") the demonstration can use as screen content. */
  images: number;
}

export const DEMOS: readonly DemoDef[] = [
  { key: "tri-helix", label: "Tri-Helix: rotating triangular sections", defaultFor: ["tri-helix"], hint: "Drag a row, or use the buttons, to turn each section.", images: 3 },
  { key: "sliding-screen", label: "Sliding Screen: a screen that reveals content as it moves", defaultFor: ["sliding-screen"], hint: "Drag the screen along its rail to reveal what sits behind it.", images: 2 },
  { key: "kinetic-wall", label: "Kinetic Wall & Ceiling: movement patterns", defaultFor: ["kinetic-wall-ceiling"], hint: "Choose a pattern to see the surface move.", images: 0 },
];

export const DEMO_KEYS: ReadonlySet<string> = new Set(DEMOS.map((d) => d.key));
export const demoDef = (key: string | null | undefined): DemoDef | undefined => DEMOS.find((d) => d.key === key);

/**
 * Which demonstration a technology page shows, or null for none.
 * - "Hide" always wins.
 * - A chosen type wins over the automatic match; an unknown type shows nothing (never a guess).
 * - Automatic: the demonstration whose `defaultFor` names this technology's address.
 */
export function demoFor(t: { slug: string; demoType?: string; demoHidden?: boolean }): string | null {
  if (t.demoHidden) return null;
  if (t.demoType) return DEMO_KEYS.has(t.demoType) ? t.demoType : null;
  return DEMOS.find((d) => d.defaultFor.includes(t.slug))?.key ?? null;
}

/**
 * The picture a technology shows on cards, in the brief and at the top of its page, and how to present it.
 * Order: chosen card cover → first public image in Media → the transparent showroom image → none (the caller draws the line illustration,
 * which is labelled as an illustration). `product` = a cut-out on a stage (contain, grounded); `photo` = a photograph filling the frame.
 */
export type TechVisual = { kind: "image"; id: string; style: "photo" | "product" } | { kind: "art" };
export function techVisual(t: { cover?: string; media?: string[]; showcaseImage?: string; cardStyle?: string }, has: (id: string) => boolean): TechVisual {
  const style = (auto: "photo" | "product") => (t.cardStyle === "photo" || t.cardStyle === "product" ? t.cardStyle : auto);
  if (t.cover && has(t.cover)) return { kind: "image", id: t.cover, style: style(t.cover === t.showcaseImage ? "product" : "photo") };
  const first = (t.media ?? []).find(has);
  if (first) return { kind: "image", id: first, style: style(first === t.showcaseImage ? "product" : "photo") };
  if (t.showcaseImage && has(t.showcaseImage)) return { kind: "image", id: t.showcaseImage, style: style("product") };
  return { kind: "art" };
}
