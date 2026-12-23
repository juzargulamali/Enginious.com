// Enquiry validation. Self-contained (no path aliases) so it can run under `node --test`.

export const REGION_VALUES = ["uae", "ksa", "europe"] as const;
export const PROJECT_TYPE_VALUES = ["event", "permanent", "other"] as const;
/** The offer a Solutions button carries to Contact (?offer=). Strict allowlist onto the stored project types; anything else is ignored and never stored or echoed. */
export const OFFER_TO_PROJECT_TYPE: Record<string, (typeof PROJECT_TYPE_VALUES)[number]> = { event: "event", centre: "permanent", permanent: "permanent" };
export const projectTypeForOffer = (v: string | null): (typeof PROJECT_TYPE_VALUES)[number] | null => (v !== null && Object.prototype.hasOwnProperty.call(OFFER_TO_PROJECT_TYPE, v) ? OFFER_TO_PROJECT_TYPE[v] : null);
export const BUDGET_VALUES = ["under-50k", "50-150k", "150-500k", "over-500k", "unsure"] as const;

export interface EnquiryInput {
  submissionId: string;
  region: (typeof REGION_VALUES)[number];
  name: string;
  email: string;
  message: string;
  company: string | null;
  country: string | null;
  projectType: (typeof PROJECT_TYPE_VALUES)[number] | null;
  eventDate: string | null;
  budget: (typeof BUDGET_VALUES)[number] | null;
  technologies: string[];
  /** Slug of the case study the visitor started from ("Start a similar project"). Shape-checked here; the route checks it is published. */
  referenceProject: string | null;
  /** Stable id of that case study (new links carry it). When present it alone decides which project is meant. */
  referenceProjectId: string | null;
  /** Project-brief answers (configurator and Experience Finder). Keys only: the server adds the labels. Null for a plain enquiry. */
  brief: BriefKeys | null;
}

export const SPACE_SIZES = ["small", "medium", "large", "custom", "unsure"] as const;
export type SpaceSize = (typeof SPACE_SIZES)[number];
export const SPACE_LABEL: Record<SpaceSize, string> = { small: "Small", medium: "Medium", large: "Large", custom: "Custom dimensions", unsure: "Not sure yet" };
export interface BriefSpace { size?: SpaceSize; width?: number; depth?: number; height?: number }
/** What the visitor's browser sends: option keys and plain values. */
export interface BriefKeys { event?: string; objectives?: string[]; preferences?: string[]; space?: BriefSpace; city?: string; venue?: string; dateTo?: string; installNote?: string; attendance?: number; finder?: boolean }
export interface BriefChoice { key: string; label: string }
/** What is stored (enquiries.brief): the same answers with the label each option had when the enquiry was sent. Visitor-provided, not verified. */
export interface BriefAnswers { v: 1; event?: BriefChoice; objectives?: BriefChoice[]; preferences?: BriefChoice[]; space?: BriefSpace; city?: string; venue?: string; dateTo?: string; installNote?: string; attendance?: number; finder?: boolean }

export type FieldErrors = Partial<Record<keyof EnquiryInput | "form", string>>;
export type ParseResult =
  | { ok: true; value: EnquiryInput; honeypot: false }
  | { ok: true; honeypot: true }
  | { ok: false; errors: FieldErrors };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const SLUG = /^[a-z0-9-]{1,60}$/;
/** The most technologies one enquiry may carry (own selection plus reference-project suggestions). Over the limit is an error the visitor sees, never a cut. */
export const MAX_ENQUIRY_TECH = 40;
/** The `technologies` column holds at most this many (database check); the rest of a longer list travels in `source_path` (see referencePath). */
export const TECH_COLUMN_MAX = 12;

const KEY = /^[a-z0-9-]{1,40}$/;
const str = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\u0000/g, "").trim();
  return t.length === 0 ? null : t.slice(0, max + 1);
};

const oneOf = <T extends readonly string[]>(list: T, v: unknown): T[number] | null =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T[number]) : null;

