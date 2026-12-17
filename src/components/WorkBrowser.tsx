"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Region3 } from "@/content/projects";
import { countryId, countryName, inRegion } from "@/content/countries";
import { industryOf } from "@/lib/cms/dictionary";
import { EMPTY_WORK_FILTERS, featuredFirst, matchesWork, readWorkFilters, sectorKey, sectorOptions, writeWorkFilters, type WorkFilters, type WorkParam } from "@/lib/listing";
import { useContent } from "./ContentProvider";
import { PreviewProvider } from "./video/PreviewProvider";
import { CardMedia } from "./video/CardMedia";
import "./work.css";

const REGION_LABEL: Record<Region3, string> = { uae: "UAE", ksa: "Saudi Arabia", europe: "Europe", international: "International" };
const FILTER_LABEL: Record<WorkParam, string> = { q: "Search", sector: "Industry", region: "Region", country: "Country", tech: "Technology", type: "Project type", year: "Year" };
interface Opt { key: string; label: string }

// The address is the one record of the chosen filters. This small store re-reads it on Back/Forward and whenever a filter writes to it.
const CHANGED = "enginious:work-filters";
const subscribe = (fn: () => void) => { window.addEventListener("popstate", fn); window.addEventListener(CHANGED, fn); return () => { window.removeEventListener("popstate", fn); window.removeEventListener(CHANGED, fn); }; };
const readSearch = () => window.location.search;
const noSearch = () => ""; // the prerendered page is the unfiltered list; the address is applied once the page is live

/** Tells the store about address changes made by the router itself (a link to /work while a filter is on). Renders nothing. */
function AddressWatch() {
  const key = useSearchParams().toString();
  useEffect(() => { window.dispatchEvent(new Event(CHANGED)); }, [key]);
  return null;
}

/**
 * The Work listing with its filters: region (chips), then one compact row: search, industry, country, technology, project type and year.
 * A project in several countries is listed once and matches each of its countries; UAE and Saudi Arabia also count for their region.
 * Only values that exist in the published projects are offered, and a filter with fewer than two values is not shown at all.
 * The filters live in the query string (q, sector, region, country, tech, type, year), so a view can be shared and Back/Forward work.
 */
