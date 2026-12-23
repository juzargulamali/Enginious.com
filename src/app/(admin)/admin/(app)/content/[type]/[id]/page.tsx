import { canImport } from "@/lib/content/seed";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaffPage } from "@/lib/cms/auth";
import { getItem, getRevisions, listOptions } from "@/lib/cms/items";
import { listMediaOptions } from "@/lib/cms/media-list";
import { CONTENT_TYPES, typeDef, type ContentType, type Field } from "@/lib/cms/schema";
import { supabaseUser } from "@/lib/supabase/server";
import { resolveTechCategories, resolveTechTags, TECH_CATEGORIES } from "@/content/technologies";
import { ContentEditor } from "@/components/admin/ContentEditor";
import type { RefMap } from "@/components/admin/fields/types";
import type { ReviewContext } from "@/lib/cms/review";
import { liveTechCategories, type PublishCheckClient } from "@/lib/cms/publish-check";
import { sectorOptions } from "@/lib/listing";
import { industryOf, resolveIndustries } from "@/lib/cms/dictionary";
import { slugify } from "@/lib/cms/schema";
import { allRefFields, refIdsOf, showCurrentSlugs, storedSlugs, type TargetLite } from "@/lib/cms/refs";
import { compareDraftLive, type Comparison } from "@/lib/cms/compare";
import { reviewNotes } from "@/lib/cms/review";
import { readAll } from "@/lib/cms/media-list";
import { TYPE_DEFS } from "@/lib/cms/schema";
import { ComparePanel, UsedByPanel, type UsedByRow } from "@/components/admin/EditorPanels";
import { finderDefaultDraft, resolveFinder } from "@/lib/finder";
import "../../../../health.css";

export const metadata: Metadata = { title: "Edit" };

