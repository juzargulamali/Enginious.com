// The content model. Pure data + small helpers (no server-only imports) so the admin editor and the server share it.
import { parseLogoDisplay } from "@/lib/client-logo";
import { validateFigures } from "../company-figures.ts";
import { parseVideoUrl } from "../video.ts";
import { REF_RE } from "../gallery.ts";
import { DEMOS } from "../demos.ts";
import { cleanRefIds, REF_IDS_KEY } from "./refs.ts";
import { COUNTRY_OPTIONS } from "../../content/countries.ts";
// Every content item is a row in public.content_items: title + slug + a `draft` JSON object whose shape is defined here.
// Keys that start with "_" are internal (approval flags, notes); the database strips them from the public snapshot.

export const CONTENT_TYPES = [
  "project", "technology", "solution", "company_section", "person", "region", "client", "testimonial", "article", "role", "faq", "setting", "page_seo", "build_stage", "finder",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export type FieldType =
  | "text" | "textarea" | "markdown" | "number" | "boolean" | "select" | "multiselect" | "date" | "url" | "email"
  | "media" | "mediaList" | "ref" | "refs" | "strings" | "records" | "logo_display";

export interface Option { value: string; label: string }

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  help?: string;
  placeholder?: string;
  /** Options come from a live list edited elsewhere in the CMS (the editor page fills `options`); any slug-like value is accepted when saving. */
  optionsFrom?: "tech_categories" | "tech_tags" | "finder_events" | "finder_objectives" | "finder_preferences";
  /** Not needed to publish, but the public page is noticeably better with it. Shown as "recommended" in the editor; never blocks. */
  recommended?: boolean;
  /** Required to PUBLISH (saving a draft may leave it empty). */
  required?: boolean;
  /** Text length, or the largest allowed value for a number. */
  max?: number;
  /** Smallest allowed value for a number. */
  min?: number;
  /** A video address: YouTube or a direct https video file (validated by parseVideoUrl). */
  video?: boolean | "file";
  options?: Option[];
  /** Existing values offered while typing (free text stays allowed). Filled by the editor page. */
  suggestions?: string[];
  refType?: ContentType;
  mediaKind?: "image" | "logo" | "document";
  fields?: Field[]; // for records
  /** Most rows a records field keeps (default 40). */
  maxRows?: number;
  /** Shown only to staff, never public (key must start with "_"). */
  internal?: boolean;
  /** Server-owned bookkeeping the editor never shows as an input (a stable id, an approval flag). The server decides its value on every save. */
  hidden?: boolean;
  group?: string;
}

export interface TypeDef {
  type: ContentType;
  label: string;
  plural: string;
  description: string;
  titleLabel: string;
  fields: Field[];
  /** Public URL of an item (null = not a page of its own). */
  path: ((slug: string) => string) | null;
  orderable: boolean;
  featurable: boolean;
  /** What "featured" means for this type, when it is more specific than "Featured" (shown on the list and in the editor). */
  featureLabel?: string;
  /** Fixed set of slugs managed by the system (settings, page SEO): no new slugs. */
  fixedSlugs?: string[];
  /** Columns shown in the list besides title/status. */
  listKeys?: string[];
  seo?: boolean;
}

const seo = (): Field[] => [
  { key: "seo_title", label: "Search title", type: "text", max: 70, group: "Search and sharing", help: "Optional. Leave empty to use the page title. Around 50 to 60 characters works best." },
  { key: "seo_description", label: "Search description", type: "textarea", max: 170, group: "Search and sharing", help: "Optional. One or two plain sentences, up to about 160 characters." },
  { key: "seo_image", label: "Sharing image", type: "media", mediaKind: "image", group: "Search and sharing", help: "Shown when the page is shared. Landscape, ideally 1200 x 630." },
  { key: "seo_canonical", label: "Canonical path override", type: "text", max: 200, group: "Search and sharing", placeholder: "/work/example", help: "Rarely needed. Must start with / and point at another page of this site." },
  { key: "seo_noindex", label: "Hide from search engines", type: "boolean", group: "Search and sharing", help: "Keeps this page out of the sitemap and adds a noindex tag, even after launch." },
];

const REGION_OPTS: Option[] = [{ value: "uae", label: "UAE" }, { value: "ksa", label: "Saudi Arabia" }, { value: "international", label: "International" }];
export const TECH_CATEGORY_OPTS: Option[] = [
  { value: "kinetic", label: "Kinetic" }, { value: "interactive", label: "Interactive" }, { value: "immersive", label: "Immersive" },
  { value: "ai", label: "AI" }, { value: "robotics", label: "Robotics" },
];
export const DEPT_OPTS: Option[] = [
  { value: "leadership", label: "Leadership" }, { value: "engineering", label: "Engineering" }, { value: "creative", label: "Creative" },
  { value: "software", label: "Software" }, { value: "delivery", label: "Delivery" }, { value: "business", label: "Business" },
];
export const RELATIONSHIP_OPTS: Option[] = [
  { value: "unconfirmed", label: "Not confirmed (name only)" }, { value: "direct", label: "Direct client" }, { value: "agency", label: "Client served through an agency" },
  { value: "partner", label: "Agency or partner" }, { value: "end_brand", label: "End brand (the work was commissioned by someone else)" },
];
/** Relationships that say something about a commercial link, so they need approval and approved wording before they go public. */
export const CONFIRMED_RELATIONSHIPS = ["direct", "agency", "partner", "end_brand"] as const;
/** What kind of work a project is. Shared by projects, technologies ("suitable for") and solutions ("this offering"), so the three can be matched. */
export const PROJECT_TYPE_OPTS: Option[] = [
  { value: "event", label: "Event or exhibition" }, { value: "activation", label: "Brand activation" },
  { value: "centre", label: "Experience centre" }, { value: "permanent", label: "Permanent installation" },
];
export const MARKET_OPTS: Option[] = [{ value: "uae", label: "UAE" }, { value: "ksa", label: "Saudi Arabia" }, { value: "europe", label: "Europe" }, { value: "international", label: "Other countries" }];
const CARD_STYLE_OPTS: Option[] = [{ value: "photo", label: "Photograph (fills the frame)" }, { value: "product", label: "Product cut-out (shown whole on a stage)" }];
const DEMO_TYPE_OPTS: Option[] = DEMOS.map((d) => ({ value: d.key, label: d.label }));
const OFFICE_OPTS: Option[] = [{ value: "uae", label: "UAE page" }, { value: "ksa", label: "Saudi Arabia page" }, { value: "europe", label: "Europe page" }];

const SPACE_FIT_OPTS: Option[] = [{ value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }];
/** Illustrative line drawings for Inside the Build (components/build/StageDiagram.tsx). Always labelled as an illustration. */
export const BUILD_DIAGRAM_OPTS: Option[] = [
  { value: "concept", label: "Concept sketch" }, { value: "engineering", label: "Engineering drawing" }, { value: "fabrication", label: "Fabrication and assembly" }, { value: "software", label: "Software and content" },
  { value: "integration", label: "Hardware and software integration" }, { value: "installation", label: "Installation on site" }, { value: "delivered", label: "Delivered experience" }, { value: "none", label: "No illustration" },
];
const finderOptionFields = (extra: Field[]): Field[] => [
  { key: "label", label: "Answer shown to visitors", type: "text", required: true, max: 60 },
  { key: "key", label: "Key (optional)", type: "text", max: 40 },
  ...extra,
  { key: "why", label: "Reason shown on a confirmed match (optional)", type: "text", max: 160, placeholder: "Draws a crowd from across the hall" },
  { key: "neutral", label: "Applies no rule (for example Not sure, No preference)", type: "boolean" },
  { key: "hidden", label: "Hidden from visitors", type: "boolean" },
];

