// Technology inventory. Descriptions paraphrase the Company Profile 2026 Q2.
// No specifications, dimensions, availability or lead times are stated: none are confirmed.

/** A category key. The list itself is editable in the CMS (Site settings), so this is a plain string. */
export type TechCategory = string;
export interface TechCategoryDef { key: string; label: string; blurb: string }

export const TECH_CATEGORIES: TechCategoryDef[] = [
  { key: "kinetic", label: "Kinetic", blurb: "Screens and structures that move with the story." },
  { key: "interactive", label: "Interactive", blurb: "Touch, presence and gesture that put visitors in control." },
  { key: "immersive", label: "Immersive", blurb: "Rooms, tunnels and volumes that surround an audience." },
  { key: "ai", label: "AI", blurb: "Photobooths, assistants and camera systems with intelligence built in." },
  { key: "robotics", label: "Robotics", blurb: "Robotic arms and robots integrated into the experience." },
  { key: "games", label: "Interactive Digital Games", blurb: "Playable experiences that turn visitors into players." },
];

export const catSlug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** The category list from CMS records (label, optional key, blurb). Empty or invalid input gives the built-in list. */
export function resolveTechCategories(records: unknown): TechCategoryDef[] {
  const out: TechCategoryDef[] = [];
  if (Array.isArray(records)) {
    for (const r of records as Record<string, unknown>[]) {
      const label = typeof r?.label === "string" ? r.label.trim() : "";
      if (!label) continue;
      const key = catSlug(typeof r.key === "string" && r.key.trim() ? r.key : label);
      if (!key || out.some((c) => c.key === key)) continue;
      out.push({ key, label, blurb: typeof r.blurb === "string" ? r.blurb.trim() : "" });
    }
  }
  return out.length ? out : TECH_CATEGORIES;
}

/**
 * The categories the public site uses: the published Site settings list once Settings are served from the CMS, otherwise the built-in
 * list (the starter settings carry none). One rule for the public pipeline (assemble.ts) and for publish validation (publish-check.ts).
 */
export function effectiveTechCategories(settingsFromCms: boolean, publishedSiteData: unknown): TechCategoryDef[] {
  const d = settingsFromCms && typeof publishedSiteData === "object" && publishedSiteData !== null ? (publishedSiteData as Record<string, unknown>) : {};
  return resolveTechCategories(d.technology_categories);
}

/** How many technologies sit in each category: on the public site (published copies) and in the CMS (working copies). */
export interface TechCategoryCount { key: string; label: string; inLive: boolean; inWork: boolean; published: number; working: number }
export interface TechCategoryCounts {
  /** Published categories first (public order), then categories that exist only in the working copy of Site settings, then keys in use that are in neither list. */
  rows: TechCategoryCount[];
  /** Records with no category at all. */
  none: { published: number; working: number };
  /** Published records whose live category is fine (in the published list) while their working copy has none or one that is in neither list. */
  uncategorisedDraftOfLive: number;
  /** Published records whose LIVE category is empty or not in the published list (visitors are affected). */
  liveInvalid: number;
}
/**
 * Pure count. `liveCategory` is the category of the published copy, or null when the record is not on the public site;
 * `draftCategory` is the working copy's. Archived records must be left out by the caller. Nothing is guessed or reassigned here.
 */
