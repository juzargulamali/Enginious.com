// Content Health: search (SEO), AI-answer readiness and regional completeness. Pure functions over a HealthSnapshot, so the admin
// page, a unit test and a script all get the same answers. Nothing here reads the database or the network.
// The rules mirror how the public site really resolves a page's title, description, image and address (lib/seo/metadata.ts and the
// pages under app/(site)): a check that disagreed with the site would send editors after problems that do not exist.
// Severity: "attention" only when the live site is wrong for a visitor or a search engine right now (a dead canonical, a redirect
// loop). Everything that is merely a missed opportunity is "recommended". An incomplete source gives ONE "unverified" issue, never a guess.
import { PAGE_SEO_PATHS, TYPE_DEFS, type ContentType, type Data } from "./schema.ts";
import { editorHref, isLive, recordRef, type HealthGroup, type HealthIssue, type HealthItem, type HealthSnapshot, type Severity } from "./health-types.ts";
import { toPlainText } from "../markdown.ts";
import { OFFICE_KEYS, OFFICE_STANDARD, officeLine, type OfficeKey } from "../seo/offices.ts";

// ---- thresholds (also shown by components/admin/SearchPreview.tsx; keep the two in step)
export const SEO_LIMITS = { title: 60, descriptionMin: 50, descriptionMax: 160, faqWords: 90 } as const;
/** Fixed pages where "hide from search engines" is almost certainly a mistake. */
const IMPORTANT_PAGES = ["home", "work", "technologies", "solutions", "company", "contact", "uae", "saudi-arabia", "europe"];
const REDIRECTS_HREF = "/admin/redirects";

