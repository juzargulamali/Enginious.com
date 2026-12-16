// Relationships between content records. Pure (relative .ts imports only): shared by the public content pipeline, the editor,
// the save action, Content Health and the repair workflow, and unit tested in refs.test.ts.
//
// HOW A LINK IS STORED. A link field keeps what it always kept: the target's slug as text (one slug, or an ordered list).
// Next to it the record's data carries `ref_ids`: { [fieldKey]: { [storedSlug]: targetItemId } }. The id is the stable identity;
// the slug text is the order, the legacy form and the label. A link with an id is resolved BY ID (so it follows a renamed target
// and can never be captured by another record that later takes the old slug). A link without an id (legacy data) is resolved
// by exact slug, then through the redirect a renamed published slug leaves behind. Nothing is ever matched by name.
import { TYPE_DEFS, type ContentType, type Data, type TypeDef } from "./schema.ts";

export const REF_IDS_KEY = "ref_ids";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export type RefIds = Record<string, Record<string, string>>;

export interface RefField { type: ContentType; key: string; label: string; multi: boolean; target: ContentType }
/** Every link field of every content type (top-level fields only: link fields are never nested in records). Computed on first use (schema.ts imports this module). */
let all: RefField[] | undefined;
export function allRefFields(): RefField[] {
  return (all ??= (Object.keys(TYPE_DEFS) as ContentType[]).flatMap((type) =>
    TYPE_DEFS[type].fields.filter((f) => (f.type === "ref" || f.type === "refs") && f.refType).map((f) => ({ type, key: f.key, label: f.label, multi: f.type === "refs", target: f.refType! }))));
}
export function refFieldsOf(type: ContentType): RefField[] { return allRefFields().filter((f) => f.type === type); }

/** Public address prefix of the types that have their own pages (the same list as cms_path_prefix in the database). */
export const PATH_PREFIX: Partial<Record<ContentType, string>> = { project: "/work/", technology: "/technologies/", article: "/insights/", role: "/careers/" };

export const storedSlugs = (data: Data | null | undefined, key: string): string[] => {
  const v = data?.[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : typeof v === "string" && v ? [v] : [];
};
export function refIdsOf(data: Data | null | undefined): RefIds {
  const raw = data?.[REF_IDS_KEY];
  const out: RefIds = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, map] of Object.entries(raw as Record<string, unknown>)) {
    if (!map || typeof map !== "object" || Array.isArray(map)) continue;
    for (const [slug, id] of Object.entries(map as Record<string, unknown>)) if (SLUG.test(slug) && typeof id === "string" && UUID_RE.test(id)) (out[key] ??= {})[slug] = id.toLowerCase();
  }
  return out;
}
/** The `ref_ids` to keep for already-cleaned data: well-formed, for a real link field, and only for slugs still stored in it. */
export function cleanRefIds(def: Pick<TypeDef, "type">, data: Data, raw: unknown): RefIds | undefined {
  const ids = refIdsOf({ [REF_IDS_KEY]: raw });
  const out: RefIds = {};
  for (const f of refFieldsOf(def.type)) for (const slug of storedSlugs(data, f.key)) { const id = ids[f.key]?.[slug]; if (id) (out[f.key] ??= {})[slug] = id; }
  return Object.keys(out).length ? out : undefined;
}
const withIds = (data: Data, ids: RefIds): Data => {
  const next = { ...data };
  const kept = Object.fromEntries(Object.entries(ids).filter(([, m]) => Object.keys(m).length));
  if (Object.keys(kept).length) next[REF_IDS_KEY] = kept; else delete next[REF_IDS_KEY];
  return next;
};

