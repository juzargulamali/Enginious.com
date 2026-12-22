"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActivationReview } from "./ActivationReview";
import { bulkUpdate, type BulkResult } from "@/app/(admin)/admin/actions/content";
import { selection } from "@/lib/admin/selection";
import { BULK_MAX } from "@/lib/cms/bulk";

interface Sel { id: string; title: string; state: string }
type Pending = { action: "publish" | "feature" | "unfeature" } | { action: "set"; field: string; value: string; label: string } | { action: "tag_add" | "tag_remove"; value: string; label: string };

/** Actions on the ticked rows of a content list. Nothing runs until the scope and the consequences have been shown and confirmed. */
export function BulkBar({ adopted, isAdmin, type, plural, featurable, featureLabel, setField, tags }: { adopted:boolean; isAdmin:boolean; type: string; plural: string; featurable: boolean; featureLabel?: string; setField?: { key: string; label: string; options: { value: string; label: string }[] }; tags?: { value: string; label: string }[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<Sel[]>([]);
  const [ask, setAsk] = useState<Pending | null>(null);
  const [value, setValue] = useState("");
  const [tag, setTag] = useState("");
  const [results, setResults] = useState<BulkResult[] | null>(null);
  const [lastAction, setLastAction] = useState<Pending["action"] | null>(null);
  const [lastAsk, setLastAsk] = useState<Pending | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  useEffect(() => {
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>("input[data-bulk]")];
    /** The "select this page" boxes (one in the table header, one above the cards on phones) always mirror the rows: ticked when every
     *  row is ticked, mixed when only some are, empty otherwise, and disabled when there are no rows. */
    const syncMaster = () => {
      const all = boxes(), n = all.filter((i) => i.checked).length;
      document.querySelectorAll<HTMLInputElement>("input[data-bulk-all]").forEach((m) => { m.disabled = all.length === 0; m.checked = all.length > 0 && n === all.length; m.indeterminate = n > 0 && n < all.length; });
    };
    const read = () => {
      const next = boxes().filter((i) => i.checked).map((i) => ({ id: i.value, title: i.dataset.title ?? "", state: i.dataset.state ?? "" }));
      // Keep the same array when nothing changed so an unrelated DOM change never re-renders (or re-asks) anything.
      setSel((prev) => (prev.length === next.length && prev.every((p, k) => p.id === next[k].id && p.state === next[k].state) ? prev : next));
      syncMaster();
    };
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (t?.matches?.("input[data-bulk-all]")) boxes().forEach((i) => { i.checked = t.checked; });
      if (t?.matches?.("input[data-bulk], input[data-bulk-all]")) { read(); setAsk(null); }
    };
    document.addEventListener("change", onChange);
    // Back/forward cache and refresh can restore ticked boxes; start from what is actually ticked now.
    const show = () => read();
    window.addEventListener("pageshow", show);
    // Rows can be replaced without this component remounting (refresh after an action): re-read what is really ticked.
    const mo = new MutationObserver(() => read());
    const wrap = document.querySelector(".adm-tablewrap");
    if (wrap) mo.observe(wrap, { childList: true, subtree: true });
    read();
    return () => { document.removeEventListener("change", onChange); window.removeEventListener("pageshow", show); mo.disconnect(); selection.clear(); };
  }, []);
  useEffect(() => { selection.set(sel); }, [sel]);

  const clear = () => { document.querySelectorAll<HTMLInputElement>("input[data-bulk], input[data-bulk-all]").forEach((i) => { i.checked = false; i.indeterminate = false; }); setSel([]); setAsk(null); };
  /** Tick again only the records of one outcome that are on this page. Retrying asks for confirmation again; nothing re-runs by itself. */
  function selectResults(kind: "failed" | "done") {
    const wanted = new Set(results?.filter(r => kind === "failed" ? r.kind === "failed" : r.kind === "done").map(r=>r.id));
    const boxes = [...document.querySelectorAll<HTMLInputElement>("input[data-bulk]")];
    clear();
    for (const box of boxes) box.checked = wanted.has(box.value);
    boxes[0]?.dispatchEvent(new Event("change",{bubbles:true}));
    if (kind === "failed" && lastAsk) setTimeout(() => setAsk(lastAsk), 0);
  }
  const offPage = results ? results.filter(r => !document.querySelector(`input[data-bulk][value="${r.id}"]`)).length : 0;
  const run = () => {
    if (!ask) return;
    setError("");
    start(async () => {
      const r = await bulkUpdate({ type, ids: sel.map((s) => s.id), action: ask.action, field: ask.action === "set" ? ask.field : undefined, value: ask.action === "set" || ask.action === "tag_add" || ask.action === "tag_remove" ? ask.value : undefined });
      if (!r.ok) { setError(r.error); return; }
      setLastAction(ask.action); setLastAsk(ask); setResults(r.data!.results); setValue(""); setTag(""); clear(); router.refresh();
    });
  };
  const toPublish = sel.filter((s) => s.state !== "live" && s.state !== "archived");

  if (!sel.length && !results) return null;
  return (
    <div className="bulk-bar" role="region" aria-label="Actions on selected records" data-bulk-bar>
      {results && (
        <div className="bulk-confirm" role="status" data-bulk-results style={{ borderTop: 0, paddingTop: 0 }}>
          {(() => { const n = (k: string) => results.filter((r) => r.kind === k).length; return <b data-bulk-summary>{results.length} selected: {n("done")} {lastAction === "publish" ? "newly published" : "changed"}, {n("unchanged")} already {lastAction === "publish" ? "live" : "up to date"}, {n("skipped")} skipped, {n("failed")} failed.</b>; })()}
          <ul>{results.map((r) => <li key={r.id} data-bulk-outcome={r.kind} style={r.kind === "failed" ? { color: "var(--a-warn)" } : undefined}>{r.title} ({r.kind === "done" ? "done" : r.kind === "unchanged" ? lastAction === "publish" ? "already live" : "unchanged" : r.kind}): {r.message}</li>)}</ul>
          {(lastAction === "set" || lastAction === "tag_add" || lastAction === "tag_remove") && <p data-bulk-set-done>Only working copies were changed. Nothing was published: the public site is the same as before. Review these drafts before publishing.</p>}
          {results.some(r=>r.kind==="failed") && <button type="button" className="adm-btn" onClick={()=>selectResults("failed")} data-bulk-retry-failed>Retry failed only ({results.filter(r=>r.kind==="failed").length})</button>}
          {lastAction !== "publish" && results.some(r=>r.kind==="done") && <button type="button" className="adm-btn" onClick={()=>selectResults("done")} data-bulk-review-changed>Review changed drafts ({results.filter(r=>r.kind==="done").length})</button>}
          {offPage > 0 && <p className="adm-help">{offPage} of these {offPage === 1 ? "is" : "are"} not on this page. Retry works on the rows shown here.</p>}
          <button type="button" className="adm-btn adm-btn-sm" onClick={() => setResults(null)}>Dismiss</button>
        </div>
      )}
      {sel.length > 0 && (
        <>
          <b data-bulk-count>{sel.length} selected</b>{sel.length > BULK_MAX && <span role="alert" data-bulk-cap> More than {BULK_MAX}: an action handles at most {BULK_MAX} records at once so every result can be checked. Untick {sel.length - BULK_MAX} or use a filter and work in groups of {BULK_MAX}.</span>}
          {adopted ? <button type="button" className="adm-btn adm-btn-sm" disabled={busy || sel.length > BULK_MAX} onClick={() => setAsk({ action: "publish" })} data-bulk-publish>Publish selected</button>
            : type === "client" && isAdmin && sel.every(s=>s.state==="draft")
              ? (sel.length > BULK_MAX ? <span role="alert">Start with at most {BULK_MAX} clients at a time.</span> : <ActivationReview key={sel.map(s=>s.id).join()} type={type} scope="selected" total={sel.length} ids={sel.map(s=>s.id)} names={sel.map(s=>s.title)} />)
              : <span>First publication requires administrator review of drafts.</span>}
          {featurable && <><button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => setAsk({ action: "feature" })}>Mark: {featureLabel ?? "Featured"}</button><button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => setAsk({ action: "unfeature" })}>Unmark</button></>}
          {setField && (
            <>
              <label className="skip" htmlFor="bulk-set">{setField.label}</label>
              <select id="bulk-set" data-bulk-set-value value={value} onChange={(e) => setValue(e.target.value)}><option value="">Set {setField.label.toLowerCase()}...</option>{setField.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              <button type="button" className="adm-btn adm-btn-sm" disabled={busy || !value} onClick={() => setAsk({ action: "set", field: setField.key, value, label: setField.options.find((o) => o.value === value)?.label ?? value })} data-bulk-set>Apply</button>
            </>
          )}
          {tags && tags.length > 0 && (
            <>
              <label className="skip" htmlFor="bulk-tag">Tag</label>
              <select id="bulk-tag" data-bulk-tag value={tag} onChange={(e) => setTag(e.target.value)}><option value="">Choose a tag...</option>{tags.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              <button type="button" className="adm-btn adm-btn-sm" disabled={busy || !tag} onClick={() => setAsk({ action: "tag_add", value: tag, label: tags.find((o) => o.value === tag)?.label ?? tag })} data-bulk-tag-add>Add tag</button>
              <button type="button" className="adm-btn adm-btn-sm" disabled={busy || !tag} onClick={() => setAsk({ action: "tag_remove", value: tag, label: tags.find((o) => o.value === tag)?.label ?? tag })} data-bulk-tag-remove>Remove tag</button>
            </>
          )}
          <button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" disabled={busy} onClick={clear}>Clear</button>
        </>
      )}
      {ask && sel.length > 0 && (
        <div className="bulk-confirm" role="alertdialog" aria-label="Confirm" data-bulk-confirm>
          {ask.action === "publish" ? (
            <>
              <p><b>Publish {toPublish.length} of the {sel.length} selected {plural.toLowerCase()}?</b> Their saved working copies go live on the public site straight away. No other record is published.{sel.length - toPublish.length > 0 ? ` ${sel.length - toPublish.length} selected record${sel.length - toPublish.length === 1 ? " is" : "s are"} already live with nothing new, or archived, and will be skipped.` : ""} Each record is checked like the Publish button; one that fails is left unchanged and reported.</p>
              <ul>{toPublish.map((s) => <li key={s.id}>{s.title} <span className="adm-muted">({s.state === "pending" ? "updates the live page" : "goes live for the first time"})</span></li>)}</ul>
            </>
          ) : ask.action === "tag_add" || ask.action === "tag_remove" ? (
            <><p><b>{ask.action === "tag_add" ? "Add" : "Remove"} the tag &quot;{ask.label}&quot; {ask.action === "tag_add" ? "to" : "from"} {sel.length === 1 ? "this record" : `these ${sel.length} records`}?</b> Only this one tag changes, and only on the records ticked here; their other tags, category and text stay as they are. This saves a new draft version of each record that changes. Nothing is published: live records keep their current public version and show &quot;unpublished edits&quot; until you publish them.</p><ul>{sel.map((s) => <li key={s.id}>{s.title}</li>)}</ul></>
          ) : ask.action === "set" ? (
            <><p><b>Set {setField!.label.toLowerCase()} to &quot;{ask.label}&quot; on {sel.length === 1 ? "this record" : `these ${sel.length} records`}?</b> Check every name: the same value is given to all of them, and only to the records ticked here. This saves a new draft version of each. Nothing is published: live records keep their current public version and show &quot;unpublished edits&quot; until you publish them.</p><ul data-bulk-set-names>{sel.map((s) => <li key={s.id}>{s.title} <span className="adm-muted">({s.state === "live" || s.state === "pending" ? "live: the public page does not change until you publish" : s.state === "archived" ? "archived" : "draft"})</span></li>)}</ul></>
          ) : (
            <><p><b>{ask.action === "feature" ? "Mark" : "Unmark"} {sel.length} record{sel.length === 1 ? "" : "s"} ({featureLabel ?? "Featured"})?</b> The public site follows after you review and apply the live order changes or the next publish.</p><ul>{sel.map((s) => <li key={s.id}>{s.title}</li>)}</ul></>
          )}
          {error && <p className="adm-alert adm-alert-error" role="alert">{error}</p>}
          <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" disabled={busy || sel.length>BULK_MAX || (ask.action === "publish" && !toPublish.length)} onClick={run} data-bulk-run>{busy ? "Working..." : "Confirm"}</button>{" "}
          <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => setAsk(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
