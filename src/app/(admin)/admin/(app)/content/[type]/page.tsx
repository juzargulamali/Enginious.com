import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffPage } from "@/lib/cms/auth";
import { listItems, listItemsFiltered, typeOutline, type Status } from "@/lib/cms/items";
import { duplicateGroups } from "@/lib/listing";
import { loadHealth } from "@/lib/cms/health-load";
import { BulkBar } from "@/components/admin/BulkBar";
import { BULK_MAX } from "@/lib/cms/bulk";
import "../../../health.css";
import { typeDef } from "@/lib/cms/schema";
import { timeAgo } from "@/lib/cms/format";
import { RowActions } from "@/components/admin/RowActions";
import { ListTools } from "@/components/admin/ListTools";
import { reviewReasons } from "@/lib/cms/reasons";
import { classify, countStates, type RecordReadiness } from "@/lib/cms/readiness";
import { canImport } from "@/lib/content/seed";
import { supabaseUser } from "@/lib/supabase/server";
import { resolveTechCategories, resolveTechTags, techCategoryCounts, type TechCategoryCounts, type TechCategoryDef, type TechTagDef } from "@/content/technologies";
import { liveTechCategories, type PublishCheckClient } from "@/lib/cms/publish-check";
import { buildView } from "@/lib/cms/feature-visibility";
import { FeatureVisibility } from "@/components/admin/FeatureVisibility";
import { readAll } from "@/lib/cms/media-list";

export const metadata: Metadata = { title: "Content" };

const STATUSES = [["all", "All"], ["published", "Published"], ["draft", "Drafts"], ["pending", "Unpublished edits"], ["archived", "Archived"]] as const;

