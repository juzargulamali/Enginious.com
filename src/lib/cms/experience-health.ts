// Content Health, Phase 5: the Experience Finder and Inside the Build. Pure. A handful of GROUPED checks on rules a person set, never a
// warning per empty optional field: a technology with no suitability recorded is simply not recommended, and that is not a fault.
// Links to unpublished, archived or missing technologies in "Works well with" / "Do not recommend together with" and on build stages are
// link fields, so the relationship audit already reports them.
import { isLive, recordRef, type HealthIssue, type HealthItem, type HealthSnapshot } from "./health-types.ts";
import { FIT_SPACES, finderReadiness, resolveFinder, techFit, type FinderConfig, type FinderTech } from "../finder.ts";

type D = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
const names = (xs: string[]) => { const shown = xs.slice(0, 8).join(", "); return xs.length > 8 ? `${shown} and ${xs.length - 8} more` : shown; };
const DIMS = ["min_width", "min_depth", "min_height"] as const;

/** Pairs of technologies whose rules contradict each other, in one copy (live or working). */
function conflicts(techs: { title: string; slug: string; data: D }[]): string[] {
  const bySlug = new Map(techs.map((t) => [t.slug, t]));
  const out = new Set<string>();
  for (const t of techs) {
    const pairs = list(t.data.pairs_with), avoid = list(t.data.avoid_with);
    for (const p of pairs) {
      const other = bySlug.get(p);
      if (avoid.includes(p) || (other && list(other.data.avoid_with).includes(t.slug))) out.add([`"${t.title}"`, `"${other?.title ?? p}"`].sort().join(" and "));
    }
  }
  return [...out];
}
const catalogueOf = (techs: HealthItem[]): FinderTech[] => techs.map((t) => ({ slug: t.liveSlug ?? t.slug, name: t.liveTitle ?? t.title, category: str(t.live!.category), tags: list(t.live!.tags), eventTypes: list(t.live!.event_types), fit: techFit(t.live!, list(t.live!.pairs_with), list(t.live!.avoid_with)) }));

