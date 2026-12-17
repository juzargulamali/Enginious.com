// Experience Finder: the configuration, and the recommendation rules. Pure and self-contained (no path aliases, no I/O) so the public
// page, the CMS preview, Content health and `node --test` all run exactly the same code.
//
// THE RULES IN ONE PLACE
//  - Only what is passed in is considered: the public page passes published technologies; the CMS preview passes working copies.
//  - A reason is CONFIRMED when the technology's own record says so (its "Experience finder" fields, or a curated combination), and
//    RELATED when it follows from existing catalogue data through a mapping set on the Finder option (category, tag, "Suitable for").
//  - Missing information is UNKNOWN. Unknown never counts for a technology and is never shown as a match.
//  - A technology is LEFT OUT only by an explicit rule: marked "never recommend", recorded space sizes that exclude the chosen size,
//    a confirmed minimum space larger than the dimensions given, or a recorded "do not recommend together" with something selected.
//  - No number is ever produced here: scores order the list and are not shown as a percentage or a rating.

export type FinderQuestion = "event" | "objectives" | "preferences";
export interface FinderOption {
  key: string; label: string;
  /** Sentence shown as the reason when a technology is confirmed for this answer. Empty = "Marked as suitable for <label>". */
  why?: string;
  /** "Other / Not sure", "No preference": choosing it applies no rule. */
  neutral?: boolean;
  hidden?: boolean;
  /** Existing catalogue data that also counts, as a RELATED reason: project types ("Suitable for"), category keys, tag keys. */
  projectTypes?: string[]; categories?: string[]; tags?: string[];
}
export interface FinderConfig {
  enabled: boolean;
  intro?: string;
  events: FinderOption[]; objectives: FinderOption[]; preferences: FinderOption[];
  /** Owner's own description of small / medium / large. Shown under the space question when set; nothing is assumed when empty. */
  spaceNote?: string;
  /** How many results are shown before "Show more". */
  initial: number;
  noMatch?: string;
}
export type SpaceSize = "small" | "medium" | "large" | "custom" | "unsure";
export const SPACE_OPTIONS: { key: SpaceSize; label: string }[] = [
  { key: "small", label: "Small" }, { key: "medium", label: "Medium" }, { key: "large", label: "Large" }, { key: "custom", label: "Custom dimensions" }, { key: "unsure", label: "Not sure" },
];
export const FIT_SPACES = ["small", "medium", "large"] as const;
/** The Finder is offered publicly only when at least this many published technologies carry suitability information. */
export const FINDER_MIN_TECH = 5;

const o = (key: string, label: string, extra: Partial<FinderOption> = {}): FinderOption => ({ key, label, ...extra });
/** The options the owner specified for Phase 5. A new Finder record starts from these; every label, mapping and option is editable in the CMS. */
export const FINDER_DEFAULTS: Pick<FinderConfig, "events" | "objectives" | "preferences" | "initial"> = {
  events: [
    o("exhibition", "Exhibition or trade show", { projectTypes: ["event"] }), o("activation", "Brand activation", { projectTypes: ["activation"] }), o("launch", "Product launch"),
    o("corporate", "Corporate event"), o("centre", "Experience centre", { projectTypes: ["centre"] }), o("permanent", "Permanent installation", { projectTypes: ["permanent"] }),
    o("gaming", "Entertainment or gaming"), o("other", "Other / Not sure", { neutral: true }),
  ],
  objectives: [
    o("attract", "Attract visitors"), o("leads", "Generate leads"), o("explain", "Explain products or services"), o("awareness", "Create brand awareness"),
    o("participation", "Encourage participation"), o("educate", "Educate visitors"), o("social", "Create social engagement"), o("visual", "Create a memorable visual moment"),
  ],
  preferences: [
    o("physical", "Physical interaction"), o("digital", "Digital interaction"), o("immersive", "Immersive environment", { categories: ["immersive"] }),
    o("kinetic", "Motion and kinetic technology", { categories: ["kinetic"] }), o("ai", "Artificial intelligence", { categories: ["ai"] }), o("robotics", "Robotics", { categories: ["robotics"] }),
    o("gaming", "Gaming"), o("none", "No preference", { neutral: true }),
  ],
  initial: 6,
};
/** The same defaults in the shape the CMS stores (records), used to start a new Finder record. */
export function finderDefaultDraft(): Record<string, unknown> {
  const rec = (x: FinderOption) => ({ label: x.label, key: x.key, ...(x.neutral ? { neutral: true } : {}), ...(x.projectTypes ? { project_types: x.projectTypes } : {}), ...(x.categories ? { categories: x.categories } : {}) });
  return { events: FINDER_DEFAULTS.events.map(rec), objectives: FINDER_DEFAULTS.objectives.map(rec), preferences: FINDER_DEFAULTS.preferences.map(rec), initial_results: FINDER_DEFAULTS.initial };
}

