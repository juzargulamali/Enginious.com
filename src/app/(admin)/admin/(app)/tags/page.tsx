import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { readAll } from "@/lib/cms/media-list";
import { resolveTechTags, techTagCounts } from "@/content/technologies";
import { compareDraftLive } from "@/lib/cms/compare";
import { TYPE_DEFS } from "@/lib/cms/schema";
import { listChanges, splitSettingsChanges } from "@/lib/cms/settings-dependency";
import { SettingsDependency } from "@/components/admin/SettingsDependency";
import { TagManager, type TagRow } from "@/components/admin/TagManager";

export const metadata: Metadata = { title: "Technology tags" };

/** Central tag management: every tag, where it is used (public site and working copies), and add / rename / retire in one place. */
export default async function Tags() {
  await requireStaffPage();
  const sb = await supabaseUser();
  if (!sb) return <p className="adm-alert adm-alert-error" role="alert">The CMS is not connected to its database.</p>;
  const [{ data: st }, { data: live }, techs, pubs] = await Promise.all([
    sb.from("content_items").select("id,title,slug,draft,version,published_version,status").eq("type", "setting").eq("slug", "site").maybeSingle(),
    sb.from("content_published").select("data,title,slug").eq("type", "setting").eq("slug", "site").maybeSingle(),
    readAll<{ id: string; title: string; draft: Record<string, unknown> | null }>((a, b) => sb.from("content_items").select("id,title,draft").eq("type", "technology").neq("status", "archived").order("title", { ascending: true }).range(a, b)),
    readAll<{ item_id: string; data: Record<string, unknown> | null }>((a, b) => sb.from("content_published").select("item_id,data").eq("type", "technology").order("item_id", { ascending: true }).range(a, b)),
  ]);
  const work = resolveTechTags((st?.draft as Record<string, unknown> | undefined)?.technology_tags);
  const liveTags = resolveTechTags((live?.data as Record<string, unknown> | undefined)?.technology_tags);
  const pubById = new Map(pubs.rows.map((r) => [r.item_id, r.data ?? {}]));
  const counts = techTagCounts(liveTags, work, techs.rows.map((t) => ({ draftTags: t.draft?.tags, liveTags: pubById.has(t.id) ? pubById.get(t.id)!.tags ?? [] : null })));
  const usedBy = (key: string) => techs.rows.filter((t) => Array.isArray(t.draft?.tags) && (t.draft!.tags as unknown[]).includes(key)).map((t) => ({ id: t.id, title: t.title }));
  const rows: TagRow[] = counts.map((c) => ({ ...c, retired: c.state === "retired", liveLabel: liveTags.find((l) => l.key === c.key)?.label, usedBy: usedBy(c.key) }));
  const untagged = techs.rows.filter((t) => !Array.isArray(t.draft?.tags) || (t.draft!.tags as unknown[]).length === 0).length;
  const pending = !!st && (st.status !== "published" || st.published_version !== st.version);
  const complete = techs.complete && pubs.complete;
  const changes = listChanges(work, liveTags);
  const comparison = st ? compareDraftLive(TYPE_DEFS.setting, { title: st.title, slug: st.slug, data: (st.draft ?? {}) as Record<string, unknown> }, { title: live?.title ?? st.title, slug: live?.slug ?? st.slug, data: (live?.data ?? {}) as Record<string, unknown> }) : null;
  const split = comparison ? splitSettingsChanges(comparison.changes, ["technology_tags"]) : { related: [], unrelated: [] };
  const changedKeys = new Set(changes.filter((c) => c.what !== "added").map((c) => c.key));
  const affected = techs.rows.filter((t) => Array.isArray(t.draft?.tags) && (t.draft!.tags as unknown[]).some((k) => typeof k === "string" && changedKeys.has(k))).map((t) => ({ id: t.id, title: t.title }));
  return (
    <>
      <div className="adm-head">
        <div>
          <p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / Technology tags</p>
          <h1>Technology tags</h1>
          <p>Secondary labels for technologies, such as Sports, Photography or Simulation. A technology keeps one category and can carry several tags. Visitors search and filter the Technologies page by them.</p>
        </div>
        <div className="adm-actions"><Link className="adm-btn" href="/admin/content/technology">Technologies</Link></div>
      </div>
      {!complete && <p className="adm-alert adm-alert-warn" role="status">Part of the technology list could not be read, so the counts below may be too low.</p>}
      {st && <p className="adm-help">Publishing Site settings includes all pending changes, not just this list. <Link href={`/admin/content/setting/${st.id}?compare=1`}>Review settings together</Link></p>}
      {!st && <p className="adm-alert adm-alert-warn" role="status">Site settings has not been saved in the CMS yet, so tags cannot be stored. Open <Link href="/admin/content/setting">Site settings</Link>, save it once, then return here.</p>}
      {st && <SettingsDependency settingsId={st.id} listName="technology tags" noun="technologies" listChanges={changes} unrelated={split.unrelated} affected={affected} settingsPublished={!!live} complete={complete} />}
      {st && <TagManager rows={rows} version={st.version} settingsId={st.id} pending={pending} untagged={untagged} total={techs.rows.length} />}
    </>
  );
}
