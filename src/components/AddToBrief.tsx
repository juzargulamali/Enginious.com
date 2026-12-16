"use client";

import { useEnquiryScope, useStoredReference } from "./useEnquiryScope";

/**
 * Add or remove one technology. It reads the same selection as the header brief and Contact: a technology that is already part of the
 * enquiry through the reference project says so (and can be left out here); when the visitor's own selection is full the button says so
 * instead of silently doing nothing.
 */
export function AddToBrief({ slug, name }: { slug: string; name: string }) {
  const ref = useStoredReference();
  const sc = useEnquiryScope(ref);
  const st = sc.stateOf(slug);
  if (st === "none" && sc.ownFull) return <button type="button" className="btn" disabled data-brief-full title={`Your own selection holds ${sc.ownLimit} technologies. Remove one to add another.`}>Brief is full ({sc.ownLimit})</button>;
  return (
    <button type="button" className={`btn ${st === "none" ? "btn-primary" : ""}`} aria-pressed={st !== "none"} data-brief-state={st} onClick={() => sc.toggle(slug)}>
      {st === "own" ? `✓ ${name} in your brief (remove)` : st === "project" ? `✓ Included from ${ref!.title} (leave out)` : "+ Add to project brief"}
    </button>
  );
}
