// Pure editing operations behind the CMS "Experience gallery" panel. The panel never edits the public fields blindly: every change goes through
// these functions, which keep the stored order and the per-use settings attached to item IDENTITY (the stable references of lib/gallery.ts),
// so reordering, replacing, removing and re-adding never move a caption or a framing choice onto the wrong item. No migration: the result is
// written back to the fields that already exist (gallery, videos) plus the two optional ones (gallery_order, gallery_framing).
import { filmRef, MAIN_FILM, newFilmUid, photoRef, type Framing } from "./gallery.ts";

export interface PhotoRow { image: string; caption?: string }
export interface FilmRow { uid?: string; title?: string; video_url?: string; video_poster?: string }
export interface Doc { photos: PhotoRow[]; films: FilmRow[]; hasMain: boolean; order: string[]; framing: Framing[] }

/** References of the photo rows (aligned with the rows): the first use of a picture is img:<id>, later uses img:<id>~2, ~3 ... Rows without a picture have no reference. */
export function photoRefs(rows: PhotoRow[]): (string | null)[] {
  const n = new Map<string, number>();
  return rows.map((r) => { if (!r.image) return null; const k = (n.get(r.image) ?? 0) + 1; n.set(r.image, k); return photoRef(r.image, k); });
}
/** References of the film rows (aligned): the stored id, else one derived from the address. Two identical rows stay distinct. */
export function filmRefs(rows: FilmRow[]): (string | null)[] {
  const used = new Set<string>();
  return rows.map((r) => {
    if (!r.video_url) return null;
    let ref = filmRef({ uid: r.uid, video: { url: r.video_url } }); const base = ref;
    for (let k = 2; used.has(ref); k++) ref = `${base}${k}`;
    used.add(ref); return ref;
  });
}
export const docRefs = (d: Doc): string[] => [...(d.hasMain ? [MAIN_FILM] : []), ...photoRefs(d.photos), ...filmRefs(d.films)].filter((x): x is string => !!x);

type Next = { photos: { row: PhotoRow; from: number | null }[]; films: { row: FilmRow; from: number | null }[]; hasMain?: boolean };
/** Rebuilds the document from new rows. Settings and order follow identity: an old reference maps to the reference of the same row now; rows that are gone drop out; new rows append. */
function rebuild(d: Doc, next: Next): Doc {
  const oldP = photoRefs(d.photos), oldF = filmRefs(d.films);
  const photos = next.photos.map((x) => x.row), films = next.films.map((x) => x.row);
  const newP = photoRefs(photos), newF = filmRefs(films);
  const map = new Map<string, string>(); const fresh: string[] = [];
  if (d.hasMain && (next.hasMain ?? d.hasMain)) map.set(MAIN_FILM, MAIN_FILM);
  next.photos.forEach((x, i) => { const nr = newP[i]; if (!nr) return; if (x.from === null) fresh.push(nr); else { const or = oldP[x.from]; if (or) map.set(or, nr); } });
  next.films.forEach((x, i) => { const nr = newF[i]; if (!nr) return; if (x.from === null) fresh.push(nr); else { const or = oldF[x.from]; if (or) map.set(or, nr); } });
  const order: string[] = []; for (const r of d.order) { const m = map.get(r); if (m && !order.includes(m)) order.push(m); }
  for (const r of fresh) if (!order.includes(r)) order.push(r);
  const framing: Framing[] = []; for (const f of d.framing) { const m = map.get(f.ref); if (m && !framing.some((x) => x.ref === m)) framing.push({ ...f, ref: m }); }
  return { photos, films, hasMain: next.hasMain ?? d.hasMain, order, framing };
}
const keepP = (d: Doc) => d.photos.map((row, i) => ({ row, from: i as number | null }));
const keepF = (d: Doc) => d.films.map((row, i) => ({ row, from: i as number | null }));

/** The editor works on a FULL order: before any change the displayed order is stored, so nothing "re-sorts itself" later. */
export const withOrder = (d: Doc, displayed: string[]): Doc => ({ ...d, order: displayed.slice() });

