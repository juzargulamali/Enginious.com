"use client";

/**
 * An APPROXIMATE picture of how a page may look as a search result and as a shared link, shown live while editing.
 * It mirrors how the public site builds a page's title and description (lib/seo/metadata.ts): the search title, else the record's
 * title, followed by " | site name"; the search description, else the page's own text (`fallbackDescription`).
 * Search engines and social networks decide the final wording, cropping and length themselves, so this is guidance, not a promise.
 * Self-contained: no requests are made here. The only address loaded is `imageUrl`, an image from the site's own media library.
 */
export interface SearchPreviewProps {
  /** The record's title (page heading). */
  title: string;
  /** The "Search title" field, when filled in. */
  seoTitle?: string;
  /** The "Search description" field, when filled in. */
  description?: string;
  /** What the public page uses when the search description is empty (summary, excerpt, short answer...). */
  fallbackDescription?: string;
  /** Public path of the page ("/work/example"), or null when this content has no page of its own. */
  path: string | null;
  siteName: string;
  /** Address of the sharing image as it will be shown (a public library image), or null when there is none. */
  imageUrl?: string | null;
  /** "Hide from search engines" is ticked. */
  noindex?: boolean;
}

// Typical cut-off points. Real results are cut by width in pixels, which varies with the letters used and the device.
export const TITLE_LIMIT = 60;
export const DESCRIPTION_MIN = 50;
export const DESCRIPTION_LIMIT = 160;
const SOCIAL_TITLE_LIMIT = 70;
const SOCIAL_DESCRIPTION_LIMIT = 110;

const tidy = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
/** Cut at a word boundary, the way a result is shortened. */
export function cutAt(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const head = text.slice(0, limit);
  const at = head.lastIndexOf(" ");
  return `${(at > limit * 0.6 ? head.slice(0, at) : head).replace(/[\s.,;:]+$/, "")}…`;
}

