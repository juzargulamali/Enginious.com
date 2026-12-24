// Review notes: things an editor should look at before (or after) publishing. Pure, so the editor shows them live while typing,
// the dashboard lists them per record and a unit test runs them on fixtures. Notes never stop a draft from being saved;
// only a note with level "block" stops publishing (publishItem applies the same rule on the server).
import type { ContentType, Data, Field, TypeDef } from "./schema.ts";
import { TYPE_DEFS } from "./schema.ts";
import { sectorKey, sectorOptions, titleYearConflict, coverFor, listingMedia } from "../listing.ts";
import { industryOf, type IndustryDef } from "./dictionary.ts";
import { countriesFromLocation, countryName } from "../../content/countries.ts";
import { coverIdOf, parseVideoUrl } from "../video.ts";
import { PLACES_DATA } from "../../content/places.ts";
import { matchLevel } from "../../content/mapMatch.ts";

export interface ReviewNote { field: string; level: "block" | "warn" | "info"; text: string }
export interface RefOption { slug: string; title: string; status: string }
export interface ReviewContext {
  /** Non-archived items per type, as offered by the link pickers. A type that is absent is not checked. */
  refs?: Partial<Record<ContentType, RefOption[]>>;
  /** Sector text of the OTHER projects. */
  sectors?: string[]; /** The managed industry list (working copy of Site settings). */ industries?: IndustryDef[];
  /** The technology categories in the working copy of Site settings (may include unpublished edits). Guidance only. */
  categories?: { key: string; label: string }[];
  /** The categories the public site uses now (published settings, or the built-in list). This is the list that decides what may go live. */
  publishedCategories?: { key: string; label: string }[];
  /** Extra map locations from Site settings. */
  mapPlaces?: { id: string; name: string; aliases?: string[] }[];
  /** Ids of the public images in the media library. Absent: every id is assumed usable. */
  publicImages?: string[];
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" && v ? [v] : []);
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function refNotes(fields: Field[], data: Data, ctx: ReviewContext, out: ReviewNote[]) {
  for (const f of fields) {
    if ((f.type !== "ref" && f.type !== "refs") || !f.refType) continue;
    const opts = ctx.refs?.[f.refType];
    if (!opts) continue;
    const label = TYPE_DEFS[f.refType].label.toLowerCase();
    for (const slug of strs(data[f.key])) {
      const hit = opts.find((o) => o.slug === slug);
      if (!hit) out.push({ field: f.key, level: "warn", text: `${f.label}: "${slug}" does not match any current ${label} (it may have been renamed, archived or deleted), so nothing is shown for it on the public site. Remove it and add the current ${label} from the list.` });
      else if (hit.status !== "published") out.push({ field: f.key, level: "info", text: `${f.label}: "${hit.title}" is not published, so it stays hidden on the public site until it is.` });
    }
  }
}

/** What a project's card and page can show, in the three ways the dashboard reports separately. */
export function projectMediaState(data: Data, hasImage: (id: string) => boolean = () => true) {
  const video = s(data.video_url);
  const cover = coverFor({ poster: coverIdOf(data), media: listingMedia(data), parsed: video ? parseVideoUrl(video) : null }, hasImage);
  return { photos: strs(data.media).length, cover, video: !!video };
}

export function reviewNotes(def: Pick<TypeDef, "type" | "fields">, item: { title: string; data: Data }, ctx: ReviewContext): ReviewNote[] {
  const out: ReviewNote[] = [];
  const d = item.data;
  refNotes(def.fields, d, ctx, out);

  if (def.type === "project") {
    const stated = titleYearConflict(item.title, d.year);
    if (stated) out.push({ field: "year", level: "warn", text: `The title says ${stated} but Year is ${d.year}. Check which is right; nothing is changed automatically.` });
    const sector = s(d.sector);
    if (sector && ctx.sectors) {
      const same = sectorOptions(ctx.sectors).find((o) => o.key === sectorKey(sector));
      if (same && same.label !== sector.replace(/\s+/g, " ")) out.push({ field: "sector", level: "info", text: `Other projects spell this sector "${same.label}". The Work filter treats both as one sector and shows that spelling; use it here to keep the list tidy.` });
    }
    if (sector && ctx.industries?.length) {
      const hit = industryOf(sector, ctx.industries);
      if (!hit) out.push({ field: "sector", level: "info", text: `"${sector}" is not in the industry list, so visitors see it as its own industry in the Work filter. Choose a listed industry (${ctx.industries.slice(0, 6).map((i) => i.label).join(", ")}${ctx.industries.length > 6 ? "…" : ""}), or add this one under Industries.` });
      else if (sectorKey(hit.label) !== sectorKey(sector)) out.push({ field: "sector", level: "info", text: `Visitors see this as "${hit.label}", the name in the industry list. The text here can stay as it is.` });
    }
    const location = s(d.location);
    if (location) {
      const places = [...PLACES_DATA.filter((p) => p.project).map((p) => ({ id: p.id, name: p.name, aliases: [] as string[] })), ...(ctx.mapPlaces ?? []).map((p) => ({ id: p.id, name: p.name, aliases: p.aliases ?? [] }))];
      const levels = places.map((p) => ({ p, level: matchLevel(p, location, p.aliases) })).filter((x) => x.level);
      if (levels.length === 0) out.push({ field: "location", level: "info", text: "This Location does not name any place on the map, so the project has no map pin. Name a city or country that is on the map, or add the place under Site settings, Extra map locations." });
      else if (levels.every((x) => x.level === "country")) out.push({ field: "location", level: "info", text: `This Location names only a country, so the map lists the project under ${levels.map((x) => x.p.name).join(", ")} marked "country level". Add the city if it is known.` });
    }
    const chosen = Array.isArray(d.countries) ? (d.countries as unknown[]).filter((x) => typeof x === "string" && x) : [];
    if (s(d.location) && chosen.length === 0) {
      const read = countriesFromLocation(s(d.location));
      if (read.length === 0) out.push({ field: "countries", level: "info", text: "The Location does not state a country clearly, so this project is not listed under any country in the Work filter. Choose its country or countries here; the Location text stays as written." });
      else if (read.length > 1) out.push({ field: "countries", level: "info", text: `This project is listed under each country read from the Location: ${read.map(countryName).join(", ")}. If that is not complete or not right, choose the countries here.` });
    }
    const m = projectMediaState(d, ctx.publicImages ? (id) => ctx.publicImages!.includes(id) : undefined);
    if (m.cover.kind === "none") out.push({ field: "video_poster", level: "info", text: "No cover source: no card cover, no usable project photo and no video. The Work card shows the branded text panel instead of a picture." });
    else if (m.cover.kind !== "image") out.push({ field: "video_poster", level: "info", text: `The card cover relies on the ${m.cover.kind === "youtube" ? "YouTube" : "Google Drive"} thumbnail, an external address that is not checked here. Choose a Card cover / Video poster image for a dependable cover.` });
  }

  if (def.type === "technology" && (ctx.categories || ctx.publishedCategories)) {
    // What may go live is decided by the PUBLISHED list alone. The working copy of Site settings only shapes the wording.
    const cat = s(d.category);
    const live = ctx.publishedCategories, working = ctx.categories;
    const inLive = !!live?.some((c) => c.key === cat), inWorking = !!working?.some((c) => c.key === cat);
    if (!cat) out.push({ field: "category", level: "warn", text: "No category yet. You can keep saving this draft; choose a category before publishing." });
    else if (live && !inLive && inWorking) out.push({ field: "category", level: "block", text: `The category "${working!.find((c) => c.key === cat)!.label}" is in Site settings but has not been published, so the public site does not have it yet. Publish Site settings first, then publish this technology.` });
    else if (live ? !inLive : !inWorking) out.push({ field: "category", level: "block", text: `The category "${cat}" is not in the published category list (Site settings, Technology categories). Choose a current category; this technology cannot be published or updated live until then.` });
    else if (live && working && !inWorking) out.push({ field: "category", level: "warn", text: `The category "${live.find((c) => c.key === cat)!.label}" is removed in unpublished Site settings changes. Those settings cannot be published while a published technology still uses the category; choose another category for this technology first.` });
  }
  return out;
}

/** The notes that stop publishing, as field errors. */
export const publishBlocks = (notes: ReviewNote[]) => Object.fromEntries(notes.filter((n) => n.level === "block").map((n) => [n.field, n.text]));