export function techCategoryCounts(liveCats: readonly TechCategoryDef[], workCats: readonly TechCategoryDef[], techs: readonly { draftCategory: unknown; liveCategory: unknown | null }[]): TechCategoryCounts {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const rows: TechCategoryCount[] = liveCats.map((c) => ({ key: c.key, label: c.label, inLive: true, inWork: workCats.some((w) => w.key === c.key), published: 0, working: 0 }));
  for (const w of workCats) if (!rows.some((r) => r.key === w.key)) rows.push({ key: w.key, label: w.label, inLive: false, inWork: true, published: 0, working: 0 });
  const row = (key: string) => { let r = rows.find((x) => x.key === key); if (!r) { r = { key, label: key, inLive: false, inWork: false, published: 0, working: 0 }; rows.push(r); } return r; };
  const none = { published: 0, working: 0 };
  let uncategorisedDraftOfLive = 0, liveInvalid = 0;
  for (const t of techs) {
    const d = str(t.draftCategory), isLive = t.liveCategory !== null, l = str(t.liveCategory);
    if (d) row(d).working++; else none.working++;
    if (!isLive) continue;
    if (l) row(l).published++; else none.published++;
    const liveOk = !!l && liveCats.some((c) => c.key === l);
    if (!liveOk) liveInvalid++;
    else if (!d || (!liveCats.some((c) => c.key === d) && !workCats.some((c) => c.key === d))) uncategorisedDraftOfLive++;
  }
  return { rows, none, uncategorisedDraftOfLive, liveInvalid };
}

/** A secondary tag. The list is edited in Site settings ("Technology tags"); a technology stores keys, so a rename never breaks a record. */
export interface TechTagDef { key: string; label: string; retired?: boolean }

/** Every tag in a Site settings record, retired ones included, without duplicates. Empty or invalid input gives an empty list (there are no built-in tags). */
export function resolveTechTags(records: unknown): TechTagDef[] {
  const out: TechTagDef[] = [];
  if (Array.isArray(records)) {
    for (const r of records as Record<string, unknown>[]) {
      const label = typeof r?.label === "string" ? r.label.trim() : "";
      if (!label) continue;
      const key = catSlug(typeof r.key === "string" && r.key.trim() ? r.key : label);
      if (!key || out.some((c) => c.key === key || c.label.toLowerCase() === label.toLowerCase())) continue;
      out.push(r.retired === true ? { key, label, retired: true } : { key, label });
    }
  }
  return out;
}
/** The tags visitors can see: the published Site settings list without retired tags. Starter settings carry none. */
export function publicTechTags(settingsFromCms: boolean, publishedSiteData: unknown): TechTagDef[] {
  const d = settingsFromCms && typeof publishedSiteData === "object" && publishedSiteData !== null ? (publishedSiteData as Record<string, unknown>) : {};
  return resolveTechTags(d.technology_tags).filter((t) => !t.retired);
}
const keysOf = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x !== ""))] : []);

export interface TechTagCount { key: string; label: string; state: "live" | "draft" | "retired" | "unknown"; published: number; working: number }
/**
 * Usage of every tag: on the public site (published copies) and in the CMS (working copies). `state`: live = in the published list;
 * draft = only in the working copy of Site settings (publish Site settings to make it public); retired = hidden but kept on records;
 * unknown = a key some record still carries that is in neither list (the tag row was deleted). Archived records are left out by the caller.
 */
export function techTagCounts(liveTags: readonly TechTagDef[], workTags: readonly TechTagDef[], techs: readonly { draftTags: unknown; liveTags: unknown | null }[]): TechTagCount[] {
  const rows: TechTagCount[] = workTags.map((w) => ({ key: w.key, label: w.label, state: w.retired ? "retired" : liveTags.some((l) => l.key === w.key && !l.retired) ? "live" : "draft", published: 0, working: 0 }));
  for (const l of liveTags) if (!rows.some((r) => r.key === l.key)) rows.push({ key: l.key, label: l.label, state: "unknown", published: 0, working: 0 });
  const row = (key: string) => { let r = rows.find((x) => x.key === key); if (!r) { r = { key, label: key, state: "unknown", published: 0, working: 0 }; rows.push(r); } return r; };
  for (const t of techs) {
    for (const k of keysOf(t.draftTags)) row(k).working++;
    if (t.liveTags !== null) for (const k of keysOf(t.liveTags)) row(k).published++;
  }
  return rows;
}

