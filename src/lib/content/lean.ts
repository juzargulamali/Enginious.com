import "server-only";
import type { ClientContent, LeanRegion } from "@/components/ContentProvider";
import type { SiteContent } from "./types";
import { finderPublic } from "@/lib/finder-public";

/** The slice client components receive. Drops long text and CMS-only extras to keep the page payload small. */
export function toClientContent(c: SiteContent): ClientContent {
  const regions = Object.fromEntries(Object.entries(c.regions).map(([k, r]) => [k, { key: r.key, name: r.name, role: r.role, email: r.email, phone: r.phone, city: r.city, href: r.href, cardTitle: r.cardTitle, cardSubtitle: r.cardSubtitle, cardImage: r.cardImage } satisfies LeanRegion])) as ClientContent["regions"];
  return {
    projects: c.projects.map((p) => ({ id: p.id, slug: p.slug, title: p.title, client: p.client, event: p.event, location: p.location, region: p.region, year: p.year, sector: p.sector, countries: p.countries, summary: p.summary, technologies: p.technologies, caseStudy: p.caseStudy, projectType: p.projectType, media: p.media, cover: p.cover, video: p.video, featured: p.featured })),
    technologies: c.technologies.map((t) => ({ slug: t.slug, name: t.name, category: t.category, tags: t.tags, summary: t.summary, projects: t.projects, detailed: t.detailed, featured: t.featured, media: t.media, cover: t.cover, video: t.video, showcaseImage: t.showcaseImage, showcaseAnimation: t.showcaseAnimation, showcaseScale: t.showcaseScale, showcaseY: t.showcaseY, cardStyle: t.cardStyle })),
    techCategories: c.techCategories,
    techTags: c.techTags,
    industries: c.industries,
    projectAliases: c.projectAliases,
    mapPlaces: c.mapPlaces,
    people: c.people,
    leaders: Object.fromEntries(Object.entries(c.leaders).map(([k, l]) => [k, { photo: l.photo, responsibilities: l.responsibilities, message: l.message, approved: l.approved }])),
    clients: c.clients.map((x) => ({ id: x.id, name: x.name, relationship: x.relationship, logo: x.logo, logoDark: x.logoDark, logoDisplay: x.logoDisplay, featured: x.featured, projects: x.projects, attribution: x.attribution })),
    regions,
    general: { email: c.settings.contactEmail, phone: c.settings.contactPhone },
    images: c.images,
    slots: c.slots,
    features: { finder: finderPublic(c).readiness.ready, build: c.build.live, insights: c.articles.length > 0 },
  };
}