export const TYPE_DEFS: Record<ContentType, TypeDef> = {
  project: {
    type: "project", label: "Project", plural: "Projects and case studies", titleLabel: "Project title",
    description: "Delivered projects. Appears on Work, the homepage reel, technology pages and the map.",
    path: (s) => `/work/${s}`, orderable: true, featurable: true, seo: true, listKeys: ["client", "year"],
    fields: [
      { key: "client", label: "Client (as shown)", type: "text", max: 160, group: "Basics", help: "Exactly as the client may be named publicly." },
      { key: "client_attribution", label: "Approved attribution wording", type: "text", max: 200, group: "Basics", placeholder: "Delivered for X through agency Y", help: "Use only wording the client has approved. Leave empty if unconfirmed." },
      { key: "_attribution_approved", label: "Attribution approved by the client", type: "boolean", internal: true, group: "Basics", help: "Internal. Not shown publicly." },
      { key: "event", label: "Event or venue", type: "text", max: 160, group: "Basics" },
      { key: "location", label: "Location", type: "text", max: 120, group: "Basics", placeholder: "Dubai, UAE" },
      { key: "countries", label: "Countries (optional)", type: "multiselect", options: COUNTRY_OPTIONS, group: "Basics", help: "Where the project was delivered. Tick every country for a roadshow or multi-country project: it then appears under each of them on the Work page. Leave empty when the Location already ends with the country (\"Dubai, UAE\") or lists only countries (\"UAE, Qatar, Oman\"): those are read automatically. Location stays the text visitors see." },
      { key: "region", label: "Region", type: "select", options: REGION_OPTS, group: "Basics" },
      { key: "year", label: "Year", type: "number", group: "Basics" },
      { key: "sector", label: "Industry (sector)", type: "text", max: 80, group: "Basics", recommended: true, help: "The client's industry, for example Healthcare. Used by the Industry filter on the Work page. Use a name from the industry list (CMS > Industries); another spelling listed there is shown publicly under the list's name." },
      { key: "project_type", label: "Project type", type: "select", options: PROJECT_TYPE_OPTS, group: "Basics", recommended: true, help: "Used by the Project type filter on the Work page and to suggest similar projects and suitable technologies." },
      { key: "partner_attribution", label: "Agency or partner credit (approved wording)", type: "text", max: 200, group: "Basics", placeholder: "In partnership with agency Y", help: "Optional. Shown on the project page only when the approval below is ticked. Leave empty unless the agency or partner has agreed to be named." },
      { key: "_partner_approved", label: "Agency or partner credit approved", type: "boolean", internal: true, group: "Basics", help: "Internal. Required to publish a credit." },
      { key: "summary", label: "Summary", type: "textarea", required: true, max: 400, group: "Story", help: "One or two plain sentences. This is the project overview: a simple project page needs nothing else." },
      { key: "challenge", label: "The challenge", type: "markdown", group: "Story", help: "Optional. What the client needed. Every section below is optional and appears on the page only when it has text." },
      { key: "concept", label: "The creative concept", type: "markdown", group: "Story" },
      { key: "solution", label: "The engineering solution", type: "markdown", group: "Story" },
      { key: "experience", label: "The visitor experience", type: "markdown", group: "Story" },
      { key: "scope", label: "Enginious scope of delivery", type: "strings", max: 120, group: "Story", help: "Short phrases, one per item, for example Concept design, Software, Fabrication, On-site operation. Only what Enginious actually delivered." },
      { key: "execution", label: "Installation and execution", type: "markdown", group: "Story" },
      { key: "technologies", label: "Technologies used", type: "refs", refType: "technology", group: "Links", recommended: true, help: "This is the one place to record which technologies a project used. Each technology's page then lists the project automatically; nothing needs to be repeated there." },
      { key: "related", label: "Related projects (optional)", type: "refs", refType: "project", group: "Links", help: "Optional. Projects picked here are shown first under Related projects. When empty, similar published projects are suggested from shared technologies, industry, project type and region." },
      { key: "case_study", label: "Show as a case study", type: "boolean", group: "Links", help: "Every published project has its own page. This only adds the Case study label and wording." },
      { key: "video_url", label: "Main video (YouTube, Google Drive or direct video file)", type: "url", video: true, group: "Experience gallery", help: "One link used for both the card preview and the full player on the page. YouTube (public or unlisted), a Google Drive file link (shared as Anyone with the link; plays in the full player on the page, cards show the poster and no automatic preview unless you add a separate preview file), or a direct https link to a .mp4 / .webm file. SharePoint and OneDrive sharing pages do not work. Leave empty for no video." },
      { key: "video_preview_start", label: "Card preview start (seconds)", type: "number", min: 0, max: 36000, group: "Experience gallery", help: "Where the card preview begins. Default 0. The full player is not affected." },
      { key: "video_preview_seconds", label: "Card preview length (seconds)", type: "number", min: 3, max: 60, group: "Experience gallery", help: "How long the preview plays before it repeats. Default 10. Note: this limits what is shown, not what the browser may download." },
      { key: "video_poster", label: "Card cover / Video poster", type: "media", mediaKind: "image", group: "Experience gallery", help: "Optional. The picture on the listing card, and the still shown before the video plays. It works without a video: a record with no Main video still shows this picture on its card (with no Play button). The image must be public in Media. If empty, the first public image in the media list is used, then the YouTube or Google Drive thumbnail, then the branded text panel." },
      { key: "video_preview_url", label: "Separate preview video (advanced, optional)", type: "url", video: "file", group: "Experience gallery", help: "Optional. A short direct video file used only for the card preview (never required)." },
      { key: "video_date", label: "Video publication date (optional)", type: "date", group: "Experience gallery", help: "Optional. The date this video was first published (for example its YouTube upload date). Enter it only when you know it; never estimate. With this date, a Main video and a public Card cover / Video poster, the page describes the video to search engines in its structured data. Without any one of them it does not. This does not guarantee a video result in search." },
      { key: "gallery", label: "Photo gallery", type: "records", group: "Experience gallery", maxRows: 150, recommended: true, help: "The photographs on the project page, in this order (use the arrows to reorder). Each opens full screen. Only authentic project photographs, set to Public in Media. The focal point of each photograph is set in Media. The card cover is chosen separately, under Video.",
        fields: [
          { key: "image", label: "Photograph", type: "media", mediaKind: "image" },
          { key: "caption", label: "Caption (optional)", type: "text", max: 200 },
        ] },
      { key: "media", label: "Project media (earlier list)", type: "mediaList", mediaKind: "image", group: "Experience gallery", help: "The earlier, caption-free list. Used for the page only when the Photo gallery above is empty; the first public image here is also the card cover when no Card cover is chosen." },
      { key: "videos", label: "More videos", type: "records", group: "Experience gallery", maxRows: 40, help: "Optional. Further approved videos shown with the gallery. The Main video (under Video) stays the hero. One video plays at a time.",
        fields: [
          { key: "uid", label: "Id", type: "text", max: 16, hidden: true },
          { key: "title", label: "Title", type: "text", max: 120 },
          { key: "video_url", label: "Video (YouTube, Google Drive or direct video file)", type: "url", video: true },
          { key: "video_poster", label: "Poster image (optional)", type: "media", mediaKind: "image" },
        ] },
      { key: "gallery_order", label: "Experience gallery order", type: "records", hidden: true, maxRows: 150, group: "Experience gallery",
        fields: [{ key: "ref", label: "Item", type: "text", max: 90 }] },
      { key: "gallery_framing", label: "Experience gallery framing", type: "records", hidden: true, maxRows: 150, group: "Experience gallery",
        fields: [
          { key: "ref", label: "Item", type: "text", max: 90 },
          { key: "format", label: "Format", type: "select", options: [{ value: "auto", label: "Automatic" }, { value: "portrait", label: "Portrait 9:16" }, { value: "landscape", label: "Landscape 16:9" }, { value: "square", label: "Square 1:1" }, { value: "original", label: "Match poster" }] },
          { key: "poster", label: "Film poster for this gallery", type: "media", mediaKind: "image" },
          { key: "fit", label: "Display", type: "select", options: [{ value: "auto", label: "Automatic" }, { value: "fit", label: "Fit" }, { value: "fill", label: "Fill" }] },
          { key: "fx", label: "Focal point across", type: "number", min: 0, max: 1 },
          { key: "fy", label: "Focal point down", type: "number", min: 0, max: 1 },
          { key: "alt", label: "Description for this use", type: "text", max: 300 },
          { key: "caption", label: "Caption for this use", type: "text", max: 200 },
          { key: "seconds", label: "Film length (seconds)", type: "number", min: 1, max: 36000 },
        ] },
      { key: "results", label: "Results and impact (text)", type: "markdown", group: "Results and impact", help: "Optional. Confirmed results in words. Never estimate." },
      { key: "outcomes", label: "Verified figures", type: "records", group: "Results and impact", help: "Optional figures such as installations, activations, countries covered, visitors engaged or event duration. Only results that have been confirmed; a figure must be marked verified to publish. Leave the list empty when nothing is confirmed.",
        fields: [
          { key: "label", label: "What was measured", type: "text", max: 120, placeholder: "Visitors engaged" },
          { key: "value", label: "Figure", type: "text", max: 120, placeholder: "12,000" },
          { key: "source", label: "Public source line (optional, shown beside the figure)", type: "text", max: 160 },
          { key: "verified", label: "Verified", type: "boolean" },
        ] },
      { key: "_evidence", label: "Evidence for the results (internal)", type: "textarea", internal: true, max: 2000, group: "Results and impact", help: "Internal. Where each figure comes from (an email, a report, who confirmed it). Never shown publicly." },
      ...seo(),
    ],
  },
  technology: {
    type: "technology", label: "Technology", plural: "Technologies", titleLabel: "Technology name",
    description: "The technologies Enginious builds. Appears in the showroom, on technology pages and in enquiries.",
    path: (s) => `/technologies/${s}`, orderable: true, featurable: true, featureLabel: "In the homepage showroom", seo: true, listKeys: ["category"],
    fields: [
      { key: "category", label: "Category", type: "select", required: true, options: TECH_CATEGORY_OPTS, optionsFrom: "tech_categories", group: "Basics", help: "Categories are managed in Site settings, under Technology categories. A category is required to publish, and it must be in the published category list. Saving a draft without one is allowed." },
      { key: "summary", label: "Summary", type: "textarea", required: true, max: 400, group: "Basics" },
      { key: "short_answer", label: "Short answer: what it is", type: "textarea", max: 320, group: "Basics", help: "Optional. What this technology is, in one or two plain factual sentences, as you would answer someone who asked. Shown as text on the technology page and used as the search description when none is set. Search engines and AI assistants may use a short direct answer; nothing guarantees that they do. Confirmed facts only." },
      { key: "tags", label: "Tags", type: "multiselect", optionsFrom: "tech_tags", group: "Basics", recommended: true, help: "Secondary labels such as Sports, Photography or Simulation. A technology keeps one Category and can carry several tags. Visitors can search and filter the Technologies page by them, and they drive the related technologies suggestions. Tags are managed centrally under Technology tags." },
      { key: "detailed", label: "Mark as a fully written page", type: "boolean", group: "Basics", help: "Every published technology has its own page. This only records that the page text is complete; it does not turn the page on or off." },
      { key: "description", label: "What it does", type: "markdown", group: "Content", recommended: true, help: "The main description. Every section in this group is optional and appears on the page only when it has content." },
      { key: "interaction", label: "How visitors interact with it", type: "markdown", group: "Content" },
      { key: "how_it_works", label: "How it works", type: "markdown", group: "Content" },
      { key: "use_cases", label: "Ideal applications", type: "strings", group: "Content", help: "Short phrases, one per item." },
      { key: "event_types", label: "Suitable for", type: "multiselect", options: PROJECT_TYPE_OPTS, group: "Content", help: "The kinds of project this technology suits. Shown on the page and used to list it on the matching Solutions section." },
      { key: "customisation", label: "Customisation possibilities", type: "markdown", group: "Content" },
      { key: "specs", label: "Technical specifications", type: "records", group: "Specifications and requirements", help: "Optional. Only specifications Enginious has confirmed; each must be marked confirmed to publish. Never estimate a dimension, weight, capacity or performance figure.",
        fields: [
          { key: "label", label: "Specification", type: "text", max: 80, placeholder: "Footprint" },
          { key: "value", label: "Value", type: "text", max: 120, placeholder: "3 x 2" },
          { key: "unit", label: "Unit (optional)", type: "text", max: 20, placeholder: "m" },
          { key: "confirmed", label: "Confirmed", type: "boolean" },
        ] },
      { key: "requirements", label: "Space and installation requirements", type: "markdown", group: "Specifications and requirements", help: "Optional. Confirmed requirements only (space, power, network, set-up time)." },
      { key: "markets", label: "Available in", type: "multiselect", options: MARKET_OPTS, group: "Specifications and requirements", help: "Optional. Tick only markets where availability is confirmed. Empty shows nothing." },
      { key: "availability_note", label: "Availability note", type: "text", max: 200, group: "Specifications and requirements", help: "Optional. One confirmed sentence, for example about lead time. Never estimate." },
      { key: "projects", label: "Related projects (optional extra)", type: "refs", refType: "project", group: "Links", help: "Usually leave empty. A project lists its technologies in its own record (Technologies used), and this page then shows that project automatically. Add a project here only when it should appear on this page without being listed on the project." },
      { key: "related", label: "Related technologies (optional)", type: "refs", refType: "technology", group: "Links", help: "Optional. Technologies picked here are shown first. When empty, published technologies that share tags or the category are suggested." },
      { key: "showcase_image", label: "Showroom image (transparent background)", type: "media", mediaKind: "image", group: "Showroom", help: "The resting pose, shown in the homepage showroom and on the Technologies page in place of the line drawing. Use a PNG or WebP with a transparent background (a JPEG cannot be transparent), and choose an image whose Visibility is Public. PNG or WebP with a transparent background, the product only, about 1200 px wide with a little empty space around it. Leave empty to keep the line drawing." },
      { key: "showcase_animation", label: "Showroom animation (optional, transparent animated WebP)", type: "media", mediaKind: "image", group: "Showroom", help: "Optional. Plays only while this technology is the selected one in the centre; neighbours and reduced-motion visitors see the resting pose. Animated WebP only (not GIF or APNG), same framing as the resting image, up to 4 MB uploaded, 1200 px wide, 240 frames, 3.5 MB after processing. It loops for as long as the exhibit stays selected; it cannot hold the last frame or play backwards." },
      { key: "showcase_scale", label: "Showroom size (%)", type: "number", min: 50, max: 150, group: "Showroom", help: "Optional. 100 is the default. The same value is used for the resting image and the animation, so switching never jumps." },
      { key: "showcase_y", label: "Showroom height offset (%)", type: "number", min: -20, max: 20, group: "Showroom", help: "Optional. Moves the product up (positive) or down (negative) on its podium. 0 is the default." },
      { key: "video_url", label: "Main video (YouTube, Google Drive or direct video file)", type: "url", video: true, group: "Experience gallery", help: "One link used for both the card preview and the full player on the page. YouTube (public or unlisted), a Google Drive file link (shared as Anyone with the link; plays in the full player on the page, cards show the poster and no automatic preview unless you add a separate preview file), or a direct https link to a .mp4 / .webm file. SharePoint and OneDrive sharing pages do not work. Leave empty for no video." },
      { key: "video_preview_start", label: "Card preview start (seconds)", type: "number", min: 0, max: 36000, group: "Experience gallery", help: "Where the card preview begins. Default 0. The full player is not affected." },
      { key: "video_preview_seconds", label: "Card preview length (seconds)", type: "number", min: 3, max: 60, group: "Experience gallery", help: "How long the preview plays before it repeats. Default 10. Note: this limits what is shown, not what the browser may download." },
      { key: "video_poster", label: "Card cover / Video poster", type: "media", mediaKind: "image", group: "Experience gallery", help: "Optional. The picture on the listing card, and the still shown before the video plays. It works without a video: a record with no Main video still shows this picture on its card (with no Play button). The image must be public in Media. If empty, the first public image in the media list is used, then the YouTube or Google Drive thumbnail, then the branded text panel." },
      { key: "video_preview_url", label: "Separate preview video (advanced, optional)", type: "url", video: "file", group: "Experience gallery", help: "Optional. A short direct video file used only for the card preview (never required)." },
      { key: "video_date", label: "Video publication date (optional)", type: "date", group: "Experience gallery", help: "Optional. The date this video was first published (for example its YouTube upload date). Enter it only when you know it; never estimate. With this date, a Main video and a public Card cover / Video poster, the page describes the video to search engines in its structured data. Without any one of them it does not. This does not guarantee a video result in search." },
      { key: "media", label: "Media", type: "mediaList", mediaKind: "image", group: "Experience gallery", recommended: true, help: "Photographs of this technology in use. The first public image is the catalogue card picture when no Card cover is chosen (under Video), and the rest appear on the technology page. Landscape, at least 1600 px wide." },
      { key: "gallery", label: "Photo gallery", type: "records", group: "Experience gallery", maxRows: 150, help: "Photographs of this technology in order, each with an optional caption. Empty: the earlier Media list is used.",
        fields: [
          { key: "image", label: "Photograph", type: "media", mediaKind: "image" },
          { key: "caption", label: "Caption (optional)", type: "text", max: 200 },
        ] },
      { key: "videos", label: "More videos", type: "records", group: "Experience gallery", maxRows: 40, help: "Optional. Further approved videos shown with the gallery. The Main video stays first. One video plays at a time.",
        fields: [
          { key: "uid", label: "Id", type: "text", max: 16, hidden: true },
          { key: "title", label: "Title", type: "text", max: 120 },
          { key: "video_url", label: "Video (YouTube, Google Drive or direct video file)", type: "url", video: true },
          { key: "video_poster", label: "Poster image (optional)", type: "media", mediaKind: "image" },
        ] },
      { key: "gallery_order", label: "Experience gallery order", type: "records", hidden: true, maxRows: 150, group: "Experience gallery",
        fields: [{ key: "ref", label: "Item", type: "text", max: 90 }] },
      { key: "gallery_framing", label: "Experience gallery framing", type: "records", hidden: true, maxRows: 150, group: "Experience gallery",
        fields: [
          { key: "ref", label: "Item", type: "text", max: 90 },
          { key: "format", label: "Format", type: "select", options: [{ value: "auto", label: "Automatic" }, { value: "portrait", label: "Portrait 9:16" }, { value: "landscape", label: "Landscape 16:9" }, { value: "square", label: "Square 1:1" }, { value: "original", label: "Match poster" }] },
          { key: "poster", label: "Film poster for this gallery", type: "media", mediaKind: "image" },
          { key: "fit", label: "Display", type: "select", options: [{ value: "auto", label: "Automatic" }, { value: "fit", label: "Fit" }, { value: "fill", label: "Fill" }] },
          { key: "fx", label: "Focal point across", type: "number", min: 0, max: 1 },
          { key: "fy", label: "Focal point down", type: "number", min: 0, max: 1 },
          { key: "alt", label: "Description for this use", type: "text", max: 300 },
          { key: "caption", label: "Caption for this use", type: "text", max: 200 },
          { key: "seconds", label: "Film length (seconds)", type: "number", min: 1, max: 36000 },
        ] },
      { key: "card_style", label: "Card picture presentation", type: "select", options: CARD_STYLE_OPTS, group: "Media", help: "How the card picture is shown in the catalogue, the brief and at the top of the page. Automatic suits almost everything: a photograph fills the frame, the transparent Showroom image is shown whole on a stage. Choose Product cut-out for a transparent picture used as Card cover, or Photograph to force a fill." },
      { key: "demo_type", label: "Interactive demonstration", type: "select", options: DEMO_TYPE_OPTS, group: "Interactive demonstration", help: "Optional. A small conceptual demonstration on the technology page, labelled as an illustration. Automatic shows the matching demonstration where one exists for this technology and nothing otherwise. Choose a type only when it truly matches how the product behaves." },
      { key: "demo_hidden", label: "Hide the interactive demonstration", type: "boolean", group: "Interactive demonstration", help: "Turns the demonstration off for this technology, whatever the type above says." },
      { key: "demo_media", label: "Demonstration images (optional)", type: "mediaList", mediaKind: "image", group: "Interactive demonstration", help: "Optional. Approved content shown on the screens of the demonstration (up to three, landscape, public in Media). Empty uses the built-in abstract graphics." },
      { key: "fit_events", label: "Suitable kinds of project", type: "multiselect", optionsFrom: "finder_events", group: "Experience finder", help: "Tick only what Enginious is confident about. The Experience Finder recommends this technology, as a confirmed match, to a visitor who chooses one of these. Leave everything in this group empty when unsure: an empty answer means not recorded, and the Finder never treats it as suitable. The answers themselves are managed under Experience Finder." },
      { key: "fit_objectives", label: "Objectives it serves well", type: "multiselect", optionsFrom: "finder_objectives", group: "Experience finder", help: "What a client usually wants to achieve with it. Tick the two or three it is genuinely strong at, not everything it could do." },
      { key: "fit_preferences", label: "Kind of experience", type: "multiselect", optionsFrom: "finder_preferences", group: "Experience finder", help: "How visitors experience it." },
      { key: "fit_spaces", label: "Space sizes it suits", type: "multiselect", options: SPACE_FIT_OPTS, group: "Experience finder", help: "Tick every size it suits. When at least one is ticked, the Finder leaves this technology out for a visitor who chose a size that is not ticked. Empty means not recorded: it is neither recommended for a size nor left out." },
      { key: "min_width", label: "Minimum width (metres)", type: "number", min: 0.1, max: 1000, group: "Experience finder", help: "Optional. Only a figure Enginious has confirmed. Used only when a visitor enters their own dimensions. Never estimate." },
      { key: "min_depth", label: "Minimum depth (metres)", type: "number", min: 0.1, max: 1000, group: "Experience finder" },
      { key: "min_height", label: "Minimum height (metres)", type: "number", min: 0.1, max: 1000, group: "Experience finder" },
      { key: "min_space_confirmed", label: "Minimum space confirmed", type: "boolean", group: "Experience finder", help: "Tick when the minimum figures above are confirmed. Required to publish a minimum; without it the figures are ignored." },
      { key: "pairs_with", label: "Works well with (curated combinations)", type: "refs", refType: "technology", group: "Experience finder", help: "Optional. Technologies Enginious recommends combining with this one. The link works in both directions, so record it on one of the two." },
      { key: "avoid_with", label: "Do not recommend together with", type: "refs", refType: "technology", group: "Experience finder", help: "Optional. Technologies that should not be suggested alongside this one. Works in both directions." },
      { key: "finder_why", label: "Why we recommend it (optional)", type: "text", max: 200, group: "Experience finder", help: "One plain sentence shown under this technology in Finder results. No figures or promises." },
      { key: "finder_hidden", label: "Never recommend in the Experience Finder", type: "boolean", group: "Experience finder", help: "The technology stays in the catalogue; the Finder simply never suggests it." },
      ...seo(),
    ],
  },
  solution: {
    type: "solution", label: "Solution", plural: "Solutions and services", titleLabel: "Service name",
    description: "What clients can commission. Appears on the Solutions page.",
    path: null, orderable: true, featurable: true, seo: false, listKeys: [],
    fields: [
      { key: "summary", label: "Summary", type: "textarea", required: true, max: 400, group: "Basics" },
      { key: "short_answer", label: "Short answer: what this service is", type: "textarea", max: 320, group: "Basics", help: "Optional. What a client gets, in one or two plain factual sentences. Shown as text under the summary on the Solutions page and in the page's structured data. Leave empty if the Summary already says it plainly." },
      { key: "body", label: "Description", type: "markdown", group: "Basics" },
      { key: "kind", label: "Commercial offering", type: "select", options: PROJECT_TYPE_OPTS.filter((o) => o.value !== "activation").map((o) => (o.value === "event" ? { value: "event", label: "Events, exhibitions and brand activations" } : o.value === "centre" ? { value: "centre", label: "Experience centres" } : { value: "permanent", label: "Permanent installations" })), group: "Basics", help: "Set this on the three main offerings (one record each). Such a record is shown first on the Solutions page, is where the homepage capability card leads, and automatically lists matching projects and technologies. Leave empty for supporting services." },
      { key: "benefits", label: "What we offer", type: "strings", group: "Content" },
      { key: "audience", label: "Who it is for", type: "strings", max: 160, group: "Content", help: "Short phrases, for example Exhibitors and event agencies." },
      { key: "applications", label: "Typical applications", type: "strings", max: 160, group: "Content" },
      { key: "process", label: "Delivery process", type: "records", group: "Content", fields: [{ key: "title", label: "Step", type: "text", max: 80 }, { key: "body", label: "What happens", type: "textarea", max: 300 }] },
      { key: "cta_label", label: "Enquiry button text (optional)", type: "text", max: 60, group: "Content", placeholder: "Discuss a permanent installation" },
      { key: "technologies", label: "Relevant technologies", type: "refs", refType: "technology", group: "Links", help: "Optional. Picked technologies are shown first. For a commercial offering, technologies marked Suitable for it are added automatically." },
      { key: "projects", label: "Relevant projects", type: "refs", refType: "project", group: "Links", help: "Optional. Picked projects are shown first. For a commercial offering, published projects of the matching Project type are added automatically." },
      { key: "media", label: "Media", type: "mediaList", mediaKind: "image", group: "Media" },
    ],
  },
  company_section: {
    type: "company_section", label: "Company section", plural: "Company story, mission, vision and process", titleLabel: "Heading",
    description: "Text blocks on the Company page: story, mission, vision and process.",
    path: null, orderable: true, featurable: false, seo: false,
    fields: [
      { key: "body", label: "Text", type: "markdown", required: true, group: "Content" },
      { key: "steps", label: "Steps (process section) or milestones (story section)", type: "records", group: "Content", help: "Process: the stages, in order. Story: optional milestones for the timeline; put a verified year or short phrase in the first box. Leave empty for no timeline.", fields: [{ key: "title", label: "Step, or year / phrase for a milestone", type: "text", max: 60 }, { key: "body", label: "What happens", type: "textarea", max: 200 }] },
      { key: "photo", label: "Story photograph (story section)", type: "media", mediaKind: "image", group: "Content", help: "Optional. A real, wide photograph of the team or workshop (about 3:2, 1800 px or more). Shown beside the story. Without one the story simply runs full width." },
      { key: "_note", label: "Internal note", type: "textarea", internal: true, group: "Content" },
    ],
  },
  person: {
    type: "person", label: "Person", plural: "People", titleLabel: "Full name",
    description: "Team members. Appears in the team gallery, on the Company page and in leadership.",
    path: null, orderable: true, featurable: true, seo: false, listKeys: ["role", "department"],
    fields: [
      { key: "role", label: "Role", type: "text", required: true, max: 120, group: "Basics" },
      { key: "department", label: "Department", type: "select", required: true, options: DEPT_OPTS, group: "Basics" },
      { key: "leadership", label: "Leadership team", type: "boolean", group: "Basics" },
      { key: "portrait", label: "Portrait", type: "media", mediaKind: "image", group: "Basics", help: "Real, supplied photographs only. Preview portraits are labelled as previews." },
      { key: "bio", label: "Biography", type: "markdown", group: "Profile" },
      { key: "responsibilities", label: "Responsibilities", type: "strings", group: "Profile" },
      { key: "message", label: "Message (leadership)", type: "markdown", group: "Leadership message", help: "Stays private until you tick approval below." },
      { key: "_message_approved", label: "Message approved by this person", type: "boolean", internal: true, group: "Leadership message", help: "Internal. The message is published only when this is ticked." },
    ],
  },
  region: {
    type: "region", label: "Region", plural: "Regions and offices", titleLabel: "Office name",
    description: "Dubai headquarters, Riyadh branch and the European branch in Poznań, Poland. Slugs are fixed: uae, ksa, europe.",
    path: null, orderable: true, featurable: false, seo: false, fixedSlugs: ["uae", "ksa", "europe"], listKeys: ["role_label"],
    fields: [
      { key: "role_label", label: "Role", type: "text", required: true, max: 80, group: "Basics", placeholder: "Global Headquarters" },
      { key: "city", label: "City", type: "text", max: 80, group: "Basics", help: "Leave empty until the city is confirmed." },
      { key: "intro", label: "Introduction", type: "markdown", group: "Basics" },
      { key: "short_answer", label: "Short answer: what this office delivers", type: "textarea", max: 320, group: "Basics", help: "Optional. One or two plain factual sentences about what this office does and for whom. Once published it is shown as text on the regional page, above the office story, and is used as the page's search description when Page search settings has none, and in its structured data. Leave empty to show nothing. Confirmed facts only: add local capabilities when they are confirmed." },
      { key: "card_title", label: "Contact card title", type: "text", max: 60, group: "Contact card", placeholder: "Riyadh", help: "Optional. The name shown on this office's card on the Contact page. Empty uses the built-in text." },
      { key: "card_subtitle", label: "Contact card subtitle", type: "text", max: 80, group: "Contact card", placeholder: "Saudi Arabia Branch", help: "Optional. Empty uses the built-in text." },
      { key: "card_image", label: "Contact card photograph", type: "media", mediaKind: "image", group: "Contact card", help: "A landscape photograph (about 3:2, 1800 px wide or more; the original is kept). Set the focal point in the Media library so the landmark stays in frame. Alt text is edited there too. Empty keeps the built-in photograph." },
      { key: "eyebrow", label: "Page label above the headline", type: "text", max: 80, group: "Page", placeholder: "Dubai, UAE · Global Headquarters", help: "Optional. Empty uses the built-in text." },
      { key: "headline", label: "Page headline", type: "text", max: 120, group: "Page", help: "Optional. Plain text. Empty uses the built-in headline." },
      { key: "hero_image", label: "Hero photograph", type: "media", mediaKind: "image", group: "Page", help: "The large picture beside the headline: a landscape photograph (about 3:2, 1800 px or more) with the landmark fully in frame. Set the focal point and alt text in the Media library. Empty uses the built-in city photograph." },
      { key: "video_url", label: "Hero video (optional)", type: "url", video: true, group: "Page", help: "YouTube link or a direct video file. When set, the video player replaces the photograph in the hero (the photograph becomes its poster). Pressing Play watches the full video." },
      { key: "video_poster", label: "Video poster image (optional)", type: "media", mediaKind: "image", group: "Page", help: "Optional. Empty uses the hero photograph." },
      { key: "story_title", label: "Regional story: heading", type: "text", max: 120, group: "Page", help: "Optional. Empty uses the built-in heading." },
      { key: "story", label: "Regional story: text", type: "markdown", group: "Page", help: "What makes this office distinct. Confirmed facts only. Empty uses the built-in text." },
      { key: "facts", label: "At a glance", type: "records", group: "Page", help: "Short confirmed facts shown as a strip (for example Role, City, Languages). Leave empty to show only automatic facts (office role, city and contact). The site never counts projects for this strip. If you type a number here yourself, make sure it is confirmed and still true.",
        fields: [{ key: "label", label: "Label", type: "text", max: 40 }, { key: "value", label: "Value", type: "text", max: 120 }] },
      { key: "services_local", label: "Services delivered locally from this office", type: "refs", refType: "solution", group: "Services and work", help: "Pick from the existing Solutions. Shown with a 'Delivered from this office' label. Leave both lists empty until it is confirmed what is local." },
      { key: "services_dubai", label: "Services supported by the Dubai team", type: "refs", refType: "solution", group: "Services and work", help: "Shown with a 'Supported by the Dubai team' label." },
      { key: "process", label: "Delivery process for this region", type: "records", group: "Services and work", help: "Optional. Steps of how a project runs with this office. Empty uses the company's delivery process.",
        fields: [{ key: "title", label: "Step", type: "text", max: 80 }, { key: "body", label: "What happens", type: "textarea", max: 300 }] },
      { key: "cta_title", label: "Contact section heading", type: "text", max: 120, group: "Contact", help: "Optional." },
      { key: "cta_text", label: "Contact section text", type: "textarea", max: 400, group: "Contact", help: "Optional. One or two plain sentences." },
      { key: "email", label: "Contact email", type: "email", group: "Contact", help: "Confirmed addresses only. If empty, enquiries use the general contact." },
      { key: "phone", label: "Contact phone", type: "text", max: 40, group: "Contact" },
      { key: "address", label: "Address", type: "textarea", max: 300, group: "Contact" },
      { key: "capabilities", label: "Focus areas (short phrases)", type: "strings", group: "Services and work", help: "Optional short phrases shown as chips under the services." },
      { key: "projects", label: "Featured projects", type: "refs", refType: "project", group: "Services and work", help: "Pick from the existing Projects. Empty shows the projects recorded for this region." },
      { key: "technologies", label: "Relevant technologies", type: "refs", refType: "technology", group: "Services and work", help: "Optional. Technologies to highlight on this regional page. Empty shows nothing; technologies are never assumed to be available locally." },
      { key: "industries", label: "Industries served", type: "strings", max: 80, group: "Services and work", help: "Optional. Only industries with delivered work in this region." },
      { key: "media", label: "Regional photographs", type: "mediaList", mediaKind: "image", group: "Page", help: "Optional. Authentic photographs from this region, set to Public in Media." },
      { key: "team", label: "Local team members", type: "refs", refType: "person", group: "Page", help: "Optional. Only people who are based in, or assigned to, this office. Empty shows no team section." },
      { key: "_notify_to", label: "Enquiry notification recipients", type: "strings", internal: true, group: "Enquiries", help: "Internal. Email addresses notified about enquiries sent to this region." },
    ],
  },
  client: {
    type: "client", label: "Client", plural: "Clients", titleLabel: "Client display name",
    description: "Approved client names. Logos only when the client has supplied them.",
    path: null, orderable: true, featurable: true, featureLabel: "Shown first in the client showcase", seo: false, listKeys: ["relationship"],
    fields: [
      { key: "relationship", label: "Relationship (public)", type: "select", options: RELATIONSHIP_OPTS, group: "Public wording", help: "What may be said publicly. Not confirmed shows the name only, with no claim. Any other choice needs the approval below and approved wording, and is never implied from the internal notes." },
      { key: "attribution", label: "Approved attribution wording", type: "text", max: 200, group: "Public wording", help: "Required for any relationship other than Not confirmed. Shown publicly exactly as written." },
      { key: "industry", label: "Industry", type: "text", max: 80, group: "Public wording" },
      { key: "country", label: "Country", type: "text", max: 80, group: "Public wording" },
      { key: "website", label: "Website", type: "url", group: "Public wording" },
      { key: "logo", label: "Logo", type: "media", mediaKind: "logo", group: "Logo", help: "Only a logo the client has approved. Never recreated or approximated. Prefer an SVG-like transparent PNG or WebP; all logos are shown at the same visual height." },
      { key: "logo_dark", label: "Logo for dark backgrounds (optional)", type: "media", mediaKind: "logo", group: "Logo", help: "Optional. A light or white version supplied by the client. The site is dark, so this version is used when present." },
      { key: "logo_display", label: "Logo display", type: "logo_display", group: "Logo", help: "How the logo is fitted in the client showcase. Automatic is right for most logos. Presentation only: it never gives permission to show a client or a logo, and it never changes the uploaded file." },
      { key: "projects", label: "Related projects", type: "refs", refType: "project", group: "Links", help: "The one place to connect a client to its projects. An approved client's name then leads to these projects." },
      { key: "_relationship_approved", label: "Relationship approved", type: "boolean", internal: true, group: "Approvals (internal)", help: "Internal. Required to publish any relationship other than Not confirmed." },
      { key: "_display_approved", label: "Permission to show the name publicly", type: "boolean", internal: true, group: "Approvals (internal)", help: "Required to publish the client. Internal record that the client agreed to be named publicly. Clients published before this rule are listed in Content health until it is ticked; nothing is unpublished automatically." },
      { key: "_logo_approved", label: "Logo use approved", type: "boolean", internal: true, group: "Approvals (internal)", help: "Required to publish a logo (either version). Internal record that the client approved use of the logo. Without it, remove the logos and the name is shown as text." },
      { key: "_internal_relationship", label: "Internal relationship notes", type: "textarea", internal: true, max: 1000, group: "Approvals (internal)", help: "Internal. How the work actually came about (direct, through which agency, who the end brand was). Never shown publicly and never used to word the public relationship." },
    ],
  },
  testimonial: {
    type: "testimonial", label: "Testimonial", plural: "Testimonials", titleLabel: "Label (internal)",
    description: "Client quotes. Published only with written permission; fictional samples can never be published.",
    path: null, orderable: true, featurable: true, seo: false, listKeys: ["organisation"],
    fields: [
      { key: "quote", label: "Quote", type: "textarea", required: true, max: 600, group: "Quote" },
      { key: "speaker_name", label: "Person", type: "text", required: true, max: 120, group: "Quote" },
      { key: "speaker_role", label: "Role", type: "text", required: true, max: 160, group: "Quote" },
      { key: "organisation", label: "Organisation", type: "text", required: true, max: 160, group: "Quote" },
      { key: "photo", label: "Speaker photograph (optional)", type: "media", mediaKind: "image", group: "Quote", help: "Optional. Only a photograph the person approved." },
      { key: "logo", label: "Company logo (optional)", type: "media", mediaKind: "logo", group: "Quote", help: "Optional. Only a logo the organisation approved." },
      { key: "client", label: "Client record", type: "ref", refType: "client", group: "Links" },
      { key: "project", label: "Related project", type: "ref", refType: "project", group: "Links", help: "The one place to connect a quote to a project. The project page then shows this quote automatically." },
      { key: "_permission_confirmed", label: "Written permission confirmed", type: "boolean", internal: true, group: "Approval", help: "Internal. Required to publish." },
      { key: "_sample", label: "Fictional sample", type: "boolean", internal: true, group: "Approval", help: "Sample text for layout testing. Can never be published." },
    ],
  },
  article: {
    type: "article", label: "Article", plural: "Insights (articles)", titleLabel: "Headline",
    description: "Articles and project stories.",
    path: (s) => `/insights/${s}`, orderable: false, featurable: true, seo: true, listKeys: ["category", "published_on"],
    fields: [
      { key: "excerpt", label: "Excerpt", type: "textarea", required: true, max: 300, group: "Basics" },
      { key: "category", label: "Category", type: "text", max: 60, group: "Basics" },
      { key: "author", label: "Author", type: "ref", refType: "person", group: "Basics" },
      { key: "published_on", label: "Publication date", type: "date", group: "Basics" },
      { key: "cover", label: "Cover image", type: "media", mediaKind: "image", group: "Basics" },
      { key: "body", label: "Article", type: "markdown", required: true, group: "Content" },
      { key: "technologies", label: "Related technologies", type: "refs", refType: "technology", group: "Links" },
      { key: "projects", label: "Related projects", type: "refs", refType: "project", group: "Links" },
      ...seo(),
    ],
  },
  role: {
    type: "role", label: "Open role", plural: "Careers", titleLabel: "Job title",
    description: "Open positions shown on the Careers page.",
    path: (s) => `/careers/${s}`, orderable: true, featurable: false, seo: true, listKeys: ["location"],
    fields: [
      { key: "department", label: "Department", type: "text", max: 80, group: "Basics" },
      { key: "location", label: "Location", type: "text", required: true, max: 120, group: "Basics" },
      { key: "employment_type", label: "Type", type: "select", options: [{ value: "full-time", label: "Full time" }, { value: "part-time", label: "Part time" }, { value: "contract", label: "Contract" }, { value: "internship", label: "Internship" }], group: "Basics" },
      { key: "description", label: "Description", type: "markdown", required: true, group: "Content" },
      { key: "requirements", label: "Requirements", type: "markdown", group: "Content" },
      { key: "apply_url", label: "Application link", type: "url", group: "Apply", help: "An application link or an email is required to publish." },
      { key: "apply_email", label: "Application email", type: "email", group: "Apply" },
      { key: "closes_on", label: "Closing date", type: "date", group: "Apply" },
      ...seo(),
    ],
  },
  faq: {
    type: "faq", label: "FAQ", plural: "FAQs", titleLabel: "Question",
    description: "Frequently asked questions. Shown on the Contact page, and on the solutions, technologies and regional pages they are attached to.",
    path: null, orderable: true, featurable: false, seo: false, listKeys: ["category"],
    fields: [
      { key: "answer", label: "Answer", type: "markdown", required: true, group: "Answer" },
      { key: "category", label: "Category", type: "text", max: 60, group: "Answer" },
      { key: "solutions", label: "Show on these solutions", type: "refs", refType: "solution", group: "Where it appears", help: "Optional. The question also appears in that section of the Solutions page. Attach a question here, once; nothing needs to be set on the solution." },
      { key: "technologies", label: "Show on these technologies", type: "refs", refType: "technology", group: "Where it appears" },
      { key: "regions", label: "Show on these regional pages", type: "multiselect", options: OFFICE_OPTS, group: "Where it appears" },
    ],
  },
  setting: {
    type: "setting", label: "Site settings", plural: "Site settings", titleLabel: "Name",
    description: "Public contact details, social links, footer, default SEO and the company-profile download.",
    path: null, orderable: false, featurable: false, seo: false, fixedSlugs: ["site"],
    fields: [
      { key: "company_name", label: "Company name", type: "text", max: 80, group: "Company" },
      { key: "tagline", label: "Tagline", type: "text", max: 160, group: "Company" },
      { key: "contact_email", label: "General contact email", type: "email", group: "Contact" },
      { key: "contact_phone", label: "General contact phone", type: "text", max: 40, group: "Contact" },
      { key: "linkedin", label: "LinkedIn URL", type: "url", group: "Social links" },
      { key: "instagram", label: "Instagram URL", type: "url", group: "Social links" },
      { key: "x", label: "X URL", type: "url", group: "Social links" },
      { key: "youtube", label: "YouTube URL", type: "url", group: "Social links" },
      { key: "footer_text", label: "Footer text", type: "textarea", max: 300, group: "Footer" },
      { key: "default_seo_title", label: "Default search title", type: "text", max: 70, group: "Default search and sharing" },
      { key: "default_seo_description", label: "Default search description", type: "textarea", max: 170, group: "Default search and sharing" },
      { key: "default_seo_image", label: "Default sharing image", type: "media", mediaKind: "image", group: "Default search and sharing" },
      { key: "company_profile", label: "Company profile (PDF)", type: "media", mediaKind: "document", group: "Downloads", help: "Upload the approved PDF in Media, then pick it here. Shown as a download only when set." },
      { key: "figures_show", label: "Show the company figures row on the homepage", type: "boolean", group: "Homepage company figures",
        help: "These figures come from approved company records. They do not update when you publish projects or profiles. Off by default. The row appears only when at least two figures are visible, valid and approved." },
      { key: "figures_heading", label: "Heading above the figures (optional)", type: "text", max: 60, group: "Homepage company figures" },
      { key: "company_figures", label: "Company figures (2 to 4 shown)", type: "records", group: "Homepage company figures",
        help: "Type each number yourself from a record the company has approved, for example Projects delivered, Team members, Countries served or Building since. Nothing is counted for you and there are no default values. The order here is the order on the page. Changing a figure clears its approval. Approving is a separate step: save the figure, then an administrator presses Approve this saved figure beside it in the summary above, and finally publishes Site settings. Keep the source, approver and review date in the restricted evidence list below, never in these rows.",
        fields: [
          { key: "label", label: "Label", type: "text", required: true, max: 40, placeholder: "Team members" },
          { key: "value", label: "Number or year", type: "number", min: 1, max: 9999999 },
          { key: "kind", label: "This is", type: "select", options: [{ value: "number", label: "A number" }, { value: "year", label: "A year" }] },
          { key: "suffix", label: "Suffix", type: "select", options: [{ value: "", label: "None" }, { value: "+", label: "Plus sign (+)" }], help: "Use + only when the approved figure is a minimum." },
          { key: "unit", label: "Short note (optional)", type: "text", max: 40, placeholder: "across three offices" },
          { key: "visible", label: "Visible on the homepage", type: "boolean" },
          { key: "id", label: "Figure id", type: "text", max: 24, hidden: true },
          { key: "approved", label: "Approved for the website", type: "boolean", hidden: true },
        ] },
      { key: "_figures_evidence", label: "Figures: restricted evidence (never public)", type: "records", internal: true, group: "Homepage company figures",
        help: "Internal reminders for the team. Staff only; removed from everything the public can read. Use a short reference to the team's approval log (for example a log entry code), the as-of date and when to review the figure again. No names, documents or financial records.",
        fields: [
          { key: "label", label: "Figure label", type: "text", max: 40 },
          { key: "source_ref", label: "Approval log reference", type: "text", max: 80 },
          { key: "as_of", label: "As of", type: "date" },
          { key: "review_by", label: "Review by", type: "date" },
        ] },
      { key: "technology_categories", label: "Technology categories", type: "records", group: "Technology categories",
        help: "The categories on the Technologies page and the homepage showroom. Add, rename or reorder them. Leave Key empty for new rows (it is made from the name). Never change a Key after technologies use it; rename the Name instead. A category that no published technology uses is not shown to visitors (the public pages only offer categories that contain a published technology), so a new, empty category stays hidden until a technology in it is published. A category can be removed only when no published technology still uses it: Site settings cannot be published while one does, so move those technologies to another category and publish them first. A technology with an unknown category is never moved to another one; it is listed under All only. The Technologies list shows how many technologies each category has.",
        fields: [
          { key: "label", label: "Name", type: "text", required: true, max: 40 },
          { key: "key", label: "Key (optional)", type: "text", max: 40 },
          { key: "blurb", label: "One line description", type: "text", max: 160 },
        ] },
      { key: "technology_tags", label: "Technology tags", type: "records", group: "Technology tags",
        help: "The secondary tags a technology can carry (for example Sports, Photography, Simulation). Add a tag, rename it by changing its Name, or retire it. Leave Key empty for a new tag (it is made from the name). The Key is what technologies store, so renaming never breaks anything; do not change a Key once it is in use. Retired hides a tag from visitors and from the picker while technologies keep it, so it can be brought back. Changes reach the public site when Site settings is published. Usage counts and bulk tagging are under Technology tags in the menu.",
        fields: [
          { key: "label", label: "Name", type: "text", required: true, max: 40 },
          { key: "key", label: "Key (optional)", type: "text", max: 40 },
          { key: "retired", label: "Retired", type: "boolean" },
        ] },
      { key: "industries", label: "Industries", type: "records", group: "Industries",
        help: "The industry list used by projects and the Work page filter. Each project's Industry text is matched to a row by its name or by one of the other spellings, and the public site shows the row's Name. Rename by changing the Name (the old name is kept as another spelling automatically). Leave Key empty for a new row. A row that projects still use cannot be removed. Usage and unmatched values: CMS > Industries.",
        fields: [
          { key: "label", label: "Name", type: "text", required: true, max: 60 },
          { key: "key", label: "Key (optional)", type: "text", max: 40 },
          { key: "aliases", label: "Other spellings (separated by commas)", type: "text", max: 300, placeholder: "Defense, Defense & Aviation" },
        ] },
      { key: "map_places", label: "Extra map locations", type: "records", group: "Map",
        help: "Add a place to the homepage map, for example a new project city. Give its name exactly as it appears in the project's Location (the map lists every project whose Location mentions the name), then its latitude and longitude from any map service (in Google Maps, right-click the place and click the numbers). The built-in places stay as they are. The map covers longitudes -128 to 128 and latitudes -36 to 62.",
        fields: [
          { key: "name", label: "Place name", type: "text", required: true, max: 60 },
          { key: "country", label: "Country", type: "text", max: 60 },
          { key: "latitude", label: "Latitude (north is positive)", type: "number", min: -36, max: 62 },
          { key: "longitude", label: "Longitude (east is positive)", type: "number", min: -128, max: 128 },
          { key: "aliases", label: "Other spellings (optional, separated by commas)", type: "text", max: 160, placeholder: "Medina, Madina" },
          { key: "precision", label: "Precision", type: "select", options: [{ value: "city", label: "City" }, { value: "country", label: "Country only" }] },
        ] },
      { key: "build_enabled", label: "Show Inside the Build", type: "boolean", group: "Inside the Build", help: "Turns the public page /inside-the-build and the links to it on or off. The page appears only when this is ticked, Site settings is published, and at least two stages are published with their required content. Stages are edited under Inside the Build stages." },
      { key: "build_title", label: "Page heading (optional)", type: "text", max: 80, group: "Inside the Build", placeholder: "Inside the Build" },
      { key: "build_intro", label: "Introduction (optional)", type: "textarea", max: 400, group: "Inside the Build", help: "One or two plain sentences above the stages." },
      { key: "showreel_youtube_id", label: "Showreel YouTube ID", type: "text", max: 20, group: "Video", help: "Privacy-enhanced embed. Leave empty to use the built-in default." },
      { key: "film_youtube_id", label: "Second film YouTube ID", type: "text", max: 20, group: "Video" },
      { key: "showreel_mp4_url", label: "Showreel video file address (optional)", type: "url", group: "Video", help: "An approved MP4 hosted on a video or CDN service (https). Muted looping background, 15 to 30 seconds, at most 12 MB, H.264. When set it replaces the YouTube background; the YouTube film stays available behind the Play button. Large videos are not uploaded here." },
      { key: "showreel_poster", label: "Showreel poster image", type: "media", mediaKind: "image", group: "Video", help: "Still shown before the video loads and for visitors who reduce motion. 16:9, 1920 x 1080." },
      { key: "slot_cap_events", label: "Capability card: Events and exhibitions", type: "media", mediaKind: "image", group: "Image slots", help: "Replaces the designed card background. 3:4 portrait, see docs/asset-handoff.md." },
      { key: "slot_cap_centres", label: "Capability card: Experience centres", type: "media", mediaKind: "image", group: "Image slots" },
      { key: "slot_cap_permanent", label: "Capability card: Permanent installations", type: "media", mediaKind: "image", group: "Image slots" },
      { key: "slot_contact_scene", label: "Contact page scene", type: "media", mediaKind: "image", group: "Image slots", help: "Wide 12:5 landscape." },
      { key: "slot_preview_male", label: "Team preview portrait (male-named people without a photo)", type: "media", mediaKind: "image", group: "Image slots", help: "Must be a preview or fictional portrait, labelled as such." },
      { key: "slot_preview_female", label: "Team preview portrait (female-named people without a photo)", type: "media", mediaKind: "image", group: "Image slots" },
      { key: "redirect_hosts", label: "Allowed redirect hosts", type: "strings", group: "Redirects", help: "External hosts a redirect may point at, for example enginious.ae. Empty = internal redirects only." },
      { key: "crawl_ai_search", label: "AI search and answer engines", type: "select", options: [{ value: "allow", label: "Allow (recommended)" }, { value: "disallow", label: "Disallow" }], group: "Search and AI crawlers", help: "ChatGPT search, Claude, Perplexity and similar assistants that read a page to answer a question and link back to it. Allow permits their crawlers to read the public pages, so the pages may be used and linked in those answers; it does not guarantee that they are. Empty means Allow. This has no effect until the site is opened to search engines at launch; until then every crawler is refused. Google Search and Bing (which Microsoft Copilot uses) follow the launch switch, not this setting." },
      { key: "crawl_ai_training", label: "AI model training crawlers", type: "select", options: [{ value: "disallow", label: "Disallow (recommended)" }, { value: "allow", label: "Allow" }], group: "Search and AI crawlers", help: "Crawlers that collect text to train AI models (for example GPTBot, ClaudeBot, Google-Extended, CCBot). Disallow asks them not to use this site for training; it does not change the AI search setting above or ordinary search, with one exception: Google-Extended also covers the use of pages in answers in the Gemini app. Empty means Disallow. This is a request in robots.txt, which well-behaved crawlers follow; it is not a technical block. No effect until launch." },
      { key: "privacy_notice_text", label: "Privacy notice wording (optional draft)", type: "markdown", max: 8000, group: "Legal",
        help: "Optional. This replaces the built-in sections \"What you send us\", \"How we use it\" and \"What this website does not do\". The sections \"How long we keep it\" and \"Your requests\" are always shown. Your wording is shown to visitors only when BOTH this and the retention wording are written and an administrator has approved the saved pair; until then visitors see the built-in notice marked Provisional. Plain text or simple formatting only; no HTML. This field does not write policy: the owner supplies and approves the words." },
      { key: "privacy_retention_text", label: "How long we keep enquiries (wording)", type: "textarea", max: 1000, group: "Legal",
        help: "Optional. The retention wording must come from the owner. Until it is approved, the notice stays marked Provisional and keeps its retention warning." },
      { key: "privacy_status", label: "Privacy notice status", help: "Set by the server. Only an administrator can approve, through the Approve button for the saved wording; any later change to the wording clears it.", hidden: true, type: "select", options: [{ value: "provisional", label: "Provisional (shown as such)" }, { value: "approved", label: "Approved by the owner" }], group: "Legal" },
    ],
  },
  page_seo: {
    type: "page_seo", label: "Page search settings", plural: "Page search settings", titleLabel: "Page",
    description: "Search title, description and sharing image for fixed pages such as Home, Work and Contact.",
    path: null, orderable: false, featurable: false, seo: false,
    fixedSlugs: ["home", "work", "technologies", "solutions", "company", "team", "uae", "saudi-arabia", "europe", "insights", "careers", "contact", "privacy"],
    fields: [...seo()].map((f) => ({ ...f, group: undefined })),
  },
  build_stage: {
    type: "build_stage", label: "Build stage", plural: "Inside the Build stages", titleLabel: "Stage heading",
    description: "The stages of Inside the Build, in order: from concept to the delivered experience. Each stage is published on its own; the page itself is switched on in Site settings.",
    path: null, orderable: true, featurable: false, seo: false, listKeys: [],
    fields: [
      { key: "summary", label: "Summary", type: "textarea", required: true, max: 400, group: "Basics", help: "One or two plain sentences on what happens at this stage. Describe only what Enginious actually does: no invented process, equipment, certification or figure." },
      { key: "body", label: "More detail (optional)", type: "markdown", group: "Basics" },
      { key: "hidden", label: "Hide this stage", type: "boolean", group: "Basics", help: "Keeps the stage out of the public page without unpublishing it." },
      { key: "points", label: "What happens here (optional)", type: "records", group: "Annotations", help: "Short numbered notes shown beside the picture or illustration, in this order.",
        fields: [
          { key: "title", label: "Note", type: "text", max: 80 },
          { key: "body", label: "One line of detail (optional)", type: "text", max: 200 },
        ] },
      { key: "gallery", label: "Photographs", type: "records", group: "Photographs and video", recommended: true, help: "Real workshop, studio or installation photographs only, set to Public in Media. Never use a generated or stock picture here: the page presents these as Enginious work.",
        fields: [
          { key: "image", label: "Photograph", type: "media", mediaKind: "image" },
          { key: "caption", label: "Caption (optional)", type: "text", max: 200 },
        ] },
      { key: "video_url", label: "Short video (optional)", type: "url", video: true, group: "Photographs and video", help: "YouTube, a Google Drive file link or a direct https video file. Plays only when the visitor presses Play." },
      { key: "video_poster", label: "Video still (optional)", type: "media", mediaKind: "image", group: "Photographs and video" },
      { key: "compare_before", label: "Before: drawing, render or empty space", type: "media", mediaKind: "image", group: "Before and after comparison", help: "Optional. With both pictures set, the stage shows a slider the visitor drags between them. Use two pictures of the same view and the same shape (both landscape, same proportions), both Public in Media." },
      { key: "compare_after", label: "After: the finished work", type: "media", mediaKind: "image", group: "Before and after comparison" },
      { key: "compare_before_label", label: "Label for the first picture", type: "text", max: 30, group: "Before and after comparison", placeholder: "Drawing" },
      { key: "compare_after_label", label: "Label for the second picture", type: "text", max: 30, group: "Before and after comparison", placeholder: "Finished" },
      { key: "diagram", label: "Illustration", type: "select", options: BUILD_DIAGRAM_OPTS, group: "Illustration", help: "A built-in line drawing, always labelled Illustration on the page, used when the stage has no photograph or comparison. Automatic picks one from the stage's position. Choose No illustration to show text only." },
      { key: "facts", label: "Supporting facts (optional)", type: "records", group: "Facts", help: "Only facts Enginious has confirmed; each must be marked confirmed to publish. Never estimate.",
        fields: [
          { key: "label", label: "Fact", type: "text", max: 80, placeholder: "In-house disciplines" },
          { key: "value", label: "Value", type: "text", max: 120 },
          { key: "confirmed", label: "Confirmed", type: "boolean" },
        ] },
      { key: "technologies", label: "Technologies shown with this stage", type: "refs", refType: "technology", group: "Links", help: "Optional. Published technologies are shown as cards." },
      { key: "projects", label: "Projects shown with this stage", type: "refs", refType: "project", group: "Links", help: "Optional. Published projects are shown as cards." },
    ],
  },
  finder: {
    type: "finder", label: "Experience Finder", plural: "Experience Finder", titleLabel: "Name",
    description: "The questions and answers of the Experience Finder, and its on/off switch. What each technology suits is recorded on the technology itself (group Experience finder) or in bulk under Finder preview and suitability.",
    path: null, orderable: false, featurable: false, seo: false, fixedSlugs: ["experience-finder"],
    fields: [
      { key: "enabled", label: "Show the Experience Finder", type: "boolean", group: "Status", help: "The public page /experience-finder and the links to it appear only when this is ticked, this record is published, and enough published technologies carry suitability information (see Finder preview and suitability for the current state). Until then the page does not exist publicly." },
      { key: "intro", label: "Introduction (optional)", type: "textarea", max: 300, group: "Status" },
      { key: "initial_results", label: "Results shown before Show more", type: "number", min: 3, max: 12, group: "Status", help: "Default 6." },
      { key: "no_match_text", label: "Message when nothing can be recommended (optional)", type: "textarea", max: 300, group: "Status" },
      { key: "events", label: "What are you planning?", type: "records", group: "Question: what are you planning", help: "One answer per row, in this order. Leave Key empty for a new row (it is made from the name). Never change a Key after technologies use it; rename the answer instead. Also counts lets existing catalogue data stand in as a weaker, related reason: a technology whose Suitable for includes one of the ticked project types.",
        fields: finderOptionFields([{ key: "project_types", label: "Also counts: Suitable for", type: "multiselect", options: PROJECT_TYPE_OPTS }]) },
      { key: "objectives", label: "What do you want to achieve?", type: "records", group: "Question: objectives", help: "Visitors may choose several. Also counts: technologies carrying one of the ticked tags are shown as related.",
        fields: finderOptionFields([{ key: "tags", label: "Also counts: tags", type: "multiselect", optionsFrom: "tech_tags" }]) },
      { key: "space_small", label: "Small means (optional)", type: "text", max: 60, group: "Question: space", help: "Shown on the Small choice. Empty uses the proposed default: Up to 9 m². A description for visitors, not an engineering limit: recommendations never use it." },
      { key: "space_medium", label: "Medium means (optional)", type: "text", max: 60, group: "Question: space", help: "Empty uses the proposed default: Above 9 m² to 36 m²." },
      { key: "space_large", label: "Large means (optional)", type: "text", max: 60, group: "Question: space", help: "Empty uses the proposed default: Above 36 m²." },
      { key: "space_note", label: "Note under the space question (optional)", type: "text", max: 200, group: "Question: space", help: "Empty uses the default: the area is the space available for the installation itself. The sizes themselves (Small, Medium, Large, Custom dimensions, Not sure) are fixed." },
      { key: "preferences", label: "Experience preferences", type: "records", group: "Question: preferences", help: "Visitors may choose several. Also counts: technologies in a ticked category, or carrying a ticked tag, are shown as related.",
        fields: finderOptionFields([{ key: "categories", label: "Also counts: categories", type: "multiselect", optionsFrom: "tech_categories" }, { key: "tags", label: "Also counts: tags", type: "multiselect", optionsFrom: "tech_tags" }]) },
    ],
  },
};

