// The three offices, by city and country only. This is the ONE wording every surface should use (Contact cards, map, regional pages,
// structured data, content health). Pure data: no imports, runs under `node --test`.
// No street address, phone or local capability is recorded here on purpose: those are published only when the owner confirms them in the CMS.
export type OfficeKey = "uae" | "ksa" | "europe";

export interface OfficeStandard {
  key: OfficeKey;
  /** City as shown on cards. */
  city: string;
  /** Country as shown next to the city. */
  country: string;
  /** ISO 3166-1 alpha-2, for structured data. */
  countryCode: string;
  /** "Dubai, UAE" */
  place: string;
  /** "Global Headquarters" */
  role: string;
  /** Public page of the office. */
  path: string;
  /** Slug of the page_seo record that holds the regional page's search settings. */
  pageKey: string;
}

export const OFFICE_STANDARD: Record<OfficeKey, OfficeStandard> = {
  uae: { key: "uae", city: "Dubai", country: "UAE", countryCode: "AE", place: "Dubai, UAE", role: "Global Headquarters", path: "/uae", pageKey: "uae" },
  ksa: { key: "ksa", city: "Riyadh", country: "Saudi Arabia", countryCode: "SA", place: "Riyadh, Saudi Arabia", role: "Saudi Arabia Branch", path: "/saudi-arabia", pageKey: "saudi-arabia" },
  europe: { key: "europe", city: "Poznań", country: "Poland", countryCode: "PL", place: "Poznań, Poland", role: "European Branch", path: "/europe", pageKey: "europe" },
};
export const OFFICE_KEYS: OfficeKey[] = ["uae", "ksa", "europe"];
/** "Dubai, UAE: Global Headquarters" */
export const officeLine = (k: OfficeKey) => `${OFFICE_STANDARD[k].place}: ${OFFICE_STANDARD[k].role}`;