type D = Record<string, unknown>;
const KEY = /^[a-z0-9-]{1,40}$/;
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const keys = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && KEY.test(x)))] : []);
export const optionKey = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

function options(v: unknown, fallback: FinderOption[]): FinderOption[] {
  if (!Array.isArray(v)) return fallback;
  const out: FinderOption[] = [];
  for (const r of v) {
    if (typeof r !== "object" || r === null) continue;
    const d = r as D, label = text(d.label);
    if (!label) continue;
    const key = optionKey(text(d.key) ?? label);
    if (!key || out.some((x) => x.key === key)) continue; // a duplicate key is reported by Content health; the first row wins
    out.push({ key, label, why: text(d.why), neutral: d.neutral === true || undefined, hidden: d.hidden === true || undefined, projectTypes: keys(d.project_types), categories: keys(d.categories), tags: keys(d.tags) });
  }
  return out;
}
/** The Finder configuration from a CMS record's data (working copy or published). A question that was never edited uses the built-in list. */
export function resolveFinder(data: D | null | undefined): FinderConfig {
  const d = data ?? {};
  const n = typeof d.initial_results === "number" && d.initial_results >= 3 && d.initial_results <= 12 ? Math.round(d.initial_results) : FINDER_DEFAULTS.initial;
  return {
    enabled: d.enabled === true, intro: text(d.intro), spaceNote: text(d.space_note), noMatch: text(d.no_match_text), initial: n,
    events: options(d.events, FINDER_DEFAULTS.events), objectives: options(d.objectives, FINDER_DEFAULTS.objectives), preferences: options(d.preferences, FINDER_DEFAULTS.preferences),
  };
}
const listOf = (c: Pick<FinderConfig, "events" | "objectives" | "preferences">, q: FinderQuestion) => (q === "event" ? c.events : q === "objectives" ? c.objectives : c.preferences);
/** Options a visitor can choose. */
export const visibleOptions = (c: FinderConfig, q: FinderQuestion) => listOf(c, q).filter((x) => !x.hidden);
/** The label an option key carries: the given configuration first, then the built-in list. Used by the server to label stored answers. */
export function finderLabel(config: FinderConfig | null | undefined, q: FinderQuestion, key: string): string | undefined {
  return (config ? listOf(config, q).find((x) => x.key === key)?.label : undefined) ?? listOf(FINDER_DEFAULTS, q).find((x) => x.key === key)?.label;
}

// ------------------------------------------------------------------------------------------------------- technology suitability
export interface MinSpace { width?: number; depth?: number; height?: number }
export interface TechFit {
  events: string[]; objectives: string[]; preferences: string[]; spaces: string[];
  /** Confirmed minimum space in metres. Present only when the record's "confirmed" box is ticked. */
  min?: MinSpace;
  why?: string; hidden?: boolean;
  /** Curated combinations and explicit incompatibilities (technology slugs). */
  pairs: string[]; avoid: string[];
}
export interface FinderTech { slug: string; name: string; category: string; tags: string[]; eventTypes: string[]; /** Markets where availability is confirmed on the record ("Available in"). */ markets?: string[]; fit: TechFit }
const dim = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 1000 ? v : undefined);
/** A technology's suitability from its record data. `pairs` and `avoid` are passed in already resolved to slugs (stable identities are followed by the caller). */
export function techFit(data: D, pairs: string[] = [], avoid: string[] = []): TechFit {
  const min: MinSpace = { width: dim(data.min_width), depth: dim(data.min_depth), height: dim(data.min_height) };
  const hasMin = min.width !== undefined || min.depth !== undefined || min.height !== undefined;
  return {
    events: keys(data.fit_events), objectives: keys(data.fit_objectives), preferences: keys(data.fit_preferences), spaces: keys(data.fit_spaces).filter((s) => (FIT_SPACES as readonly string[]).includes(s)),
    ...(hasMin && data.min_space_confirmed === true ? { min } : {}), why: text(data.finder_why), hidden: data.finder_hidden === true || undefined, pairs, avoid,
  };
}
export const hasFitData = (f: TechFit) => f.events.length + f.objectives.length + f.preferences.length + f.spaces.length > 0;