export const typeDef = (t: string): TypeDef | null => (CONTENT_TYPES as readonly string[]).includes(t) ? TYPE_DEFS[t as ContentType] : null;

/** Map a page_seo slug to its public path. */
export const PAGE_SEO_PATHS: Record<string, string> = {
  home: "/", work: "/work", technologies: "/technologies", solutions: "/solutions", company: "/company", team: "/company/team",
  uae: "/uae", "saudi-arabia": "/saudi-arabia", europe: "/europe", insights: "/insights", careers: "/careers", contact: "/contact", privacy: "/privacy",
};

// --------------------------------------------------------------------------- helpers
export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
export const MEDIA_ID = /^[a-z0-9-]{1,80}$/;

export type Data = Record<string, unknown>;
/** The key made from a category or tag name (same rule as content/technologies.ts and the database). */
export const listKey = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
export type FieldErrors = Record<string, string>;

const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const asStr = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").slice(0, max) : "");

function cleanField(f: Field, v: unknown, errors: FieldErrors, path: string): unknown {
  const max = f.max ?? (f.type === "markdown" ? 40000 : f.type === "textarea" ? 2000 : 300);
  switch (f.type) {
    case "text": case "textarea": case "markdown": {
      if (v === undefined || v === null) return undefined;
      if (typeof v !== "string") { errors[path] = `${f.label} must be text.`; return undefined; }
      if (v.length > max) errors[path] = `${f.label} is too long (maximum ${max} characters).`;
      const s = asStr(v, max);
      return s.trim() === "" ? undefined : s;
    }
    case "email": {
      const s = asStr(v, 254).trim(); if (!s) return undefined;
      if (!EMAIL.test(s)) errors[path] = `${f.label} is not a valid email address.`; return s;
    }
    case "url": {
      const s = asStr(v, 500).trim(); if (!s) return undefined;
      if (!/^https:\/\/[^\s]+$/.test(s)) { errors[path] = `${f.label} must be a full https:// address.`; return s; }
      if (f.video) {
        const pv = parseVideoUrl(s);
        if (!pv || (f.video === "file" && pv.kind !== "file")) errors[path] = f.video === "file" ? `${f.label} must be a direct link to a video file (ending .mp4, .webm, .m4v or .mov), not a sharing page.` : `${f.label} must be a YouTube link, a Google Drive file link or a direct link to a video file (.mp4, .webm, .m4v, .mov). SharePoint and OneDrive sharing pages are not supported.`;
      }
      return s;
    }
    case "number": {
      if (v === "" || v === undefined || v === null) return undefined;
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n)) { errors[path] = `${f.label} must be a number.`; return undefined; }
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) { errors[path] = `${f.label} must be between ${f.min ?? "-"} and ${f.max ?? "-"}.`; return undefined; }
      return n;
    }
    case "boolean": return v === true || v === "true" || v === "on";
    case "date": {
      const s = asStr(v, 10); if (!s) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) errors[path] = `${f.label} must be a valid date.`; return s;
    }
    case "select": {
      const s = asStr(v, 80); if (!s) return undefined;
      if (f.optionsFrom) { if (!/^[a-z0-9-]{1,40}$/.test(s)) errors[path] = `${f.label}: choose one of the listed options.`; return /^[a-z0-9-]{1,40}$/.test(s) ? s : undefined; }
      if (!f.options?.some((o) => o.value === s)) { errors[path] = `${f.label}: choose one of the listed options.`; return undefined; }
      return s;
    }
    case "multiselect": {
      const a = [...new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [])];
      // A live list (tags): any key-shaped value is kept, so a tag that was retired or renamed elsewhere never makes a record unsaveable.
      if (f.optionsFrom) { const ok = a.filter((x) => /^[a-z0-9-]{1,40}$/.test(x)).slice(0, 30); if (ok.length !== a.length) errors[path] = `${f.label}: choose from the listed options.`; return ok.length ? ok : undefined; }
      const bad = a.some((x) => !f.options?.some((o) => o.value === x)); if (bad) errors[path] = `${f.label}: choose from the listed options.`;
      return a.length ? a : undefined;
    }
    case "media": {
      const s = asStr(v, 80); if (!s) return undefined;
      if (!MEDIA_ID.test(s)) { errors[path] = `${f.label}: invalid media reference.`; return undefined; } return s;
    }
    case "ref": {
      const s = asStr(v, 80); if (!s) return undefined;
      if (!SLUG_RE.test(s)) { errors[path] = `${f.label}: invalid reference.`; return undefined; } return s;
    }
    case "mediaList": case "refs": {
      const a = Array.isArray(v) ? v : [];
      const re = f.type === "mediaList" ? MEDIA_ID : SLUG_RE;
      const out: string[] = [];
      for (const x of a) { if (typeof x === "string" && re.test(x) && !out.includes(x)) out.push(x); }
      if (out.length > 60) errors[path] = `${f.label}: too many items.`;
      return out.length ? out.slice(0, 60) : undefined;
    }
    case "strings": {
      const a = Array.isArray(v) ? v : [];
      const out = a.map((x) => asStr(x, max).trim()).filter(Boolean).slice(0, 40);
      if (f.key === "redirect_hosts") for (const h of out) if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h)) errors[path] = `${f.label}: "${h}" is not a valid host name.`;
      if (f.key === "_notify_to") for (const e of out) if (!EMAIL.test(e)) errors[path] = `${f.label}: "${e}" is not a valid email address.`;
      return out.length ? out : undefined;
    }
    case "logo_display": {
      // Presentation settings only: whitelisted choices and bounded numbers. The measured visible areas are re-measured on the server before saving.
      const { value, errors: e } = parseLogoDisplay(v, true);
      if (e.length) errors[path] = e[0];
      return value;
    }
    case "records": {
      const rows = Array.isArray(v) ? v.slice(0, f.maxRows ?? 40) : [];
      const out: Data[] = [];
      rows.forEach((row, i) => {
        if (typeof row !== "object" || row === null) return;
        const o: Data = {};
        for (const sf of f.fields ?? []) {
          const cv = cleanField(sf, (row as Data)[sf.key], errors, `${path}.${i}.${sf.key}`);
          if (cv !== undefined && cv !== false) o[sf.key] = cv; else if (cv === false) o[sf.key] = false;
        }
        if (Object.values(o).some((x) => x !== undefined && x !== false && x !== "")) out.push(o);
      });
      return out.length ? out : undefined;
    }
  }
}