/** The full <title> the public page gets, and the notes an editor should see. Exported so it can be tested without a browser. */
export function searchPreviewModel(p: SearchPreviewProps) {
  const site = tidy(p.siteName) || "Website";
  const own = tidy(p.seoTitle) || tidy(p.title);
  const fullTitle = own ? (own.toLowerCase().endsWith(site.toLowerCase()) ? own : `${own} | ${site}`) : site;
  const typed = tidy(p.description);
  const desc = typed || tidy(p.fallbackDescription);
  const titleNote = !own ? { tone: "warn", text: "No title yet." }
    : fullTitle.length > TITLE_LIMIT ? { tone: "warn", text: `${fullTitle.length} characters with the site name. Titles are usually cut after about ${TITLE_LIMIT}, so the end may not show.` }
    : { tone: "ok", text: `${fullTitle.length} characters with the site name. Fits.` };
  const descNote = !desc ? { tone: "warn", text: "No description. Search engines will choose some text from the page themselves." }
    : desc.length > DESCRIPTION_LIMIT ? { tone: "warn", text: `${desc.length} characters${typed ? "" : " (taken from the page text)"}. Descriptions are usually cut after about ${DESCRIPTION_LIMIT}; put the important part first${typed ? "" : " or write a search description"}.` }
    : desc.length < DESCRIPTION_MIN ? { tone: "warn", text: `${desc.length} characters${typed ? "" : " (taken from the page text)"}. Rather short: one or two full sentences (${DESCRIPTION_MIN} to ${DESCRIPTION_LIMIT} characters) work best.` }
    : { tone: "ok", text: `${desc.length} characters${typed ? "" : ", taken from the page text because the search description is empty"}. Good length.` };
  const crumbs = p.path ? p.path.split(/[?#]/)[0].split("/").filter(Boolean) : [];
  return {
    site, fullTitle, shownTitle: cutAt(fullTitle, TITLE_LIMIT), titleNote,
    description: desc, shownDescription: cutAt(desc, DESCRIPTION_LIMIT), descNote, crumbs,
    socialTitle: cutAt(own || site, SOCIAL_TITLE_LIMIT), socialDescription: cutAt(desc, SOCIAL_DESCRIPTION_LIMIT),
  } as const;
}

const box: React.CSSProperties = { border: "1px solid var(--a-line, rgba(255,255,255,.12))", borderRadius: 12, padding: 14, background: "#fff", color: "#202124", fontFamily: "Arial, Helvetica, sans-serif", maxWidth: 600, minWidth: 0 };
const label: React.CSSProperties = { fontSize: "0.72rem", letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--a-muted, #8fa4ab)", margin: "0 0 6px" };
const note = (tone: string): React.CSSProperties => ({ margin: "6px 0 0", fontSize: "0.82rem", color: tone === "ok" ? "var(--a-ok, #5fd39a)" : "var(--a-warn, #f2b84b)" });

export function SearchPreview(props: SearchPreviewProps) {
  const m = searchPreviewModel(props);
  const hasPage = props.path !== null;
  return (
    <section className="adm-card" aria-label="Search and sharing preview">
      <h2>Search and sharing preview</h2>
      <p className="adm-help" style={{ marginTop: 4 }}>Approximate. Search engines and social networks choose the final wording, length and image crop themselves.</p>
      {!hasPage && <p className="adm-help" style={{ marginTop: 8 }}>This content has no page of its own, so it has no search result of its own. It appears inside other pages.</p>}
      {props.noindex && <p className="adm-alert adm-alert-warn" role="note" style={{ marginTop: 10 }}>Hidden from search engines: this page is kept out of search results and the sitemap. The preview below shows what it would look like. Sharing the link still shows the card.</p>}

      {hasPage && (
        <div style={{ display: "grid", gap: 18, marginTop: 14 }}>
          <div style={{ minWidth: 0 }}>
            <p style={label}>Search result (approximate)</p>
            <div style={{ ...box, opacity: props.noindex ? 0.55 : 1 }} aria-label="Approximate search result">
              <div style={{ fontSize: 12, color: "#4d5156", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <span style={{ color: "#202124", fontSize: 14 }}>{m.site}</span><br />
                your website address{m.crumbs.map((c) => ` › ${c}`).join("")}
              </div>
              <div style={{ fontSize: 20, lineHeight: 1.3, color: "#1a0dab", margin: "4px 0 3px", overflowWrap: "anywhere" }}>{m.shownTitle}</div>
              <div style={{ fontSize: 14, lineHeight: 1.58, color: "#4d5156", overflowWrap: "anywhere" }}>{m.shownDescription || <em>No description. Text from the page will be shown instead.</em>}</div>
            </div>
            <p style={note(m.titleNote.tone)}><b>Title:</b> {m.titleNote.text}</p>
            <p style={note(m.descNote.tone)}><b>Description:</b> {m.descNote.text}</p>
          </div>

          <div style={{ minWidth: 0 }}>
            <p style={label}>Sharing card (approximate)</p>
            <div style={{ ...box, padding: 0, overflow: "hidden", maxWidth: 440 }} aria-label="Approximate sharing card">
              <div style={{ aspectRatio: "1200 / 630", background: "#e4e6eb", display: "grid", placeItems: "center", color: "#65676b", fontSize: 13, textAlign: "center" }}>
                {props.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={props.imageUrl} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                ) : <span style={{ padding: 12 }}>No sharing image. The link is shared as text only.</span>}
              </div>
              <div style={{ padding: "10px 12px 12px", background: "#f0f2f5" }}>
                <div style={{ fontSize: 12, color: "#65676b", textTransform: "uppercase" }}>{m.site}</div>
                <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.25, color: "#050505", margin: "3px 0", overflowWrap: "anywhere" }}>{m.socialTitle}</div>
                {m.socialDescription && <div style={{ fontSize: 14, lineHeight: 1.35, color: "#65676b", overflowWrap: "anywhere" }}>{m.socialDescription}</div>}
              </div>
            </div>
            <p className="adm-help" style={{ marginTop: 6 }}>{props.imageUrl ? "The image is cropped to a wide rectangle (about 1200 x 630). Keep the subject near the centre." : "Choose a Sharing image (it must be Public in Media) to show a picture when the link is shared. Without one, the page's own picture or the site default is used when there is one."}</p>
          </div>
        </div>
      )}
    </section>
  );
}