export function parseEnquiry(raw: unknown): ParseResult {
  if (typeof raw !== "object" || raw === null) return { ok: false, errors: { form: "Invalid request." } };
  const b = raw as Record<string, unknown>;

  // Honeypot: real visitors never fill this hidden field.
  if (typeof b.website === "string" && b.website.trim() !== "") return { ok: true, honeypot: true };

  const errors: FieldErrors = {};

  const submissionId = typeof b.submissionId === "string" && UUID.test(b.submissionId) ? b.submissionId : null;
  if (!submissionId) errors.submissionId = "Missing submission id. Please reload the page.";

  const region = oneOf(REGION_VALUES, b.region);
  if (!region) errors.region = "Please choose a team.";

  const name = str(b.name, 120);
  if (!name) errors.name = "Please enter your name.";
  else if (name.length > 120) errors.name = "Name is too long.";

  const email = str(b.email, 254);
  if (!email) errors.email = "Please enter your work email.";
  else if (email.length > 254 || !EMAIL.test(email)) errors.email = "Please enter a valid email address.";

  const message = str(b.message, 5000);
  if (!message) errors.message = "Please tell us about your project.";
  else if (message.length < 10) errors.message = "Please add a little more detail (at least 10 characters).";
  else if (message.length > 5000) errors.message = "Message is too long (max 5000 characters).";

  const company = str(b.company, 160);
  if (company && company.length > 160) errors.company = "Company name is too long.";
  const country = str(b.country, 80);
  if (country && country.length > 80) errors.country = "Country is too long.";

  const projectType = b.projectType ? oneOf(PROJECT_TYPE_VALUES, b.projectType) : null;
  if (b.projectType && !projectType) errors.projectType = "Please choose a project type.";

  const budget = b.budget ? oneOf(BUDGET_VALUES, b.budget) : null;
  if (b.budget && !budget) errors.budget = "Please choose a budget range.";

  let eventDate: string | null = null;
  if (b.eventDate) {
    const d = str(b.eventDate, 10);
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) errors.eventDate = "Please use a valid date.";
    else eventDate = d;
  }

  let technologies: string[] = [];
  if (b.technologies !== undefined) {
    if (!Array.isArray(b.technologies) || !b.technologies.every((t) => typeof t === "string" && SLUG.test(t)))
      errors.technologies = "Invalid technology selection.";
    else if (new Set(b.technologies as string[]).size > MAX_ENQUIRY_TECH)
      errors.technologies = `An enquiry can list up to ${MAX_ENQUIRY_TECH} technologies. Please deselect ${new Set(b.technologies as string[]).size - MAX_ENQUIRY_TECH} and describe the rest in your message.`;
    else technologies = [...new Set(b.technologies as string[])];
  }

  let referenceProject: string | null = null;
  if (b.referenceProject !== undefined && b.referenceProject !== null && b.referenceProject !== "") {
    if (typeof b.referenceProject !== "string" || !SLUG.test(b.referenceProject)) errors.referenceProject = "Invalid reference project.";
    else referenceProject = b.referenceProject;
  }

  let referenceProjectId: string | null = null;
  if (b.referenceProjectId !== undefined && b.referenceProjectId !== null && b.referenceProjectId !== "") {
    if (typeof b.referenceProjectId !== "string" || !UUID.test(b.referenceProjectId)) errors.referenceProject = "Invalid reference project.";
    else referenceProjectId = b.referenceProjectId.toLowerCase();
  }

  const pb = parseBrief(b.brief);
  if (!pb.ok) errors.brief = pb.error;

  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    honeypot: false,
    value: {
      submissionId: submissionId!,
      region: region!,
      name: name!,
      email: email!,
      message: message!,
      company,
      country,
      projectType,
      eventDate,
      budget,
      technologies,
      referenceProject,
      referenceProjectId,
      brief: pb.ok ? pb.value : null,
    },
  };
}

