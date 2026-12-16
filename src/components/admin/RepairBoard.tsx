"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyRelationshipRepairs, type RepairOutcome, type RepairRequest } from "@/app/(admin)/admin/actions/health";
import { REF_CLASS_LABEL, type RefClass, type RefFinding } from "@/lib/cms/refs";

export interface TargetOption { id: string; slug: string; title: string; status: string }
type Decision = { action: "replace"; targetId: string; basis: "verified" | "manual" } | { action: "remove" } | { action: "keep" };
const BASIS: Record<string, string> = { identity: "same record, renamed (stable identity)", redirect: "a unique enabled redirect", history: "previous slug ownership in version history" };

export function RepairBoard({ findings, options, typeLabels, focus }: { findings: RefFinding[]; options: Record<string, TargetOption[]>; typeLabels: Record<string, string>; focus?: string }) {
  const router = useRouter();
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [cls, setCls] = useState<RefClass | "all">("all");
  const [q, setQ] = useState(() => (focus ? findings.find((f) => f.key === focus)?.source.title ?? "" : ""));
  const [reviewing, setReviewing] = useState(false);
  const [outcomes, setOutcomes] = useState<RepairOutcome[] | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const term = q.trim().toLowerCase();
  const list = useMemo(() => findings.filter((f) => (cls === "all" || f.cls === cls) && (!term || `${f.source.title} ${f.stored} ${f.fieldLabel} ${f.proposal?.target.title ?? ""}`.toLowerCase().includes(term))), [findings, cls, term]);
  const classes = useMemo(() => [...new Set(findings.map((f) => f.cls))], [findings]);
  const titleOf = (f: RefFinding, id: string) => options[f.targetType]?.find((o) => o.id === id);
  const set = (key: string, d: Decision | undefined) => setDecisions((cur) => { const next = { ...cur }; if (d) next[key] = d; else delete next[key]; return next; });
  const editable = (f: RefFinding) => f.scope !== "live";
  const changes = findings.filter((f) => { const d = decisions[f.key]; return d && d.action !== "keep" && editable(f); });
  const verifiedVisible = list.filter((f) => f.proposal && editable(f) && !decisions[f.key]);

  const apply = () => {
    const byItem = new Map<string, RepairRequest>();
    for (const f of changes) {
      const d = decisions[f.key]!;
      const req = byItem.get(f.source.id) ?? { itemId: f.source.id, expectedVersion: f.source.version, choices: [] };
      if (d.action === "replace") req.choices.push({ field: f.field, stored: f.stored, action: "replace", targetId: d.targetId });
      else if (d.action === "remove") req.choices.push({ field: f.field, stored: f.stored, action: "remove" });
      byItem.set(f.source.id, req);
    }
    setError("");
    start(async () => {
      const r = await applyRelationshipRepairs([...byItem.values()]);
      if (!r.ok) { setError(r.error); return; }
      setOutcomes(r.data!.outcomes); setReviewing(false); setDecisions({});
      router.refresh();
    });
  };

  if (reviewing) {
    const records = new Set(changes.map((f) => f.source.id)).size;
    return (
      <section className="adm-card" data-repair-review>
        <h2 className="adm-h2">Review before applying</h2>
        <p>{changes.length} link{changes.length === 1 ? "" : "s"} in {records} record{records === 1 ? "" : "s"} will change in the <strong>working copies only</strong>. Nothing is published: each record then shows &quot;unpublished edits&quot; and is published separately, when you choose. Other fields are not touched. Every change creates a new version, so History in the editor can restore the previous one.</p>
        <table className="adm-table hl-table">
          <thead><tr><th>Record</th><th>Field</th><th>Now</th><th>Will become</th><th>Evidence</th></tr></thead>
          <tbody>
            {changes.map((f) => { const d = decisions[f.key]!; const t = d.action === "replace" ? titleOf(f, d.targetId) : undefined; return (
              <tr key={f.key} data-change={d.action}>
                <td>{f.source.title} <span className="adm-muted">{typeLabels[f.source.type]}</span></td><td>{f.fieldLabel}</td><td><code>{f.stored}</code></td>
                <td>{d.action === "remove" ? <em>link removed</em> : <>{t?.title} <code>{t?.slug}</code></>}</td>
                <td>{d.action === "replace" && d.basis === "verified" ? `Verified: ${BASIS[f.proposal!.basis]}` : d.action === "replace" ? "Chosen manually" : "Removed manually"}</td>
              </tr>); })}
          </tbody>
        </table>
        {error && <p className="adm-alert adm-alert-error" role="alert">{error}</p>}
        <p className="hl-actions">
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={apply} data-apply>{busy ? "Applying..." : `Apply ${changes.length} change${changes.length === 1 ? "" : "s"} to working copies`}</button>
          <button type="button" className="adm-btn" disabled={busy} onClick={() => setReviewing(false)}>Back to the list</button>
        </p>
      </section>
    );
  }

  return (
    <div data-repair-board>
      {outcomes && (
        <section className="adm-card" data-repair-outcomes role="status">
          <h2 className="adm-h2">Result</h2>
          <ul className="hl-outcomes">
            {outcomes.map((o) => <li key={o.itemId} data-outcome={o.status}><strong>{o.status === "applied" ? "Applied" : o.status === "conflict" ? "Not applied (changed by someone else)" : o.status === "skipped" ? "Skipped" : "Failed"}</strong>: {o.type ? <Link href={`/admin/content/${o.type}/${o.itemId}?compare=1`}>{o.title}</Link> : o.title}{o.status === "applied" ? ` (${o.applied} link${o.applied === 1 ? "" : "s"}; saved as unpublished edits)` : ""}{o.message ? ` ${o.message}` : ""}</li>)}
          </ul>
          <p className="adm-muted">Open a record to compare the working copy with the live version and publish it. To undo a change, use History in the editor and restore the previous version.</p>
        </section>
      )}
      <div className="hl-filters" role="search">
        <input className="adm-input" type="search" placeholder="Search by record, link or replacement" aria-label="Search links" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="adm-input" aria-label="Classification" value={cls} onChange={(e) => setCls(e.target.value as RefClass | "all")}>
          <option value="all">All classifications ({findings.length})</option>
          {classes.map((c) => <option key={c} value={c}>{REF_CLASS_LABEL[c]} ({findings.filter((f) => f.cls === c).length})</option>)}
        </select>
        <button type="button" className="adm-btn" disabled={!verifiedVisible.length} onClick={() => setDecisions((cur) => ({ ...cur, ...Object.fromEntries(verifiedVisible.map((f) => [f.key, { action: "replace", targetId: f.proposal!.target.id, basis: "verified" } as Decision])) }))} data-accept-verified>Accept all verified replacements shown ({verifiedVisible.length})</button>
      </div>
      <div className="hl-bar" role="status">
        <span data-selected>{changes.length} change{changes.length === 1 ? "" : "s"} selected</span>
        <button type="button" className="adm-btn adm-btn-primary" disabled={!changes.length} onClick={() => { setOutcomes(null); setReviewing(true); }} data-review>Review selected changes</button>
        {Object.keys(decisions).length > 0 && <button type="button" className="adm-btn" onClick={() => setDecisions({})}>Clear selection</button>}
      </div>
      {list.length === 0 && <p className="adm-card hl-empty">{findings.length ? "No links match these filters." : "No links need review."}</p>}
      <ul className="hl-list">
        {list.map((f) => {
          const d = decisions[f.key];
          const opts = options[f.targetType] ?? [];
          return (
            <li key={f.key} className="adm-card hl-issue hl-repair" data-class={f.cls} data-key={f.key} data-decided={d?.action ?? ""}>
              <div className="hl-head">
                <span className="hl-sev" data-c={f.cls}>{REF_CLASS_LABEL[f.cls]}</span>
                <span className="hl-vis" data-v={f.visitorsAffected ? "yes" : "no"}>{f.visitorsAffected ? "Visitors affected" : "Visitors not affected"}</span>
                <span className="hl-vis">{f.scope === "both" ? "Live and working copy" : f.scope === "live" ? "Live version only" : "Working copy only"}</span>
              </div>
              <p className="hl-record"><Link href={`/admin/content/${f.source.type}/${f.source.id}#f-${f.field}`}>{f.source.title}</Link> <span className="adm-muted">{typeLabels[f.source.type]} · {f.fieldLabel}</span> <span className="adm-badge" data-s={f.source.status}>{f.source.status}</span></p>
              <p className="hl-what">Stored link: <code>{f.stored}</code>{f.boundId ? <span className="adm-muted"> (tied to a record identity)</span> : <span className="adm-muted"> (slug text only)</span>}</p>
              <dl className="hl-detail">
                <div><dt>Evidence</dt><dd><ul>{f.evidence.map((e) => <li key={e}>{e}</li>)}</ul></dd></div>
                {f.proposal && <div><dt>Proposed replacement</dt><dd data-proposal><strong>{f.proposal.target.title}</strong> <code>{f.proposal.target.slug}</code> <span className="adm-badge" data-s={f.proposal.target.status}>{f.proposal.target.status}</span><br /><span className="adm-muted">Strong evidence: {BASIS[f.proposal.basis]}.</span></dd></div>}
                {f.candidates.length > 0 && <div><dt>Possible records</dt><dd><ul>{f.candidates.map((c) => <li key={c.id}>{c.title} <code>{c.slug}</code> <span className="adm-badge" data-s={c.status}>{c.status}</span></li>)}</ul><span className="adm-muted">The evidence does not single one out. Choose manually.</span></dd></div>}
                {f.hints.length > 0 && <div><dt>Similar titles (hints only)</dt><dd><ul>{f.hints.map((h) => <li key={h.target.id}>{h.target.title} <code>{h.target.slug}</code>: <span className="adm-muted">{h.why}</span></li>)}</ul></dd></div>}
              </dl>
              {!editable(f) ? <p className="adm-muted">This link is only in the live version; the working copy no longer has it. Publishing the working copy removes it from the live site.</p> : (
                <div className="hl-decide">
                  {f.proposal && <button type="button" className="adm-btn adm-btn-sm" aria-pressed={d?.action === "replace" && d.basis === "verified"} onClick={() => set(f.key, { action: "replace", targetId: f.proposal!.target.id, basis: "verified" })} data-accept>Accept replacement</button>}
                  <label className="hl-manual">Choose manually
                    <select className="adm-input" value={d?.action === "replace" && d.basis === "manual" ? d.targetId : ""} onChange={(e) => set(f.key, e.target.value ? { action: "replace", targetId: e.target.value, basis: "manual" } : undefined)} data-manual>
                      <option value="">Select a {(typeLabels[f.targetType] ?? f.targetType).toLowerCase()}...</option>
                      {opts.map((o) => <option key={o.id} value={o.id}>{o.title} ({o.slug}){o.status !== "published" ? `, ${o.status}` : ""}</option>)}
                    </select>
                  </label>
                  <button type="button" className="adm-btn adm-btn-sm" aria-pressed={d?.action === "remove"} onClick={() => set(f.key, { action: "remove" })} data-remove>Remove this link</button>
                  <button type="button" className="adm-btn adm-btn-sm" aria-pressed={d?.action === "keep"} onClick={() => set(f.key, { action: "keep" })} data-reject>{f.proposal ? "Reject, keep as it is" : "Keep as it is"}</button>
                  {d && <span className="hl-chosen" role="status">{d.action === "replace" ? `Will become: ${titleOf(f, d.targetId)?.title ?? "selected record"}` : d.action === "remove" ? "Will be removed" : "No change"}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
