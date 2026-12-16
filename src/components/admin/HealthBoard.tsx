"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { GROUP_DESCRIPTION, GROUP_LABEL, SEVERITY_LABEL, type HealthGroup, type HealthIssue, type Severity } from "@/lib/cms/health-types";
import { issueDomId, safeHealthReturn, withFrom } from "@/lib/cms/admin-helpers";

export interface BoardGroup { group: HealthGroup; label: string; counts: Record<Severity, number>; total: number; healthy: boolean }
const SEVERITIES: Severity[] = ["critical", "attention", "unverified", "recommended"];
const PAGE = 40;

/** The repair screen, narrowed to this issue's record and told where to return to. */
function repairLink(i: HealthIssue, from: string | null): string {
  const p = new URLSearchParams();
  if (i.scope === "live" || i.scope === "draft") p.set("scope", i.scope);
  if (i.record) { p.set("type", i.record.type); p.set("q", i.record.title); }
  const key = String(i.repair?.payload?.key ?? "");
  if (key) p.set("focus", key);
  if (from) p.set("from", from);
  return `/admin/health/relationships?${p.toString()}`;
}

/**
 * The filters live in the address (group, severity, visitors, type, q, n = how many are shown), so a filtered view can be linked,
 * survives Back/Forward, and is what the editor's "Back to Content health results" link returns to. The address is updated with
 * history.replaceState (Next keeps useSearchParams in step with it), which does not re-read the whole CMS on every keystroke.
 */
