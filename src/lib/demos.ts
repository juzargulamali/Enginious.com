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
  /** Two or three words shown on the demonstration itself until the visitor first touches it. */
  cue: string;
  /** How many optional images (CMS "Demonstration images") the demonstration can use as screen content. */
  images: number;
}

export const DEMOS: readonly DemoDef[] = [
  { key: "tri-helix", label: "Tri-Helix: rotating triangular sections", defaultFor: ["tri-helix"], hint: "Drag any section sideways to turn it, or choose a configuration below.", cue: "Drag a section to turn it", images: 3 },
  { key: "sliding-screen", label: "Sliding Screen: a screen that reveals content as it moves", defaultFor: ["sliding-screen"], hint: "Drag the screen along its rail: it brings the part of the wall behind it to life.", cue: "Drag the screen sideways", images: 2 },
  { key: "kinetic-wall", label: "Kinetic Wall & Ceiling: movement patterns", defaultFor: ["kinetic-wall-ceiling"], hint: "Tap or click the surface to send a ripple from that point, or choose a pattern below.", cue: "Tap the surface", images: 0 },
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
 * Order: chosen card cover → first public image in Media → the transparent showroom image → none (the caller draws a line illustration,
 * which is labelled as an illustration).
 * Presentation, so that mixed assets sit in frames of one shape without being cut or stretched:
 *   `photo`    a landscape or square photograph fills the frame (cropped around its focal point);
 *   `portrait` a tall photograph is shown WHOLE on the stage (a 4:3 frame would otherwise cut away most of it);
 *   `product`  a transparent product picture stands whole on the stage with a ground shadow.
 * The editor's choice ("photo" or "product") always wins over the automatic one. `aspect` gives width / height of a picture when known.
 */
export type TechVisual = { kind: "image"; id: string; style: "photo" | "product" | "portrait" } | { kind: "art" };
/** Below this width / height a photograph counts as tall. */
export const PORTRAIT_BELOW = 0.85;
export function techVisual(t: { cover?: string; media?: string[]; showcaseImage?: string; cardStyle?: string }, has: (id: string) => boolean, aspect?: (id: string) => number | undefined): TechVisual {
  const style = (id: string, auto: "photo" | "product"): "photo" | "product" | "portrait" => {
    if (t.cardStyle === "photo" || t.cardStyle === "product") return t.cardStyle;
    const a = aspect?.(id);
    return auto === "photo" && a !== undefined && a < PORTRAIT_BELOW ? "portrait" : auto;
  };
  if (t.cover && has(t.cover)) return { kind: "image", id: t.cover, style: style(t.cover, t.cover === t.showcaseImage ? "product" : "photo") };
  const first = (t.media ?? []).find(has);
  if (first) return { kind: "image", id: first, style: style(first, first === t.showcaseImage ? "product" : "photo") };
  if (t.showcaseImage && has(t.showcaseImage)) return { kind: "image", id: t.showcaseImage, style: style(t.showcaseImage, "product") };
  return { kind: "art" };
}

/**
 * Which line drawing stands in for a technology without a public picture. A technology with its own drawing uses it. Otherwise the
 * drawing is chosen from what the technology IS (words in its name), then from its category, and only then the general mark, so a
 * catalogue of sixty does not show the same symbol on every card without a picture. The drawings are illustrations of a KIND of
 * installation and are always labelled "Illustration"; they are never presented as the product.
 * `own` lists the addresses that have their own drawing (TechForm).
 */
const ART_WORDS: [RegExp, string][] = [
  [/photo|booth|selfie|camera|mirror|caricature|try-?on|portrait/i, "art-capture"],
  [/music|sound|audio|voice|harp|dj|mixer/i, "art-sound"],
  [/game|racing|hockey|play|quiz|wheel|reaction|balance/i, "art-play"],
  [/holo|ghost|pyramid|float/i, "art-holo"],
  [/robot|arm\b|drone|vending|automat/i, "art-robot"],
  [/table|floor|podium|sand/i, "art-table"],
  [/wall|mosaic|graffiti|colou?ring|mapping|projection|film|screen|led|display|totem|cube/i, "art-surface"],
  [/kinetic|rotat|slid|spin|flip|ring|moving|motion/i, "art-kinetic"],
];
const ART_CATEGORY: [RegExp, string][] = [[/kinetic|motion/i, "art-kinetic"], [/interact/i, "art-table"], [/immers/i, "art-holo"], [/\bai\b|intellig/i, "art-capture"], [/robot/i, "art-robot"]];
export function fallbackArt(t: { slug: string; name?: string; category?: string }, own: (slug: string) => boolean, categoryLabel?: string): string {
  if (own(t.slug)) return t.slug;
  const words = `${t.name ?? ""} ${t.slug}`;
  const byName = ART_WORDS.find(([re]) => re.test(words));
  if (byName) return byName[1];
  const cat = `${t.category ?? ""} ${categoryLabel ?? ""}`;
  return ART_CATEGORY.find(([re]) => re.test(cat))?.[1] ?? "mark";
}
