"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bulkUpdate, type BulkResult } from "@/app/(admin)/admin/actions/content";

interface Sel { id: string; title: string; state: string }
type Pending = { action: "publish" | "feature" | "unfeature" } | { action: "set"; field: string; value: string; label: string } | { action: "tag_add" | "tag_remove"; value: string; label: string };

/** Actions on the ticked rows of a content list. Nothing runs until the scope and the consequences have been shown and confirmed. */
export function BulkBar({ type, plural, featurable, featureLabel, setField, tags }: { type: string; plural: string; featurable: boolean; featureLabel?: string; setField?: { key: string; label: string; options: { value: string; label: string }[] }; tags?: { value: string; label: string }[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<Sel[]>([]);
  const [ask, setAsk] = useState<Pending | null>(null);
  const [value, setValue] = useState("");
  const [tag, setTag] = useState("");
  const [results, setResults] = useState<BulkResult[] | null>(null);
  const [lastAction, setLastAction] = useState<Pending["action"] | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  useEffect(() => {
    const read = () => setSel([...document.querySelectorAll<HTMLInputElement>("input[data-bulk]:checked")].map((i) => ({ id: i.value, title: i.dataset.title ?? "", state: i.dataset.state ?? "" })));
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (t?.matches?.("input[data-bulk-all]")) document.querySelectorAll<HTMLInputElement>("input[data-bulk]").forEach((i) => { i.checked = t.checked; });
      if (t?.matches?.("input[data-bulk], input[data-bulk-all]")) { read(); setAsk(null); }
    };
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  }, []);

  const clear = () => { document.querySelectorAll<HTMLInputElement>("input[data-bulk], input[data-bulk-all]").forEach((i) => { i.checked = false; }); setSel([]); setAsk(null); };
  const run = () => {
    if (!ask) return;
    setError("");
    start(async () => {
      const r = await bulkUpdate({ type, ids: sel.map((s) => s.id), action: ask.action, field: ask.action === "set" ? ask.field : undefined, value: ask.action === "set" || ask.action === "tag_add" || ask.action === "tag_remove" ? ask.value : undefined });
      if (!r.ok) { setError(r.error); return; }
      setLastAction(ask.action); setResults(r.data!.results); setValue(""); setTag(""); clear(); router.refresh();
    });
  };
  const toPublish = sel.filter((s) => s.state !== "live" && s.state !== "archived");

  if (!sel.length && !results) return null;
  return (
    <div className="bulk-bar" role="region" aria-label="Actions on selected records" data-bulk-bar>
      {results && (
        <div className="bulk-confirm" role="status" data-bulk-results style={{ borderTop: 0, paddingTop: 0 }}>
          <b>{results.filter((r) => r.ok).length} of {results.length} done.</b>
          <ul>{results.map((r) => <li key={r.id} style={r.ok ? undefined : { color: "var(--a-warn)" }}>{r.title}: {r.message}</li>)}</ul>
          {(lastAction === "set" || lastAction === "tag_add" || lastAction === "tag_remove") && <p data-bulk-set-done>Only working copies were changed. Nothing was published: the public site is the same as before. Review the records, then publish the ones that are ready (tick them and use Publish selected, or publish each from its own page).</p>}
          <button type="button" className="adm-btn adm-btn-sm" onClick={() => setResults(null)}>Dismiss</button>
        </div>
      )}
      {sel.length > 0 && (
        <>
          <b data-bulk-count>{sel.length} selected</b>
          <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => setAsk({ action: "publish" })} data-bulk-publish>Publish selected</button>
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
            <><p><b>{ask.action === "feature" ? "Mark" : "Unmark"} {sel.length} record{sel.length === 1 ? "" : "s"} ({featureLabel ?? "Featured"})?</b> The public site follows after &quot;Apply order to live site&quot; or the next publish.</p><ul>{sel.map((s) => <li key={s.id}>{s.title}</li>)}</ul></>
          )}
          {error && <p className="adm-alert adm-alert-error" role="alert">{error}</p>}
          <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" disabled={busy || (ask.action === "publish" && !toPublish.length)} onClick={run} data-bulk-run>{busy ? "Working..." : "Confirm"}</button>{" "}
          <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => setAsk(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
