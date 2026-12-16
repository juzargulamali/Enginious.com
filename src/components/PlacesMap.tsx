"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MAP } from "@/content/map";
import { PLACES_DATA, type Place } from "@/content/places";
import { mapGroup, mapPoint } from "@/content/mapProject";
import { matchLevel, norm } from "@/content/mapMatch";
import { layerOf, selectionFor, viewFor, type Layers, type ViewKey } from "@/content/mapView";
import { useContent } from "./ContentProvider";
import { Trace } from "@/components/neon/Trace";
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

/**
 * Two layers on real geography: OFFICES (solid diamonds) and PROJECT LOCATIONS (rings; dashed when only the country is known).
 * Markers are real buttons (keyboard + screen readers) and every place also appears in a readable list below the map.
 * Intro: offices appear first, then project locations, once, when the map scrolls into view; then it is all user control.
 */
export function PlacesMap() {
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
  const [view, setView] = useState<ViewKey>("world");
  const [layers, setLayers] = useState<Layers>({ offices: true, projects: true });
  const reduced = useReducedMotion();
  const [introStage, setStage] = useState<0 | 1 | 2>(0); // 0 nothing yet, 1 offices, 2 offices + projects
  const stage = reduced ? 2 : introStage;
  // Totals come from the published records: a project that matches several pins (its city and its country) is counted once.
  const totals = useMemo(() => {
    const slugs = new Set<string>();
    for (const p of places) for (const e of p.evidence) slugs.add(e.slug);
    return { projects: slugs.size, locations: places.filter((p) => p.evidence.length).length, offices: places.filter((p) => p.office).length };
  }, [places]);

  useEffect(() => {
    const el = root.current?.querySelector(".pm-frame");
    if (!el) return;
    if (window.matchMedia(RM).matches) return;
    let t2 = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      setStage(1);
      t2 = window.setTimeout(() => setStage(2), 1500);
    }, { threshold: 0.35 });
    io.observe(el);
    return () => { io.disconnect(); window.clearTimeout(t2); };
  }, []);

  const v = MAP.views[view];
  const k = Math.min(100 / v.w, 100 / v.h);
  const tx = 50 - (v.x + v.w / 2) * k;
  const ty = 50 - (v.y + v.h / 2) * k;
  const place = places.find((p) => p.id === sel); // none: the panel shows a neutral overview
  // World view is crowded around the Gulf, so only the selected place is named there (everything is in the list below).
  const showLabel = (p: Place) => p.id === sel || (view === "world" ? p.id === "poland" : true);

  const route: [number, number][] = useMemo(() => {
    const d = P("dubai"), r = P("riyadh"), pl = P("poland");
    return [d, r, [r[0] - 26, r[1] - 26], [pl[0] + 36, r[1] - 26], [pl[0], r[1] - 98], pl];
  }, []);

  // Zoom, markers, details and the pressed list item always describe the same place. Changing the view or a layer keeps the selection
  // only while its marker is still drawn; picking a place (marker or list) brings its marker into view and switches its layer on.
  const show = (nextView: ViewKey, nextLayers: Layers) => { setView(nextView); setLayers(nextLayers); setSel(selectionFor(sel, places, pos, MAP.views[nextView], nextLayers)); };
  const atStart = view === "world" && sel === "dubai" && layers.offices && layers.projects;
  const reset = () => { setView("world"); setLayers({ offices: true, projects: true }); setSel("dubai"); };
  // Arrow keys move between the markers that are drawn, west to east; Escape returns to the opening view.
  const onKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { reset(); return; }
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
  const pick = (id: string) => {
    const p = places.find((x) => x.id === id);
    if (!p) return;
    setSel(id);
    setView(viewFor(p, pos[id], view, MAP.views));
    setLayers((l) => ({ ...l, [layerOf(p)]: true }));
  };

  return (
    <div ref={root} className="pm" data-stage={stage} data-offices={layers.offices} data-projects={layers.projects} data-trace-scope>
      <div className="pm-bar">
        <div role="group" aria-label="Map view" className="pm-chips">
          {VIEWS.map((x) => <button key={x.key} type="button" className="chip" aria-pressed={view === x.key} onClick={() => show(x.key, layers)}>{x.label}</button>)}
        </div>
        <div role="group" aria-label="Map layers" className="pm-chips">
          <button type="button" className="chip" aria-pressed={layers.offices} onClick={() => show(view, { ...layers, offices: !layers.offices })}><i className="key-o" aria-hidden="true" /> Offices</button>
          <button type="button" className="chip" aria-pressed={layers.projects} onClick={() => show(view, { ...layers, projects: !layers.projects })}><i className="key-p" aria-hidden="true" /> Project locations</button>
        </div>
        <button type="button" className="chip pm-reset" data-map-reset disabled={atStart} onClick={reset}>Reset view</button>
      </div>
      <p className="pm-totals" data-map-totals>
        <span><b>{totals.offices}</b> offices</span>
        {totals.projects > 0 && <span><b data-map-projects>{totals.projects}</b> delivered {totals.projects === 1 ? "project" : "projects"} shown</span>}
        {totals.locations > 0 && <span><b>{totals.locations}</b> project {totals.locations === 1 ? "location" : "locations"}</span>}
      </p>

      <div className="pm-grid">
        <div className="pm-frame" onKeyDown={onKeys}>
          <div className="pm-stage" style={{ aspectRatio: `${W} / ${H}`, transform: `translate(${tx}%, ${ty}%) scale(${k})`, ["--k" as string]: k }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="pm-land" src="/art/map-land.svg" alt="" width={W} height={H} decoding="async" loading="lazy" />
            <Trace points={route} w={W} h={H} duration={7000} nodes={[]} className="pm-trace" />
            {places.map((p) => {
              const at = pos[p.id];
              const office = !!p.office;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="pm-mk"
                  data-kind={office ? "office" : "project"}
                  data-precision={p.precision}
                  data-on={sel === p.id || undefined}
                  data-label={showLabel(p) || undefined}
                  aria-pressed={sel === p.id}
                  aria-label={`${p.name}${office ? `, ${p.office!.label}` : ""}${p.project ? ", project location" : ""}${p.precision === "country" ? ", country level" : ""}`}
                  style={{ left: `${at[0]}%`, top: `${at[1]}%` }}
                  onClick={() => pick(p.id)}
                >
                  <span className="shape" aria-hidden="true" />
                  <span className="lab" aria-hidden="true">{office ? `${p.name} · ${p.office!.role === "hq" ? "HQ" : p.office!.region === "europe" ? "Europe" : "Branch"}` : p.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {place ? (
        <aside className="pm-panel" aria-live="polite" key={place.id}>
          <p className="eyebrow">{place.country}{place.precision === "country" ? " · country level" : ""}</p>
          <h3>{place.name}</h3>
          <div className="pm-badges">
            {place.office && <span className="bdg bdg-o"><i className="key-o" aria-hidden="true" />Office · {place.office.label}</span>}
            {place.project && <span className="bdg bdg-p"><i className="key-p" aria-hidden="true" />Project location</span>}
          </div>
          {place.office?.note && <p className="muted pm-note">{place.office.note}</p>}
          {place.office && (
            <Link href={`/contact?region=${place.office.region}`} className="btn btn-primary">Start a project with this team →</Link>
          )}
          {place.project && place.evidence.length > 0 && (
            <div className="pm-related">
              <p className="eyebrow">Delivered projects</p>
              {(
                <ul className="pm-projects">
                  {place.evidence.map(({ slug, level }) => {
                    const p = projectBySlug(slug);
                    if (!p) return null;
                    const pic = [p.cover, ...(p.media ?? [])].find((id) => id && imageById(id));
                    return (
                      <li key={slug} data-map-project>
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
              {(() => {
                const techs = [...new Set(place.evidence.flatMap((e) => projectBySlug(e.slug)?.technologies ?? []))].map((t) => techBySlug(t)).filter((t): t is NonNullable<typeof t> => !!t);
                return techs.length ? (
                  <div className="pm-techs" data-map-techs>
                    <p className="eyebrow">Technologies used here</p>
                    <ul>{techs.slice(0, 8).map((t) => <li key={t.slug}><Link className="chip" href={`/technologies/${t.slug}`}>{t.name}</Link></li>)}</ul>
                  </div>
                ) : null;
              })()}
              {place.evidence.some((e) => e.level === "country") && <p className="muted pm-note">Projects marked country level took place elsewhere in {place.country}, not in {place.name} itself.</p>}
            </div>
          )}
        </aside>
        ) : (
        <aside className="pm-panel" aria-live="polite" key="overview" data-overview>
          <p className="eyebrow">{VIEWS.find((x) => x.key === view)?.label} view</p>
          <h3>{layers.offices || layers.projects ? "Select a place" : "No layers shown"}</h3>
          <p className="muted pm-note">{places.length === 0 ? "No locations have been added yet." : layers.offices || layers.projects ? "No office is shown in this view. Choose a marker, or a place from the list below, to see what is there." : "Switch on Offices or Project locations to see places on the map. Every place is also in the list below."}</p>
        </aside>
        )}
      </div>

      <div className="pm-list">
        <div>
          <h4>Offices</h4>
          <ul>{OFFICES.map((p) => <li key={p.id}><button type="button" className="pm-li" aria-pressed={sel === p.id} onClick={() => pick(p.id)}><i className="key-o" aria-hidden="true" /><b>{p.name}</b><span>{p.office!.label}</span></button></li>)}</ul>
        </div>
        <div>
          <h4>Project locations</h4>
          <ul className="pm-cols">{PROJECT_PLACES.map((p) => <li key={p.id}><button type="button" className="pm-li" aria-pressed={sel === p.id} onClick={() => pick(p.id)}><i className={p.precision === "country" ? "key-pc" : "key-p"} aria-hidden="true" /><b>{p.name}</b>{p.precision === "country" && <span>Country</span>}{p.evidence.length > 0 && <em className="pm-n" aria-label={`${p.evidence.length} ${p.evidence.length === 1 ? "project" : "projects"}`}>{p.evidence.length}</em>}</button></li>)}</ul>
        </div>
      </div>
    </div>
  );
}
