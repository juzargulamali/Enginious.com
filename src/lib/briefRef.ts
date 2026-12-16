// The reference project of the current enquiry journey ("Start a similar project"), remembered for the browser session so the visual brief
// in the header can show it and lead back to Contact with it. Identity only (address and record id): the title is always read from published
// content. Contact writes it when it opens with a valid reference and clears it when the visitor removes the reference.
const KEY = "enginious.enquiry.ref";
const EVENT = "enginious:brief-ref";
export interface BriefRef { slug: string; id?: string }

let memory = "";
const raw = (): string => { try { return sessionStorage.getItem(KEY) ?? memory; } catch { return memory; } };
export const readRefRaw = raw;
export function parseRef(value: string): BriefRef | null {
  try {
    const v = JSON.parse(value) as { slug?: unknown; id?: unknown };
    return typeof v?.slug === "string" && v.slug ? { slug: v.slug, ...(typeof v.id === "string" && v.id ? { id: v.id } : {}) } : null;
  } catch { return null; }
}
function write(value: string) {
  if (value === raw()) return;
  memory = value;
  try { if (value) sessionStorage.setItem(KEY, value); else sessionStorage.removeItem(KEY); } catch { /* remembered for this page only */ }
  window.dispatchEvent(new Event(EVENT));
}
export const writeRef = (r: BriefRef) => write(JSON.stringify(r.id ? { slug: r.slug, id: r.id } : { slug: r.slug }));
export const clearRef = () => write("");
export const subscribeRef = (cb: () => void) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); };
/** The Contact address that carries a reference project. */
export const refHref = (r: BriefRef | null, hash = "") => (r ? `/contact?project=${encodeURIComponent(r.slug)}${r.id ? `&pid=${encodeURIComponent(r.id)}` : ""}${hash}` : `/contact${hash}`);

// ---- Technologies suggested by a reference project that the visitor left out. Kept for the browser session, per project (record id, or the
// address for an old link), so a refresh, the header brief, the catalogue and Contact all see the same choice and a removed suggestion is
// never put back. (The visitor's own selection lives in BriefProvider.)
const DISMISS_KEY = (key: string) => `enginious.ref.dismissed.${key}`;
const dismissListeners = new Set<() => void>();
const dismissMemory = new Map<string, string>();
export const readDismissed = (key: string): string => {
  try { return sessionStorage.getItem(DISMISS_KEY(key)) ?? dismissMemory.get(key) ?? "[]"; } catch { return dismissMemory.get(key) ?? "[]"; }
};
export const writeDismissed = (key: string, list: string[]) => {
  const v = JSON.stringify([...new Set(list)]);
  dismissMemory.set(key, v);
  try { sessionStorage.setItem(DISMISS_KEY(key), v); } catch { /* storage unavailable: remembered for this page only */ }
  dismissListeners.forEach((l) => l());
};
export const clearDismissed = (key: string) => {
  dismissMemory.delete(key);
  try { sessionStorage.removeItem(DISMISS_KEY(key)); } catch { /* nothing stored */ }
  dismissListeners.forEach((l) => l());
};
/** After an enquiry was stored: forget what was left out for EVERY project touched during it, not only the one it was sent with. */
export const clearAllDismissed = () => {
  dismissMemory.clear();
  try { for (const k of Object.keys(sessionStorage)) if (k.startsWith(DISMISS_KEY(""))) sessionStorage.removeItem(k); } catch { /* nothing stored */ }
  dismissListeners.forEach((l) => l());
};
export const subscribeDismissed = (cb: () => void) => { dismissListeners.add(cb); return () => { dismissListeners.delete(cb); }; };
export const parseList = (raw: string): string[] => { try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; } };