/** Shape check of the project-brief answers. Every part is optional; anything malformed is an error the visitor sees, never a silent drop. */
export function parseBrief(raw: unknown): { ok: true; value: BriefKeys | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Invalid project brief." };
  const b = raw as Record<string, unknown>;
  const out: BriefKeys = {};
  const bad = (what: string) => ({ ok: false as const, error: `Invalid project brief: ${what}.` });
  if (b.event !== undefined && b.event !== null && b.event !== "") { if (typeof b.event !== "string" || !KEY.test(b.event)) return bad("project kind"); out.event = b.event; }
  for (const k of ["objectives", "preferences"] as const) {
    const v = b[k];
    if (v === undefined || v === null) continue;
    if (!Array.isArray(v) || v.length > 12 || !v.every((x) => typeof x === "string" && KEY.test(x))) return bad(k);
    const list = [...new Set(v as string[])];
    if (list.length) out[k] = list;
  }
  if (b.space !== undefined && b.space !== null) {
    if (typeof b.space !== "object" || Array.isArray(b.space)) return bad("space");
    const sp = b.space as Record<string, unknown>, space: BriefSpace = {};
    if (sp.size !== undefined && sp.size !== null && sp.size !== "") { const z = oneOf(SPACE_SIZES, sp.size); if (!z) return bad("space"); space.size = z; }
    for (const d of ["width", "depth", "height"] as const) {
      const n = sp[d];
      if (n === undefined || n === null || n === "") continue;
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0.1 || n > 1000) return { ok: false, error: `Please enter the ${d} in metres, between 0.1 and 1000.` };
      space[d] = Math.round(n * 100) / 100;
    }
    if (Object.keys(space).length) out.space = space;
  }
  for (const [k, max] of [["city", 80], ["venue", 160], ["installNote", 300]] as const) {
    const v = b[k];
    if (v === undefined || v === null || v === "") continue;
    const t = str(v, max);
    if (typeof v !== "string") return bad(k);
    if (t && t.length > max) return { ok: false, error: `${k === "installNote" ? "The installation period note" : k === "venue" ? "Venue" : "City"} is too long (maximum ${max} characters).` };
    if (t) out[k] = t;
  }
  if (b.dateTo) { const d = str(b.dateTo, 10); if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) return { ok: false, error: "Please use a valid end date." }; out.dateTo = d; }
  if (b.attendance !== undefined && b.attendance !== null && b.attendance !== "") {
    if (typeof b.attendance !== "number" || !Number.isInteger(b.attendance) || b.attendance < 1 || b.attendance > 10_000_000) return { ok: false, error: "Please enter the expected attendance as a whole number." };
    out.attendance = b.attendance;
  }
  if (b.finder === true) out.finder = true;
  return { ok: true, value: Object.keys(out).length ? out : null };
}
/** Adds the label each chosen option carries (from the published Finder configuration, read by the server). An unknown key keeps its key as the label. */
export function labelBrief(keys: BriefKeys | null, labelOf: (question: "event" | "objectives" | "preferences", key: string) => string | undefined): BriefAnswers | null {
  if (!keys) return null;
  const pick = (q: "event" | "objectives" | "preferences", k: string): BriefChoice => ({ key: k, label: (labelOf(q, k) ?? k).slice(0, 80) });
  const { event, objectives, preferences, ...rest } = keys;
  return { v: 1, ...(event ? { event: pick("event", event) } : {}), ...(objectives ? { objectives: objectives.map((k) => pick("objectives", k)) } : {}), ...(preferences ? { preferences: preferences.map((k) => pick("preferences", k)) } : {}), ...rest };
}
const metres = (n: number) => `${n} m`;
export function spaceText(sp: BriefSpace | undefined): string {
  if (!sp) return "";
  const dims = [sp.width !== undefined ? `width ${metres(sp.width)}` : "", sp.depth !== undefined ? `depth ${metres(sp.depth)}` : "", sp.height !== undefined ? `height ${metres(sp.height)}` : ""].filter(Boolean).join(", ");
  return [sp.size ? SPACE_LABEL[sp.size] : "", dims].filter(Boolean).join(": ");
}
/** The brief as label / value rows, in one fixed order. The inbox, the staff email and the earlier-schema message block all read this. */
export function briefRows(b: BriefAnswers | null | undefined): { label: string; value: string }[] {
  if (!b) return [];
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, value: string | undefined) => { if (value) rows.push({ label, value }); };
  add("Planning", b.event?.label);
  add("Objectives", b.objectives?.map((o) => o.label).join(", "));
  add("Experience preferences", b.preferences?.map((o) => o.label).join(", "));
  add("Available space", spaceText(b.space));
  add("City", b.city);
  add("Venue", b.venue);
  add("Runs until", b.dateTo);
  add("Installation period", b.installNote);
  add("Expected attendance", b.attendance !== undefined ? String(b.attendance) : undefined);
  add("Started in the Experience Finder", b.finder ? "Yes" : undefined);
  return rows;
}

