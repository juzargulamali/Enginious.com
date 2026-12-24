// The Experience gallery of a project or a technology: ONE deterministic adapter over the fields that already exist (main film, card cover,
// photo gallery or the earlier media list, more videos) plus two OPTIONAL fields written by the editor:
//   gallery_order   an ordered list of stable item references (never URLs or file contents)
//   gallery_framing per-use settings (format, fit/fill, focal point, text) keyed by the same references
// Pure module: the server page, the visitor components, the CMS preview and the tests all call buildGallery(), so a record renders the same
// everywhere (SSR, hydration, preview, saved, published, restored). No migration: a record without the two fields renders from the old fields.
//
// PRECEDENCE (documented in docs/gallery.md and covered by gallery.test.ts):
//   1. A record with no gallery_order shows: the main film, then the photos (gallery rows, else the earlier media list) in their order, then the
//      more videos. With NO main film the card cover, when it is also one of the photos, leads instead. A photo listed twice shows once.
//   2. gallery_order lists items first, in that order. Items it does not name (added later, or the record was edited by an older editor)
//      follow in rule-1 order: additions append. Names that match nothing (removed, unpublished, private) are ignored and pruned on save.
//   3. The lead is whatever is first. Changing the lead is a move to the front: nothing is dropped.
//   4. A photo listed twice on purpose keeps both uses only through gallery_order (references "img:<id>" and "img:<id>~2").
import { parseVideoUrl, type VideoSpec } from "./video.ts";

export type FilmFormat = "auto" | "portrait" | "landscape" | "square" | "original";
export type PhotoFit = "auto" | "fit" | "fill";
export type Orient = "portrait" | "landscape" | "square";

export const FILM_FORMATS: { value: FilmFormat; label: string }[] = [
  { value: "auto", label: "Automatic" }, { value: "portrait", label: "Portrait 9:16" }, { value: "landscape", label: "Landscape 16:9" },
  { value: "square", label: "Square 1:1" }, { value: "original", label: "Match poster" },
];
export const FIT_OPTIONS: { value: PhotoFit; label: string }[] = [
  { value: "auto", label: "Automatic (whole picture)" }, { value: "fit", label: "Fit (whole picture)" }, { value: "fill", label: "Fill (crop to the frame)" },
];

/** What the page knows about a picture: measured size (after the camera rotation is applied) and the focal point. */
export interface PicInfo { width: number; height: number; focal: [number, number]; alt?: string }
export interface Framing { ref: string; poster?: string; format?: FilmFormat; fit?: PhotoFit; fx?: number; fy?: number; alt?: string; caption?: string; seconds?: number }
export interface MoreFilm { uid?: string; title?: string; video: VideoSpec }
export interface GalleryInput {
  video?: VideoSpec;
  videos?: MoreFilm[];
  /** The photographs in their saved order: the gallery rows, or (when there are none) the earlier media list. */
  photos: { id: string; caption?: string }[];
  /** The card cover (Card cover / Video poster). */
  cover?: string;
  order?: string[];
  framing?: Framing[];
  /** Resolves a picture id; undefined means "not available publicly" and the picture is skipped. */
  pic: (id: string) => PicInfo | undefined;
}
export interface GalleryItem {
  /** Stable reference: survives reordering, saving, publishing and restoring. */
  ref: string;
  kind: "photo" | "film";
  role: "main" | "extra" | "photo";
  /** The picture shown in tiles and the filmstrip: the photograph, or the film's poster (may be undefined: a provider thumbnail or a brand backdrop is used). */
  image?: string;
  video?: VideoSpec;
  title?: string;
  caption?: string;
  alt?: string;
  format: FilmFormat;
  fit: PhotoFit;
  /** Where a cropped (Fill) frame is centred: each axis is the item's own choice (0 counts), else the picture's library point, else the centre. */
  focal: [number, number];
  /** Which axes the editor has set for this use (the rest are inherited). */
  explicit: { x: boolean; y: boolean };
  /** width / height of what the viewer shows (photo: measured; film: chosen format, else the provider rule). */
  ratio: number;
  orient: Orient;
  /** Ratio of the still shown in a tile (the poster or the photograph). */
  stillRatio: number;
  seconds?: number;
  lead: boolean;
}

