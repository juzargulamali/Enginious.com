import "server-only";
import { publicOrigin } from "./indexing";
import { OFFICE_KEYS, OFFICE_STANDARD, type OfficeKey } from "./offices";
import { toPlainText } from "@/lib/markdown";
import type { ImageAsset } from "@/content/images";
import { parseVideoUrl } from "@/lib/video";
import type { Faq, SiteContent } from "@/lib/content/types";

/**
 * Structured data uses only verified facts that are already published on the site: company name and general contact, the three
 * offices by city and country, social profiles entered in the CMS, breadcrumbs, services, articles, published FAQs, projects and open roles.
 * It deliberately never emits ratings, reviews, testimonials, statistics or client relationships, and no street address or office
 * phone unless the owner has entered one in the CMS.
 *
 * Shapes follow schema.org. What Google does with them (Search Central, checked through search results on 16 December 2026; the
 * documentation pages themselves were not reachable from the build session, so re-check before launch):
 *   Organization, BreadcrumbList, Article, JobPosting: supported rich-result types.
 *   WebSite: used for the site name. The sitelinks search box was retired in November 2024, so no SearchAction is emitted.
 *   FAQPage: Google stopped showing FAQ rich results in 2026. The markup stays valid schema.org and is kept because answer engines read it.
 *   Service, CreativeWork, Place, WebPage: no Google rich result; they describe the page for any reader of structured data.
 *   VideoObject: the well-known required properties are name, thumbnailUrl and uploadDate, with description, contentUrl and embedUrl
 *   recommended. Google's page (developers.google.com/search/docs/appearance/structured-data/video) was again unreachable on
 *   16 December 2026 and the search results did not show its required-properties table, so re-check before launch. This site is stricter:
 *   it also requires a description. It is emitted only from the editor-entered "Video publication date", a valid Main video and a
 *   public Card cover / Video poster (recordVideoLd below). No date is ever derived from the record's own publish time.
 */
const abs = (path: string) => `${publicOrigin() ?? ""}${path}`;
const withOrigin = <T extends object>(make: (origin: string) => T): T | Record<string, never> => { const o = publicOrigin(); return o ? make(o) : {}; };
const orgRef = (c: SiteContent) => ({ "@type": "Organization", name: c.settings.companyName, ...withOrigin((o) => ({ "@id": `${o}/#organization` })) });
/** Absolute address of the largest rendition of a library image (built-in images are site-relative). */
export const imageUrl = (a: ImageAsset) => { const u = `${a.src}-${a.widths[a.widths.length - 1]}.webp`; return u.startsWith("/") ? abs(u) : u; };
const firstImage = (c: SiteContent, ids: (string | undefined)[]) => { const id = ids.find((x) => x && c.images[x]); return id ? imageUrl(c.images[id]) : undefined; };

/** One office as a Place: city and country only, plus the street address when (and only when) the CMS has one. */
function officePlace(c: SiteContent, key: OfficeKey) {
  const o = OFFICE_STANDARD[key];
  const street = c.regions[key]?.address?.replace(/\s*\n\s*/g, ", ").trim();
  return {
    "@type": "Place",
    name: `${c.settings.companyName} ${o.role}`,
    address: { "@type": "PostalAddress", ...(street ? { streetAddress: street } : {}), addressLocality: o.city, addressCountry: o.countryCode },
    ...withOrigin(() => ({ url: abs(o.path) })),
  };
}