// ------------------------------------------------------------------------------------------------- what is stored, and how
export type ReferenceState = "confirmed" | "not_published" | "unchecked";
export interface StoredReference { state: ReferenceState; slug?: string; id?: string; title?: string }
/** The selection after it met (or could not meet) the published catalogue. */
export interface Settled { technologies: string[]; unmatched: string[]; checked: boolean; reference: StoredReference | null }
export type CatalogueRead = { readable: true; isTechnology: (slug: string) => boolean; reference: { slug: string; title: string; id?: string } | undefined } | { readable: false };

/**
 * Three different things can be true of a submitted selection, and they are never mixed up:
 *  - the catalogue was read and the item is published: kept, confirmed;
 *  - the catalogue was read and the item is not published (removed, unpublished, mistyped): kept apart as `unmatched` / `not_published`,
 *    reported to the visitor and to staff, never shown as a confirmed technology;
 *  - the catalogue could not be read: everything is kept exactly as sent and marked unchecked.
 * Nothing is dropped without being recorded.
 */
export function settleSelection(v: Pick<EnquiryInput, "technologies" | "referenceProject" | "referenceProjectId">, cat: CatalogueRead): Settled {
  const asked = v.referenceProject || v.referenceProjectId;
  const loose = (): StoredReference => ({ state: "unchecked", ...(v.referenceProject ? { slug: v.referenceProject } : {}), ...(v.referenceProjectId ? { id: v.referenceProjectId } : {}) });
  if (!cat.readable) return { technologies: v.technologies, unmatched: [], checked: false, reference: asked ? loose() : null };
  const technologies = v.technologies.filter((s) => cat.isTechnology(s));
  const unmatched = v.technologies.filter((s) => !cat.isTechnology(s));
  const r = cat.reference;
  const reference: StoredReference | null = r ? { state: "confirmed", slug: r.slug, title: r.title.replace(/\s+/g, " ").trim().slice(0, 200), ...(r.id && UUID.test(r.id) ? { id: r.id.toLowerCase() } : {}) } : asked ? { ...loose(), state: "not_published" } : null;
  return { technologies, unmatched, checked: true, reference };
}

/** Columns of a structured row (storage_version 2, after the Phase 5 migration). source_path is the page pathname and nothing else. */
export function structuredColumns(s: Settled, brief: BriefAnswers | null, submittedPath: unknown) {
  return {
    storage_version: 2,
    technologies: s.technologies,
    technologies_unmatched: s.unmatched,
    catalogue_checked: s.checked,
    reference_project_id: s.reference?.id ?? null,
    reference_project_slug: s.reference?.slug ?? null,
    reference_project_title: s.reference?.state === "confirmed" ? s.reference.title ?? null : null,
    reference_project_state: s.reference?.state ?? null,
    brief,
    source_path: cleanSourcePath(submittedPath),
  };
}
/** The notes the earlier schema has no column for, as plain lines appended to the message so staff still receive them. */
export function legacyNotes(s: Settled, brief: BriefAnswers | null): string {
  const lines = briefRows(brief).map((r) => `${r.label}: ${r.value}`);
  if (s.unmatched.length) lines.push(`Selected but not published when sent (not confirmed): ${s.unmatched.join(", ")}`);
  if (s.reference && s.reference.state === "not_published") lines.push(`Reference project requested but not published when sent: ${s.reference.slug ?? s.reference.id}`);
  return lines.length ? `\n\n--- Project brief (entered by the visitor) ---\n${lines.join("\n")}` : "";
}
/**
 * Columns for the EARLIER schema (before the Phase 5 migration is applied): twelve in the column, the checked rest and the confirmed
 * reference project in source_path, as before. Two cases cannot be stored faithfully there and are refused instead of being stored
 * with something missing: an unchecked selection (the earlier form cannot mark it unchecked), and a message that would exceed the
 * column once the brief is appended.
 */