const s = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" && v ? [v] : []);
const same = (a: string, b: string) => a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();
/** A site path without query, fragment or trailing slash. */
export const normPath = (p: string) => { const x = p.trim().split(/[?#]/)[0]; return x.length > 1 ? x.replace(/\/+$/, "") : x; };

function make(group: HealthGroup, code: string, severity: Severity, item: HealthItem | null, detail: string, text: { what: string; why: string; fix: string }, href: string, scope: HealthIssue["scope"] = item ? "live" : "site"): HealthIssue {
  return {
    id: `${code}:${item?.id ?? "site"}:${detail}`, code, group, severity, record: item ? recordRef(item) : null, scope,
    // "Recommended" search gaps do not break anything a visitor sees; only "attention" means the live site is wrong now.
    visitorsAffected: severity === "unverified" ? null : severity === "attention" || severity === "critical",
    ...text, href,
  };
}

// ----------------------------------------------------------------------------------------------- live pages
interface LivePage {
  item: HealthItem; d: Data; path: string;
  /** The title the page really gets, before " | site name". Empty when it comes from built-in text this module cannot see. */
  title: string;
  /** The description the page really gets. Empty = none known. */
  description: string;
  /** false: the description is the page's own text (summary, excerpt...), not a written search description. */
  writtenDescription: boolean;
  /** true for fixed pages: an empty title or description means "the built-in text is used", which is not a gap. */
  builtInFallback: boolean;
  /** Media ids the public page tries, in order, when no sharing image is chosen. */
  imageFallbacks: string[];
}

/** Every live record that has a public address of its own, with the title and description the public page resolves for it. */
export function livePages(snap: HealthSnapshot): LivePage[] {
  const out: LivePage[] = [];
  for (const item of snap.items) {
    if (!isLive(item, snap) || !item.live) continue;
    const d = item.live, slug = item.liveSlug ?? item.slug, name = s(item.liveTitle ?? item.title);
    const seoTitle = s(d.seo_title), seoDesc = s(d.seo_description);
    const base = { item, d, writtenDescription: !!seoDesc, builtInFallback: false };
    const media = [s(d.video_poster), ...strs(d.media)].filter(Boolean);
    if (item.type === "project") out.push({ ...base, path: `/work/${slug}`, title: seoTitle || (d.case_study === true ? `${name}: case study` : name), description: seoDesc || s(d.summary), imageFallbacks: media });
    else if (item.type === "technology") out.push({ ...base, path: `/technologies/${slug}`, title: seoTitle || name, description: seoDesc || s(d.short_answer) || s(d.summary), imageFallbacks: media });
    else if (item.type === "article") out.push({ ...base, path: `/insights/${slug}`, title: seoTitle || name, description: seoDesc || s(d.excerpt) || toPlainText(s(d.body), 160), imageFallbacks: [s(d.cover)].filter(Boolean) });
    else if (item.type === "role") out.push({ ...base, path: `/careers/${slug}`, title: seoTitle || `${name} (${s(d.location)})`, description: seoDesc || toPlainText(typeof d.description === "string" ? d.description : "", 160), imageFallbacks: [] });
    else if (item.type === "page_seo" && PAGE_SEO_PATHS[slug]) out.push({ ...base, builtInFallback: true, path: PAGE_SEO_PATHS[slug], title: seoTitle, description: seoDesc, imageFallbacks: [] });
  }
  return out;
}

const PREFIX_TYPE: [string, ContentType][] = [["/work/", "project"], ["/technologies/", "technology"], ["/insights/", "article"], ["/careers/", "role"]];
/**
 * Whether a site path is a page visitors can open. "unknown" when the answer depends on content this snapshot does not hold:
 * a type still served from the built-in starter content, or an area outside the content pages (admin, API, files).
 */
function pathState(path: string, pages: LivePage[], snap: HealthSnapshot): "exists" | "missing" | "unknown" {
  const p = normPath(path);
  if (Object.values(PAGE_SEO_PATHS).includes(p)) return "exists"; // fixed routes exist whether or not their search settings are published
  if (pages.some((x) => x.path === p)) return "exists";
  const hit = PREFIX_TYPE.find(([pre]) => p.startsWith(pre));
  if (hit) return snap.initialised.includes(hit[1]) ? "missing" : "unknown";
  return /^\/(admin|api|setup-check|_next|brand|images)(\/|$)/.test(p) || /\.[a-z0-9]{2,5}$/i.test(p) ? "unknown" : "missing";
}

const publicImage = (snap: HealthSnapshot, id: string) => { const m = snap.media.find((x) => x.id === id); return !!m && m.visibility === "public" && m.kind !== "document" && !!m.width && !!m.height; };
const label = (i: HealthItem) => `${TYPE_DEFS[i.type].label} "${s(i.liveTitle ?? i.title)}"`;

// ----------------------------------------------------------------------------------------------- SEO
export function seoIssues(snap: HealthSnapshot): HealthIssue[] {
  const out: HealthIssue[] = [];
  const add = (code: string, severity: Severity, item: HealthItem | null, detail: string, text: { what: string; why: string; fix: string }, href: string) => out.push(make("seo", code, severity, item, detail, text, href));
  const contentOk = snap.complete.items && snap.complete.published && snap.complete.adoption;
  if (!contentOk) add("seo.unverified", "unverified", null, "content", { what: "Search readiness of the live pages could not be checked.", why: "The list of content, the published copies or the list of types served from the CMS could not be read completely, so any result would be a guess.", fix: "Reload this page. If it keeps happening, check the database connection." }, "/admin");
  if (!snap.complete.redirects) add("seo.unverified", "unverified", null, "redirects", { what: "Redirects could not be checked.", why: "The redirect list could not be read completely.", fix: "Reload this page. If it keeps happening, check the database connection." }, REDIRECTS_HREF);

  const pages = contentOk ? livePages(snap) : [];
  if (contentOk) {
    const settings: Data = snap.items.find((i) => i.type === "setting" && i.slug === "site" && isLive(i, snap))?.live ?? {};
    const siteName = s(settings.company_name) || "Enginious";
    if (!snap.complete.media) add("seo.unverified", "unverified", null, "media", { what: "Sharing images could not be checked.", why: "The media library could not be read completely.", fix: "Reload this page." }, "/admin/media");

    for (const p of pages) {
      const it = p.item, d = p.d;
      // ---- title
      const full = p.title ? `${p.title} | ${siteName}` : "";
      if (full.length > SEO_LIMITS.title) add("seo.title_long", "recommended", it, "title", { what: `The search title of ${label(it)} is ${full.length} characters with the site name added.`, why: `Search results usually cut titles after about ${SEO_LIMITS.title} characters, so the end may not show.`, fix: s(d.seo_title) ? "Shorten the Search title, then publish." : "Write a shorter Search title (the page heading stays as it is), then publish." }, editorHref(it, "seo_title"));
      // ---- description
      const len = p.description.length;
      if (!len && !p.builtInFallback) add("seo.description_missing", "recommended", it, "description", { what: `${label(it)} has no search description.`, why: "Search engines and AI assistants then pick their own text from the page, which may not be the part you would choose.", fix: "Write one or two plain sentences in Search description, then publish." }, editorHref(it, "seo_description"));
      else if (len > SEO_LIMITS.descriptionMax) add("seo.description_long", "recommended", it, "description", { what: p.writtenDescription ? `The search description of ${label(it)} is ${len} characters.` : `${label(it)} has no search description, so its ${len}-character page text is used.`, why: `Descriptions are usually cut after about ${SEO_LIMITS.descriptionMax} characters.`, fix: p.writtenDescription ? "Shorten the Search description so the important part comes first, then publish." : `Write a Search description of ${SEO_LIMITS.descriptionMin} to ${SEO_LIMITS.descriptionMax} characters, then publish.` }, editorHref(it, "seo_description"));
      else if (len > 0 && len < SEO_LIMITS.descriptionMin) add("seo.description_short", "recommended", it, "description", { what: `The search description of ${label(it)} is only ${len} characters${p.writtenDescription ? "" : " (taken from the page text)"}.`, why: "A very short description tells a searcher little, and search engines often replace it with other text.", fix: `Write one or two full sentences (${SEO_LIMITS.descriptionMin} to ${SEO_LIMITS.descriptionMax} characters) in Search description, then publish.` }, editorHref(it, "seo_description"));
      // ---- hidden from search although it is a page the site promotes
      if (d.seo_noindex === true && (it.featured || (it.type === "page_seo" && IMPORTANT_PAGES.includes(it.liveSlug ?? it.slug)))) add("seo.noindex_important", "recommended", it, "noindex", { what: `${label(it)} is hidden from search engines${it.featured ? " although it is featured" : ", and it is one of the main pages"}.`, why: "A hidden page is left out of the sitemap and of search results, so people cannot find it through search.", fix: "If this is not intended, untick Hide from search engines and publish." }, editorHref(it, "seo_noindex"));
      // ---- canonical override
      const canon = s(d.seo_canonical) ? normPath(s(d.seo_canonical)) : "";
      if (canon && canon.startsWith("/") && !canon.startsWith("//") && canon !== p.path) {
        const target = pages.find((x) => x.path === canon);
        const state = pathState(canon, pages, snap);
        const redirected = snap.complete.redirects && snap.redirects.some((r) => r.enabled && normPath(r.source_path) === canon);
        if (state === "missing") add("seo.canonical_missing", "attention", it, "canonical", { what: `${label(it)} tells search engines its real address is ${canon}, but no live page has that address.`, why: "Search engines are sent to a page that does not exist, and this page may drop out of search results.", fix: "Clear the Canonical path override (it is rarely needed), or point it at a live page, then publish." }, editorHref(it, "seo_canonical"));
        else if (redirected) add("seo.canonical_conflict", "attention", it, "canonical-redirect", { what: `${label(it)} names ${canon} as its real address, but that address redirects somewhere else.`, why: "The two instructions contradict each other, so search engines may ignore both.", fix: "Point the Canonical path override at the final address, or clear it, then publish." }, editorHref(it, "seo_canonical"));
        else if (target && target.d.seo_noindex === true) add("seo.canonical_conflict", "attention", it, "canonical-noindex", { what: `${label(it)} names ${canon} as its real address, but that page is hidden from search engines.`, why: "Together the two settings keep both pages out of search results.", fix: "Clear the Canonical path override here, or show the other page to search engines, then publish." }, editorHref(it, "seo_canonical"));
        else if (target && s(target.d.seo_canonical) && normPath(s(target.d.seo_canonical)) !== target.path) add("seo.canonical_conflict", "recommended", it, "canonical-chain", { what: `${label(it)} names ${canon} as its real address, and that page in turn names another address.`, why: "Search engines may not follow a chain of canonical addresses.", fix: "Point the Canonical path override straight at the final page, then publish." }, editorHref(it, "seo_canonical"));
        if (d.seo_noindex === true) add("seo.canonical_conflict", "recommended", it, "canonical-and-noindex", { what: `${label(it)} is both hidden from search engines and given another canonical address.`, why: "The two settings send mixed signals. One of them is enough.", fix: "Keep only the one you mean, then publish." }, editorHref(it, "seo_canonical"));
      }
      // ---- sharing image (same order as the public page: chosen image, the page's own picture, the site default)
      if (snap.complete.media) {
        const chosen = s(d.seo_image);
        const fallback = [...p.imageFallbacks, s(settings.default_seo_image)].filter(Boolean).some((id) => publicImage(snap, id));
        if (chosen && !publicImage(snap, chosen)) add("seo.image_not_public", "attention", it, "image", { what: `The sharing image chosen for ${label(it)} is not a public image, so it is not shown when the page is shared.`, why: fallback ? "Another picture is used instead of the one you chose." : "The link is shared with no picture at all.", fix: "Open the image in Media and set its Visibility to Public, or choose another Sharing image, then publish." }, editorHref(it, "seo_image"));
        else if (!chosen && !fallback) add("seo.image_missing", "recommended", it, "image", { what: `${label(it)} has no sharing image.`, why: "When the link is shared in a message or on social media it appears as text only.", fix: "Choose a Sharing image (landscape, about 1200 x 630), or set a Default sharing image in Site settings, then publish." }, editorHref(it, "seo_image"));
      }
    }

    // ---- duplicates across live pages (the other record is named so the editor can compare)
    const dup = (key: "title" | "description", code: string, field: string, noun: string) => {
      const groups = new Map<string, LivePage[]>();
      for (const p of pages) { const v = p[key].toLowerCase(); if (v) groups.set(v, [...(groups.get(v) ?? []), p]); }
      for (const g of groups.values()) if (g.length > 1) for (const p of g) {
        const others = g.filter((x) => x !== p);
        add(code, "recommended", p.item, field, { what: `${label(p.item)} has the same ${noun} as ${label(others[0].item)}${others.length > 1 ? ` and ${others.length - 1} more` : ""}.`, why: "Pages that look identical in search results compete with each other, and a searcher cannot tell them apart.", fix: `Give each page its own ${noun === "search title" ? "Search title" : "Search description"}, then publish.` }, editorHref(p.item, field));
      }
    };
    dup("title", "seo.title_duplicate", "seo_title", "search title");
    dup("description", "seo.description_duplicate", "seo_description", "search description");

    // ---- FAQ answers: a concise answer is what gets quoted
    for (const it of snap.items) {
      if (it.type !== "faq" || !isLive(it, snap) || !it.live) continue;
      const words = toPlainText(typeof it.live.answer === "string" ? it.live.answer : "", 100000).split(/\s+/).filter(Boolean).length;
      if (words > SEO_LIMITS.faqWords) add("seo.faq_long", "recommended", it, "answer", { what: `The answer to "${s(it.liveTitle ?? it.title)}" is ${words} words long.`, why: "Search engines and AI assistants may quote a short, direct answer. A long one may be cut or passed over.", fix: `Put the direct answer in the first one or two sentences and keep the whole answer under about ${SEO_LIMITS.faqWords} words, then publish. Longer detail can go on a page of its own.` }, editorHref(it, "answer"));
    }

    // ---- internal links, as far as relationships show them. Every project and technology is linked from its listing page;
    // this finds the ones with NO relationship to other content at all. Both directions count (a project that lists a technology
    // connects the two), so a record is reported only when nothing could link to it whichever page renders the relationship.
    const liveItems = snap.items.filter((i) => isLive(i, snap) && i.live);
    const linked = { project: new Set<string>(), technology: new Set<string>() };
    for (const i of liveItems) {
      const d = i.live!;
      if (i.type !== "project") for (const x of [...strs(d.projects), ...strs(d.project)]) linked.project.add(x);
      if (i.type !== "technology") for (const x of strs(d.technologies)) linked.technology.add(x);
      if (i.type === "project" && strs(d.technologies).length) linked.project.add(i.liveSlug ?? i.slug);
      if (i.type === "technology" && strs(d.projects).length) linked.technology.add(i.liveSlug ?? i.slug);
    }
    for (const type of ["project", "technology"] as const) for (const p of pages) {
      if (p.item.type !== type || p.d.seo_noindex === true || linked[type].has(p.item.liveSlug ?? p.item.slug)) continue;
      add("seo.no_inbound_links", "recommended", p.item, "links", { what: `No other content links to ${label(p.item)}. It is reachable only from the ${type === "project" ? "Work" : "Technologies"} list.`, why: "Links between related pages help visitors, search engines and AI assistants understand what a page is about and how important it is.", fix: type === "project" ? "Add the technologies used to this project, or pick this project as a related project on a technology, solution or article, then publish." : "Add this technology to the projects that used it, or to a solution or article, then publish." }, editorHref(p.item, type === "project" ? "technologies" : "projects"));
    }
  }

  // ----------------------------------------------------------------------------------------------- redirects
  if (snap.complete.redirects) {
    const live = snap.redirects.filter((r) => r.enabled);
    const map = new Map(live.map((r) => [normPath(r.source_path), r.target.trim()]));
    const next = (p: string) => { const t = map.get(p); return t !== undefined && t.startsWith("/") && !t.startsWith("//") ? normPath(t) : null; };
    const loops = new Set<string>();
    for (const r of live) {
      const src = normPath(r.source_path), target = r.target.trim(), internal = target.startsWith("/") && !target.startsWith("//");
      // follow the chain from this source
      const seen = [src]; let at = next(src), loop = false;
      while (at !== null && seen.length <= map.size + 1) { if (seen.includes(at)) { loop = true; break; } seen.push(at); at = next(at); }
      if (loop) {
        const members = seen.slice(seen.indexOf(at!)), key = members.slice().sort().join(" ");
        if (members.includes(src) && !loops.has(key)) { loops.add(key); add("seo.redirect_loop", "attention", null, key, { what: `These redirects send visitors round in a circle: ${[...members, members[0]].join(" → ")}.`, why: "The browser gives up with an error, so the page cannot be opened at all.", fix: "Open Redirects and remove or correct one of them so the chain ends at a real page." }, REDIRECTS_HREF); }
        continue;
      }
      if (internal && seen.length > 2) add("seo.redirect_chain", "recommended", null, src, { what: `The redirect from ${src} takes ${seen.length - 1} jumps to arrive: ${seen.join(" → ")}.`, why: "Each extra jump slows the visitor down, and search engines may stop following a long chain.", fix: `Open Redirects and point ${src} straight at ${seen[seen.length - 1]}.` }, REDIRECTS_HREF);
      if (!contentOk) continue; // the two checks below need the list of live pages
      const owner = pages.find((p) => p.path === src);
      if (owner || Object.values(PAGE_SEO_PATHS).includes(src)) add("seo.redirect_hides_page", "attention", owner?.item ?? null, src, { what: `${src} is a live page, but a redirect sends everyone who opens it to ${target}.`, why: "The redirect is applied first, so visitors and search engines can never reach the page.", fix: `Open Redirects and remove or switch off the redirect from ${src}, unless the page itself should be unpublished.` }, REDIRECTS_HREF);
      if (internal && seen.length === 2 && pathState(target, pages, snap) === "missing") add("seo.redirect_target_missing", "attention", null, src, { what: `The redirect from ${src} points at ${normPath(target)}, which is not a live page.`, why: "Visitors following an old link land on a Page not found message.", fix: "Open Redirects and point it at a live page, or publish the page it should lead to." }, REDIRECTS_HREF);
    }
  }
  return out;
}

// ----------------------------------------------------------------------------------------------- regional
/**
 * HOOK for a later phase: multilingual content. Today the site is English only, so there is nothing to compare and this returns
 * nothing. When reviewed translations exist (see docs/architecture.md, Internationalisation plan), check here per office that each
 * translated regional page exists, is published and is not older than its English source. Do not report missing translations before then.
 */
function translationIssues(snap: HealthSnapshot, office: OfficeKey): HealthIssue[] {
  void snap; void office; // nothing to check until translations exist
  return [];
}

export function regionalIssues(snap: HealthSnapshot): HealthIssue[] {
  const out: HealthIssue[] = [];
  const LIST = "/admin/content/region";
  if (!snap.complete.items || !snap.complete.published || !snap.complete.adoption) {
    return [make("regional", "regional.unverified", "unverified", null, "content", { what: "Regional content could not be checked.", why: "The list of content, the published copies or the list of types served from the CMS could not be read completely.", fix: "Reload this page. If it keeps happening, check the database connection." }, LIST)];
  }
  for (const key of OFFICE_KEYS) {
    const o = OFFICE_STANDARD[key], office = `the ${o.city} office`;
    const item = snap.items.find((i) => i.type === "region" && i.slug === key && i.status !== "archived");
    if (!item) {
      out.push(make("regional", "regional.record_missing", "recommended", null, key, { what: `There is no Regions and offices record for ${office} (${officeLine(key)}).`, why: "The regional page and Contact card then show only the built-in text, which cannot be edited.", fix: "Open Regions and offices and create or import the record. Add contact details and local services when they are confirmed." }, LIST));
      continue;
    }
    // Visitors see the published copy; a record that is not live yet is checked as a draft so it can be completed before publishing.
    const live = isLive(item, snap) && !!item.live;
    const d: Data = live ? item.live! : item.draft;
    const scope: HealthIssue["scope"] = live ? "live" : "draft";
    const add = (code: string, field: string, text: { what: string; why: string; fix: string }, href = editorHref(item, field)) => out.push(make("regional", code, "recommended", item, field, text, href, scope));
    const then = live ? ", then publish" : "";

    // ---- contact: an empty value is a normal state (enquiries use the general contact), never an error, and never to be guessed
    if (!s(d.email)) add("regional.email_missing", "email", { what: `No contact email is recorded for ${office}.`, why: "Enquiries for this office fall back to the general contact, which works, but visitors do not see a local address.", fix: `Add it when it is confirmed${then}. Until then nothing needs to change.` });
    if (!s(d.phone)) add("regional.phone_missing", "phone", { what: `No contact phone is recorded for ${office}.`, why: "The regional page shows the general contact phone instead.", fix: `Add it when it is confirmed${then}. Until then nothing needs to change.` });
    // ---- services
    if (strs(d.services_local).length + strs(d.services_dubai).length === 0) add("regional.services_missing", "services_local", { what: `The page for ${office} does not say which services are delivered locally and which are supported by the Dubai team.`, why: "The page then lists every service without that distinction, so it says little that is specific to this office.", fix: `Pick the services for each list when it is confirmed what is local${then}. Do not mark a service as local before it is confirmed.` });
    if (!s(d.short_answer)) add("regional.short_answer_missing", "short_answer", { what: `${office[0].toUpperCase()}${office.slice(1)} has no short answer saying what it delivers.`, why: "A short answer is shown on the regional page and gives search engines and AI assistants one or two factual sentences they may use about an office.", fix: `Write one or two confirmed, factual sentences in Short answer${then}. Add local capabilities when they are confirmed.` });
    // ---- featured projects
    if (strs(d.projects).length === 0) add("regional.projects_missing", "projects", { what: `No featured projects are chosen for ${office}.`, why: key === "europe" ? "The Europe page then shows no project list at all." : "The page then shows the first projects recorded for the region, which may not be the strongest ones.", fix: `Pick the projects to feature from the existing published projects${then}.` });
    // ---- search title and description. The regional page reads them from Page search settings; the description falls back to this
    // record's Short answer and then to built-in text (see app/(site)/uae|saudi-arabia|europe/page.tsx).
    const seoItem = snap.items.find((i) => i.type === "page_seo" && i.slug === o.pageKey && i.status !== "archived");
    const seo: Data = seoItem && isLive(seoItem, snap) && seoItem.live ? seoItem.live : {};
    const seoHref = (field: string) => (seoItem ? editorHref(seoItem, field) : "/admin/content/page_seo");
    if (!s(seo.seo_title)) add("regional.seo_title_missing", "seo_title", { what: `The ${o.path} page has no search title of its own.`, why: "It uses the short built-in title, which does not name the office or what it does.", fix: `Open Page search settings for this page and write a Search title, for example one that names ${o.place}, then publish.` }, seoHref("seo_title"));
    if (!s(seo.seo_description) && !s(d.short_answer)) add("regional.seo_description_missing", "seo_description", { what: `The ${o.path} page has no search description of its own.`, why: "It uses built-in text that cannot be edited.", fix: "Open Page search settings for this page and write a Search description, or fill in the office's Short answer, then publish." }, seoHref("seo_description"));
    // ---- naming: one wording for each office everywhere
    const naming: [string, string, string[]][] = [["role_label", "Role", [o.role]], ["card_subtitle", "Contact card subtitle", [o.role]], ["card_title", "Contact card title", [o.city, o.place]], ["city", "City", [o.place, o.city]]];
    for (const [field, fieldLabel, accepted] of naming) {
      const v = s(d[field]);
      if (v && !accepted.some((a) => same(a, v))) add("regional.naming", field, { what: `${fieldLabel} for ${office} reads "${v}". The standard wording is "${accepted[0]}".`, why: `The office is named ${officeLine(key)} everywhere else. Different wording on different pages looks like different offices to visitors and to search engines.`, fix: `Change ${fieldLabel} to "${accepted[0]}"${then}.` });
    }
    out.push(...translationIssues(snap, key));
  }
  return out;
}