/** Keep only fields defined for the type, coerce them, and report format problems. Safe to run on every save. */
export function cleanData(def: TypeDef, raw: unknown): { data: Data; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const data: Data = {};
  const src = typeof raw === "object" && raw !== null ? (raw as Data) : {};
  for (const f of def.fields) {
    if (f.internal !== undefined && f.internal !== f.key.startsWith("_")) throw new Error(`schema: ${def.type}.${f.key} internal flag/prefix mismatch`);
    const v = cleanField(f, src[f.key], errors, f.key);
    if (v !== undefined && !(f.type === "boolean" && v === false)) data[f.key] = v;
  }
  // Stable identities of the linked records (see refs.ts): kept only for slugs still stored in a link field.
  const refIds = cleanRefIds(def, data, src[REF_IDS_KEY]);
  if (refIds) data[REF_IDS_KEY] = refIds;
  if (def.type === "project" || def.type === "technology") {
    // Experience gallery bookkeeping: references only (never addresses), well formed, each once. Anything else is dropped, not stored.
    const order = ((data.gallery_order as Data[] | undefined) ?? []).filter((r) => typeof r.ref === "string" && REF_RE.test(r.ref));
    const seenRef = new Set<string>(); const keep = order.filter((r) => !seenRef.has(r.ref as string) && !!seenRef.add(r.ref as string));
    if (keep.length) data.gallery_order = keep; else delete data.gallery_order;
    const seenFr = new Set<string>(); const fr = ((data.gallery_framing as Data[] | undefined) ?? []).filter((r) => typeof r.ref === "string" && REF_RE.test(r.ref) && !seenFr.has(r.ref as string) && !!seenFr.add(r.ref as string));
    if (fr.length) data.gallery_framing = fr; else delete data.gallery_framing;
  }
  if (def.type === "setting") {
    Object.assign(errors, validateFigures(data));
    for (const key of ["technology_tags", "technology_categories", "industries"] as const) {
      const seen = new Map<string, number>();
      ((data[key] as Data[] | undefined) ?? []).forEach((r, i) => {
        const label = typeof r.label === "string" ? r.label.trim() : "";
        const k = listKey(typeof r.key === "string" && r.key.trim() ? r.key : label);
        for (const id of [`k:${k}`, `l:${label.toLowerCase()}`]) {
          if (id.length <= 2) continue;
          if (seen.has(id) && seen.get(id) !== i) errors[`${key}.${i}.label`] = `"${label}" is already in this list (row ${seen.get(id)! + 1}). Rename one of them or remove the duplicate.`;
          else seen.set(id, i);
        }
      });
    }
  }
  if (def.type === "finder") {
    for (const key of ["events", "objectives", "preferences"] as const) {
      const seen = new Map<string, number>();
      ((data[key] as Data[] | undefined) ?? []).forEach((r, i) => {
        const label = typeof r.label === "string" ? r.label.trim() : "";
        const k = listKey(typeof r.key === "string" && r.key.trim() ? r.key : label);
        if (!k) return;
        if (seen.has(k)) errors[`${key}.${i}.label`] = `"${label}" has the same key as row ${seen.get(k)! + 1}. Rename one of them or remove the duplicate.`;
        else seen.set(k, i);
      });
    }
  }
  if (def.type === "page_seo" || def.seo) {
    const c = data.seo_canonical;
    if (typeof c === "string" && (!c.startsWith("/") || c.startsWith("//") || /[\s\\]/.test(c))) errors.seo_canonical = "Canonical must be a path on this site, starting with a single /.";
  }
  return { data, errors };
}

