"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyRelationshipRepairs, setRepairDismissed, type RepairOutcome, type RepairRequest } from "@/app/(admin)/admin/actions/health";
import { REF_CLASS_LABEL, findingSignature, type RefClass, type RefFinding } from "@/lib/cms/refs";

export interface TargetOption { id: string; slug: string; title: string; status: string }
type Decision = { action: "replace"; targetId: string; basis: "verified" | "manual" } | { action: "remove" } | { action: "keep" };
const BASIS: Record<string, string> = { identity: "same record, renamed (stable identity)", redirect: "a unique enabled redirect", history: "previous slug ownership in version history" };

export interface RepairInitial { scope?: string; type?: string; q?: string; cls?: string; view?: string }
export interface RecordState { published: boolean; pending: boolean }
type Scope = "all" | "live" | "draft";
interface Filters { scope: Scope; type: string; cls: RefClass | "all"; view: "open" | "dismissed"; q: string }

export function RepairBoard({ findings, options, typeLabels, focus, records, dismissed, initial = {}, from }: { findings: RefFinding[]; options: Record<string, TargetOption[]>; typeLabels: Record<string, string>; focus?: string; records: Record<string, RecordState>; dismissed: Record<string, string>; initial?: RepairInitial; from?: string }) {
  const router = useRouter();
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [cls, setCls] = useState<RefClass | "all">(() => (findings.some((f) => f.cls === initial.cls) ? (initial.cls as RefClass) : "all"));
  const [scope, setScope] = useState<Scope>(initial.scope === "live" || initial.scope === "draft" ? initial.scope : "all");
  const [type, setType] = useState(() => (initial.type && findings.some((f) => f.source.type === initial.type) ? initial.type : "all"));
  const [view, setView] = useState<"open" | "dismissed">(initial.view === "dismissed" ? "dismissed" : "open");
  const [q, setQ] = useState(() => initial.q ?? (focus ? findings.find((f) => f.key === focus)?.source.title ?? "" : ""));
  const [gone, setGone] = useState<Record<string, string>>(dismissed);
  const [reviewing, setReviewing] = useState(false);
  const [outcomes, setOutcomes] = useState<RepairOutcome[] | null>(null);
  const [error, setError] = useState("");
  const [dropped, setDropped] = useState(0);
  const [busy, start] = useTransition();
  const sigOf = useMemo(() => new Map(findings.map((f) => [f.key, findingSignature(f)])), [findings]);
  const isDismissed = (f: RefFinding) => gone[f.key] !== undefined && gone[f.key] === sigOf.get(f.key);
  /** Dismissed earlier, but the evidence is different now: back in the queue, marked. */
  const reopened = (f: RefFinding) => gone[f.key] !== undefined && gone[f.key] !== sigOf.get(f.key);
  const inScope = (f: RefFinding, sc: Scope) => sc === "all" || (sc === "live" ? f.visitorsAffected : !f.visitorsAffected);
  const open = useMemo(() => findings.filter((f) => !(gone[f.key] !== undefined && gone[f.key] === sigOf.get(f.key))), [findings, gone, sigOf]);
  /** The rows a set of filters shows. The one definition of "in this view": the list, the counts, the selection and the review all use it. */
  const rowsFor = (fl: Filters) => {
    const t = fl.q.trim().toLowerCase();
    return (fl.view === "dismissed" ? findings.filter(isDismissed) : open).filter((f) => inScope(f, fl.scope) && (fl.cls === "all" || f.cls === fl.cls) && (fl.type === "all" || f.source.type === fl.type)
      && (!t || `${f.source.title} ${f.source.slug} ${f.stored} ${f.fieldLabel} ${f.proposal?.target.title ?? ""} ${f.proposal?.target.slug ?? ""}`.toLowerCase().includes(t)));
  };
  const filters: Filters = { scope, type, cls, view, q };
  const pool = view === "dismissed" ? findings.filter(isDismissed) : open;
  const term = q.trim().toLowerCase();
  const list = rowsFor(filters);
  /**
   * Changing any filter discards the selections that the new view no longer shows, for good: going back does not bring them
   * back. A selection is therefore always something the reviewer can see, and what is reviewed and sent is exactly that.
   */
  const refilter = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    if (patch.scope !== undefined) setScope(patch.scope);
    if (patch.type !== undefined) setType(patch.type);
    if (patch.cls !== undefined) setCls(patch.cls);
    if (patch.view !== undefined) setView(patch.view);
    if (patch.q !== undefined) setQ(patch.q);
    const keep = next.view === "open" ? new Set(rowsFor(next).map((f) => f.key)) : new Set<string>();
    const lost = Object.keys(decisions).filter((k) => !keep.has(k));
    if (lost.length) { setDecisions((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => keep.has(k)))); setDropped(lost.length); }
  };
  const count = (rows: readonly RefFinding[]) => ({ links: rows.length, records: new Set(rows.map((f) => f.source.id)).size });
  const say = (c: { links: number; records: number }) => `${c.links} relationship${c.links === 1 ? "" : "s"} in ${c.records} record${c.records === 1 ? "" : "s"}`;
  const classes = useMemo(() => [...new Set(findings.map((f) => f.cls))], [findings]);
  const types = useMemo(() => [...new Set(findings.map((f) => f.source.type))], [findings]);
  const titleOf = (f: RefFinding, id: string) => options[f.targetType]?.find((o) => o.id === id);
  const set = (key: string, d: Decision | undefined) => { setDropped(0); setDecisions((cur) => { const next = { ...cur }; if (d) next[key] = d; else delete next[key]; return next; }); };
  const editable = (f: RefFinding) => f.scope !== "live";
  // Only rows on screen can be part of a review or of what is sent, whatever the selection state holds.
  const changes = view === "open" ? list.filter((f) => { const d = decisions[f.key]; return d && d.action !== "keep" && editable(f); }) : [];
  const verifiedVisible = view === "open" ? list.filter((f) => f.proposal && editable(f) && !decisions[f.key]) : [];

  // Filters live in the address, so a reload, the Back button or a link from Content health returns to the same view.
  const params = new URLSearchParams();
  if (scope !== "all") params.set("scope", scope);
  if (type !== "all") params.set("type", type);
  if (cls !== "all") params.set("cls", cls);
  if (view !== "open") params.set("view", view);
  if (term) params.set("q", q.trim());
  if (from) params.set("from", from);
  const query = params.toString();
  useEffect(() => { window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`); }, [query]);
  const here = `/admin/health/relationships${query ? `?${query}` : ""}`;

  const remember = (rows: RefFinding[], on: boolean) => {
    if (!rows.length) return;
    setError("");
    start(async () => {
      const r = await setRepairDismissed(rows.map((f) => ({ key: f.key, sig: sigOf.get(f.key) ?? "", target: `${f.source.type}/${f.source.slug}`, stored: f.stored })), on);
      if (!r.ok) { setError(r.error); return; }
      setGone((cur) => { const next = { ...cur }; for (const f of rows) { if (on) next[f.key] = sigOf.get(f.key) ?? ""; else delete next[f.key]; } return next; });
      setDecisions((cur) => { const next = { ...cur }; for (const f of rows) delete next[f.key]; return next; });
    });
  };

  const apply = () => {
    const byItem = new Map<string, RepairRequest>();
    for (const f of changes) {
      const d = decisions[f.key]!;
      const req = byItem.get(f.source.id) ?? { itemId: f.source.id, expectedVersion: f.source.version, choices: [] };
      if (d.action === "replace") req.choices.push({ field: f.field, stored: f.stored, action: "replace", targetId: d.targetId, verified: d.basis === "verified" });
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
    const groups: { key: string; title: string; note: string; rows: RefFinding[] }[] = [
      { key: "published", title: "Published records", note: "Visitors keep seeing the current live version until you publish. After applying, each record shows \"unpublished edits\" that contain only this correction.", rows: changes.filter((f) => records[f.source.id]?.published && !records[f.source.id]?.pending) },
      { key: "pending", title: "Published records that already have unpublished edits", note: "The correction is added to the existing working copy and the other edits in it are kept as they are. Publishing such a record later also publishes those other edits, so compare it with the live version first.", rows: changes.filter((f) => records[f.source.id]?.published && records[f.source.id]?.pending) },
      { key: "draft", title: "Draft-only records", note: "Not on the public site. Nothing changes for visitors.", rows: changes.filter((f) => !records[f.source.id]?.published) },
    ];
    const total = count(changes);
    return (
      <section className="adm-card" data-repair-review>
        <h2 className="adm-h2">Review before applying</h2>
        <p>{say(total)} will change in the <strong>working copies only</strong>. Nothing is published: each record is published separately, when you choose. Other fields are not touched. Accepted proposals are checked against the current evidence again at the moment of applying, and a record that someone edited in the meantime is skipped. Every change is recorded in the audit log and can be undone from the record&apos;s History.</p>
        {groups.filter((g) => g.rows.length).map((g) => (
          <div key={g.key} data-review-group={g.key}>
            <h3 className="hl-h3">{g.title}: {say(count(g.rows))}</h3>
            <p className="adm-muted">{g.note}</p>
            <table className="adm-table hl-table">
              <thead><tr><th>Record</th><th>Field</th><th>Now</th><th>Will become</th><th>Evidence</th></tr></thead>
              <tbody>
                {g.rows.map((f) => { const d = decisions[f.key]!; const t = d.action === "replace" ? titleOf(f, d.targetId) : undefined; return (
                  <tr key={f.key} data-change={d.action}>
                    <td>{f.source.title} <span className="adm-muted">{typeLabels[f.source.type]}</span></td><td>{f.fieldLabel}</td><td><code>{f.stored}</code></td>
                    <td>{d.action === "remove" ? <em>link removed</em> : <>{t?.title} <code>{t?.slug}</code></>}</td>
                    <td>{d.action === "replace" && d.basis === "verified" ? `Verified: ${BASIS[f.proposal!.basis]}` : d.action === "replace" ? "Chosen manually" : "Removed manually"}</td>
                  </tr>); })}
              </tbody>
            </table>
          </div>
        ))}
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
      {from && <p><Link href={from} data-back-health>Back to Content health results</Link></p>}
      {outcomes && (
        <section className="adm-card" data-repair-outcomes role="status">
          <h2 className="adm-h2">Result</h2>
          <ul className="hl-outcomes">
            {outcomes.map((o) => <li key={o.itemId} data-outcome={o.status}><strong>{o.status === "applied" ? "Applied" : o.status === "conflict" ? "Not applied (changed by someone else)" : o.status === "skipped" ? "Skipped" : "Failed"}</strong>: {o.type ? <Link href={`/admin/content/${o.type}/${o.itemId}?compare=1`}>{o.title}</Link> : o.title}{o.status === "applied" ? ` (${o.applied} link${o.applied === 1 ? "" : "s"}; saved to the working copy${o.previousVersion ? `; to undo, restore draft v${o.previousVersion} from History` : ""})` : ""}{o.message ? ` ${o.message}` : ""}</li>)}
          </ul>
          <p className="adm-muted">Open a record to compare the working copy with the live version and publish it. To undo a correction, open the record, find History and restore the draft version named above; that puts the previous links back as the working copy and publishes nothing.</p>
        </section>
      )}
      <div className="hl-tabs" role="group" aria-label="Which relationships to show" data-repair-scope>
        {([["all", "All"], ["live", "Affecting visitors"], ["draft", "Working copies only"]] as const).map(([k, label]) => { const c = count(rowsFor({ ...filters, scope: k })); return (
          <button key={k} type="button" className="adm-btn adm-btn-sm" aria-pressed={scope === k} onClick={() => refilter({ scope: k })} data-scope={k}>{label} <span className="adm-muted" data-scope-count>{c.links} in {c.records} record{c.records === 1 ? "" : "s"}</span></button>); })}
      </div>
      <div className="hl-filters" role="search">
        <input className="adm-input" type="search" placeholder="Search by record, old slug or replacement" aria-label="Search links" value={q} onChange={(e) => refilter({ q: e.target.value })} />
        <select className="adm-input" aria-label="Content type" value={type} onChange={(e) => refilter({ type: e.target.value })} data-repair-type>
          <option value="all">All content types</option>
          {types.map((t) => <option key={t} value={t}>{typeLabels[t] ?? t} ({pool.filter((f) => f.source.type === t).length})</option>)}
        </select>
        <select className="adm-input" aria-label="Classification" value={cls} onChange={(e) => refilter({ cls: e.target.value as RefClass | "all" })}>
          <option value="all">All classifications ({pool.length})</option>
          {classes.map((c) => <option key={c} value={c}>{REF_CLASS_LABEL[c]} ({pool.filter((f) => f.cls === c).length})</option>)}
        </select>
        <button type="button" className="adm-btn adm-btn-sm" aria-pressed={view === "dismissed"} onClick={() => refilter({ view: view === "dismissed" ? "open" : "dismissed" })} data-view-dismissed>{view === "dismissed" ? "Back to the open queue" : `Dismissed (${findings.filter(isDismissed).length})`}</button>
      </div>
      <p className="adm-muted" role="status" data-repair-count>{view === "dismissed" ? "Dismissed: " : "Showing "}{say(count(list))}{scope === "live" ? ", affecting visitors now" : scope === "draft" ? ", in working copies only (visitors not affected)" : ""}.</p>
      {error && <p className="adm-alert adm-alert-error" role="alert">{error}</p>}
      {view === "open" && <p className="hl-actions">
        <button type="button" className="adm-btn" disabled={!verifiedVisible.length} onClick={() => { setDropped(0); setDecisions((cur) => ({ ...cur, ...Object.fromEntries(verifiedVisible.map((f) => [f.key, { action: "replace", targetId: f.proposal!.target.id, basis: "verified" } as Decision])) })); }} data-accept-verified>Accept the {verifiedVisible.length} verified replacement{verifiedVisible.length === 1 ? "" : "s"} in this view</button>
        <span className="adm-muted">Only what the filters above show is selected. Nothing is applied until you review it.</span>
      </p>}
      <div className="hl-bar" role="status">
        <span data-selected>{changes.length} change{changes.length === 1 ? "" : "s"} selected</span>
        <button type="button" className="adm-btn adm-btn-primary" disabled={!changes.length} onClick={() => { setOutcomes(null); setReviewing(true); }} data-review>Review selected changes</button>
        {Object.keys(decisions).length > 0 && <button type="button" className="adm-btn" onClick={() => { setDecisions({}); setDropped(0); }}>Clear selection</button>}
      </div>
      {dropped > 0 && <p className="adm-alert adm-alert-warn" role="status" data-selection-dropped>{dropped} selected change{dropped === 1 ? " was" : "s were"} cleared because {dropped === 1 ? "it is" : "they are"} not shown in this view. Select {dropped === 1 ? "it" : "them"} again there if you still want {dropped === 1 ? "it" : "them"}.</p>}
      {list.length === 0 && <p className="adm-card hl-empty">{view === "dismissed" ? "Nothing is dismissed in this view." : findings.length ? "No links match these filters." : "No links need review."}</p>}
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
              {reopened(f) && <p className="adm-alert adm-alert-warn" role="status" data-reopened>You dismissed this earlier, but the evidence has changed since, so it is shown again.</p>}
              <p className="hl-record"><Link href={`/admin/content/${f.source.type}/${f.source.id}?from=${encodeURIComponent(here)}#f-${f.field}`}>{f.source.title}</Link> <span className="adm-muted">{typeLabels[f.source.type]} · {f.fieldLabel}</span> <span className="adm-badge" data-s={f.source.status}>{f.source.status}</span></p>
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
                  {view === "dismissed"
                    ? <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => remember([f], false)} data-reconsider>Reconsider</button>
                    : <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => remember([f], true)} data-reject title="Hides this entry from the queue for every reviewer until the evidence changes. The link itself is not changed.">{f.proposal ? "Dismiss proposal, keep the link as it is" : "Dismiss, keep as it is"}</button>}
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
