import type { Metadata } from "next";
import Link from "next/link";
import { requireStaffPage } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { readAll } from "@/lib/cms/media-list";
import { PROJECT_TYPE_OPTS } from "@/lib/cms/schema";
import { resolveTechCategories, resolveTechTags } from "@/content/technologies";
import { finderReadiness, resolveFinder, techFit, type FinderTech } from "@/lib/finder";
import { finderView } from "@/lib/cms/feature-visibility";
import { FeatureVisibility } from "@/components/admin/FeatureVisibility";
import { FinderLab, type LabTech } from "@/components/admin/FinderLab";

export const metadata: Metadata = { title: "Finder preview and suitability" };

type D = Record<string, unknown>;
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const toTech = (slug: string, title: string, d: D): FinderTech => ({ slug, name: title, category: typeof d.category === "string" ? d.category : "", tags: strs(d.tags), eventTypes: strs(d.event_types), fit: techFit(d, strs(d.pairs_with), strs(d.avoid_with)) });

/**
 * Where the Finder is checked BEFORE it is switched on: the same recommendation rules as the public page (lib/finder.ts), run either on
 * what is published or on the working copies, with every reason and every exclusion shown; and one table to record what each
 * technology suits without opening forty editors. Nothing on this page publishes anything.
 */
export default async function FinderAdmin() {
  await requireStaffPage();
  const sb = await supabaseUser();
  if (!sb) return <p className="adm-alert adm-alert-error" role="alert">The CMS is not connected to its database.</p>;
  const [{ data: fItem }, { data: fLive }, { data: site }, techs, pubs] = await Promise.all([
    sb.from("content_items").select("id,draft,status,version,published_version").eq("type", "finder").eq("slug", "experience-finder").maybeSingle(),
    sb.from("content_published").select("data").eq("type", "finder").eq("slug", "experience-finder").maybeSingle(),
    sb.from("content_items").select("draft").eq("type", "setting").eq("slug", "site").maybeSingle(),
    readAll<{ id: string; title: string; slug: string; status: string; version: number; draft: D | null }>((a, b) => sb.from("content_items").select("id,title,slug,status,version,draft").eq("type", "technology").neq("status", "archived").order("sort_order", { ascending: true }).order("title", { ascending: true }).range(a, b)),
    readAll<{ item_id: string; slug: string; title: string; data: D | null }>((a, b) => sb.from("content_published").select("item_id,slug,title,data").eq("type", "technology").order("sort_order", { ascending: true }).order("title", { ascending: true }).range(a, b)),
  ]);
  const work = resolveFinder(fItem?.draft as D | undefined);
  const live = fLive ? resolveFinder(fLive.data as D) : null;
  const liveTechs = pubs.rows.map((r) => toTech(r.slug, r.title, r.data ?? {}));
  const workTechs = techs.rows.map((r) => toTech(r.slug, r.title, r.draft ?? {}));
  const liveReady = finderReadiness(live, liveTechs, !!fLive);
  const workReady = finderReadiness(work, workTechs, true);
  const sd = (site?.draft ?? {}) as D;
  const labels = {
    categories: Object.fromEntries(resolveTechCategories(sd.technology_categories).map((c) => [c.key, c.label])),
    tags: Object.fromEntries(resolveTechTags(sd.technology_tags).map((t) => [t.key, t.label])),
    projectTypes: Object.fromEntries(PROJECT_TYPE_OPTS.map((o) => [o.value, o.label])),
  };
  const view = finderView({ record: fItem ? { status: fItem.status, version: fItem.version, publishedVersion: fItem.published_version } : null, live: fLive ? live : null, liveTechs, workTechs });
  const rows: LabTech[] = techs.rows.map((r) => ({ id: r.id, version: r.version, status: r.status, slug: r.slug, title: r.title, category: typeof r.draft?.category === "string" ? r.draft.category : "", fit_events: strs(r.draft?.fit_events), fit_objectives: strs(r.draft?.fit_objectives), fit_preferences: strs(r.draft?.fit_preferences), fit_spaces: strs(r.draft?.fit_spaces) }));
  const pendingFinder = !!fItem && (fItem.status !== "published" || fItem.published_version !== fItem.version);
  return (
    <>
      <div className="adm-head">
        <div>
          <p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / Finder preview and suitability</p>
          <h1>Finder preview and suitability</h1>
          <p>Check what the Experience Finder would recommend before visitors see it, and record what each technology suits. Nothing here publishes anything.</p>
        </div>
        <div className="adm-actions">{fItem ? <Link className="adm-btn" href={`/admin/content/finder/${fItem.id}`}>Edit questions and answers</Link> : <Link className="adm-btn adm-btn-primary" href="/admin/content/finder/new">Create the Experience Finder record</Link>}</div>
      </div>
      {!(techs.complete && pubs.complete) && <p className="adm-alert adm-alert-warn" role="alert">Not every technology could be read; the figures below may be incomplete. Reload the page.</p>}
      <FeatureVisibility view={view} editHref={fItem ? `/admin/content/finder/${fItem.id}` : "/admin/content/finder/new"} editLabel={fItem ? "Open the Finder record" : "Create the Finder record"} />
      <section className="adm-card" aria-labelledby="fr-h" data-finder-readiness={liveReady.ready ? "ready" : "off"}>
        <h2 id="fr-h">Is the Finder public?</h2>
        <p>{fItem ? "Working copy available" : "No saved configuration found. The preview can use defaults."} · <Link href="/admin/content/finder">Review configuration</Link> · <Link href="/admin/content/build_stage">Review Inside the Build stages separately</Link></p>
        <p style={{ marginTop: 8 }}><span className="adm-badge" data-s={liveReady.ready ? "published" : "draft"}>{liveReady.ready ? "Public: /experience-finder is live" : "Not public"}</span></p>
        {!liveReady.ready && <ul style={{ margin: "10px 0 0", paddingLeft: 18 }} data-finder-blockers>{liveReady.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
        <p className="adm-help" style={{ marginTop: 10 }}>Published now: {liveReady.coverage.withData} of {liveReady.coverage.technologies} technologies carry suitability information ({liveReady.coverage.events} for kinds of project, {liveReady.coverage.objectives} for objectives, {liveReady.coverage.preferences} for kind of experience, {liveReady.coverage.spaces} for space sizes).</p>
        <p className="adm-help" style={{ marginTop: 4 }} data-finder-work>Working copies: {workReady.coverage.withData} of {workReady.coverage.technologies}. {workReady.ready ? "If everything were published as it stands, the Finder would be public." : `If everything were published as it stands, the Finder would still be off: ${workReady.blockers.join(" ")}`}{pendingFinder ? " The Finder record has unpublished changes." : ""}</p>
        {workReady.notes.length > 0 && <details style={{ marginTop: 8 }}><summary>{workReady.notes.length} answer{workReady.notes.length === 1 ? "" : "s"} with no technology recorded (working copies)</summary><ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>{workReady.notes.map((n) => <li key={n}>{n}</li>)}</ul></details>}
      </section>
      <FinderLab work={work} live={live} workTechs={workTechs} liveTechs={liveTechs} labels={labels} rows={rows} />
    </>
  );
}