export function addPhotos(d: Doc, ids: string[]): Doc {
  const base = rebuild(d, { photos: [...keepP(d), ...ids.map((image) => ({ row: { image } as PhotoRow, from: null as number | null }))], films: keepF(d) });
  // new gallery items default to Fit: the whole picture is shown
  const added = photoRefs(base.photos).filter((r): r is string => !!r && !d.order.includes(r) && !docRefs(d).includes(r));
  return { ...base, framing: [...base.framing, ...added.filter((r) => !base.framing.some((f) => f.ref === r)).map((ref) => ({ ref, fit: "fit" as const }))] };
}
export function addFilm(d: Doc, f: { url: string; title?: string; poster?: string }): Doc {
  return rebuild(d, { photos: keepP(d), films: [...keepF(d), { row: { uid: newFilmUid(), video_url: f.url, title: f.title, video_poster: f.poster }, from: null }] });
}
export function removeRef(d: Doc, ref: string): Doc {
  if (ref === MAIN_FILM) return d; // the main film is cleared in its own tab (its address field)
  const pr = photoRefs(d.photos), fr = filmRefs(d.films);
  return rebuild(d, { photos: keepP(d).filter((_, i) => pr[i] !== ref), films: keepF(d).filter((_, i) => fr[i] !== ref) });
}
export function replacePhoto(d: Doc, ref: string, image: string): Doc {
  const pr = photoRefs(d.photos);
  return rebuild(d, { photos: d.photos.map((row, i) => ({ row: pr[i] === ref ? { ...row, image } : row, from: i as number | null })), films: keepF(d) });
}
/** Uses a photograph a second time on purpose (a new row right after the original). */
export function reusePhoto(d: Doc, ref: string): Doc {
  const pr = photoRefs(d.photos); const i = pr.indexOf(ref); if (i < 0) return d;
  const photos = keepP(d); photos.splice(i + 1, 0, { row: { image: d.photos[i].image, caption: d.photos[i].caption }, from: null });
  const out = rebuild(d, { photos, films: keepF(d) });
  const nr = photoRefs(out.photos)[i + 1]; const o = out.order.filter((r) => r !== nr); const at = o.indexOf(ref); if (nr) o.splice(at + 1, 0, nr);
  return { ...out, order: o };
}
/** Photograph caption (rows of the Photo gallery). Films have their own title and caption below. */
export const setCaption = (d: Doc, ref: string, caption: string): Doc => {
  const pr = photoRefs(d.photos);
  return { ...d, photos: d.photos.map((r, i) => (pr[i] === ref ? { ...r, caption: caption || undefined } : r)) };
};
/** The title of an additional video (its row). The main film has no title field: its words are the caption (per-use, see patchFraming). */
export const setFilmTitle = (d: Doc, ref: string, title: string): Doc => {
  const fr = filmRefs(d.films);
  return { ...d, films: d.films.map((r, i) => (fr[i] === ref ? { ...r, title: title || undefined } : r)) };
};
/**
 * Replaces the address of an additional video IN PLACE: the row keeps its place, its stable id, its order slot, its caption and its framing
 * (format, display, focal point). A row from before stable ids gets one first, so the new address cannot change its identity.
 */
export function setFilmUrl(d: Doc, ref: string, url: string): Doc {
  const fr = filmRefs(d.films);
  return rebuild(d, { photos: keepP(d), films: d.films.map((row, i) => ({ row: fr[i] === ref ? { ...row, uid: row.uid ?? newFilmUid(), video_url: url } : row, from: i as number | null })) });
}
/** Poster of a film: an additional video keeps it on its row (video_poster); the main film keeps its own gallery poster in the framing, apart from the Card cover. */
export function setFilmPoster(d: Doc, ref: string, poster: string | undefined): Doc {
  if (ref === MAIN_FILM) return { ...d, framing: patchFraming(d.framing, MAIN_FILM, { poster }) };
  const fr = filmRefs(d.films);
  return { ...d, films: d.films.map((r, i) => (fr[i] === ref ? { ...r, video_poster: poster } : r)) };
}
export function move(order: string[], ref: string, to: number): string[] {
  const i = order.indexOf(ref); if (i < 0) return order; const o = order.slice(); o.splice(i, 1); o.splice(Math.max(0, Math.min(o.length, to)), 0, ref); return o;
}
export const moveBy = (order: string[], ref: string, d: number) => { const i = order.indexOf(ref); return i < 0 ? order : move(order, ref, i + d); };
/** Marks an item as the lead: it moves to the front, everything else keeps its relative order. */
export const lead = (order: string[], ref: string) => move(order, ref, 0);
export function patchFraming(list: Framing[], ref: string, patch: Partial<Framing>): Framing[] {
  const cur = list.find((f) => f.ref === ref) ?? { ref }; const next = { ...cur, ...patch, ref };
  const empty = (Object.keys(next) as (keyof Framing)[]).every((k) => k === "ref" || next[k] === undefined || next[k] === "");
  const others = list.filter((f) => f.ref !== ref);
  return empty ? others : [...others, next].sort((a, b) => list.findIndex((x) => x.ref === a.ref) - list.findIndex((x) => x.ref === b.ref));
}
export const resetFraming = (list: Framing[], ref: string) => list.filter((f) => f.ref !== ref);
