import type { Project } from "@/content/projects";
import type { Technology, TechCategoryDef } from "@/content/technologies";
import type { Person } from "@/content/team";
import type { LeaderInfo } from "@/content/leaders";
import type { Client } from "@/content/clients";
import type { Testimonial } from "@/content/testimonials";
import type { Region, RegionKey } from "@/content/site";
import type { ImageAsset } from "@/content/images";
import type { ContentType } from "@/lib/cms/schema";

export interface SeoFields {
  title?: string;
  description?: string;
  image?: string; // media id
  canonical?: string;
  noindex?: boolean;
}

export interface SiteSettings {
  companyName: string;
  tagline?: string;
  contactEmail: string;
  contactPhone: string;
  social: { linkedin?: string; instagram?: string; x?: string; youtube?: string };
  footerText?: string;
  defaultSeo: SeoFields;
  /** Media id of the approved company-profile PDF. The download shows only when set. */
  companyProfile?: string;
  /** Storage address of the published profile PDF, resolved from the media library. Server-side only: pages link to COMPANY_PROFILE_PATH, which streams it. */
  companyProfileUrl?: string;
  showreelYoutubeId?: string;
  filmYoutubeId?: string;
  showreelMp4Url?: string;
  showreelPoster?: string;
  privacyStatus: "provisional" | "approved";
  /** Owner-supplied wording (optional). Empty means the built-in notice is shown. */
  privacyNotice?: string;
  privacyRetention?: string;
  /** Approved company figures for the homepage (lib/company-figures.ts). Absent unless at least two are visible and approved. */
  companyFigures?: import("@/lib/company-figures").PublicFigures;
  /** robots.txt choices that apply only once indexing is enabled (lib/seo/robots.ts). Defaults: AI search allowed, AI training disallowed. */
  crawlers: { aiSearch: boolean; aiTraining: boolean };
}

export interface Faq { slug: string; question: string; answer: string; category?: string; order: number; /** Where else the question appears (set on the FAQ record): solution slugs, technology slugs, region keys. */ solutions: string[]; technologies: string[]; regions: string[] }
export interface Solution { slug: string; title: string; summary: string; body?: string; benefits: string[]; process: { title: string; body?: string }[]; technologies: string[]; projects: string[]; media: string[]; order: number; featured: boolean; /** Commercial offering this record is (event | centre | permanent), or undefined for a supporting service. */ kind?: string; audience: string[]; applications: string[]; ctaLabel?: string }
export interface Article { slug: string; title: string; excerpt: string; body: string; category?: string; author?: string; publishedOn?: string; cover?: string; technologies: string[]; projects: string[]; featured: boolean; seo: SeoFields; updatedAt?: string }
export interface JobRole { slug: string; title: string; department?: string; location: string; employmentType?: string; description: string; requirements?: string; applyUrl?: string; applyEmail?: string; closesOn?: string; order: number; seo: SeoFields; publishedAt?: string }
export interface CompanySection { slug: string; title: string; body: string; /** Optional story photograph (media id). */ photo?: string; steps: { title: string; body?: string }[] }

export interface RegionContent extends Region {
  /** Contact-page card: optional title, subtitle and photograph (media id) from the CMS. */
  cardTitle?: string;
  cardSubtitle?: string;
  cardImage?: string;
  /** Regional page content (all optional; the page has built-in defaults and hides empty sections). */
  eyebrow?: string;
  headline?: string;
  heroImage?: string;
  video?: import("@/lib/video").VideoSpec;
  storyTitle?: string;
  story?: string;
  facts: { label: string; value: string }[];
  servicesLocal: string[];
  servicesDubai: string[];
  process: { title: string; body?: string }[];
  ctaTitle?: string;
  ctaText?: string;
  intro?: string;
  address?: string;
  capabilities: string[];
  projects: string[];
  /** Phase 3 (all optional, all hidden when empty): highlighted technologies, industries, local people (person slugs), regional photographs. */
  technologies: string[];
  industries: string[];
  team: string[];
  media: string[];
}

