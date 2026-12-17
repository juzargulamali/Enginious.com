// The visitor's Experience Finder answers, kept for the browser session so the results, the project brief and a return visit to the
// Finder agree. Only the answers to the Finder's own questions are kept here (kind of project, objectives, space, preferences, market,
// date): no name, no contact detail, no free text. Cleared when an enquiry is sent or the visitor restarts.
const KEY = "enginious.finder.v1";
const EVENT = "enginious:finder";
let memory = "";
export const readFinderRaw = (): string => { try { return sessionStorage.getItem(KEY) ?? memory; } catch { return memory; } };
function write(value: string) {
  if (value === readFinderRaw()) return;
  memory = value;
  try { if (value) sessionStorage.setItem(KEY, value); else sessionStorage.removeItem(KEY); } catch { /* kept for this page only */ }
  window.dispatchEvent(new Event(EVENT));
}
export const writeFinder = (answers: unknown) => write(JSON.stringify(answers));
export const clearFinder = () => write("");
export const subscribeFinder = (cb: () => void) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); };
export const parseFinder = (raw: string): unknown => { try { return raw ? JSON.parse(raw) : null; } catch { return null; } };
