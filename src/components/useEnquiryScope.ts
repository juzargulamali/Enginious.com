"use client";

import { trackEvent } from "./ConsentGate";
import { useMemo, useSyncExternalStore } from "react";
import { clearAllDismissed, clearRef, parseList, parseRef, readDismissed, readRefRaw, subscribeDismissed, subscribeRef, writeDismissed } from "@/lib/briefRef";
import { enquiryScope } from "@/lib/briefScope";
import { resolveReference } from "@/lib/enquiry";
import { useBrief } from "./BriefProvider";
import { useContent } from "./ContentProvider";

type Ref = { id?: string; slug: string; title: string; technologies: string[] };

/** The reference project remembered for this browser session (set by Contact when it opens with a valid one), resolved against published content. */
export function useStoredReference() {
  const { projects, projectAliases } = useContent();
  const raw = useSyncExternalStore(subscribeRef, readRefRaw, () => "");
  return useMemo(() => {
    const stored = parseRef(raw);
    return stored ? resolveReference(projects, projectAliases, stored.slug, stored.id ?? null) : undefined;
  }, [raw, projects, projectAliases]);
}

/**
 * The one selection state behind the header badge, the brief panel, the catalogue buttons and the Contact form: the visitor's own
 * technologies, the reference project's suggestions, which of those are left out, and the deduplicated list that will be sent
 * (lib/briefScope.ts). Every surface changes it through the functions returned here, so a removal made in one place holds in the others.
 */
export function useEnquiryScope(refProject: Ref | undefined) {
  const brief = useBrief();
  const { techBySlug } = useContent();
  const key = refProject ? refProject.id ?? refProject.slug : "";
  const dismissedRaw = useSyncExternalStore(subscribeDismissed, () => (key ? readDismissed(key) : "[]"), () => "[]");
  const dismissed = useMemo(() => parseList(dismissedRaw), [dismissedRaw]);
  const projectTech = useMemo(() => (refProject ? [...new Set(refProject.technologies)].filter((s) => techBySlug(s)) : []), [refProject, techBySlug]);
  const scope = useMemo(() => enquiryScope(brief.items, projectTech, dismissed), [brief.items, projectTech, dismissed]);

  const setDismissed = (list: string[]) => { if (key) writeDismissed(key, list); };
  /** Tick or untick one suggestion of the reference project. */
  const toggleSuggested = (s: string) => setDismissed(dismissed.includes(s) ? dismissed.filter((x) => x !== s) : [...dismissed, s]);
  /** Remove one of the visitor's own technologies. If the project also uses it, it is recorded as left out so it does not return as a suggestion. */
  const removeOwn = (s: string) => { if (projectTech.includes(s)) setDismissed([...dismissed, s]); brief.remove(s); };
  /** Where a technology stands: in the visitor's own selection, included through the reference project, or not in the enquiry. */
  const stateOf = (s: string): "own" | "project" | "none" => (scope.own.includes(s) ? "own" : scope.chosen.includes(s) ? "project" : "none");
  /** The single add/remove used by catalogue and technology-page buttons. Adding is always an addition to the visitor's own selection. */
  const toggle = (s: string) => { const st = stateOf(s); if (st === "own") removeOwn(s); else if (st === "project") toggleSuggested(s); else { if (!brief.full) trackEvent("brief_add", { technology: s }); brief.toggle(s); } };
  /** Empty the visitor's own selection. Those the project also uses are recorded as left out, so they do not come back as suggestions. */
  const clearOwn = () => { setDismissed([...dismissed, ...scope.own.filter((x) => projectTech.includes(x))]); brief.clear(); };
  /** After an enquiry was stored: forget the selection, the reference project and what was left out (for every project looked at during
   *  the enquiry, including one the visitor switched away from), so nothing of it comes back in the next enquiry. */
  const forgetEnquiry = () => { brief.clear(); clearAllDismissed(); clearRef(); };

  return { ...scope, projectTech, dismissed, setDismissed, toggleSuggested, removeOwn, stateOf, toggle, clearOwn, forgetEnquiry, ownFull: brief.full, ownLimit: brief.limit };
}
