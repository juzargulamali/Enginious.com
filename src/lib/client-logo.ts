// Client Logo Display Manager: the presentation settings of a client's logo, their validation, and how they turn into the few values
// the shared component (components/ClientLogo.tsx) and its stylesheet use. Pure and dependency free: the public site, the CMS preview,
// the server-side save check and the tests all use THIS file, so they cannot drift apart.
//
// A display setting is presentation only. It never grants permission to show a client or a logo (the approvals do that), it never
// recolours or crops visible artwork, and it never changes the uploaded file. Stored inside the client's own content (`logo_display`),
// so drafts, publishing, version history and restore already cover it. No database migration.

export const FORMATS = ["auto", "portrait", "square", "landscape", "wide"] as const;
export const BACKGROUNDS = ["auto", "transparent", "white", "light", "dark"] as const;
export const TRIMS = ["off", "on", "auto"] as const;
export const HALIGN = ["left", "center", "right"] as const;
export const VALIGN = ["top", "middle", "bottom"] as const;
export type LogoFormat = (typeof FORMATS)[number];
export type ShapeClass = Exclude<LogoFormat, "auto">;
export type LogoBackground = (typeof BACKGROUNDS)[number];
export type LogoTrim = (typeof TRIMS)[number];

export const SIZE_MIN = 50, SIZE_MAX = 150, SIZE_STEP = 5, SIZE_DEFAULT = 100;
export const PAD_MIN = 0, PAD_MAX = 24;

/** The display settings of one logo variant. `pad` undefined = the automatic breathing space. */
export interface LogoSettings { size: number; format: LogoFormat; h: (typeof HALIGN)[number]; v: (typeof VALIGN)[number]; pad?: number; bg: LogoBackground; trim: LogoTrim }
/** Where the visible artwork is inside the uploaded picture (fractions 0-1), measured once, tied to the exact file it was measured on. */
export interface LogoBounds { key: string; w: number; h: number; x0: number; y0: number; x1: number; y1: number }
export interface LogoDisplay {
  /** Settings for the standard logo, and for the dark-background logo unless `separate` is on. */
  main: LogoSettings;
  /** Independent settings for the dark-background logo (used only while `separate` is true). */
  dark?: LogoSettings;
  separate: boolean;
  bounds?: { logo?: LogoBounds; dark?: LogoBounds };
}

export const DEFAULT_SETTINGS: Readonly<LogoSettings> = Object.freeze({ size: SIZE_DEFAULT, format: "auto", h: "center", v: "middle", pad: undefined, bg: "auto", trim: "auto" });
export const defaultDisplay = (): LogoDisplay => ({ main: { ...DEFAULT_SETTINGS }, separate: false });

// ---------------------------------------------------------------------------------------------------- classification
/** Starting points, refined by looking at real proportions: below 0.8 portrait, to 1.25 square, to 3.5 landscape, above that a wordmark. */
export function classify(aspect: number): ShapeClass {
  if (!Number.isFinite(aspect) || aspect <= 0) return "landscape"; // unknown proportions: the safest, most common shape
  aspect = Math.round(aspect * 1000) / 1000; // so 3.5000000000000004 is 3.5, not a different class
  if (aspect < 0.8) return "portrait";
  if (aspect <= 1.25) return "square";
  if (aspect <= 3.5) return "landscape";
  return "wide";
}
/** How much of the safe area the artwork fills at "100%". The headroom is what the size slider can use; at most 1 / fill is available. */
export const FILL: Record<ShapeClass, number> = { portrait: 0.78, square: 0.68, landscape: 0.7, wide: 0.72 };
/** The largest size (percent) that still keeps every visible pixel of the artwork inside its safe area. */
export const maxSizeFor = (shape: ShapeClass) => Math.floor(100 / FILL[shape]);