export interface Technology {
  slug: string;
  name: string;
  category: TechCategory;
  summary: string;
  /** Keys of the public (published, not retired) tags this technology carries. */
  tags?: string[];
  /** CMS-only decision content. Every one is optional; the page hides what is empty. */
  interaction?: string;
  howItWorks?: string;
  /** Project types it suits (values of PROJECT_TYPE_OPTS). */
  eventTypes?: string[];
  customisation?: string;
  requirements?: string;
  /** Markets where availability is confirmed (values of MARKET_OPTS). */
  markets?: string[];
  availabilityNote?: string;
  /** Explicitly related technologies (slugs), shown before any suggestion. */
  related?: string[];
  /** Project slugs where the profile records this technology in use. */
  projects: string[];
  /** Full page exists. Others are listed with a "page in preparation" state. */
  detailed?: boolean;
  /** CMS-only fields. */
  description?: string;
  useCases?: string[];
  specs?: { label: string; value: string; unit?: string }[];
  media?: string[];
  /** Photographs of the detail page in order, with captions (empty: `media` is used). */
  gallery?: { id: string; caption?: string }[];
  videos?: { uid?: string; title?: string; video: import("@/lib/video").VideoSpec }[];
  galleryOrder?: string[];
  galleryFraming?: import("@/lib/gallery").Framing[];
  /** Media id of the chosen card cover (CMS field "Card cover / Video poster"). Independent of `video`: it applies with or without one. */
  cover?: string;
  /** One video for the card preview and the full player on the technology page. */
  video?: import("@/lib/video").VideoSpec;
  /** CMS media id of a transparent-background image shown in the homepage showroom instead of the line drawing. */
  showcaseImage?: string;
  /** Optional transparent animated WebP, played only while this exhibit is the selected one. Needs showcaseImage (the resting pose). */
  showcaseAnimation?: string;
  /** Framing shared by the resting image and the animation: size in percent (100 = default) and height offset in percent. */
  showcaseScale?: number;
  showcaseY?: number;
  /** Phase 5: what the Experience Finder may say about this technology (lib/finder.ts). Absent on starter content. */
  finder?: import("@/lib/finder").TechFit;
  /** How the card picture is presented: "photo" or "product"; empty = automatic (see techVisual in lib/demos.ts). */
  cardStyle?: string;
  /** Interactive demonstration: a chosen type (key in lib/demos.ts), a hide switch and optional screen images. */
  demoType?: string;
  demoHidden?: boolean;
  demoMedia?: string[];
  featured?: boolean;
  seo?: import("@/lib/content/types").SeoFields;
}

