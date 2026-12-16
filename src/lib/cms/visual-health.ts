// Content Health, visual assets (Phase 4). Pure. ONE grouped reminder per topic, never one row per record: the public pages already
// have honest fallbacks (a labelled line drawing, a branded panel), so these are reminders to supply real material, not faults.
import { isLive, type HealthIssue, type HealthItem, type HealthSnapshot } from "./health-types.ts";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
const names = (xs: HealthItem[]) => { const shown = xs.slice(0, 8).map((x) => `"${x.title}"`).join(", "); return xs.length > 8 ? `${shown} and ${xs.length - 8} more` : shown; };
const n = (xs: unknown[], one: string, many: string) => `${xs.length} ${xs.length === 1 ? one : many}`;

export function visualIssues(snap: HealthSnapshot): HealthIssue[] {
  if (!snap.complete.items || !snap.complete.published) return []; // the media group already reports that the records could not be read
  const out: HealthIssue[] = [];
  const push = (code: string, what: string, why: string, fix: string, href: string) => out.push({ id: `${code}:site`, code, group: "media", severity: "recommended", record: null, scope: "live", visitorsAffected: false, what, why, fix, href });
  const techs = snap.items.filter((i) => i.type === "technology" && isLive(i, snap));
  const projects = snap.items.filter((i) => i.type === "project" && isLive(i, snap));

  const noPicture = techs.filter((t) => !str(t.live!.video_poster) && !list(t.live!.media).length && !str(t.live!.showcase_image));
  if (noPicture.length) push("visual.tech_no_picture",
    `${n(noPicture, "published technology has", "published technologies have")} no picture: ${names(noPicture)}.`,
    "The catalogue card and the detail page show a line drawing labelled \"Illustration\" instead. Nothing is broken, and no stand-in photograph is ever used.",
    "Open each technology and add real photographs under Media (landscape, 1800 px wide or more), or a Card cover under Video. See the asset checklist in docs/content-todo.md.", "/admin/content/technology");

  const noShowroom = techs.filter((t) => t.featured && !str(t.live!.showcase_image));
  if (noShowroom.length) push("visual.showroom_no_image",
    `${n(noShowroom, "technology starred for the showroom has", "technologies starred for the showroom have")} no showroom image: ${names(noShowroom)}.`,
    "The showroom shows a line drawing in their place. A cut-out of the real product on a transparent background reads far better on the stage.",
    "Open each technology and add a Showroom image (transparent PNG or WebP, about 1600 px on the long side), then adjust its size and height there.", "/admin/content/technology");

  const noGallery = projects.filter((p) => !list(p.live!.media).length && !(Array.isArray(p.live!.gallery) && (p.live!.gallery as unknown[]).length));
  if (noGallery.length) push("visual.project_no_photos",
    `${n(noGallery, "published project has", "published projects have")} no photographs: ${names(noGallery)}.`,
    "The project page opens without a picture, the map and the homepage show no thumbnail for it, and it has no gallery.",
    "Open each project and add approved photographs to the Photo gallery (landscape, 2400 px wide or more for the first one).", "/admin/content/project");

  const caseNoCover = projects.filter((p) => p.live!.case_study === true && !str(p.live!.video_poster) && !list(p.live!.media).length && !(Array.isArray(p.live!.gallery) && (p.live!.gallery as unknown[]).length));
  if (caseNoCover.length) push("visual.case_study_no_opening",
    `${n(caseNoCover, "case study opens", "case studies open")} without a picture: ${names(caseNoCover)}.`,
    "A case study is meant to open on a full-width photograph. Without one it opens on a plain title.",
    "Add a Card cover or at least one gallery photograph to each.", "/admin/content/project");
  return out;
}