/** Publish-time checks (in addition to cleanData). Mirrors the database backstop with field-level messages. */
export function validateForPublish(def: TypeDef, title: string, data: Data): FieldErrors {
  const errors: FieldErrors = {};
  if (!title.trim()) errors.title = `${def.titleLabel} is required.`;
  for (const f of def.fields) if (f.required && isEmpty(data[f.key])) errors[f.key] = `${f.label} is required to publish.`;
  if (def.type === "project") {
    const outcomes = (data.outcomes as Data[] | undefined) ?? [];
    outcomes.forEach((o, i) => { if (o.verified !== true) errors[`outcomes.${i}.verified`] = "Mark this outcome as verified, or remove it, before publishing."; });
  }
  if (def.type === "technology") {
    const specs = (data.specs as Data[] | undefined) ?? [];
    specs.forEach((o, i) => { if (o.confirmed !== true) errors[`specs.${i}.confirmed`] = "Mark this specification as confirmed, or remove it, before publishing."; });
  }
  if (def.type === "technology") {
    const anyMin = !isEmpty(data.min_width) || !isEmpty(data.min_depth) || !isEmpty(data.min_height);
    if (anyMin && data.min_space_confirmed !== true) errors.min_space_confirmed = "Tick \"Minimum space confirmed\", or remove the minimum figures, before publishing.";
    const pairs = (data.pairs_with as string[] | undefined) ?? [], avoid = (data.avoid_with as string[] | undefined) ?? [];
    const both = pairs.filter((x) => avoid.includes(x));
    if (both.length) errors.avoid_with = `${both.join(", ")} cannot be both a curated combination and "do not recommend together". Remove it from one of the two lists.`;
  }
  if (def.type === "build_stage") {
    const facts = (data.facts as Data[] | undefined) ?? [];
    facts.forEach((o, i) => { if (o.confirmed !== true) errors[`facts.${i}.confirmed`] = "Mark this fact as confirmed, or remove it, before publishing."; });
    if (isEmpty(data.compare_before) !== isEmpty(data.compare_after)) errors[isEmpty(data.compare_before) ? "compare_before" : "compare_after"] = "A comparison needs both pictures. Add the missing one, or remove the other.";
  }
  if (def.type === "finder") {
    for (const key of ["events", "objectives", "preferences"] as const) {
      const rows = (data[key] as Data[] | undefined) ?? [];
      if (data.enabled === true && rows.filter((r) => r.hidden !== true && r.neutral !== true).length < 2) errors[key] = "At least two visible answers are needed while the Finder is switched on.";
    }
  }
  if (def.type === "testimonial") {
    if (data._permission_confirmed !== true) errors._permission_confirmed = "Written permission must be confirmed before publishing.";
    if (data._sample === true) errors._sample = "Sample testimonials can never be published.";
  }
  if (def.type === "project" && !isEmpty(data.partner_attribution) && data._partner_approved !== true) errors._partner_approved = "Tick the approval before publishing an agency or partner credit, or remove the credit.";
  if (def.type === "client" && (CONFIRMED_RELATIONSHIPS as readonly string[]).includes(String(data.relationship ?? ""))) {
    if (data._relationship_approved !== true) errors._relationship_approved = "Approve the relationship before publishing it.";
    if (isEmpty(data.attribution)) errors.attribution = "Approved attribution wording is required.";
  }
  // A client is public by being published: its name needs permission, and so does either logo. A name-only client needs no logo approval.
  if (def.type === "client") {
    if (data._display_approved !== true) errors._display_approved = "Confirm the permission to show this client's name publicly (Approvals) before publishing. Without permission, leave the client as a draft.";
    if ((!isEmpty(data.logo) || !isEmpty(data.logo_dark)) && data._logo_approved !== true) errors._logo_approved = "Tick \"Logo use approved\" before publishing a logo, or remove the logo (and the dark-background logo) to publish the name as text.";
  }
  if (def.type === "role" && isEmpty(data.apply_url) && isEmpty(data.apply_email)) errors.apply_url = "Add an application link or an application email.";
  return errors;
}

export const fieldByKey = (def: TypeDef, key: string) => def.fields.find((f) => f.key === key);
