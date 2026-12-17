// The office the visitor chose explicitly (a Contact card, the "Send to" list, a link that named one, or the Experience Finder's
// "where" answer). Kept for the browser session and shared by Contact, the project brief and the Finder.
export type OfficeKey = "uae" | "ksa" | "europe";
const KEY = "enginious.enquiry.region";
export const isOffice = (v: string | null | undefined): v is OfficeKey => v === "uae" || v === "ksa" || v === "europe";
export const readOffice = (): string | null => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export const writeOffice = (k: string) => { try { sessionStorage.setItem(KEY, k); } catch { /* not remembered */ } };