export function WorkBrowser({ typeLabels = {} }: { /** Project type value -> label (from the CMS schema, passed by the server page). */ typeLabels?: Record<string, string> }) {
  const { projects: PROJECTS, techBySlug, industries, imageById } = useContent();
  const search = useSyncExternalStore(subscribe, readSearch, noSearch);
  const uid = useId();
  const [open, setOpen] = useState(false);

  const rows = useMemo(() => featuredFirst(PROJECTS).map((p) => ({ p, facets: { ...p, techNames: p.technologies.map((s) => techBySlug(s)?.name ?? "").filter(Boolean) } })), [PROJECTS, techBySlug]);

  // Options come from the published projects only. Fewer than two values: the filter is not offered.
  const options = useMemo(() => {
    const atLeastTwo = (o: Opt[]) => (o.length > 1 ? o : []);
    const used = new Set(PROJECTS.flatMap((p) => p.technologies));
    const types = new Set(PROJECTS.map((p) => p.projectType).filter((t): t is string => !!t));
    const years = [...new Set(PROJECTS.map((p) => p.year).filter((y) => y > 0))].sort((a, b) => b - a);
    return {
      sector: atLeastTwo(sectorOptions(PROJECTS.map((p) => p.sector))),
      region: atLeastTwo((Object.keys(REGION_LABEL) as Region3[]).filter((r) => PROJECTS.some((p) => inRegion(p, r))).map((r) => ({ key: r, label: REGION_LABEL[r] }))),
      country: atLeastTwo([...new Set(PROJECTS.flatMap((p) => p.countries ?? []))].map((id) => ({ key: id, label: countryName(id) })).sort((a, b) => a.label.localeCompare(b.label))),
      tech: atLeastTwo([...used].map((s) => techBySlug(s)).filter((t): t is NonNullable<typeof t> => !!t).map((t) => ({ key: t.slug, label: t.name })).sort((a, b) => a.label.localeCompare(b.label))),
      type: atLeastTwo([...Object.keys(typeLabels).filter((t) => types.has(t)), ...[...types].filter((t) => !(t in typeLabels))].map((t) => ({ key: t, label: typeLabels[t] ?? t }))),
      year: atLeastTwo(years.map((y) => ({ key: String(y), label: String(y) }))),
    } satisfies Record<Exclude<WorkParam, "q">, Opt[]>;
  }, [PROJECTS, techBySlug, typeLabels]);

  // What the address asks for, limited to what is on offer (a stale or mistyped value is ignored rather than emptying the page).
  const f = useMemo(() => {
    const raw = readWorkFilters(search);
    const out: WorkFilters = { ...EMPTY_WORK_FILTERS, q: raw.q };
    for (const k of ["sector", "region", "country", "tech", "type", "year"] as const) { // Older links keep working: a country by any known name ("KSA", "United Arab Emirates"), an industry by an earlier name or spelling.
      const v = k === "country" ? countryId(raw[k]) || raw[k] : k === "sector" ? sectorKey(industryOf(raw[k], industries)?.label ?? raw[k]) : raw[k]; if (options[k].some((o) => o.key === v)) out[k] = v; }
    return out;
  }, [search, options, industries]);

  // The search box keeps its own text while typing (the address holds the trimmed value) and follows the address on Back/Forward.
  const [text, setText] = useState("");
  const [seenQ, setSeenQ] = useState("");
  if (f.q !== seenQ) { setSeenQ(f.q); if (f.q !== text.trim()) setText(f.q); }

  const write = (next: WorkFilters, how: "push" | "replace") => {
    const url = new URL(window.location.href);
    const qs = writeWorkFilters(url.search, next);
    if (qs === url.search) return;
    url.search = qs;
    if (how === "push") window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
    window.dispatchEvent(new Event(CHANGED));
  };
  const set = (k: WorkParam, v: string) => write({ ...f, [k]: v }, "push");
  const reset = () => { setText(""); write(EMPTY_WORK_FILTERS, "push"); };

  const list = rows.filter((r) => matchesWork(r.facets, f)).map((r) => r.p);
  const labelOf = (k: Exclude<WorkParam, "q">, v: string) => options[k].find((o) => o.key === v)?.label ?? v;
  // Feedback when the result changes: the cards settle in briefly (not on first paint, not for reduced motion).
  const grid = useRef<HTMLUListElement>(null);
  const sig = list.map((p) => p.slug).join(",");
  const lastSig = useRef<string | null>(null);
  useEffect(() => {
    const first = lastSig.current === null, same = lastSig.current === sig;
    lastSig.current = sig;
    if (first || same || !grid.current?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    grid.current.animate([{ opacity: 0.35, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" });
  }, [sig]);
  const active = (["q", "sector", "region", "country", "tech", "type", "year"] as const).filter((k) => f[k]).map((k) => ({ k, text: k === "q" ? `“${f.q}”` : labelOf(k, f[k]) }));
  const selects = (["sector", "country", "tech", "type", "year"] as const).filter((k) => options[k].length > 0);
  const inSelects = selects.filter((k) => f[k]).length;

  // The large opening card is used only when its project has a picture or a video; an empty panel is never enlarged.
  const lead = list[0];
  const leadHasPicture = !!lead && (!!lead.video || [lead.cover, ...(lead.media ?? [])].some((id) => !!id && !!imageById(id)));
  return (
    <>
      <Suspense fallback={null}><AddressWatch /></Suspense>
      {PROJECTS.length > 0 && (
      <div className="wk-filters" role="search" aria-label="Find projects">
        {options.region.length > 0 && (
          <div role="group" aria-label="Filter by region" className="wk-chips" data-work-filter="region">
            <button type="button" className="chip" aria-pressed={!f.region} data-value="" onClick={() => set("region", "")}>All regions</button>
            {options.region.map((r) => <button key={r.key} type="button" className="chip" aria-pressed={f.region === r.key} data-value={r.key} onClick={() => set("region", r.key)}>{r.label}</button>)}
          </div>
        )}
        <div className="wk-bar" data-selects={selects.length}>
          <div className="wk-search">
            <label className="wk-label" htmlFor={`${uid}-q`}>Search projects</label>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input id={`${uid}-q`} className="input" type="search" data-work-search value={text} maxLength={80} placeholder="Title, client, event, place or technology" autoComplete="off" enterKeyHint="search"
              onChange={(e) => { setText(e.target.value); write({ ...f, q: e.target.value.trim() }, "replace"); }} />
          </div>
          {selects.length > 0 && (
            <div>
              <button type="button" className="chip wk-more-btn" aria-expanded={open} aria-controls={`${uid}-more`} onClick={() => setOpen((o) => !o)}>Filters{inSelects > 0 ? ` (${inSelects})` : ""} <span aria-hidden="true">{open ? "−" : "+"}</span></button>
              <div id={`${uid}-more`} className="wk-selects" data-open={open ? "1" : "0"}>
                {selects.map((k) => (
                  <div key={k}>
                    <label className="wk-label" htmlFor={`${uid}-${k}`}>{FILTER_LABEL[k]}</label>
                    <select id={`${uid}-${k}`} className="select" data-work-filter={k} data-on={f[k] ? "1" : "0"} value={f[k]} onChange={(e) => set(k, e.target.value)}>
                      <option value="">{k === "sector" ? "All industries" : k === "country" ? "All countries" : k === "tech" ? "All technologies" : k === "type" ? "All project types" : "All years"}</option>
                      {options[k].map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        {active.length > 0 && (
          <ul className="wk-active" aria-label="Active filters" data-work-active>
            {active.map(({ k, text: t }) => (
              <li key={k}><button type="button" className="chip" data-work-remove={k} aria-label={`Remove filter: ${FILTER_LABEL[k]} ${t}`} onClick={() => { if (k === "q") setText(""); set(k, ""); }}>{FILTER_LABEL[k]}: {t} <span aria-hidden="true">×</span></button></li>
            ))}
            <li><button type="button" className="wk-clear" data-work-clear onClick={reset}>Clear all</button></li>
          </ul>
        )}
      </div>
      )}
      <p className="muted wk-count" role="status" data-work-count>{list.length} project{list.length === 1 ? "" : "s"}{active.length > 0 && PROJECTS.length > 0 ? ` of ${PROJECTS.length}` : ""}</p>
      {list.length === 0 && (
        <div className="panel" style={{ padding: "clamp(20px, 3vw, 32px)", display: "grid", gap: 12, justifyItems: "start" }} data-empty data-work-empty>
          <h2 style={{ fontSize: "1.3rem" }}>{PROJECTS.length === 0 ? "Projects are being added." : "No projects match these filters."}</h2>
          {PROJECTS.length > 0 && <p className="muted">Nothing is listed yet for {active.map((a) => `${FILTER_LABEL[a.k].toLowerCase()} ${a.text}`).join(" + ")}. Remove a filter above, try a shorter search, or see everything.</p>}
          {PROJECTS.length > 0 ? (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={reset}>Show all {PROJECTS.length} projects</button>
              <Link href="/contact" className="btn">Ask us about a similar project →</Link>
            </div>
          ) : <Link href="/contact" className="btn">Tell us about your project →</Link>}
        </div>
      )}
      <PreviewProvider>
      <h2 className="sr-only">Projects</h2>
      <ul className="tech-grid wk-grid" ref={grid} data-lead={active.length === 0 && list.length > 3 && leadHasPicture ? "1" : undefined}>
        {list.map((p) => {
          const techs = p.technologies.map((s) => techBySlug(s)).filter((t): t is NonNullable<typeof t> => !!t);
          return (
            <li key={p.slug} id={p.slug} className="wcard" data-vcard data-work-card={p.slug}>
              <div className="wcard-media">
                <CardMedia id={`work-${p.slug}`} title={p.title} video={p.video} cover={p.cover} media={p.media} panel={{ eyebrow: p.sector || undefined, text: p.location || p.title }} />
                {p.caseStudy && <span className="wcard-flag">Case study</span>}
              </div>
              <div className="wcard-body">
                <p className="eyebrow">{[p.location, p.year > 0 ? p.year : ""].filter(Boolean).join(" · ")}</p>
                <h3><Link href={`/work/${p.slug}`} className="wcard-link">{p.title}</Link></h3>
                {p.client && <p className="wcard-client">Client: {p.client}</p>}
                <p className="wcard-sum">{p.summary}</p>
                {techs.length > 0 && (
                  <p className="wcard-tech">
                    {techs.slice(0, 3).map((t) => <Link key={t.slug} href={`/technologies/${t.slug}`} className="chip">{t.name}</Link>)}
                    {techs.length > 3 && <span className="wcard-more">+{techs.length - 3} more</span>}
                  </p>
                )}
                <p className="wcard-go" aria-hidden="true">{p.caseStudy ? "Read case study →" : "View project →"}</p>
              </div>
            </li>
          );
        })}
      </ul>
      </PreviewProvider>
    </>
  );
}
