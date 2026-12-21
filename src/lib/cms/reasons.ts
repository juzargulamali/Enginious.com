// The publication checks for a set of drafts, shared by first activation, the list filters and the counts so they cannot disagree.
// Field rules (publishErrors) plus link checks (newInvalidRefs). Optional recommendations (Content health) are never errors here.
// Read-only. A partial read is reported as a failure, never as "no problems".
import { newInvalidRefs, refFieldsOf, refIdsOf, storedSlugs, type TargetLite } from "./refs.ts";
import { readSlugEvidence } from "./slug-evidence.ts";
import { readAll } from "./media-list.ts";
import { CONTENT_TYPES, cleanData, type TypeDef } from "./schema.ts";
import { liveTechCategories, publishErrors, type Checked, type PublishCheckClient } from "./publish-check.ts";
import type { Reason } from "./activation.ts";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type Db = { from: (t: string) => any; rpc: (f: string, a?: object) => any };

export async function reviewReasons(sb: unknown, def: TypeDef, drafts: { id: string; title: string; draft: unknown }[]): Promise<Checked<Map<string, Reason[]>>> {
  const db = sb as Db;
  const issues = new Map<string, Reason[]>(drafts.map((d) => [d.id, []]));
  const client = sb as PublishCheckClient;
  let live;
  if (def.type === "technology") { const r = await liveTechCategories(client); if (!r.ok) return r; live = r.value; }
  for (const row of drafts) {
    const checked = await publishErrors(client, def, row.title, row.draft, live);
    if (!checked.ok) return checked;
    for (const [field, text] of Object.entries(checked.value.errors)) issues.get(row.id)!.push({ field, text });
  }
  if (refFieldsOf(def.type).length) {
    const [all, red, init] = await Promise.all([
      readAll<TargetLite>((x, y) => db.from("content_items").select("id,type,slug").order("id", { ascending: true }).range(x, y)),
      readAll<{ source_path: string; target: string }>((from, to) => db.from("redirects").select("source_path,target").eq("enabled", true).order("id").range(from, to)),
      db.rpc("cms_type_initialised"),
    ]);
    if (!all.complete || !red.complete || init.error || !Array.isArray(init.data)) return { ok: false, error: "The linked records could not be checked. Try again in a moment." };
    const present = new Set(all.rows.map((r) => r.type));
    const unmanaged = new Set(CONTENT_TYPES.filter((t) => !present.has(t) && !(init.data as string[]).includes(t)));
    const cleaned = drafts.map((row) => ({ id: row.id, title: row.title, data: cleanData(def, row.draft).data }));
    const pairs = cleaned.flatMap((row) => refFieldsOf(def.type).flatMap((f) => { const ids2 = refIdsOf(row.data)[f.key] ?? {}; return storedSlugs(row.data, f.key).filter((sl) => !ids2[sl]).map((sl) => ({ type: f.target, slug: sl })); }));
    const ev = await readSlugEvidence(db as never, pairs);
    for (const row of cleaned) for (const bad of newInvalidRefs(def.type, row.data, null, all.rows, red.rows, unmanaged, ev))
      issues.get(row.id)!.push({ field: bad.field, text: bad.why === "reused" ? `${bad.label}: the slug "${bad.stored}" has belonged to more than one record; open the draft and choose the record.` : `${bad.label}: "${bad.stored}" does not match any record.` });
  }
  return { ok: true, value: issues };
}
