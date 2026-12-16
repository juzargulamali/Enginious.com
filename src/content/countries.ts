// Countries: one standard list (ISO 3166-1 alpha-2 codes, lower case, as the stable identifier) with friendly names, the
// spellings people actually type (UAE, KSA, ...), and the rule that turns a project's Location text into countries when the
// project has no structured "Countries" selection. Pure data and functions: used by the CMS schema, the content pipeline,
// the Work filters and Content health. Nothing here guesses: a Location part counts only when it IS a country name or alias.
export const COUNTRIES: readonly (readonly [id: string, name: string])[] = [
  ["ad", "Andorra"], ["ae", "UAE"], ["af", "Afghanistan"], ["ag", "Antigua and Barbuda"], ["ai", "Anguilla"],
  ["al", "Albania"], ["am", "Armenia"], ["ao", "Angola"], ["ar", "Argentina"], ["at", "Austria"],
  ["au", "Australia"], ["aw", "Aruba"], ["az", "Azerbaijan"], ["ba", "Bosnia and Herzegovina"], ["bb", "Barbados"],
  ["bd", "Bangladesh"], ["be", "Belgium"], ["bf", "Burkina Faso"], ["bg", "Bulgaria"], ["bh", "Bahrain"],
  ["bi", "Burundi"], ["bj", "Benin"], ["bm", "Bermuda"], ["bn", "Brunei"], ["bo", "Bolivia"],
  ["br", "Brazil"], ["bs", "Bahamas"], ["bt", "Bhutan"], ["bw", "Botswana"], ["by", "Belarus"],
  ["bz", "Belize"], ["ca", "Canada"], ["cd", "DR Congo"], ["cf", "Central African Republic"], ["cg", "Congo"],
  ["ch", "Switzerland"], ["ci", "Ivory Coast"], ["cl", "Chile"], ["cm", "Cameroon"], ["cn", "China"],
  ["co", "Colombia"], ["cr", "Costa Rica"], ["cu", "Cuba"], ["cv", "Cape Verde"], ["cy", "Cyprus"],
  ["cz", "Czech Republic"], ["de", "Germany"], ["dj", "Djibouti"], ["dk", "Denmark"], ["dm", "Dominica"],
  ["do", "Dominican Republic"], ["dz", "Algeria"], ["ec", "Ecuador"], ["ee", "Estonia"], ["eg", "Egypt"],
  ["er", "Eritrea"], ["es", "Spain"], ["et", "Ethiopia"], ["fi", "Finland"], ["fj", "Fiji"],
  ["fr", "France"], ["ga", "Gabon"], ["gb", "United Kingdom"], ["gd", "Grenada"], ["ge", "Georgia"],
  ["gh", "Ghana"], ["gi", "Gibraltar"], ["gm", "Gambia"], ["gn", "Guinea"], ["gq", "Equatorial Guinea"],
  ["gr", "Greece"], ["gt", "Guatemala"], ["gw", "Guinea-Bissau"], ["gy", "Guyana"], ["hk", "Hong Kong"],
  ["hn", "Honduras"], ["hr", "Croatia"], ["ht", "Haiti"], ["hu", "Hungary"], ["id", "Indonesia"],
  ["ie", "Ireland"], ["il", "Israel"], ["in", "India"], ["iq", "Iraq"], ["ir", "Iran"],
  ["is", "Iceland"], ["it", "Italy"], ["jm", "Jamaica"], ["jo", "Jordan"], ["jp", "Japan"],
  ["ke", "Kenya"], ["kg", "Kyrgyzstan"], ["kh", "Cambodia"], ["ki", "Kiribati"], ["km", "Comoros"],
  ["kn", "Saint Kitts and Nevis"], ["kp", "North Korea"], ["kr", "South Korea"], ["kw", "Kuwait"], ["ky", "Cayman Islands"],
  ["kz", "Kazakhstan"], ["la", "Laos"], ["lb", "Lebanon"], ["lc", "Saint Lucia"], ["li", "Liechtenstein"],
  ["lk", "Sri Lanka"], ["lr", "Liberia"], ["ls", "Lesotho"], ["lt", "Lithuania"], ["lu", "Luxembourg"],
  ["lv", "Latvia"], ["ly", "Libya"], ["ma", "Morocco"], ["mc", "Monaco"], ["md", "Moldova"],
  ["me", "Montenegro"], ["mg", "Madagascar"], ["mh", "Marshall Islands"], ["mk", "North Macedonia"], ["ml", "Mali"],
  ["mm", "Myanmar"], ["mn", "Mongolia"], ["mo", "Macau"], ["mr", "Mauritania"], ["mt", "Malta"],
  ["mu", "Mauritius"], ["mv", "Maldives"], ["mw", "Malawi"], ["mx", "Mexico"], ["my", "Malaysia"],
  ["mz", "Mozambique"], ["na", "Namibia"], ["ne", "Niger"], ["ng", "Nigeria"], ["ni", "Nicaragua"],
  ["nl", "Netherlands"], ["no", "Norway"], ["np", "Nepal"], ["nr", "Nauru"], ["nz", "New Zealand"],
  ["om", "Oman"], ["pa", "Panama"], ["pe", "Peru"], ["pg", "Papua New Guinea"], ["ph", "Philippines"],
  ["pk", "Pakistan"], ["pl", "Poland"], ["pr", "Puerto Rico"], ["ps", "Palestine"], ["pt", "Portugal"],
  ["pw", "Palau"], ["py", "Paraguay"], ["qa", "Qatar"], ["ro", "Romania"], ["rs", "Serbia"],
  ["ru", "Russia"], ["rw", "Rwanda"], ["sa", "Saudi Arabia"], ["sb", "Solomon Islands"], ["sc", "Seychelles"],
  ["sd", "Sudan"], ["se", "Sweden"], ["sg", "Singapore"], ["si", "Slovenia"], ["sk", "Slovakia"],
  ["sl", "Sierra Leone"], ["sm", "San Marino"], ["sn", "Senegal"], ["so", "Somalia"], ["sr", "Suriname"],
  ["ss", "South Sudan"], ["st", "São Tomé and Príncipe"], ["sv", "El Salvador"], ["sy", "Syria"], ["sz", "Eswatini"],
  ["td", "Chad"], ["tg", "Togo"], ["th", "Thailand"], ["tj", "Tajikistan"], ["tl", "Timor-Leste"],
  ["tm", "Turkmenistan"], ["tn", "Tunisia"], ["to", "Tonga"], ["tr", "Türkiye"], ["tt", "Trinidad and Tobago"],
  ["tv", "Tuvalu"], ["tw", "Taiwan"], ["tz", "Tanzania"], ["ua", "Ukraine"], ["ug", "Uganda"],
  ["us", "United States"], ["uy", "Uruguay"], ["uz", "Uzbekistan"], ["va", "Vatican City"], ["vc", "Saint Vincent and the Grenadines"],
  ["ve", "Venezuela"], ["vn", "Vietnam"], ["vu", "Vanuatu"], ["ws", "Samoa"], ["xk", "Kosovo"],
  ["ye", "Yemen"], ["za", "South Africa"], ["zm", "Zambia"], ["zw", "Zimbabwe"],
];

