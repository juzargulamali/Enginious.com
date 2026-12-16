// "Is this picture really ours?" A review aid for images marked REAL. Pure (runs under `node --test`).
// It only ever SUGGESTS a look: the status is never changed here or anywhere else on the strength of these hints.
//
// Two kinds of evidence, always told apart in what the editor reads:
//   field      the asset's own licence, source address or credit names a stock library, or says it is stock / royalty-free.
//              Someone typed that about this file, so it is reliable.
//   filename   the name of the uploaded file contains a stock library's name or the word "stock". Files get renamed and
//              "stock" has other meanings, so this is labelled "filename hint only".

export type StockEvidenceKind = "licence" | "source" | "credit" | "filename";
export interface StockEvidence {
  kind: StockEvidenceKind;
  /** "field": typed into the asset's details. "filename": only the uploaded file's name suggests it. */
  strength: "field" | "filename";
  /** The library named, or "stock" for the generic word. */
  library: string;
  /** One plain sentence fragment, e.g. `the licence names Unsplash`. */
  text: string;
}
export interface StockInput { kind?: string | null; status?: string | null; licence?: string | null; source_url?: string | null; credit?: string | null; original_name?: string | null }

/** Stock libraries by name. `field` is matched in licence, source and credit text; `file` in the uploaded file's name. */
const LIBRARIES: { name: string; field: RegExp; file: RegExp }[] = [
  { name: "Shutterstock", field: /shutter\s?stock/i, file: /shutterstock/i },
  { name: "iStock", field: /\bistock(photo)?\b/i, file: /(^|[^a-z])istock(photo)?/i },
  { name: "Getty Images", field: /getty\s?images/i, file: /gettyimages|getty[-_ ]images/i },
  { name: "Adobe Stock", field: /adobe\s?stock|stock\.adobe\.com/i, file: /adobe[-_ ]?stock/i },
  { name: "Depositphotos", field: /deposit\s?photos/i, file: /depositphotos/i },
  { name: "Unsplash", field: /\bunsplash\b/i, file: /unsplash/i },
  { name: "Pexels", field: /\bpexels\b/i, file: /pexels/i },
  { name: "Freepik", field: /\bfreepik\b/i, file: /freepik/i },
  { name: "123RF", field: /\b123\s?rf\b/i, file: /123rf/i },
  { name: "Dreamstime", field: /\bdreamstime\b/i, file: /dreamstime/i },
  { name: "Alamy", field: /\balamy\b/i, file: /(^|[^a-z])alamy([^a-z]|$)/i },
  { name: "Pixabay", field: /\bpixabay\b/i, file: /pixabay/i },
];
/** A licence or credit that calls the picture stock without naming a library. "Not stock" / "no stock imagery" is not a hit. */
const SAYS_STOCK = /\bstock\s+(photo(graph)?s?|images?|imagery|footage|library|licen[cs]e)\b|\broyalty[- ]free\b/i;
const DENIES_STOCK = /\b(not|no|non|never)[\s-]+(an?\s+)?(stock|royalty)/i;
/** "stock" as a word of its own in a file name: `office-stock-01.jpg`, `Stock_photo.png`; not `stockholm.jpg` or `livestock.jpg`. */
const FILE_SAYS_STOCK = /(^|[^a-z])stock(s|photo|image)?([^a-z]|$)/i;

const FIELD_LABEL: Record<Exclude<StockEvidenceKind, "filename">, string> = { licence: "licence", source: "source address", credit: "credit" };

/** Every piece of evidence that this asset may be a stock picture, strongest first. Does not look at the status. */
export function stockEvidence(m: StockInput): StockEvidence[] {
  const out: StockEvidence[] = [];
  const fields: [Exclude<StockEvidenceKind, "filename">, string][] = [["licence", m.licence ?? ""], ["source", m.source_url ?? ""], ["credit", m.credit ?? ""]];
  for (const [kind, value] of fields) {
    if (!value.trim()) continue;
    const lib = LIBRARIES.find((l) => l.field.test(value));
    if (lib) out.push({ kind, strength: "field", library: lib.name, text: `the ${FIELD_LABEL[kind]} names ${lib.name}` });
    else if (kind !== "source" && SAYS_STOCK.test(value) && !DENIES_STOCK.test(value)) out.push({ kind, strength: "field", library: "stock", text: `the ${FIELD_LABEL[kind]} describes it as stock or royalty-free` });
  }
  const name = (m.original_name ?? "").trim();
  if (name) {
    const lib = LIBRARIES.find((l) => l.file.test(name));
    if (lib) out.push({ kind: "filename", strength: "filename", library: lib.name, text: `the uploaded file's name contains "${lib.name.toLowerCase().replace(/\s+/g, "")}"` });
    else if (FILE_SAYS_STOCK.test(name)) out.push({ kind: "filename", strength: "filename", library: "stock", text: `the uploaded file's name contains the word "stock"` });
  }
  return out;
}

export interface StockReview {
  evidence: StockEvidence[];
  /** true: nothing but the file's name suggests it. */
  filenameOnly: boolean;
  /** Short label for a badge or a heading: "Filename hint only" or "Licence, source or credit". */
  basis: string;
  /** One sentence listing the evidence, with its kind stated. */
  summary: string;
}

/**
 * A review note for an IMAGE marked "real" that may be a stock picture, or null when there is nothing to say. Other statuses are
 * already labelled on the public site, and documents have no status that matters, so neither is ever reported.
 */
export function stockReview(m: StockInput): StockReview | null {
  if (m.status !== "real" || m.kind === "document") return null;
  const evidence = stockEvidence(m);
  if (!evidence.length) return null;
  const filenameOnly = evidence.every((e) => e.strength === "filename");
  const list = evidence.map((e) => e.text).join("; ");
  return { evidence, filenameOnly, basis: filenameOnly ? "Filename hint only" : "Licence, source or credit",
    summary: filenameOnly ? `Filename hint only: ${list}. A file name proves nothing by itself.` : `From the file's own details: ${list}.` };
}
