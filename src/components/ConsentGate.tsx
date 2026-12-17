"use client";

import { useEffect, useSyncExternalStore } from "react";
import { dispatchEvent, isAllowedAnalyticsSrc, readConsent, writeConsent, type Consent, type EventName } from "@/lib/consent";

/**
 * The analytics INTEGRATION POINT. It is inert unless NEXT_PUBLIC_ANALYTICS_SRC is set to an https script URL
 * (NEXT_PUBLIC_ANALYTICS_DOMAIN optionally sets data-domain). When configured it shows a consent choice and loads the script
 * only after the visitor accepts. Declining or ignoring the choice loads nothing. No provider is built in or tested here: pick one,
 * set the variables, and verify with docs/analytics.md. Events go through trackEvent(), which strips personal data.
 */
const SRC = process.env.NEXT_PUBLIC_ANALYTICS_SRC;
const DOMAIN = process.env.NEXT_PUBLIC_ANALYTICS_DOMAIN;

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const snapshot = (): Consent => readConsent();
const server = (): Consent => "denied"; // render nothing on the server

const ENABLED = isAllowedAnalyticsSrc(SRC);
const MARK = "data-enginious-analytics";

/**
 * Sends one event from the map in lib/consent.ts through the single dispatch boundary (dispatchEvent): only when an analytics provider
 * is configured for this build AND the visitor's consent is "granted" at this moment AND the provider has defined its function. With no
 * provider configured (the state today) nothing is called, even if some script defines the function. It never throws: a missing, failing
 * or rejecting provider cannot interrupt the visitor's action. Consent is read on every call, so withdrawal stops dispatch at once.
 */
export function trackEvent(name: EventName, props?: Record<string, unknown>): void {
  if (typeof window === "undefined" || !ENABLED) return;
  let sink: unknown; let consent: Consent = "unset";
  try { consent = readConsent(); sink = (window as unknown as { __enginiousTrack?: unknown }).__enginiousTrack; } catch { return; }
  if (consent !== "granted") return;
  // The provider script loads after the page is interactive, so an event from the first screen (a project view) can come before the
  // provider's function exists. Such events wait in a short list and are handed over when the script has loaded (flushPending).
  if (typeof sink !== "function") { if (pending.length < MAX_PENDING) pending.push([name, props]); return; }
  dispatchEvent({ enabled: ENABLED, consent, sink, name, props });
}

const MAX_PENDING = 20;
let pending: [EventName, Record<string, unknown> | undefined][] = [];
/** Called once the provider script has loaded (or failed). Consent is read again: events queued before a withdrawal are dropped. */
function flushPending(loaded: boolean): void {
  const queued = pending; pending = [];
  if (!loaded) return;
  try {
    const sink = (window as unknown as { __enginiousTrack?: unknown }).__enginiousTrack;
    for (const [name, props] of queued) dispatchEvent({ enabled: ENABLED, consent: readConsent(), sink, name, props });
  } catch { /* analytics never interrupts the page */ }
}

const choose = (v: Exclude<Consent, "unset">) => { writeConsent(v); listeners.forEach((l) => l()); };

/**
 * Footer control to change the analytics choice later. Rendered only when a provider is configured and a choice has been made (so it
 * does not exist today). Turning analytics off stops this site's event dispatch immediately and the script is not requested on later
 * page loads. It does NOT unload a provider script already running in the open page: that ends with the next full page load.
 */
export function ConsentSettings() {
  const consent = useSyncExternalStore(subscribe, snapshot, server);
  if (!ENABLED || consent === "unset") return null;
  const on = consent === "granted";
  return <button type="button" className="footer-consent" data-consent-toggle={consent} onClick={() => choose(on ? "denied" : "granted")}>{on ? "Analytics: on (turn off)" : "Analytics: off (turn on)"}</button>;
}

export function ConsentGate() {
  const consent = useSyncExternalStore(subscribe, snapshot, server);
  const enabled = ENABLED;

  useEffect(() => {
    // One script element for the lifetime of the page: accepting again after a withdrawal must not load or register it twice.
    if (!enabled || consent !== "granted" || document.querySelector(`script[${MARK}]`)) return;
    const s = document.createElement("script");
    s.src = SRC!; s.defer = true; s.setAttribute(MARK, "");
    if (DOMAIN) s.setAttribute("data-domain", DOMAIN);
    s.addEventListener("load", () => flushPending(true)); s.addEventListener("error", () => flushPending(false));
    document.head.appendChild(s);
  }, [enabled, consent]);

  if (!enabled || consent !== "unset") return null;
  return (
    <div role="region" aria-label="Analytics consent" className="consent-bar" style={{ position: "fixed", insetInline: 16, bottom: 16, zIndex: 80, maxWidth: 560, marginInline: "auto", padding: "14px 18px", borderRadius: 14, background: "rgba(5,16,26,.96)", border: "1px solid var(--line-strong, rgba(39,205,216,.5))", display: "grid", gap: 10 }}>
      <p style={{ margin: 0, fontSize: ".92rem" }}>We would like to use privacy-friendly analytics to see which pages are useful. Nothing is collected unless you agree, and no personal details are included.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-primary" onClick={() => choose("granted")}>Accept analytics</button>
        <button type="button" className="btn" onClick={() => choose("denied")}>No thanks</button>
      </div>
    </div>
  );
}
