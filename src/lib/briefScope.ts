// What an enquiry will actually contain. ONE rule, read by the header badge, the brief panel, the catalogue buttons and the Contact form,
// so they can never disagree (they did: the header counted only the visitor's own picks while Contact also sent the project's suggestions).
// Pure (no React, no storage) so a test can run it. The visitor's own selection keeps its limit of twelve (BriefProvider) and the final
// list its limit of forty (MAX_ENQUIRY_TECH, enforced again by the server).
import { MAX_ENQUIRY_TECH } from "./enquiry.ts";

export interface EnquiryScope {
  /** The visitor's own selection, in the order chosen. */
  own: string[];
  /** Technologies of the reference project that are not already in the visitor's own selection. */
  suggestions: string[];
  /** The suggestions that are still ticked (the visitor has not left them out). */
  chosen: string[];
  /** Suggestions the visitor left out. They are never added back automatically. */
  leftOut: string[];
  /** Exactly what is submitted: own first, then the ticked suggestions. No technology appears twice. */
  selected: string[];
  total: number;
  /** How many must be deselected before the enquiry can be sent (0 when within the limit). */
  over: number;
}

/**
 * @param own            the visitor's own selection
 * @param projectTech    the reference project's technologies (published ones only; empty without a reference project)
 * @param dismissed      technologies of that project the visitor left out
 */
export function enquiryScope(own: readonly string[], projectTech: readonly string[], dismissed: readonly string[]): EnquiryScope {
  const mine = [...new Set(own)];
  const suggestions = [...new Set(projectTech)].filter((s) => !mine.includes(s));
  const chosen = suggestions.filter((s) => !dismissed.includes(s));
  const selected = [...mine, ...chosen];
  return { own: mine, suggestions, chosen, leftOut: suggestions.filter((s) => dismissed.includes(s)), selected, total: selected.length, over: Math.max(0, selected.length - MAX_ENQUIRY_TECH) };
}

/** "14 technologies", "1 technology". */
export const techCount = (n: number) => `${n} ${n === 1 ? "technology" : "technologies"}`;

/** The header badge: the number of technologies that will be sent; a reference project alone is "Ref", never an empty-looking 0. */
export function badgeText(total: number, hasReference: boolean): string {
  return total > 0 ? String(total) : hasReference ? "Ref" : "0";
}

/** One sentence for assistive technology and the brief heading: what the enquiry holds right now. */
export function scopeSentence(s: Pick<EnquiryScope, "own" | "chosen" | "total">, referenceTitle?: string): string {
  if (!referenceTitle) return s.total === 0 ? "No technologies selected" : `${techCount(s.total)} selected`;
  if (s.total === 0) return `Reference project ${referenceTitle}, no technologies selected`;
  return `${techCount(s.total)}: ${s.own.length} personally selected, ${s.chosen.length} from ${referenceTitle}`;
}