// ------------------------------------------------------------------------------------------------------------------ answers
export const MARKET_OPTIONS: { key: string; label: string }[] = [{ key: "uae", label: "UAE" }, { key: "ksa", label: "Saudi Arabia" }, { key: "europe", label: "Europe" }, { key: "international", label: "Another country" }];
export interface FinderAnswers { event?: string; objectives: string[]; space?: SpaceSize; dims?: MinSpace; preferences: string[]; /** Where the project takes place (a key of MARKET_OPTIONS). Never excludes anything. */ market?: string; /** Optional date (YYYY-MM-DD). Carried into the brief; not used by the rules. */ date?: string }
export const EMPTY_ANSWERS: FinderAnswers = { objectives: [], preferences: [] };
/** Answers from anything (session storage, an address): unknown keys and malformed values are dropped. */
export function cleanAnswers(raw: unknown, config: FinderConfig): FinderAnswers {
  const d = (typeof raw === "object" && raw !== null ? raw : {}) as D;
  const ok = (q: FinderQuestion, k: unknown): k is string => typeof k === "string" && visibleOptions(config, q).some((x) => x.key === k);
  const dims = (typeof d.dims === "object" && d.dims !== null ? d.dims : {}) as D;
  const m: MinSpace = { width: dim(dims.width), depth: dim(dims.depth), height: dim(dims.height) };
  const space = SPACE_OPTIONS.find((s) => s.key === d.space)?.key;
  return {
    ...(ok("event", d.event) ? { event: d.event } : {}),
    objectives: Array.isArray(d.objectives) ? [...new Set(d.objectives.filter((k): k is string => ok("objectives", k)))] : [],
    preferences: Array.isArray(d.preferences) ? [...new Set(d.preferences.filter((k): k is string => ok("preferences", k)))] : [],
    ...(space ? { space } : {}), ...(space === "custom" && (m.width || m.depth || m.height) ? { dims: m } : {}),
    ...(MARKET_OPTIONS.some((x) => x.key === d.market) ? { market: d.market as string } : {}),
    ...(typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && !Number.isNaN(Date.parse(d.date)) ? { date: d.date } : {}),
  };
}

// ----------------------------------------------------------------------------------------------------------- recommendation
export interface Reason { kind: "confirmed" | "related"; text: string }
export interface Recommendation {
  slug: string; name: string;
  tier: "match" | "related";
  reasons: Reason[];
  /** What is not recorded for this technology, for the answers given. Shown as "not recorded", never as a match. */
  unknown: string[];
  /** Curated combinations with other technologies in the catalogue passed in (slugs). */
  pairsWith: string[];
  /** Ordering only. Never shown. */
  score: number;
}
export interface Excluded { slug: string; name: string; reason: string }
export interface FinderResult {
  /** unanswered: nothing to go on. matches: at least one confirmed result. related: only related results. none: nothing can honestly be suggested. */
  state: "unanswered" | "matches" | "related" | "none";
  results: Recommendation[];
  excluded: Excluded[];
  /** How many criteria the answers contain (neutral answers and "not sure" add none). */
  criteria: number;
}
export interface RecommendOptions {
  /** Technologies already in the visitor's brief (slugs): curated partners are favoured, recorded incompatibilities are left out. */
  selected?: readonly string[];
  /** Display names for RELATED reasons. A missing name falls back to the key. */
  labels?: { categories?: Record<string, string>; tags?: Record<string, string>; projectTypes?: Record<string, string> };
}
const SIZE_WORD: Record<string, string> = { small: "small", medium: "medium", large: "large" };
const m2 = (n: number) => `${n} m`;
const minText = (m: MinSpace) => [m.width !== undefined ? `width ${m2(m.width)}` : "", m.depth !== undefined ? `depth ${m2(m.depth)}` : "", m.height !== undefined ? `height ${m2(m.height)}` : ""].filter(Boolean).join(", ");
/** Whether given dimensions meet a confirmed minimum. A footprint may be turned: the longer side is compared with the longer side. Only dimensions present on both sides are compared. */
export function fitsMinimum(given: MinSpace, min: MinSpace): boolean {
  if (given.height !== undefined && min.height !== undefined && given.height < min.height) return false;
  const g = [given.width, given.depth], n = [min.width, min.depth];
  if (g[0] !== undefined && g[1] !== undefined && n[0] !== undefined && n[1] !== undefined) return Math.max(g[0], g[1]) >= Math.max(n[0], n[1]) && Math.min(g[0], g[1]) >= Math.min(n[0], n[1]);
  if (g[0] !== undefined && n[0] !== undefined && g[0] < n[0]) return false;
  if (g[1] !== undefined && n[1] !== undefined && g[1] < n[1]) return false;
  return true;
}
const comparable = (given: MinSpace, min: MinSpace) => (["width", "depth", "height"] as const).some((k) => given[k] !== undefined && min[k] !== undefined);

