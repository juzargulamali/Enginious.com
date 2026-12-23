"use client";
import { useMemo, type ReactNode } from "react";
import { figuresFlow, type FigureRowState } from "@/lib/company-figures";

type Row = Record<string, unknown>;
const LABEL: Record<FigureRowState, string> = { approved: "Approved", awaiting: "Waiting for approval", changed: "Changed since approval", hidden: "Not visible", problem: "Needs a fix", unsaved: "Not saved yet" };

/**
 * Site settings > Homepage company figures, as one place: the switch, the heading, the rows, the state of each saved figure with its approval action,
 * what is live versus what the draft would show, the next step, and publishing. The rows themselves are the generic list field (passed in), so there
 * is one source of truth for the values. Nothing here approves by itself: the button approves exactly the saved label and value shown beside it.
 */
export function FiguresPanel(props: {
  data: Row; saved: Row | null; live: { readable: boolean; data: Row | null } | undefined; dirty: boolean; pending: boolean; role: "administrator" | "editor";
  switchField: ReactNode; headingField: ReactNode; rowsField: ReactNode; evidenceField: ReactNode;
  onApprove: (rowId: string) => void; /** False when the database update that records approvals is not installed: the setup state is shown and nothing can be approved. */ ready: boolean; onPublish: () => void; otherChanges: string[];
}) {
  const { data, saved, live, dirty, pending, role } = props;
  const flow = useMemo(() => figuresFlow(data, saved, live?.data ?? null, { liveReadable: live?.readable !== false, unsaved: dirty }), [data, saved, live, dirty]);
  const rows = (Array.isArray(saved?.company_figures) ? saved!.company_figures : []) as Row[];
  const canApprove = props.ready && role === "administrator" && !dirty && !pending;
  const tone = flow.next === "none" ? "ok" : flow.next === "publish" ? "ready" : "todo";
  return (
    <div data-figures-panel data-next={flow.next}>
      <p className="adm-alert adm-alert-info" role="status" data-figures-summary data-tone={tone} style={{ fontSize: "0.9rem" }}>{flow.summary}</p>
      {!props.ready && <p className="adm-alert adm-alert-warn" role="status" data-figures-setup>Setup unavailable: the database update that records administrator approvals has not been applied here. Figures can be saved as drafts, but nothing can be approved or published as approved until it is. Nothing is lost. Ask the person who looks after the database to apply the Site approvals update.</p>}
      <ol className="adm-help" style={{ margin: "0 0 10px", padding: "0 0 0 18px", listStyle: "decimal" }} data-figures-path>
        <li>Save the draft.</li><li>{role === "administrator" ? "Approve each saved figure below." : "An administrator approves each saved figure below."}</li><li>Publish Site settings.</li>
      </ol>
      {props.switchField}
      {props.headingField}
      {props.rowsField}
      <ul data-approval-list style={{ listStyle: "none", padding: 0, display: "grid", gap: 8, margin: "12px 0" }} aria-label="Saved figures and their approval">
        {flow.rows.length === 0 && <li className="adm-help">No figures yet. Use Add company figure above, then save.</li>}
        {flow.rows.map((fr, i) => {
          const r = rows.find((x) => x.id === fr.id);
          const value = r ? `${r.kind === "year" ? "" : Number(r.value).toLocaleString("en-GB")}${r.kind === "year" ? r.value : r.suffix === "+" ? "+" : ""}` : "";
          const canThis = canApprove && r && (fr.state === "awaiting" || fr.state === "changed");
          return (
            <li key={`${fr.id}-${i}`} data-figure-approval={r ? String(r.id) : ""} data-state={fr.state === "approved" ? "approved" : "not-approved"} data-row-state={fr.state}>
              <b>{fr.label}</b>{r && value ? <> <span data-saved-value>({value}{r.unit ? `, ${String(r.unit)}` : ""})</span></> : null}: {LABEL[fr.state]}. <span className="adm-help">{fr.state === "approved" ? "" : fr.detail}</span>
              {(fr.state === "awaiting" || fr.state === "changed") && r && role === "administrator" && <> <button type="button" className="adm-btn adm-btn-sm" disabled={!canThis} onClick={() => props.onApprove(String(r.id))}>Approve this saved figure</button>{dirty && <span className="adm-help"> Save first.</span>}</>}
              {(fr.state === "awaiting" || fr.state === "changed") && role !== "administrator" && <span className="adm-help"> An administrator needs to approve this.</span>}
            </li>
          );
        })}
      </ul>
      {flow.wouldHideLive && <p className="adm-alert adm-alert-warn" role="status" data-figures-warning>Publishing now would remove the figures row from the homepage (fewer than two approved figures). The live page keeps showing the current figures until you publish.</p>}
      <div data-figures-publish style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="adm-btn adm-btn-primary" onClick={props.onPublish} disabled={pending || dirty || !flow.needsPublish || !props.ready} data-publish-site-settings>Publish Site settings</button>
        <span className="adm-help">{dirty ? "Save the draft first. Nothing is published or discarded until you do." : !flow.needsPublish ? "The figures need no publishing." : "Publishing Site settings makes every saved change in this form live, not only the figures."}</span>
      </div>
      {props.otherChanges.length > 0 && !dirty && <p className="adm-help" data-other-changes>Other saved changes that would also go live: {props.otherChanges.join(", ")}.</p>}
      <details style={{ marginTop: 12 }} data-figures-evidence><summary className="adm-help">Staff-only supporting details (never public)</summary>{props.evidenceField}</details>
    </div>
  );
}
