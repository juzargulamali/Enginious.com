// Finding 11: tags and industries live inside Site settings. This splits a Site settings comparison into the part that belongs to the
// list being managed and everything else that is also waiting (which would go live in the same publish), and names what changed in the list.
import type { FieldChange } from "./compare.ts";

export interface Entry { key: string; label: string; retired?: boolean; aliases?: string[] }
export interface ListChange { key: string; label: string; what: "added" | "renamed" | "retired" | "restored" | "spellings changed" | "removed"; from?: string }

export function splitSettingsChanges(changes: readonly FieldChange[], relatedFields: readonly string[]) {
  return { related: changes.filter((c) => relatedFields.includes(c.field)), unrelated: changes.filter((c) => !relatedFields.includes(c.field) && !c.field.startsWith("_")) };
}

/** What differs between the working list and the live list, by stable key (never by position). */
export function listChanges(work: readonly Entry[], live: readonly Entry[]): ListChange[] {
  const out: ListChange[] = [];
  const liveBy = new Map(live.map((e) => [e.key, e]));
  for (const w of work) {
    const l = liveBy.get(w.key);
    if (!l) { out.push({ key: w.key, label: w.label, what: "added" }); continue; }
    if (l.label !== w.label) out.push({ key: w.key, label: w.label, what: "renamed", from: l.label });
    else if (!!l.retired !== !!w.retired) out.push({ key: w.key, label: w.label, what: w.retired ? "retired" : "restored" });
    else if (JSON.stringify(l.aliases ?? []) !== JSON.stringify(w.aliases ?? [])) out.push({ key: w.key, label: w.label, what: "spellings changed" });
  }
  const workKeys = new Set(work.map((w) => w.key));
  for (const l of live) if (!workKeys.has(l.key)) out.push({ key: l.key, label: l.label, what: "removed" });
  return out;
}
