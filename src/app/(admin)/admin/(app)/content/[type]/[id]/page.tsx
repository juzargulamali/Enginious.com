import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaffPage } from "@/lib/cms/auth";
import { getItem, getRevisions, listOptions } from "@/lib/cms/items";
import { listMediaOptions } from "@/lib/cms/media-list";
import { CONTENT_TYPES, typeDef, type ContentType } from "@/lib/cms/schema";
import { supabaseUser } from "@/lib/supabase/server";
import { resolveTechCategories, TECH_CATEGORIES } from "@/content/technologies";
import { ContentEditor } from "@/components/admin/ContentEditor";
import type { RefMap } from "@/components/admin/fields/types";
import type { ReviewContext } from "@/lib/cms/review";
import { liveTechCategories, type PublishCheckClient } from "@/lib/cms/publish-check";
import { sectorOptions } from "@/lib/listing";
import { slugify } from "@/lib/cms/schema";

export const metadata: Metadata = { title: "Edit" };

export default async function EditItem({ params }: { params: Promise<{ type: string; id: string }> }) {
  const staff = await requireStaffPage();
  const { type, id } = await params;
  const def = typeDef(type);
  if (!def) notFound();
  const item = await getItem(id);
  if (!item || item.type !== def.type) notFound();

  const refTypes = new Set<ContentType>();
  const collect = (fields: typeof def.fields) => fields.forEach((f) => { if (f.refType) refTypes.add(f.refType); if (f.fields) collect(f.fields); });
  collect(def.fields);
  const [revisions, media, ...refLists] = await Promise.all([getRevisions(id), listMediaOptions(), ...[...refTypes].map((t) => listOptions(t))]);
  const refs: RefMap = {};
  [...refTypes].forEach((t, i) => { refs[t] = refLists[i]; });
  void CONTENT_TYPES;

  // Live option lists: technology categories are records in Site settings. An untouched settings item starts from the built-in list so nothing has to be retyped.
  let fields = def.fields;
  let data = item.draft;
  // Review notes (stale links, sector spelling, map, cover, category): everything the editor needs to compute them while typing.
  const review: ReviewContext = { refs, publicImages: media.filter((m) => m.kind !== "document" && m.visibility === "public").map((m) => m.id) };
  const defaultCats = TECH_CATEGORIES.map((c) => ({ label: c.label, key: c.key, blurb: c.blurb }));
  if (def.type === "setting" && data.technology_categories === undefined) data = { ...data, technology_categories: defaultCats };
  if (def.fields.some((f) => f.optionsFrom === "tech_categories")) {
    const sb = await supabaseUser();
    const { data: row } = sb ? await sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle() : { data: null };
    const cats = resolveTechCategories((row?.draft as Record<string, unknown> | undefined)?.technology_categories);
    const have = typeof data.category === "string" ? data.category : "";
    const options = cats.map((c) => ({ value: c.key, label: c.label }));
    if (have && !options.some((o) => o.value === have)) options.push({ value: have, label: `${have} (no longer in the category list)` }); // never blank out an existing choice
    fields = def.fields.map((f) => f.optionsFrom === "tech_categories" ? { ...f, options } : f);
    review.categories = cats.map((c) => ({ key: c.key, label: c.label }));
    // The list that decides what may go live is the published one. If it cannot be read the editor still guides from the working copy; publishing itself re-reads it and refuses on a failed read.
    const live = sb ? await liveTechCategories(sb as unknown as PublishCheckClient) : null;
    if (live?.ok) review.publishedCategories = live.value.map((c) => ({ key: c.key, label: c.label }));
  }
  if (def.type === "project") {
    const sb = await supabaseUser();
    const [{ data: others }, { data: site }] = sb
      ? await Promise.all([sb.from("content_items").select("id,draft").eq("type", "project").neq("status", "archived").limit(1000), sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle()])
      : [{ data: null }, { data: null }];
    review.sectors = ((others ?? []) as { id: string; draft: Record<string, unknown> }[]).filter((r) => r.id !== item.id).map((r) => r.draft?.sector).filter((x): x is string => typeof x === "string");
    const places = (site?.draft as Record<string, unknown> | undefined)?.map_places;
    review.mapPlaces = (Array.isArray(places) ? places as Record<string, unknown>[] : []).filter((r) => typeof r?.name === "string" && r.name).map((r) => ({ id: `cms-${slugify(String(r.name))}`, name: String(r.name), aliases: typeof r.aliases === "string" ? r.aliases.split(",").map((a) => a.trim()).filter(Boolean) : [] }));
    const suggestions = sectorOptions(review.sectors).map((o) => o.label);
    fields = fields.map((f) => f.key === "sector" ? { ...f, suggestions, help: suggestions.length ? "Start typing to reuse a sector other projects already use, so the Work filter stays tidy." : f.help } : f);
  }

  const prefix = def.path ? def.path("{slug}").replace("{slug}", "") : "";
  return (
    <ContentEditor
      item={{ id: item.id, type: item.type, title: item.title, slug: item.slug, status: item.status, version: item.version, publishedVersion: item.published_version, publishedAt: item.published_at, updatedAt: item.updated_at, sortOrder: item.sort_order, featured: item.featured, data }}
      def={{ type: def.type, label: def.label, titleLabel: def.titleLabel, fields, fixedSlugs: def.fixedSlugs, orderable: def.orderable, featurable: def.featurable, featureLabel: def.featureLabel, publicPath: def.path ? def.path(item.slug) : null, slugPrefix: prefix }}
      media={media}
      refs={refs}
      revisions={revisions}
      role={staff.role}
      builtInCategories={def.type === "setting" ? TECH_CATEGORIES : undefined}
      review={review}
    />
  );
}
