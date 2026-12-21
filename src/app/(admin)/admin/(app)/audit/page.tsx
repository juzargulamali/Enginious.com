import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministratorPage } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { dateTime } from "@/lib/cms/format";
import { AUDIT_PAGE, auditActive, auditPages, parseAudit, type AuditParams } from "@/lib/cms/audit-query";

export const metadata: Metadata = { title: "Audit log" };

export default async function Audit({searchParams}:{searchParams:Promise<AuditParams>}) {
  await requireAdministratorPage();
  const sb = await supabaseUser();
  if(!sb) return <p role="alert">Audit log unavailable.</p>;
  const f=parseAudit(await searchParams);
  const href=(n:number)=>"/admin/audit?"+new URLSearchParams({who:f.who,action:f.action,target:f.target,from:f.from,to:f.to,page:String(n)});
  const inverted = !!(f.fromIso && f.toIso && f.fromIso >= f.toIso);
  let query=sb.from("cms_audit").select("id,created_at,actor_email,action,target,detail",{count:"exact"});
  if(f.who) query=query.eq("actor_email",f.who);
  if(f.action) query=query.eq("action",f.action);
  if(f.target) query=query.eq("target",f.target);
  if(f.fromIso) query=query.gte("created_at",f.fromIso);
  if(f.toIso) query=query.lt("created_at",f.toIso);
  // Filters apply BEFORE paging. Newest first; the id breaks ties between entries with the same timestamp, so a page never repeats or skips an entry.
  const {data,error,count}=inverted?{data:[],error:null,count:0}:await query.order("created_at",{ascending:false}).order("id",{ascending:false}).range((f.page-1)*AUDIT_PAGE,f.page*AUDIT_PAGE-1);
  const rows = (data ?? []) as { id: number; created_at: string; actor_email: string | null; action: string; target: string | null; detail: Record<string, unknown> }[];
  const total = count ?? rows.length, pages = auditPages(total);
  const field=(key:"who"|"action"|"target",label:string)=><label key={key}>{label} <input name={key} type="text" defaultValue={f[key]} maxLength={key==="action"?80:200}/></label>;
  return (
    <>
      <div className="adm-head"><div><p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / Audit log</p><h1>Audit log</h1><p>Access changes, publishing, deletions and retention purges. Newest first. Text filters use exact values; dates are UTC days, both ends included.</p></div></div>
      <form className="adm-actions" data-audit-filters>{field("who","Email")}{field("action","Action")}{field("target","Target (content type)")}<label>From (UTC) <input name="from" type="date" defaultValue={f.from}/></label><label>To (UTC) <input name="to" type="date" defaultValue={f.to}/></label><button className="adm-btn">Filter</button>{auditActive(f)&&<Link className="adm-btn adm-btn-ghost" href="/admin/audit" data-audit-clear>Clear filters</Link>}</form>
      {f.errors.map((e)=><p key={e} className="adm-alert adm-alert-warn" role="alert" data-audit-filter-error>{e}</p>)}
      {error ? <p role="alert" className="adm-alert adm-alert-error" data-audit-load-error>The audit entries could not be read, so this is not an empty log. Reload to try again.</p> : <p data-audit-count>{total===0?"No entries":`${(f.page-1)*AUDIT_PAGE+1}–${Math.min(total,f.page*AUDIT_PAGE)} of ${total} entr${total===1?"y":"ies"}`}{auditActive(f)?" (filtered)":""}{" · "}Page {f.page} of {pages}</p>}
      {!error && <p className="adm-actions" data-audit-pager>{f.page>1 && <Link className="adm-btn adm-btn-sm" href={href(f.page-1)} data-audit-prev>Previous</Link>}{f.page<pages && <Link className="adm-btn adm-btn-sm" href={href(f.page+1)} data-audit-next>Next</Link>}</p>}
      {error ? null : f.page>pages ? <p className="adm-alert adm-alert-info" role="status" data-audit-beyond>There is no page {f.page}. <Link href={href(pages)}>Go to the last page ({pages})</Link>.</p> : rows.length === 0 ? <div className="adm-empty"><h3>No matching entries</h3></div> : (
        <div className="adm-tablewrap"><table className="adm-table">
          <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">Target</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} data-audit-row={r.id}><td data-label="When">{dateTime(r.created_at)}</td><td data-label="Who">{r.actor_email ?? "system"}</td><td data-label="Action"><span className="adm-mono">{r.action}</span></td><td data-label="Target">{r.target ?? ""}{Object.keys(r.detail ?? {}).length ? <span className="sub adm-mono">{JSON.stringify(r.detail)}</span> : null}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}