export function legacyColumns(s: Settled, brief: BriefAnswers | null, message: string, submittedPath: unknown):
  { ok: true; columns: { technologies: string[]; source_path: string | null; message: string } } | { ok: false; reason: "catalogue_unavailable" } | { ok: false; reason: "too_long"; over: number } {
  if (!s.checked && (s.technologies.length > 0 || s.reference)) return { ok: false, reason: "catalogue_unavailable" };
  const full = message + legacyNotes(s, brief);
  if (full.length > 5000) return { ok: false, reason: "too_long", over: full.length - 5000 };
  const ref = s.reference?.state === "confirmed" && s.reference.slug ? { slug: s.reference.slug, title: s.reference.title ?? s.reference.slug, id: s.reference.id } : undefined;
  return { ok: true, columns: { technologies: s.technologies.slice(0, TECH_COLUMN_MAX), source_path: storedSourcePath(submittedPath, ref, s.technologies.slice(TECH_COLUMN_MAX)), message: full } };
}

export interface EnquiryRowLike {
  technologies?: readonly string[] | null; source_path?: string | null; storage_version?: number | null; technologies_unmatched?: readonly string[] | null; catalogue_checked?: boolean | null;
  reference_project_id?: string | null; reference_project_slug?: string | null; reference_project_title?: string | null; reference_project_state?: string | null; brief?: unknown;
}
export interface EnquiryView {
  /** Final technology selection, in the visitor's order. Confirmed against published content unless `checked` is false. */
  technologies: string[];
  unmatched: string[];
  /** true: checked against the catalogue at submission. false: the catalogue could not be read. */
  checked: boolean;
  reference: StoredReference | null;
  brief: BriefAnswers | null;
  /** The page the enquiry was sent from (pathname only). */
  sourcePath: string | null;
  /** Stored the earlier way (before the Phase 5 migration, or by the earlier application). */
  legacy: boolean;
}
/** ONE reading of a stored enquiry for the inbox, the staff email and any later integration: structured rows by their columns, earlier rows by the form they were written in. */
export function readEnquiry(row: EnquiryRowLike): EnquiryView {
  if (row.storage_version === 2) {
    const state = (["confirmed", "not_published", "unchecked"] as const).find((x) => x === row.reference_project_state);
    const b = row.brief && typeof row.brief === "object" && !Array.isArray(row.brief) && (row.brief as { v?: unknown }).v === 1 ? (row.brief as BriefAnswers) : null;
    return {
      technologies: [...(row.technologies ?? [])], unmatched: [...(row.technologies_unmatched ?? [])], checked: row.catalogue_checked !== false,
      reference: state ? { state, ...(row.reference_project_slug ? { slug: row.reference_project_slug } : {}), ...(row.reference_project_id ? { id: row.reference_project_id } : {}), ...(row.reference_project_title ? { title: row.reference_project_title } : {}) } : null,
      brief: b, sourcePath: cleanSourcePath(row.source_path), legacy: false,
    };
  }
  const ref = parseReferencePath(row.source_path);
  return { technologies: enquiryTechnologies(row.technologies, row.source_path), unmatched: [], checked: true, reference: ref ? { state: "confirmed", ...ref } : null, brief: null, sourcePath: cleanSourcePath(row.source_path), legacy: true };
}

const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
/** Human-friendly reference, e.g. ENQ-7K2M9QXA. Uniqueness is enforced by the database. */
export function makeReference(random: (n: number) => Uint8Array): string {
  const bytes = random(8);
  let out = "";
  for (const x of bytes) out += ALPHABET[x % ALPHABET.length];
  return `ENQ-${out}`;
}