export function experienceIssues(snap: HealthSnapshot): HealthIssue[] {
  if (!snap.complete.items || !snap.complete.published) return []; // already reported as "could not be read"
  const out: HealthIssue[] = [];
  const techs = snap.items.filter((i) => i.type === "technology" && i.status !== "archived");
  const liveTechs = techs.filter((t) => isLive(t, snap));
  const finder = snap.items.find((i) => i.type === "finder" && i.status !== "archived");
  const finderLive = !!finder && isLive(finder, snap);
  const liveConfig: FinderConfig | null = finderLive ? resolveFinder(finder!.live) : null;
  const readiness = finderReadiness(liveConfig, catalogueOf(liveTechs), finderLive);
  const shown = readiness.ready; // visitors can open the Finder right now

  // 1. Contradicting rules. Live first (it decides what visitors get); the working copies only when they add something new.
  const liveC = conflicts(liveTechs.map((t) => ({ title: t.title, slug: t.liveSlug ?? t.slug, data: t.live! })));
  if (liveC.length) out.push({ id: "finder.rule_conflict:live", code: "finder.rule_conflict", group: "relationships", severity: "attention", record: null, scope: "live", visitorsAffected: shown,
    what: `${liveC.length} pair${liveC.length === 1 ? "" : "s"} of published technologies ${liveC.length === 1 ? "is" : "are"} marked both "Works well with" and "Do not recommend together with": ${names(liveC)}.`,
    why: "The two rules contradict each other. The Experience Finder follows the stricter one: it never recommends the two together, and the \"works well with\" note is not shown.",
    fix: "Open either technology (Experience finder section), keep the rule that is true and remove the other, then publish.", href: "/admin/finder" });
  const draftC = conflicts(techs.map((t) => ({ title: t.title, slug: t.slug, data: t.draft }))).filter((c) => !liveC.includes(c));
  if (draftC.length) out.push({ id: "finder.rule_conflict:draft", code: "finder.rule_conflict_draft", group: "draft", severity: "recommended", record: null, scope: "draft", visitorsAffected: false,
    what: `${draftC.length} pair${draftC.length === 1 ? "" : "s"} of technologies ${draftC.length === 1 ? "has" : "have"} contradicting combination rules in the working copies: ${names(draftC)}.`,
    why: "Not public yet. Publishing is refused for a technology that lists the same technology in both fields; a contradiction between two different records is only reported here.",
    fix: "Open either technology and keep only the rule that is true.", href: "/admin/finder" });

  // 2. Minimum space: numbers that are out of range, or recorded without the confirmation that makes them count.
  const badDims = techs.filter((t) => DIMS.some((k) => t.draft[k] !== undefined && t.draft[k] !== null && t.draft[k] !== "" && !(typeof t.draft[k] === "number" && (t.draft[k] as number) > 0 && (t.draft[k] as number) <= 1000)));
  if (badDims.length) out.push({ id: "finder.dimensions_invalid:site", code: "finder.dimensions_invalid", group: "draft", severity: "attention", record: null, scope: "draft", visitorsAffected: false,
    what: `${badDims.length} technolog${badDims.length === 1 ? "y has" : "ies have"} a minimum space that is not a valid measurement: ${names(badDims.map((t) => `"${t.title}"`))}.`,
    why: "A minimum width, depth or height must be a number of metres above 0 and up to 1000. An invalid value is ignored by the Experience Finder, so the technology is treated as having no known minimum.",
    fix: "Open each technology and correct or clear the value under Experience finder.", href: "/admin/content/technology" });
  const unconfirmed = techs.filter((t) => !badDims.includes(t) && DIMS.some((k) => typeof t.draft[k] === "number") && t.draft.min_space_confirmed !== true);
  if (unconfirmed.length) out.push({ id: "finder.dimensions_unconfirmed:site", code: "finder.dimensions_unconfirmed", group: "draft", severity: "recommended", record: null, scope: "draft", visitorsAffected: false,
    what: `${unconfirmed.length} technolog${unconfirmed.length === 1 ? "y has" : "ies have"} a minimum space entered but not confirmed: ${names(unconfirmed.map((t) => `"${t.title}"`))}.`,
    why: "The Experience Finder only uses a minimum space that someone has confirmed. Until then these numbers are not used and are never shown to visitors, and the record cannot be published with them.",
    fix: "Open each technology, check the figures with engineering and tick \"Minimum space confirmed\", or clear the figures.", href: "/admin/content/technology" });

  // 3. Suitability recorded against answers that are no longer offered (the Finder list was edited after the technologies were tagged).
  if (finder) {
    const config = liveConfig ?? resolveFinder(finder.draft);
    const known = { fit_events: new Set(config.events.map((o) => o.key)), fit_objectives: new Set(config.objectives.map((o) => o.key)), fit_preferences: new Set(config.preferences.map((o) => o.key)), fit_spaces: new Set<string>(FIT_SPACES) } as const;
    const stale = liveTechs.filter((t) => (Object.keys(known) as (keyof typeof known)[]).some((k) => list(t.live![k]).some((v) => !known[k].has(v))));
    if (stale.length) out.push({ id: "finder.fit_unknown_answer:site", code: "finder.fit_unknown_answer", group: "relationships", severity: "recommended", record: null, scope: "live", visitorsAffected: false,
      what: `${stale.length} published technolog${stale.length === 1 ? "y is" : "ies are"} marked suitable for an answer the Experience Finder no longer offers: ${names(stale.map((t) => `"${t.title}"`))}.`,
      why: "An answer was removed from the Finder, or its key was changed, after these technologies were marked. The leftover marks do nothing: they are never matched and never shown.",
      fix: "Open Finder preview and suitability, choose the question, and save the rows again; or restore the answer in the Experience Finder record with its original key.", href: "/admin/finder" });
    if (finderLive && liveConfig!.enabled && !readiness.ready) out.push({ id: "finder.enabled_not_ready:site", code: "finder.enabled_not_ready", group: "live", severity: "attention", record: recordRef(finder), scope: "live", visitorsAffected: false,
      what: "The Experience Finder is switched on, but it is not shown to visitors because it is not ready.",
      why: `${readiness.blockers.join(" ")} Until this is resolved the Finder page does not exist publicly and no link to it is shown, so visitors never meet unreliable recommendations.`,
      fix: "Open Finder preview and suitability: it lists what is missing and lets you record suitability for many technologies at once.", href: "/admin/finder" });
    if (!finderLive && finder.draft.enabled === true) out.push({ id: "finder.enabled_unpublished:site", code: "finder.enabled_unpublished", group: "draft", severity: "recommended", record: recordRef(finder), scope: "draft", visitorsAffected: false,
      what: "The Experience Finder is switched on in its working copy, but the record is not published.",
      why: "Visitors do not see the Finder until the record is published. Nothing is wrong on the public site.",
      fix: "Check the results in Finder preview and suitability, then publish the Experience Finder record when you are ready.", href: "/admin/finder" });
  }

  // 4. Inside the Build switched on (live Site settings) without enough published stages.
  const site = snap.items.find((i) => i.type === "setting" && i.slug === "site");
  const stages = snap.items.filter((i) => i.type === "build_stage" && i.status !== "archived");
  if (site && isLive(site, snap) && site.live!.build_enabled === true) {
    const visible = stages.filter((x) => isLive(x, snap) && x.live!.hidden !== true && str(x.live!.summary));
    if (visible.length < 2) out.push({ id: "build.enabled_not_ready:site", code: "build.enabled_not_ready", group: "live", severity: "attention", record: recordRef(site), scope: "live", visitorsAffected: false,
      what: `Inside the Build is switched on, but only ${visible.length} stage${visible.length === 1 ? " is" : "s are"} published and visible.`,
      why: "The page needs at least two published stages to tell a journey. Until then it does not exist publicly and no link to it is shown.",
      fix: "Publish at least two Inside the Build stages (each needs a heading and a summary), or switch the page off in Site settings.", href: "/admin/content/build_stage" });
    const waiting = stages.filter((x) => x.status === "draft" && x.draft.hidden !== true && !str(x.draft.summary));
    if (waiting.length) out.push({ id: "build.stage_incomplete:site", code: "build.stage_incomplete", group: "draft", severity: "recommended", record: null, scope: "draft", visitorsAffected: false,
      what: `${waiting.length} Inside the Build stage${waiting.length === 1 ? " has" : "s have"} no summary yet: ${names(waiting.map((x) => `"${x.title}"`))}.`,
      why: "A stage cannot be published without its summary, so it is missing from the page. Visitors see the other stages only.",
      fix: "Open each stage, write the summary and publish it, or archive stages you do not plan to use.", href: "/admin/content/build_stage" });
  }
  return out;
}
