import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { loadHealth } from "@/lib/cms/health-load";
import { TYPE_DEFS } from "@/lib/cms/schema";
import { Suspense } from "react";
import { SEVERITY_LABEL } from "@/lib/cms/health-types";
import { REF_CLASS_LABEL } from "@/lib/cms/refs";
import { needsReview } from "@/lib/cms/health";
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
  return (
    <>
      <h1 className="adm-h1">Content health</h1>
      <p className="adm-help">For draft permissions and required fields, use <Link href="/admin">Check publishing blockers on the dashboard</Link>. Recommendations are separate.</p>
      <p className="adm-muted" style={{ maxWidth: "72ch" }}>Every check is computed from the current CMS data each time this page opens: {snap.items.length} records, {snap.media.length} media files, {snap.redirects.length} redirects. There is no overall score. An area is called healthy only when all of its data was read and nothing was found.</p>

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
