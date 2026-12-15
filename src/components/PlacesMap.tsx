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
  const { projectBySlug, projects, mapPlaces } = useContent();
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
      </div>

      <div className="pm-grid">
        <div className="pm-frame">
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
          {place.project && (
            <div className="pm-related">
              <p className="eyebrow">Delivered projects</p>
              {place.evidence.length ? (
                <ul>
                  {place.evidence.map(({ slug, level }) => { const p = projectBySlug(slug); return p ? <li key={slug}><Link href={`/work/${p.slug}`}>{p.title}<span>{level === "country" ? `${place.country} · country level · ` : ""}{p.year}</span></Link></li> : null; })}
                </ul>
              ) : (
                <p className="muted">Project details are being added.</p>
              )}
              {place.evidence.some((e) => e.level === "country") && <p className="muted pm-note">Projects marked country level are recorded for {place.country} as a whole, not for {place.name} specifically.</p>}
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
          <ul className="pm-cols">{PROJECT_PLACES.map((p) => <li key={p.id}><button type="button" className="pm-li" aria-pressed={sel === p.id} onClick={() => pick(p.id)}><i className={p.precision === "country" ? "key-pc" : "key-p"} aria-hidden="true" /><b>{p.name}</b>{p.precision === "country" && <span>Country</span>}</button></li>)}</ul>
        </div>
      </div>
    </div>
  );
}