/**
 * Which published project a reference means. `id` (new links) decides alone: a project that was renamed is still found, and if that
 * project is no longer public nothing is returned, even when another project now holds the slug. A slug-only reference (older links)
 * is accepted only on reliable evidence: the slug of a published project that no redirect contradicts, or an old slug whose redirect
 * leads to a published project. `aliases` maps an old slug to the current one, or to "" when the old slug is ambiguous (reused).
 */
export function resolveReference<P extends { slug: string; id?: string }>(projects: readonly P[], aliases: Readonly<Record<string, string>>, slug: string | null | undefined, id: string | null | undefined): P | undefined {
  if (id) return UUID.test(id) ? projects.find((p) => p.id?.toLowerCase() === id.toLowerCase()) : undefined;
  if (!slug || !SLUG.test(slug)) return undefined;
  const alias = Object.prototype.hasOwnProperty.call(aliases, slug) ? aliases[slug] : undefined;
  if (alias === "") return undefined;
  return projects.find((p) => p.slug === (alias ?? slug));
}

/**
 * The reference project of an enquiry is kept in the existing `source_path` column (no schema change), as the address the visitor was on:
 * `/contact?project=<slug>&id=<stable id>&title=<title at submission>[&also=<technologies beyond the column limit>]`.
 * The SERVER builds it from the published project, so the title is never visitor-supplied text; the title is kept as the historical
 * record even if the project is later renamed or removed. `parseReferencePath` reads it back for the inbox and the staff email.
 */
export function referencePath(slug: string, title: string, extra: { id?: string; also?: readonly string[] } = {}): string {
  const q = new URLSearchParams({ project: slug });
  if (extra.id && UUID.test(extra.id)) q.set("id", extra.id.toLowerCase());
  q.set("title", title.replace(/\s+/g, " ").trim().slice(0, 100));
  if (extra.also?.length) q.set("also", extra.also.join(","));
  return `/contact?${q.toString()}`;
}
/**
 * The page an enquiry was sent from, as the visitor's browser reports it: UNTRUSTED. Only a plain internal pathname is kept; anything from
 * "?" or "#" on is discarded, so no visitor-supplied text can ever be read back as reference-project or technology metadata.
 */
export function cleanSourcePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.split(/[?#]/)[0];
  return path.length <= 200 && /^\/(?!\/)[A-Za-z0-9\-._~/]*$/.test(path) ? path : null;
}
/** The stored source_path: the clean pathname when nothing else applies, otherwise server-built metadata from validated published records. */
export function storedSourcePath(submitted: unknown, ref: { slug: string; title: string; id?: string } | undefined, also: readonly string[]): string | null {
  if (ref) return referencePath(ref.slug, ref.title, { id: ref.id, also });
  if (also.length) return overflowPath(also);
  return cleanSourcePath(submitted);
}
/** A technology list longer than the column allows, kept without a reference project: `/contact?also=a,b`. */
export function overflowPath(also: readonly string[]): string { return `/contact?also=${also.join(",")}`; }
const alsoOf = (q: URLSearchParams): string[] => (q.get("also") ?? "").split(",").filter((s) => SLUG.test(s));
export function parseReferencePath(sourcePath: string | null | undefined): { slug: string; title: string; id?: string } | null {
  if (typeof sourcePath !== "string" || !sourcePath.startsWith("/contact?")) return null;
  try {
    const q = new URLSearchParams(sourcePath.slice("/contact?".length));
    const slug = q.get("project");
    if (!slug || !SLUG.test(slug)) return null;
    const id = q.get("id");
    return { slug, title: (q.get("title") ?? "").trim() || slug, ...(id && UUID.test(id) ? { id } : {}) };
  } catch {
    return null;
  }
}
/** The visitor's complete final technology selection: the column plus anything that did not fit it. */
export function enquiryTechnologies(column: readonly string[] | null | undefined, sourcePath: string | null | undefined): string[] {
  const out = [...(column ?? [])];
  if (typeof sourcePath === "string" && sourcePath.startsWith("/contact?")) { try { for (const s of alsoOf(new URLSearchParams(sourcePath.slice("/contact?".length)))) if (!out.includes(s)) out.push(s); } catch { /* unreadable: the column stands */ } }
  return out;
}