export const orientOf = (ratio: number): Orient => (ratio > 1.08 ? "landscape" : ratio < 0.92 ? "portrait" : "square");

const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
export const photoRef = (id: string, n = 1) => (n > 1 ? `img:${id}~${n}` : `img:${id}`);
export const filmRef = (f: { uid?: string; video: { url: string } }) => `film:${f.uid && /^[a-z0-9]{4,16}$/.test(f.uid) ? f.uid : "h" + fnv(f.video.url.trim())}`;
export const MAIN_FILM = "film:main";
export const REF_RE = /^(img:[a-z0-9-]{1,80}(~\d{1,2})?|film:[a-z0-9]{2,16})$/;
/** A new stable id for an added film (the editor calls this once, when the film row is created). */
export const newFilmUid = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");

/** Film shape: only what is known. An explicit format wins; a YouTube Shorts link is portrait; everything else is the usual 16:9. Never fetched or guessed from a third party. */
export function filmRatio(format: FilmFormat, video: VideoSpec | undefined, still?: number): number {
  if (format === "portrait") return 9 / 16;
  if (format === "landscape") return 16 / 9;
  if (format === "square") return 1;
  if (format === "original" && still) return still;
  const u = video ? parseVideoUrl(video.url) : null;
  if (video && /\/shorts\//.test(video.url) && u?.kind === "youtube") return 9 / 16;
  return 16 / 9;
}

const clamp01 = (n: unknown): number | undefined => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : undefined);

export function buildGallery(inp: GalleryInput): GalleryItem[] {
  const framing = new Map<string, Framing>();
  for (const f of inp.framing ?? []) if (f && typeof f.ref === "string" && !framing.has(f.ref)) framing.set(f.ref, f);
  const all = new Map<string, GalleryItem>();
  const defaults: string[] = [];
  const seen = new Map<string, number>();
  const make = (ref: string, base: Pick<GalleryItem, "kind" | "role" | "image" | "video" | "title" | "caption">, pic?: PicInfo): GalleryItem | null => {
    const fr = framing.get(ref);
    const format: FilmFormat = base.kind === "film" ? (fr?.format ?? "auto") : "auto";
    const stillRatio = pic ? pic.width / pic.height : 16 / 9;
    const ratio = base.kind === "film" ? filmRatio(format, base.video, pic ? stillRatio : undefined) : stillRatio;
    const fx = clamp01(fr?.fx), fy = clamp01(fr?.fy);
    return {
      ref, ...base, caption: fr?.caption?.trim() || base.caption, alt: fr?.alt?.trim() || pic?.alt, format, fit: fr?.fit ?? "auto",
      focal: [fx ?? clamp01(pic?.focal?.[0]) ?? 0.5, fy ?? clamp01(pic?.focal?.[1]) ?? 0.5], explicit: { x: fx !== undefined, y: fy !== undefined }, ratio, orient: orientOf(ratio), stillRatio,
      seconds: typeof fr?.seconds === "number" && fr.seconds > 0 ? Math.round(fr.seconds) : undefined, lead: false,
    };
  };
  // main film
  const main = inp.video && parseVideoUrl(inp.video.url) ? inp.video : undefined;
  if (main) {
    // the main film's poster: its own choice for this gallery (kept apart from the wide listing cover), else the Card cover / Video poster
    const own = framing.get(MAIN_FILM)?.poster;
    const poster = own && inp.pic(own) ? own : main.poster && inp.pic(main.poster) ? main.poster : undefined;
    const it = make(MAIN_FILM, { kind: "film", role: "main", image: poster, video: main, title: undefined, caption: undefined }, poster ? inp.pic(poster) : undefined)!;
    all.set(it.ref, it); defaults.push(it.ref);
  }
  // photographs
  const photoRefs: string[] = [];
  for (const p of inp.photos) {
    const pic = p.id ? inp.pic(p.id) : undefined;
    if (!pic) continue;
    const n = (seen.get(p.id) ?? 0) + 1; seen.set(p.id, n);
    const ref = photoRef(p.id, n);
    const it = make(ref, { kind: "photo", role: "photo", image: p.id, caption: p.caption?.trim() || undefined }, pic)!;
    all.set(ref, it); if (n === 1) { defaults.push(ref); photoRefs.push(ref); }
  }
  // more videos
  const usedFilm = new Set<string>();
  for (const f of inp.videos ?? []) {
    if (!f.video || !parseVideoUrl(f.video.url)) continue;
    let ref = filmRef(f); for (let k = 2; usedFilm.has(ref); k++) ref = `${filmRef(f)}${k}`; // two identical rows stay two items
    usedFilm.add(ref);
    const poster = f.video.poster && inp.pic(f.video.poster) ? f.video.poster : undefined;
    const it = make(ref, { kind: "film", role: "extra", image: poster, video: f.video, title: f.title?.trim() || undefined, caption: f.title?.trim() || undefined }, poster ? inp.pic(poster) : undefined)!;
    all.set(ref, it); defaults.push(ref);
  }
  // legacy lead: no main film and the cover is one of the photographs
  let base = defaults;
  if (!main && inp.cover) {
    const cref = photoRef(inp.cover);
    if (photoRefs.includes(cref)) base = [cref, ...defaults.filter((r) => r !== cref)];
  }
  const out: string[] = [];
  for (const r of inp.order ?? []) if (all.has(r) && !out.includes(r)) out.push(r);
  for (const r of base) if (!out.includes(r)) out.push(r);
  const items = out.map((r) => all.get(r)!);
  if (items[0]) items[0] = { ...items[0], lead: true };
  return items;
}