export function organizationLd(c: SiteContent) {
  const s = c.settings;
  const sameAs = Object.values(s.social).filter((v): v is string => !!v);
  return {
    "@context": "https://schema.org",
    ...orgRef(c),
    ...withOrigin((o) => ({ url: o })),
    ...(s.tagline ? { slogan: s.tagline } : { slogan: "Driven by innovation" }),
    ...(s.defaultSeo.description ? { description: s.defaultSeo.description } : {}),
    ...withOrigin(() => ({ logo: abs("/brand/enginious-horizontal-light.png") })),
    email: s.contactEmail,
    telephone: s.contactPhone,
    address: { "@type": "PostalAddress", addressLocality: OFFICE_STANDARD.uae.city, addressCountry: OFFICE_STANDARD.uae.countryCode },
    location: OFFICE_KEYS.map((k) => officePlace(c, k)),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

/** The site itself (its name in search results). Null without a public origin: a WebSite with no address says nothing. */
export function websiteLd(c: SiteContent) {
  const o = publicOrigin();
  if (!o) return null;
  return { "@context": "https://schema.org", "@type": "WebSite", "@id": `${o}/#website`, name: c.settings.companyName, url: o, inLanguage: "en", publisher: orgRef(c) };
}

export function breadcrumbLd(trail: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, ...(publicOrigin() ? { item: abs(t.path) } : {}) })),
  };
}

export function articleLd(c: SiteContent, a: { title: string; excerpt: string; path: string; publishedOn?: string; updatedAt?: string; author?: string; cover?: string }) {
  // The author is named only when the reference resolves to a published person; otherwise the company is the author (never a raw record key).
  const person = a.author ? c.people.find((p) => p.id === a.author) : undefined;
  const image = firstImage(c, [a.cover]);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title.slice(0, 110),
    ...(a.excerpt ? { description: a.excerpt } : {}),
    ...(image ? { image: [image] } : {}),
    ...(a.publishedOn ? { datePublished: a.publishedOn } : {}),
    ...(a.updatedAt ? { dateModified: a.updatedAt } : {}),
    author: person ? { "@type": "Person", name: person.name, ...(person.role ? { jobTitle: person.role } : {}) } : orgRef(c),
    publisher: orgRef(c),
    ...(publicOrigin() ? { mainEntityOfPage: abs(a.path) } : {}),
  };
}

/** The published services, one Service each. Description: the editor's short answer when there is one, else the summary. */
export function servicesLd(c: SiteContent) {
  if (c.solutions.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@graph": c.solutions.map((s) => ({
      "@type": "Service",
      name: s.title,
      ...(c.shortAnswers.solution[s.slug] || s.summary ? { description: c.shortAnswers.solution[s.slug] ?? s.summary } : {}),
      provider: orgRef(c),
      ...withOrigin(() => ({ url: abs(`/solutions#${s.slug}`) })),
    })),
  };
}

/** Published questions with their answers as plain text. The same text is in the page HTML (inside <details>, no script needed to read it). */
export function faqLd(faqs: Faq[]) {
  const items = faqs.map((f) => ({ q: f.question.trim(), a: toPlainText(f.answer, 5000) })).filter((x) => x.q && x.a);
  if (items.length === 0) return null;
  return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) };
}

/**
 * A delivered project as a CreativeWork made by the company. The client is NOT stated here even when it is shown on the page:
 * a machine-readable client relationship would claim more than the approved wording does.
 */
export function projectLd(c: SiteContent, p: { slug: string; title: string; summary: string; location?: string; year?: number; technologies: string[]; cover?: string; media?: string[]; video?: { url: string; poster?: string } }) {
  const video = recordVideoLd(c, "project", { slug: p.slug, name: p.title, description: p.summary, cover: p.cover, video: p.video });
  const image = firstImage(c, [p.cover, ...(p.media ?? [])]);
  const keywords = p.technologies.map((s) => c.technologies.find((t) => t.slug === s)?.name).filter((x): x is string => !!x);
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: p.title,
    ...(p.summary ? { description: p.summary } : {}),
    creator: orgRef(c),
    ...(p.year && p.year > 0 ? { dateCreated: String(p.year) } : {}),
    ...(p.location ? { locationCreated: { "@type": "Place", name: p.location } } : {}),
    ...(image ? { image: [image] } : {}),
    ...(keywords.length ? { keywords: keywords.join(", ") } : {}),
    ...(video ? { video: Object.fromEntries(Object.entries(video).filter(([k]) => k !== "@context")) } : {}),
    ...withOrigin(() => ({ url: abs(`/work/${p.slug}`) })),
  };
}