export function recommend(config: FinderConfig, catalogue: readonly FinderTech[], answers: FinderAnswers, opts: RecommendOptions = {}): FinderResult {
  const selected = new Set(opts.selected ?? []);
  const nameOf = (slug: string) => catalogue.find((t) => t.slug === slug)?.name ?? slug;
  const opt = (q: FinderQuestion, key: string | undefined) => (key ? visibleOptions(config, q).find((x) => x.key === key && !x.neutral) : undefined);
  const event = opt("event", answers.event);
  const objectives = answers.objectives.map((k) => opt("objectives", k)).filter((x): x is FinderOption => !!x);
  const preferences = answers.preferences.map((k) => opt("preferences", k)).filter((x): x is FinderOption => !!x);
  const size = answers.space && answers.space in SIZE_WORD ? answers.space : undefined;
  const dims = answers.space === "custom" && answers.dims && (answers.dims.width || answers.dims.depth || answers.dims.height) ? answers.dims : undefined;
  const criteria = (event ? 1 : 0) + objectives.length + preferences.length + (size || dims ? 1 : 0);
  const L = opts.labels ?? {};
  const seen = new Set<string>();
  const results: Recommendation[] = [], excluded: Excluded[] = [];

  catalogue.forEach((t, index) => {
    if (seen.has(t.slug)) return; // one entry per technology, whatever the caller passed
    seen.add(t.slug);
    const f = t.fit;
    if (f.hidden) return; // an editorial choice, not something to explain to a visitor
    // Explicit rules first.
    const clash = [...selected].filter((s) => s !== t.slug && (f.avoid.includes(s) || catalogue.find((x) => x.slug === s)?.fit.avoid.includes(t.slug)));
    if (clash.length) { excluded.push({ slug: t.slug, name: t.name, reason: `Not recommended together with ${clash.map(nameOf).join(", ")}, which ${clash.length === 1 ? "is" : "are"} in your brief.` }); return; }
    if (size && f.spaces.length && !f.spaces.includes(size)) { excluded.push({ slug: t.slug, name: t.name, reason: `Recorded as suitable for ${f.spaces.join(" and ")} spaces, not ${SIZE_WORD[size]}.` }); return; }
    if (dims && f.min && comparable(dims, f.min) && !fitsMinimum(dims, f.min)) { excluded.push({ slug: t.slug, name: t.name, reason: `Needs more space than the dimensions given (confirmed minimum: ${minText(f.min)}).` }); return; }

    const reasons: Reason[] = [], unknown: string[] = [];
    const judge = (o2: FinderOption, confirmed: boolean, related: string | undefined, recorded: boolean, what: string) => {
      if (confirmed) reasons.push({ kind: "confirmed", text: o2.why ?? `Marked as suitable for: ${o2.label}` });
      else if (related) reasons.push({ kind: "related", text: related });
      else if (!recorded) unknown.push(what);
    };
    if (event) {
      const via = (event.projectTypes ?? []).find((p) => t.eventTypes.includes(p));
      judge(event, f.events.includes(event.key), via ? `Listed as suitable for: ${L.projectTypes?.[via] ?? via}` : undefined, f.events.length > 0, "Suitability for this kind of project is not recorded");
    }
    for (const ob of objectives) {
      const via = (ob.tags ?? []).find((g) => t.tags.includes(g));
      judge(ob, f.objectives.includes(ob.key), via ? `Tagged: ${L.tags?.[via] ?? via}` : undefined, f.objectives.length > 0, "Objectives are not recorded");
    }
    for (const pr of preferences) {
      const cat = (pr.categories ?? []).includes(t.category) ? t.category : undefined, tag = (pr.tags ?? []).find((g) => t.tags.includes(g));
      judge(pr, f.preferences.includes(pr.key), cat ? `In the category: ${L.categories?.[cat] ?? cat}` : tag ? `Tagged: ${L.tags?.[tag] ?? tag}` : undefined, f.preferences.length > 0, "Experience preferences are not recorded");
    }
    if (size) { if (f.spaces.includes(size)) reasons.push({ kind: "confirmed", text: `Recorded as suitable for a ${SIZE_WORD[size]} space` }); else unknown.push("Space suitability is not recorded"); }
    if (dims) { if (f.min && comparable(dims, f.min)) reasons.push({ kind: "confirmed", text: `Fits the dimensions you gave (confirmed minimum: ${minText(f.min)})` }); else unknown.push("A minimum space is not confirmed"); }
    // Location adds a reason only where availability is confirmed on the record. It never removes a technology and is not a criterion on its own.
    const market = MARKET_OPTIONS.find((x) => x.key === answers.market);
    if (market && reasons.length && (t.markets ?? []).includes(market.key)) reasons.push({ kind: "confirmed", text: `Availability confirmed for: ${market.label}` });
    const partners = [...selected].filter((s) => s !== t.slug && (f.pairs.includes(s) || catalogue.find((x) => x.slug === s)?.fit.pairs.includes(t.slug)));
    // A curated combination supports a result that already answers something; on its own it is not a reason to recommend.
    if (reasons.length) for (const p of partners) reasons.push({ kind: "confirmed", text: `A curated combination with ${nameOf(p)}, which is in your brief` });

    const confirmed = reasons.filter((r) => r.kind === "confirmed").length, related = reasons.length - confirmed;
    if (!reasons.length) return;
    results.push({
      slug: t.slug, name: t.name, tier: confirmed ? "match" : "related", reasons, unknown: [...new Set(unknown)],
      pairsWith: [...new Set([...f.pairs, ...catalogue.filter((x) => x.fit.pairs.includes(t.slug)).map((x) => x.slug)])].filter((s) => s !== t.slug && catalogue.some((x) => x.slug === s && !x.fit.hidden) && !f.avoid.includes(s) && !catalogue.find((x) => x.slug === s)?.fit.avoid.includes(t.slug)),
      score: confirmed * 3 + related - index / 100000, // catalogue order breaks ties, so the order never changes between visits
    });
  });

  results.sort((a, b) => b.score - a.score);
  const state: FinderResult["state"] = criteria === 0 && !results.length ? "unanswered" : results.some((r) => r.tier === "match") ? "matches" : results.length ? "related" : "none";
  return { state, results, excluded, criteria };
}

