"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { previewImport, publishReviewedImport, type ReviewRow } from "@/app/(admin)/admin/actions/import";

export function ActivationReview({type, ids, count}: {type:string; ids:string[] | null; count:number}) {
  const router = useRouter();
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [blockedOnly, setBlockedOnly] = useState(false);
  const blocked = rows.filter(r => r.reasons.length);
  const label = ids ? "Review selected clients" : "Review all " + count + " imported drafts";
  const run = (publish:boolean) => start(async () => {
    setError("");
    setReviewed(false);
    setBlockedOnly(false);
    try {
      const result = publish ? await publishReviewedImport(type, reviewed, ids, rows) : await previewImport(type,ids);
      if (!result.ok) { setError(result.error); setRows([]); return; }
      if (publish) {
        setRows([]);
        router.refresh();
      } else setRows(result.data.rows);
    } catch {
      setRows([]);
      setError("Could not confirm the result. Refresh and check the published list before retrying.");
    }
  });
  return <div style={{minWidth:0, maxWidth:"100%", overflowWrap:"anywhere"}}>
    <button type="button" className="adm-btn" disabled={busy || count > 50 && !!ids}
      onClick={() => run(false)}>{busy ? "Checking…" : rows.length ? "Check again" : label}</button>
    {error && <p role="alert" className="adm-err">{error}</p>}
    {!!rows.length && <fieldset className="adm-alert" style={{minWidth:0}}>
      <legend>{ids ? "Selected clients only" : "All imported drafts on every page"}</legend>
      <p role="status">{rows.length} reviewed · {blocked.length} blocked · {rows.length - blocked.length} passed initial checks</p>
      <p>{type === "client" ? "This replaces the entire built-in client showcase. Only the clients listed below will appear. Other drafts remain private." : "This switches the entire section from built-in content to the CMS."}</p>
      {!!blocked.length && <button type="button" className="adm-btn" onClick={() => setBlockedOnly(!blockedOnly)}>{blockedOnly ? "Show all" : "Show blocked only"}</button>}
      <ul style={{maxHeight:"40vh",overflowY:"auto"}}>
        {(blockedOnly ? blocked : rows).map(r => <li key={r.id}>
          <a href={"/admin/content/"+type+"/"+r.id} target="_blank" rel="noopener">{r.title} · v{r.version} ↗</a>
          {r.reasons.map((reason,i) => <div className="adm-err" key={i}>{reason}</div>)}
        </li>)}
      </ul>
      {blocked.length ? <p>Nothing published. Fix the listed drafts and check again{type === "client" ? ", or cancel and select a smaller set" : ""}.</p> :
        <><label><input type="checkbox" checked={reviewed} disabled={busy} onChange={e=>setReviewed(e.target.checked)}/> I reviewed these {rows.length} drafts and approve replacing this section.</label>
        <button type="button" className="adm-btn adm-btn-primary" disabled={!reviewed || busy} onClick={()=>run(true)}>Publish {rows.length} and switch to CMS</button></>}
      <button type="button" className="adm-btn" disabled={busy} onClick={()=>{setRows([]);setReviewed(false);}}>Cancel</button>
    </fieldset>}
  </div>;
}
