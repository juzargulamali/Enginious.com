"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Keeps an #anchor landing on its target while the page is still settling.
 *
 * Long pages skip rendering off-screen sections (content-visibility) and reserve an estimated height for them, and media,
 * fonts and data-dependent sections change height after the first jump, so the browser's single jump to "/#global" can end
 * somewhere else. Instead of timers or a scroll listener, this watches section sizes (ResizeObserver) and re-aligns the target
 * only when a size change has actually moved it. It stops for good the moment the visitor scrolls, taps or presses a key,
 * and it never runs for back/forward, where the browser restores the previous position.
 */
export function AnchorSettle() {
  const pathname = usePathname();
  const first = useRef(true);
  const traversing = useRef(false); // set by back/forward, consumed by the route change that follows it

  useEffect(() => {
    let stop = () => {};

    const start = (id: string) => {
      stop();
      const el = id ? document.getElementById(id) : null;
      if (!el) return;
      const root = document.documentElement;
      const align = () => {
        const want = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
        const top = el.getBoundingClientRect().top;
        const atEnd = window.scrollY >= root.scrollHeight - window.innerHeight - 1; // a short last section cannot reach the top
        if (Math.abs(top - want) > 2 && !(top > want && atEnd)) el.scrollIntoView({ block: "start" }); // html { scroll-behavior } decides smooth or instant (reduced motion)
      };
      const ro = new ResizeObserver(align);
      document.querySelectorAll("main, main section, main article").forEach((n) => ro.observe(n));
      const inputs = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
      const end = () => { ro.disconnect(); inputs.forEach((t) => window.removeEventListener(t, end)); stop = () => {}; };
      inputs.forEach((t) => window.addEventListener(t, end, { passive: true }));
      stop = end;
    };

    const fromLocation = () => start(decodeURIComponent(window.location.hash.slice(1)));
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || e.defaultPrevented) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname && url.hash.length > 1) start(decodeURIComponent(url.hash.slice(1)));
    };
    const onPop = () => { traversing.current = true; stop(); };

    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const restored = first.current ? nav?.type === "back_forward" : traversing.current;
    first.current = false;
    traversing.current = false;
    if (!restored) fromLocation();
    document.addEventListener("click", onClick);
    window.addEventListener("hashchange", fromLocation);
    window.addEventListener("popstate", onPop);
    return () => { stop(); document.removeEventListener("click", onClick); window.removeEventListener("hashchange", fromLocation); window.removeEventListener("popstate", onPop); };
  }, [pathname]);

  return null;
}