/** A regional page: the office it is about, and the editor's short answer as the description when there is one. */
export function regionPageLd(c: SiteContent, key: OfficeKey) {
  const o = OFFICE_STANDARD[key];
  const answer = c.shortAnswers.region[key];
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: `${c.settings.companyName} ${o.role}, ${o.place}`,
    ...(answer ? { description: answer } : {}),
    ...withOrigin(() => ({ url: abs(o.path) })),
    about: officePlace(c, key),
    isPartOf: orgRef(c),
  };
}

/**
 * A video, ONLY when every fact a search engine needs is real: a name, a description, an https thumbnail address, the date it was
 * first published (a real calendar date, not in the future) and a player or file address. Anything missing returns null (omit rather than fake).
 */
export function videoLd(v: { name?: string; description?: string; thumbnailUrl?: string; uploadDate?: string; embedUrl?: string; contentUrl?: string }) {
  if (!v.name?.trim() || !v.description?.trim() || !v.thumbnailUrl || !/^https:\/\//.test(v.thumbnailUrl)) return null;
  if (!v.uploadDate || !/^\d{4}-\d{2}-\d{2}$/.test(v.uploadDate)) return null;
  const t = Date.parse(`${v.uploadDate}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v.uploadDate || t > Date.now()) return null;
  if (!v.embedUrl && !v.contentUrl) return null;
  return { "@context": "https://schema.org", "@type": "VideoObject", name: v.name.trim(), description: v.description.trim(), thumbnailUrl: [v.thumbnailUrl], uploadDate: v.uploadDate, ...(v.embedUrl ? { embedUrl: v.embedUrl } : {}), ...(v.contentUrl ? { contentUrl: v.contentUrl } : {}) };
}

/**
 * The video of one published project or technology, from stored facts only:
 *   date        the editor's "Video publication date" (c.videoDates); never the record's publish time
 *   thumbnail   the chosen Card cover / Video poster, and only when it is a public library image. A YouTube or Drive thumbnail is not
 *               used: nothing here can confirm that it exists
 *   address     YouTube and Google Drive: the player (embedUrl). A direct file: the file itself (contentUrl)
 * Null when any of them is missing.
 */
export function recordVideoLd(c: SiteContent, type: "project" | "technology", r: { slug: string; name: string; description?: string; cover?: string; video?: { url: string; poster?: string } }) {
  const parsed = r.video ? parseVideoUrl(r.video.url) : null;
  if (!parsed) return null;
  const coverId = r.cover ?? r.video?.poster;
  const asset = coverId ? c.images[coverId] : undefined;
  return videoLd({
    name: r.name, description: r.description, uploadDate: c.videoDates[type][r.slug],
    thumbnailUrl: asset ? imageUrl(asset) : undefined,
    ...(parsed.kind === "youtube" ? { embedUrl: `https://www.youtube.com/embed/${parsed.id}` } : parsed.kind === "drive" ? { embedUrl: `https://drive.google.com/file/d/${parsed.id}/preview` } : { contentUrl: parsed.url }),
  });
}

/** For a technology page: <JsonLd data={technologyVideoLd(c, t)} /> (emits nothing when incomplete). */
export const technologyVideoLd = (c: SiteContent, t: { slug: string; name: string; summary?: string; cover?: string; video?: { url: string; poster?: string } }) =>
  recordVideoLd(c, "technology", { slug: t.slug, name: t.name, description: c.shortAnswers.technology[t.slug] ?? t.summary, cover: t.cover, video: t.video });

export function jobPostingLd(c: SiteContent, r: { title: string; description: string; location: string; path: string; publishedAt?: string; closesOn?: string; employmentType?: string }) {
  const TYPE: Record<string, string> = { "full-time": "FULL_TIME", "part-time": "PART_TIME", contract: "CONTRACTOR", internship: "INTERN" };
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: r.title,
    description: r.description,
    ...(r.publishedAt ? { datePosted: r.publishedAt.slice(0, 10) } : {}),
    ...(r.closesOn ? { validThrough: r.closesOn } : {}),
    ...(r.employmentType && TYPE[r.employmentType] ? { employmentType: TYPE[r.employmentType] } : {}),
    hiringOrganization: orgRef(c),
    jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: r.location } },
  };
}