export default async function ContentList({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<{ q?: string; status?: string; page?: string; sort?: string; show?: string; featured?: string; f?: string; v?: string; lc?: string; activated?: string; tag?: string }> }) {
  const staff = await requireStaffPage();
  const { type } = await params;
  const def = typeDef(type);
  if (!def) notFound();
  const sp = await searchParams;
  const status = (STATUSES.some(([k]) => k === sp.status) ? sp.status : "all") as Status | "all" | "pending";
  const sort = (sp.sort === "title" || sp.sort === "order" || sp.sort === "updated" || sp.sort === "created" ? sp.sort : def.orderable ? "order" : "updated") as "updated" | "created" | "title" | "order";
  const page = Math.max(1, Number(sp.page) || 1);
  // Extra filters: one field of the record (region, category, relationship), featured, possible duplicates, records with issues.
  const filterFields = def.fields.filter((f) => f.type === "select" && ["region", "category", "relationship"].includes(f.key));
  const ff = filterFields.find((f) => f.key === sp.f);
  const outline = await typeOutline(def.type);
  const dupGroups = duplicateGroups(outline);
  // "Any ..." in the filter form is not a value: it used to be sent as v=__all and matched nothing.
  const fv = ff && sp.v !== "__all" ? sp.v : undefined;
  const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");

  // Technologies: categories on the public site (published copies) and in the CMS (working copies), read in two paged requests.
  let workTags: TechTagDef[] = [];
  let cats: { live: TechCategoryDef[] | null; work: TechCategoryDef[]; counts: TechCategoryCounts; liveCat: Map<string, string>; draftOfLive: Set<string>; liveBad: Set<string>; differs: Set<string>; complete: boolean } | null = null;
  if (def.type === "technology") {
    const sb = await supabaseUser();
    if (sb) {
      const [{ data: st }, liveList, techs, pubs] = await Promise.all([
        sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle(),
        liveTechCategories(sb as unknown as PublishCheckClient),
        readAll<{ id: string; status: string; draft: Record<string, unknown> | null }>((a, b) => sb.from("content_items").select("id,status,draft").eq("type", "technology").neq("status", "archived").order("id", { ascending: true }).range(a, b)),
        readAll<{ item_id: string; data: Record<string, unknown> | null }>((a, b) => sb.from("content_published").select("item_id,data").eq("type", "technology").order("item_id", { ascending: true }).range(a, b)),
      ]);
      const work = resolveTechCategories((st?.draft as Record<string, unknown> | undefined)?.technology_categories);
      workTags = resolveTechTags((st?.draft as Record<string, unknown> | undefined)?.technology_tags);
      const live = liveList.ok ? liveList.value : null;
      const liveKeys = (live ?? work).map((c) => c.key), workKeys = work.map((c) => c.key);
      const pubById = new Map(pubs.rows.map((r) => [r.item_id, r.data ?? {}]));
      const liveCat = new Map<string, string>(), draftOfLive = new Set<string>(), liveBad = new Set<string>(), differs = new Set<string>();
      const flat = techs.rows.map((t) => {
        const d = str(t.draft?.category), pub = t.status === "published" ? pubById.get(t.id) : undefined;
        if (pub) {
          const l = str(pub.category);
          liveCat.set(t.id, l);
          if (l !== d) differs.add(t.id);
          if (!l || !liveKeys.includes(l)) liveBad.add(t.id);
          else if (!d || (!liveKeys.includes(d) && !workKeys.includes(d))) draftOfLive.add(t.id);
        }
        return { draftCategory: d, liveCategory: pub ? str(pub.category) : null };
      });
      cats = { live, work, counts: techCategoryCounts(live ?? work, work, flat), liveCat, draftOfLive, liveBad, differs, complete: techs.complete && pubs.complete };
    }
  }
  const catShow = cats && (sp.show === "catdraft" || sp.show === "catlive" || sp.show === "catdiff") ? sp.show : undefined;
  const show = sp.show === "ready" || sp.show === "blocked" || sp.show === "awaiting" || sp.show === "unknown" || sp.show === "dup" || sp.show === "issues" ? sp.show : catShow;
  // Live category filter (published copies): lc=<key>, or lc= for "live with no category".
  const lc = cats && sp.lc !== undefined ? sp.lc : undefined;
  // Keep page selection within the server batch limit.
  const pageSize = def.type === "technology" && (fv === "" || !!catShow || lc !== undefined) ? 50 : 20;
  let ids: Set<string> | undefined, healthPartial = false;
  const issueCount = new Map<string, number>();
  const blockers = new Map<string, string[]>();
  const readiness = new Map<string, RecordReadiness>();
  let incomplete = false;
  // Publication readiness (field and link checks, the same code as first activation). Counted for the whole type, not for the current page.
  const needsCheck = outline.filter((r) => r.status !== "archived" && !(r.status === "published" && r.version === r.published_version)).length;
  const READY_LIMIT = 400;
  let sectionActive = !canImport(def.type);
  if (canImport(def.type)) { const sb0 = await supabaseUser(); const a0 = sb0 ? await sb0.from("cms_type_adoption").select("type").eq("type", def.type).limit(1) : null; sectionActive = !!a0?.data?.length; if (!a0 || a0.error) incomplete = true; }
  if (needsCheck > 0 && needsCheck <= READY_LIMIT) {
    const db = await supabaseUser();
    if (!db) incomplete = true;
    else {
      const input = await readAll<{ id: string; title: string; draft: unknown; status: string; version: number; published_version: number | null }>(
        (from, to) => db.from("content_items").select("id,title,draft,status,version,published_version").eq("type", def.type).neq("status", "archived").order("id").range(from, to));
      const todo = input.rows.filter((r) => !(r.status === "published" && r.version === r.published_version));
      const found = input.complete ? await reviewReasons(db, def, todo.map((r) => ({ id: r.id, title: r.title, draft: r.draft }))) : null;

      if (!found || !found.ok) incomplete = true;
      for (const r of input.rows) {
        const res = classify(r, found && found.ok ? found.value.get(r.id) ?? [] : null, sectionActive);
        readiness.set(r.id, res);
        if (res.state === "blocked") blockers.set(r.id, res.reasons.map((x) => x.text));
      }
    }
  }
  const readyCounts = countStates([...readiness.values()]);
  if (show === "ready" || show === "blocked" || show === "awaiting" || show === "unknown") ids = new Set([...readiness].filter(([, v]) => v.state === show).map(([k]) => k));
  if (show === "dup") ids = new Set(dupGroups.flat().map((r) => r.id));
  if (show === "issues") {
    const h = await loadHealth();
    healthPartial = !h || !Object.values(h.snap.complete).every(Boolean);
    for (const i of h?.report.issues ?? []) if (i.record?.type === def.type && (i.severity === "critical" || i.severity === "attention")) issueCount.set(i.record.id, (issueCount.get(i.record.id) ?? 0) + 1);
    ids = new Set(issueCount.keys());
  }
  if (cats && show === "catdraft") ids = cats.draftOfLive;
  if (cats && show === "catlive") ids = cats.liveBad;
  if (cats && show === "catdiff") ids = cats.differs;
  if (cats && lc !== undefined) { const m = new Set([...cats.liveCat].filter(([, k]) => k === lc).map(([id]) => id)); ids = ids ? new Set([...ids].filter((id) => m.has(id))) : m; }
  const featuredOnly = sp.featured === "1" && def.featurable;
  // Technologies carrying one tag in their working copy (from the Technology tags page).
  const tag = def.type === "technology" && sp.tag && /^[a-z0-9-]{1,40}$/.test(sp.tag) ? sp.tag : undefined;
  const extra = !!(ff && fv !== undefined) || !!ids || featuredOnly || !!tag;
  const listed = extra
    ? await listItemsFiltered({ type: def.type, status, q: sp.q, page, pageSize, sort }, { where: ff && fv !== undefined ? { [ff.key]: fv } : undefined, has: tag ? { tags: tag } : undefined, featured: featuredOnly ? true : undefined, ids })
    : { ...(await listItems({ type: def.type, status, q: sp.q, page, pageSize, sort })), complete: true };
  const { rows, count, error } = listed;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const qs = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q: sp.q, status: status === "all" ? undefined : status, sort: sp.sort, show, featured: featuredOnly ? "1" : undefined, f: fv !== undefined ? ff?.key : undefined, v: fv, lc, tag, page: undefined, ...over } as Record<string, string | number | undefined>;
    // An empty v or lc is a real filter ("no category"), so it is kept: dropping it made page 2 of that filter show every record.
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && (v !== "" || k === "v" || k === "lc")) p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  // Technologies whose category is not in the saved list (it was removed or renamed in Site settings).
  const orphaned = cats ? cats.counts.rows.filter((r) => !r.inWork).reduce((n, r) => n + r.working, 0) : 0;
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
  // Choices for a working copy come from the working copy of Site settings; one that is not published yet is marked, because it cannot go live yet.
  const catOptions: { value: string; label: string }[] = cats ? cats.work.map((c) => ({ value: c.key, label: cats.live && !cats.live.some((l) => l.key === c.key) ? `${c.label} (not published in Site settings yet)` : c.label })) : [];
  const catLabel = (k: string) => cats?.counts.rows.find((r) => r.key === k)?.label ?? k;
  const noCatView = def.type === "technology" && (fv === "" || show === "catdraft");
  const bulkKey = ({ technology: "category", project: "region", client: "relationship" } as Record<string, string>)[def.type];
  const bulkDef = bulkKey ? def.fields.find((f) => f.key === bulkKey) : undefined;
  const bulkField = bulkDef ? { key: bulkDef.key, label: bulkDef.label, options: bulkDef.key === "category" && catOptions.length ? catOptions : bulkDef.options ?? [] } : undefined;
  const fixedLeft = def.fixedSlugs ? def.fixedSlugs.length - rows.length : 1;

  let buildPanel: ReturnType<typeof buildView> | null = null;
  if (def.type === "build_stage") {
    const sbB = await supabaseUser();
    if (sbB) {
      const [{ data: sDraft }, { data: sLive }, { data: stagesLive }, { data: stagesAll }] = await Promise.all([
        sbB.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle(),
        sbB.from("content_published").select("data").eq("type", "setting").eq("slug", "site").maybeSingle(),
        sbB.from("content_published").select("data").eq("type", "build_stage"),
        sbB.from("content_items").select("status").eq("type", "build_stage").neq("status", "archived"),
      ]);
      const shown = (stagesLive ?? []).filter((r) => { const d = (r.data ?? {}) as Record<string, unknown>; return d.hidden !== true && typeof d.summary === "string" && d.summary.trim() !== ""; }).length;
      const total = stagesAll?.length ?? 0;
      buildPanel = buildView({ siteDraftOn: ((sDraft?.draft ?? {}) as Record<string, unknown>).build_enabled === true, siteLive: sLive ? { enabled: ((sLive.data ?? {}) as Record<string, unknown>).build_enabled === true } : null, stagesPublished: shown, stagesTotal: total, stagesDraftOnly: (stagesAll ?? []).filter((r) => r.status !== "published").length });
    }
  }

  return (
    <>
      <div className="adm-head">
        <div>
          <p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / {def.plural}</p>
          <h1>{def.plural}</h1>
          <p>{def.description}</p>
        </div>
        <div className="adm-actions">
          <ListTools type={def.type} orderable={!!def.orderable && outline.some(r=>r.status==="published")} canImport={canImport(def.type)} isAdmin={staff.role === "administrator"} adopted={adopted} pendingImported={pendingImported} />
          {fixedLeft > 0 && <Link className="adm-btn adm-btn-primary" href={`${base}/new`}>New {def.label.toLowerCase()}</Link>}
        </div>
      </div>

      {buildPanel && <FeatureVisibility view={buildPanel} editHref="/admin/content/setting" editLabel="Open Site settings" />}
      {adopted && /^\d{1,4}$/.test(sp.activated ?? "") && <p className="adm-alert adm-alert-info" role="status" data-activation-done>Published {sp.activated} {Number(sp.activated) === 1 ? "item" : "items"} and switched {def.plural.toLowerCase()} to the CMS. Other drafts stay private. Publish more one by one, or select several and use Publish selected.</p>}
      {canImport(def.type) && !adopted && (
        <p className="adm-alert" role="status">The live site still shows the built-in starter content for {def.plural.toLowerCase()}. An administrator must switch this section to CMS content. {def.type==="client" && "Select one or more drafts below to start with only those clients. The full review above includes every imported draft."}</p>
      )}
      <nav className="adm-tabs" aria-label="Publication readiness" data-readiness>
        {needsCheck > READY_LIMIT ? <span className="adm-hint">Readiness is not counted for lists of more than {READY_LIMIT} unpublished records. Use Content health.</span> : needsCheck === 0 ? <span className="adm-hint" data-readiness-none>Nothing is waiting to be published.</span> : <>
          {([["ready", "Ready to publish", readyCounts.ready], ["blocked", "Blocked from publishing", readyCounts.blocked], ["awaiting", "Awaiting section start", readyCounts.awaiting], ["unknown", "Could not be checked", readyCounts.unknown]] as const).map(([k, label, n]) =>
            <Link key={k} href={`${base}${qs({ show: show === k ? undefined : k, page: undefined })}`} aria-current={show === k ? "page" : undefined} data-readiness-filter={k}>{label} <b data-readiness-count={k}>{n}</b></Link>)}
        </>}
      </nav>
      {needsCheck > 0 && needsCheck <= READY_LIMIT && <p className="adm-hint" data-readiness-note>Checks the saved draft against the publish rules and links. Optional recommendations are in Content health and never block a record.{canImport(def.type) && !sectionActive ? " This section is still waiting for an administrator to start it, so records pass or fail their own checks but cannot be published yet." : ""}</p>}
      {incomplete && <p role="alert" data-readiness-incomplete>Some checks could not be completed, so those records are shown as &quot;could not be checked&quot;. Reload before relying on this list.</p>}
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
              <select id="fv" name="v" defaultValue={fv ?? "__all"} data-list-filter={f0.key}>
                <option value="__all">Any {f0.label.toLowerCase()}{cats ? " (working copy)" : ""}</option>
                {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                {fv && !opts.some((o) => o.value === fv) && <option value={fv}>{fv} (not in the list)</option>}
                <option value="">No {f0.label.toLowerCase()} set</option>
              </select>
              {lc !== undefined && <input type="hidden" name="lc" value={lc} />}
            </>); })()}
          {def.featurable && <label className="adm-check" style={{ margin: 0 }}><input type="checkbox" name="featured" value="1" defaultChecked={featuredOnly} /><span>{def.featureLabel ?? "Featured"} only</span></label>}
          {show && <input type="hidden" name="show" value={show} />}
          <button className="adm-btn" type="submit">Apply</button>
          {(sp.q || sp.sort || extra) && <Link className="adm-btn adm-btn-ghost" href={`${base}${status === "all" ? "" : `?status=${status}`}`}>Clear</Link>}
        </form>
      </div>

      {orphaned > 0 && <p className="adm-alert adm-alert-warn" role="status" data-cat-orphaned>{orphaned} technolog{orphaned === 1 ? "y has" : "ies have"} a working copy assigned to a category that is no longer in Site settings. Nothing is moved to another category for you: a technology that is live with an unknown category is listed under All only, and a working copy with one cannot be published. Open {orphaned === 1 ? "it" : "each"} and choose a current category, or add the category back under Site settings, Technology categories.</p>}
      {cats && (
        <details className="adm-card cat-summary" open data-cat-summary>
          <summary><b>Categories</b> <span className="adm-help">{cats.counts.rows.filter((r) => r.inLive).length} published, {cats.counts.none.working} working cop{cats.counts.none.working === 1 ? "y" : "ies"} with no category{cats.counts.liveInvalid ? `, ${cats.counts.liveInvalid} live category problem${cats.counts.liveInvalid === 1 ? "" : "s"}` : ""}</span></summary>
          <p className="adm-help" data-cat-explain>Each technology has two copies. <b>Live</b> is the published copy visitors see; <b>Working copy</b> is what you edit here, and it only goes live when you publish. The numbers are links to the matching records. A category is offered on the public Technologies page and the homepage showroom <b>only when at least one published technology is in it</b>, so a category with 0 live technologies is hidden from visitors. That is expected, not an error.{cats.live ? "" : " The published category list could not be read just now, so the working copy of Site settings is shown instead."}{cats.complete ? "" : " The records could not all be read, so these numbers may be incomplete."}</p>
          <div className="adm-tablewrap">
            <table className="cat-table">
              <thead><tr><th scope="col">Category</th><th scope="col" className="num">Live (published)</th><th scope="col" className="num">Working copies</th><th scope="col">On the public site</th></tr></thead>
              <tbody>
                {cats.counts.rows.map((r) => {
                  const pub = !r.inLive ? (r.inWork ? "unpublished" : "unknown") : r.published > 0 ? "shown" : "hidden-empty";
                  return (
                    <tr key={r.key} data-cat-row={r.key}>
                      <td data-label="Category"><b>{r.label}</b> <span className="sub adm-mono">{r.key}</span></td>
                      <td className="num" data-label="Live (published)"><Link href={`${base}?lc=${encodeURIComponent(r.key)}`} data-cat-live aria-label={`${r.published} live in ${r.label}`}>{r.published}</Link></td>
                      <td className="num" data-label="Working copies"><Link href={`${base}?f=category&v=${encodeURIComponent(r.key)}`} data-cat-working aria-label={`${r.working} working copies in ${r.label}`}>{r.working}</Link></td>
                      <td data-label="On the public site" data-cat-public={pub}>{pub === "shown" ? "Shown to visitors" : pub === "hidden-empty" ? "Hidden: no published technology is in it" : pub === "unpublished" ? "Not there yet: this category exists only in unpublished Site settings" : "Not a category: this key is in neither category list, so these technologies are listed under All only"}{r.inLive && !r.inWork ? " · unpublished Site settings changes would remove it" : ""}</td>
                    </tr>
                  );
                })}
                <tr data-cat-row="__none">
                  <td data-label="Category"><b>No category</b></td>
                  <td className="num" data-label="Live (published)"><Link href={`${base}?lc=`} data-cat-live aria-label={`${cats.counts.none.published} live with no category`}>{cats.counts.none.published}</Link></td>
                  <td className="num" data-label="Working copies"><Link href={`${base}?f=category&v=`} data-cat-working aria-label={`${cats.counts.none.working} working copies with no category`}>{cats.counts.none.working}</Link></td>
                  <td data-label="On the public site" data-cat-public="all-only">{cats.counts.none.published ? "Live ones are listed under All only" : "No live technology is without a category"}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul className="cat-notes">
            <li data-cat-note="draft-of-live"><Link href={`${base}?show=catdraft`} data-cat-link="draft-of-live">{cats.draftOfLive.size} live technolog{cats.draftOfLive.size === 1 ? "y has" : "ies have"} a correct live category but no usable category in the working copy</Link>. Visitors are not affected. Their next edit cannot be published until a category is chosen in the working copy.</li>
            <li data-cat-note="live-invalid"><Link href={`${base}?show=catlive`} data-cat-link="live-invalid">{cats.liveBad.size} live technolog{cats.liveBad.size === 1 ? "y has" : "ies have"} no category, or an unknown one, on the public site</Link>. Visitors are affected: {cats.liveBad.size === 1 ? "it is" : "these are"} listed under All only.</li>
            <li data-cat-note="differs"><Link href={`${base}?show=catdiff`} data-cat-link="differs">{cats.differs.size} live technolog{cats.differs.size === 1 ? "y has" : "ies have"} a working copy category that differs from the live one</Link> (this includes the two groups above, and changes waiting to be published).</li>
          </ul>
        </details>
      )}
      {cats && lc !== undefined && <p className="adm-alert adm-alert-info" role="status" data-cat-filter="live">Showing technologies whose <b>live</b> (published) category is {lc ? <>&quot;{catLabel(lc)}&quot;</> : "empty"}: {count} found. {lc && count === 0 ? "No published technology is in this category, so it is hidden on the public site. " : ""}The Category column shows the working copy. <Link href={`${base}${qs({ lc: undefined })}`}>Remove this filter</Link></p>}
      {cats && ff?.key === "category" && fv !== undefined && fv !== "" && <p className="adm-alert adm-alert-info" role="status" data-cat-filter="working">Showing technologies whose <b>working copy</b> category is &quot;{catLabel(fv)}&quot;: {count} found.{count === 0 ? " No working copy uses this category, so it is empty rather than broken, and it stays hidden on the public site until a technology in it is published." : ""}</p>}
      {cats && show === "catdraft" && <p className="adm-alert adm-alert-info" role="status" data-cat-filter="draft-of-live">Live technologies whose published category is fine but whose working copy has none (or one that no longer exists). Visitors are not affected.</p>}
      {cats && show === "catlive" && <p className="adm-alert adm-alert-warn" role="status" data-cat-filter="live-invalid">Technologies that are live with no category or an unknown one. Visitors find them under All only. Choose a category and publish each.</p>}
      {cats && show === "catdiff" && <p className="adm-alert adm-alert-info" role="status" data-cat-filter="differs">Live technologies whose working copy category differs from the live one.</p>}
      {noCatView && count > 0 && <p className="adm-alert adm-alert-info" role="status" data-cat-bulk-hint>To categorise several at once: tick the records that belong together (the box in the heading ticks all {rows.length} shown), choose the category under &quot;Set category&quot; in the bar that appears, and check the list of names before you confirm. Nothing is suggested or chosen for you. This changes working copies only; publishing is a separate step.</p>}
      {def.type === "technology" && <p className="adm-help" style={{ margin: "0 0 12px" }}>The homepage showroom shows only the technologies marked ★ here, in the Display order of this list (use the arrows). If none is marked it shows the built-in six. Click <b>Review live order changes</b>, then apply them, after changing the stars or the order.</p>}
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
          <p style={{ marginTop: 6 }}>Display order as saved here, published records only{livePub.length > 24 ? ", first 24" : ""}. The public pages follow it after you review and apply the live order changes or the next publish; featured records may be pulled forward on some pages.</p>
        </details>) : null; })()}
      {tag && <p className="adm-alert adm-alert-info" role="status" data-tag-filter>Showing technologies whose working copy carries the tag &quot;{workTags.find((t) => t.key === tag)?.label ?? tag}&quot;: {count} found. <Link href={base}>Show all</Link> · <Link href="/admin/tags">Technology tags</Link></p>}
      <BulkBar key={base+qs({page})+String(adopted)} adopted={adopted} isAdmin={staff.role==="administrator"} type={def.type} plural={def.plural} featurable={def.featurable} featureLabel={def.featureLabel} setField={bulkField} tags={def.type === "technology" ? workTags.filter((t) => !t.retired).map((t) => ({ value: t.key, label: t.label })) : undefined} />
      {error && <p className="adm-alert adm-alert-error" role="alert">Could not load this list. Please reload.</p>}
      {!error && rows.length === 0 ? (
        <div className="adm-empty">
          <h3>{sp.q || extra ? "No matches" : `No ${def.plural.toLowerCase()} here yet`}</h3>
          <p>{sp.q || extra ? (show === "issues" && !healthPartial ? "No record of this type has a Critical or Needs attention issue." : "Try a different search or clear the filters.") : status !== "all" ? "Nothing has this status." : `Create the first ${def.label.toLowerCase()}${canImport(def.type) ? ", or import the existing starter content" : ""}.`}</p>
          {!sp.q && fixedLeft > 0 && <p style={{ marginTop: 14 }}><Link className="adm-btn adm-btn-primary" href={`${base}/new`}>New {def.label.toLowerCase()}</Link></p>}
        </div>
      ) : (
        <div className="adm-tablewrap">
          {/* Phones: the table header is hidden, so the page-wide box is shown here instead. Exactly one of the two is visible in any layout. */}
          <div className="bulk-all-card">
            <label><input type="checkbox" data-bulk-all aria-label={`Select this page (${rows.length} rows)`} aria-describedby="bulk-all-hint" /><span aria-hidden="true">Select this page ({rows.length} rows)</span></label>
            <span id="bulk-all-hint" className="adm-help">Only the rows shown on this page. At most {BULK_MAX} at once; nothing is published until you confirm.</span>
          </div>
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col" className="sel"><input type="checkbox" data-bulk-all aria-label={`Select this page (${rows.length} rows)`} title="Selects only the rows shown on this page" /></th>
                <th scope="col">{def.titleLabel.replace(/ \(internal\)/, "")}</th><th scope="col">Status</th>
                {(def.listKeys ?? []).map((k) => <th key={k} scope="col">{def.fields.find((f) => f.key === k)?.label ?? k}{cats && k === "category" ? " (working copy)" : ""}</th>)}
                <th scope="col">Added</th><th scope="col">Edited</th><th scope="col" className="num">Order and featured</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const pending = r.status === "published" && r.published_version !== r.version;
                return (
                  <tr key={r.id+qs({page})+String(adopted)}>
                    <td className="sel" data-label="Select"><input type="checkbox" data-bulk value={r.id} data-title={r.title} data-state={r.status === "archived" ? "archived" : r.status === "draft" ? "draft" : pending ? "pending" : "live"} aria-label={`Select ${r.title}`} /></td>
                    <td data-label="Title"><Link className="t" href={base+"/"+r.id+"?"+new URLSearchParams({back:qs({page}),queue:rows.map(x=>x.id).join(","),pg:`${page}.${pages}`})}>{r.title}</Link>{blockers.get(r.id)?.map((reason,j)=><div className="adm-err" key={j}>{reason}</div>)}{issueCount.get(r.id) ? <> <Link className="adm-badge" data-s="failed" href={`/admin/health?q=${encodeURIComponent(r.title)}`}>{issueCount.get(r.id)} issue{issueCount.get(r.id) === 1 ? "" : "s"}</Link></> : null}{dupIds.has(r.id) ? <> <span className="adm-badge" data-s="new" title="Another record has the same title">possible duplicate</span></> : null}<span className="sub adm-mono">{def.path ? def.path(r.slug) : r.slug}</span></td>
                    <td data-label="Status"><span className="adm-badge" data-s={r.status}>{r.status}</span>{pending && <> <span className="adm-badge" data-s="pending">unpublished edits</span></>}</td>
                    {(def.listKeys ?? []).map((k) => {
                      if (!(cats && k === "category")) return <td key={k} data-label={k}>{String(r.draft[k] ?? "") || <span className="muted">-</span>}</td>;
                      const d = str(r.draft.category), l = cats.liveCat.get(r.id);
                      const state = l === undefined ? (d ? "draft" : "draft-none") : cats.liveBad.has(r.id) ? "live-invalid" : cats.draftOfLive.has(r.id) ? "draft-of-live" : l !== d ? "differs" : "same";
                      return (
                        <td key={k} data-label="Category" data-cat-state={state}>
                          {d ? catLabel(d) : <span className="muted">No category</span>}
                          {l !== undefined && l !== d && <span className="sub">Live: {l ? catLabel(l) : "no category"}</span>}
                          {state === "live-invalid" && <> <span className="adm-badge" data-s="failed" title="The published copy has no category, or one that is not in the published list">visitors affected</span></>}
                          {state === "draft-of-live" && <> <span className="adm-badge" data-s="pending" title="The published copy keeps its category; only the working copy needs one">visitors not affected</span></>}
                        </td>
                      );
                    })}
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
