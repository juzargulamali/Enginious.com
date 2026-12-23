// Content Health: every check in one place, computed from one snapshot of the CMS. Pure (no I/O), so the dashboard, the repair
// workflow and the unit tests all run the same code. Nothing here says "healthy" about data that could not be read: an unreadable
// source produces an "Unable to verify" issue instead.
import { assignOfferings } from "@/lib/offerings";
import { figuresStatus } from "@/lib/company-figures";
import { TYPE_DEFS, validateForPublish, type ContentType, type Data } from "./schema.ts";
import { GROUP_LABEL, editorHref, isLive, recordRef, type HealthGroup, type HealthIssue, type HealthSnapshot, type Severity } from "./health-types.ts";
import { REF_CLASS_LABEL, auditRefs, type RefFinding } from "./refs.ts";
import { projectMediaState, reviewNotes } from "./review.ts";
import { effectiveTechCategories, resolveTechCategories, resolveTechTags } from "../../content/technologies.ts";
import { seoIssues, regionalIssues } from "./seo-health.ts";
import { industryOf, resolveIndustries } from "./dictionary.ts";
import { sectorKey } from "../listing.ts";
import { projectCountries } from "../../content/countries.ts";
import { mediaIssues } from "./media-health.ts";
import { visualIssues } from "./visual-health.ts";
import { experienceIssues } from "./experience-health.ts";

export interface HealthOptions { starterSlugs?: Partial<Record<ContentType, readonly string[]>> }
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const lower = (t: ContentType) => TYPE_DEFS[t].label.toLowerCase();

export const repairHref = (f: Pick<RefFinding, "key">) => `/admin/health/relationships?focus=${encodeURIComponent(f.key)}`;

/** The relationship audit for a snapshot (also used by the repair workflow). */
export function relationshipFindings(snap: HealthSnapshot, opts: HealthOptions = {}): RefFinding[] {
  return auditRefs({ items: snap.items, redirects: snap.redirects, slugHistory: snap.slugHistory, initialised: snap.initialised, starterSlugs: opts.starterSlugs,
    complete: { items: snap.complete.items && snap.complete.published && snap.complete.adoption, redirects: snap.complete.redirects, history: snap.complete.history } });
}
/** Findings a person should look at (everything except links that are simply fine). */
export const needsReview = (f: RefFinding) => f.cls !== "valid" && f.cls !== "unpublished";

export function relationshipIssues(findings: readonly RefFinding[]): HealthIssue[] {
  const out: HealthIssue[] = [];
  for (const f of findings) {
    if (f.cls === "valid") continue;
    const live = f.scope !== "draft";
    const target = lower(f.targetType);
    const base = { id: `ref.${f.cls}:${f.key}`, code: `ref.${f.cls}`, group: "relationships" as const, record: { id: f.source.id, type: f.source.type, title: f.source.title, slug: f.source.slug, status: f.source.status }, scope: f.scope, visitorsAffected: f.visitorsAffected, href: editorHref(f.source, f.field) };
    const where = `"${f.source.title}" (${f.fieldLabel})`;
    const review = { kind: "relationship", label: "Review in Relationship repair", payload: { key: f.key } };
    const ev = f.evidence.join(" ");
    if (f.cls === "unverified") out.push({ ...base, severity: "unverified", visitorsAffected: null, what: `${where}: the link "${f.stored}" could not be checked.`, why: ev, fix: "Reload Content Health. If the message stays, check the database connection.", repair: review });
    else if (f.cls === "redirect") out.push({ ...base, severity: "recommended", what: `${where}: the link "${f.stored}" uses an old address that still works through a redirect.`, why: `${ev} Visitors are not affected, but the link depends on that redirect staying in place.`, fix: `Replace it with the current ${target} "${f.proposal!.target.title}".`, repair: review });
    else if (f.cls === "outdated") out.push({ ...base, severity: f.visitorsAffected ? "attention" : "recommended", what: `${where}: the link "${f.stored}" is an old slug of "${f.proposal!.target.title}".`, why: ev, fix: `Accept the verified replacement "${f.proposal!.target.slug}".`, repair: review });
    else if (f.cls === "unpublished") out.push({ ...base, severity: "recommended", what: `${where}: links to "${f.target?.title ?? f.stored}", which is not published.`, why: `${ev} Nothing is shown for this link on the public site until the ${target} is published. No unpublished information is exposed.`, fix: `Publish the ${target} when it is ready, or remove the link.` });
    else if (f.cls === "archived") out.push({ ...base, severity: live ? "attention" : "recommended", what: `${where}: links to "${f.target?.title ?? f.stored}", which is archived.`, why: `${ev} Nothing is shown for this link on the public site.`, fix: `Remove the link, choose another ${target}, or restore the archived ${target}.`, repair: review });
    else if (f.cls === "ambiguous") out.push({ ...base, severity: live ? "critical" : "attention", what: `${where}: it is not certain which ${target} the link "${f.stored}" means.`, why: `${ev}${live ? " The public site may be showing a different record from the one intended." : ""}`, fix: "Choose the right record yourself in Relationship repair. Nothing is chosen automatically.", repair: review });
    else out.push({ ...base, severity: live ? "attention" : "recommended", what: `${where}: the link "${f.stored}" does not match any ${target}.`, why: `${ev}${live ? " Visitors see nothing for this link." : ""}`, fix: f.hints.length ? `Choose the right ${target} yourself (similar titles are listed as hints, not as proof), or remove the link.` : `Choose the right ${target} yourself, or remove the link.`, repair: review });
  }
  return out;
}

