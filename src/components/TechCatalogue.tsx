"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useContent } from "./ContentProvider";
import { useEnquiryScope, useStoredReference } from "./useEnquiryScope";
import { PreviewProvider } from "./video/PreviewProvider";
import { CardMedia } from "./video/CardMedia";
import { TechPicture } from "./TechPicture";
import "./TechCatalogue.css";

/** How many tag filters are offered before the "More tags" disclosure. */
const TAGS_SHOWN = 8;

// The filter state lives in the query string (?q=, ?category=, ?tags=a,b), so a filtered list can be shared and Back/Forward step through it.
// The component reads the address through one small store: popstate (Back/Forward) and our own history writes both notify it.
const URL_EVENT = "enginious:tech-catalogue-url";
const subscribe = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  window.addEventListener(URL_EVENT, cb);
  return () => { window.removeEventListener("popstate", cb); window.removeEventListener(URL_EVENT, cb); };
};
const clientSearch = () => window.location.search;
const serverSearch = () => ""; // the static page lists everything; a filtered address is applied as soon as the page is interactive

interface Filters { q: string; category: string; tags: string[] }

function writeUrl(next: Filters, mode: "push" | "replace") {
  const url = new URL(window.location.href);
  const p = url.searchParams;
  if (next.q) p.set("q", next.q); else p.delete("q");
  if (next.category && next.category !== "all") p.set("category", next.category); else p.delete("category");
  if (next.tags.length) p.set("tags", next.tags.join(",")); else p.delete("tags");
  const search = p.toString().replace(/%2C/gi, ","); // keep ?tags=a,b readable
  const target = `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
  if (target === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  if (mode === "push") window.history.pushState(null, "", target); else window.history.replaceState(null, "", target);
  window.dispatchEvent(new Event(URL_EVENT));
}

/** The searchable, filterable list of every published technology (the "Browse" section under the showroom stage). */
export function TechCatalogue() {
  // The same selection as the header brief and Contact: a card says when its technology is in the enquiry, whichever way it got there.
  const refProject = useStoredReference();
  const sc = useEnquiryScope(refProject);
  const { technologies: TECHNOLOGIES, techCategories: TECH_CATEGORIES, techTags: TECH_TAGS } = useContent();
  // Only categories with at least one published technology are offered (no empty filters).
  const CATS = useMemo(() => TECH_CATEGORIES.filter((c) => TECHNOLOGIES.some((t) => t.category === c.key)), [TECH_CATEGORIES, TECHNOLOGIES]);
  const catLabel = (key: string) => TECH_CATEGORIES.find((c) => c.key === key)?.label;
  const tagLabel = useMemo(() => new Map(TECH_TAGS.map((t) => [t.key, t.label])), [TECH_TAGS]);

  const search = useSyncExternalStore(subscribe, clientSearch, serverSearch);
  const state: Filters = useMemo(() => {
    const p = new URLSearchParams(search);
    const category = p.get("category") ?? "";
    const tags = [...new Set((p.get("tags") ?? "").split(",").map((k) => k.trim()).filter((k) => tagLabel.has(k)))];
    return { q: (p.get("q") ?? "").slice(0, 80), category: CATS.some((c) => c.key === category) ? category : "all", tags };
  }, [search, CATS, tagLabel]);
  const { q, category, tags } = state;

  const [moreTags, setMoreTags] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false); // narrow screens only; wide screens always show the filters
  const [away, setAway] = useState(false); // the search and filters have scrolled out of view while the list is on screen
  const section = useRef<HTMLElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const countByCat = useMemo(() => { const n = new Map<string, number>(); for (const t of TECHNOLOGIES) n.set(t.category, (n.get(t.category) ?? 0) + 1); return n; }, [TECHNOLOGIES]);

  // A shared, filtered address (for example a tag link from a technology page) opens at the list, not at the showroom above it.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (!window.location.hash && (p.get("q") || p.get("category") || p.get("tags"))) section.current?.scrollIntoView({ block: "start" });
  }, []);

  // What the search reads for each technology: name, summary, category label and tag labels.
  const index = useMemo(() => TECHNOLOGIES.map((t) => {
    const cl = TECH_CATEGORIES.find((c) => c.key === t.category)?.label ?? "";
    const labels = (t.tags ?? []).map((k) => tagLabel.get(k)).filter((l): l is string => !!l);
    return { t, labels, hay: [t.name, t.summary, cl, ...labels].join(" \n ").toLowerCase() };
  }), [TECHNOLOGIES, TECH_CATEGORIES, tagLabel]);

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return index.filter(({ t, hay }) =>
      (category === "all" || t.category === category) &&
      tags.every((k) => (t.tags ?? []).includes(k)) &&
      words.every((w) => hay.includes(w)));
  }, [index, q, category, tags]);

  // Tag filters: only tags that occur in what is listed now (so a tag never leads to an empty list), most used first; chosen tags always stay visible.
  const tagOptions = useMemo(() => {
    const n = new Map<string, number>();
    for (const { t } of results) for (const k of t.tags ?? []) if (tagLabel.has(k)) n.set(k, (n.get(k) ?? 0) + 1);
    return TECH_TAGS.filter((d) => n.has(d.key) || tags.includes(d.key))
      .map((d) => ({ key: d.key, label: d.label, count: n.get(d.key) ?? 0 }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [results, TECH_TAGS, tagLabel, tags]);
  const firstTags = tagOptions.filter((o, i) => i < TAGS_SHOWN || tags.includes(o.key));
  const extraTags = tagOptions.filter((o, i) => i >= TAGS_SHOWN && !tags.includes(o.key));

  const setQ = (v: string) => writeUrl({ ...state, q: v }, "replace"); // typing never fills the history
  const setCategory = (key: string) => writeUrl({ ...state, category: key }, "push");
  const toggleTag = (key: string) => writeUrl({ ...state, tags: tags.includes(key) ? tags.filter((k) => k !== key) : [...tags, key] }, "push");
  const clearAll = () => writeUrl({ q: "", category: "all", tags: [] }, "push");

  // Feedback when the list changes: the cards settle in briefly (never on first paint, never for reduced motion).
  const sig = results.map((r) => r.t.slug).join(",");
  const lastSig = useRef<string | null>(null);
  useEffect(() => {
    const first = lastSig.current === null, same = lastSig.current === sig;
    lastSig.current = sig;
    if (first || same || !grid.current?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    grid.current.animate([{ opacity: 0.35, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" });
  }, [sig]);
  // Phones: the filters open as a modal sheet, a native <dialog> opened with showModal(). The browser then does what a modal needs:
  // focus moves into it and stays there, everything behind is inert, and Escape closes it. On closing, focus returns to the button
  // that opened it. If the window becomes wide while the sheet is open (rotation, resize) it closes, because the filters are then on
  // the page itself. The chosen filters and the search live in the address, so they are the same before, during and after.
  useEffect(() => {
    const d = sheet.current;
    if (!filtersOpen || !d) return;
    if (!d.open) d.showModal();
    const wide = window.matchMedia("(min-width: 701px)");
    const onWide = () => { if (wide.matches) setFiltersOpen(false); };
    wide.addEventListener("change", onWide);
    const opener = toggle.current;
    return () => { wide.removeEventListener("change", onWide); if (d.open) d.close(); if (opener && opener.offsetParent !== null) opener.focus(); };
  }, [filtersOpen]);
  // A long list: once the search and filters are out of view, a small button leads back to them.
  useEffect(() => {
    const b = bar.current, sec = section.current;
    if (!b || !sec) return;
    let barSeen = true, secSeen = false;
    const update = () => setAway(!barSeen && secSeen);
    const io1 = new IntersectionObserver(([e]) => { barSeen = e.isIntersecting; update(); });
    const io2 = new IntersectionObserver(([e]) => { secSeen = e.isIntersecting; update(); });
    io1.observe(b); io2.observe(sec);
    return () => { io1.disconnect(); io2.disconnect(); };
  }, []);
  const backToFilters = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    if (window.matchMedia("(max-width: 700px)").matches) setFiltersOpen(true);
    else document.getElementById("tech-search")?.focus({ preventScroll: true });
  };

  const term = q.trim();
  const activeCount = (term ? 1 : 0) + (category !== "all" ? 1 : 0) + tags.length;
  const pickerCount = (category !== "all" ? 1 : 0) + tags.length;
  const total = results.length;
  const all = TECHNOLOGIES.length;

  // The category and tag pickers: drawn on the page on wide screens and inside the sheet on phones (never both at once).
  const pickers = () => (
    <>
      <div role="group" aria-label="Filter the list by category" className="tc-row">
        <span className="eyebrow tc-row-label" aria-hidden="true">Category</span>
        <button type="button" className="chip" data-tech-cat="all" aria-pressed={category === "all"} onClick={() => setCategory("all")}>All<span className="tc-n" aria-hidden="true">{all}</span></button>
        {CATS.map((c) => (
          <button key={c.key} type="button" className="chip" data-tech-cat={c.key} aria-pressed={category === c.key} aria-label={`${c.label}, ${countByCat.get(c.key) ?? 0} technologies`} onClick={() => setCategory(c.key)}>{c.label}<span className="tc-n" aria-hidden="true">{countByCat.get(c.key) ?? 0}</span></button>
        ))}
      </div>
      {tagOptions.length > 0 && (
        <div role="group" aria-label="Filter the list by tag" className="tc-row tc-row-tags">
          <span className="eyebrow tc-row-label" aria-hidden="true">Tags{category !== "all" ? ` in ${catLabel(category) ?? "this category"}` : ""}</span>
          {firstTags.map((o) => (
            <button key={o.key} type="button" className="tc-tag" data-tech-tag={o.key} aria-pressed={tags.includes(o.key)} onClick={() => toggleTag(o.key)}>
              {o.label}<span className="tc-n" aria-hidden="true">{o.count}</span>
            </button>
          ))}
          {moreTags && extraTags.map((o) => (
            <button key={o.key} type="button" className="tc-tag" data-tech-tag={o.key} aria-pressed={false} onClick={() => toggleTag(o.key)}>
              {o.label}<span className="tc-n" aria-hidden="true">{o.count}</span>
            </button>
          ))}
          {extraTags.length > 0 && (
            <button type="button" className="tc-more" data-tech-more-tags aria-expanded={moreTags} onClick={() => setMoreTags((v) => !v)}>
              {moreTags ? "Fewer tags" : `More tags (${extraTags.length})`}
            </button>
          )}
        </div>
      )}
    </>
  );

  return (
    <section id="browse" ref={section} className="section tc" style={{ paddingBottom: 0 }}>
      <p className="eyebrow">Browse</p>
      <h2 style={{ marginTop: 10 }}>The technology catalogue</h2>
      <p className="muted tc-intro">Every technology we build with. Search, filter by category or tag, open one for the detail, or add it to your project brief.</p>

      <div className="tc-bar" ref={bar}>
        <div className="tc-search" role="search">
          <label htmlFor="tech-search" className="sr-only">Search technologies</label>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M16 16 L21 21" /></svg>
          <input
            id="tech-search"
            data-tech-search
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            maxLength={80}
            placeholder="Search by name, use or tag"
            aria-describedby="tech-count"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <button ref={toggle} type="button" className="chip tc-toggle" data-tech-filters-open aria-haspopup="dialog" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
          Filters{pickerCount > 0 ? ` (${pickerCount})` : ""}
        </button>
      </div>

      {!filtersOpen && <div id="tech-filters" className="tc-filters" data-tech-filters="inline">{pickers()}</div>}
      {filtersOpen && (
        <dialog ref={sheet} className="tc-sheet" data-tech-filters="sheet" aria-labelledby="tc-sheet-title"
          onCancel={(e) => { e.preventDefault(); setFiltersOpen(false); }}
          onClick={(e) => { if (e.target === e.currentTarget) setFiltersOpen(false); }}>
          <div className="tc-sheet-in">
            <div className="tc-sheet-head">
              <h3 id="tc-sheet-title" className="tc-sheet-title">Filter technologies</h3>
              <button type="button" className="tc-sheet-x" data-tech-sheet-close aria-label="Close filters" onClick={() => setFiltersOpen(false)}>✕</button>
            </div>
            <div className="tc-sheet-body">{pickers()}</div>
            <div className="tc-sheet-foot">
              {pickerCount > 0 && <button type="button" className="btn" data-tech-sheet-clear onClick={() => writeUrl({ ...state, category: "all", tags: [] }, "push")}>Clear filters</button>}
              <button type="button" className="btn btn-primary" data-tech-sheet-done onClick={() => setFiltersOpen(false)}>Show {total} {total === 1 ? "technology" : "technologies"}</button>
            </div>
          </div>
        </dialog>
      )}

      <div className="tc-status">
        <p role="status" id="tech-count" data-tech-count className="tc-count">
          <b>{total}</b> {activeCount > 0 ? <>of {all} technologies {total === 1 ? "matches" : "match"}</> : total === 1 ? "technology" : "technologies"}
        </p>
        {activeCount > 0 && (
          <div className="tc-active" data-tech-active>
            <ul aria-label="Active filters">
              {term && <li><button type="button" className="tc-on" aria-label={`Remove search: ${term}`} onClick={() => setQ("")}>“{term}” <span aria-hidden="true">×</span></button></li>}
              {category !== "all" && <li><button type="button" className="tc-on" aria-label={`Remove category: ${catLabel(category) ?? category}`} onClick={() => setCategory("all")}>{catLabel(category) ?? category} <span aria-hidden="true">×</span></button></li>}
              {tags.map((k) => (
                <li key={k}><button type="button" className="tc-on" aria-label={`Remove tag: ${tagLabel.get(k) ?? k}`} onClick={() => toggleTag(k)}>{tagLabel.get(k) ?? k} <span aria-hidden="true">×</span></button></li>
              ))}
            </ul>
            <button type="button" className="tc-reset" data-tech-clear onClick={clearAll}>Reset all</button>
          </div>
        )}
      </div>

      {total === 0 ? (
        <div className="panel tc-empty" data-tech-empty>
          <h3>No technologies match these filters.</h3>
          <p className="muted">Try a different word, remove a filter, or tell us what you want visitors to see and do and we will suggest the right technology.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="btn" data-tech-empty-clear onClick={clearAll}>Clear all filters</button>
            <Link href="/contact" className="btn btn-primary">Ask us →</Link>
          </div>
        </div>
      ) : (
        <PreviewProvider>
          <ul className="tech-grid tc-grid" ref={grid}>
            {results.map(({ t, labels }) => {
              const st = sc.stateOf(t.slug), blocked = st === "none" && sc.ownFull;
              return (
                <li key={t.slug} id={`cat-${t.category}-${t.slug}`} className="tcard" data-vcard data-tech-card={t.slug}>
                  <div className="tcard-media">
                    <CardMedia id={`tech-${t.slug}`} title={t.name} video={t.video} poster={<TechPicture tech={t} sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 400px" />} />
                  </div>
                  <div className="tcard-body">
                    <p className="eyebrow">{catLabel(t.category) ?? "Technology"}</p>
                    <h3><Link href={`/technologies/${t.slug}`} className="tcard-link">{t.name}</Link></h3>
                    <p className="tcard-sum">{t.summary}</p>
                    {labels.length > 0 && (
                      <ul className="tc-card-tags" aria-label="Tags">
                        {labels.slice(0, 3).map((l) => <li key={l}>{l}</li>)}
                      </ul>
                    )}
                    <div className="tcard-foot">
                      <button type="button" className="chip tcard-brief" aria-pressed={st !== "none"} data-brief-state={st} disabled={blocked} aria-label={st === "own" ? `Remove ${t.name} from your brief` : st === "project" ? `Leave out ${t.name} (included from ${refProject!.title})` : blocked ? `Your own selection is full (${sc.ownLimit})` : `Add ${t.name} to your brief`} title={blocked ? `Your own selection holds ${sc.ownLimit} technologies. Remove one to add another.` : undefined} onClick={() => sc.toggle(t.slug)}>
                        {st === "own" ? "✓ In brief" : st === "project" ? "✓ From project" : blocked ? "Brief full" : "+ Add to brief"}
                      </button>
                      <Link href={`/technologies/${t.slug}`} className="tcard-go" tabIndex={-1} aria-hidden="true">View details →</Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </PreviewProvider>
      )}
      {away && total > 0 && !filtersOpen && (
        <button type="button" className="tc-back" data-tech-back onClick={backToFilters}>
          <span aria-hidden="true">↑</span> Search and filters{activeCount > 0 ? ` (${activeCount} active)` : ""}
        </button>
      )}
    </section>
  );
}
