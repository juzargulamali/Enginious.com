import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { variantUrl } from "@/lib/media";
import { formatBytes } from "@/lib/upload";
import { loadLibrary } from "@/lib/cms/media-list";
import { currentMediaLimits } from "@/lib/cms/media-limits";
import { stockReview } from "@/lib/cms/media-stock";
import { filterMedia, isUsedLive, KIND_LABEL, mediaCounts, missingAlt, missingCaption, usesByRecord, usesOf } from "@/lib/cms/media-usage";
import { MediaUploader } from "@/components/admin/MediaUploader";

export const metadata: Metadata = { title: "Media library" };

const KIND_TABS = [["all", "All"], ["scene", "Scenes"], ["portrait", "Portraits"], ["logo", "Logos"], ["document", "Documents"]] as const;
const STATUSES = [["real", "Real"], ["stock", "Stock"], ["concept", "Concept"], ["preview-portrait", "Preview portrait"], ["fictional-portrait", "Fictional portrait"]] as const;
const SHOWS = ["unused", "no-alt", "no-caption", "stock-check"];
const PAGE_SIZE = 24;

export default async function Media({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string; q?: string; page?: string; visibility?: string; show?: string }> }) {
  await requireStaffPage();
  const sp = await searchParams;
  const kind = KIND_TABS.some(([k]) => k === sp.kind) ? sp.kind! : "all";
  const status = STATUSES.some(([s]) => s === sp.status) ? sp.status! : "";
  const visibility = sp.visibility === "public" || sp.visibility === "private" ? sp.visibility : "";
  const q = (sp.q ?? "").trim().slice(0, 80);
  // The whole library and every record are read once (three table reads, paged past the 1000-row cap), so "unused" and the
  // counts are exact and no request is made per asset. Search, filters and paging then happen here, in memory.
  const [lib, limits] = await Promise.all([loadLibrary(), currentMediaLimits()]);
  // "Not used anywhere" is only offered as a fact when every record could be read.
  const show = SHOWS.includes(sp.show ?? "") && (sp.show !== "unused" || lib.usageComplete) ? sp.show! : "";
  const counts = mediaCounts(lib.media, lib.usage);
  // Images marked real whose details or file name point at a stock library: a review list, nothing is reclassified.
  const stockChecks = new Map(lib.media.flatMap((m) => { const r = stockReview(m); return r ? [[m.id, r] as const] : []; }));
  const found = filterMedia(lib.media, { q, kind, status, visibility, show }, lib.usage).filter((m) => show !== "stock-check" || stockChecks.has(m.id));
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const rows = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const filtered = !!(q || status || visibility || show || kind !== "all");
  const qs = (o: Record<string, string | number | undefined>) => { const p = new URLSearchParams(); const m = { kind: kind === "all" ? undefined : kind, status, visibility, show, q, ...o } as Record<string, string | number | undefined>; for (const [k, v] of Object.entries(m)) if (v !== undefined && v !== "") p.set(k, String(v)); return p.toString() ? `?${p}` : ""; };
  return (
    <>
      <div className="adm-head">
        <div><p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / Media library</p><h1>Media library</h1><p>Images are checked, resized and re-encoded; originals stay private. Label every image honestly: real, stock, concept or preview.</p></div>
      </div>
      <MediaUploader limits={limits} />
      {!lib.mediaComplete && <p className="adm-alert adm-alert-warn" role="alert" style={{ marginTop: 18 }}>The media library could not be read completely. The list and the counts below show only the {lib.media.length} files that were read; there may be more. Reload the page to try again.</p>}
      {lib.mediaComplete && !lib.usageComplete && <p className="adm-alert adm-alert-warn" role="alert" style={{ marginTop: 18 }}>The content records could not be read completely, so the usage shown on each card may be missing some records and the filter for unused files is switched off. Reload the page to try again.</p>}
      <div className="adm-tabs" role="navigation" aria-label="Filter by kind" style={{ marginTop: 22 }}>
        {KIND_TABS.map(([k, label]) => <Link key={k} href={`/admin/media${qs({ kind: k === "all" ? undefined : k, page: undefined })}`} aria-current={kind === k ? "page" : undefined}>{label} <span className="n">{k === "all" ? counts.all : counts.kind[k] ?? 0}</span></Link>)}
      </div>
      <div className="adm-toolbar">
        <form method="get" role="search" aria-label="Search and filter media"><label className="skip" htmlFor="q">Search media</label><input id="q" type="search" name="q" defaultValue={q} placeholder="Search name, description or file name" />{kind !== "all" && <input type="hidden" name="kind" value={kind} />}
          <label className="skip" htmlFor="visibility">Visibility</label><select id="visibility" name="visibility" defaultValue={visibility}><option value="">Public and private</option><option value="public">Public ({counts.public})</option><option value="private">Private ({counts.private})</option></select>
          <label className="skip" htmlFor="status">Status</label><select id="status" name="status" defaultValue={status}><option value="">Any status</option>{STATUSES.map(([s, label]) => <option key={s} value={s}>{label}</option>)}</select>
          <label className="skip" htmlFor="show">Show</label><select id="show" name="show" defaultValue={show}><option value="">Everything</option>{lib.usageComplete && <option value="unused">Not used anywhere ({counts.unused})</option>}<option value="no-alt">Missing alt text ({counts.noAlt})</option><option value="no-caption">Missing caption ({counts.noCaption})</option><option value="stock-check">Marked real, possibly stock ({stockChecks.size})</option></select>
          <button className="adm-btn" type="submit">Apply</button>{filtered && <Link className="adm-btn adm-btn-sm" href="/admin/media">Clear filters</Link>}</form>
      </div>
      <p className="adm-help" role="status" data-testid="media-count" style={{ marginBottom: 12 }}>{filtered ? `${found.length} of ${counts.all} ${counts.all === 1 ? "file" : "files"} match` : `${counts.all} ${counts.all === 1 ? "file" : "files"}`}{lib.mediaComplete ? "" : " (incomplete)"}{lib.usageComplete ? ` · ${counts.unused} not used anywhere` : ""} · {counts.noAlt} without alt text</p>
      {rows.length === 0 ? <div className="adm-empty"><h3>{filtered ? "No matching media" : "No media uploaded yet"}</h3><p>{filtered ? "Nothing in the library matches this search and these filters." : "Upload the first image above. See docs/asset-handoff.md for the files each slot needs."}</p></div> : (
        <div className="adm-mgrid">
          {rows.map((m) => {
            const uses = usesOf(lib.usage, m.id), recs = usesByRecord(uses).length, isDoc = m.kind === "document", isPrivate = m.visibility === "private", stock = stockChecks.get(m.id);
            return (
              <Link key={m.id} className="adm-mcard" href={`/admin/media/${m.id}`} data-id={m.id} data-visibility={m.visibility} data-used={recs > 0 ? "yes" : "no"}>
                <span className="im" style={!isDoc && !isPrivate ? { backgroundImage: `url(${variantUrl(m, 480)})` } : undefined}>{isDoc ? "PDF" : isPrivate ? "Private: no public preview" : ""}</span>
                <span className="tx">
                  <b style={{ overflowWrap: "anywhere" }}>{m.title || m.alt || m.id}</b>
                  <span className="adm-mflags"><span className="adm-badge" data-k="kind">{KIND_LABEL[m.kind] ?? m.kind}</span><span className="adm-badge" data-k="visibility" data-s={isPrivate ? "archived" : "published"}>{isPrivate ? "Private" : "Public"}</span>{!m.published && <span className="adm-badge" data-s="archived">hidden from pages</span>}</span>
                  <span className="adm-help">{m.width ? `${m.width} × ${m.height} px` : ""}{m.width && m.bytes != null ? " · " : ""}{m.bytes != null ? formatBytes(m.bytes) : ""}</span>
                  <span className="adm-mflags"><span className="adm-badge" data-s={m.status === "real" ? "published" : "draft"}>{m.status}</span>
                    {recs > 0 ? <span className="adm-badge" data-s={isUsedLive(uses) ? "published" : "draft"}>{`used in ${recs} ${recs === 1 ? "record" : "records"}${isUsedLive(uses) ? " (live)" : " (draft)"}`}</span> : lib.usageComplete ? <span className="adm-badge" data-s="archived">not used</span> : null}
                    {missingAlt(m) && <span className="adm-badge" data-s="failed">no alt text</span>}{missingCaption(m) && <span className="adm-badge" data-s="archived">no caption</span>}{stock && <span className="adm-badge" data-s="draft" data-k="stock-check" title={stock.summary}>{stock.filenameOnly ? "check: stock? (filename hint only)" : "check: stock? (licence, source or credit)"}</span>}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
      {found.length > PAGE_SIZE && <div className="adm-pager"><span>{found.length} files · page {page} of {pages}</span><div>{page > 1 && <Link className="adm-btn adm-btn-sm" href={`/admin/media${qs({ page: page - 1 })}`}>Previous</Link>}{page < pages && <Link className="adm-btn adm-btn-sm" href={`/admin/media${qs({ page: page + 1 })}`}>Next</Link>}</div></div>}
    </>
  );
}
