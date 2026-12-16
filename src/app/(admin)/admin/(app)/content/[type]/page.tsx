import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffPage } from "@/lib/cms/auth";
import { listItems, listItemsFiltered, typeOutline, type Status } from "@/lib/cms/items";
import { duplicateGroups } from "@/lib/listing";
import { loadHealth } from "@/lib/cms/health-load";
import { BulkBar } from "@/components/admin/BulkBar";
import "../../../health.css";
import { typeDef } from "@/lib/cms/schema";
import { timeAgo } from "@/lib/cms/format";
import { RowActions } from "@/components/admin/RowActions";
import { ListTools } from "@/components/admin/ListTools";
import { canImport } from "@/lib/content/seed";
import { supabaseUser } from "@/lib/supabase/server";
import { resolveTechCategories } from "@/content/technologies";

export const metadata: Metadata = { title: "Content" };

const STATUSES = [["all", "All"], ["published", "Published"], ["draft", "Drafts"], ["pending", "Unpublished edits"], ["archived", "Archived"]] as const;

export default async function ContentList({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<{ q?: string; status?: string; page?: string; sort?: string; show?: string; featured?: string; f?: string; v?: string }> }) {
  const staff = await requireStaffPage();
  const { type } = await params;
  const def = typeDef(type);
  if (!def) notFound();
  const sp = await searchParams;
  const status = (STATUSES.some(([k]) => k === sp.status) ? sp.status : "all") as Status | "all" | "pending";
  const sort = (sp.sort === "title" || sp.sort === "order" || sp.sort === "updated" || sp.sort === "created" ? sp.sort : def.orderable ? "order" : "updated") as "updated" | "created" | "title" | "order";
  const page = Math.max(1, Number(sp.page) || 1);
  const pageSize = 20;
  // Extra filters: one field of the record (region, category, relationship), featured, possible duplicates, records with issues.
  const filterFields = def.fields.filter((f) => f.type === "select" && ["region", "category", "relationship"].includes(f.key));
  const ff = filterFields.find((f) => f.key === sp.f);
  const outline = await typeOutline(def.type);
  const dupGroups = duplicateGroups(outline);
  const show = sp.show === "dup" || sp.show === "issues" ? sp.show : undefined;
  let ids: Set<string> | undefined, healthPartial = false;
  const issueCount = new Map<string, number>();
  if (show === "dup") ids = new Set(dupGroups.flat().map((r) => r.id));
  if (show === "issues") {
    const h = await loadHealth();
    healthPartial = !h || !Object.values(h.snap.complete).every(Boolean);
    for (const i of h?.report.issues ?? []) if (i.record?.type === def.type && (i.severity === "critical" || i.severity === "attention")) issueCount.set(i.record.id, (issueCount.get(i.record.id) ?? 0) + 1);
    ids = new Set(issueCount.keys());
  }
  const featuredOnly = sp.featured === "1" && def.featurable;
  const extra = !!(ff && sp.v !== undefined) || !!ids || featuredOnly;
  const listed = extra
    ? await listItemsFiltered({ type: def.type, status, q: sp.q, page, pageSize, sort }, { where: ff && sp.v !== undefined ? { [ff.key]: sp.v } : undefined, featured: featuredOnly ? true : undefined, ids })
    : { ...(await listItems({ type: def.type, status, q: sp.q, page, pageSize, sort })), complete: true };
  const { rows, count, error } = listed;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const qs = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q: sp.q, status: status === "all" ? undefined : status, sort: sp.sort, show, featured: featuredOnly ? "1" : undefined, f: ff?.key, v: ff ? sp.v : undefined, page: undefined, ...over } as Record<string, string | number | undefined>;
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  // Technologies whose category is not in the saved list (it was removed or renamed in Site settings).
  let orphaned = 0;
  if (def.type === "technology") {
    const sb = await supabaseUser();
    if (sb) {
      const [{ data: st }, { data: techs }] = await Promise.all([
        sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle(),
        sb.from("content_items").select("draft").eq("type", "technology").neq("status", "archived").limit(1000),
      ]);
      const keys = resolveTechCategories((st?.draft as Record<string, unknown> | undefined)?.technology_categories).map((c) => c.key);
      orphaned = (techs ?? []).filter((t) => { const c = (t.draft as Record<string, unknown>)?.category; return typeof c === "string" && c && !keys.includes(c); }).length;
    }
  }
  let adopted = !canImport(def.type);
  let pendingImported = 0;
  if (canImport(def.type)) {
    const sb = await supabaseUser();
    if (sb) {
      const [a, n] = await Promise.all([
        sb.from("cms_type_adoption").select("type").eq("type", def.type).limit(1),
        sb.from("content_items").select("id", { count: "exact", head: true }).eq("type", def.type).eq("status", "draft").not("imported_at", "is", null),
      ]);
      adopted = (a.data ?? []).length > 0;
      pendingImported = n.count ?? 0;
    }
  }
  const base = `/admin/content/${def.type}`;
  const dupIds = new Set(dupGroups.flat().map((r) => r.id));
  let catOptions: { value: string; label: string }[] = [];
  if (def.type === "technology") {
    const sbc = await supabaseUser();
    const { data: st } = sbc ? await sbc.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle() : { data: null };
    catOptions = resolveTechCategories((st?.draft as Record<string, unknown> | undefined)?.technology_categories).map((c) => ({ value: c.key, label: c.label }));
  }
  const bulkKey = ({ technology: "category", project: "region", client: "relationship" } as Record<string, string>)[def.type];
  const bulkDef = bulkKey ? def.fields.find((f) => f.key === bulkKey) : undefined;
  const bulkField = bulkDef ? { key: bulkDef.key, label: bulkDef.label, options: bulkDef.key === "category" && catOptions.length ? catOptions : bulkDef.options ?? [] } : undefined;
  const fixedLeft = def.fixedSlugs ? def.fixedSlugs.length - rows.length : 1;

  return (
    <>
      <div className="adm-head">
        <div>
          <p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / {def.plural}</p>
          <h1>{def.plural}</h1>
          <p>{def.description}</p>
        </div>
        <div className="adm-actions">
          <ListTools type={def.type} orderable={def.orderable} canImport={canImport(def.type)} isAdmin={staff.role === "administrator"} adopted={adopted} pendingImported={pendingImported} />
          {fixedLeft > 0 && <Link className="adm-btn adm-btn-primary" href={`${base}/new`}>New {def.label.toLowerCase()}</Link>}
        </div>
      </div>

      {canImport(def.type) && !adopted && (
        <p className="adm-alert" role="status">The live site still shows the built-in starter content for {def.plural.toLowerCase()}. Items here are drafts until an administrator reviews and publishes the imported content.</p>
      )}
      <div className="adm-tabs" role="navigation" aria-label="Filter by status">
        {STATUSES.map(([k, label]) => <Link key={k} href={`${base}${qs({ status: k === "all" ? undefined : k })}`} aria-current={status === k ? "page" : undefined}>{label}</Link>)}
      </div>
      <div className="adm-toolbar">
        <form method="get" role="search" aria-label={`Search ${def.plural}`}>
          <label className="skip" htmlFor="q">Search</label>
          <input id="q" type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Search title or slug" />
          {status !== "all" && <input type="hidden" name="status" value={status} />}
          <label className="skip" htmlFor="sort">Sort</label>
          <select id="sort" name="sort" defaultValue={sort}>
            {def.orderable && <option value="order">Display order</option>}
            <option value="created">Recently added</option>
            <option value="updated">Recently edited</option>
            <option value="title">Title A to Z</option>
          </select>
          {filterFields.length > 0 && (() => { const f0 = ff ?? filterFields[0]; const opts = f0.key === "category" && catOptions.length ? catOptions : f0.options ?? []; return (
            <>
              <input type="hidden" name="f" value={f0.key} />
              <label className="skip" htmlFor="fv">{f0.label}</label>
              <select id="fv" name="v" defaultValue={ff ? sp.v ?? "__all" : "__all"} data-list-filter={f0.key}>
                <option value="__all">Any {f0.label.toLowerCase()}</option>
                {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                <option value="">No {f0.label.toLowerCase()} set</option>
              </select>
            </>); })()}
          {def.featurable && <label className="adm-check" style={{ margin: 0 }}><input type="checkbox" name="featured" value="1" defaultChecked={featuredOnly} /><span>{def.featureLabel ?? "Featured"} only</span></label>}
          {show && <input type="hidden" name="show" value={show} />}
          <button className="adm-btn" type="submit">Apply</button>
          {(sp.q || sp.sort || extra) && <Link className="adm-btn adm-btn-ghost" href={`${base}${status === "all" ? "" : `?status=${status}`}`}>Clear</Link>}
        </form>
      </div>

      {orphaned > 0 && <p className="adm-alert adm-alert-warn" role="status">{orphaned} technolog{orphaned === 1 ? "y is" : "ies are"} assigned to a category that is no longer in Site settings, so {orphaned === 1 ? "it shows" : "they show"} under the first category on the website. Open {orphaned === 1 ? "it" : "each"} and choose a category, or add the category back under Site settings, Technology categories.</p>}
      {def.type === "technology" && <p className="adm-help" style={{ margin: "0 0 12px" }}>The homepage showroom shows only the technologies marked ★ here, in the Display order of this list (use the arrows). If none is marked it shows the built-in six. Click <b>Apply order to live site</b> after changing the stars or the order.</p>}
      <div className="list-filters" data-list-queues>
        <Link className="adm-btn adm-btn-sm" aria-current={show === "issues" ? "page" : undefined} href={`${base}${qs({ show: show === "issues" ? undefined : "issues" })}`}>{show === "issues" ? "Showing records with issues" : "Records with issues"}</Link>
        {dupGroups.length > 0 && <Link className="adm-btn adm-btn-sm" aria-current={show === "dup" ? "page" : undefined} href={`${base}${qs({ show: show === "dup" ? undefined : "dup" })}`} data-dup-link>{dupGroups.length} possible duplicate title{dupGroups.length === 1 ? "" : "s"}</Link>}
        <Link className="adm-btn adm-btn-sm adm-btn-ghost" href={`/admin/health?q=`}>Content health</Link>
      </div>
      {show === "dup" && <p className="adm-alert adm-alert-info" role="status">These records share a title with another one. Review them: they may be genuine duplicates, or different projects with the same name. Nothing is merged automatically.</p>}
      {show === "issues" && <p className="adm-alert adm-alert-info" role="status">Records with a Critical or Needs attention issue in <Link href="/admin/health">Content health</Link>.{healthPartial ? " Part of the data could not be read, so this list may be incomplete." : ""}</p>}
      {!listed.complete && extra && <p className="adm-alert adm-alert-warn" role="status">The records could not all be read, so this filtered list may be incomplete.</p>}
      {def.orderable && def.path && (() => { const livePub = outline.filter((r) => r.status === "published"); return livePub.length > 1 ? (
        <details className="adm-help" style={{ margin: "0 0 12px" }} data-order-preview>
          <summary>Approximate public order ({livePub.length} published)</summary>
          <ol style={{ margin: "8px 0 0", paddingLeft: 22, columns: "2 240px" }}>{livePub.slice(0, 24).map((r) => <li key={r.id}>{r.featured ? "★ " : ""}{r.title}</li>)}</ol>
          <p style={{ marginTop: 6 }}>Display order as saved here, published records only{livePub.length > 24 ? ", first 24" : ""}. The public pages follow it after &quot;Apply order to live site&quot; or the next publish; featured records may be pulled forward on some pages.</p>
        </details>) : null; })()}
      <BulkBar type={def.type} plural={def.plural} featurable={def.featurable} featureLabel={def.featureLabel} setField={bulkField} />
      {error && <p className="adm-alert adm-alert-error" role="alert">Could not load this list. Please reload.</p>}
      {!error && rows.length === 0 ? (
        <div className="adm-empty">
          <h3>{sp.q || extra ? "No matches" : `No ${def.plural.toLowerCase()} here yet`}</h3>
          <p>{sp.q || extra ? (show === "issues" && !healthPartial ? "No record of this type has a Critical or Needs attention issue." : "Try a different search or clear the filters.") : status !== "all" ? "Nothing has this status." : `Create the first ${def.label.toLowerCase()}${canImport(def.type) ? ", or import the existing starter content" : ""}.`}</p>
          {!sp.q && fixedLeft > 0 && <p style={{ marginTop: 14 }}><Link className="adm-btn adm-btn-primary" href={`${base}/new`}>New {def.label.toLowerCase()}</Link></p>}
        </div>
      ) : (
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col" className="sel"><input type="checkbox" data-bulk-all aria-label="Select all on this page" /></th>
                <th scope="col">{def.titleLabel.replace(/ \(internal\)/, "")}</th><th scope="col">Status</th>
                {(def.listKeys ?? []).map((k) => <th key={k} scope="col">{def.fields.find((f) => f.key === k)?.label ?? k}</th>)}
                <th scope="col">Added</th><th scope="col">Edited</th><th scope="col" className="num">Order and featured</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const pending = r.status === "published" && r.published_version !== r.version;
                return (
                  <tr key={r.id}>
                    <td className="sel" data-label="Select"><input type="checkbox" data-bulk value={r.id} data-title={r.title} data-state={r.status === "archived" ? "archived" : r.status === "draft" ? "draft" : pending ? "pending" : "live"} aria-label={`Select ${r.title}`} /></td>
                    <td data-label="Title"><Link className="t" href={`${base}/${r.id}`}>{r.title}</Link>{issueCount.get(r.id) ? <> <Link className="adm-badge" data-s="failed" href={`/admin/health?q=${encodeURIComponent(r.title)}`}>{issueCount.get(r.id)} issue{issueCount.get(r.id) === 1 ? "" : "s"}</Link></> : null}{dupIds.has(r.id) ? <> <span className="adm-badge" data-s="new" title="Another record has the same title">possible duplicate</span></> : null}<span className="sub adm-mono">{def.path ? def.path(r.slug) : r.slug}</span></td>
                    <td data-label="Status"><span className="adm-badge" data-s={r.status}>{r.status}</span>{pending && <> <span className="adm-badge" data-s="pending">unpublished edits</span></>}</td>
                    {(def.listKeys ?? []).map((k) => <td key={k} data-label={k}>{String(r.draft[k] ?? "") || <span className="muted">-</span>}</td>)}
                    <td data-label="Added">{timeAgo(r.created_at)}</td>
                    <td data-label="Edited">{timeAgo(r.updated_at)}</td>
                    <td className="num" data-label="Order"><RowActions id={r.id} title={r.title} featureLabel={def.featureLabel} canDelete={staff.role === "administrator" && !def.fixedSlugs} canMove={def.orderable && sort === "order" && !sp.q && status === "all"} featurable={def.featurable} featured={r.featured} first={i === 0 && page === 1} last={i === rows.length - 1 && page === pages} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {count > 0 && (
        <div className="adm-pager">
          <span>{count} item{count === 1 ? "" : "s"} · page {page} of {pages}</span>
          <div>
            {page > 1 && <Link className="adm-btn adm-btn-sm" href={`${base}${qs({ page: page - 1 })}`}>Previous</Link>}
            {page < pages && <Link className="adm-btn adm-btn-sm" href={`${base}${qs({ page: page + 1 })}`}>Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
