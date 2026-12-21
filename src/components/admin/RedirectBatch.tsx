"use client";

import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import type {BatchPlan} from "@/lib/cms/redirect-batch";
import {previewRedirects,stageRedirects} from "@/app/(admin)/admin/actions/redirects";

export function RedirectBatch() {
  const [input,setInput]=useState("");
  const [checked,setChecked]=useState("");
  const [plan,setPlan]=useState<BatchPlan|null>(null);
  const [msg,setMsg]=useState("");
  const [busy,start]=useTransition();
  const router=useRouter();
  const current=plan&&checked===input;
  return <details className="adm-card" data-redirect-batch>
    <summary>Review approved internal redirects together</summary>
    <p>Paste up to 50 rows from a spreadsheet, tab separated, no header: <strong>old path, new path, Approved</strong> (an optional fourth column is a note). Only permanent internal moves to a page that is published today. Check first; the check changes nothing. Saving creates disabled rules only, and you enable each one on the redirects list.</p>
    <textarea aria-label="Approved redirect rows" rows={4} style={{width:"100%"}} maxLength={40000}
      value={input} disabled={busy} onChange={e=>{setInput(e.target.value);setMsg("");}}/>
    <button className="adm-btn" data-redirect-check disabled={busy||!input.trim()}
      onClick={()=>start(async()=>{
        const r=await previewRedirects(input);
        if(!r.ok){setMsg(r.error);setPlan(null);return;}
        setPlan(r.plan);setChecked(input);setMsg("");
      })}>Check rows</button>
    {plan && <>
      {!current && <p role="status">The text changed since the last check. Check again before saving.</p>}
      <p role="status" data-redirect-summary>{plan.rows.length} rows · {plan.valid} ready · {plan.invalid} need attention{plan.tooMany?" · at most 50 rows are allowed":""}</p>
      <ol style={{overflowWrap:"anywhere"}}>{plan.rows.slice(0,100).map(r=><li key={r.line} data-redirect-row={r.reason?"bad":"ok"}>Row {r.line}: {r.source} → {r.target} · {r.reason||"ready: 301, disabled"}</li>)}</ol>
    </>}
    <button className="adm-btn" data-redirect-save disabled={busy||!current||!plan?.ok}
      onClick={()=>start(async()=>{
        const result=await stageRedirects(input);
        if(!result.ok){setMsg(result.error);setPlan(null);return;}
        setMsg((plan?.rows.length??0)+" disabled redirects saved. Review each before enabling.");setInput("");setPlan(null);router.refresh();
      })}>Save disabled redirects</button>
    <p role="status">{msg}</p>
  </details>;
}
