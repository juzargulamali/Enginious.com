/** Tab-separated, internal moves only. Never infer approval or activate a rule. */
export function planRedirects(text:string, existing:string[]) {
  const seen=new Set(existing);
  const rows=text.split(/\r?\n/).filter(s=>s.trim()).map(line=>{
    const [from="",target="",approval="",...extra]=line.split("\t").map(v=>v.trim());
    const source=from.replace(/\/+$/,"");
    const path=/^\/[A-Za-z0-9_.~-]+(?:\/[A-Za-z0-9_.~-]+)*$/;
    const unsafe=(s:string)=> !path.test(s) || /(^|\/)\.{1,2}(\/|$)|^\/(admin|api|_next)(\/|$)|\.pdf$/i.test(s);
    const reason=approval!=="Approved" || extra.length ? "Expected three columns ending in Approved"
      :unsafe(source)||unsafe(target)||source.length>200||target.length>500 ? "Check paths; PDF and reserved addresses excluded"
      :seen.has(source) ? "Duplicate or existing source"
      :source===target ? "Same destination" : "";
    seen.add(source);
    return {source,target,reason};
  });
  for(const row of rows) if(!row.reason && seen.has(row.target)) row.reason="Check for a chain or cycle";
  return rows;
}
