import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministratorPage } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { dateTime } from "@/lib/cms/format";

export const metadata: Metadata = { title: "Audit log" };

export default async function Audit({searchParams}:{searchParams:Promise<{page?:string;who?:string;action?:string;target?:string;day?:string}>}) {
  await requireAdministratorPage();
  const sb = await supabaseUser();
  if(!sb) return <p role="alert">Audit log unavailable.</p>;
  const q=await searchParams;
  const page=Math.min(100000,Math.max(1,parseInt(q.page || "1",10)||1));
  const filters = {who:q.who||"",action:q.action||"",target:q.target||"",day:q.day||""};
  const href=(n:number)=>"/admin/audit?"+new URLSearchParams({...filters,page:String(n)});
  const query=sb.from("cms_audit").select("id,created_at,actor_email,action,target,detail");
  if(filters.who) query.eq("actor_email",filters.who.trim());
  if(filters.action) query.eq("action",filters.action.trim());
  if(filters.target) query.eq("target",filters.target.trim());
  const date=Date.parse(filters.day+"T00:00:00Z");
  if(Number.isFinite(date)) query.gte("created_at",new Date(date).toISOString()).lt("created_at",new Date(date+86400000).toISOString());
  const {data:results,error}=await query.order("id",{ascending:false}).range((page-1)*50,page*50);
  const data=results?.slice(0,50);
  const rows = (data ?? []) as { id: number; created_at: string; actor_email: string | null; action: string; target: string | null; detail: Record<string, unknown> }[];
  return (
    <>
      <div className="adm-head"><div><p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / Audit log</p><h1>Audit log</h1><p>Access changes, deletions and retention purges. Newest first. Filters use exact values.</p></div></div>
      <form className="adm-actions">{Object.entries(filters).map(([key,value])=><label key={key}>{key==="day"?"Date (UTC)":key==="who"?"Email":key==="target"?"Target":"Action"} <input name={key} type={key==="day"?"date":"text"} defaultValue={value}/></label>)}<button className="adm-btn">Filter</button><Link href="/admin/audit">Reset</Link></form>
      <p>{page>1 && <Link href={href(page-1)}>Previous</Link>} · Page {page} · {(results?.length??0)>50 && <Link href={href(page+1)}>Next</Link>}</p>
      {error ? <p role="alert">Unable to read audit entries.</p> : rows.length === 0 ? <div className="adm-empty"><h3>No matching entries</h3></div> : (
        <div className="adm-tablewrap"><table className="adm-table">
          <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">Target</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td data-label="When">{dateTime(r.created_at)}</td><td data-label="Who">{r.actor_email ?? "system"}</td><td data-label="Action"><span className="adm-mono">{r.action}</span></td><td data-label="Target">{r.target ?? ""}{Object.keys(r.detail ?? {}).length ? <span className="sub adm-mono">{JSON.stringify(r.detail)}</span> : null}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}