/** Technology categories, told apart by cause (the published list decides what is live; the working copy of Site settings only explains). */
export function categoryIssues(snap: HealthSnapshot): HealthIssue[] {
  const out: HealthIssue[] = [];
  const techs = snap.items.filter((i) => i.type === "technology" && i.status !== "archived");
  if (!techs.length) return out;
  if (!snap.complete.items || !snap.complete.published || !snap.complete.adoption) {
    out.push({ id: "category.unverified:site", code: "category.unverified", group: "live", severity: "unverified", record: null, scope: "site", visitorsAffected: null, what: "Technology categories could not be checked.", why: "The records or the published Site settings could not be read in full.", fix: "Reload Content Health. If the message stays, check the database connection.", href: "/admin/content/technology" });
    return out;
  }
  const site = snap.items.find((i) => i.type === "setting" && i.slug === "site");
  const liveCats = effectiveTechCategories(snap.initialised.includes("setting"), site?.status === "published" ? site.live : undefined);
  const workCats = resolveTechCategories(site?.draft.technology_categories);
  const inLive = (k: string) => liveCats.some((c) => c.key === k), inWork = (k: string) => workCats.some((c) => c.key === k);
  const labelOf = (k: string) => liveCats.find((c) => c.key === k)?.label ?? workCats.find((c) => c.key === k)?.label ?? k;
  for (const t of techs) {
    const rec = recordRef(t), href = editorHref(t, "category");
    const onSite = isLive(t, snap);
    const liveCat = onSite ? s(t.live!.category) : "", cat = s(t.draft.category);
    if (onSite && !inLive(liveCat)) {
      out.push({ id: `category.live_invalid:${t.id}`, code: "category.live_invalid", group: "live", severity: "attention", record: rec, scope: "live", visitorsAffected: true,
        what: `"${t.title}" is live with ${liveCat ? `the category "${liveCat}", which is not in the published category list` : "no category"}.`,
        why: "Visitors are affected now: on the Technologies page it appears under All only and is missing from every category filter. It has not been unpublished, and other edits to it are not blocked.",
        fix: "Open the technology, choose a current category and publish it.", href });
    }
    if (!cat && onSite && inLive(liveCat)) {
      // The live version is fine; only the working copy lost its category. Visitors see no difference.
      const pending = t.publishedVersion !== t.version;
      out.push({ id: `category.live_ok_draft_none:${t.id}`, code: "category.live_ok_draft_none", group: "draft", severity: pending ? "attention" : "recommended", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${t.title}" is live under "${labelOf(liveCat)}", but its working copy has no category.`,
        why: `Visitors are not affected: the public site keeps showing the published version under "${labelOf(liveCat)}". ${pending ? "Its unpublished edits cannot go live until a category is chosen in the working copy." : "It has no unpublished edits now, but the next edit cannot be published until a category is chosen in the working copy."}`,
        fix: `Choose a category in the working copy (the live one is "${labelOf(liveCat)}"), then publish. To do several at once, open Technologies, filter by "No category", tick the records and set the category; nothing is chosen for you and nothing is published by that step.`, href });
    } else if (!cat) {
      if (!onSite || liveCat) out.push({ id: `category.not_selected:${t.id}`, code: "category.not_selected", group: "draft", severity: "recommended", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${t.title}" has no category selected${t.status === "draft" ? " (incomplete draft)" : " in its working copy"}.`, why: "The draft can be saved as it is. A category is required to publish.", fix: "Choose a category before publishing.", href });
    } else if (!inLive(cat) && inWork(cat)) {
      out.push({ id: `category.draft_settings_only:${t.id}`, code: "category.draft_settings_only", group: "draft", severity: "recommended", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${t.title}" uses the category "${labelOf(cat)}", which exists only in unpublished Site settings.`, why: "The public site does not have this category yet, so this technology cannot be published with it.", fix: "Publish Site settings first, then publish this technology.", href });
    } else if (!inLive(cat) && cat !== liveCat) {
      out.push({ id: `category.unavailable:${t.id}`, code: "category.unavailable", group: "draft", severity: "attention", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${t.title}" has the category "${cat}" in its working copy, which is no longer available.`, why: `It is in neither the published category list nor the working copy of Site settings, so the working copy cannot be published.${onSite && inLive(liveCat) ? ` Visitors are not affected: the live version stays under "${labelOf(liveCat)}".` : ""}`, fix: "Choose a current category.", href });
    } else if (inLive(cat) && !inWork(cat)) {
      out.push({ id: `category.scheduled_removal:${t.id}`, code: "category.scheduled_removal", group: "draft", severity: onSite ? "attention" : "recommended", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${t.title}" uses the category "${labelOf(cat)}", which unpublished Site settings changes would remove.`, why: onSite ? "Site settings cannot be published while a published technology still uses a category they remove." : "Once those Site settings are published, this technology could not be published with this category.", fix: "Move this technology to another category (and publish it), or keep the category in Site settings.", href });
    }
  }
  // A published category that no published technology uses is not offered on the public site (only non-empty categories are). Expected, but worth knowing.
  for (const c of liveCats) {
    if (techs.some((t) => isLive(t, snap) && s(t.live!.category) === c.key)) continue;
    const working = techs.filter((t) => s(t.draft.category) === c.key).length;
    out.push({ id: `category.empty:${c.key}`, code: "category.empty", group: "missing", severity: "recommended", record: null, scope: "site", visitorsAffected: false,
      what: `The category "${c.label}" has no published technology.`,
      why: `The public Technologies page and the homepage showroom only offer categories that contain at least one published technology, so "${c.label}" is not shown to visitors. Nothing is broken. ${working ? `${working} working ${working === 1 ? "copy uses" : "copies use"} it and would make it appear once published.` : "No working copy uses it either."}`,
      fix: `Assign a technology to "${c.label}" and publish it, or leave it: an empty category stays hidden. It can be removed from Site settings only while no published technology uses it.`, href: `/admin/content/technology?f=category&v=${encodeURIComponent(c.key)}` });
  }
  return out;
}

/** Working copies: publish blockers, imports awaiting review, edits not yet live. */
export function draftIssues(snap: HealthSnapshot): HealthIssue[] {
  const out: HealthIssue[] = [];
  for (const i of snap.items) {
    if (i.status === "archived") continue;
    const def = TYPE_DEFS[i.type], rec = recordRef(i);
    const errs = Object.entries(validateForPublish(def, i.title, i.draft)).filter(([k]) => !(i.type === "technology" && k === "category"));
    if (errs.length) {
      const pending = i.status === "published" && i.publishedVersion !== i.version;
      if (i.status === "draft" || pending) out.push({ id: `draft.blocked:${i.id}`, code: "draft.blocked", group: "draft", severity: "recommended", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${i.title}" cannot be published yet: ${errs.slice(0, 3).map(([, m]) => m).join(" ")}${errs.length > 3 ? ` (and ${errs.length - 3} more)` : ""}`, why: i.status === "published" ? "The live version stays as it is; the newer edits cannot go live until this is complete." : "The draft is saved, but it cannot go live until this is complete.", fix: "Open the record and complete the highlighted fields.", href: editorHref(i, errs[0][0].split(".")[0]) });
    } else if (i.status === "published" && i.publishedVersion !== i.version) {
      out.push({ id: `draft.pending:${i.id}`, code: "draft.pending", group: "draft", severity: "recommended", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${i.title}" has saved edits that are not live.`, why: "Visitors still see the previously published version.", fix: "Open the record, compare the draft with the live version and publish when ready.", href: `${editorHref(i)}?compare=1` });
    } else if (i.status === "draft" && i.importedAt) {
      out.push({ id: `draft.import_review:${i.id}`, code: "draft.import_review", group: "draft", severity: "recommended", record: rec, scope: "draft", visitorsAffected: false,
        what: `"${i.title}" is an imported draft awaiting review.`, why: `The public site keeps showing the built-in ${def.plural.toLowerCase()} until the imported ones are reviewed and published.`, fix: `Review it, then use "Review and publish imported content" on the ${def.plural} page.`, href: editorHref(i) });
    }
  }
  return out;
}

/** Content that is absent or incomplete (never invented: the fix is always for a person to supply real material). */
export function missingIssues(snap: HealthSnapshot): HealthIssue[] {
  const out: HealthIssue[] = [];
  const live = snap.items.filter((i) => isLive(i, snap));
  const site = (code: string, severity: Severity, what: string, why: string, fix: string, href: string) => out.push({ id: `${code}:site`, code, group: "missing", severity, record: null, scope: "site", visitorsAffected: false, what, why, fix, href });
  const none = (t: ContentType) => !live.some((i) => i.type === t);
  if (snap.complete.items && snap.complete.published) {
    if (none("testimonial")) site("missing.testimonials", "recommended", "No published testimonials.", "The Testimonials section stays hidden until one approved testimonial is published.", "Add a testimonial with written permission confirmed.", "/admin/content/testimonial");
    if (none("article")) site("missing.articles", "recommended", "No published articles.", "Insights shows an empty state.", "Publish the first article when one is approved.", "/admin/content/article");
    if (none("faq")) site("missing.faqs", "recommended", "No published FAQs.", "Short factual answers help visitors and answer engines; none are available.", "Add the questions people ask before they enquire.", "/admin/content/faq");
    const st = snap.items.find((i) => i.type === "setting" && i.slug === "site");
    if (!st) site("missing.settings", "attention", "Site settings have not been created.", "Contact details, social links, default search text and the company profile download live there.", "Create Site settings.", "/admin/content/setting");
    else if (!st.draft.company_profile) site("missing.company_profile", "recommended", "No company profile PDF is chosen.", "The download button stays hidden.", "Upload the approved PDF and choose it in Site settings.", "/admin/content/setting");
  }
  const publicImages = new Set(snap.media.filter((m) => m.kind !== "document" && m.visibility === "public").map((m) => m.id));
  for (const i of snap.items) {
    if (i.status === "archived") continue;
    const rec = recordRef(i), onSite = isLive(i, snap);
    const data: Data = onSite ? i.live! : i.draft, scope = onSite ? "live" as const : "draft" as const;
    const add = (code: string, group: HealthGroup, severity: Severity, field: string, what: string, why: string, fix: string, visitors = onSite) => out.push({ id: `${code}:${i.id}`, code, group, severity, record: rec, scope, visitorsAffected: visitors, what, why, fix, href: editorHref(i, field) });
    if (i.type === "project" && onSite) {
      const m = projectMediaState(data, snap.complete.media ? (id) => publicImages.has(id) : undefined);
      if (m.cover.kind === "none") add("project.no_cover", "media", "attention", "video_poster", `"${i.title}" has no cover source.`, "No card cover, no public project photo and no video: the Work card shows the branded text panel instead of a picture.", "Add a project photo, or choose a Card cover / Video poster image (it works without a video).");
      else if (m.cover.kind !== "image") add("project.external_cover", "media", "recommended", "video_poster", `"${i.title}" relies on an external video thumbnail for its card cover.`, "The YouTube or Google Drive thumbnail is not checked here and may not always answer.", "Choose a Card cover / Video poster image for a dependable cover.", false);
      if (m.photos === 0) add("project.no_photos", "missing", "recommended", "media", `"${i.title}" has no uploaded photos.`, "The project page has no gallery.", "Add authentic project photos when approved.", false);
      if (!m.video) add("project.no_video", "missing", "recommended", "video_url", `"${i.title}" has no full video.`, "No Main video link, so there is no card preview and no player on the project page.", "Add the video link when one is approved.", false);
      for (const n of reviewNotes(TYPE_DEFS.project, { title: i.title, data }, {})) if (n.field === "year") add("project.year_conflict", "live", "attention", "year", `"${i.title}": the title and the Year field disagree.`, n.text, "Check which is right and correct the other.");
    }
    if (i.type === "client" && (data.relationship ?? "unconfirmed") === "unconfirmed") add("client.unconfirmed", "missing", "recommended", "relationship", `"${i.title}" has no confirmed relationship.`, "The client is shown by name only. Nothing more is claimed until the relationship is confirmed.", "Confirm direct or agency delivery and the approved wording when the business has verified it.", false);
    if (i.type === "person") {
      if (!data.portrait) add("person.no_portrait", "missing", "recommended", "portrait", `"${i.title}" has no portrait.`, "The team page shows a placeholder.", "Upload a real, supplied photograph.", false);
      if (i.draft.leadership === true && !i.draft.message) add("person.no_message", "missing", "recommended", "message", `"${i.title}" is in leadership but has no message.`, "The leadership message block is not shown.", "Add the message when it is written and approved.", false);
      else if (i.draft.message && i.draft._message_approved !== true) add("person.message_unapproved", "missing", "recommended", "_message_approved", `"${i.title}": the leadership message is awaiting approval.`, "It stays private until approved.", "Approve it once the wording is signed off.", false);
    }
  }
  return out;
}

export interface HealthReport {
  issues: HealthIssue[];
  findings: RefFinding[];
  /** Per group: how many issues by severity, and whether the group could be checked at all. "healthy" is only true when it was checked and nothing was found. */
  groups: { group: HealthGroup; label: string; counts: Record<Severity, number>; total: number; healthy: boolean }[];
  totals: Record<Severity, number> & { all: number; visitors: number };
  /** Links by class, for the relationship summary. */
  linkCounts: Record<string, number>;
  unbound: number;
}
const ORDER: Severity[] = ["critical", "attention", "unverified", "recommended"];
export const SEVERITY_ORDER = ORDER;

/**
 * Phase 3 fields. Deliberately few, aggregated issues: optional enrichment (specifications, galleries, FAQs…) is never reported,
 * so adding the new fields does not flood the dashboard. Only things a visitor would miss, or an approval that is not on record.
 */
export function enrichmentIssues(snap: HealthSnapshot): HealthIssue[] {
  const out: HealthIssue[] = [];
  if (!snap.complete.items || !snap.complete.published || !snap.complete.adoption) return out;
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);
  const names = (xs: { title: string }[]) => { const n = xs.slice(0, 4).map((x) => `"${x.title}"`).join(", "); return xs.length > 4 ? `${n} and ${xs.length - 4} more` : n; };
  const site = snap.items.find((i) => i.type === "setting" && i.slug === "site");
  const settingsLive = snap.initialised.includes("setting") && site?.status === "published";
  const liveTags = resolveTechTags(settingsLive ? site!.live?.technology_tags : undefined);
  const workTags = resolveTechTags(site?.draft.technology_tags);
  const techs = snap.items.filter((i) => i.type === "technology" && i.status !== "archived");
  // 1. Tags on live technologies that visitors cannot see yet (the tag is only in the working copy of Site settings).
  const pending = new Map<string, number>();
  const unknown = new Map<string, number>();
  for (const t of techs) {
    const onSite = isLive(t, snap);
    for (const k of new Set([...list(t.draft.tags), ...(onSite ? list(t.live!.tags) : [])])) {
      const live = liveTags.find((x) => x.key === k), work = workTags.find((x) => x.key === k);
      if (!live && !work) unknown.set(k, (unknown.get(k) ?? 0) + 1);
      else if (!live && work && !work.retired && onSite && list(t.live!.tags).includes(k)) pending.set(k, (pending.get(k) ?? 0) + 1);
    }
  }
  if (pending.size) {
    const labels = [...pending.keys()].map((k) => `"${workTags.find((x) => x.key === k)?.label ?? k}"`).join(", ");
    out.push({ id: "tag.pending:site", code: "tag.pending", group: "live", severity: "recommended", record: site ? recordRef(site) : null, scope: "site", visitorsAffected: false,
      what: `${pending.size} technology tag${pending.size === 1 ? " is" : "s are"} used on live technologies but not public yet: ${labels}.`,
      why: "The tag list is part of Site settings. Until Site settings is published, visitors do not see these tags or their filters. Nothing else is affected.",
      fix: "Open Technology tags, check the list, then publish Site settings.", href: "/admin/tags" });
  }
  if (unknown.size) {
    out.push({ id: "tag.unknown:site", code: "tag.unknown", group: "draft", severity: "recommended", record: null, scope: "draft", visitorsAffected: false,
      what: `${unknown.size} tag${unknown.size === 1 ? "" : "s"} still stored on technologies ${unknown.size === 1 ? "is" : "are"} no longer in the tag list: ${[...unknown.keys()].map((k) => `"${k}"`).join(", ")}.`,
      why: "The tag was deleted from the list while records still carried it. Visitors never see a tag that is not in the list.",
      fix: "Open Technology tags: add the tag back, or remove it from the records listed there.", href: "/admin/tags" });
  }
  // 1a. Commercial offerings: precise editor warnings (never shown to visitors, nothing is rewritten).
  {
    const live = snap.items.filter((i) => i.type === "solution" && isLive(i, snap)).map((i) => ({ slug: i.slug, title: i.title, kind: typeof i.live?.kind === "string" ? i.live.kind : undefined, item: i }));
    const { diagnostics } = assignOfferings(live);
    for (const d of diagnostics.filter((x) => x.code === "combined_title" || x.code === "duplicate_kind" || x.code === "legacy_only")) {
      const rec = d.slug ? live.find((l) => l.slug === d.slug)?.item : undefined;
      out.push({ id: `offering.${d.code}:${d.slug ?? d.kind}`, code: `offering.${d.code}`, group: "live", severity: "recommended", record: rec ? recordRef(rec) : null, scope: "live", visitorsAffected: false,
        what: d.message, why: "The Solutions page has one section per job: events, experience centres and permanent installations. A record that covers two jobs fills only one of them.", fix: "Open Solutions, edit the record's title and Commercial offering as described, then publish. The team owns these edits.", href: "/admin/content/solution" });
    }
  }
  // 1b. Homepage company figures: say why the row is missing, and remind the team when a figure is due for review (dates are internal, staff-only).
  if (site) {
    const d = site.draft as Record<string, unknown>;
    const st = figuresStatus(d);
    if (d.figures_show === true && st.shown === 0) out.push({ id: "figures.too_few:site", code: "figures.too_few", group: "draft", severity: "recommended", record: recordRef(site), scope: "draft", visitorsAffected: false,
      what: st.message, why: "The row is left out completely rather than showing one lonely figure. Nothing else on the homepage changes.", fix: "Open Site settings, Homepage company figures: make at least two figures visible, valid and approved by an administrator, then publish.", href: "/admin/content/setting" });
    const today = new Date().toISOString().slice(0, 10);
    const due = (Array.isArray(d._figures_evidence) ? (d._figures_evidence as Record<string, unknown>[]) : []).filter((e) => typeof e.review_by === "string" && e.review_by < today && typeof e.label === "string");
    if (d.figures_show === true && due.length) out.push({ id: "figures.review_due:site", code: "figures.review_due", group: "draft", severity: "recommended", record: recordRef(site), scope: "draft", visitorsAffected: false,
      what: `${due.length} company figure${due.length === 1 ? " is" : "s are"} past the review date: ${due.map((e) => `"${String(e.label)}"`).join(", ")}.`,
      why: "The review date is an internal reminder. The homepage keeps showing the approved figure until someone changes or hides it.", fix: "Check the figure against the approved company record. If it is still right, update the review date; if not, change or hide it and ask an administrator to approve it again.", href: "/admin/content/setting" });
  }
  // 2. Approvals that are not on record for clients already on the public site (aggregated; never unpublishes anything).
  const liveClients = snap.items.filter((i) => i.type === "client" && isLive(i, snap));
  const noDisplay = liveClients.filter((c) => c.draft._display_approved !== true);
  const noLogo = liveClients.filter((c) => (s(c.live!.logo) || s(c.live!.logo_dark)) && c.draft._logo_approved !== true);
  if (noDisplay.length) out.push({ id: "client.display_unrecorded:site", code: "client.display_unrecorded", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
    what: `${noDisplay.length} published client${noDisplay.length === 1 ? " has" : "s have"} no public display permission on record: ${names(noDisplay)}.`,
    why: "These clients were published before the permission became a requirement. They stay on the site and nothing has been hidden, but each one cannot be published again until the permission is recorded.",
    fix: "Open each client, confirm the permission with the owner and tick the name permission under Approvals, then publish. If there is no permission, unpublish the client.", href: "/admin/content/client" });
  if (noLogo.length) out.push({ id: "client.logo_unrecorded:site", code: "client.logo_unrecorded", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
    what: `${noLogo.length} published client logo${noLogo.length === 1 ? " has" : "s have"} no logo approval on record: ${names(noLogo)}.`,
    why: "These logos were published before logo approval became a requirement. They stay on the site, but the client cannot be published again with a logo until the approval is recorded.",
    fix: "Open each client, confirm the approval and tick \"Logo use approved\", or remove the logo (and the dark-background logo) to show the name as text, then publish.", href: "/admin/content/client" });
  // 2b. A published project that names a client in its own text while no published client record with name permission matches it.
  const liveProjects = snap.items.filter((i) => i.type === "project" && isLive(i, snap));
  const okClients = liveClients.filter((c) => c.draft._display_approved === true);
  const nameKey = (v: unknown) => s(v).normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
  const covered = (p: typeof liveProjects[number]) => { const n = nameKey(p.live!.client); return okClients.some((c) => { const t = nameKey(c.title); return (t && (n === t || n.includes(t))) || list(c.live!.projects).includes(p.slug); }); };
  const uncredited = liveProjects.filter((p) => nameKey(p.live!.client) && !covered(p));
  if (uncredited.length) out.push({ id: "project.client_unconfirmed:site", code: "project.client_unconfirmed", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
    what: `${uncredited.length} published project${uncredited.length === 1 ? " names" : "s name"} a client with no approved client record behind it: ${names(uncredited)}.`,
    why: "The \"Client (as shown)\" text on a project is public as typed. It is not tied to a client record, so the name permission recorded on clients does not cover it. Nothing has been hidden.",
    fix: "For each project: confirm the client may be named, then create or approve and publish the client record and link the project to it. If the client may not be named, clear the Client text on the project and publish it.", href: "/admin/content/project" });
  const unapprovedCredit = liveProjects.filter((p) => s(p.live!.client_attribution) && p.draft._attribution_approved !== true);
  if (unapprovedCredit.length) out.push({ id: "project.attribution_unrecorded:site", code: "project.attribution_unrecorded", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
    what: `${unapprovedCredit.length} published project${unapprovedCredit.length === 1 ? " shows" : "s show"} attribution wording with no approval on record: ${names(unapprovedCredit)}.`,
    why: "The \"Approved attribution wording\" is shown on the project page. The approval box next to it is a record only; it does not stop publishing. Nothing has been hidden.",
    fix: "Open each project, confirm the wording with the client and tick \"Attribution approved by the client\", or clear the wording and publish.", href: "/admin/content/project" });
  // 2c. Industries: texts on published projects that are in no industry of the managed list (only once a list exists).
  const industries = resolveIndustries(site?.draft.industries);
  if (industries.length) {
    const stray = new Map<string, number>();
    for (const p of liveProjects) { const v = s(p.live!.sector); if (v && !industryOf(v, industries)) stray.set(sectorKey(v), (stray.get(sectorKey(v)) ?? 0) + 1); }
    if (stray.size) out.push({ id: "industry.unlisted:site", code: "industry.unlisted", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
      what: `${stray.size} industry text${stray.size === 1 ? "" : "s"} on published projects ${stray.size === 1 ? "is" : "are"} not in the industry list (${[...stray.values()].reduce((a, b) => a + b, 0)} project${[...stray.values()].reduce((a, b) => a + b, 0) === 1 ? "" : "s"}).`,
      why: "Visitors see these texts as separate industries in the Work filter, next to the listed ones. Near-duplicates such as two spellings of one industry split the projects between two filter options.",
      fix: "Open Industries. For each text choose: add it as an industry, or record it as another spelling of an existing one. Then publish Site settings.", href: "/admin/industries" });
    const liveList = resolveIndustries(settingsLive ? site!.live?.industries : undefined);
    if (JSON.stringify(liveList) !== JSON.stringify(industries)) out.push({ id: "industry.pending:site", code: "industry.pending", group: "draft", severity: "recommended", record: site ? recordRef(site) : null, scope: "draft", visitorsAffected: false,
      what: "The industry list has changes that are not public yet.",
      why: "The list is part of Site settings. Visitors see the previous list until Site settings is published. Publishing it does not publish any project.",
      fix: "Open Industries to review the list, then publish Site settings.", href: "/admin/industries" });
  }
  // 2d. Places: a published project whose Location does not state a country clearly and that has no Countries chosen.
  const noCountry = liveProjects.filter((p) => s(p.live!.location) && projectCountries(p.live!.countries, s(p.live!.location)).length === 0);
  if (noCountry.length) out.push({ id: "project.country_unclear:site", code: "project.country_unclear", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
    what: `${noCountry.length} published project${noCountry.length === 1 ? " has" : "s have"} a Location that does not name a country clearly: ${names(noCountry)}.`,
    why: "The Country filter on the Work page only lists a project under a country it can be sure of. These projects are still listed and searchable, but do not appear under any country. Nothing is guessed.",
    fix: "Open each project and choose its country or countries in \"Countries\" (Basics). The Location text stays as written.", href: "/admin/content/project" });
  // 2e. Filter data: published projects that cannot be found by industry or by year.
  const noSector = liveProjects.filter((p) => !s(p.live!.sector)), noYear = liveProjects.filter((p) => !(typeof p.live!.year === "number" && p.live!.year > 0));
  if (noSector.length || noYear.length) out.push({ id: "project.filter_data:site", code: "project.filter_data", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
    what: [noSector.length ? `${noSector.length} published project${noSector.length === 1 ? " has" : "s have"} no industry (${names(noSector)})` : "", noYear.length ? `${noYear.length} ${noSector.length ? "" : `published project${noYear.length === 1 ? "" : "s"} `}ha${noYear.length === 1 ? "s" : "ve"} no year (${names(noYear)})` : ""].filter(Boolean).join("; ") + ".",
    why: "A project without an industry or a year is listed on the Work page but is left out when a visitor filters by that detail.",
    fix: "Open each project and fill Industry and Year under Basics, then publish.", href: "/admin/content/project" });
  // 3. Published results without an internal evidence note (verified-figures rule).
  const noEvidence = snap.items.filter((i) => i.type === "project" && isLive(i, snap) && Array.isArray(i.live!.outcomes) && (i.live!.outcomes as unknown[]).length > 0 && !s(i.draft._evidence));
  if (noEvidence.length) out.push({ id: "project.evidence_missing:site", code: "project.evidence_missing", group: "live", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
    what: `${noEvidence.length} published project${noEvidence.length === 1 ? " shows" : "s show"} figures with no evidence note: ${names(noEvidence)}.`,
    why: "Figures on a case study should be traceable to a source. The evidence note is internal and never shown to visitors.",
    fix: "Open each project and add where the figures came from in \"Evidence for the results (internal)\", or remove figures that cannot be verified.", href: "/admin/content/project" });
  return out;
}

export function buildHealth(snap: HealthSnapshot, opts: HealthOptions = {}): HealthReport {
  const findings = relationshipFindings(snap, opts);
  const issues = [...relationshipIssues(findings), ...categoryIssues(snap), ...enrichmentIssues(snap), ...draftIssues(snap), ...missingIssues(snap), ...mediaIssues(snap), ...visualIssues(snap), ...experienceIssues(snap), ...seoIssues(snap), ...regionalIssues(snap)];
  const allRead = Object.values(snap.complete).every(Boolean);
  if (!allRead) issues.unshift({ id: "health.unverified:site", code: "health.unverified", group: "live", severity: "unverified", record: null, scope: "site", visitorsAffected: null,
    what: "Part of the CMS data could not be read, so this report is incomplete.", why: `Not read in full: ${Object.entries(snap.complete).filter(([, v]) => !v).map(([k]) => ({ items: "content records", published: "published versions", media: "media library", redirects: "redirects", history: "version history", adoption: "which content types the site serves from the CMS" }[k] ?? k)).join(", ")}. Checks that depend on them are marked "Unable to verify" rather than healthy.`, fix: "Reload this page. If the message stays, check the database connection.", href: "/admin/health" });
  const seen = new Set<string>();
  const unique = issues.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
  unique.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || Number(b.visitorsAffected === true) - Number(a.visitorsAffected === true) || (a.record?.title ?? "").localeCompare(b.record?.title ?? ""));
  const zero = (): Record<Severity, number> => ({ critical: 0, attention: 0, recommended: 0, unverified: 0 });
  const groups = (Object.keys(GROUP_LABEL) as HealthGroup[]).map((group) => {
    const counts = zero();
    for (const i of unique) if (i.group === group) counts[i.severity]++;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { group, label: GROUP_LABEL[group], counts, total, healthy: total === 0 && allRead };
  });
  const totals = { ...zero(), all: unique.length, visitors: unique.filter((i) => i.visitorsAffected === true).length };
  for (const i of unique) totals[i.severity]++;
  const linkCounts: Record<string, number> = Object.fromEntries(Object.keys(REF_CLASS_LABEL).map((k) => [k, 0]));
  for (const f of findings) linkCounts[f.cls]++;
  return { issues: unique, findings, groups, totals, linkCounts, unbound: findings.filter((f) => f.cls === "valid" && !f.boundId).length };
}

/**
 * Finding 14: what staff should work on first. Four queues that never overlap by meaning:
 *  - visitors: the public site is wrong or incomplete now (any group);
 *  - blockers: drafts that cannot be published yet (grouped by section);
 *  - review: saved edits or imports waiting for a person to review them;
 *  - optional: everything else that is only a recommendation, with the search-related share counted apart.
 * An optional improvement never blocks a valid record. Records with an unpublished relationship target are listed so a person can decide; nothing is published for them.
 */
export interface Triage {
  visitors: number;
  blockers: { total: number; byType: { type: ContentType; count: number }[] };
  review: number;
  optional: { total: number; search: number };
  unverified: number;
  unpublishedTargets: { id: string; type: ContentType; title: string; usedBy: number }[];
}
export function triage(report: Pick<HealthReport, "issues" | "findings">): Triage {
  const byType = new Map<ContentType, number>();
  let visitors = 0, blockers = 0, review = 0, optional = 0, search = 0, unverified = 0;
  for (const i of report.issues) {
    if (i.visitorsAffected === true) { visitors++; continue; }
    if (i.code === "draft.blocked") { blockers++; if (i.record) byType.set(i.record.type, (byType.get(i.record.type) ?? 0) + 1); continue; }
    if (i.code === "draft.pending" || i.code === "draft.import_review") { review++; continue; }
    if (i.severity === "unverified") { unverified++; continue; }
    if (i.severity === "recommended") { optional++; if (i.group === "seo") search++; }
  }
  const targets = new Map<string, { id: string; type: ContentType; title: string; usedBy: number }>();
  for (const f of report.findings) if (f.cls === "unpublished" && f.target) { const t = targets.get(f.target.id) ?? { id: f.target.id, type: f.target.type, title: f.target.title, usedBy: 0 }; t.usedBy++; targets.set(f.target.id, t); }
  return { visitors, blockers: { total: blockers, byType: [...byType].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count) }, review, optional: { total: optional, search }, unverified, unpublishedTargets: [...targets.values()].sort((a, b) => a.title.localeCompare(b.title)) };
}
