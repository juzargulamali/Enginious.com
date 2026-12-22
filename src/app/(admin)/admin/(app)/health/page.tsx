import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { loadHealth } from "@/lib/cms/health-load";
import { TYPE_DEFS } from "@/lib/cms/schema";
import { Suspense } from "react";
import { SEVERITY_LABEL } from "@/lib/cms/health-types";
import { REF_CLASS_LABEL } from "@/lib/cms/refs";
import { needsReview, triage } from "@/lib/cms/health";
import { HealthBoard } from "@/components/admin/HealthBoard";
import { BindIdsButton } from "@/components/admin/BindIdsButton";
import "../../health.css";

export const metadata: Metadata = { title: "Content health" };

export default async function HealthPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaffPage();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const loaded = await loadHealth();
  if (!loaded) return (<><h1 className="adm-h1">Content health</h1><p className="adm-alert adm-alert-warn">The CMS is not connected to its database, so nothing could be checked. Nothing is reported as healthy.</p></>);
  const { report, snap } = loaded;
  const t = report.totals;
  const review = report.findings.filter(needsReview).length;
  const tr = triage(report);
  return (
    <>
      <h1 className="adm-h1">Content health</h1>
      <p className="adm-help">For draft permissions and required fields, use <Link href="/admin">Check publishing blockers on the dashboard</Link>. Recommendations are separate.</p>
      <p className="adm-muted" style={{ maxWidth: "72ch" }}>Every check is computed from the current CMS data each time this page opens: {snap.items.length} records, {snap.media.length} media files, {snap.redirects.length} redirects. There is no overall score. An area is called healthy only when all of its data was read and nothing was found.</p>

      <section className="adm-card" data-health-triage aria-labelledby="tri-h">
        <h2 className="adm-h2" id="tri-h">Where to start</h2>
        <p className="adm-help" style={{ maxWidth: "72ch" }}>Four separate queues, so a long list of optional improvements never hides what blocks publishing. Every issue is in exactly one queue. A missing optional improvement never stops a valid record from being published.</p>
        <ol className="hl-tiles" style={{ listStyle: "none", padding: 0 }}>
          <li><Link className="hl-tile" data-s="critical" data-triage="visitors" href="/admin/health?visitors=1"><strong>{tr.visitors}</strong><span>Affecting visitors now</span></Link></li>
          <li><Link className="hl-tile" data-s="attention" data-triage="blockers" href="/admin/health?group=draft&q=draft.blocked"><strong>{tr.blockers.total}</strong><span>Drafts that cannot be published yet</span></Link></li>
          <li><Link className="hl-tile" data-s="unverified" data-triage="review" href="/admin/health?group=draft"><strong>{tr.review}</strong><span>Saved edits or imports to review</span></Link></li>
          <li><Link className="hl-tile" data-s="recommended" data-triage="optional" href="/admin/health?severity=recommended"><strong>{tr.optional.total}</strong><span>Optional improvements ({tr.optional.search} about search)</span></Link></li>
        </ol>
        {tr.blockers.byType.length > 0 && <p data-triage-sections>Drafts that cannot be published yet, by section: {tr.blockers.byType.map((b, k) => <span key={b.type}>{k > 0 && ", "}<Link href={`/admin/content/${b.type}?show=blocked`}>{TYPE_DEFS[b.type].label} ({b.count})</Link></span>)}</p>}
        {tr.unverified > 0 && <p className="adm-help" data-triage-unverified>{tr.unverified} check{tr.unverified === 1 ? "" : "s"} could not be completed and {tr.unverified === 1 ? "is" : "are"} not counted above.</p>}
        <h3 className="adm-h3">Links to records that are not published ({tr.unpublishedTargets.length})</h3>
        {tr.unpublishedTargets.length ? <>
          <ul data-triage-targets>{tr.unpublishedTargets.map((t) => <li key={t.id}><Link href={`/admin/content/${t.type}/${t.id}`}>{t.title}</Link> ({TYPE_DEFS[t.type].label.toLowerCase()}, linked from {t.usedBy} place{t.usedBy === 1 ? "" : "s"})</li>)}</ul>
          <p className="adm-help">Nothing is published for you. Open each record, decide whether it should be public, and publish it yourself, or change the link. Visitors currently see nothing for these links.</p>
        </> : <p className="adm-help" data-triage-no-targets>No link points at an unpublished record.</p>}
      </section>

      <div className="hl-tiles" data-health-totals>
        {(["critical", "attention", "recommended", "unverified"] as const).map((s) => (
          <Link key={s} className="hl-tile" data-s={s} href={`/admin/health?severity=${s}`}><strong>{t[s]}</strong><span>{SEVERITY_LABEL[s]}</span></Link>
        ))}
        <Link className="hl-tile" data-s="visitors" href="/admin/health?visitors=1" data-visitors-total><strong>{t.visitors}</strong><span>Affecting visitors now</span></Link>
      </div>
      <p className="adm-help" style={{ maxWidth: "72ch" }} data-health-totals-explain>The first four numbers split all {t.all} issues by severity. <b>Affecting visitors now</b> counts, across every queue below, the issues the public site shows at this moment (for example a live link to a missing record, or a live page without a cover); the rest concern working copies or missing optional content. Each number opens exactly that list. The queues are topics, so a queue&apos;s count is not the number of issues affecting visitors.</p>

      <section className="adm-card" data-health-links>
        <h2 className="adm-h2">Relationships</h2>
        <p className="adm-muted">{report.findings.length} links between records were checked.</p>
        <ul className="hl-classes">
          {Object.entries(REF_CLASS_LABEL).map(([k, label]) => <li key={k} data-class={k}><strong>{report.linkCounts[k] ?? 0}</strong> {label}</li>)}
        </ul>
        <p className="hl-actions">
          <Link className="adm-btn adm-btn-primary" href="/admin/health/relationships">Review and repair links{review ? ` (${review})` : ""}</Link>
          {staff.role === "administrator" && report.unbound > 0 && <BindIdsButton count={report.unbound} />}
        </p>
        {report.unbound > 0 && <p className="adm-muted">{report.unbound} valid link{report.unbound === 1 ? " is" : "s are"} still stored by slug only. They work, and each is tied to its record&apos;s stable identity the next time that record is saved.</p>}
      </section>

      {/* The key follows the address the server rendered, so a tile above (a new address) resets the filters; typing in the board does not. */}
      <Suspense fallback={null}>
        <HealthBoard key={["group", "severity", "visitors", "type", "q"].map((k) => one(k) ?? "").join("|")} issues={report.issues} groups={report.groups} typeLabels={Object.fromEntries(Object.entries(TYPE_DEFS).map(([k, d]) => [k, d.label]))} />
      </Suspense>
    </>
  );
}
