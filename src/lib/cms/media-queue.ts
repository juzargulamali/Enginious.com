// Finding 12: a staged upload queue. Pure state for several files, each with its own description, rights and visibility.
// Nothing here talks to the network: the component runs one transfer at a time and reports each result back into this state.
export type QStatus = "awaiting" | "ready" | "uploading" | "uploaded" | "failed";
export interface QFields { kind: "scene" | "portrait" | "logo" | "document"; alt: string; status: string; visibility: "public" | "private"; credit: string; licence: string; source_url: string; caption: string }
export interface QItem { key: string; name: string; size: number; type: string; fields: QFields; status: QStatus; error?: string; mediaId?: string; tooLarge?: string; dups: { id: string; title: string }[]; sameBatchAs?: string }
export interface QState { items: QItem[] }

export const EMPTY_FIELDS: QFields = { kind: "scene", alt: "", status: "real", visibility: "public", credit: "", licence: "", source_url: "", caption: "" };
export const initialQueue: QState = { items: [] };
export const MAX_QUEUE = 20;

const isDocument = (i: { fields: QFields }) => i.fields.kind === "document";
/** A file can be sent when it has what the server will insist on: a description for images, and it is not over the size limit. */
export const isReady = (i: QItem) => !i.tooLarge && (isDocument(i) || i.fields.alt.trim().length > 0);
const settle = (i: QItem): QItem => (i.status === "awaiting" || i.status === "ready" ? { ...i, status: isReady(i) ? "ready" : "awaiting" } : i);

export type QAction =
  | { type: "add"; files: { key: string; name: string; size: number; mime: string; tooLarge?: string }[]; defaults?: Partial<QFields> }
  | { type: "edit"; key: string; patch: Partial<QFields> }
  | { type: "remove"; key: string }
  | { type: "dups"; key: string; matches: { id: string; title: string }[] }
  | { type: "same"; key: string; other: string }
  | { type: "start"; key: string }
  | { type: "uploaded"; key: string; mediaId: string }
  | { type: "failed"; key: string; error: string }
  | { type: "retry"; key: string }
  | { type: "applyAll"; patch: Partial<QFields> }
  | { type: "clear" };

export function queueReducer(s: QState, a: QAction): QState {
  switch (a.type) {
    case "add": {
      const room = Math.max(0, MAX_QUEUE - s.items.length);
      const seen = new Map(s.items.map((i) => [`${i.name}:${i.size}`, i.key]));
      const added = a.files.slice(0, room).map((f): QItem => {
        const fields: QFields = { ...EMPTY_FIELDS, ...a.defaults, kind: f.mime === "application/pdf" ? "document" : (a.defaults?.kind && a.defaults.kind !== "document" ? a.defaults.kind : "scene") };
        const same = seen.get(`${f.name}:${f.size}`); seen.set(`${f.name}:${f.size}`, f.key);
        return settle({ key: f.key, name: f.name, size: f.size, type: f.mime, fields, status: "awaiting", dups: [], tooLarge: f.tooLarge, sameBatchAs: same });
      });
      return { items: [...s.items, ...added] };
    }
    case "edit": return { items: s.items.map((i) => (i.key === a.key && i.status !== "uploading" && i.status !== "uploaded" ? settle({ ...i, fields: { ...i.fields, ...a.patch } }) : i)) };
    case "applyAll": return { items: s.items.map((i) => (i.status === "uploading" || i.status === "uploaded" ? i : settle({ ...i, fields: { ...i.fields, ...a.patch, alt: i.fields.alt, kind: i.fields.kind } }))) };
    case "remove": return { items: s.items.filter((i) => i.key !== a.key || i.status === "uploading") };
    case "dups": return { items: s.items.map((i) => (i.key === a.key ? { ...i, dups: a.matches } : i)) };
    case "same": return { items: s.items.map((i) => (i.key === a.key ? { ...i, sameBatchAs: a.other } : i)) };
    case "start": return { items: s.items.map((i) => (i.key === a.key && i.status === "ready" ? { ...i, status: "uploading", error: undefined } : i)) };
    case "uploaded": return { items: s.items.map((i) => (i.key === a.key ? { ...i, status: "uploaded", mediaId: a.mediaId, error: undefined } : i)) };
    case "failed": return { items: s.items.map((i) => (i.key === a.key ? { ...i, status: "failed", error: a.error } : i)) };
    case "retry": return { items: s.items.map((i) => (i.key === a.key && i.status === "failed" ? { ...i, status: isReady(i) ? "ready" : "awaiting", error: undefined } : i)) };
    case "clear": return initialQueue;
  }
}

export const nextToUpload = (s: QState) => s.items.find((i) => i.status === "ready");
export const summary = (s: QState) => {
  const n = (st: QStatus) => s.items.filter((i) => i.status === st).length;
  return { total: s.items.length, uploaded: n("uploaded"), failed: n("failed"), ready: n("ready"), awaiting: n("awaiting"), uploading: n("uploading") };
};