// ---------------------------------------------------------------------------------------------------- geometry (mirrors client-logo.css)
export type Mode = "desktop" | "tablet" | "mobile";
/** Container sizes in CSS pixels. client-logo.test.ts reads client-logo.css and fails if these drift from it. */
export const GEOMETRY: Record<Mode, { h: number; w: Record<ShapeClass, number>; inset: number; scale: number }> = {
  desktop: { h: 72, w: { portrait: 92, square: 92, landscape: 176, wide: 232 }, inset: 6, scale: 1 },
  tablet: { h: 68, w: { portrait: 86, square: 86, landscape: 164, wide: 216 }, inset: 6, scale: 0.94 },
  mobile: { h: 64, w: { portrait: 80, square: 80, landscape: 148, wide: 188 }, inset: 5, scale: 0.88 },
};
export const AUTO_PAD = 0;
/** The artwork's size in CSS pixels for a mode (used by the editor's read-outs; the browser lays out the real thing in CSS). */
export function artSize(mode: Mode, shape: ShapeClass, aspect: number, size: number, pad: number | undefined): { w: number; h: number; capped: boolean } {
  const g = GEOMETRY[mode], p = (pad ?? AUTO_PAD) * g.scale;
  const sw = g.w[shape] - 2 * (g.inset + p), sh = g.h - 2 * (g.inset + p);
  const f = FILL[shape], k = size / 100;
  const cap = Math.min(sw, sh * aspect);
  const want = Math.min(sw * f * k, sh * f * k * aspect);
  const w = Math.max(0, Math.min(want, cap));
  return { w, h: aspect > 0 ? w / aspect : 0, capped: want > cap + 0.01 };
}

/** Below this thickness (px, the shorter side of the fitted artwork) a logo is hard to recognise. Used for a non-blocking editor warning only. */
export const THIN_PX = 14;
/**
 * The fitted artwork's real size at each website size, and whether it is exceptionally narrow or short. Based on the artwork that is
 * actually drawn (after a transparent-margin adjustment, format and size), not on the uploaded file. Never blocks anything.
 */
export function thinWarning(shape: ShapeClass, aspect: number, size: number, pad: number | undefined): { w: number; h: number; mode: Mode } | null {
  if (!(aspect > 0)) return null;
  let worst: { w: number; h: number; mode: Mode } | null = null;
  for (const mode of ["desktop", "tablet", "mobile"] as const) {
    const a = artSize(mode, shape, aspect, size, pad);
    if (Math.min(a.w, a.h) < THIN_PX && (!worst || Math.min(a.w, a.h) < Math.min(worst.w, worst.h))) worst = { w: a.w, h: a.h, mode };
  }
  return worst;
}

/** Which settings apply to one uploaded logo: the dark-background logo has its own only when "separate" is on and they exist. */
export const settingsFor = (d: LogoDisplay, slot: "logo" | "dark"): LogoSettings => (slot === "dark" && d.separate && d.dark ? d.dark : d.main);

/** What the editor learned about one chosen file (`measureLogo`), or nothing yet. */
export interface Measured { bounds: LogoBounds | null; margin: number; reason: string }
const sameBounds = (x?: LogoBounds | null, y?: LogoBounds | null) => !!x && !!y && x.key === y.key && x.w === y.w && x.h === y.h && x.x0 === y.x0 && x.y0 === y.y0 && x.x1 === y.x1 && x.y1 === y.y1;
/**
 * The measurements the editor form should hold for the CURRENT files and settings (pure, so every case can be tested):
 * a measurement is wanted only while that logo's transparent-space setting is not Off, the file is not animated, and a usable
 * measurement of that very file exists (a large empty border under Automatic; any under On). One that belongs to another file, to a
 * removed logo or to a switched-off setting is dropped. A measurement already held for the right file is kept as it is, so an
 * unchanged record is never marked as modified. Answers are looked up by file id, so a late answer for a logo that is no longer chosen
 * cannot reach any slot.
 */
export function reconcileBounds(display: LogoDisplay | undefined, slots: Record<Variant, { id?: string; measured?: Measured }>): { bounds: LogoDisplay["bounds"]; changed: boolean; added: Variant[] } {
  const base = display ?? defaultDisplay();
  const next: NonNullable<LogoDisplay["bounds"]> = {};
  const added: Variant[] = []; let changed = false;
  for (const slot of ["logo", "dark"] as const) {
    const { id, measured: m } = slots[slot]; const have = base.bounds?.[slot]; const trim = settingsFor(base, slot).trim;
    let want: LogoBounds | undefined;
    if (!id || trim === "off") want = undefined;
    else if (m === undefined) want = have; // not measured yet: leave it alone
    else if (m.reason === "animated" || !m.bounds) want = undefined;
    else if (trim === "on" || m.margin >= 0.12) want = m.bounds;
    else want = have && have.key === m.bounds.key && have.w === m.bounds.w && have.h === m.bounds.h ? have : undefined;
    if (want) next[slot] = want;
    if (have || want) if (!sameBounds(have, want)) { changed = true; if (want) added.push(slot); }
  }
  return { bounds: next.logo || next.dark ? next : undefined, changed, added };
}

