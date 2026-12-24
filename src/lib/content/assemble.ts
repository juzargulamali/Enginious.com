import { projectCountries } from "@/content/countries";
import { publicFigures } from "@/lib/company-figures";
import { industryOf, resolveIndustries } from "@/lib/cms/dictionary";
import "server-only";
import { seedItems } from "./seed";
import { CONTENT_TYPES, MARKET_OPTS, PROJECT_TYPE_OPTS, slugify, type ContentType } from "@/lib/cms/schema";
import { onMap } from "@/content/mapProject";
import { REGIONS, GENERAL_CONTACT, type RegionKey } from "@/content/site";
import { IMAGES } from "@/content/images";
import { publicUrl } from "@/lib/media";
import { listingMedia } from "@/lib/listing";
import type { Project } from "@/content/projects";
import { coverIdOf, toVideoSpec } from "@/lib/video";
import { REF_RE, type Framing } from "@/lib/gallery";
import { effectiveTechCategories, publicTechTags } from "@/content/technologies";
import { followRedirect, publicResolver, redirectIndex } from "@/lib/cms/refs";
import type { Technology } from "@/content/technologies";
import type { Person } from "@/content/team";
import type { LeaderInfo } from "@/content/leaders";
import type { Client } from "@/content/clients";
import { parseLogoDisplay } from "@/lib/client-logo";
import type { Testimonial } from "@/content/testimonials";
import type { ImageAsset } from "@/content/images";
import { resolveFinder, techFit } from "@/lib/finder";
import { BUILD_DIAGRAM_OPTS } from "@/lib/cms/schema";
import type { BuildStage } from "./types";
import type { Article, CompanySection, Faq, JobRole, MapPlaceInput, MediaRow, PublishedRow, RegionContent, SeoFields, SiteContent, SiteSettings, Solution } from "./types";