export function HealthBoard({ issues, groups, typeLabels }: { issues: HealthIssue[]; groups: BoardGroup[]; typeLabels: Record<string, string> }) {
  const sp = useSearchParams();
  const [group, setGroup] = useState<HealthGroup | "all">(() => (groups.some((g) => g.group === sp.get("group")) ? (sp.get("group") as HealthGroup) : "all"));
  const [severity, setSeverity] = useState<Severity | "all">(() => (SEVERITIES.includes(sp.get("severity") as Severity) ? (sp.get("severity") as Severity) : "all"));
  const [visitors, setVisitors] = useState(() => sp.get("visitors") === "1");
  const [type, setType] = useState(() => (sp.get("type") && issues.some((i) => i.record?.type === sp.get("type")) ? (sp.get("type") as string) : "all"));
  const [q, setQ] = useState(() => sp.get("q") ?? "");
  const [shown, setShown] = useState(() => { const n = Number(sp.get("n")); return Number.isInteger(n) && n > PAGE && n <= 2000 ? n : PAGE; });
  const types = useMemo(() => [...new Set(issues.map((i) => i.record?.type).filter((t): t is NonNullable<typeof t> => !!t))].sort(), [issues]);
  const term = q.trim().toLowerCase();
  const base = useMemo(() => issues.filter((i) => (severity === "all" || i.severity === severity) && (!visitors || i.visitorsAffected === true) && (type === "all" || i.record?.type === type)
    && (!term || `${i.record?.title ?? ""} ${i.record?.slug ?? ""} ${i.what} ${i.fix} ${i.code}`.toLowerCase().includes(term))), [issues, severity, visitors, type, term]);
  const list = group === "all" ? base : base.filter((i) => i.group === group);
  const reset = () => setShown(PAGE);
  const filtered = severity !== "all" || visitors || type !== "all" || !!term;

  // This view as an address: written to the address bar, and handed to the editor and the repair screen as their way back.
  const here = useMemo(() => {
    const p = new URLSearchParams();
    if (group !== "all") p.set("group", group);
    if (severity !== "all") p.set("severity", severity);
    if (visitors) p.set("visitors", "1");
    if (type !== "all") p.set("type", type);
    if (q.trim()) p.set("q", q.trim());
    if (shown > PAGE) p.set("n", String(shown));
    const s = p.toString();
    return `/admin/health${s ? `?${s}` : ""}`;
  }, [group, severity, visitors, type, q, shown]);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; } // the address already describes the first view
    if (window.location.pathname !== "/admin/health") return;
    if (`${window.location.pathname}${window.location.search}` !== here) window.history.replaceState(null, "", `${here}${window.location.hash}`);
  }, [here]);

  // Coming back to one issue (#hi-...): make sure it is among the shown ones, then bring it into view once.
  const returned = useRef<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith("hi-")) return;
    const t = window.setTimeout(() => setTarget(id), 0);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!target || returned.current === target) return;
    const at = list.findIndex((i) => issueDomId(i.id) === target);
    if (at < 0) { returned.current = target; return; }
    if (at >= shown) { const t = window.setTimeout(() => setShown(Math.ceil((at + 1) / PAGE) * PAGE), 0); return () => window.clearTimeout(t); }
    const el = document.getElementById(target);
    if (!el) return;
    returned.current = target;
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
  }, [target, list, shown]);
  const visitorCount = base.filter((i) => i.visitorsAffected === true).length;
  const back = (i: HealthIssue) => safeHealthReturn(`${here}#${issueDomId(i.id)}`);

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

      <p className="adm-help" data-health-explain>
        Queues sort issues by topic. <b>Visitors affected</b> is a different question: it marks an issue, in any queue, that the public site shows right now. {visitorCount} of the {base.length} issue{base.length === 1 ? "" : "s"} counted above affect{visitorCount === 1 ? "s" : ""} visitors.{" "}
        {!visitors ? <button type="button" className="adm-linkbtn" data-visitors-only onClick={() => { setVisitors(true); setGroup("all"); reset(); }}>Show only those</button> : <button type="button" className="adm-linkbtn" data-visitors-only onClick={() => { setVisitors(false); reset(); }}>Show all issues again</button>}
      </p>
      {group !== "all" && <p className="adm-help" data-queue-help={group}><b>{GROUP_LABEL[group]}:</b> {GROUP_DESCRIPTION[group]}</p>}
      <p className="adm-muted" role="status" data-health-count>{list.length} issue{list.length === 1 ? "" : "s"}{filtered ? " match the filters" : ""}{group !== "all" ? ` in ${GROUP_LABEL[group]}` : ""}.</p>
      {list.length === 0 && (() => {
        const g = groups.find((x) => x.group === group);
        return <p className="adm-card hl-empty" data-health-empty>{filtered ? "No issues match these filters." : g && !g.healthy ? "No issues were found, but part of the data could not be read, so this area is not confirmed healthy." : "Healthy: nothing was found here, and all of the data was read."}</p>;
      })()}
      <ul className="hl-list">
        {list.slice(0, shown).map((i) => (
          <li key={i.id} id={issueDomId(i.id)} tabIndex={-1} className="adm-card hl-issue" data-severity={i.severity} data-code={i.code} data-group={i.group} data-visitors={i.visitorsAffected === true ? "yes" : i.visitorsAffected === false ? "no" : "unknown"} data-returned={target === issueDomId(i.id) ? "true" : undefined}>
            <div className="hl-head">
              <span className="hl-sev" data-s={i.severity}>{SEVERITY_LABEL[i.severity]}</span>
              <span className="hl-group">{GROUP_LABEL[i.group]}</span>
              {i.visitorsAffected === true && <span className="hl-vis" data-v="yes">Visitors affected</span>}
              {i.visitorsAffected === false && <span className="hl-vis" data-v="no">Not visible to visitors</span>}
              {i.visitorsAffected === null && <span className="hl-vis" data-v="unknown">Visitor impact unknown</span>}
              {i.scope !== "site" && <span className="hl-vis">{i.scope === "both" ? "Live and working copy" : i.scope === "live" ? "Live version" : "Working copy"}</span>}
            </div>
            {i.record && <p className="hl-record"><Link href={withFrom(`/admin/content/${i.record.type}/${i.record.id}`, back(i))}>{i.record.title}</Link> <span className="adm-muted">{typeLabels[i.record.type] ?? i.record.type}</span> <span className="adm-badge" data-s={i.record.status}>{i.record.status}</span></p>}
            <p className="hl-what">{i.what}</p>
            <dl className="hl-detail">
              <div><dt>Why it matters</dt><dd>{i.why}</dd></div>
              <div><dt>Recommended correction</dt><dd>{i.fix}</dd></div>
            </dl>
            <p className="hl-actions">
              <Link className="adm-btn adm-btn-sm" data-open-editor href={i.record && i.href.startsWith("/admin/content/") ? withFrom(i.href, back(i)) : i.href}>{i.record ? "Open in editor" : "Open"}</Link>
              {i.repair?.kind === "relationship" && <Link className="adm-btn adm-btn-sm adm-btn-primary" data-open-repair href={repairLink(i, back(i))}>{i.repair.label}</Link>}
            </p>
          </li>
        ))}
      </ul>
      {list.length > shown && <p><button type="button" className="adm-btn" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more ({list.length - shown} remaining)</button></p>}
    </div>
  );
}
