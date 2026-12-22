import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { readAll } from "@/lib/cms/media-list";
import { industryCounts, industryOf, resolveIndustries } from "@/lib/cms/dictionary";
import { compareDraftLive } from "@/lib/cms/compare";
import { TYPE_DEFS } from "@/lib/cms/schema";
import { listChanges, splitSettingsChanges } from "@/lib/cms/settings-dependency";
import { SettingsDependency } from "@/components/admin/SettingsDependency";
import { IndustryStrays } from "@/components/admin/IndustryStrays";

export const metadata: Metadata = { title: "Industries" };
type D = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v : "");

/** The managed industry list: how many projects sit in each industry, and the Industry texts on projects that are in none of them. */
export default async function Industries() {
  await requireStaffPage();
  const sb = await supabaseUser();
  if (!sb) return <p className="adm-alert adm-alert-error" role="alert">The CMS is not connected to its database.</p>;
  const [{ data: st }, { data: live }, items, pubs] = await Promise.all([
    sb.from("content_items").select("id,title,slug,draft,version,published_version,status").eq("type", "setting").eq("slug", "site").maybeSingle(),
    sb.from("content_published").select("data,title,slug").eq("type", "setting").eq("slug", "site").maybeSingle(),
    readAll<{ id: string; title: string; draft: D | null }>((a, b) => sb.from("content_items").select("id,title,draft").eq("type", "project").neq("status", "archived").order("title", { ascending: true }).range(a, b)),
    readAll<{ item_id: string; data: D | null }>((a, b) => sb.from("content_published").select("item_id,data").eq("type", "project").order("item_id", { ascending: true }).range(a, b)),
  ]);
  const work = resolveIndustries((st?.draft as D | undefined)?.industries);
  const liveList = resolveIndustries((live?.data as D | undefined)?.industries);
  const pubById = new Map(pubs.rows.map((r) => [r.item_id, r.data ?? {}]));
  const { rows, strays } = industryCounts(work, items.rows.map((p) => ({ draft: text(p.draft?.sector), live: pubById.has(p.id) ? text(pubById.get(p.id)!.sector) : null })));
  const none = items.rows.filter((p) => !text(p.draft?.sector).trim()).length;
  const changes = listChanges(work, liveList);
  const comparison = st ? compareDraftLive(TYPE_DEFS.setting, { title: st.title, slug: st.slug, data: (st.draft ?? {}) as D }, { title: live?.title ?? st.title, slug: live?.slug ?? st.slug, data: (live?.data ?? {}) as D }) : null;
  const split = comparison ? splitSettingsChanges(comparison.changes, ["industries"]) : { related: [], unrelated: [] };
  const changedKeys = new Set(changes.filter((c) => c.what !== "added").map((c) => c.key));
  const affected = items.rows.filter((p) => { const k = industryOf(text(p.draft?.sector), work); return !!k && changedKeys.has(k.key); }).map((p) => ({ id: p.id, title: p.title }));
  const pending = !!st && (st.status !== "published" || st.published_version !== st.version);
  const usedBy = (value: string) => items.rows.filter((p) => text(p.draft?.sector).trim() && !industryOf(text(p.draft?.sector), work) && text(p.draft?.sector).normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase() === value.toLowerCase()).slice(0, 6).map((p) => ({ id: p.id, title: p.title }));
  return (
    <>
      <div className="adm-head">
        <div>
          <p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / Industries</p>
          <h1>Industries</h1>
          <p>One list of industry names for projects. A project keeps the Industry text typed on it; when that text matches a name here, or one of its other spellings, visitors see the name from this list and the Work filter groups those projects together. Nothing on this page edits a project.</p>
        </div>
        <div className="adm-actions">{st && <Link className="adm-btn adm-btn-primary" href={`/admin/content/setting/${st.id}`}>Edit the list in Site settings</Link>}<Link className="adm-btn" href="/admin/content/project">Projects</Link></div>
      </div>
      {!(items.complete && pubs.complete) && <p className="adm-alert adm-alert-warn" role="status">Part of the project list could not be read, so the counts below may be too low.</p>}
      {st && <p className="adm-help">Publishing Site settings includes all pending changes, not just this list. <Link href={`/admin/content/setting/${st.id}?compare=1`}>Review settings together</Link></p>}
      {!st && <p className="adm-alert adm-alert-warn" role="status">Site settings has not been saved in the CMS yet, so the list cannot be stored. Open <Link href="/admin/content/setting">Site settings</Link>, save it once, then return here.</p>}
      {st && <SettingsDependency settingsId={st.id} listName="industries" noun="projects" listChanges={changes} unrelated={split.unrelated} affected={affected} settingsPublished={!!live} complete={items.complete && pubs.complete} />}
      {pending && <p className="adm-alert adm-alert-info" role="status" data-industries-pending>Site settings has unpublished edits. Changes to this list reach the public site when you <Link href={`/admin/content/setting/${st!.id}`}>publish Site settings</Link>; publishing the list does not publish any project.</p>}
      <h2 className="adm-h2">The list ({rows.length})</h2>
      {rows.length === 0 ? <p className="adm-help" data-industries-empty>No industries are listed yet, so every project shows the Industry text typed on it, exactly as before. Add the first names below from the texts already in use, or in Site settings under &quot;Industries&quot;.</p> : (
        <table className="adm-table" data-industry-table>
          <thead><tr><th scope="col">Industry</th><th scope="col">Other spellings</th><th scope="col" className="num">Published projects</th><th scope="col" className="num">Working copies</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {rows.map((r) => { const l = liveList.find((x) => x.key === r.key); return (
              <tr key={r.key} data-industry-row={r.key}>
                <td data-label="Industry"><b>{r.label}</b><br /><span className="adm-help">Key: <span className="adm-mono">{r.key}</span></span></td>
                <td data-label="Other spellings">{r.aliases.length ? r.aliases.join(", ") : <span className="adm-help">None</span>}</td>
                <td data-label="Published projects" className="num">{r.published}</td>
                <td data-label="Working copies" className="num">{r.working}</td>
                <td data-label="Status">{!l ? "Not public yet" : l.label !== r.label ? `Public as "${l.label}"` : "Public"}{r.published + r.working > 0 ? <><br /><span className="adm-help">In use: cannot be removed</span></> : null}</td>
              </tr>
            ); })}
          </tbody>
        </table>
      )}
      <h2 className="adm-h2" style={{ marginTop: 28 }}>Industry texts that are not in the list ({strays.length})</h2>
      <p className="adm-help">{strays.length === 0 ? "Every Industry text on a project belongs to an industry in the list." : "Each row is a text typed on one or more projects. Decide for each: add it as its own industry, or record it as another spelling of an existing one. A suggestion is only a suggestion; nothing is merged for you."} {none > 0 ? `${none} project${none === 1 ? " has" : "s have"} no Industry text and cannot be found with the Industry filter.` : ""}</p>
      {st && strays.length > 0 && <IndustryStrays version={st.version} industries={rows.map((r) => ({ key: r.key, label: r.label }))} strays={strays.map((s) => ({ ...s, usedBy: usedBy(s.value) }))} />}
    </>
  );
}
