"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The stage rail and its scroll spy. The stages themselves are server-rendered children; this component only
 *   - marks the stage crossing the reading line as current (aria-current="step") and fills the progress line up to it,
 *   - sets `data-seen` once on each stage as it comes into view (build.css draws the illustration in at that moment),
 *   - sets `data-js` on the root, the flag that allows those draw-in animations at all.
 * Without JavaScript the rail is a plain list of anchor links and every drawing is complete.
 */
export function BuildJourney({ stages, children }: { stages: { slug: string; title: string }[]; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const sections = Array.from(el.querySelectorAll<HTMLElement>("[data-build-stage]"));
    if (sections.length === 0) return;
    // Stages already on screen stay as they were painted (no flash); only the ones below draw in later.
    for (const s of sections) if (s.getBoundingClientRect().top < window.innerHeight) s.dataset.seen = "";
    el.dataset.js = "";
    if (!("IntersectionObserver" in window)) { for (const s of sections) s.dataset.seen = ""; return; }

    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { (e.target as HTMLElement).dataset.seen = ""; seen.unobserve(e.target); }
    }, { rootMargin: "0px 0px -18% 0px" });
    // Reading line at 40% of the viewport height: the stage crossing it is the current one. Between stages the last one stays.
    const inView = new Set<number>();
    const spy = new IntersectionObserver((entries) => {
      for (const e of entries) { const i = sections.indexOf(e.target as HTMLElement); if (e.isIntersecting) inView.add(i); else inView.delete(i); }
      if (inView.size > 0) setCurrent(Math.min(...inView));
      else if (sections[0].getBoundingClientRect().top > 0) setCurrent(0); // still above the first stage
    }, { rootMargin: "-40% 0px -60% 0px" });
    for (const s of sections) { if (!("seen" in s.dataset)) seen.observe(s); spy.observe(s); }
    return () => { seen.disconnect(); spy.disconnect(); };
  }, []);

  // Phone strip: keep the current step in view by scrolling the strip itself (never the page).
  useEffect(() => {
    const ol = list.current;
    const link = ol?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!ol || !link || ol.scrollWidth <= ol.clientWidth) return;
    const item = link.parentElement ?? link;
    const left = item.offsetLeft - (ol.clientWidth - item.offsetWidth) / 2;
    ol.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [current]);

  return (
    <div ref={root} className="container ib-journey" data-build-journey>
      <nav className="ib-rail" aria-label="Build stages" data-build-nav>
        <ol ref={list} className="ib-rail-list">
          {stages.map((s, i) => (
            <li key={s.slug} className="ib-rail-item" data-done={i < current ? "" : undefined}>
              <a href={`#stage-${s.slug}`} className="ib-rail-link" aria-current={i === current ? "step" : undefined}>
                <span className="ib-rail-n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="ib-rail-t">{s.title}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="ib-stages">{children}</div>
    </div>
  );
}
