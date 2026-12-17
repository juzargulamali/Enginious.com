"use client";

import Link from "next/link";
import { trackEvent } from "@/components/ConsentGate";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AddToBrief } from "@/components/AddToBrief";
import { useContent } from "@/components/ContentProvider";
import { TechPicture } from "@/components/TechPicture";
import { useEnquiryScope, useStoredReference } from "@/components/useEnquiryScope";
import { techCount } from "@/lib/briefScope";
import { isOffice, writeOffice } from "@/lib/enquiryRegion";
import { MARKET_OPTIONS, SPACE_OPTIONS, cleanAnswers, recommend, visibleOptions, type FinderAnswers, type FinderConfig, type FinderTech, type RecommendOptions, type Recommendation, type SpaceSize } from "@/lib/finder";
import { clearFinder, parseFinder, readFinderRaw, subscribeFinder, writeFinder } from "@/lib/finderStore";

const STEPS = [
  { key: "event", title: "What are you planning?", hint: "Choose the closest one." },
  { key: "objectives", title: "What do you want to achieve?", hint: "Choose as many as apply." },
  { key: "space", title: "How much space do you have?", hint: "A rough idea is enough." },
  { key: "preferences", title: "What kind of experience?", hint: "Choose as many as you like." },
  { key: "where", title: "Where and when?", hint: "So the right team can help." },
] as const;
type StepKey = (typeof STEPS)[number]["key"] | "results";
const isStep = (v: string | null): v is StepKey => v === "results" || STEPS.some((s) => s.key === v);
const num = (s: string) => { const n = Number(s); return s.trim() !== "" && Number.isFinite(n) && n >= 0.1 && n <= 1000 ? Math.round(n * 100) / 100 : undefined; };

/** A small floor plan: the available area inside a notional room. Illustrative only: it carries no measurement. */
function Plan({ kind }: { kind: SpaceSize }) {
  const side = kind === "small" ? 14 : kind === "medium" ? 26 : 40;
  return (
    <svg className="xf-plan" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
      <rect x="4" y="4" width="40" height="40" rx="2" className="xf-plan-room" />
      {kind === "small" || kind === "medium" || kind === "large" ? <rect x="4" y={44 - side} width={side} height={side} rx="1.5" className="xf-plan-area" />
        : kind === "custom" ? <><rect x="4" y="18" width="30" height="26" rx="1.5" className="xf-plan-area" /><path d="M4 12h30M4 9v6M34 9v6M40 18v26M37 18h6M37 44h6" className="xf-plan-dim" /></>
        : <text x="24" y="31" textAnchor="middle" className="xf-plan-q">?</text>}
    </svg>
  );
}

/**
 * The Experience Finder. Five short optional questions, then recommendations computed in the browser by lib/finder.ts from published
 * suitability data. Nothing is sent anywhere and no contact detail is asked for. The step lives in the address (?step=), so the
 * browser's Back button moves between questions; the answers live in the session (lib/finderStore.ts), so the project brief can show
 * them. A recommendation is never added to the brief by itself: only the visitor's own "Add to project brief" does that.
 */