// ---------------------------------------------------------------------------------------------------- validation
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Read one variant's settings. `strict` reports problems (saving); otherwise values are clamped or defaulted (reading stored data). */
function readSettings(raw: unknown, errors: string[], strict: boolean, label: string): LogoSettings {
  const o = isObj(raw) ? raw : {};
  const s: LogoSettings = { ...DEFAULT_SETTINGS };
  const bad = (what: string) => { if (strict) errors.push(`${label}: ${what}`); };
  if (o.size !== undefined) {
    const n = num(o.size);
    if (n === undefined || n < SIZE_MIN || n > SIZE_MAX) { bad(`size must be between ${SIZE_MIN}% and ${SIZE_MAX}%.`); s.size = n === undefined ? SIZE_DEFAULT : Math.min(SIZE_MAX, Math.max(SIZE_MIN, n)); } else s.size = n;
    s.size = Math.round(s.size / SIZE_STEP) * SIZE_STEP; // whole steps only: no odd values reach the stylesheet
  }
  for (const [k, list] of [["format", FORMATS], ["h", HALIGN], ["v", VALIGN], ["bg", BACKGROUNDS], ["trim", TRIMS]] as const) {
    if (o[k] === undefined) continue;
    const v = oneOf(list as readonly string[], o[k]);
    if (v === undefined) bad(`"${k}" is not one of the allowed choices.`); else (s as unknown as Record<string, unknown>)[k] = v;
  }
  if (o.pad !== undefined && o.pad !== null) {
    const n = num(o.pad);
    if (n === undefined || n < PAD_MIN || n > PAD_MAX) { bad(`padding must be between ${PAD_MIN} and ${PAD_MAX} px.`); if (n !== undefined) s.pad = Math.round(Math.min(PAD_MAX, Math.max(PAD_MIN, n))); } else s.pad = Math.round(n);
  }
  return s;
}
function readBounds(raw: unknown, errors: string[], strict: boolean, label: string): LogoBounds | undefined {
  if (raw === undefined || raw === null) return undefined;
  const o = isObj(raw) ? raw : {};
  const key = typeof o.key === "string" && /^[A-Za-z0-9/_.-]{1,200}$/.test(o.key) ? o.key : undefined;
  const w = num(o.w), h = num(o.h), x0 = num(o.x0), y0 = num(o.y0), x1 = num(o.x1), y1 = num(o.y1);
  const ok = key && w !== undefined && h !== undefined && Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= 20000 && h <= 20000
    && x0 !== undefined && y0 !== undefined && x1 !== undefined && y1 !== undefined && x0 >= 0 && y0 >= 0 && x1 <= 1 && y1 <= 1 && x1 - x0 >= 0.02 && y1 - y0 >= 0.02;
  if (!ok) { if (strict) errors.push(`${label}: the measured visible area is not valid. Measure it again.`); return undefined; }
  const r = (n: number) => Math.round(n * 10000) / 10000;
  return { key: key!, w: w!, h: h!, x0: r(x0!), y0: r(y0!), x1: r(x1!), y1: r(y1!) };
}
const sameSettings = (a: LogoSettings, b: LogoSettings) => (Object.keys(DEFAULT_SETTINGS) as (keyof LogoSettings)[]).every((k) => a[k] === b[k]);

/**
 * Validate a stored or submitted `logo_display` value. Returns undefined when nothing differs from the automatic defaults (so existing
 * records stay exactly as they are). Unknown keys are dropped; nothing but the allowed choices and bounded numbers can pass.
 */
export function parseLogoDisplay(raw: unknown, strict = false): { value: LogoDisplay | undefined; errors: string[] } {
  const errors: string[] = [];
  if (raw === undefined || raw === null || raw === "") return { value: undefined, errors };
  if (!isObj(raw)) return { value: undefined, errors: strict ? ["The logo display settings are not valid."] : [] };
  const main = readSettings(raw.main, errors, strict, "Logo display");
  const separate = raw.separate === true;
  const dark = raw.dark !== undefined ? readSettings(raw.dark, errors, strict, "Dark-background logo display") : undefined;
  let bounds: LogoDisplay["bounds"];
  if (isObj(raw.bounds)) {
    const logo = readBounds(raw.bounds.logo, errors, strict, "Logo"), dk = readBounds(raw.bounds.dark, errors, strict, "Dark-background logo");
    if (logo || dk) bounds = { ...(logo ? { logo } : {}), ...(dk ? { dark: dk } : {}) };
  }
  // The dark-background settings are kept while the switch is off, so turning it back on restores them.
  const value: LogoDisplay = { main, separate, ...(dark ? { dark } : {}), ...(bounds ? { bounds } : {}) };
  const plain = sameSettings(main, DEFAULT_SETTINGS as LogoSettings) && !separate && !bounds && (!dark || sameSettings(dark, DEFAULT_SETTINGS as LogoSettings));
  return { value: plain ? undefined : value, errors };
}