/** Other spellings → id. Compared after `norm()` (case, accents, dots and "the" removed). */
const ALIASES: Record<string, string> = {
  "united arab emirates": "ae", "u a e": "ae", emirates: "ae",
  ksa: "sa", "k s a": "sa", "kingdom of saudi arabia": "sa", saudi: "sa",
  uk: "gb", "u k": "gb", "great britain": "gb", britain: "gb",
  usa: "us", "u s a": "us", "u s": "us", "united states of america": "us", america: "us",
  turkey: "tr", turkiye: "tr", czechia: "cz", "south korea": "kr", "north korea": "kp", "republic of korea": "kr", russia: "ru",
  "cote d ivoire": "ci", "cote divoire": "ci", "democratic republic of the congo": "cd", "democratic republic of congo": "cd", drc: "cd",
  holland: "nl", netherlands: "nl", "kingdom of bahrain": "bh", "state of qatar": "qa", "sultanate of oman": "om", "state of kuwait": "kw", burma: "mm",
};

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.’'`]/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/^the /, "").trim();
const BY_ID = new Map(COUNTRIES.map(([id, name]) => [id, name]));
const BY_NAME = new Map<string, string>([...COUNTRIES.map(([id, name]) => [norm(name), id] as const), ...Object.entries(ALIASES).map(([a, id]) => [norm(a), id] as const)]);

export const COUNTRY_OPTIONS = [...COUNTRIES].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }));
export const isCountryId = (id: unknown): id is string => typeof id === "string" && BY_ID.has(id);
export const countryName = (id: string): string => BY_ID.get(id) ?? id;
/** A country id from an id, a name, an alias or an address-style slug ("saudi-arabia", "KSA", "sa"). Undefined when it is not a country. */
export function countryId(text: string | undefined | null): string | undefined {
  const t = (text ?? "").trim();
  if (!t) return undefined;
  if (/^[a-z]{2}$/.test(t) && BY_ID.has(t)) return t;
  return BY_NAME.get(norm(t));
}

/**
 * Countries named in a Location text. The text is split on commas, semicolons, slashes, "&" and "and"; a bracketed remark
 * ("UAE (multi-location)") is ignored. Only a part that is exactly a country counts, so "Dubai, UAE" gives the UAE,
 * "UAE, Qatar, Oman, Bahrain, KSA" gives five countries, and "Dubai" or "Georgia Street, Dubai Marina" gives none.
 */
export function countriesFromLocation(location: string | undefined | null): string[] {
  const parts = (location ?? "").replace(/\([^)]*\)/g, " ").split(/[,;/&]|\band\b/i).map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) { const id = countryId(p); if (id && !out.includes(id)) out.push(id); }
  return out;
}

/** A project's countries: the structured selection when there is one (valid ids only), otherwise what the Location names. */
export function projectCountries(structured: unknown, location: string | undefined | null): string[] {
  const picked = Array.isArray(structured) ? [...new Set(structured.filter(isCountryId))] : [];
  return picked.length ? picked : countriesFromLocation(location);
}

/** The countries behind the two office regions that are single countries. A project in one of them also belongs to that region's page and filter. */
export const REGION_COUNTRY: Record<string, string | undefined> = { uae: "ae", ksa: "sa" };
/** True when the project was delivered in the region: its Region field says so, or (UAE, Saudi Arabia) one of its countries does. */
export const inRegion = (p: { region?: string; countries?: readonly string[] }, region: string): boolean => p.region === region || (!!REGION_COUNTRY[region] && !!p.countries?.includes(REGION_COUNTRY[region]!));