// -------------------------------------------------------------------------------------------------------------- readiness
export interface Readiness {
  ready: boolean;
  /** Reasons the Finder is not offered publicly. Empty when ready. */
  blockers: string[];
  /** Things worth fixing that do not stop it. */
  notes: string[];
  coverage: { technologies: number; withData: number; events: number; objectives: number; preferences: number; spaces: number };
}
/** Whether the Finder can honestly be offered: switched on, enough options, and enough technologies with recorded suitability. */
export function finderReadiness(config: FinderConfig | null, catalogue: readonly FinderTech[], published = true): Readiness {
  const usable = catalogue.filter((t) => !t.fit.hidden);
  const coverage = {
    technologies: usable.length, withData: usable.filter((t) => hasFitData(t.fit)).length, events: usable.filter((t) => t.fit.events.length).length,
    objectives: usable.filter((t) => t.fit.objectives.length).length, preferences: usable.filter((t) => t.fit.preferences.length).length, spaces: usable.filter((t) => t.fit.spaces.length).length,
  };
  const blockers: string[] = [], notes: string[] = [];
  if (!config || !published) blockers.push("The Experience Finder record is not published.");
  else {
    if (!config.enabled) blockers.push("The Experience Finder is switched off (the \"Show the Experience Finder\" box is not ticked).");
    for (const [q, label] of [["event", "What are you planning?"], ["objectives", "What do you want to achieve?"], ["preferences", "Experience preferences"]] as const) {
      const real = visibleOptions(config, q).filter((x) => !x.neutral);
      if (real.length < 2) blockers.push(`"${label}" needs at least two visible options.`);
      for (const x of real) {
        const hit = usable.some((t) => (q === "event" ? t.fit.events : q === "objectives" ? t.fit.objectives : t.fit.preferences).includes(x.key)
          || (x.projectTypes ?? []).some((p) => t.eventTypes.includes(p)) || (x.categories ?? []).includes(t.category) || (x.tags ?? []).some((g) => t.tags.includes(g)));
        if (!hit) notes.push(`No technology is recorded for "${x.label}": a visitor choosing only this gets no recommendation.`);
      }
    }
  }
  if (coverage.withData < FINDER_MIN_TECH) blockers.push(`${coverage.withData} published technolog${coverage.withData === 1 ? "y carries" : "ies carry"} suitability information; at least ${FINDER_MIN_TECH} are needed for reliable recommendations.`);
  return { ready: blockers.length === 0, blockers, notes, coverage };
}
