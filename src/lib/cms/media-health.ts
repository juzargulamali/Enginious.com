// Content Health, media group. Pure: takes the snapshot the health page already loaded and reports only what it can be sure of.
// A check whose source could not be read completely reports "unverified" instead of guessing.
import { editorHref, isLive, recordRef, type HealthIssue, type HealthItem, type HealthMedia, type HealthSnapshot } from "./health-types.ts";
import { mediaUsage, type MediaUse } from "./media-usage.ts";
import { stockReview, type StockInput } from "./media-stock.ts";
import { TYPE_DEFS } from "./schema.ts";
import { IMAGES } from "../../content/images.ts";

/** The filtered media list an "unused" issue links to. */
export const UNUSED_MEDIA_HREF = "/admin/media?show=unused";
const nameOf = (m: HealthMedia) => `"${(m.title || m.alt || "Untitled file").slice(0, 80)}"`;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * Media problems, most urgent first within each record:
 *  - an image or document used on a LIVE record that visitors cannot get (private, or not available to public pages)
 *  - a media id that no longer exists (live: needs attention; working copy only: recommended)
 *  - an image used live with no alt text (a missing caption is not a problem)
 *  - unused files: ONE site-wide note with the count, never one per file
 *  - an image marked "real" whose own details (or, more weakly, file name) point at a stock library: a review note per file,
 *    saying which kind of evidence it is. The status is never changed automatically.
 * `builtin` is the set of ids of the images that ship with the site; they are not library rows and are never "missing".
 */
export function mediaIssues(snap: HealthSnapshot, builtin: Iterable<string> = Object.keys(IMAGES)): HealthIssue[] {
  const out: HealthIssue[] = [];
  const known = new Set(builtin);
  const byId = new Map(snap.media.map((m) => [m.id, m]));
  const itemsById = new Map(snap.items.map((i) => [i.id, i]));
  const usage = mediaUsage(snap.items, TYPE_DEFS);
  // "Live" means visitors get it: the record is published AND its type is served from the CMS. Otherwise the use only counts as a draft use.
  const liveUse = (u: MediaUse, it: HealthItem) => u.where !== "draft" && isLive(it, snap);
  const itemsSure = snap.complete.items && snap.complete.published, mediaSure = snap.complete.media;

  if (!itemsSure || !mediaSure) {
    const what = !mediaSure && !itemsSure ? "The media library and the content records could not be read completely." : !mediaSure ? "The media library could not be read completely." : "The content records could not be read completely.";
    out.push({ id: "media.unverified:site:read", code: "media.unverified", group: "media", severity: "unverified", record: null, scope: "site", visitorsAffected: null,
      what, why: "Without the full list it is not possible to say which files are unused or missing, so those checks were skipped. Problems listed below are still real.", fix: "Reload this page. If the message stays, check the database connection.", href: "/admin/media" });
  }

  const noAlt = new Map<string, HealthItem>(); // asset id -> first live record that uses it
  for (const [id, uses] of usage) {
    const m = byId.get(id);
    for (const u of uses) {
      const it = itemsById.get(u.itemId); if (!it) continue;
      const live = liveUse(u, it);
      if (!m) {
        if (known.has(id) || !mediaSure) continue; // built-in image, or the library list is incomplete: cannot call it missing
        out.push({ id: `media.missing:${it.id}:${u.field}:${id}`, code: "media.missing", group: "media", severity: live ? "attention" : "recommended", record: recordRef(it), scope: live ? (u.where === "both" ? "both" : "live") : "draft", visitorsAffected: live,
          what: `"${it.title}" points at a file that is no longer in the media library (${u.fieldLabel}).`,
          why: live ? "Visitors see the fallback artwork or an empty space where this picture should be." : "The working copy would publish without this picture.",
          fix: "Open the record and choose another file for this field, or clear it.", href: editorHref(it, u.field || undefined) });
        continue;
      }
      if (!live) continue;
      if (m.visibility !== "public" || !m.published) {
        const doc = m.kind === "document";
        out.push({ id: `media.not_public:${it.id}:${u.field}:${id}`, code: "media.not_public", group: "media", severity: "attention", record: recordRef(it), scope: u.where === "both" ? "both" : "live", visitorsAffected: true,
          what: `"${it.title}" uses ${nameOf(m)} (${u.fieldLabel}), but that file is ${m.visibility !== "public" ? "private" : "not available to public pages"}.`,
          why: doc ? "Visitors do not get this download." : "Visitors do not see this picture. The page shows its fallback instead.",
          fix: m.visibility !== "public" ? "Make the file public in the media library, or choose a different file in the record." : "Tick \"Available to public pages\" on the file, or choose a different file in the record.", href: `/admin/media/${id}` });
      } else if (m.kind !== "document" && !m.alt.trim() && !noAlt.has(id)) noAlt.set(id, it);
    }
  }
  for (const [id, it] of noAlt) {
    const m = byId.get(id)!;
    out.push({ id: `media.alt_missing:${it.id}:${id}`, code: "media.alt_missing", group: "media", severity: "attention", record: recordRef(it), scope: "live", visitorsAffected: true,
      what: `The picture ${nameOf(m)} is on the live site without alt text (used by "${it.title}").`,
      why: "People who use a screen reader, and search engines, cannot tell what the picture shows.",
      fix: "Open the file in the media library and describe what the picture shows.", href: `/admin/media/${id}` });
  }

  // The library rows are read whole (`select *`), so the licence, source, credit and original file name are there at run time
  // even though the shared snapshot type lists only what the other checks use.
  for (const m of snap.media as (HealthMedia & StockInput)[]) {
    const r = stockReview(m);
    if (!r) continue;
    const live = (usage.get(m.id) ?? []).some((u) => { const it = itemsById.get(u.itemId); return !!it && liveUse(u, it); });
    out.push({ id: `media.stock_as_real:site:${m.id}`, code: "media.stock_as_real", group: "media", severity: "recommended", record: null, scope: "site", visitorsAffected: null,
      what: `${nameOf(m)} is marked as a real photograph but may be a stock picture (${r.filenameOnly ? "filename hint only" : "from its licence, source or credit"}).`,
      why: `${r.summary} Stock pictures carry an "Illustrative image" label on the public site; a picture marked real carries none${live ? ", and this one is on the live site" : ""}.`,
      fix: "Open the file and check where it came from. If it is stock, change its status to stock; if it really is your own photograph, leave it as it is. Nothing is changed automatically.", href: `/admin/media/${m.id}#m-status` });
  }

  if (itemsSure && mediaSure) {
    const unused = snap.media.filter((m) => !usage.has(m.id)).length;
    if (unused > 0) out.push({ id: "media.unused:site:count", code: "media.unused", group: "media", severity: "recommended", record: null, scope: "site", visitorsAffected: false,
      what: `${unused} ${plural(unused, "file in the media library is", "files in the media library are")} not used by any record.`,
      why: "Unused files make the library harder to search. They do not affect the public site.",
      fix: "Review the list and delete the files you no longer need. Files kept for later can stay.", href: UNUSED_MEDIA_HREF });
  }
  return out;
}
