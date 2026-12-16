"use client";

import { useBrief } from "./BriefProvider";

/** Add or remove one technology. When the brief is full the button says so instead of silently doing nothing. */
export function AddToBrief({ slug, name }: { slug: string; name: string }) {
  const { has, toggle, full, limit } = useBrief();
  const on = has(slug);
  if (!on && full) return <button type="button" className="btn" disabled data-brief-full title={`Your brief holds ${limit} technologies. Remove one to add another.`}>Brief is full ({limit})</button>;
  return (
    <button type="button" className={`btn ${on ? "" : "btn-primary"}`} aria-pressed={on} onClick={() => toggle(slug)}>
      {on ? `✓ ${name} in your brief (remove)` : "+ Add to project brief"}
    </button>
  );
}
