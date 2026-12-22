import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { countsByType, recentEdits } from "@/lib/cms/items";
import { loadHealth } from "@/lib/cms/health-load";
import { GROUP_DESCRIPTION, SEVERITY_LABEL } from "@/lib/cms/health-types";
import "../health.css";
import { CONTENT_TYPES, TYPE_DEFS } from "@/lib/cms/schema";
import { supabaseConfigured, supabaseAdmin, supabaseUser } from "@/lib/supabase/server";
import { indexingAllowed } from "@/lib/seo/indexing";
import { notificationStatus } from "@/lib/notify";
import { timeAgo } from "@/lib/cms/format";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const staff = await requireStaffPage();
  const sp = await searchParams;
  const sb = await supabaseUser();
  const [counts, recent, health] = await Promise.all([countsByType(), recentEdits(8), loadHealth()]);
  const sum = (k: "draft" | "published" | "pending") => Object.values(counts).reduce((a, c) => a + c[k], 0);

  let enq = { new: 0, in_progress: 0, failedNotify: 0 };
  let enqError = false;
  if (sb) {
    const [n, p, f] = await Promise.all([
      sb.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
      sb.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
      sb.from("enquiries").select("id", { count: "exact", head: true }).eq("notification_status", "failed"),
    ]);
    enq = { new: n.count ?? 0, in_progress: p.count ?? 0, failedNotify: f.count ?? 0 };
    enqError = !!(n.error || p.error || f.error);
  }
  const notify = notificationStatus();
  const total = Object.keys(counts).length;

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Dashboard</h1>
          <p>Signed in as {staff.email} ({staff.role === "administrator" ? "administrator" : "editor"}).</p>
        </div>
        <div className="adm-actions">
          <Link className="adm-btn adm-btn-primary" href="/admin/enquiries">Open inbox</Link>
        </div>
      </div>

      {sp.denied && <p className="adm-alert adm-alert-warn" role="alert">That area is for administrators only.</p>}
      {!supabaseConfigured() && <p className="adm-alert adm-alert-error">The CMS is not connected to Supabase (missing environment variables).</p>}
      {supabaseConfigured() && !supabaseAdmin() && <p className="adm-alert adm-alert-warn">SUPABASE_SERVICE_ROLE_KEY is not set: enquiry storage, invitations and attachments are unavailable until it is.</p>}

      <div className="adm-grid" style={{ marginBottom: 20 }}>
        <Link className="adm-stat" href="/admin/enquiries?status=new" data-enquiry-stat={enqError ? "error" : "ok"}><b>{enqError ? "?" : enq.new}</b><span>New enquiries</span><small>{enqError ? "Could not be loaded. This is not zero. Open the inbox to check." : `${enq.in_progress} in progress`}</small></Link>
        <div className="adm-stat"><b>{sum("published")}</b><span>Published items</span><small>live on the public site</small></div>
        <div className="adm-stat"><b>{sum("draft")}</b><span>Drafts</span><small>not public</small></div>
        <div className="adm-stat"><b>{sum("pending")}</b><span>Published with unpublished edits</span><small>live version unchanged</small></div>
      </div>

      <div className="adm-grid-2">
        <section className="adm-card" aria-labelledby="health-h" data-dashboard-health>
          <h2 id="health-h">Content health</h2>
          {!health ? <p className="adm-alert adm-alert-warn" style={{ marginTop: 8 }}>The CMS data could not be read, so nothing was checked.</p> : (
            <>
              <div className="hl-tiles" style={{ margin: "12px 0" }}>
                {(["critical", "attention", "recommended", "unverified"] as const).map((sv) => <Link key={sv} className="hl-tile" data-s={sv} href={`/admin/health?severity=${sv}`}><strong>{health.report.totals[sv]}</strong><span>{SEVERITY_LABEL[sv]}</span></Link>)}
                <Link className="hl-tile" data-s="visitors" data-visitors-total href="/admin/health?visitors=1"><strong>{health.report.totals.visitors}</strong><span>Affecting visitors now</span></Link>
              </div>
              <p className="adm-help" data-dashboard-health-explain style={{ margin: "0 0 10px" }}>{health.report.totals.all} issue{health.report.totals.all === 1 ? "" : "s"} in total. <b>Affecting visitors now</b> counts the issues, in any of the queues below, that the public site shows at this moment; <Link href="/admin/health?visitors=1">open that list</Link>. The queues below are topics, so their counts do not add up to it.</p>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 6 }}>
                {health.report.groups.map((g) => (
                  <li key={g.group} data-missing data-group={g.group}><Link href={`/admin/health?group=${g.group}`} style={{ textDecoration: "none" }} title={GROUP_DESCRIPTION[g.group]}><b>{g.label}</b> <span className="adm-help">{g.total === 0 ? (g.healthy ? "Healthy" : "Unable to verify") : `${g.total} issue${g.total === 1 ? "" : "s"}${g.counts.critical ? `, ${g.counts.critical} critical` : ""}${g.counts.attention ? `, ${g.counts.attention} need attention` : ""}`}{(() => { const v = health.report.issues.filter((i) => i.group === g.group && i.visitorsAffected === true).length; return v ? `, ${v} affecting visitors` : ""; })()}</span></Link></li>
                ))}
              </ul>
              <p style={{ marginTop: 12 }}><Link className="adm-btn adm-btn-primary" href="/admin/health">Open Content health</Link> <Link className="adm-btn" href="/admin/health/relationships">Relationship repair</Link></p>
            </>
          )}
        </section>

        <section className="adm-card" aria-labelledby="recent-h">
          <h2 id="recent-h">Recent edits</h2>
          {recent.length === 0 ? <p className="adm-hint" style={{ marginTop: 8 }}>No content yet. Start with Projects, then use Import to bring in the existing approved content.</p> : (
            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "grid", gap: 10 }}>
              {recent.map((r) => (
                <li key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <Link href={`/admin/content/${r.type}/${r.id}`} style={{ textDecoration: "none" }}><b>{r.title}</b><span className="adm-help" style={{ display: "block" }}>{TYPE_DEFS[r.type].label}</span></Link>
                  <span style={{ textAlign: "right" }}><span className="adm-badge" data-s={r.status}>{r.status}</span><span className="adm-help" style={{ display: "block" }}>{timeAgo(r.updated_at)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="adm-card" style={{ marginTop: 16 }} aria-labelledby="types-h">
        <h2 id="types-h">Content by type</h2>
        <div className="adm-tablewrap" style={{ marginTop: 12 }}>
          <table className="adm-table">
            <thead><tr><th>Type</th><th className="num">Published</th><th className="num">Draft</th><th className="num">Unpublished edits</th><th className="num">Archived</th></tr></thead>
            <tbody>
              {CONTENT_TYPES.map((t) => {
                const c = counts[t] ?? { total: 0, draft: 0, published: 0, pending: 0, archived: 0 };
                return (
                  <tr key={t}>
                    <td data-label="Type"><Link className="t" href={`/admin/content/${t}`}>{TYPE_DEFS[t].plural}</Link>{!!(c.draft || c.pending) && <div><Link prefetch={false} href={`/admin/content/${t}?show=blocked`}>Check publishing blockers</Link></div>}</td>
                    <td className="num" data-label="Published">{c.published}</td><td className="num" data-label="Draft"><Link href={`/admin/content/${t}?status=draft`}>{c.draft}</Link></td>
                    <td className="num" data-label="Unpublished edits"><Link href={`/admin/content/${t}?status=pending`}>{c.pending}</Link></td><td className="num" data-label="Archived">{c.archived}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {total === 0 && <p className="adm-hint" style={{ marginTop: 10 }}>Nothing is under CMS control yet, so the public site shows its built-in starter content. Open any type and use Import to bring it across.</p>}
      </section>

      <section className="adm-card" style={{ marginTop: 16 }} aria-labelledby="sys-h">
        <h2 id="sys-h">System status</h2>
        <dl className="adm-kv" style={{ marginTop: 10 }}>
          <dt>Search indexing</dt><dd>{indexingAllowed() ? "Enabled for this deployment" : "Disabled (noindex)"}</dd>
          <dt>Enquiry notifications</dt><dd>{notify.label}{enq.failedNotify ? ` · ${enq.failedNotify} failed` : ""}</dd>
          <dt>Database</dt><dd>{supabaseConfigured() ? "Connected" : "Not connected"}</dd>
        </dl>
      </section>
    </>
  );
}