/** The order to store after an edit: only references that still match an item, once each. */
export const pruneOrder = (order: string[] | undefined, items: { ref: string }[]): string[] => {
  const valid = new Set(items.map((i) => i.ref)); const out: string[] = [];
  for (const r of order ?? []) if (valid.has(r) && !out.includes(r)) out.push(r);
  return out;
};

/** Moves one item to the front. Nothing is removed, so the previous lead is simply second. */
export const makeLead = (refs: string[], ref: string): string[] => (refs.includes(ref) ? [ref, ...refs.filter((r) => r !== ref)] : refs);

/** Named layouts. Sizes 1..6 each have a named arrangement; larger sets continue in ordered groups, never leaving a single orphan tile. */
export type LayoutName = "one" | "two" | "three" | "four" | "five" | "six";
export const LAYOUT_BY_SIZE: Record<number, LayoutName> = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six" };
export function planGroups(n: number): number[] {
  if (n <= 0) return [];
  if (n <= 6) return [n];
  const groups: number[] = []; let left = n;
  while (left > 6) { groups.push(6); left -= 6; }
  groups.push(left);
  if (groups[groups.length - 1] === 1) { groups.pop(); groups.pop(); groups.push(4, 3); } // 7 -> 4 + 3, 13 -> 6 + 4 + 3: no orphan
  return groups;
}

/** Framing of a picture in a tile or preview: Automatic always shows the WHOLE picture (it never crops). Only an explicit Fill crops. */
export function tileFit(item: { fit: PhotoFit }): "fit" | "fill" {
  return item.fit === "fill" ? "fill" : "fit";
}