export default async function EditItem({ params, searchParams }: { params: Promise<{ type: string; id: string }>; searchParams: Promise<{ compare?: string }> }) {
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
  // Links carry the stable identity of their record: show each under the record's current slug, so a renamed target stays selected.
  let data = item.draft;
  const boundIds = Object.values(refIdsOf(data)).flatMap((m) => Object.values(m));
  if (boundIds.length) {
    const sb0 = await supabaseUser();
    const { data: targets } = sb0 ? await sb0.from("content_items").select("id,type,slug").in("id", [...new Set(boundIds)]).limit(1000) : { data: null };
    if (targets) data = showCurrentSlugs(def.type, data, new Map((targets as TargetLite[]).map((t) => [t.id, t])));
  }
  // Review notes (stale links, sector spelling, map, cover, category): everything the editor needs to compute them while typing.
  const review: ReviewContext = { refs, publicImages: media.filter((m) => m.kind !== "document" && m.visibility === "public").map((m) => m.id) };
  const defaultCats = TECH_CATEGORIES.map((c) => ({ label: c.label, key: c.key, blurb: c.blurb }));
  if (def.type === "setting" && data.technology_categories === undefined) data = { ...data, technology_categories: defaultCats };
  let tagFields: (f: Field) => Field = (f) => f;
  if (def.fields.some((f) => f.optionsFrom === "tech_tags")) {
    // Tags come from the working copy of Site settings. A retired or deleted tag stays visible on a record that already carries it, marked, so nothing is lost silently.
    const sbT = await supabaseUser();
    const [{ data: wr }, { data: lr }] = sbT ? await Promise.all([
      sbT.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle(),
      sbT.from("content_published").select("data").eq("type", "setting").eq("slug", "site").maybeSingle(),
    ]) : [{ data: null }, { data: null }];
    const workTags = resolveTechTags((wr?.draft as Record<string, unknown> | undefined)?.technology_tags);
    const liveKeys = new Set(resolveTechTags((lr?.data as Record<string, unknown> | undefined)?.technology_tags).filter((t) => !t.retired).map((t) => t.key));
    const have = Array.isArray(data.tags) ? (data.tags as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const options = workTags.filter((t) => !t.retired || have.includes(t.key)).map((t) => ({ value: t.key, label: t.retired ? `${t.label} (retired: hidden from visitors)` : liveKeys.has(t.key) ? t.label : `${t.label} (not public until Site settings is published)` }));
    for (const k of have) if (!options.some((o) => o.value === k)) options.push({ value: k, label: `${k} (no longer in the tag list)` });
    tagFields = (f) => (f.optionsFrom === "tech_tags" ? { ...f, options, help: `${f.help ?? ""}${workTags.length ? "" : " No tags exist yet: add the first ones under Technology tags."}` } : f);
  }
  if (def.fields.some((f) => f.optionsFrom === "tech_categories")) {
    const sb = await supabaseUser();
    const { data: row } = sb ? await sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle() : { data: null };
    const cats = resolveTechCategories((row?.draft as Record<string, unknown> | undefined)?.technology_categories);
    const have = typeof data.category === "string" ? data.category : "";
    const options = cats.map((c) => ({ value: c.key, label: c.label }));
    if (have && !options.some((o) => o.value === have)) options.push({ value: have, label: `${have} (no longer in the category list)` }); // never blank out an existing choice
    fields = def.fields.map((f) => f.optionsFrom === "tech_categories" ? { ...f, options } : f);
    fields = fields.map(tagFields);
    review.categories = cats.map((c) => ({ key: c.key, label: c.label }));
    // The list that decides what may go live is the published one. If it cannot be read the editor still guides from the working copy; publishing itself re-reads it and refuses on a failed read.
    const live = sb ? await liveTechCategories(sb as unknown as PublishCheckClient) : null;
    if (live?.ok) review.publishedCategories = live.value.map((c) => ({ key: c.key, label: c.label }));
  }
  // Phase 5: option lists that live in other records, for fields at any depth. Finder answers come from the Finder record's working
  // copy (the built-in list until one exists); categories and tags inside the Finder's own rows come from Site settings' working copy.
  const nested = (fs: Field[]): Field[] => fs.flatMap((f) => [f, ...(f.fields ? nested(f.fields) : [])]);
  const wanted = new Set(nested(def.fields).filter((f) => f.optionsFrom && !f.options).map((f) => f.optionsFrom!));
  if (def.type === "finder" || [...wanted].some((w) => w.startsWith("finder_"))) {
    const sbF = await supabaseUser();
    const [{ data: fr }, { data: sr }] = sbF ? await Promise.all([
      sbF.from("content_items").select("draft").eq("type", "finder").eq("slug", "experience-finder").maybeSingle(),
      sbF.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle(),
    ]) : [{ data: null }, { data: null }];
    if (def.type === "finder" && data.events === undefined && data.objectives === undefined && data.preferences === undefined) data = { ...finderDefaultDraft(), ...data };
    const cfg = resolveFinder(def.type === "finder" ? data : (fr?.draft as Record<string, unknown> | undefined));
    const site = sr?.draft as Record<string, unknown> | undefined;
    const sets: Record<string, { value: string; label: string }[]> = {
      finder_events: cfg.events.filter((x) => !x.neutral).map((x) => ({ value: x.key, label: x.hidden ? `${x.label} (hidden from visitors)` : x.label })),
      finder_objectives: cfg.objectives.filter((x) => !x.neutral).map((x) => ({ value: x.key, label: x.hidden ? `${x.label} (hidden from visitors)` : x.label })),
      finder_preferences: cfg.preferences.filter((x) => !x.neutral).map((x) => ({ value: x.key, label: x.hidden ? `${x.label} (hidden from visitors)` : x.label })),
      tech_categories: resolveTechCategories(site?.technology_categories).map((c) => ({ value: c.key, label: c.label })),
      tech_tags: resolveTechTags(site?.technology_tags).filter((t) => !t.retired).map((t) => ({ value: t.key, label: t.label })),
    };
    const fill = (f: Field, value: unknown): Field => {
      if (f.fields) return { ...f, fields: f.fields.map((sf) => fill(sf, Array.isArray(value) ? value.flatMap((r) => (r && typeof r === "object" ? (r as Record<string, unknown>)[sf.key] : [])) : undefined)) };
      if (!f.optionsFrom || f.options) return f;
      const options = [...(sets[f.optionsFrom] ?? [])];
      // A value that is no longer in its list stays visible and removable; it is never dropped silently.
      for (const k of (Array.isArray(value) ? value : [value]).flat()) if (typeof k === "string" && k && !options.some((x) => x.value === k)) options.push({ value: k, label: `${k} (no longer in the list)` });
      return { ...f, options };
    };
    fields = fields.map((f) => fill(f, data[f.key]));
  }
  if (def.type === "project") {
    const sb = await supabaseUser();
    const [{ data: others }, { data: site }] = sb
      ? await Promise.all([sb.from("content_items").select("id,draft").eq("type", "project").neq("status", "archived").limit(1000), sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle()])
      : [{ data: null }, { data: null }];
    review.sectors = ((others ?? []) as { id: string; draft: Record<string, unknown> }[]).filter((r) => r.id !== item.id).map((r) => r.draft?.sector).filter((x): x is string => typeof x === "string");
    const places = (site?.draft as Record<string, unknown> | undefined)?.map_places;
    review.mapPlaces = (Array.isArray(places) ? places as Record<string, unknown>[] : []).filter((r) => typeof r?.name === "string" && r.name).map((r) => ({ id: `cms-${slugify(String(r.name))}`, name: String(r.name), aliases: typeof r.aliases === "string" ? r.aliases.split(",").map((a) => a.trim()).filter(Boolean) : [] }));
    review.industries = resolveIndustries((site?.draft as Record<string, unknown> | undefined)?.industries);
    const listed = review.industries.map((i) => i.label);
    const suggestions = [...listed, ...sectorOptions(review.sectors).map((o) => o.label).filter((l) => !industryOf(l, review.industries!))];
    fields = fields.map((f) => f.key === "sector" ? { ...f, suggestions, help: listed.length ? "Start typing and choose a name from the industry list (CMS > Industries), so the Work filter stays tidy." : suggestions.length ? "Start typing to reuse a sector other projects already use, so the Work filter stays tidy." : f.help } : f);
  }

  // Draft versus live, problems on the live copy, and where this record is used: three batched reads, none per record.
  const sbx = await supabaseUser();
  let comparison: Comparison | null = null;
  let liveProblems: string[] = [];
  if (item.status === "published" && sbx) {
    const { data: pub } = await sbx.from("content_published").select("title,slug,data,sort_order,featured").eq("item_id", item.id).maybeSingle();
    if (pub) {
      const p = pub as { title: string; slug: string; data: Record<string, unknown>; sort_order: number; featured: boolean };
      comparison = compareDraftLive(def, { title: item.title, slug: item.slug, data: item.draft, sortOrder: item.sort_order, featured: item.featured }, { title: p.title, slug: p.slug, data: p.data ?? {}, sortOrder: p.sort_order, featured: p.featured }, {
        media: (m) => media.find((x) => x.id === m)?.title || undefined,
        ref: (t, sl) => refs[t as ContentType]?.find((o) => o.slug === sl)?.title,
      });
      liveProblems = reviewNotes(def, { title: p.title, data: p.data ?? {} }, review).filter((n) => n.level !== "info").map((n) => n.text);
    }
  }
  const linking = allRefFields().filter((f) => f.target === def.type);
  let usedBy: UsedByRow[] = [], usedComplete = true;
  if (linking.length && sbx) {
    const types = [...new Set(linking.map((f) => f.type))];
    const r = await readAll<{ id: string; type: ContentType; title: string; status: string; draft: Record<string, unknown> | null }>((a, b) => sbx.from("content_items").select("id,type,title,status,draft").in("type", types).neq("status", "archived").order("id", { ascending: true }).range(a, b));
    usedComplete = r.complete;
    for (const row of r.rows) {
      if (row.id === item.id) continue;
      const hit = linking.filter((f) => f.type === row.type && storedSlugs(row.draft, f.key).some((sl) => { const bound = refIdsOf(row.draft)[f.key]?.[sl]; return bound ? bound === item.id : sl === item.slug; }));
      if (hit.length) usedBy.push({ id: row.id, type: row.type, typeLabel: TYPE_DEFS[row.type].label, title: row.title, status: row.status, fields: hit.map((f) => f.label), live: row.status === "published" && item.status === "published" });
    }
    usedBy = usedBy.sort((a, b) => a.title.localeCompare(b.title));
  }
  const sp = await searchParams;

  // Site settings: the published copy, so the figures panel can show what visitors see now next to what the draft would show.
  let liveSite: { readable: boolean; data: Record<string, unknown> | null } | undefined;
  let approvalsReady = true;
  if (item.type === "setting" && item.slug === "site") {
    if (sbx) { const probe = await sbx.rpc("cms_site_approvals_ready"); approvalsReady = !probe.error && probe.data === true; }
    if (!sbx) liveSite = { readable: false, data: null };
    else { const { data: lv, error: lerr } = await sbx.from("content_published").select("data").eq("item_id", item.id).maybeSingle(); liveSite = lerr ? { readable: false, data: null } : { readable: true, data: (lv?.data as Record<string, unknown> | undefined) ?? null }; }
  }
  const activationRequired = canImport(item.type) && !(await sbx?.from("cms_type_adoption").select("type").eq("type",item.type).maybeSingle())?.data;
  const prefix = def.path ? def.path("{slug}").replace("{slug}", "") : "";
  return (
    <ContentEditor key={item.id} activationRequired={activationRequired}
      item={{ id: item.id, type: item.type, title: item.title, slug: item.slug, status: item.status, version: item.version, publishedVersion: item.published_version, publishedAt: item.published_at, updatedAt: item.updated_at, sortOrder: item.sort_order, featured: item.featured, data }}
      def={{ type: def.type, label: def.label, titleLabel: def.titleLabel, fields, fixedSlugs: def.fixedSlugs, orderable: def.orderable, featurable: def.featurable, featureLabel: def.featureLabel, publicPath: def.path ? def.path(item.slug) : null, slugPrefix: prefix }}
      media={media}
      refs={refs}
      revisions={revisions}
      role={staff.role}
      builtInCategories={def.type === "setting" ? TECH_CATEGORIES : undefined}
      review={review}
      liveProblems={liveProblems}
      liveSite={liveSite}
      approvalsReady={approvalsReady}
      seoFallbackKeys={["short_answer", "summary", "excerpt", "intro", "description"]}
      panels={{
        compare: <ComparePanel comparison={comparison} open={sp.compare === "1"} liveVersion={item.published_version} draftVersion={item.version} />,
        usedBy: linking.length ? <UsedByPanel rows={usedBy} complete={usedComplete} label={def.label.toLowerCase()} /> : undefined,
      }}
    />
  );
}
