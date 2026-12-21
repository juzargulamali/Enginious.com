"use client";

import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {planRedirects} from "@/lib/cms/redirect-batch";
import {stageRedirects} from "@/app/(admin)/admin/actions/redirects";

export function RedirectBatch({existing}:{existing:string[]}) {
  const [input,setInput]=useState("");
  const [msg,setMsg]=useState("");
  const [busy,start]=useTransition();
  const router=useRouter();
  const rows=planRedirects(input,existing);
  return <details className="adm-card">
    <summary>Review approved internal redirects together</summary>
    <p>Paste up to 50 rows from a spreadsheet: old path, destination path, Approved. Use tabs, no header. Only permanent internal moves. Review the preview before saving. Nothing is enabled here.</p>
    <textarea aria-label="Approved redirect rows" rows={4} style={{width:"100%"}} maxLength={40000}
      value={input} disabled={busy} onChange={e=>{setInput(e.target.value);setMsg("");}}/>
    <ol style={{overflowWrap:"anywhere"}}>{rows.slice(0,50).map((r,i)=><li key={i}>{r.source} → {r.target} · {r.reason||"301, disabled"}</li>)}</ol>
    {rows.length>50 && <p role="alert">Select up to 50 rows.</p>}
    <button className="adm-btn" disabled={busy||!rows.length||rows.length>50||rows.some(r=>!!r.reason)}
      onClick={()=>start(async()=>{
        const result=await stageRedirects(input);
        if(!result.ok){setMsg(result.error);return;}
        setInput("");setMsg(rows.length+" disabled redirects saved. Review each before enabling.");router.refresh();
      })}>Save disabled redirects</button>
    <p role="status">{msg}</p>
  </details>;
}
