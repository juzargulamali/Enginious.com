// Shared shapes for Content Health (admin). Pure types + tiny helpers: no imports with side effects, runs under `node --test`.
import type { ContentType, Data } from "./schema.ts";

/** "Healthy" is never an issue row: it is the absence of issues in a check that could be completed. */
export type Severity = "critical" | "attention" | "recommended" | "unverified";
export type HealthGroup = "live" | "draft" | "relationships" | "missing" | "media" | "seo" | "regional";
export const SEVERITY_LABEL: Record<Severity, string> = { critical: "Critical", attention: "Needs attention", recommended: "Recommended", unverified: "Unable to verify" };
export const GROUP_LABEL: Record<HealthGroup, string> = {
  live: "Live categories and conflicting facts", draft: "Draft-only issues", relationships: "Relationship integrity", missing: "Missing content",
  media: "Media readiness", seo: "SEO and AI discovery readiness", regional: "Regional content completeness",
};
/**
 * What each queue holds. A queue is a TOPIC; "affecting visitors" is a property an issue in ANY queue can have
 * (a broken live link is in Relationship integrity, a missing live cover in Media readiness), so the two counts differ.
 */
export const GROUP_DESCRIPTION: Record<HealthGroup, string> = {
  live: "Published technologies whose live category is not in the published list, facts on a live page that disagree (for example title and year), and data that could not be read. This is not the list of everything visitors can meet: other live problems sit in the queue for their topic.",
  draft: "Working copies only: drafts that cannot be published yet, saved edits that are not live, imports awaiting review. Visitors do not see these.",
  relationships: "Links between records (projects, clients, technologies, people), on the live version and in working copies.",
  missing: "Content that has not been supplied yet. Nothing is invented; a person provides the real material.",
  media: "Covers, photos, videos and alternative text.",
  seo: "Search titles, descriptions, short answers and structured data.",
  regional: "Regional pages and office details.",
};

export type ItemStatus = "draft" | "published" | "archived";

/** One content record with BOTH copies: the working copy (draft) and what visitors get (live), when it is published. */
export interface HealthItem {
  id: string; type: ContentType; slug: string; title: string; status: ItemStatus;
  version: number; publishedVersion: number | null; updatedAt: string;
  sortOrder: number; featured: boolean; importedAt?: string | null;
  draft: Data;
  /** The published snapshot (public data only), or null when the record is not live. */
  live: Data | null; liveSlug: string | null; liveTitle: string | null;
}
export interface HealthMedia { id: string; kind: string; status: string; visibility: string; published: boolean; alt: string; caption: string | null; title: string | null; width: number | null; height: number | null; bytes: number | null; mime: string | null; created_at?: string | null }
export interface HealthRedirect { source_path: string; target: string; enabled: boolean; automatic: boolean; status_code: number }
/** A slug a record used to have (from the slug history table when the migration is applied, else from revision history). */
export interface SlugOwnership { item_id: string; type: ContentType; slug: string }

export interface HealthSnapshot {
  items: HealthItem[];
  media: HealthMedia[];
  redirects: HealthRedirect[];
  slugHistory: SlugOwnership[];
  /** Types served from the CMS on the public site (adopted); other starter-backed types still show built-in content. */
  initialised: ContentType[];
  /**
   * Whether each source was read completely. A check that depends on an incomplete source must report "unverified",
   * never "healthy" and never a guess.
   */
  complete: { items: boolean; published: boolean; media: boolean; redirects: boolean; history: boolean; adoption: boolean };
}

export interface HealthRecordRef { id: string; type: ContentType; title: string; slug: string; status: ItemStatus }

export interface HealthIssue {
  /** Stable key, unique per issue: `${code}:${record id or "site"}:${detail}`. */
  id: string;
  /** Machine code, e.g. "seo.description_missing", "ref.missing", "category.not_published". */
  code: string;
  group: HealthGroup;
  severity: Severity;
  /** The affected record, or null for a site-wide issue. */
  record: HealthRecordRef | null;
  /** Which copy has the problem. "site" = not tied to one record. */
  scope: "live" | "draft" | "both" | "site";
  /** true: the public site is wrong or incomplete right now. false: only the working copy. null: cannot tell. */
  visitorsAffected: boolean | null;
  /** Plain language for a non-technical website manager. No jargon, no ids. */
  what: string; why: string; fix: string;
  /** Where to fix it (an /admin/... path). */
  href: string;
  /** Optional one-click path offered next to the issue (the page decides how to run it). */
  repair?: { kind: string; label: string; payload?: Record<string, unknown> };
}

export const recordRef = (i: Pick<HealthItem, "id" | "type" | "title" | "slug" | "status">): HealthRecordRef => ({ id: i.id, type: i.type, title: i.title, slug: i.slug, status: i.status });
export const editorHref = (i: Pick<HealthItem, "id" | "type">, field?: string) => `/admin/content/${i.type}/${i.id}${field ? `#f-${field}` : ""}`;
/** Whether a record is on the public site at all: it is published AND its type is served from the CMS. */
export const isLive = (i: HealthItem, snap: Pick<HealthSnapshot, "initialised">) => i.status === "published" && i.live !== null && snap.initialised.includes(i.type);
