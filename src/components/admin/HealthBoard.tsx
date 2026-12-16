"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { GROUP_LABEL, SEVERITY_LABEL, type HealthGroup, type HealthIssue, type Severity } from "@/lib/cms/health-types";

export interface BoardGroup { group: HealthGroup; label: string; counts: Record<Severity, number>; total: number; healthy: boolean }
const SEVERITIES: Severity[] = ["critical", "attention", "unverified", "recommended"];
const PAGE = 40;

export function HealthBoard({ issues, groups, typeLabels, initial }: { issues: HealthIssue[]; groups: BoardGroup[]; typeLabels: Record<string, string>; initial: { group?: string; severity?: string; visitors?: boolean; q?: string } }) {
  const [group, setGroup] = useState<HealthGroup | "all">(groups.some((g) => g.group === initial.group) ? (initial.group as HealthGroup) : "all");
  const [severity, setSeverity] = useState<Severity | "all">(SEVERITIES.includes(initial.severity as Severity) ? (initial.severity as Severity) : "all");
  const [visitors, setVisitors] = useState(!!initial.visitors);
  const [type, setType] = useState("all");
  const [q, setQ] = useState(initial.q ?? "");
  const [shown, setShown] = useState(PAGE);
  const types = useMemo(() => [...new Set(issues.map((i) => i.record?.type).filter((t): t is NonNullable<typeof t> => !!t))].sort(), [issues]);
  const term = q.trim().toLowerCase();
  const base = useMemo(() => issues.filter((i) => (severity === "all" || i.severity === severity) && (!visitors || i.visitorsAffected === true) && (type === "all" || i.record?.type === type)
    && (!term || `${i.record?.title ?? ""} ${i.record?.slug ?? ""} ${i.what} ${i.fix} ${i.code}`.toLowerCase().includes(term))), [issues, severity, visitors, type, term]);
  const list = group === "all" ? base : base.filter((i) => i.group === group);
  const reset = () => setShown(PAGE);
  const filtered = severity !== "all" || visitors || type !== "all" || !!term;

  return (
    <div data-health-board>
      <div className="hl-filters" role="search">
        <input className="adm-input" type="search" placeholder="Search records and issues" aria-label="Search issues" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} />
        <select className="adm-input" aria-label="Severity" value={severity} onChange={(e) => { setSeverity(e.target.value as Severity | "all"); reset(); }}>
          <option value="all">All severities</option>
          {SEVERITIES.map((s) => <option key={s} value={s}>{SEVERITY_LABEL[s]}</option>)}
        </select>
        <select className="adm-input" aria-label="Content type" value={type} onChange={(e) => { setType(e.target.value); reset(); }}>
          <option value="all">All content types</option>
          {types.map((t) => <option key={t} value={t}>{typeLabels[t] ?? t}</option>)}
        </select>
        <label className="hl-check"><input type="checkbox" checked={visitors} onChange={(e) => { setVisitors(e.target.checked); reset(); }} /> Visitors affected only</label>
      </div>

      <div className="hl-queues" role="tablist" aria-label="Review queues">
        <button type="button" role="tab" aria-selected={group === "all"} onClick={() => { setGroup("all"); reset(); }}>All <span>{base.length}</span></button>
        {groups.map((g) => {
          const n = base.filter((i) => i.group === g.group).length;
          return <button key={g.group} type="button" role="tab" aria-selected={group === g.group} data-queue={g.group} onClick={() => { setGroup(g.group); reset(); }}>{g.label} <span>{n}</span></button>;
        })}
      </div>

      <p className="adm-muted" role="status" data-health-count>{list.length} issue{list.length === 1 ? "" : "s"}{filtered ? " match the filters" : ""}{group !== "all" ? ` in ${GROUP_LABEL[group]}` : ""}.</p>
      {list.length === 0 && (() => {
        const g = groups.find((x) => x.group === group);
        return <p className="adm-card hl-empty" data-health-empty>{filtered ? "No issues match these filters." : g && !g.healthy ? "No issues were found, but part of the data could not be read, so this area is not confirmed healthy." : "Healthy: nothing was found here, and all of the data was read."}</p>;
      })()}
      <ul className="hl-list">
        {list.slice(0, shown).map((i) => (
          <li key={i.id} className="adm-card hl-issue" data-severity={i.severity} data-code={i.code}>
            <div className="hl-head">
              <span className="hl-sev" data-s={i.severity}>{SEVERITY_LABEL[i.severity]}</span>
              <span className="hl-group">{GROUP_LABEL[i.group]}</span>
              {i.visitorsAffected === true && <span className="hl-vis" data-v="yes">Visitors affected</span>}
              {i.visitorsAffected === false && <span className="hl-vis" data-v="no">Not visible to visitors</span>}
              {i.visitorsAffected === null && <span className="hl-vis" data-v="unknown">Visitor impact unknown</span>}
              {i.scope !== "site" && <span className="hl-vis">{i.scope === "both" ? "Live and working copy" : i.scope === "live" ? "Live version" : "Working copy"}</span>}
            </div>
            {i.record && <p className="hl-record"><Link href={`/admin/content/${i.record.type}/${i.record.id}`}>{i.record.title}</Link> <span className="adm-muted">{typeLabels[i.record.type] ?? i.record.type}</span> <span className="adm-badge" data-s={i.record.status}>{i.record.status}</span></p>}
            <p className="hl-what">{i.what}</p>
            <dl className="hl-detail">
              <div><dt>Why it matters</dt><dd>{i.why}</dd></div>
              <div><dt>Recommended correction</dt><dd>{i.fix}</dd></div>
            </dl>
            <p className="hl-actions">
              <Link className="adm-btn adm-btn-sm" href={i.href}>{i.record ? "Open in editor" : "Open"}</Link>
              {i.repair?.kind === "relationship" && <Link className="adm-btn adm-btn-sm adm-btn-primary" href={`/admin/health/relationships?focus=${encodeURIComponent(String(i.repair.payload?.key ?? ""))}`}>{i.repair.label}</Link>}
            </p>
          </li>
        ))}
      </ul>
      {list.length > shown && <p><button type="button" className="adm-btn" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more ({list.length - shown} remaining)</button></p>}
    </div>
  );
}