/** The key that ties measurements to ONE uploaded file: its storage location (a replaced file gets a new one), not its public address. */
export const assetKey = (src: string) => { const i = src.indexOf("/object/public/media/"); return i >= 0 ? src.slice(i + "/object/public/media/".length) : src; };

// ---------------------------------------------------------------------------------------------------- resolving for display
export interface LogoAssetLike { src: string; width: number; height: number }
export type Variant = "logo" | "dark";
export interface ResolvedLogo {
  variant: Variant;
  settings: LogoSettings;
  shape: ShapeClass;
  /** Visible aspect ratio (width / height) after any transparent-margin adjustment. */
  aspect: number;
  /** The visible part of the picture as fractions; the whole picture when no valid measurement applies. */
  crop: { x0: number; y0: number; x1: number; y1: number };
  trimmed: boolean;
  /** Why a requested transparent-margin adjustment is not active ("" when it is, or when it was not requested). */
  trimNote: "" | "not-measured" | "stale" | "no-margin";
  /** Requested size, limited to what fits. */
  size: number;
  maxSize: number;
  limited: boolean;
}
/** Which uploaded file is shown: the dark-background one unless this client's background treatment is a light one. */
export function pickVariant(display: LogoDisplay | undefined, hasStd: boolean, hasDark: boolean): Variant | undefined {
  const bg = display?.main.bg ?? "auto";
  if (hasDark && (!hasStd || (bg !== "white" && bg !== "light"))) return "dark";
  return hasStd ? "logo" : undefined;
}
const WHOLE = { x0: 0, y0: 0, x1: 1, y1: 1 };
export function resolveLogo(display: LogoDisplay | undefined, variant: Variant, asset: LogoAssetLike | undefined): ResolvedLogo {
  const d = display ?? defaultDisplay();
  const settings = variant === "dark" && d.separate && d.dark ? d.dark : d.main;
  const natural = asset && asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 0;
  let crop = WHOLE, trimmed = false, trimNote: ResolvedLogo["trimNote"] = "";
  const b = d.bounds?.[variant === "dark" ? "dark" : "logo"];
  if (settings.trim !== "off" && natural > 0) {
    if (!b) trimNote = settings.trim === "on" ? "not-measured" : "";
    else if (!asset || b.key !== assetKey(asset.src) || b.w !== asset.width || b.h !== asset.height) trimNote = "stale"; // the file was replaced: measurements of the old one never apply
    else {
      const margin = 1 - (b.x1 - b.x0) * (b.y1 - b.y0);
      if (settings.trim === "auto" && margin < 0.12) trimNote = "no-margin"; // only a margin worth removing is removed automatically
      else { crop = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }; trimmed = true; }
    }
  }
  const aspect = natural > 0 ? natural * (crop.x1 - crop.x0) / (crop.y1 - crop.y0) : 0;
  const shape: ShapeClass = settings.format === "auto" ? classify(aspect) : settings.format;
  const maxSize = maxSizeFor(shape);
  const size = Math.min(settings.size, maxSize);
  return { variant, settings, shape, aspect: aspect || 2.5, crop, trimmed, trimNote, size, maxSize, limited: settings.size > maxSize };
}
/** Inline custom properties for the component. Numbers only: no author-supplied text ever reaches a style attribute. */
export function logoVars(r: ResolvedLogo): Record<string, string | number> {
  const w = r.crop.x1 - r.crop.x0, h = r.crop.y1 - r.crop.y0, f = (n: number) => Math.round(n * 10000) / 10000;
  return { "--ar": f(r.aspect), "--k": f(r.size / 100), "--bw": f(w), "--bh": f(h), "--x0": f(r.crop.x0), "--y0": f(r.crop.y0), "--pad": r.settings.pad ?? AUTO_PAD };
}