export function ExperienceFinder({ config, catalogue, labels, demos }: { config: FinderConfig; catalogue: FinderTech[]; labels: RecommendOptions["labels"]; demos: string[] }) {
  const params = useSearchParams();
  const sp = params.get("step");
  const step: StepKey = isStep(sp) ? sp : "event";
  const raw = useSyncExternalStore(subscribeFinder, readFinderRaw, () => "");
  const a = useMemo(() => cleanAnswers(parseFinder(raw), config), [raw, config]);
  const set = (next: FinderAnswers) => writeFinder(next);
  const go = (k: StepKey, replace = false) => {
    const url = new URL(window.location.href);
    if (k === "event") url.searchParams.delete("step"); else url.searchParams.set("step", k);
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    requestAnimationFrame(() => document.getElementById("xf-top")?.focus({ preventScroll: false }));
  };
  const [dims, setDims] = useState<{ width: string; depth: string; height: string } | null>(null);
  const dimText = dims ?? { width: a.dims?.width?.toString() ?? "", depth: a.dims?.depth?.toString() ?? "", height: a.dims?.height?.toString() ?? "" };
  const [more, setMore] = useState(false);

  const ref = useStoredReference();
  const sc = useEnquiryScope(ref);
  const { techBySlug, projects } = useContent();
  const res = useMemo(() => recommend(config, catalogue, a, { selected: sc.selected, labels }), [config, catalogue, a, sc.selected, labels]);

  // Measurement (inert without consent and a provider): once each time the results are opened, never the answers themselves.
  const shown = step === "results" && res.state !== "unanswered", resultCount = res.results.length, resultState = res.state;
  const reported = useRef(false);
  useEffect(() => {
    if (!shown) { reported.current = false; return; }
    if (reported.current) return;
    reported.current = true; trackEvent("finder_completed", { state: resultState, results: resultCount });
  }, [shown, resultState, resultCount]);

  const idx = STEPS.findIndex((s) => s.key === step);
  const answered = (k: string) => (k === "event" ? !!a.event : k === "objectives" ? a.objectives.length > 0 : k === "space" ? !!a.space : k === "preferences" ? a.preferences.length > 0 : !!a.market || !!a.date);
  const next = () => go(idx >= STEPS.length - 1 ? "results" : STEPS[idx + 1].key);
  const multi = (k: "objectives" | "preferences", key: string) => {
    const opts = visibleOptions(config, k), neutral = opts.find((o) => o.key === key)?.neutral;
    const cur = a[k];
    // "No preference" stands alone: choosing it clears the rest, and choosing anything else clears it.
    const nextList = cur.includes(key) ? cur.filter((x) => x !== key) : neutral ? [key] : [...cur.filter((x) => !opts.find((o) => o.key === x)?.neutral), key];
    set({ ...a, [k]: nextList });
  };
  const restart = () => { clearFinder(); setDims(null); setMore(false); go("event"); };
  const labelOf = (k: "event" | "objectives" | "preferences", key: string) => visibleOptions(config, k).find((o) => o.key === key)?.label ?? key;
  const summary: { step: StepKey; text: string }[] = [
    ...(a.event ? [{ step: "event" as const, text: labelOf("event", a.event) }] : []),
    ...a.objectives.map((k) => ({ step: "objectives" as const, text: labelOf("objectives", k) })),
    ...(a.space ? [{ step: "space" as const, text: `${SPACE_OPTIONS.find((s) => s.key === a.space)!.label}${a.space === "custom" && a.dims ? `: ${[a.dims.width && `${a.dims.width} m wide`, a.dims.depth && `${a.dims.depth} m deep`, a.dims.height && `${a.dims.height} m high`].filter(Boolean).join(", ")}` : a.space === "custom" ? "" : " space"}` }] : []),
    ...a.preferences.map((k) => ({ step: "preferences" as const, text: labelOf("preferences", k) })),
    ...(a.market ? [{ step: "where" as const, text: MARKET_OPTIONS.find((m) => m.key === a.market)!.label }] : []),
    ...(a.date ? [{ step: "where" as const, text: a.date }] : []),
  ];

  const card = (r: Recommendation) => {
    const t = techBySlug(r.slug);
    if (!t) return null;
    const used = projects.filter((p) => p.technologies.includes(r.slug)).slice(0, 2);
    const confirmed = r.reasons.filter((x) => x.kind === "confirmed"), related = r.reasons.filter((x) => x.kind === "related");
    const state = sc.stateOf(r.slug);
    return (
      <li key={r.slug} className="xf-card" data-finder-result={r.slug} data-tier={r.tier} data-in-brief={state !== "none" ? "1" : undefined}>
        <Link href={`/technologies/${r.slug}`} className="xf-pic" tabIndex={-1} aria-hidden="true"><TechPicture tech={t} sizes="(max-width: 700px) 100vw, 380px" /></Link>
        <div className="xf-body">
          <p className="xf-tier" data-tier={r.tier}>{r.tier === "match" ? "Recommended" : "Related"}{state !== "none" && <span className="xf-inbrief" data-finder-selected>In your brief</span>}</p>
          <h4><Link href={`/technologies/${r.slug}`}>{t.name}</Link></h4>
          <p className="xf-sum">{catalogue.find((x) => x.slug === r.slug)?.fit.why ?? t.summary}</p>
          <div className="xf-why" data-finder-why>
            <p className="xf-why-h">Why it is {r.tier === "match" ? "recommended" : "shown"}</p>
            <ul>
              {confirmed.map((x, i) => <li key={`c${i}`} data-kind="confirmed"><span aria-hidden="true">✓</span> {x.text}</li>)}
              {related.map((x, i) => <li key={`r${i}`} data-kind="related"><span aria-hidden="true">≈</span> {x.text} <small>(related, not confirmed for your answer)</small></li>)}
            </ul>
            {r.unknown.length > 0 && <p className="xf-unknown" data-finder-unknown>Not recorded: {r.unknown.join("; ").toLowerCase()}. Ask us and we will confirm.</p>}
          </div>
          {r.space && (
            <div className="xf-space" data-finder-space={r.space.state}>
              <p className="xf-space-h">{r.space.state === "fit" ? "Space: meets the recorded minimum" : r.space.state === "confirm" ? "Space confirmation required" : "Space to check"}</p>
              <p>{r.space.text}</p>
              {r.space.minimum && <p className="xf-space-min">{r.space.minimum}</p>}
            </div>
          )}
          {r.pairsWith.length > 0 && <p className="xf-pairs" data-finder-pairs>Works well with {r.pairsWith.slice(0, 3).map((s, i) => <span key={s}>{i > 0 ? ", " : ""}<Link href={`/technologies/${s}`}>{techBySlug(s)?.name ?? s}</Link></span>)}</p>}
          {used.length > 0 && <p className="xf-used" data-finder-projects>Seen in {used.map((p, i) => <span key={p.slug}>{i > 0 ? " and " : ""}<Link href={`/work/${p.slug}`}>{p.title}</Link></span>)}</p>}
          <div className="xf-acts">
            <AddToBrief slug={r.slug} name={t.name} />
            <Link href={`/technologies/${r.slug}`} className="btn" data-finder-details>View details</Link>
            {demos.includes(r.slug) && <Link href={`/technologies/${r.slug}#demo`} className="xf-link" data-finder-demo>Try the interactive demonstration</Link>}
          </div>
        </div>
      </li>
    );
  };

  if (step === "results") {
    const matches = res.results.filter((r) => r.tier === "match"), related = res.results.filter((r) => r.tier === "related");
    // Confirmed matches first, then matches whose space still needs confirming; related ones lead only when nothing is confirmed.
    const needsSpace = (r: Recommendation) => r.space?.state === "confirm";
    const lead = matches.length ? [...matches.filter((r) => !needsSpace(r)), ...matches.filter(needsSpace)] : related;
    const shown = more ? lead : lead.slice(0, config.initial);
    const group = (list: Recommendation[], key: string, title: string, note?: string) => list.length > 0 && (
      <section className="xf-group" data-finder-group={key} aria-label={title}>
        <h3 className="xf-group-h"><span>{title}</span> <small>{list.length}</small></h3>
        {note && <p className="xf-group-note">{note}</p>}
        <ul className="xf-list">{list.map(card)}</ul>
      </section>
    );
    return (
      <div className="xf" data-finder-step="results" data-finder-state={res.state}>
        <div className="xf-head" id="xf-top" tabIndex={-1}>
          <p className="eyebrow">Your recommendations</p>
          <h2>{res.state === "matches" ? `${techCount(matches.length)} recommended for your answers` : res.state === "related" ? "No confirmed match yet. These are related." : res.state === "unanswered" ? "Tell us a little more" : "We cannot recommend from these answers alone"}</h2>
          {summary.length > 0 && (
            <ul className="xf-answers" aria-label="Your answers" data-finder-answers>
              {summary.map((s, i) => <li key={i}><button type="button" className="chip" onClick={() => go(s.step)} aria-label={`${s.text}: change this answer`}>{s.text} <span aria-hidden="true">✎</span></button></li>)}
            </ul>
          )}
          <div className="xf-headacts">
            <button type="button" className="btn" onClick={() => go("event")} data-finder-edit>Edit answers</button>
            <button type="button" className="xf-link" onClick={restart} data-finder-restart>Start again</button>
          </div>
        </div>

        {res.state === "related" && <p className="xf-note" role="note" data-finder-related-note>None of our technologies is recorded as a confirmed fit for every answer you gave. The ones below share a category, a tag or a project type with what you chose: a starting point, not a promise. Tell us about your project and we will confirm what suits it.</p>}
        {(res.state === "none" || res.state === "unanswered") && (
          <div className="xf-empty" data-finder-empty>
            <p>{res.state === "unanswered" ? "You skipped every question, so there is nothing to base a recommendation on. Answer one or two, or go straight to the full catalogue." : config.noMatch ?? "We do not have enough recorded about our technologies to recommend one for this combination honestly. That does not mean we cannot build it: most of our work is engineered to the brief."}</p>
            <div className="xf-acts">
              <button type="button" className="btn btn-primary" onClick={() => go("event")}>Change my answers</button>
              <Link href="/technologies#browse" className="btn">Browse all technologies</Link>
              <Link href="/project-brief" className="btn" data-finder-talk>Describe your project to our team</Link>
            </div>
          </div>
        )}

        {res.conflicts.length > 0 && (
          <div className="xf-note" role="note" data-finder-conflicts>
            <p><b>Worth checking in your brief</b></p>
            <ul>{res.conflicts.map((x, i) => <li key={`${x.slug}${i}`}>{x.reason}</li>)}</ul>
          </div>
        )}
        {lead.length > 0 && (
          <>
            <p className="xf-rule">Nothing is added to your project brief unless you add it.</p>
            <div data-finder-results>
              {matches.length > 0 ? (
                <>
                  {group(shown.filter((r) => !needsSpace(r)), "confirmed", "Confirmed matches")}
                  {group(shown.filter(needsSpace), "space", "Space confirmation required", "These suit your other answers. Whether they fit your space is not confirmed: either a dimension is still needed, or Enginious has to confirm the installation requirements. Each card says which.")}
                </>
              ) : group(shown, "related", "Relevant alternatives")}
            </div>
            {lead.length > config.initial && <button type="button" className="btn xf-more" aria-expanded={more} onClick={() => setMore((v) => !v)} data-finder-more>{more ? "Show fewer" : `Show ${lead.length - config.initial} more`}</button>}
          </>
        )}
        {matches.length > 0 && related.length > 0 && (
          <details className="xf-fold" data-finder-related>
            <summary>Relevant alternatives: {techCount(related.length)} related, not confirmed for your answers</summary>
            <ul className="xf-list">{related.map(card)}</ul>
          </details>
        )}
        {res.excluded.length > 0 && (
          <details className="xf-fold" data-finder-excluded>
            <summary>Not suggested: {res.excluded.length === 1 ? "one technology" : `${res.excluded.length} technologies`}, and why</summary>
            <ul className="xf-out">{res.excluded.map((x) => <li key={x.slug}><Link href={`/technologies/${x.slug}`}>{x.name}</Link>: {x.reason}</li>)}</ul>
          </details>
        )}

        <div className="xf-dock" data-finder-dock>
          <p role="status"><b data-finder-brief-count>{sc.total}</b> {sc.total === 1 ? "technology" : "technologies"} in your project brief{ref ? `, with ${ref.title} as the reference project` : ""}</p>
          <div className="xf-acts">
            <Link href="/technologies#browse" className="btn" data-finder-explore>Continue exploring</Link>
            <Link href="/project-brief" className="btn btn-primary" data-finder-review>Review my project brief →</Link>
          </div>
        </div>
      </div>
    );
  }

  const s = STEPS[idx];
  const opt = (k: "event" | "objectives" | "preferences") => visibleOptions(config, k);
  return (
    <div className="xf" data-finder-step={step}>
      <div className="xf-progress" aria-label="Progress">
        <ol>
          {STEPS.map((x, i) => (
            <li key={x.key} data-state={i === idx ? "current" : answered(x.key) ? "done" : "todo"}>
              <button type="button" onClick={() => go(x.key)} aria-current={i === idx ? "step" : undefined} aria-label={`Question ${i + 1} of ${STEPS.length}: ${x.title}${answered(x.key) ? " (answered)" : ""}`}><span aria-hidden="true">{i + 1}</span></button>
            </li>
          ))}
        </ol>
        <p className="xf-count" role="status" data-finder-progress>Question {idx + 1} of {STEPS.length} · every question is optional</p>
      </div>

      <div className="xf-q">
        <fieldset className="xf-panel">
          <legend id="xf-top" tabIndex={-1}><span className="xf-qn" aria-hidden="true">{String(idx + 1).padStart(2, "0")}</span>{s.title}</legend>
          <p className="muted xf-hint">{s.hint}</p>

          {step === "event" && <div className="xf-opts" role="radiogroup" aria-label={s.title}>{opt("event").map((o) => <button key={o.key} type="button" role="radio" aria-checked={a.event === o.key} className="xf-opt" data-finder-option={o.key} onClick={() => set({ ...a, event: a.event === o.key ? undefined : o.key })}>{o.label}</button>)}</div>}

          {(step === "objectives" || step === "preferences") && <div className="xf-opts" role="group" aria-label={s.title}>{opt(step).map((o) => <button key={o.key} type="button" aria-pressed={a[step].includes(o.key)} className="xf-opt" data-finder-option={o.key} onClick={() => multi(step, o.key)}>{o.label}</button>)}</div>}

          {step === "space" && (
            <>
              <div className="xf-opts xf-opts-space" role="radiogroup" aria-label={s.title}>{SPACE_OPTIONS.map((o) => { const what = o.key === "small" || o.key === "medium" || o.key === "large" ? config.spaces[o.key] : o.key === "custom" ? "Enter width, depth or height" : "We will not filter by space"; return (
                <button key={o.key} type="button" role="radio" aria-checked={a.space === o.key} className="xf-opt xf-opt-space" data-finder-option={o.key} onClick={() => set({ ...a, space: a.space === o.key ? undefined : (o.key as SpaceSize), dims: o.key === "custom" ? a.dims : undefined })}>
                  <Plan kind={o.key} /><span className="xf-opt-t"><b>{o.label}</b><small data-finder-space-range={o.key}>{what}</small></span>
                </button>); })}</div>
              <p className="muted xf-hint" data-finder-space-note>{config.spaceNote} The floor plans are illustrative.</p>
              {a.space === "custom" && (
                <div className="xf-dims" data-finder-dims>
                  {(["width", "depth", "height"] as const).map((d) => (
                    <div className="field" key={d}><label htmlFor={`xf-${d}`}>{d[0].toUpperCase() + d.slice(1)} (metres, optional)</label>
                      <input id={`xf-${d}`} className="input" type="number" inputMode="decimal" min="0.1" max="1000" step="0.1" value={dimText[d]} onChange={(e) => { const t = { ...dimText, [d]: e.target.value }; setDims(t); set({ ...a, dims: { width: num(t.width), depth: num(t.depth), height: num(t.height) } }); }} /></div>
                  ))}
                  <p className="muted xf-hint">Give what you know. Where a technology has a confirmed minimum installation space we compare it with your figures (the floor plan may be turned) and tell you exactly what still needs confirming. Nothing is assumed for a figure you leave empty.</p>
                </div>
              )}
            </>
          )}

          {step === "where" && (
            <>
              <div className="xf-opts" role="radiogroup" aria-label="Where will it take place?">{MARKET_OPTIONS.map((o) => <button key={o.key} type="button" role="radio" aria-checked={a.market === o.key} className="xf-opt" data-finder-option={o.key} onClick={() => { const market = a.market === o.key ? undefined : o.key; set({ ...a, market }); if (isOffice(market)) writeOffice(market); }}>{o.label}</button>)}</div>
              <div className="field xf-date"><label htmlFor="xf-date">When does it open? (optional)</label><input id="xf-date" className="input" type="date" value={a.date ?? ""} onChange={(e) => set({ ...a, date: e.target.value || undefined })} /></div>
              <p className="muted xf-hint">Your enquiry, if you send one, goes to the team for that region. You can change it before sending.</p>
            </>
          )}

          <div className="xf-nav">
            {idx > 0 ? <button type="button" className="btn" onClick={() => go(STEPS[idx - 1].key)} data-finder-back>← Back</button> : <span />}
            <span className="xf-nav-r">
              {!answered(step) && <button type="button" className="xf-link" onClick={next} data-finder-skip>Skip this question</button>}
              <button type="button" className="btn btn-primary" onClick={next} data-finder-next>{idx >= STEPS.length - 1 ? "See recommendations →" : "Next →"}</button>
            </span>
          </div>
        </fieldset>

        <aside className="xf-live" aria-label="So far" data-finder-live>
          <p className="eyebrow">So far</p>
          <p className="xf-live-n"><b>{res.results.filter((r) => r.tier === "match").length}</b><span>recommended from {catalogue.filter((t) => !t.fit.hidden).length} technologies</span></p>
          {summary.length > 0 ? <ul className="xf-answers">{summary.map((x, i) => <li key={i}><span className="chip" aria-hidden="false">{x.text}</span></li>)}</ul> : <p className="muted">Your answers appear here as you go.</p>}
          <div className="xf-live-acts">
            {res.criteria > 0 && <button type="button" className="xf-link" onClick={() => go("results")} data-finder-jump>See recommendations now</button>}
            {summary.length > 0 && <button type="button" className="xf-link" onClick={restart} data-finder-restart>Start again</button>}
          </div>
        </aside>
      </div>
    </div>
  );
}