type D = Record<string, unknown>;
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
// The public mapping re-checks every value that becomes a link, so even content written around the admin forms (straight to the
// database by a signed-in editor) cannot put an unsafe URL, canonical or address on a public page.
const httpsUrl = (v: unknown): string | undefined => { const x = str(v); return x && /^https:\/\/[^\s<>"'\\]+$/.test(x) ? x : undefined; };
const sitePath = (v: unknown): string | undefined => { const x = str(v); return x && /^\/(?!\/)[^\s\\]*$/.test(x) ? x : undefined; };
const emailOf = (v: unknown): string | undefined => { const x = str(v); return x && /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/.test(x) ? x : undefined; };
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const recs = (v: unknown): D[] => (Array.isArray(v) ? v.filter((x): x is D => typeof x === "object" && x !== null) : []);

const seoOf = (d: D): SeoFields => ({ title: str(d.seo_title), description: str(d.seo_description), image: str(d.seo_image), canonical: sitePath(d.seo_canonical), noindex: d.seo_noindex === true ? true : undefined });

export const REGION_KEYS: RegionKey[] = ["uae", "ksa", "europe"];
const PROJECT_TYPES = new Set(PROJECT_TYPE_OPTS.map((o) => o.value));
const MARKETS = new Set(MARKET_OPTS.map((o) => o.value));

/** Starter content expressed as published rows, so static and CMS content go through the same mapping. */
function seedRows(type: ContentType): PublishedRow[] {
  return seedItems(type).map((s) => ({
    item_id: `seed-${type}-${s.slug}`, type, locale: "en", slug: s.slug, title: s.title, data: s.data,
    sort_order: s.sort_order, featured: s.featured, version: 0, published_at: "1970-01-01T00:00:00Z",
  }));
}

export function toImageAsset(m: MediaRow): ImageAsset | null {
  if (m.kind === "document" || !m.width || !m.height) return null;
  const widths = (m.variants && m.variants.length ? m.variants : [480, 960, 1600]).slice().sort((a, b) => a - b);
  return {
    id: m.id,
    kind: m.kind === "portrait" ? "portrait" : "scene",
    status: m.status as ImageAsset["status"],
    src: publicUrl("media", m.storage_path),
    widths,
    width: m.width,
    height: m.height,
    focal: [Number(m.focal_x), Number(m.focal_y)],
    alt: m.alt,
    credit: m.credit ?? "",
    source: m.source_url ?? "",
    licence: m.licence ?? "",
  };
}

const galleryVideos = (v: unknown) => recs(v).map((x) => ({ uid: str(x.uid), title: str(x.title), video: toVideoSpec(x) })).filter((x): x is { uid: string | undefined; title: string | undefined; video: NonNullable<typeof x.video> } => !!x.video);
const galleryOrderOf = (v: unknown): string[] | undefined => { const a = recs(v).map((r) => str(r.ref) ?? "").filter((r) => REF_RE.test(r)); return a.length ? a : undefined; };
const galleryFramingOf = (v: unknown): Framing[] | undefined => {
  const a = recs(v).filter((r) => REF_RE.test(str(r.ref) ?? "")).map((r) => ({ ref: String(r.ref), poster: str(r.poster), format: str(r.format) as Framing["format"], fit: str(r.fit) as Framing["fit"], fx: num(r.fx), fy: num(r.fy), alt: str(r.alt), caption: str(r.caption), seconds: num(r.seconds) }));
  return a.length ? a : undefined;
};

export function assemble(rows: PublishedRow[], initialised: ReadonlySet<ContentType>, media: MediaRow[], redirects: { source_path: string; target: string }[] = []): SiteContent {
  // Only pictures a visitor may see enter the public projection (page data, listings, viewer): the built-in set and public media rows.
  // The public read never returns private rows at all, so an id that is not on this list is private or missing and is dropped.
  const visibleIds = new Set<string>(Object.keys(IMAGES));
  for (const m of media) if (m.visibility === "public" && toImageAsset(m)) visibleIds.add(m.id);
  const visible = { has: (id: string) => visibleIds.has(id) };
  const onlyVisible = <T extends string>(ids: T[]) => ids.filter((i) => visible.has(i));
  /** A single picture id that is not public is dropped (cover, posters). */
  const vis = (id: string | undefined) => (id && visible.has(id) ? id : undefined);
  /** `img:<id>[~n]` references to a non-public photograph are dropped; film references are kept. */
  const refVisible = (ref: string) => { const m = /^img:([a-z0-9-]+)(?:~\d+)?$/.exec(ref); return !m || visible.has(m[1]); };
  const orderOf = (v: unknown) => { const o = galleryOrderOf(v)?.filter(refVisible); return o?.length ? o : undefined; };
  const framingOf = (v: unknown) => { const f = galleryFramingOf(v)?.filter((x) => refVisible(x.ref)).map((x) => ({ ...x, poster: vis(x.poster) })); return f?.length ? f : undefined; };
  const videosOf = (v: unknown) => galleryVideos(v).map((x) => ({ ...x, video: { ...x.video, poster: vis(x.video.poster) } }));
  const specOf = (d: Parameters<typeof toVideoSpec>[0]) => { const t = toVideoSpec(d); return t ? { ...t, poster: vis(t.poster) } : undefined; };
  const sources = {} as Record<ContentType, "cms" | "static">;
  const byType = {} as Record<ContentType, PublishedRow[]>;
  for (const t of CONTENT_TYPES) {
    const cms = initialised.has(t);
    sources[t] = cms ? "cms" : "static";
    byType[t] = (cms ? rows.filter((r) => r.type === t && r.locale === "en") : seedRows(t)).slice().sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title));
  }

  // Links between records resolve by stable id first, then by exact slug, then through a redirect; only to what is public (lib/cms/refs.ts).
  const rel = publicResolver((t) => byType[t], redirects);

  // Old project addresses, for slug-only links kept by visitors: old slug -> current slug of a published project, or "" when the old
  // slug cannot be trusted (a published project holds it now while a redirect says the earlier owner moved elsewhere).
  const projectAliases: Record<string, string> = {};
  {
    const index = redirectIndex(redirects), live = new Set(byType.project.map((p) => p.slug));
    for (const source of index.keys()) {
      const m = /^\/work\/([a-z0-9-]{1,60})$/.exec(source);
      if (!m) continue;
      const f = followRedirect(index, "project", m[1]);
      const to = f.kind === "ok" && live.has(f.slug) ? f.slug : "";
      if (live.has(m[1])) { if (to !== m[1]) projectAliases[m[1]] = ""; } else projectAliases[m[1]] = to;
    }
  }
  const sRow = byType.setting.find((x) => x.slug === "site");
  const sd: D = sRow?.data ?? {};
  // Industries: a project keeps its stored text; the public name is the list's name when the text matches by name or other spelling.
  const industries = resolveIndustries(sd.industries);
  const sectorOf = (v: unknown) => { const s = str(v) ?? ""; return industryOf(s, industries)?.label ?? s; };

  const projects: Project[] = byType.project.map((r) => ({
    id: /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(r.item_id) ? r.item_id : undefined, slug: r.slug, title: r.title, client: str(r.data.client) ?? "", event: str(r.data.event) ?? "", location: str(r.data.location) ?? "",
    region: (str(r.data.region) as Project["region"]) ?? "international", year: num(r.data.year) ?? 0, sector: sectorOf(r.data.sector), countries: projectCountries(r.data.countries, str(r.data.location)),
    summary: str(r.data.summary) ?? "", technologies: rel.list(r.data, "technologies", "technology"), caseStudy: r.data.case_study === true,
    clientAttribution: str(r.data.client_attribution), challenge: str(r.data.challenge), experience: str(r.data.experience),
    outcomes: recs(r.data.outcomes).filter((o) => o.verified === true && str(o.label) && str(o.value)).map((o) => ({ label: String(o.label), value: String(o.value), source: str(o.source) })),
    projectType: PROJECT_TYPES.has(String(r.data.project_type)) ? String(r.data.project_type) : undefined,
    partnerAttribution: str(r.data.partner_attribution), concept: str(r.data.concept), solution: str(r.data.solution), scope: strs(r.data.scope), execution: str(r.data.execution), results: str(r.data.results),
    gallery: recs(r.data.gallery).map((g) => ({ id: str(g.image) ?? "", caption: str(g.caption) })).filter((g) => g.id && visible.has(g.id)),
    videos: videosOf(r.data.videos), galleryOrder: orderOf(r.data.gallery_order), galleryFraming: framingOf(r.data.gallery_framing),
    related: rel.list(r.data, "related", "project").filter((x) => x !== r.slug),
    // `media` feeds the card cover and older page code: the earlier list, or the gallery photographs when only the gallery is filled.
    media: onlyVisible(listingMedia(r.data)), cover: vis(coverIdOf(r.data)), video: specOf(r.data), featured: r.featured, seo: seoOf(r.data),
  }));

  const techCategories = effectiveTechCategories(initialised.has("setting"), sd);
  // A missing, deleted or unknown category is left empty: the technology stays public under "All" and is never filed under another category.
  const catOf = (v: unknown) => { const k = str(v); return k && techCategories.some((c) => c.key === k) ? k : ""; };
  const mapPlaces: MapPlaceInput[] = [];
  for (const r of recs(sd.map_places)) {
    const name = str(r.name), lon = num(r.longitude), lat = num(r.latitude);
    if (!name || lon === undefined || lat === undefined || !onMap(lon, lat)) continue;
    const id = `cms-${slugify(name)}`;
    if (mapPlaces.some((m) => m.id === id)) continue;
    mapPlaces.push({ id, name, country: str(r.country) ?? "", lon, lat, precision: r.precision === "country" ? "country" : "city", aliases: (str(r.aliases) ?? "").split(",").map((a) => a.trim()).filter(Boolean).slice(0, 12) });
  }
  const techTags = publicTechTags(initialised.has("setting"), sd);
  const technologies: Technology[] = byType.technology.map((r) => ({
    slug: r.slug, name: r.title, category: catOf(r.data.category), summary: str(r.data.summary) ?? "",
    // A retired, deleted or not-yet-published tag is simply not shown; the record keeps its key.
    tags: strs(r.data.tags).filter((k) => techTags.some((t) => t.key === k)),
    interaction: str(r.data.interaction), howItWorks: str(r.data.how_it_works), eventTypes: strs(r.data.event_types).filter((k) => PROJECT_TYPES.has(k)), customisation: str(r.data.customisation),
    requirements: str(r.data.requirements), markets: strs(r.data.markets).filter((k) => MARKETS.has(k)), availabilityNote: str(r.data.availability_note),
    related: rel.list(r.data, "related", "technology").filter((x) => x !== r.slug),
    projects: rel.list(r.data, "projects", "project"), detailed: r.data.detailed === true, description: str(r.data.description), useCases: strs(r.data.use_cases),
    specs: recs(r.data.specs).filter((s) => s.confirmed === true && str(s.label) && str(s.value)).map((s) => ({ label: String(s.label), value: String(s.value), unit: str(s.unit) })),
    media: onlyVisible(listingMedia(r.data)), gallery: recs(r.data.gallery).map((g) => ({ id: str(g.image) ?? "", caption: str(g.caption) })).filter((g) => g.id && visible.has(g.id)), videos: videosOf(r.data.videos), galleryOrder: orderOf(r.data.gallery_order), galleryFraming: framingOf(r.data.gallery_framing), cover: vis(coverIdOf(r.data)), video: specOf(r.data), showcaseImage: str(r.data.showcase_image), showcaseAnimation: str(r.data.showcase_animation), showcaseScale: num(r.data.showcase_scale), showcaseY: num(r.data.showcase_y), cardStyle: str(r.data.card_style), demoType: str(r.data.demo_type), demoHidden: r.data.demo_hidden === true, demoMedia: strs(r.data.demo_media), featured: r.featured, seo: seoOf(r.data),
    // Curated combinations and incompatibilities follow the stable identity of the linked technology, like every other link.
    finder: techFit(r.data, rel.list(r.data, "pairs_with", "technology").filter((x) => x !== r.slug), rel.list(r.data, "avoid_with", "technology").filter((x) => x !== r.slug)),
  }));

  const people: Person[] = [];
  const leaders: Record<string, LeaderInfo> = {};
  for (const r of byType.person) {
    people.push({ id: r.slug, name: r.title, role: str(r.data.role) ?? "", dept: (str(r.data.department) as Person["dept"]) ?? "business" });
    const message = str(r.data.message); // already withheld by the database unless approved
    if (r.data.leadership === true || r.data.portrait || r.data.bio || strs(r.data.responsibilities).length || message) {
      leaders[r.slug] = { photo: str(r.data.portrait), responsibilities: strs(r.data.responsibilities), message, approved: !!message, bio: str(r.data.bio) };
    }
  }

  // A client's links are kept only when they reach a published project (directly, or through the redirect a renamed slug leaves behind).
  const clients: Client[] = byType.client.map((r) => ({
    id: r.slug, name: r.title, relationship: (str(r.data.relationship) as Client["relationship"]) ?? "unconfirmed", logo: str(r.data.logo), projects: rel.list(r.data, "projects", "project"),
    attribution: str(r.data.attribution), website: httpsUrl(r.data.website), logoDark: str(r.data.logo_dark), logoDisplay: parseLogoDisplay(r.data.logo_display).value, industry: str(r.data.industry), country: str(r.data.country), featured: r.featured,
  }));

  const testimonials: Testimonial[] = byType.testimonial.map((r, i) => ({
    id: r.slug, quote: str(r.data.quote) ?? "", name: str(r.data.speaker_name) ?? "", role: str(r.data.speaker_role) ?? "", organisation: str(r.data.organisation) ?? "",
    clientId: rel.one(r.data, "client", "client"), projectSlug: rel.one(r.data, "project", "project"), published: true, order: r.sort_order || i,
    photo: str(r.data.photo), logo: str(r.data.logo), featured: r.featured,
  })).filter((t) => t.quote && t.name);

  const regions = {} as Record<RegionKey, RegionContent>;
  for (const key of REGION_KEYS) {
    const r = byType.region.find((x) => x.slug === key);
    const base = REGIONS[key];
    regions[key] = r
      ? {
          key, name: r.title, role: str(r.data.role_label) ?? base.role, email: emailOf(r.data.email) ?? null, phone: str(r.data.phone) ?? null, city: str(r.data.city) ?? null, href: base.href, cardTitle: str(r.data.card_title), cardSubtitle: str(r.data.card_subtitle), cardImage: str(r.data.card_image),
          intro: str(r.data.intro), address: str(r.data.address), capabilities: strs(r.data.capabilities), projects: rel.list(r.data, "projects", "project"),
          eyebrow: str(r.data.eyebrow), headline: str(r.data.headline), heroImage: str(r.data.hero_image), video: specOf(r.data), storyTitle: str(r.data.story_title), story: str(r.data.story),
          facts: recs(r.data.facts).filter((f) => str(f.label) && str(f.value)).map((f) => ({ label: String(f.label), value: String(f.value) })),
          servicesLocal: rel.list(r.data, "services_local", "solution"), servicesDubai: rel.list(r.data, "services_dubai", "solution"),
          process: recs(r.data.process).filter((p) => str(p.title)).map((p) => ({ title: String(p.title), body: str(p.body) })),
          ctaTitle: str(r.data.cta_title), ctaText: str(r.data.cta_text),
          technologies: rel.list(r.data, "technologies", "technology"), industries: strs(r.data.industries), team: rel.list(r.data, "team", "person"), media: onlyVisible(strs(r.data.media)),
        }
      : { ...base, capabilities: [], projects: [], facts: [], servicesLocal: [], servicesDubai: [], process: [], technologies: [], industries: [], team: [], media: [] }; // fixed routes always exist
  }

  const settings: SiteSettings = {
    companyName: str(sd.company_name) ?? "Enginious", tagline: str(sd.tagline),
    contactEmail: emailOf(sd.contact_email) ?? GENERAL_CONTACT.email, contactPhone: str(sd.contact_phone) ?? GENERAL_CONTACT.phone,
    social: { linkedin: httpsUrl(sd.linkedin), instagram: httpsUrl(sd.instagram), x: httpsUrl(sd.x), youtube: httpsUrl(sd.youtube) },
    footerText: str(sd.footer_text),
    defaultSeo: { title: str(sd.default_seo_title), description: str(sd.default_seo_description), image: str(sd.default_seo_image) },
    companyProfile: str(sd.company_profile), showreelYoutubeId: str(sd.showreel_youtube_id), filmYoutubeId: str(sd.film_youtube_id), showreelMp4Url: httpsUrl(sd.showreel_mp4_url), showreelPoster: str(sd.showreel_poster),
    privacyStatus: sd.privacy_status === "approved" ? "approved" : "provisional",
    privacyNotice: str(sd.privacy_notice_text), privacyRetention: str(sd.privacy_retention_text),
    companyFigures: publicFigures(sd) ?? undefined,
    // Only an explicit choice changes the default: AI search allowed, AI training disallowed.
    crawlers: { aiSearch: sd.crawl_ai_search !== "disallow", aiTraining: sd.crawl_ai_training === "allow" },
  };
  const doc = settings.companyProfile ? media.find((m) => m.id === settings.companyProfile && m.kind === "document" && m.visibility === "public") : undefined;
  if (doc) settings.companyProfileUrl = publicUrl("documents", doc.storage_path);

  const slotKeys: Record<string, string> = { slot_cap_events: "capEvents", slot_cap_centres: "capCentres", slot_cap_permanent: "capPermanent", slot_contact_scene: "contactScene", slot_preview_male: "previewMale", slot_preview_female: "previewFemale" };
  const slots: Record<string, string> = {};
  for (const [k, slot] of Object.entries(slotKeys)) { const v = str(sd[k]); if (v) slots[slot] = v; }

  const faqs: Faq[] = byType.faq.map((r) => ({ slug: r.slug, question: r.title, answer: str(r.data.answer) ?? "", category: str(r.data.category), order: r.sort_order,
    solutions: rel.list(r.data, "solutions", "solution"), technologies: rel.list(r.data, "technologies", "technology"), regions: strs(r.data.regions).filter((k) => (REGION_KEYS as string[]).includes(k)) }));
  const solutions: Solution[] = byType.solution.map((r) => ({
    slug: r.slug, title: r.title, summary: str(r.data.summary) ?? "", body: str(r.data.body), benefits: strs(r.data.benefits),
    process: recs(r.data.process).map((p) => ({ title: str(p.title) ?? "", body: str(p.body) })).filter((p) => p.title),
    technologies: rel.list(r.data, "technologies", "technology"), projects: rel.list(r.data, "projects", "project"), media: onlyVisible(strs(r.data.media)), order: r.sort_order, featured: r.featured,
    kind: ["event", "centre", "permanent"].includes(String(r.data.kind)) ? String(r.data.kind) : undefined, audience: strs(r.data.audience), applications: strs(r.data.applications), ctaLabel: str(r.data.cta_label),
  }));
  const articles: Article[] = byType.article.map((r) => ({
    slug: r.slug, title: r.title, excerpt: str(r.data.excerpt) ?? "", body: str(r.data.body) ?? "", category: str(r.data.category), author: rel.one(r.data, "author", "person"),
    publishedOn: str(r.data.published_on) ?? r.published_at.slice(0, 10), cover: str(r.data.cover), technologies: rel.list(r.data, "technologies", "technology"), projects: rel.list(r.data, "projects", "project"),
    featured: r.featured, seo: seoOf(r.data), updatedAt: r.published_at,
  })).sort((a, b) => (b.publishedOn ?? "").localeCompare(a.publishedOn ?? ""));
  const roles: JobRole[] = byType.role.map((r) => ({
    slug: r.slug, title: r.title, department: str(r.data.department), location: str(r.data.location) ?? "", employmentType: str(r.data.employment_type),
    description: str(r.data.description) ?? "", requirements: str(r.data.requirements), applyUrl: httpsUrl(r.data.apply_url), applyEmail: emailOf(r.data.apply_email),
    closesOn: str(r.data.closes_on), order: r.sort_order, seo: seoOf(r.data), publishedAt: r.published_at,
  }));
  const company: Record<string, CompanySection> = {};
  for (const r of byType.company_section) company[r.slug] = { slug: r.slug, title: r.title, body: str(r.data.body) ?? "", photo: str(r.data.photo), steps: recs(r.data.steps).map((s) => ({ title: str(s.title) ?? "", body: str(s.body) })).filter((s) => s.title) };
  const pageSeo: Record<string, SeoFields> = {};
  for (const r of byType.page_seo) pageSeo[r.slug] = seoOf(r.data);
  const shortAnswers: SiteContent["shortAnswers"] = { technology: {}, solution: {}, region: {} };
  for (const t of ["technology", "solution", "region"] as const) for (const r of byType[t]) { const v = str(r.data.short_answer); if (v) shortAnswers[t][r.slug] = v; }
  const videoDates: SiteContent["videoDates"] = { project: {}, technology: {} };
  for (const t of ["project", "technology"] as const) for (const r of byType[t]) { const v = str(r.data.video_date); if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) videoDates[t][r.slug] = v; }

  const images: Record<string, ImageAsset> = { ...IMAGES };
  for (const m of media) { if (m.visibility !== "public") continue; const a = toImageAsset(m); if (a) images[m.id] = a; }

  // Phase 5. The Finder configuration is public only as a published record; the starter content has none.
  const fRow = initialised.has("finder") ? byType.finder.find((x) => x.slug === "experience-finder") : undefined;
  const finder = fRow ? resolveFinder(fRow.data) : null;
  // Inside the Build: published stages that are not hidden and have a summary, in list order. Only public images are kept, so a stage
  // never shows an empty frame; a comparison needs both of its pictures.
  const pub = (v: unknown) => { const id = str(v); return id && images[id] ? id : undefined; };
  const DIAGRAMS = BUILD_DIAGRAM_OPTS.map((x) => x.value).filter((x) => x !== "none");
  const stages: BuildStage[] = (initialised.has("build_stage") ? byType.build_stage : []).filter((r) => r.data.hidden !== true && str(r.data.summary)).map((r, i) => {
    const before = pub(r.data.compare_before), after = pub(r.data.compare_after);
    const chosen = str(r.data.diagram);
    return {
      slug: r.slug, title: r.title, summary: str(r.data.summary)!, body: str(r.data.body),
      points: recs(r.data.points).filter((p) => str(p.title)).map((p) => ({ title: String(p.title), body: str(p.body) })),
      gallery: recs(r.data.gallery).map((g) => ({ id: pub(g.image) ?? "", caption: str(g.caption) })).filter((g) => g.id),
      video: specOf(r.data), videoPoster: pub(r.data.video_poster),
      compare: before && after ? { before, after, beforeLabel: str(r.data.compare_before_label) ?? "Before", afterLabel: str(r.data.compare_after_label) ?? "After" } : undefined,
      diagram: chosen === "none" ? "none" : chosen && DIAGRAMS.includes(chosen) ? chosen : DIAGRAMS[Math.min(i, DIAGRAMS.length - 1)],
      facts: recs(r.data.facts).filter((f) => f.confirmed === true && str(f.label) && str(f.value)).map((f) => ({ label: String(f.label), value: String(f.value) })),
      technologies: rel.list(r.data, "technologies", "technology"), projects: rel.list(r.data, "projects", "project"),
    };
  });
  const build = { live: initialised.has("setting") && sd.build_enabled === true && stages.length >= 2, title: str(sd.build_title), intro: str(sd.build_intro), stages };

  return { finder, build, sources, projects, technologies, techCategories, techTags, industries, projectAliases, mapPlaces, people, leaders, clients, testimonials, regions, settings, faqs, solutions, articles, roles, company, pageSeo, shortAnswers, videoDates, images, slots };
}
