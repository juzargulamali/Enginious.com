// Cookie/analytics consent state and the PII-safe event sanitiser. Pure and self-contained (runs under `node --test`).
// Nothing optional (analytics, marketing) may load until consent is "granted". Required functionality never depends on it.

export type Consent = "granted" | "denied" | "unset";
export const CONSENT_KEY = "enginious-consent-v1";

type Store = Pick<Storage, "getItem" | "setItem">;

export function readConsent(store?: Store): Consent {
  try {
    const v = (store ?? globalThis.localStorage)?.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : "unset";
  } catch {
    return "unset"; // storage blocked: treat as no consent
  }
}

export function writeConsent(value: Exclude<Consent, "unset">, store?: Store): void {
  try { (store ?? globalThis.localStorage)?.setItem(CONSENT_KEY, value); } catch { /* ignore */ }
}

/** Only an https script (or plain http on localhost for local testing) may be loaded as analytics. */
export function isAllowedAnalyticsSrc(src: string | undefined | null): boolean {
  if (!src) return false;
  try {
    const u = new URL(src);
    return u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"));
  } catch { return false; }
}

const PII_KEY = /(^|_|-)(e-?mail|name|phone|tel|mobile|message|company|address|ip|user|token|password|reference|ref|submission)(_|-|$)/i;
const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const LONG_DIGITS = /\d{7,}/;

/** Drops anything that could identify a person from an analytics event: PII-looking keys, emails, long numbers, long free text. */
export function sanitizeEventProps(props: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    if (PII_KEY.test(k)) continue;
    if (typeof v === "number" || typeof v === "boolean") { out[k] = v; continue; }
    if (typeof v !== "string") continue;
    if (v.length > 60 || EMAIL_LIKE.test(v) || LONG_DIGITS.test(v)) continue;
    out[k] = v;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- the event map (Phase 6)
// The ONLY events the site sends, and the only properties each may carry. Anything else is dropped before it reaches a provider.
// Rules: no names, emails, free text, exact form inputs, attachments, raw URLs or enquiry reference numbers. A record is named by
// its public slug only. Counts are plain numbers. docs/analytics.md holds the same table for the team.
const SLUG_VALUE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const one = (...allowed: string[]) => (v: unknown) => typeof v === "string" && allowed.includes(v);
const slug = (v: unknown) => typeof v === "string" && v.length <= 60 && SLUG_VALUE.test(v);
const count = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;
const flag = (v: unknown) => typeof v === "boolean";
const office = one("uae", "ksa", "europe");
export const EVENT_MAP = {
  /** "Start a project with ..." on a regional page. */
  regional_cta: { region: office },
  /** A published case study was opened. */
  project_view: { project: slug },
  /** The Finder showed its results. state: matches | related | none. */
  finder_completed: { state: one("matches", "related", "none"), results: count },
  /** A technology was added to the brief by the visitor. */
  brief_add: { technology: slug },
  /** The review step of the project brief was reached. */
  brief_review: { technologies: count, with_project: flag },
  /** An enquiry was STORED (the server confirmed it). Says nothing about email delivery. Sent once per enquiry. */
  enquiry_success: { form: one("contact", "project-brief"), region: office, technologies: count, with_project: flag },
} as const;
export type EventName = keyof typeof EVENT_MAP;

/** The payload that may leave the browser for one event, or null when the event is not on the map. Unknown and invalid properties are dropped. */
export function eventPayload(name: string, props?: Record<string, unknown>): { name: EventName; props: Record<string, string | number | boolean> } | null {
  if (!Object.prototype.hasOwnProperty.call(EVENT_MAP, name)) return null;
  const rules = EVENT_MAP[name as EventName] as Record<string, (v: unknown) => boolean>;
  const kept: Record<string, unknown> = {};
  for (const [k, ok] of Object.entries(rules)) if (props && ok(props[k])) kept[k] = props[k];
  return { name: name as EventName, props: sanitizeEventProps(kept) };
}

export type EventSink = (name: string, props: Record<string, string | number | boolean>) => unknown;

/**
 * The single dispatch boundary. An event reaches the provider's function only when ALL hold: an analytics provider is configured for
 * this build, the visitor's consent is "granted" right now, the event is on the map, and a provider function exists. Nothing here can
 * throw into the caller: a provider that is missing, throws, or returns a rejecting promise is ignored, so no visitor action (adding
 * to the brief, sending an enquiry) can be interrupted, repeated or reported differently because of analytics. Returns whether the
 * provider function was called.
 */
export function dispatchEvent(o: { enabled: boolean; consent: Consent; sink: unknown; name: string; props?: Record<string, unknown> }): boolean {
  try {
    if (!o.enabled || o.consent !== "granted" || typeof o.sink !== "function") return false;
    const e = eventPayload(o.name, o.props);
    if (!e) return false;
    const r = (o.sink as EventSink)(e.name, e.props);
    if (r && typeof (r as { then?: unknown }).then === "function") (r as Promise<unknown>).then(undefined, () => {});
    return true;
  } catch {
    return false;
  }
}

/**
 * The whole event path as one object, so its rules can be tested without a browser. `enabled` is fixed per build (a provider is
 * configured); `consent` and `sink` are read fresh on every call (the visitor's choice now, and the provider's function if its script
 * has defined one).
 *
 * Events that happen while consent is granted but before the provider's script has loaded wait in a short list. That list belongs to
 * ONE period of consent: it is emptied the moment consent is anything other than "granted" (consentChanged, or any call that sees it),
 * so an event queued before a withdrawal can never be delivered after a later re-grant. Nothing here throws.
 */
export function createTracker(o: { enabled: boolean; consent: () => Consent; sink: () => unknown; max?: number }) {
  const max = o.max ?? 20;
  let pending: [string, Record<string, unknown> | undefined][] = [];
  const read = (): { consent: Consent; sink: unknown } => { try { return { consent: o.consent(), sink: o.sink() }; } catch { return { consent: "unset", sink: undefined }; } };
  return {
    /** One event. Sent now, queued until the provider loads, or dropped. */
    track(name: string, props?: Record<string, unknown>): void {
      if (!o.enabled) return;
      const { consent, sink } = read();
      if (consent !== "granted") { pending = []; return; }
      if (typeof sink !== "function") { if (pending.length < max) pending.push([name, props]); return; }
      dispatchEvent({ enabled: true, consent, sink, name, props });
    },
    /** Call whenever the visitor's choice changes (this tab or another). Withdrawal or refusal empties the queue at once. */
    consentChanged(consent: Consent): void { if (consent !== "granted") pending = []; },
    /** Call when the provider script has loaded (true) or failed to load (false). Each queued event is delivered at most once. */
    providerLoaded(ok: boolean): void {
      const queued = pending; pending = [];
      if (!ok || !o.enabled) return;
      for (const [name, props] of queued) { const { consent, sink } = read(); if (consent !== "granted") return; dispatchEvent({ enabled: true, consent, sink, name, props }); }
    },
    /** Number of waiting events (for tests). */
    size: (): number => pending.length,
  };
}

const sentOnce = new Set<string>();
/** True the first time a key is seen in this page's lifetime. The key itself is never sent anywhere. */
export function firstTime(key: string): boolean { if (sentOnce.has(key)) return false; sentOnce.add(key); return true; }