/** One stage of Inside the Build (published `build_stage` record, not hidden). Media ids are public images only. */
export interface BuildStage {
  slug: string; title: string; summary: string; body?: string;
  points: { title: string; body?: string }[];
  gallery: { id: string; caption?: string }[];
  video?: import("@/lib/video").VideoSpec;
  videoPoster?: string;
  compare?: { before: string; after: string; beforeLabel: string; afterLabel: string };
  /** Which built-in illustration to draw ("none" = text only). Always labelled as an illustration. */
  diagram: string;
  facts: { label: string; value: string }[];
  technologies: string[]; projects: string[];
}

/** A place the owner added in Site settings: shown on the homepage map with the projects whose location mentions it. */
export interface MapPlaceInput { id: string; name: string; country: string; lon: number; lat: number; precision: "city" | "country"; aliases?: string[] }

export interface SiteContent {
  /** "cms" for each type the CMS is authoritative for; "static" for built-in starter content. */
  sources: Record<ContentType, "cms" | "static">;
  projects: Project[];
  technologies: Technology[];
  techCategories: TechCategoryDef[];
  /** Public secondary tags (published Site settings, retired tags left out). */
  techTags: import("@/content/technologies").TechTagDef[];
  /** The managed industry list (Site settings): key, public name and other spellings. */
  industries: import("@/lib/cms/dictionary").IndustryDef[];
  /** Old project slug -> current slug ("" = ambiguous, do not trust). From enabled redirects only. */
  projectAliases: Record<string, string>;
  mapPlaces: MapPlaceInput[];
  people: Person[];
  leaders: Record<string, LeaderInfo>;
  clients: Client[];
  testimonials: Testimonial[];
  regions: Record<RegionKey, RegionContent>;
  settings: SiteSettings;
  faqs: Faq[];
  solutions: Solution[];
  articles: Article[];
  roles: JobRole[];
  company: Record<string, CompanySection>;
  pageSeo: Record<string, SeoFields>;
  /** Optional "Short answer" text per record (slug -> text): one or two factual sentences for search engines and AI answers. Kept beside the lists so their shapes do not change. */
  shortAnswers: Record<"technology" | "solution" | "region", Record<string, string>>;
  /** Optional "Video publication date" per record (slug -> YYYY-MM-DD), entered by an editor. Only used for VideoObject structured data (lib/seo/jsonld.ts); never guessed. */
  videoDates: Record<"project" | "technology", Record<string, string>>;
  images: Record<string, ImageAsset>;
  /** Image slots chosen in the CMS (slot name -> media id). Empty = use the built-in defaults. */
  slots: Record<string, string>;
  /** Phase 5. The published Experience Finder configuration, or null when no Finder record is published. Whether it is OFFERED is decided by lib/finder.ts finderReadiness. */
  finder: import("@/lib/finder").FinderConfig | null;
  /** Phase 5. Inside the Build: the switch and texts from Site settings, and the published, visible stages in order. `live` = switched on with at least two stages. */
  build: { live: boolean; title?: string; intro?: string; stages: BuildStage[] };
}

export interface PublishedRow {
  item_id: string;
  type: ContentType;
  locale: string;
  slug: string;
  title: string;
  data: Record<string, unknown>;
  sort_order: number;
  featured: boolean;
  version: number;
  published_at: string;
}

export interface MediaRow {
  id: string;
  kind: string;
  status: string;
  storage_path: string;
  width: number | null;
  height: number | null;
  focal_x: number;
  focal_y: number;
  alt: string;
  caption?: string | null;
  credit?: string | null;
  source_url?: string | null;
  licence?: string | null;
  mime?: string | null;
  variants?: number[] | null;
  visibility: string;
}

export type { Project, Technology, Person, LeaderInfo, Client, Testimonial, Region, RegionKey, ImageAsset };
