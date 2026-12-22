// Publication readiness of one record, separate from Content health (visitor impact) and from recommendations.
//   ready      the saved draft passes the publish checks and the section can take it
//   blocked    a publish check fails (field or link): the reasons say what to fix
//   awaiting   the record may be fine, but its section still shows built-in content until an administrator starts it
//   unknown    the checks could not be completed (partial read): never shown as ready
//   live       published with no unpublished edits: nothing to do
import type { Reason } from "./activation.ts";
export type Readiness = "ready" | "blocked" | "awaiting" | "unknown" | "live";
export interface ReadinessInput { status: string; version: number; published_version: number | null }
export interface RecordReadiness { state: Readiness; reasons: Reason[]; next: string }

export function classify(row: ReadinessInput, reasons: Reason[] | null, sectionActive: boolean): RecordReadiness {
  if (row.status === "archived") return { state: "live", reasons: [], next: "Archived: restore it to work on it." };
  if (row.status === "published" && row.version === row.published_version) return { state: "live", reasons: [], next: "Live. Nothing to publish." };
  if (reasons === null) return { state: "unknown", reasons: [], next: "Could not be checked. Reload, or open the record." };
  if (reasons.length) return { state: "blocked", reasons, next: `Fix: ${reasons[0].text}${reasons.length > 1 ? ` (and ${reasons.length - 1} more)` : ""}` };
  if (!sectionActive) return { state: "awaiting", reasons: [], next: "Passes the checks. An administrator must start this section first." };
  return { state: "ready", reasons: [], next: row.status === "published" ? "Review the changes, then publish the update." : "Ready to publish." };
}

export interface Counts { ready: number; blocked: number; awaiting: number; unknown: number }
export function countStates(list: { state: Readiness }[]): Counts {
  const c: Counts = { ready: 0, blocked: 0, awaiting: 0, unknown: 0 };
  for (const r of list) if (r.state !== "live") c[r.state]++;
  return c;
}
