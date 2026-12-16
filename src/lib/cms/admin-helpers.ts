// Small pure helpers for the admin screens (no imports, so they run in the browser and under `node --test`).

/**
 * A return target handed to the editor or the repair screen as `?from=`. Only a path inside Content health is accepted
 * (with its own query and #anchor), so the parameter can never send someone to another site or another part of the CMS.
 */
export function safeHealthReturn(from: unknown): string | null {
  if (typeof from !== "string" || from.length > 2000) return null;
  if (!/^\/admin\/health(?:[/?#]|$)/.test(from)) return null;
  // No scheme-relative or parent paths, no backslashes, no control characters or spaces.
  if (/\/\/|\\|\.\.|[\u0000- \u007f]/.test(from)) return null;
  return from;
}

/** Adds `from=<return target>` to an admin link, keeping the link's own query and #anchor. */
export function withFrom(href: string, from: string | null | undefined): string {
  if (!from) return href;
  const hashAt = href.indexOf("#");
  const hash = hashAt < 0 ? "" : href.slice(hashAt);
  const path = hashAt < 0 ? href : href.slice(0, hashAt);
  return `${path}${path.includes("?") ? "&" : "?"}from=${encodeURIComponent(from)}${hash}`;
}

/** The element id of one Content health issue (issue ids contain dots, colons and slashes, which are awkward in a URL #anchor). */
export const issueDomId = (issueId: string) => `hi-${issueId.replace(/[^A-Za-z0-9_-]+/g, "-")}`;

/**
 * The singular of a field label, for "Add ..." buttons: "Technology categories" -> "technology category",
 * "Steps (for the process section)" -> "step", "Process" -> "process" (not "proces").
 */
export function singularLabel(label: string): string {
  const base = label.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();
  if (/ies$/.test(base)) return base.replace(/ies$/, "y");
  if (/(?:ss|us|is)$/.test(base)) return base;
  if (/(?:ches|shes|sses|xes|zes)$/.test(base)) return base.replace(/es$/, "");
  return base.replace(/s$/, "");
}