/** Share of the picture that a cover-crop to a frame of this shape would hide (0 = nothing, 0.4 = 40%). */
export const cropShare = (stillRatio: number, frameRatio: number): number => (stillRatio > frameRatio ? 1 - frameRatio / stillRatio : 1 - stillRatio / frameRatio);
export type Surface = "work-tile" | "tech-previews";
/** Truthful, per-item and per-surface wording for the editor: what THIS surface does with the selected item right now. */
export function surfaceNote(item: GalleryItem, surface: Surface, frameRatio?: number): string {
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const where = surface === "work-tile" ? "the gallery tile" : "the side previews and the filmstrip";
  if (item.kind === "film") {
    const shape = item.format === "auto" ? (item.video && /\/shorts\//.test(item.video.url) ? "upright 9:16 (YouTube Shorts link)" : "16:9 (the shape is not known for this link)") : item.format === "original" ? "the shape of its poster" : item.format;
    return `Frame: ${shape}. The film is never cropped or stretched, here or full screen.`;
  }
  if (item.fit === "fill") {
    const c = frameRatio ? ` In the selected frame it hides about ${pct(cropShare(item.stillRatio, frameRatio))} of the picture.` : "";
    return `Fill: ${where} ${surface === "work-tile" ? "crops" : "crop"} the picture around the focal point (across ${pct(item.focal[0])}, down ${pct(item.focal[1])}).${c} ${surface === "work-tile" ? "Full screen always shows" : "The main stage and full screen always show"} the whole picture.`;
  }
  return `${item.fit === "fit" ? "Fit" : "Automatic"}: ${where} ${surface === "work-tile" ? "shows" : "show"} the whole picture, with a quiet backdrop where the shapes differ. Nothing is cropped. Full screen shows the whole picture.`;
}

export const formatDuration = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/**
 * Arrangement for narrow and medium containers (two columns). ORIENTATION-AWARE: an upright lead gets a tall full-width cell (never the wide
 * 16:10 box of a landscape lead); an upright item beside two landscape ones takes the tall slot next to two stacked details; leftovers pair up
 * with the pair's shape decided by its members (two upright = 3:4 cells, two landscape = 4:3, mixed = square); a lone leftover goes full width.
 * Never leaves a hole. Cells: "wide" (full width, 16:10), "leadtall" (full width, 4:5), "tall" (column 1, two rows), "stack" (column 2, one row),
 * "halfp" (3:4), "halfl" (4:3 or square when narrow), "halfm" (square).
 */
export type Cell = "wide" | "leadtall" | "tall" | "stack" | "halfp" | "halfl" | "halfm";
export function compactPlan(orients: Orient[]): Cell[] {
  const out: Cell[] = []; const n = orients.length; let i = 0;
  while (i < n) {
    if (i === 0) { out.push(orients[0] === "portrait" ? "leadtall" : "wide"); i++; continue; }
    if (orients[i] === "portrait" && i + 2 < n && orients[i + 1] !== "portrait" && orients[i + 2] !== "portrait") { out.push("tall", "stack", "stack"); i += 3; continue; }
    if (n - i >= 2) {
      const a = orients[i], b = orients[i + 1];
      const c: Cell = a === "portrait" && b === "portrait" ? "halfp" : a !== "portrait" && b !== "portrait" ? "halfl" : "halfm";
      out.push(c, c); i += 2; continue;
    }
    out.push(orients[i] === "portrait" ? "leadtall" : "wide"); i++;
  }
  return out;
}

/**
 * Composition family of a group on the wide mosaic. "tall": every item is upright or square (an all-portrait set): deliberate tall editorial
 * columns, so upright pictures get generous frames instead of small islands on wide panels. "wide": no upright item: landscape-led composition.
 * "mixed": the approved mosaic, with the tall slot given to an upright item when there is one.
 */
export type Family = "tall" | "wide" | "mixed";
export function groupFamily(orients: Orient[]): Family {
  if (orients.length < 2) return "mixed";
  const portrait = orients.filter((o) => o === "portrait").length;
  if (portrait === 0) return "wide";
  return orients.every((o) => o !== "landscape") ? "tall" : "mixed";
}

/**
 * Which layout slot each item of a group takes. Order in the page (and in the viewer) is always the editor's order; only the PLACE on the wide
 * mosaic changes: an upright item is moved into the tall slot of the four- and six-item layouts when that slot would otherwise hold a landscape one,
 * so tall frames are not letterboxed. Deterministic: the first upright item after the tall slot swaps with the item that held it. The lead never moves.
 */
export const TALL_SLOT: Partial<Record<LayoutName, number>> = { four: 3, six: 3 };
export function assignSlots(layout: LayoutName | undefined, orients: Orient[]): number[] {
  const slots = orients.map((_, i) => i);
  const t = layout ? TALL_SLOT[layout] : undefined;
  if (t === undefined || orients[t] === "portrait") return slots;
  const j = orients.findIndex((o, i) => i > 0 && i !== t && o === "portrait");
  if (j > 0) { slots[t] = j; slots[j] = t; }
  return slots;
}