export const TECHNOLOGIES: Technology[] = [
  {
    slug: "tri-helix",
    name: "Tri-Helix",
    category: "kinetic",
    summary:
      "Rotating triangular screens that stack and turn 360 degrees, forming shapes such as hexagons and cylinders, or joining into an LED wall.",
    projects: ["dubai-air-show", "cityscape", "leap", "global-health-exhibition", "iktva"],
    detailed: true,
  },
  {
    slug: "arc-shift",
    name: "Arc Shift",
    category: "kinetic",
    summary: "A kinetic display creating curved, motion-driven visual transitions.",
    projects: ["whx", "cityscape"],
  },
  {
    slug: "arc-revolve",
    name: "Arc Revolve",
    category: "kinetic",
    summary: "A kinetic display, delivered at the Global Health Exhibition.",
    projects: ["global-health-exhibition"],
  },
  {
    slug: "dna-xs",
    name: "DNA XS",
    category: "kinetic",
    summary: "A display featuring rotating visual elements for dynamic storytelling.",
    projects: ["whx"],
  },
  {
    slug: "triaxis",
    name: "TriAxis Display",
    category: "kinetic",
    summary: "A rotating triangular screen system presenting dynamic content.",
    projects: ["world-defense-show"],
  },
  {
    slug: "sliding-screen",
    name: "Sliding Screen",
    category: "kinetic",
    summary: "A moving-screen interface for guided, dynamic content navigation.",
    projects: ["ifat", "gitex", "leap", "global-health-exhibition"],
  },
  {
    slug: "kinetic-wall-ceiling",
    name: "Kinetic Wall & Ceiling",
    category: "kinetic",
    summary: "Synchronised kinetic surfaces carrying wave-like content through a space.",
    projects: ["money-20-20", "leap", "atm"],
  },
  {
    slug: "touch-and-throw",
    name: "Touch & Throw",
    category: "interactive",
    summary: "Browse on a touchscreen, then swipe to throw content onto a larger display.",
    projects: ["umrah-ziyarah-forum", "cityscape", "cop30", "global-health-exhibition"],
  },
  {
    slug: "circular-dial",
    name: "Circular Dial Interface",
    category: "interactive",
    summary: "A rotary control that drives 3D visuals and data on a synchronised main display.",
    projects: ["idex", "cop30"],
  },
  {
    slug: "transparent-oled",
    name: "Transparent OLED",
    category: "interactive",
    summary: "A 30-inch transparent OLED used for touch exploration and layered content.",
    projects: ["atm", "arab-health", "iktva"],
  },
  {
    slug: "interactive-wall",
    name: "Interactive Wall",
    category: "interactive",
    summary: "Gesture-based, motion-responsive wall graphics and timelines.",
    projects: ["hajj-umrah-exhibition"],
  },
  {
    slug: "interactive-games",
    name: "Interactive Games",
    category: "interactive",
    summary: "Mind-controlled slot car racing, laser maze, reflex and sports challenges.",
    projects: ["f1-jeddah", "games-of-the-future", "f1-etihad"],
  },
  {
    slug: "immersive-room",
    name: "Immersive Room & Tunnel",
    category: "immersive",
    summary: "Surround visuals, sound and spatial design in a room or walk-through tunnel.",
    projects: ["world-future-energy-summit", "aldar-wilds", "chronicles-ahmed-al-maghribi", "dubai-air-show"],
  },
  {
    slug: "holofan",
    name: "HoloFan Display",
    category: "immersive",
    summary: "Fan-based displays producing floating, hologram-style visuals.",
    projects: ["leap", "global-health-exhibition"],
  },
  {
    slug: "holotube",
    name: "RFID Holotube",
    category: "immersive",
    summary: "RFID-enabled Holotube experiences.",
    projects: ["global-health-exhibition"],
  },
  {
    slug: "ar-vr",
    name: "AR / VR Experiences",
    category: "immersive",
    summary: "Augmented and virtual reality, from AR tabletops to VR sports simulations.",
    projects: ["invest-qatar", "fifa-arab-cup", "games-of-the-future"],
  },
  {
    slug: "ai-photobooth",
    name: "AI Photobooth",
    category: "ai",
    summary: "Branded AI photobooths delivered at sports and healthcare events.",
    projects: ["f1-etihad", "fifa-arab-cup", "arab-health"],
  },
  {
    slug: "ai-assistant",
    name: "AI Assistant",
    category: "ai",
    summary: "A lifelike, voice-based assistant that explains content as options are chosen.",
    projects: ["invest-qatar", "cityscape"],
  },
  {
    slug: "ai-camera-tracking",
    name: "AI Camera Tracking",
    category: "ai",
    summary: "Camera systems for visitor tracking and presence-triggered content.",
    projects: ["global-health-exhibition"],
  },
  {
    slug: "robotic-arm",
    name: "Robotic Arm Experiences",
    category: "robotics",
    summary: "Robotic arms integrated with interactive screens and custom tasks.",
    projects: ["chronicles-ahmed-al-maghribi", "cityscape", "global-health-exhibition"],
  },
];

export const techBySlug = (slug: string) => TECHNOLOGIES.find((t) => t.slug === slug);
