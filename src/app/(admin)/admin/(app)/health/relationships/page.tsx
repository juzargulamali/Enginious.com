import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { loadHealth } from "@/lib/cms/health-load";
import { needsReview } from "@/lib/cms/health";
import { TYPE_DEFS } from "@/lib/cms/schema";
import { supabaseUser } from "@/lib/supabase/server";
import { RepairBoard, type RecordState, type TargetOption } from "@/components/admin/RepairBoard";
import { dismissedMap, type RepairDecisionRow } from "@/lib/cms/refs";
import "../../../health.css";

export const metadata: Metadata = { title: "Relationship repair" };

export default async function RelationshipRepair({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaffPage();
  const sp = await searchParams;
  const loaded = await loadHealth();
  if (!loaded) return (<><h1 className="adm-h1">Relationship repair</h1><p className="adm-alert adm-alert-warn">The CMS is not connected to its database, so links could not be checked.</p></>);
  const findings = loaded.report.findings.filter(needsReview);
  const wanted = new Set(findings.map((f) => f.targetType));
  const options: Record<string, TargetOption[]> = {};
  for (const i of loaded.snap.items) if (wanted.has(i.type) && i.status !== "archived") (options[i.type] ??= []).push({ id: i.id, slug: i.slug, title: i.title, status: i.status });
  for (const list of Object.values(options)) list.sort((a, b) => a.title.localeCompare(b.title));
  const records: Record<string, RecordState> = {};
  for (const i of loaded.snap.items) records[i.id] = { published: i.status === "published", pending: i.status === "published" && i.publishedVersion !== null && i.version > i.publishedVersion };
  // Dismissed proposals are remembered as audit rows (readable by administrators; by all staff once the Phase 2 migration is applied).
  const sbd = await supabaseUser();
  const { data: decisionRows } = sbd ? await sbd.from("cms_audit").select("id,action,detail").in("action", ["content.repair_dismiss", "content.repair_reconsider"]).order("id", { ascending: false }).limit(2000) : { data: null };
  const dismissed = Object.fromEntries(dismissedMap(((decisionRows ?? []) as RepairDecisionRow[])));
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const from = str("from") && /^\/admin\/health(?:[/?#]|$)/.test(str("from")!) ? str("from") : undefined;
  // Audit history of repairs (the audit log is readable by administrators).
  let history: { created_at: string; target: string; detail: { from_version?: number; changes?: { field: string; from: string; to: string | null }[] } | null; actor_email?: string | null }[] = [];
  if (staff.role === "administrator") {
    const sb = await supabaseUser();
    const { data } = sb ? await sb.from("cms_audit").select("*").eq("action", "content.repair_links").order("created_at", { ascending: false }).limit(15) : { data: null };
    history = (data ?? []) as typeof history;
  }
  return (
    <>
      <p className="adm-crumbs"><Link href="/admin/health">Content health</Link> / Relationship repair</p>
      <h1 className="adm-h1">Relationship repair</h1>
      <p className="adm-muted" style={{ maxWidth: "76ch" }}>{findings.length} of {loaded.report.findings.length} links need a look. A replacement is proposed only on strong evidence: the same record under a new slug, a unique enabled redirect, or version history showing one previous owner of the slug. Similar titles are shown as hints and are never applied for you. Corrections go to working copies; publishing stays a separate step.</p>
      {!Object.values(loaded.snap.complete).every(Boolean) && <p className="adm-alert adm-alert-warn" role="status">Part of the CMS data could not be read. Links that depend on it are marked &quot;Unable to verify&quot;.</p>}
      <RepairBoard findings={findings} options={options} typeLabels={Object.fromEntries(Object.entries(TYPE_DEFS).map(([k, d]) => [k, d.label]))} focus={str("focus")} records={records} dismissed={dismissed} initial={{ scope: str("scope"), type: str("type"), q: str("q"), cls: str("cls"), view: str("view") }} from={from} />
      {staff.role === "administrator" && (
        <section className="adm-card" data-repair-history style={{ marginTop: 18 }}>
          <h2 className="adm-h2">Repair history</h2>
          {history.length === 0 ? <p className="adm-muted">No link repairs have been applied yet.</p> : (
            <ul className="hl-outcomes">
              {history.map((h, n) => <li key={n}><span className="adm-muted">{new Date(h.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC</span> <strong>{h.target}</strong>: {(h.detail?.changes ?? []).map((c) => `${c.field}: ${c.from} → ${c.to ?? "removed"}`).join("; ")}{h.actor_email ? <span className="adm-muted"> by {h.actor_email}</span> : null}{h.detail?.from_version ? <span className="adm-muted"> (undo: restore draft v{h.detail.from_version} in the record&apos;s History)</span> : null}</li>)}
            </ul>
          )}
          <p className="adm-muted">The full record is in the <Link href="/admin/audit">audit log</Link>.</p>
        </section>
      )}
    </>
  );
}