// ---------------------------------------------------------------------------------------------------------------- redirects
export interface RedirectLike { source_path: string; target: string; enabled?: boolean }
export type Follow = { kind: "none" } | { kind: "ok"; slug: string; hops: number } | { kind: "loop" } | { kind: "outside"; target: string } | { kind: "conflict" };
const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);
/** source path -> targets of the enabled redirects (more than one target for a source is a conflict). */
export function redirectIndex(redirects: readonly RedirectLike[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const r of redirects) {
    if (r.enabled === false) continue;
    const k = norm(r.source_path), t = norm(r.target.split(/[?#]/)[0]);
    const list = m.get(k) ?? [];
    if (!list.includes(t)) list.push(t);
    m.set(k, list);
  }
  return m;
}
/** Where the redirects lead from an old address of this type. Follows chains (up to 8 steps) and reports loops, conflicts and targets elsewhere. */
export function followRedirect(index: ReadonlyMap<string, string[]>, type: ContentType, slug: string): Follow {
  const prefix = PATH_PREFIX[type];
  if (!prefix) return { kind: "none" };
  let path = `${prefix}${slug}`;
  const seen = new Set([path]);
  for (let hops = 1; hops <= 8; hops++) {
    const targets = index.get(path);
    if (!targets) {
      if (hops === 1) return { kind: "none" };
      const rest = path.startsWith(prefix) ? path.slice(prefix.length) : "";
      return SLUG.test(rest) ? { kind: "ok", slug: rest, hops: hops - 1 } : { kind: "outside", target: path };
    }
    if (targets.length > 1) return { kind: "conflict" };
    path = targets[0];
    if (seen.has(path)) return { kind: "loop" };
    seen.add(path);
  }
  return { kind: "loop" };
}

// ------------------------------------------------------------------------------------------------------- public resolution
export interface PublicTarget { item_id: string; type: ContentType; slug: string }
/**
 * Resolves stored links to the slugs of PUBLISHED targets, for the public site. `rowsOf(type)` must be exactly what the site serves
 * for that type (published CMS rows, or the built-in starter rows), so an unpublished, archived or deleted target is simply not there.
 */
export function publicResolver(rowsOf: (type: ContentType) => readonly PublicTarget[], redirects: readonly RedirectLike[]) {
  const index = redirectIndex(redirects);
  const cache = new Map<ContentType, { byId: Map<string, string>; slugs: Set<string> }>();
  const of = (t: ContentType) => {
    let c = cache.get(t);
    if (!c) { const rows = rowsOf(t); c = { byId: new Map(rows.map((r) => [r.item_id.toLowerCase(), r.slug])), slugs: new Set(rows.map((r) => r.slug)) }; cache.set(t, c); }
    return c;
  };
  const one = (target: ContentType, slug: string, id: string | undefined): string | undefined => {
    const t = of(target);
    // Bound: the id decides. If that record is not public the link shows nothing; it never falls back to whoever holds the slug now.
    if (id) return t.byId.get(id);
    if (t.slugs.has(slug)) return slug;
    const f = followRedirect(index, target, slug);
    return f.kind === "ok" && t.slugs.has(f.slug) ? f.slug : undefined;
  };
  return {
    list(data: Data, key: string, target: ContentType): string[] {
      const ids = refIdsOf(data)[key] ?? {};
      const out: string[] = [];
      for (const slug of storedSlugs(data, key)) { const hit = one(target, slug, ids[slug]); if (hit && !out.includes(hit)) out.push(hit); }
      return out;
    },
    one(data: Data, key: string, target: ContentType): string | undefined {
      const slug = storedSlugs(data, key)[0];
      return slug ? one(target, slug, refIdsOf(data)[key]?.[slug]) : undefined;
    },
  };
}

// ------------------------------------------------------------------------------------------------- editing: bind and show
export interface TargetLite { id: string; type: ContentType; slug: string }
/**
 * For the editor: show each bound link under its target's CURRENT slug (a renamed target keeps its link and the picker shows it selected).
 * Only the working copy in the browser changes; it is stored when the editor saves.
 */
export function showCurrentSlugs(type: ContentType, data: Data, byId: ReadonlyMap<string, TargetLite>): Data {
  const ids = refIdsOf(data);
  let next = data, changed = false;
  for (const f of refFieldsOf(type)) {
    const map = ids[f.key];
    if (!map) continue;
    const slugs = storedSlugs(data, f.key);
    const shown: string[] = [];
    const newMap: Record<string, string> = {};
    for (const slug of slugs) {
      const t = map[slug] ? byId.get(map[slug]) : undefined;
      const s = t && t.type === f.target ? t.slug : slug;
      if (s !== slug) changed = true;
      if (!shown.includes(s)) shown.push(s);
      if (map[slug]) newMap[s] = map[slug];
    }
    if (changed) { next = { ...next, [f.key]: f.multi ? shown : shown[0] }; ids[f.key] = newMap; }
  }
  return changed ? withIds(next, ids) : data;
}
// ---------------------------------------------------------------------------------------------- who has held a slug (evidence)
/**
 * What is known about the past of link slugs. `owners` maps `${type}/${slug}` to every record id known to have held that slug
 * (a deleted record appears as an id that no longer exists, or as `deleted:<n>` when only the deletion was recorded).
 * `complete` is false when that history could not be read: then nothing may be assumed about a slug.
 */
export interface SlugEvidence { owners: ReadonlyMap<string, ReadonlySet<string>>; redirects: ReadonlyMap<string, string[]>; complete: boolean }
export function slugEvidence(history: readonly { item_id: string; type: string; slug: string }[], redirects: readonly RedirectLike[], complete: boolean): SlugEvidence {
  const owners = new Map<string, Set<string>>();
  for (const h of history) { const k = `${h.type}/${h.slug}`; const set = owners.get(k) ?? new Set<string>(); set.add(h.item_id.toLowerCase()); owners.set(k, set); }
  return { owners, redirects: redirectIndex(redirects), complete };
}
/**
 * May a link that is stored as slug text only be taken to mean the record that holds the slug today?
 * "clear": nothing else has ever held it and its address was never redirected. "reused": another record (possibly deleted since)
 * held it, or its old address redirects somewhere, so the text alone cannot say which record was meant. "unknown": history unread.
 */
export function slugStanding(ev: SlugEvidence | undefined, target: ContentType, slug: string, holderId: string): "clear" | "reused" | "unknown" {
  if (!ev || !ev.complete) return "unknown";
  const holder = holderId.toLowerCase();
  for (const id of ev.owners.get(`${target}/${slug}`) ?? []) if (id !== holder) return "reused";
  if (followRedirect(ev.redirects, target, slug).kind !== "none") return "reused";
  return "clear";
}

/**
 * On save. The identity of a link is never taken from whoever holds its slug today unless that is certain:
 *  - a link that was already stored keeps the identity it had, even when that record can no longer be found (deleted): it stays
 *    tied to it until an editor removes the link or chooses another record;
 *  - a link the editor chose in this session arrives with the id of the record that was picked (`data.ref_ids`) and keeps it;
 *  - a link with no identity (old data, imports) is tied to the current holder of its slug only when `standing` says the slug has
 *    never belonged to anything else. Otherwise it stays as text and Content Health asks a person to decide.
 * `prev` is the working copy as stored before this save; `standing` defaults to "unknown" (bind nothing that was not chosen).
 */
export function bindRefIds(type: ContentType, data: Data, known: readonly TargetLite[], prev?: Data | null, ev?: SlugEvidence): Data {
  const byId = new Map(known.map((t) => [t.id.toLowerCase(), t]));
  const bySlug = new Map(known.map((t) => [`${t.type}/${t.slug}`, t]));
  const have = refIdsOf(data), before = refIdsOf(prev);
  const out: RefIds = {};
  for (const f of refFieldsOf(type)) {
    const was = new Set(storedSlugs(prev, f.key));
    for (const slug of storedSlugs(data, f.key)) {
      const supplied = have[f.key]?.[slug];
      const chosen = supplied ? byId.get(supplied) : undefined;
      const prevId = was.has(slug) ? before[f.key]?.[slug] : undefined;
      let keep: string | undefined;
      if (prevId) {
        // Stored identity wins. It changes only when the editor picked a real record of the right type that holds this slug now.
        keep = supplied && supplied !== prevId && chosen?.type === f.target && chosen.slug === slug ? supplied : prevId;
      } else if (supplied) {
        // Chosen in the editor, or carried by a restored version: keep it as sent (an id that matches nothing shows nothing publicly).
        keep = supplied;
      } else {
        const holder = bySlug.get(`${f.target}/${slug}`);
        if (holder && slugStanding(ev, f.target, slug, holder.id) === "clear") keep = holder.id.toLowerCase();
      }
      if (keep) (out[f.key] ??= {})[slug] = keep;
    }
  }
  return withIds(data, out);
}
/**
 * In the editor (browser): after a link field changes, keep the identities of the links that stayed, drop those of removed links and
 * give each newly chosen link the id of the record that was picked. `options` are the records the picker offered.
 */
export function pickRefIds(data: Data, key: string, before: unknown, after: unknown, options: readonly { id?: string; slug: string }[]): Data {
  const list = (v: unknown) => storedSlugs({ v } as Data, "v");
  const was = new Set(list(before));
  const ids = refIdsOf(data);
  const old = ids[key] ?? {}, map: Record<string, string> = {};
  for (const slug of list(after)) {
    if (was.has(slug)) { if (old[slug]) map[slug] = old[slug]; continue; }
    const id = options.find((o) => o.slug === slug)?.id;
    if (id && UUID_RE.test(id)) map[slug] = id.toLowerCase();
  }
  ids[key] = map;
  return withIds(data, ids);
}
/** What saveDraft has to look up to bind: the slugs per target type and the ids already supplied. */
export function bindLookups(type: ContentType, data: Data): { slugs: string[]; ids: string[] } {
  const have = refIdsOf(data);
  const slugs = new Set<string>(), ids = new Set<string>();
  for (const f of refFieldsOf(type)) for (const slug of storedSlugs(data, f.key)) { slugs.add(slug); const id = have[f.key]?.[slug]; if (id) ids.add(id); }
  return { slugs: [...slugs], ids: [...ids] };
}

// ------------------------------------------------------------------------------------------------------------------ audit
export type RefClass = "valid" | "redirect" | "outdated" | "unpublished" | "archived" | "missing" | "ambiguous" | "unverified";
export const REF_CLASS_LABEL: Record<RefClass, string> = {
  valid: "Valid", redirect: "Valid through a redirect", outdated: "Outdated, verified replacement", unpublished: "Target not published",
  archived: "Target archived", missing: "Missing", ambiguous: "Ambiguous", unverified: "Unable to verify",
};
export interface AuditItem { id: string; type: ContentType; slug: string; title: string; status: "draft" | "published" | "archived"; version: number; draft: Data; live: Data | null; liveSlug: string | null }
export interface AuditTarget { id: string; type: ContentType; slug: string; title: string; status: "draft" | "published" | "archived" }
export interface RefFinding {
  /** Stable key: source id, field, stored text. */
  key: string;
  source: { id: string; type: ContentType; slug: string; title: string; status: AuditItem["status"]; version: number };
  field: string; fieldLabel: string; targetType: ContentType; multi: boolean;
  stored: string; boundId?: string;
  /** Which copy holds this link. */
  scope: "draft" | "live" | "both";
  cls: RefClass;
  /** The record the link stands for, when that is certain. */
  target?: AuditTarget;
  /** A replacement supported by strong evidence. Offered for review; never applied without a person accepting it. */
  proposal?: { target: AuditTarget; basis: "identity" | "redirect" | "history" };
  /** Plain-language facts the classification rests on. */
  evidence: string[];
  /** Candidates when the link is ambiguous. */
  candidates: AuditTarget[];
  /** Lookalikes by title words only. Information for a person choosing manually; never a proposal. */
  hints: { target: AuditTarget; why: string }[];
  /** true when the public site is showing nothing (or could show the wrong thing) for this link right now. */
  visitorsAffected: boolean;
}
export interface AuditInput {
  items: readonly AuditItem[];
  redirects: readonly RedirectLike[];
  slugHistory: readonly { item_id: string; type: ContentType; slug: string }[];
  /** Types the public site serves from the CMS. Links to any other type are judged against `starterSlugs`. */
  initialised: readonly ContentType[];
  starterSlugs?: Partial<Record<ContentType, readonly string[]>>;
  /** false when a source could not be read in full: everything that depends on it is reported "unverified". */
  complete: { items: boolean; redirects: boolean; history: boolean };
}

const STOP = new Set(["the", "and", "for", "with", "of", "at", "in", "a", "an", "by", "to", "expo", "event", "project", "experience"]);
const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length > 2 && !STOP.has(w)));
function hintsFor(stored: string, pool: readonly AuditTarget[]): RefFinding["hints"] {
  const want = tokens(stored);
  if (!want.size) return [];
  return pool.map((t) => {
    const have = new Set([...tokens(t.slug), ...tokens(t.title)]);
    const shared = [...want].filter((w) => have.has(w));
    return { t, shared, score: shared.length / want.size };
  }).filter((x) => x.shared.length >= 2 || x.shared.some((w) => w.length >= 5 && !/^\d+$/.test(w)))
    .sort((a, b) => b.score - a.score || a.t.title.localeCompare(b.t.title)).slice(0, 4)
    .map((x) => ({ target: x.t, why: `Shares the word${x.shared.length === 1 ? "" : "s"} ${x.shared.map((w) => `"${w}"`).join(", ")}. Similar wording is not proof of a relationship.` }));
}

/** Classify every stored link of every record, in both its working copy and its live copy. One pass, no I/O. */
export function auditRefs(input: AuditInput): RefFinding[] {
  const lite = (i: AuditItem): AuditTarget => ({ id: i.id.toLowerCase(), type: i.type, slug: i.slug, title: i.title, status: i.status });
  const byId = new Map(input.items.map((i) => [i.id.toLowerCase(), i]));
  const bySlug = new Map(input.items.map((i) => [`${i.type}/${i.slug}`, i]));
  const byType = new Map<ContentType, AuditTarget[]>();
  for (const i of input.items) { const l = byType.get(i.type) ?? []; l.push(lite(i)); byType.set(i.type, l); }
  const index = redirectIndex(input.redirects);
  const history = new Map<string, Set<string>>();
  for (const h of input.slugHistory) { const k = `${h.type}/${h.slug}`; const s = history.get(k) ?? new Set(); s.add(h.item_id.toLowerCase()); history.set(k, s); }
  const cms = new Set(input.initialised);
  /** Is this record on the public site now (published, and its type served from the CMS)? */
  const isPublic = (t: AuditItem) => t.status === "published" && t.live !== null && cms.has(t.type);

  const classify = (src: AuditItem, f: RefField, stored: string, boundId: string | undefined, scope: "draft" | "live"): Omit<RefFinding, "key" | "source" | "field" | "fieldLabel" | "targetType" | "multi" | "stored" | "boundId" | "scope"> => {
    const base = { evidence: [] as string[], candidates: [] as AuditTarget[], hints: [] as RefFinding["hints"] };
    const liveCopy = scope === "live";
    if (!input.complete.items) return { ...base, cls: "unverified", evidence: ["The content records could not be read in full, so this link was not checked."], visitorsAffected: false };
    const settle = (t: AuditItem, how: string): typeof base & { cls: RefClass; target: AuditTarget; visitorsAffected: boolean } => {
      const target = lite(t);
      if (t.status === "archived") return { ...base, cls: "archived", target, evidence: [how, `"${t.title}" is archived.`], visitorsAffected: liveCopy };
      if (!isPublic(t)) return { ...base, cls: "unpublished", target, evidence: [how, cms.has(t.type) ? `"${t.title}" has no published version, so it is hidden on the public site.` : `${TYPE_DEFS[t.type].plural} are not served from the CMS yet.`], visitorsAffected: false };
      return { ...base, cls: "valid", target, evidence: [how], visitorsAffected: false };
    };

    // 1. A stable id is stored: identity decides.
    if (boundId) {
      const t = byId.get(boundId);
      if (!t || t.type !== f.target) return { ...base, cls: "missing", evidence: ["This link was tied to a specific record, and that record has been deleted."], hints: hintsFor(stored, byType.get(f.target) ?? []), visitorsAffected: liveCopy };
      const r = settle(t, "Tied to this record by its stable identity.");
      if (r.cls === "valid" && t.slug !== stored) return { ...r, cls: "outdated", proposal: { target: lite(t), basis: "identity" }, evidence: [...r.evidence, `The record was renamed: the stored text "${stored}" is its old slug, "${t.slug}" is the current one. The public site already follows the record, so only the stored text is out of date.`] };
      return r;
    }

    // 2. Legacy link (slug text only). A target type the site still serves from built-in content is judged against that list.
    if (!cms.has(f.target) && !(byType.get(f.target)?.length)) {
      const starter = input.starterSlugs?.[f.target];
      if (!starter) return { ...base, cls: "unverified", evidence: [`${TYPE_DEFS[f.target].plural} are still built-in content and their list was not available to check against.`], visitorsAffected: false };
      return starter.includes(stored) ? { ...base, cls: "valid", evidence: [`Matches the built-in ${TYPE_DEFS[f.target].label.toLowerCase()} "${stored}".`], visitorsAffected: false }
        : { ...base, cls: "missing", evidence: [`No built-in ${TYPE_DEFS[f.target].label.toLowerCase()} has the slug "${stored}".`], visitorsAffected: liveCopy };
    }
    const owner = bySlug.get(`${f.target}/${stored}`);
    const pastIds = [...(history.get(`${f.target}/${stored}`) ?? [])].filter((id) => id !== owner?.id.toLowerCase());
    const past = pastIds.map((id) => byId.get(id)).filter((x): x is AuditItem => !!x && x.type === f.target);
    /** Past holders of this slug that no longer exist (deleted records). */
    const gone = pastIds.filter((id) => !byId.has(id)).length;
    const follow = followRedirect(index, f.target, stored);
    if (owner) {
      // Slug reuse: the slug belongs to one record now but used to belong to another. Without an id nobody can say which was meant.
      const viaRedirect = follow.kind === "ok" ? bySlug.get(`${f.target}/${follow.slug}`) : undefined;
      const others = [...past, ...(viaRedirect && viaRedirect.id !== owner.id && !past.includes(viaRedirect) ? [viaRedirect] : [])];
      if (others.length || gone) {
        const who = [...others.map((o) => `"${o.title}"`), ...(gone ? [gone === 1 ? "a record that has since been deleted" : `${gone} records that have since been deleted`] : [])].join(" and ");
        return { ...base, cls: "ambiguous", candidates: [lite(owner), ...others.map(lite)], evidence: [`The slug "${stored}" belongs to "${owner.title}" now, but it used to belong to ${who}. This link has no stable identity, so it is not certain which record was meant.`, ...(liveCopy && isPublic(owner) ? [`Until someone decides, the public site shows "${owner.title}" for this link.`] : [])], visitorsAffected: liveCopy && isPublic(owner) };
      }
      if (follow.kind !== "none") return { ...base, cls: "ambiguous", candidates: [lite(owner)], evidence: [`The slug "${stored}" belongs to "${owner.title}" now, but a redirect also starts at ${PATH_PREFIX[f.target]}${stored}, which means that address used to be something else. This link has no stable identity, so it is not certain which record was meant.`], visitorsAffected: liveCopy && isPublic(owner) };
      if (!input.complete.history) return { ...settle(owner, `Matches the current slug of "${owner.title}".`), cls: "unverified", evidence: [`Matches the current slug of "${owner.title}", but the version history could not be read, so it is not confirmed that this slug never belonged to another record.`], visitorsAffected: false };
      return settle(owner, `Matches the current slug of "${owner.title}".`);
    }
    if (follow.kind === "ok") {
      const t = bySlug.get(`${f.target}/${follow.slug}`);
      if (t) {
        const r = settle(t, `An enabled redirect leads from ${PATH_PREFIX[f.target]}${stored} to ${PATH_PREFIX[f.target]}${follow.slug}${follow.hops > 1 ? ` (through ${follow.hops} redirects)` : ""}.`);
        return r.cls === "valid" ? { ...r, cls: "redirect", proposal: { target: lite(t), basis: "redirect" } } : { ...r, proposal: { target: lite(t), basis: "redirect" } };
      }
      base.evidence.push(`A redirect leads to ${PATH_PREFIX[f.target]}${follow.slug}, but no record has that slug.`);
    } else if (follow.kind === "loop") base.evidence.push(`The redirects from ${PATH_PREFIX[f.target]}${stored} form a loop, so they prove nothing.`);
    else if (follow.kind === "conflict") base.evidence.push(`More than one redirect starts at ${PATH_PREFIX[f.target]}${stored}, so they prove nothing.`);
    else if (follow.kind === "outside") base.evidence.push(`The redirect from ${PATH_PREFIX[f.target]}${stored} leads to ${follow.target}, which is not a ${TYPE_DEFS[f.target].label.toLowerCase()}.`);
    if (!input.complete.redirects) base.evidence.push("The redirect list could not be read in full.");
    if (gone && past.length) return { ...base, cls: "ambiguous", candidates: past.map(lite), evidence: [...base.evidence, `Version history shows the slug "${stored}" belonged to ${past.map((o) => `"${o.title}"`).join(", ")} and also to a record that has since been deleted.`], visitorsAffected: liveCopy };
    if (gone) return { ...base, cls: "missing", evidence: [...base.evidence, `The slug "${stored}" belonged to a record that has since been deleted. No current ${TYPE_DEFS[f.target].label.toLowerCase()} is known to replace it.`], hints: hintsFor(stored, (byType.get(f.target) ?? []).filter((t) => t.status !== "archived")), visitorsAffected: liveCopy };
    if (past.length === 1) {
      const t = past[0];
      const how = `Version history shows the slug "${stored}" belonged to "${t.title}" (and to no other ${TYPE_DEFS[f.target].label.toLowerCase()}) before it was renamed to "${t.slug}".`;
      if (t.status === "archived") return { ...base, cls: "archived", target: lite(t), evidence: [...base.evidence, how, `"${t.title}" is archived.`], visitorsAffected: liveCopy };
      return { ...base, cls: "outdated", proposal: { target: lite(t), basis: "history" }, evidence: [...base.evidence, how, "No redirect covers the old slug, so the public site shows nothing for this link until it is corrected."], visitorsAffected: liveCopy };
    }
    if (past.length > 1) return { ...base, cls: "ambiguous", candidates: past.map(lite), evidence: [...base.evidence, `Version history shows the slug "${stored}" belonged to more than one record: ${past.map((o) => `"${o.title}"`).join(", ")}.`], visitorsAffected: liveCopy };
    if (!input.complete.redirects || !input.complete.history) return { ...base, cls: "unverified", evidence: [...base.evidence, `No ${TYPE_DEFS[f.target].label.toLowerCase()} has the slug "${stored}" now, and the ${!input.complete.history ? "version history" : "redirect list"} could not be read in full to look for a renamed record.`], hints: hintsFor(stored, byType.get(f.target) ?? []), visitorsAffected: liveCopy };
    return { ...base, cls: "missing", evidence: [...base.evidence, `No ${TYPE_DEFS[f.target].label.toLowerCase()} has the slug "${stored}", no redirect leads from it and version history does not show a record that used it.`], hints: hintsFor(stored, (byType.get(f.target) ?? []).filter((t) => t.status !== "archived")), visitorsAffected: liveCopy };
  };

  const out: RefFinding[] = [];
  for (const src of input.items) {
    if (src.status === "archived") continue;
    const srcLive = src.status === "published" && src.live !== null && cms.has(src.type) ? src.live : null;
    for (const f of refFieldsOf(src.type)) {
      const seen = new Map<string, RefFinding>();
      const copies: ["draft" | "live", Data][] = [["draft", src.draft], ...(srcLive ? [["live", srcLive] as ["live", Data]] : [])];
      for (const [scope, data] of copies) {
        const ids = refIdsOf(data)[f.key] ?? {};
        for (const stored of storedSlugs(data, f.key)) {
          const boundId = ids[stored];
          const k = `${stored}|${boundId ?? ""}`;
          const prev = seen.get(k);
          const c = classify(src, f, stored, boundId, scope);
          if (prev) { prev.scope = "both"; prev.visitorsAffected = prev.visitorsAffected || c.visitorsAffected; continue; }
          const finding: RefFinding = { key: `${src.id}:${f.key}:${stored}`, source: { id: src.id, type: src.type, slug: src.slug, title: src.title, status: src.status, version: src.version }, field: f.key, fieldLabel: f.label, targetType: f.target, multi: f.multi, stored, boundId, scope, ...c };
          if (scope === "live" && seen.size && [...seen.values()].some((p) => p.stored === stored)) finding.key += ":live";
          seen.set(k, finding);
          out.push(finding);
        }
      }
    }
  }
  return out;
}

// ----------------------------------------------------------------------------------------------------------------- repair
/**
 * What a reviewer saw when they decided on a finding: the classification, the proposed record and the candidates. A dismissed
 * proposal stays dismissed only while this is unchanged; when the evidence changes it comes back for another look.
 */
export const findingSignature = (f: Pick<RefFinding, "cls" | "proposal" | "candidates" | "boundId">): string =>
  [f.cls, f.proposal?.target.id ?? "", f.proposal?.basis ?? "", f.candidates.map((c) => c.id).sort().join(","), f.boundId ?? ""].join("|");
export interface RepairDecisionRow { id: number; action: string; detail: { key?: string; sig?: string } | null }
/** Latest decision per finding from the audit rows (newest first or not: the highest id wins). key -> signature it was dismissed with. */
export function dismissedMap(rows: readonly RepairDecisionRow[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of [...rows].sort((a, b) => a.id - b.id)) {
    const key = r.detail?.key;
    if (!key) continue;
    if (r.action === "content.repair_dismiss") out.set(key, r.detail?.sig ?? ""); else if (r.action === "content.repair_reconsider") out.delete(key);
  }
  return out;
}

export type RepairChoice = { field: string; stored: string } & ({ action: "replace"; target: { id: string; slug: string } } | { action: "remove" });
/**
 * Apply reviewed corrections to one record's working copy. Order is kept, unrelated fields and links are untouched, and a replacement
 * that is already in the list is not duplicated. Returns the same object when nothing changed.
 */
export function applyRepairs(type: ContentType, data: Data, choices: readonly RepairChoice[]): { data: Data; applied: RepairChoice[]; skipped: { choice: RepairChoice; reason: string }[] } {
  let next = data;
  const ids = refIdsOf(data);
  const applied: RepairChoice[] = [], skipped: { choice: RepairChoice; reason: string }[] = [];
  for (const c of choices) {
    const f = refFieldsOf(type).find((x) => x.key === c.field);
    const list = storedSlugs(next, c.field);
    if (!f) { skipped.push({ choice: c, reason: "That field does not hold links." }); continue; }
    if (!list.includes(c.stored)) { skipped.push({ choice: c, reason: `"${c.stored}" is no longer stored in ${f.label}; the record was edited since the review.` }); continue; }
    const map = { ...(ids[c.field] ?? {}) };
    delete map[c.stored];
    let after: string[];
    if (c.action === "remove") after = list.filter((s) => s !== c.stored);
    else {
      if (!SLUG.test(c.target.slug) || !UUID_RE.test(c.target.id)) { skipped.push({ choice: c, reason: "The replacement is not a valid record." }); continue; }
      after = [];
      for (const s of list) { const v = s === c.stored ? c.target.slug : s; if (!after.includes(v)) after.push(v); }
      map[c.target.slug] = c.target.id.toLowerCase();
    }
    ids[c.field] = map;
    next = { ...next };
    if (f.multi) { if (after.length) next[c.field] = after; else delete next[c.field]; }
    else if (after[0]) next[c.field] = after[0]; else delete next[c.field];
    applied.push(c);
  }
  return { data: applied.length ? withIds(next, ids) : data, applied, skipped };
}

// ------------------------------------------------------------------------------------------------------- publish safeguard
export interface RefProblem { field: string; label: string; stored: string; why: "missing" | "reused" }
/**
 * Links this publish would put live that are new or CHANGED and cannot be trusted:
 *  - "missing": no record of the target type has that id (bound), or that slug / a redirect from it (unbound);
 *  - "reused": an unbound link whose slug has belonged to another record, so the text alone does not say which was meant.
 * A link is exempt only when the live version holds the SAME link: same stored text and the same identity (or both none). The same
 * text tied to a different record is a different link and is judged. Existing unchanged problems stay (Content Health reports them
 * with a repair path) and never block unrelated edits. An unpublished or archived target is allowed: it is simply hidden.
 */
export function newInvalidRefs(type: ContentType, draft: Data, live: Data | null, known: readonly TargetLite[], redirects: readonly RedirectLike[], unmanaged: ReadonlySet<ContentType> = new Set(), ev?: SlugEvidence): RefProblem[] {
  const byId = new Map(known.map((t) => [t.id.toLowerCase(), t]));
  const bySlug = new Map(known.map((t) => [`${t.type}/${t.slug}`, t]));
  const index = redirectIndex(redirects);
  const ids = refIdsOf(draft), liveIds = refIdsOf(live);
  const out: RefProblem[] = [];
  for (const f of refFieldsOf(type)) {
    if (unmanaged.has(f.target)) continue;
    const already = new Set(storedSlugs(live, f.key));
    for (const stored of storedSlugs(draft, f.key)) {
      const id = ids[f.key]?.[stored];
      if (already.has(stored) && (liveIds[f.key]?.[stored] ?? "") === (id ?? "")) continue;
      if (id) { if (byId.get(id)?.type !== f.target) out.push({ field: f.key, label: f.label, stored, why: "missing" }); continue; }
      const holder = bySlug.get(`${f.target}/${stored}`);
      if (holder) { if (ev && slugStanding(ev, f.target, stored, holder.id) === "reused") out.push({ field: f.key, label: f.label, stored, why: "reused" }); continue; }
      const fo = followRedirect(index, f.target, stored);
      if (fo.kind === "ok" && bySlug.has(`${f.target}/${fo.slug}`)) continue;
      out.push({ field: f.key, label: f.label, stored, why: "missing" });
    }
  }
  return out;
}
