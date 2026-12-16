import "server-only";
import { publicOrigin } from "./indexing";
import { OFFICE_KEYS, OFFICE_STANDARD, type OfficeKey } from "./offices";
import { toPlainText } from "@/lib/markdown";
import type { ImageAsset } from "@/content/images";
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
 *   VideoObject: Google asks for name, thumbnailUrl and uploadDate (unverified in this session). The CMS records no upload date for a
 *   video, so videoLd() returns null today and no page calls it. It must not be given an invented date.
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
    ...withOrigin(() => ({ logo: abs("/brand/enginious-mark.svg") })),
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
export function projectLd(c: SiteContent, p: { slug: string; title: string; summary: string; location?: string; year?: number; technologies: string[]; cover?: string; media?: string[] }) {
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
 * A video, ONLY when every fact a search engine needs is real: a name, a description, a thumbnail address and the date it was first
 * published. Anything missing returns null (omit rather than fake). Nothing calls this yet: the CMS has no upload date for videos.
 */
export function videoLd(v: { name?: string; description?: string; thumbnailUrl?: string; uploadDate?: string; embedUrl?: string; contentUrl?: string }) {
  if (!v.name?.trim() || !v.description?.trim() || !v.thumbnailUrl || !/^https:\/\//.test(v.thumbnailUrl)) return null;
  if (!v.uploadDate || !/^\d{4}-\d{2}-\d{2}/.test(v.uploadDate) || Number.isNaN(Date.parse(v.uploadDate))) return null;
  if (!v.embedUrl && !v.contentUrl) return null;
  return { "@context": "https://schema.org", "@type": "VideoObject", name: v.name.trim(), description: v.description.trim(), thumbnailUrl: [v.thumbnailUrl], uploadDate: v.uploadDate, ...(v.embedUrl ? { embedUrl: v.embedUrl } : {}), ...(v.contentUrl ? { contentUrl: v.contentUrl } : {}) };
}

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
