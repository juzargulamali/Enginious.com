"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { MAP } from "@/content/map";
import { PLACES_DATA, type Place } from "@/content/places";
import { mapGroup, mapPoint } from "@/content/mapProject";
import { matchLevel, norm } from "@/content/mapMatch";
import { inView, layerOf, selectionFor, viewFor, type Layers, type ViewKey } from "@/content/mapView";
import { hitSize, placeLabels, type LabelItem } from "@/content/mapLabels";
import { useContent } from "./ContentProvider";
import { Photo } from "./Photo";

const VIEWS: { key: ViewKey; label: string }[] = [
  { key: "world", label: "World" },
  { key: "gulf", label: "Gulf" },
  { key: "uae", label: "UAE" },
  { key: "europe", label: "Europe" },
];
const W = MAP.width, H = MAP.height;
const RM = "(prefers-reduced-motion: reduce)";
const subRM = (cb: () => void) => { const m = window.matchMedia(RM); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };
const useReducedMotion = () => useSyncExternalStore(subRM, () => window.matchMedia(RM).matches, () => false);
const P = (id: string): [number, number] => {
  const p = (MAP.points as Record<string, readonly [number, number]>)[id];
  return [(p[0] / 100) * W, (p[1] / 100) * H];
};

/** A gentle curve between two real map points, as an SVG path in map units. Illustrative: it joins coordinates, it is not a route. */
function curve(a: [number, number], b: [number, number], bend: number): string {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
  const cx = mx + dy * bend, cy = my - dx * bend;
  return `M${a[0].toFixed(1)} ${a[1].toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
}
const DETAIL = MAP.detail as Record<"gulf" | "europe", { x: number; y: number; w: number; h: number }>;
const detailOf = (view: ViewKey): "gulf" | "europe" | null => (view === "gulf" || view === "uae" ? "gulf" : view === "europe" ? "europe" : null);
const TECH_FOLD = 8, PROJECT_FOLD = 2;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The technologies used at a place: a first handful, then all of them on request. Remounted per place, so it always opens folded. */
function PlaceTechs({ techs }: { techs: { slug: string; name: string }[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? techs : techs.slice(0, TECH_FOLD);
  return (
    <div className="pm-techs" data-map-techs data-total={techs.length}>
      <p className="eyebrow">Technologies used here · {techs.length}</p>
      <ul id="pm-tech-list">{shown.map((t) => <li key={t.slug}><Link className="chip" href={`/technologies/${t.slug}`}>{t.name}</Link></li>)}</ul>
      {techs.length > TECH_FOLD && <button type="button" className="pm-more" data-map-techs-more aria-expanded={all} aria-controls="pm-tech-list" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `View all ${techs.length} technologies`}</button>}
    </div>
  );
}

/**
 * Two layers on real geography: OFFICES (solid diamonds) and PROJECT LOCATIONS (rings; dashed when only the country is known).
 * Markers are real buttons (keyboard + screen readers) and every place also appears in a readable list below the map.
 * Intro: offices appear first, then project locations, once, when the map scrolls into view; then it is all user control.
 */
export function PlacesMap({ head }: { head?: ReactNode }) {
  const { projectBySlug, projects, mapPlaces, techBySlug, imageById } = useContent();
  // Built-in places plus the ones added in Site settings. Each place lists the recorded projects and every published project whose Location mentions it,
  // so projects added in the CMS appear on the map without a code change.
  const { places, pos } = useMemo(() => {
    const positions: Record<string, [number, number]> = {};
    for (const id of Object.keys(MAP.points)) positions[id] = [...(MAP.points as Record<string, readonly [number, number]>)[id]] as [number, number];
    const extra: Place[] = mapPlaces
      .filter((m) => !PLACES_DATA.some((p) => p.id === m.id || norm(p.name) === norm(m.name)))
      .map((m) => { positions[m.id] = mapPoint(m.lon, m.lat); return { id: m.id, name: m.name, country: m.country, precision: m.precision, project: true, group: mapGroup(m.lon, m.lat) }; });
    const extras: Record<string, string[]> = Object.fromEntries(mapPlaces.map((m) => [m.id, m.aliases ?? []]));
    const all = [...PLACES_DATA, ...extra].map((p) => {
      // From the published Locations only, so editing a project's Location moves it on the map. A Location that names only the country
      // ("Qatar") is kept as country-level evidence under that country's pin and labelled as such, never shown as the city.
      const evidence = p.project ? projects.flatMap((x) => { const level = matchLevel(p, x.location, extras[p.id]); return level ? [{ slug: x.slug, level }] : []; }) : [];
      return { ...p, evidence };
    });
    return { places: all, pos: positions };
  }, [mapPlaces, projects]);
  const OFFICES = places.filter((p) => p.office);
  const PROJECT_PLACES = places.filter((p) => p.project);
  const root = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>("dubai");
  const [panelOpen, setPanelOpen] = useState(true); // the right rail; closed, the map and its controls use the full width
  const [summaryFor, setSummaryFor] = useState<string | null>(null); // narrow screens: the place whose summary shows its detail on request; any other selection starts compact
  const summaryOpen = summaryFor !== null && summaryFor === sel;
  const [pickTick, setPickTick] = useState(0);
  const railFocus = useRef(false); // a place picked from the list on a narrow screen: the rail is above the list, so focus follows it
  const initiator = useRef<HTMLElement | null>(null); // what opened the rail, so closing it puts focus back there
  const [view, setView] = useState<ViewKey>("world");
  const [layers, setLayers] = useState<Layers>({ offices: true, projects: true });
  const reduced = useReducedMotion();
  const [introStage, setStage] = useState<0 | 1 | 2>(0); // 0 nothing yet, 1 offices, 2 offices + projects
  const stage = reduced ? 2 : introStage;
  // The frame's size in pixels: labels are placed, and click targets sized, for the map as it is actually drawn.
  const [frame, setFrame] = useState({ w: 760, h: (760 * H) / W });
  const [seenDetail, setSeenDetail] = useState<{ gulf: boolean; europe: boolean }>({ gulf: false, europe: false });
  const [allProjects, setAllProjects] = useState(false);

  useEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(".pm-frame");
    if (!el) return;
    const measure = () => { const w = el.clientWidth, h = el.clientHeight; if (w && h) setFrame((f) => (Math.abs(f.w - w) < 1 && Math.abs(f.h - h) < 1 ? f : { w, h })); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    if (window.matchMedia(RM).matches) return () => ro.disconnect();
    let t2 = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      setStage(1);
      t2 = window.setTimeout(() => setStage(2), 1500);
    }, { threshold: 0.35 });
    io.observe(el);
    return () => { ro.disconnect(); io.disconnect(); window.clearTimeout(t2); };
  }, []);

  const v = MAP.views[view];
  const k = Math.min(100 / v.w, 100 / v.h);
  const tx = 50 - (v.x + v.w / 2) * k;
  const ty = 50 - (v.y + v.h / 2) * k;
  const place = places.find((p) => p.id === sel); // none: the panel shows a neutral overview

  // Figures for what the map is showing. In the World view they are worldwide; in a regional view they count only the places inside
  // that view and say so. A project that matches several pins (its city and its country) is counted once.
  const totals = useMemo(() => {
    const scope = view === "world" ? places : places.filter((p) => inView(pos[p.id], MAP.views[view]));
    const slugs = new Set<string>();
    for (const p of scope) for (const e of p.evidence) slugs.add(e.slug);
    return { projects: slugs.size, withProjects: scope.filter((p) => p.evidence.length).length, delivery: scope.filter((p) => p.project).length, offices: scope.filter((p) => p.office).length };
  }, [places, pos, view]);
  const scopeLabel = view === "world" ? "Worldwide" : `In the ${VIEWS.find((x) => x.key === view)!.label} view`;

  // Every marker that is drawn inside the frame, in frame pixels; then where its label goes (or that it has none) and how large its
  // click target may be. Offices and the selected place come first; a label that has no free side is left out (content/mapLabels.ts).
  const labelText = (p: Place) => (p.office ? `${p.name} · ${p.office.role === "hq" ? "HQ" : "Branch"}` : p.name);
  const { sides, hits } = useMemo(() => {
    const charW = frame.w < 520 ? 6.7 : 7.4; // monospace label: 10px on phones, 11px otherwise, with letter spacing
    const items: LabelItem[] = [];
    for (const p of places) {
      const drawn = (p.office ? layers.offices && stage >= 1 : layers.projects && stage >= 2);
      const x = ((pos[p.id][0] * k + tx) / 100) * frame.w, y = ((pos[p.id][1] * k + ty) / 100) * frame.h;
      if (!drawn || x < 0 || y < 0 || x > frame.w || y > frame.h) continue;
      // The World view is crowded: only offices, the selected place and far-off places with published projects ask for a standing label there.
      const wants = view !== "world" || !!p.office || (p.evidence.length > 0 && p.group === "world");
      items.push({ id: p.id, x, y, w: labelText(p).length * charW + (p.id === sel ? 18 : 4), priority: (p.office ? (p.office.role === "hq" ? 120 : 100) : 10) + Math.min(40, p.evidence.length * 4), force: p.id === sel, wants });
    }
    return { sides: placeLabels(items, frame), hits: hitSize(items) };
  }, [places, pos, layers, stage, k, tx, ty, frame, sel, view]);

  // Zoom, markers, details and the pressed list item always describe the same place. Changing the view or a layer keeps the selection
  // only while its marker is still drawn; picking a place (marker or list) brings its marker into view and switches its layer on.
  const see = (nv: ViewKey) => { const d = detailOf(nv); if (d) setSeenDetail((x) => (x[d] ? x : { ...x, [d]: true })); };
  const show = (nextView: ViewKey, nextLayers: Layers) => { see(nextView); setView(nextView); setLayers(nextLayers); setSel(selectionFor(sel, places, pos, MAP.views[nextView], nextLayers)); };
  const atStart = view === "world" && sel === "dubai" && layers.offices && layers.projects;
  const reset = () => { setAllProjects(false); setPanelOpen(true); setSummaryFor(null); setView("world"); setLayers({ offices: true, projects: true }); setSel("dubai"); };
  // Arrow keys move between the markers that are drawn, west to east; Escape returns to the opening view.
  const onKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const from = (e.target as HTMLElement).closest<HTMLElement>(".pm-mk");
    if (!dir || !from) return;
    const marks = [...e.currentTarget.querySelectorAll<HTMLElement>(".pm-mk")].filter((m) => m.offsetParent !== null && getComputedStyle(m).visibility !== "hidden").sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left));
    const next = marks[(marks.indexOf(from) + dir + marks.length) % marks.length];
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.click();
  };
  const closePanel = () => {
    const placeId = sel;
    setPanelOpen(false); setSel(null); setSummaryFor(null); setAllProjects(false);
    // Focus goes back to what opened the rail if that is still there and can take focus; otherwise to the same place in the list, its marker, or the view buttons.
    const usable = (el: HTMLElement | null | undefined) => (el && el.isConnected && el.offsetParent !== null && getComputedStyle(el).visibility !== "hidden" ? el : null);
    requestAnimationFrame(() => {
      const r = root.current;
      (usable(initiator.current) ?? usable(r?.querySelector<HTMLElement>(`.pm-li[data-place="${placeId}"]`)) ?? usable(r?.querySelector<HTMLElement>(`.pm-mk[data-place="${placeId}"]`)) ?? r?.querySelector<HTMLElement>(".pm-chips button"))?.focus();
    });
  };
  // Escape closes the rail first; with the rail already closed it returns the map to its opening view.
  const onRootKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (panelOpen && sel) { e.preventDefault(); closePanel(); } else if (!atStart) { e.preventDefault(); reset(); }
  };
  const pick = (id: string, from?: HTMLElement | null) => {
    const p = places.find((x) => x.id === id);
    if (!p) return;
    initiator.current = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setPanelOpen(true);
    setSel(id);
    setSummaryFor(null);
    setAllProjects(false);
    setPickTick((t) => t + 1);
    railFocus.current = !!from?.classList.contains("pm-li") && window.matchMedia("(max-width: 900px)").matches;
    const nv = viewFor(p, pos[id], view, MAP.views);
    see(nv);
    setView(nv);
    setLayers((l) => ({ ...l, [layerOf(p)]: true }));
  };

  const detail = detailOf(view);
  const evid = place ? place.evidence.map((e) => ({ ...e, p: projectBySlug(e.slug) })).filter((e): e is typeof e & { p: NonNullable<typeof e.p> } => !!e.p) : [];
  const picOf = (p: { cover?: string; media?: string[] }) => [p.cover, ...(p.media ?? [])].find((id) => id && imageById(id));
  const lead = evid.find((e) => picOf(e.p));
  const rest = evid.filter((e) => e !== lead);
  const shownRest = allProjects ? rest : rest.slice(0, PROJECT_FOLD);
  const techs = [...new Set(evid.flatMap((e) => e.p.technologies ?? []))].map((t) => techBySlug(t)).filter((t): t is NonNullable<typeof t> => !!t);

  const open = panelOpen && !!place;
  // On a narrow screen the rail sits between the map and the lists; focus follows a pick made from a list so the visible panel is where the user is.
  useEffect(() => {
    if (!railFocus.current || !open) return;
    railFocus.current = false;
    root.current?.querySelector<HTMLElement>(".pm-panel h3")?.focus();
  }, [open, pickTick]);
  // The compact summary offers "Show details" only when something is actually hidden by it: published projects or an office note.
  const hasDetail = !!place && (evid.length > 0 || !!place.office?.note);
  // The network: fine curves from the headquarters to every other office and to delivery locations outside the Gulf (inside it they would crowd
  // the cluster). Real coordinates, drawn only for markers that are switched on, so layers and the data decide what is joined.
  const hub = places.find((p) => p.office?.role === "hq");
  const links = useMemo(() => {
    if (!hub) return [] as { id: string; d: string }[];
    const from = P(hub.id);
    // In a regional view only the lines that stay inside it are drawn, so a Gulf or UAE view is not crossed by lines to the other side of the world.
    const vw = MAP.views[view];
    if (view !== "world" && !inView(pos[hub.id], vw)) return [];
    return places.filter((p) => p.id !== hub.id && (p.office || p.group !== "gulf")).filter((p) => (p.office ? layers.offices : layers.projects) && pos[p.id] && (view === "world" || inView(pos[p.id], vw))).map((p, i) => {
      const to: [number, number] = [(pos[p.id][0] / 100) * W, (pos[p.id][1] / 100) * H];
      return { id: p.id, d: curve(from, to, (i % 2 ? -1 : 1) * 0.18) };
    });
  }, [hub, places, pos, layers, view]);

  return (
    <div ref={root} className="pm" data-stage={stage} data-view={view} data-offices={layers.offices} data-projects={layers.projects} data-panel={open ? "open" : "closed"} data-trace-scope onKeyDown={onRootKeys}>
      <div className="pm-layout">
                  <div className="pm-head">{head}</div>
          <p className="pm-totals" data-map-totals data-map-scope={view} role="status">
            <span className="pm-scope">{scopeLabel}</span>
            <span><b data-map-offices>{totals.offices}</b> {totals.offices === 1 ? "office" : "offices"}</span>
            <span><b data-map-delivery>{totals.delivery}</b> delivery {totals.delivery === 1 ? "location" : "locations"}</span>
            {totals.projects > 0 && <span><b data-map-projects>{totals.projects}</b> published {totals.projects === 1 ? "project" : "projects"} in <b data-map-with-projects>{totals.withProjects}</b> of them</span>}
          </p>
          <div className="pm-bar">
            <div role="group" aria-label="Map view" className="pm-chips">
              {VIEWS.map((x) => <button key={x.key} type="button" className="chip" data-map-view={x.key} aria-pressed={view === x.key} onClick={() => show(x.key, layers)}>{x.label}</button>)}
            </div>
            <div role="group" aria-label="Map layers" className="pm-chips">
              <button type="button" className="chip" aria-pressed={layers.offices} onClick={() => show(view, { ...layers, offices: !layers.offices })}><i className="key-o" aria-hidden="true" /> Offices</button>
              <button type="button" className="chip" aria-pressed={layers.projects} onClick={() => show(view, { ...layers, projects: !layers.projects })}><i className="key-p" aria-hidden="true" /> Delivery locations</button>
            </div>
            <button type="button" className="chip pm-reset" data-map-reset disabled={atStart} onClick={reset}>Reset view</button>
          </div>

          <div className="pm-frame" onKeyDown={onKeys}>
            <div className="pm-stage" style={{ aspectRatio: `${W} / ${H}`, transform: `translate(${tx}%, ${ty}%) scale(${k})`, ["--k" as string]: k }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="pm-land" src="/art/map-land.svg" alt="" width={W} height={H} decoding="async" loading="lazy" />
              {(["gulf", "europe"] as const).map((d) => seenDetail[d] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={d} className="pm-detail" data-on={detail === d || undefined} src={`/art/map-${d}.svg`} alt="" decoding="async" style={{ left: `${DETAIL[d].x}%`, top: `${DETAIL[d].y}%`, width: `${DETAIL[d].w}%`, height: `${DETAIL[d].h}%` }} />
              ))}
              <svg className="pm-net" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false" data-map-net={links.length}>
                {links.map((l, i) => <path key={l.id} d={l.d} pathLength={1} data-link={l.id} style={{ ["--i" as string]: i }} />)}
              </svg>
              {places.map((p) => {
                const at = pos[p.id];
                const office = !!p.office;
                const side = sides[p.id] ?? null;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="pm-mk"
                    data-place={p.id}
                    data-kind={office ? "office" : p.evidence.length ? "published" : "delivery"}
                    data-precision={p.precision}
                    data-on={sel === p.id || undefined}
                    data-side={side ?? undefined}
                    aria-pressed={sel === p.id}
                    aria-label={`${p.name}${office ? `, ${p.office!.label}` : ""}${p.project ? `, delivery location${p.evidence.length ? `, ${plural(p.evidence.length, "published project", "published projects")}` : ""}` : ""}${p.precision === "country" ? ", country level" : ""}`}
                    style={{ left: `${at[0]}%`, top: `${at[1]}%`, ["--hit" as string]: `${hits[p.id] ?? 28}px` }}
                    onClick={(e) => pick(p.id, e.currentTarget)}
                  >
                    <span className="shape" aria-hidden="true" />
                    <span className="lab" aria-hidden="true">{labelText(p)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {panelOpen && place && (
            <div className="pm-summary" data-map-summary>
              {hasDetail && <button type="button" className="chip" data-map-summary-toggle aria-expanded={summaryOpen} aria-controls="pm-rail" onClick={() => setSummaryFor(summaryOpen ? null : sel)}>{summaryOpen ? "Hide details" : "Show details"}</button>}
              <button type="button" className="chip" onClick={closePanel}>Change place</button>
            </div>
          )}

      {open && place && (
      <aside className="pm-panel" id="pm-rail" aria-label={`${place.name}, details`} key={place.id} data-map-panel={place.id} data-expanded={summaryOpen || undefined}>
        <button type="button" className="pm-close" data-map-close onClick={closePanel}><span aria-hidden="true">×</span> Close</button>
        <p className="eyebrow">{place.country}{place.precision === "country" ? " · country level" : ""}</p>
        <h3 tabIndex={-1}>{place.name}</h3>
        <div className="pm-badges">
          {place.office && <span className="bdg bdg-o"><i className="key-o" aria-hidden="true" />{place.office.label}</span>}
          {place.project && (evid.length > 0
            ? <span className="bdg bdg-p" data-map-kind="published"><i className="key-p" aria-hidden="true" />{plural(evid.length, "published project", "published projects")}</span>
            : <span className="bdg bdg-d" data-map-kind="delivery"><i className="key-d" aria-hidden="true" />Delivery location</span>)}
        </div>
        {place.office?.note && <p className="muted pm-note">{place.office.note}</p>}
        {place.office && (
          <Link href={`/contact?region=${place.office.region}`} className="btn btn-primary">Start a project with this team →</Link>
        )}
        {place.project && evid.length === 0 && !place.office && <Link href="/work" className="btn" data-map-allwork>Browse all our work →</Link>}
        {place.project && evid.length > 0 && (
          <div className="pm-related">
            <p className="eyebrow">Delivered projects · {evid.length}</p>
            {lead && (
              <Link href={`/work/${lead.p.slug}`} className="pm-lead" data-map-project data-pic="" data-media="pending">
                <Photo id={picOf(lead.p)} sizes="(max-width: 900px) 100vw, 420px" label={false} />
                <span className="pm-lead-shade" aria-hidden="true" />
                <span className="pm-lead-tx"><b>{lead.p.title}</b><span>{lead.level === "country" ? `${place.country} · country level · ` : ""}{lead.p.year}{lead.p.caseStudy ? " · Case study" : ""}</span></span>
              </Link>
            )}
            {rest.length > 0 && (
              <ul className="pm-projects" id="pm-project-list">
                {shownRest.map(({ p, level }) => {
                  const pic = picOf(p);
                  return (
                    <li key={p.slug} data-map-project>
                      <Link href={`/work/${p.slug}`} data-pic={pic ? "" : undefined}>
                        {pic && <i className="pm-thumb" data-media="pending" aria-hidden="true"><Photo id={pic} sizes="72px" label={false} /></i>}
                        <b>{p.title}</b>
                        <span>{level === "country" ? `${place.country} · country level · ` : ""}{p.year}{p.caseStudy ? " · Case study" : ""}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {rest.length > PROJECT_FOLD && <button type="button" className="pm-more" data-map-projects-more aria-expanded={allProjects} aria-controls="pm-project-list" onClick={() => setAllProjects((x) => !x)}>{allProjects ? "Show fewer" : `View all ${evid.length} projects`} <span aria-hidden="true">→</span></button>}
            {techs.length > 0 && <PlaceTechs techs={techs} />}
            {evid.some((e) => e.level === "country") && <p className="muted pm-note">Projects marked country level took place elsewhere in {place.country}, not in {place.name} itself.</p>}
          </div>
        )}
      </aside>
      )}

          <ul className="pm-legend" aria-label="Map key">
            <li><i className="key-o" aria-hidden="true" />Office</li>
            <li><i className="key-p" aria-hidden="true" />Delivery location with published projects</li>
            <li><i className="key-d" aria-hidden="true" />Delivery location</li>
            <li><i className="key-pc" aria-hidden="true" />Country level (no city given)</li>
            <li><i className="key-s" aria-hidden="true" />Selected</li>
          </ul>

          <div className="pm-list">
            <div className="pm-offices">
              <h4>Offices</h4>
              <ul>{OFFICES.map((p) => <li key={p.id}><button type="button" className="pm-li" data-place={p.id} aria-pressed={sel === p.id} onClick={(e) => pick(p.id, e.currentTarget)}><i className="key-o" aria-hidden="true" /><span className="pm-nm"><b>{p.name}</b><span>{p.office!.label}</span></span><span className="pm-arrow" aria-hidden="true">→</span></button></li>)}</ul>
            </div>
            <div className="pm-dir">
              <h4>Delivery locations</h4>
              <ul className="pm-cols">{PROJECT_PLACES.map((p) => <li key={p.id}><button type="button" className="pm-li" data-place={p.id} aria-pressed={sel === p.id} onClick={(e) => pick(p.id, e.currentTarget)}><i className={p.precision === "country" ? "key-pc" : p.evidence.length ? "key-p" : "key-d"} aria-hidden="true" /><span className="pm-nm"><b>{p.name}</b><span>{p.precision === "country" ? "Country level" : p.country}</span></span>{p.evidence.length > 0 && <em className="pm-n" aria-label={plural(p.evidence.length, "published project", "published projects")}>{p.evidence.length}</em>}</button></li>)}</ul>
            </div>
          </div>
      </div>
    </div>
  );
}
