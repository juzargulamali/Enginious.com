// Enquiry validation. Self-contained (no path aliases) so it can run under `node --test`.

export const REGION_VALUES = ["uae", "ksa", "europe"] as const;
export const PROJECT_TYPE_VALUES = ["event", "permanent", "other"] as const;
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
}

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
    },
  };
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
