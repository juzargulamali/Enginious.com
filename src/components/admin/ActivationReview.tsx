"use client";

import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { previewImport, publishReviewedImport } from "@/app/(admin)/admin/actions/import";
import { fieldAnchor, initialReview, reviewReducer, summarise, type Scope } from "@/lib/cms/activation";
import { selection } from "@/lib/admin/selection";

/**
 * First publication of a starter-backed section. Two scopes that can never be active together:
 *  - "selected": Start with the selected clients (the ticked rows; the review is keyed to exactly that selection);
 *  - "all": Review all imported drafts (every page). Unavailable while any row is ticked; an open review is discarded the moment a row is ticked.
 * Nothing persists: Back, refresh or a changed selection starts again from "idle", and a response that arrives late is ignored.
 */
export function ActivationReview({ type, scope, ids, total, names, onDone }: { type: string; scope: Scope; ids: string[] | null; total: number; names?: string[]; onDone?: () => void }) {
  const router = useRouter();
  const [s, dispatch] = useReducer(reviewReducer, initialReview);
  const epoch = useRef(0); epoch.current = s.epoch;
  const mounted = useRef(true);
  const picked = useSyncExternalStore(selection.subscribe, selection.get, selection.serverSnapshot);
  const replaces = useRef<string[]>([]);
  const canStart = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const blockedOnly = useRef(false);
  const [, force] = useReducer((n: number) => n + 1, 0);
  const rowsSelectedElsewhere = scope === "all" && picked.length > 0;

  useEffect(() => { mounted.current = true; const show = (e: PageTransitionEvent) => { if (e.persisted) dispatch({ type: "reset" }); }; window.addEventListener("pageshow", show); return () => { mounted.current = false; window.removeEventListener("pageshow", show); }; }, []);
  // A row ticked while the full review is open (or approved) discards it.
  useEffect(() => { if (rowsSelectedElsewhere && s.phase !== "idle") dispatch({ type: "reset" }); }, [rowsSelectedElsewhere, s.phase]);
  useEffect(() => { if (s.phase === "reviewed") heading.current?.focus(); }, [s.phase]);

  const check = async () => {
    dispatch({ type: "check", scope });
    const e = epoch.current + 1;       // the epoch the reducer just moved to
    try {
      const r = await previewImport(type, ids);
      if (!mounted.current) return;
      if (!r.ok) { dispatch({ type: "failed", epoch: e, error: r.error }); return; }
      replaces.current = r.data.replaces ?? []; canStart.current = r.data.canStart !== false;
      dispatch({ type: "checked", epoch: e, rows: r.data.rows });
    } catch { if (mounted.current) dispatch({ type: "failed", epoch: e, error: "The check did not finish. Nothing was published. Try again." }); }
  };
  const publish = async () => {
    const rows = s.rows, e = s.epoch;
    dispatch({ type: "publish" });
    try {
      const r = await publishReviewedImport(type, true, ids, rows);
      if (!mounted.current) return;
      if (!r.ok) { dispatch({ type: "failed", epoch: e, error: r.error }); return; }
      dispatch({ type: "published", epoch: e, count: r.data.published ?? rows.length });
      selection.clear(); onDone?.();
      // The section changes mode, so this control disappears on refresh: carry the confirmation in the address instead.
      const u = new URL(window.location.href); u.searchParams.set("activated", String(r.data.published ?? rows.length)); u.searchParams.delete("page");
      router.replace(u.pathname + u.search); router.refresh();
    } catch { if (mounted.current) dispatch({ type: "failed", epoch: e, error: "No answer was received. Refresh the list and check what is published before trying again; nothing is published twice." }); }
  };

  const sum = summarise(s.rows);
  const blocked = s.rows.filter((r) => r.reasons.length);
  const busy = s.phase === "checking" || s.phase === "publishing";
  const label = scope === "selected" ? `Start with selected clients (${ids?.length ?? 0})` : `Review all ${total} imported drafts`;
  return (
    <div style={{ minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }} data-activation={scope}>
      {scope === "all" && <p className="adm-help" data-activation-counts>{total} imported draft{total === 1 ? "" : "s"} across all pages{picked.length ? ` · ${picked.length} selected on this page` : ""}</p>}
      <button type="button" className="adm-btn" disabled={busy || rowsSelectedElsewhere || (scope === "selected" && !ids?.length)} aria-describedby={rowsSelectedElsewhere ? "act-all-off" : undefined} onClick={check} data-activation-open={scope}>
        {s.phase === "checking" ? "Checking…" : s.phase === "reviewed" ? "Check again" : label}
      </button>
      {rowsSelectedElsewhere && <p id="act-all-off" className="adm-help" data-activation-unavailable>Review of all imported drafts is unavailable while rows are selected. Clear the selection to use it.</p>}
      
      {s.error && <p role="alert" className="adm-err" data-activation-error>{s.error}</p>}
      {s.phase === "reviewed" || s.phase === "publishing" ? <fieldset className="adm-alert" style={{ minWidth: 0 }} data-activation-panel disabled={s.phase === "publishing"}>
        <legend><span ref={heading} tabIndex={-1}>{scope === "selected" ? "Selected clients only" : "All imported drafts on every page"}</span></legend>
        <p role="status" data-activation-summary>{sum.reviewed} reviewed · {sum.blockedRecords} blocked record{sum.blockedRecords === 1 ? "" : "s"} · {sum.reasons} reason{sum.reasons === 1 ? "" : "s"} · {sum.passed} passed initial checks</p>
        {type === "client"
          ? <p data-activation-warning><b>This replaces the starter client list.</b> Today visitors see {replaces.current.length || "the"} starter client names. After this step only the {s.rows.length} client{s.rows.length === 1 ? "" : "s"} below will appear{scope === "selected" ? "; every other draft stays private and can be published one by one later" : ""}. It is a replacement, not an addition.</p>
          : <p data-activation-warning><b>This switches the whole section from built-in content to the CMS.</b> Only the {s.rows.length} draft{s.rows.length === 1 ? "" : "s"} below go live; nothing built in remains visible.</p>}
        {!!blocked.length && <button type="button" className="adm-btn adm-btn-sm" aria-pressed={blockedOnly.current} onClick={() => { blockedOnly.current = !blockedOnly.current; force(); }}>{blockedOnly.current ? "Show all" : "Show blocked only"}</button>}
        <ul style={{ maxHeight: "40vh", overflowY: "auto", paddingLeft: "1.1rem" }} tabIndex={0} aria-label="Reviewed clients" data-activation-list>
          {(blockedOnly.current ? blocked : s.rows).map((r) => <li key={r.id} data-record={r.id}>
            <a href={fieldAnchor(type, r.id, null)} target="_blank" rel="noopener">{r.title} · v{r.version} ↗</a>
            {r.reasons.length === 0 && <span className="adm-muted"> · passes</span>}
            {r.reasons.map((reason, i) => <div className="adm-err" key={i} data-reason>{reason.text}{reason.field && <> <a href={fieldAnchor(type, r.id, reason.field)} target="_blank" rel="noopener">Go to field ↗</a></>}</div>)}
          </li>)}
        </ul>
        {blocked.length ? <p data-activation-blocked>Nothing is published while any record is blocked. Fix the listed drafts, then use Check again (no re-import needed){scope === "all" ? ", or cancel and start with a smaller selection" : ""}.</p>
          : !canStart.current && scope === "selected" ? <p role="alert" className="adm-err" data-activation-setup>Starting with selected clients is not installed on this database yet. Ask an administrator to apply the pending CMS migration. Nothing was published.</p>
          : <>
            <label style={{ display: "block", margin: ".6rem 0" }}><input type="checkbox" checked={s.approved} disabled={s.phase === "publishing"} onChange={(e) => dispatch({ type: "approve", value: e.target.checked })} data-activation-approve /> I reviewed {s.rows.length === 1 ? "this draft" : `these ${s.rows.length} drafts`} and approve {type === "client" ? "replacing the starter list" : "switching this section to the CMS"}.</label>
            <button type="button" className="adm-btn adm-btn-primary" disabled={!s.approved || busy} onClick={publish} data-activation-publish>{s.phase === "publishing" ? "Publishing…" : `Publish ${s.rows.length} and switch to the CMS`}</button>
          </>}
        {" "}<button type="button" className="adm-btn" onClick={() => dispatch({ type: "reset" })} data-activation-cancel>Cancel</button>
        {names && scope === "selected" && <span className="skip">{names.join(", ")}</span>}
      </fieldset> : null}
    </div>
  );
}
