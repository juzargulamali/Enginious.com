"use client";

import { useEffect } from "react";
import { trackEvent } from "./ConsentGate";
import type { EventName } from "@/lib/consent";

/** Reports that a page was opened (for example a case study). Renders nothing. Inert without consent and a configured provider. */
export function TrackView({ name, props }: { name: EventName; props?: Record<string, string | number | boolean> }) {
  const key = JSON.stringify(props ?? {});
  useEffect(() => { trackEvent(name, JSON.parse(key)); }, [name, key]);
  return null;
}

/** A link or button wrapper is not needed: server components add data-track="event" and data-track-<prop>="value"; this listens once. */
export function TrackClicks() {
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-track]") as HTMLElement | null;
      if (!el) return;
      const props: Record<string, string> = {};
      for (const [k, v] of Object.entries(el.dataset)) if (k.startsWith("track") && k.length > 5 && v) props[k.slice(5).toLowerCase()] = v;
      trackEvent(el.dataset.track as EventName, props);
    };
    document.addEventListener("click", on);
    return () => document.removeEventListener("click", on);
  }, []);
  return null;
}
