"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveSuitability, type BulkResult, type FitField } from "@/app/(admin)/admin/actions/content";
import { FIT_SPACES, SPACE_OPTIONS, recommend, visibleOptions, type FinderAnswers, type FinderConfig, type FinderTech, type RecommendOptions, type SpaceSize } from "@/lib/finder";

export interface LabTech { id: string; version: number; status: string; slug: string; title: string; category: string; fit_events: string[]; fit_objectives: string[]; fit_preferences: string[]; fit_spaces: string[] }
const QUESTIONS: { field: FitField; label: string }[] = [{ field: "fit_events", label: "Kinds of project" }, { field: "fit_objectives", label: "Objectives" }, { field: "fit_preferences", label: "Kind of experience" }, { field: "fit_spaces", label: "Space sizes" }];
const num = (s: string) => { const n = Number(s); return s.trim() !== "" && Number.isFinite(n) && n > 0 ? n : undefined; };

export function FinderLab({ work, live, workTechs, liveTechs, labels, rows }: { work: FinderConfig; live: FinderConfig | null; workTechs: FinderTech[]; liveTechs: FinderTech[]; labels: RecommendOptions["labels"]; rows: LabTech[] }) {
  // ------------------------------------------------------------------------------------------------------------ preview
  const [source, setSource] = useState<"work" | "live">("work");
  const cfg = source === "live" && live ? live : work;
  const techs = source === "live" ? liveTechs : workTechs;
  const [a, setA] = useState<FinderAnswers>({ objectives: [], preferences: [] });
  const [dims, setDims] = useState({ width: "", depth: "", height: "" });
  const [brief, setBrief] = useState<string[]>([]);
  const answers: FinderAnswers = { ...a, ...(a.space === "custom" ? { dims: { width: num(dims.width), depth: num(dims.depth), height: num(dims.height) } } : {}) };
  const res = recommend(cfg, techs, answers, { selected: brief, labels }); // cheap: a few dozen records, pure
  const flip = (k: "objectives" | "preferences", key: string) => setA((x) => ({ ...x, [k]: x[k].includes(key) ? x[k].filter((y) => y !== key) : [...x[k], key] }));
  const STATE: Record<string, string> = { unanswered: "No answers yet: a visitor sees no recommendations until at least one question is answered.", matches: "Confirmed matches found.", related: "No confirmed match. Visitors are told so, and see these as related alternatives.", none: "Nothing can be recommended for these answers. Visitors are told so and offered the catalogue and the enquiry form." };

  // ------------------------------------------------------------------------------------------------------------- matrix
  const router = useRouter();
  const [field, setField] = useState<FitField>("fit_events");
  const [edits, setEdits] = useState<Record<string, string[]>>({}); // `${field}:${id}` -> values
  const [q, setQ] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [results, setResults] = useState<BulkResult[] | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const cols = field === "fit_spaces" ? FIT_SPACES.map((k) => ({ key: k as string, label: SPACE_OPTIONS.find((s) => s.key === k)!.label })) : (field === "fit_events" ? work.events : field === "fit_objectives" ? work.objectives : work.preferences).filter((x) => !x.neutral).map((x) => ({ key: x.key, label: x.label }));
  const valuesOf = (r: LabTech) => edits[`${field}:${r.id}`] ?? r[field];
  const shown = rows.filter((r) => (!q.trim() || r.title.toLowerCase().includes(q.trim().toLowerCase())) && (!onlyEmpty || r.fit_events.length + r.fit_objectives.length + r.fit_preferences.length + r.fit_spaces.length === 0));
  const dirty = Object.keys(edits).filter((k) => k.startsWith(`${field}:`));
  const toggle = (r: LabTech, key: string) => {
    const cur = valuesOf(r), next = cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key];
    const same = next.length === r[field].length && next.every((x) => r[field].includes(x));
    setEdits((e) => { const n = { ...e }; if (same) delete n[`${field}:${r.id}`]; else n[`${field}:${r.id}`] = next; return n; });
    setResults(null);
  };
  const save = () => start(async () => {
    setError("");
    const payload = dirty.map((k) => { const id = k.slice(field.length + 1); return { id, version: rows.find((r) => r.id === id)!.version, values: edits[k] }; });
    const r = await saveSuitability({ field, rows: payload });
    if (!r.ok) { setError(r.error); return; }
    setResults(r.data!.results);
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(`${field}:`) || !r.data!.results.find((x) => x.id === k.slice(field.length + 1))?.ok)));
    router.refresh();
  });

  return (
    <>
      <section className="adm-card" aria-labelledby="fp-h" data-finder-preview>
        <h2 id="fp-h">Recommendation preview</h2>
        <p className="adm-hint" style={{ margin: "6px 0 12px" }}>The same rules as the public page. Working copies shows what visitors would get if every technology and the Finder record were published as they stand now.</p>
        <div className="adm-tabs" role="group" aria-label="What to test">
          <button type="button" className={`adm-btn adm-btn-sm ${source === "work" ? "adm-btn-primary" : ""}`} aria-pressed={source === "work"} onClick={() => setSource("work")} data-preview-source="work">Working copies ({workTechs.length})</button>
          <button type="button" className={`adm-btn adm-btn-sm ${source === "live" ? "adm-btn-primary" : ""}`} aria-pressed={source === "live"} onClick={() => setSource("live")} data-preview-source="live">Published ({liveTechs.length})</button>
        </div>
        <div className="adm-grid adm-grid-2" style={{ marginTop: 14 }}>
          <div className="adm-field"><label htmlFor="pv-event">What are you planning?</label>
            <select id="pv-event" value={a.event ?? ""} onChange={(e) => setA((x) => ({ ...x, event: e.target.value || undefined }))}><option value="">(skipped)</option>{visibleOptions(cfg, "event").map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></div>
          <div className="adm-field"><label htmlFor="pv-space">Space</label>
            <select id="pv-space" value={a.space ?? ""} onChange={(e) => setA((x) => ({ ...x, space: (e.target.value || undefined) as SpaceSize | undefined }))}><option value="">(skipped)</option>{SPACE_OPTIONS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
            {a.space === "custom" && <div style={{ display: "flex", gap: 8, marginTop: 8 }}>{(["width", "depth", "height"] as const).map((d) => <input key={d} type="number" min="0.1" step="0.1" inputMode="decimal" placeholder={`${d} (m)`} aria-label={`${d} in metres`} value={dims[d]} onChange={(e) => setDims((x) => ({ ...x, [d]: e.target.value }))} data-preview-dim={d} />)}</div>}
          </div>
          <fieldset className="adm-fieldset"><legend>What do you want to achieve?</legend><div className="adm-chips">{visibleOptions(cfg, "objectives").map((x) => <label key={x.key} className="adm-check"><input type="checkbox" checked={a.objectives.includes(x.key)} onChange={() => flip("objectives", x.key)} data-preview-objective={x.key} /> {x.label}</label>)}</div></fieldset>
          <fieldset className="adm-fieldset"><legend>Experience preferences</legend><div className="adm-chips">{visibleOptions(cfg, "preferences").map((x) => <label key={x.key} className="adm-check"><input type="checkbox" checked={a.preferences.includes(x.key)} onChange={() => flip("preferences", x.key)} data-preview-preference={x.key} /> {x.label}</label>)}</div></fieldset>
        </div>
        <div className="adm-field" style={{ marginTop: 10 }}><label htmlFor="pv-brief">Already in the visitor&apos;s brief (tests curated combinations and &quot;do not recommend together&quot;)</label>
          <select id="pv-brief" value="" onChange={(e) => { if (e.target.value) setBrief((b) => [...b, e.target.value]); }}><option value="">Add a technology...</option>{techs.filter((t) => !brief.includes(t.slug)).map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}</select>
          {brief.length > 0 && <div className="adm-chips" style={{ marginTop: 6 }}>{brief.map((s) => <button key={s} type="button" className="adm-chip" onClick={() => setBrief((b) => b.filter((x) => x !== s))} aria-label={`Remove ${s}`}>{techs.find((t) => t.slug === s)?.name ?? s} ✕</button>)}</div>}
        </div>
        <p className={`adm-alert ${res.state === "matches" ? "adm-alert-ok" : "adm-alert-info"}`} role="status" style={{ marginTop: 14 }} data-preview-state={res.state}>{STATE[res.state]} {res.results.length} recommended, {res.excluded.length} left out by a rule, {techs.length - res.results.length - res.excluded.length} not suggested (nothing recorded for these answers).</p>
        {res.results.length > 0 && (
          <div className="adm-tablewrap"><table className="adm-table" data-preview-results>
            <thead><tr><th scope="col">#</th><th scope="col">Technology</th><th scope="col">Shown as</th><th scope="col">Why (shown to visitors)</th><th scope="col">Space</th><th scope="col">Works well with</th><th scope="col">Not recorded</th></tr></thead>
            <tbody>{res.results.map((r, i) => (
              <tr key={r.slug} data-preview-result={r.slug} data-tier={r.tier}>
                <td className="num">{i + 1}{i === cfg.initial - 1 && res.results.length > cfg.initial ? " (fold)" : ""}</td>
                <td>{r.name}</td>
                <td><span className="adm-badge" data-s={r.tier === "match" ? "published" : "draft"}>{r.tier === "match" ? "Confirmed match" : "Related"}</span></td>
                <td><ul style={{ margin: 0, paddingLeft: 16 }}>{r.reasons.map((x, n) => <li key={n}>{x.text} <span className="adm-help">({x.kind})</span></li>)}</ul></td>
                <td className="adm-help" data-preview-space={r.space?.state}>{r.space ? <><b>{r.space.state === "fit" ? "Meets the minimum" : r.space.state === "confirm" ? "Confirmation required" : "To check"}</b><br />{r.space.text}{r.space.minimum && <><br />{r.space.minimum}</>}</> : "No rule applies"}</td>
                <td className="adm-help" data-preview-pairs={r.pairsWith.join(",")}>{r.pairsWith.map((x) => techs.find((t) => t.slug === x)?.name ?? x).join(", ") || "None"}</td>
                <td className="adm-help">{r.unknown.join("; ") || "None"}</td>
              </tr>))}</tbody>
          </table></div>
        )}
        {res.conflicts.length > 0 && <div className="adm-alert adm-alert-warn" role="note" style={{ marginTop: 10 }} data-preview-conflicts><b>Conflicts inside the brief (shown to the visitor, nothing is removed):</b><ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{res.conflicts.map((x, i) => <li key={i}>{x.reason}</li>)}</ul></div>}
        {res.excluded.length > 0 && <details style={{ marginTop: 10 }} data-preview-excluded><summary>Left out by a rule ({res.excluded.length})</summary><ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>{res.excluded.map((x) => <li key={x.slug} data-preview-excluded-item={x.slug}><b>{x.name}</b>: {x.reason}</li>)}</ul></details>}
      </section>

      <section className="adm-card" aria-labelledby="fm-h" data-finder-matrix>
        <h2 id="fm-h">Suitability of every technology</h2>
        <p className="adm-hint" style={{ margin: "6px 0 12px" }}>Tick only what Enginious is confident about. An empty row means not recorded: the Finder then neither recommends the technology for that question nor leaves it out. Changes are saved to working copies; publish the technologies afterwards (Technologies list, tick them, Publish selected).</p>
        <div className="adm-toolbar" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div className="adm-tabs" role="group" aria-label="Question">{QUESTIONS.map((x) => <button key={x.field} type="button" className={`adm-btn adm-btn-sm ${field === x.field ? "adm-btn-primary" : ""}`} aria-pressed={field === x.field} onClick={() => { setField(x.field); setResults(null); }} data-matrix-field={x.field}>{x.label}</button>)}</div>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search technologies" aria-label="Search technologies" style={{ maxWidth: 220 }} />
          <label className="adm-check"><input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} data-matrix-empty /> Only technologies with nothing recorded</label>
        </div>
        <div className="adm-tablewrap" style={{ marginTop: 10, maxHeight: "70vh", overflow: "auto" }}>
          <table className="adm-table" data-matrix-table>
            <thead><tr><th scope="col">Technology ({shown.length})</th>{cols.map((c) => <th key={c.key} scope="col" style={{ fontWeight: 600, fontSize: "0.78rem", minWidth: 84 }}>{c.label}</th>)}</tr></thead>
            <tbody>{shown.map((r) => { const v = valuesOf(r); const changed = `${field}:${r.id}` in edits; return (
              <tr key={r.id} data-matrix-row={r.slug} data-changed={changed ? "1" : undefined} style={changed ? { background: "rgba(242,184,75,0.08)" } : undefined}>
                <th scope="row" style={{ textAlign: "left", fontWeight: 500 }}><Link href={`/admin/content/technology/${r.id}`}>{r.title}</Link>{r.status !== "published" && <span className="adm-help"> ({r.status})</span>}</th>
                {cols.map((c) => <td key={c.key} style={{ textAlign: "center" }}><input type="checkbox" checked={v.includes(c.key)} onChange={() => toggle(r, c.key)} aria-label={`${r.title}: ${c.label}`} data-matrix-cell={c.key} style={{ width: 20, height: 20 }} /></td>)}
              </tr>); })}</tbody>
          </table>
        </div>
        <div className="adm-actions" style={{ marginTop: 12 }}>
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy || !dirty.length} onClick={save} data-matrix-save>{busy ? "Saving..." : dirty.length ? `Save ${dirty.length} changed technolog${dirty.length === 1 ? "y" : "ies"}` : "No changes"}</button>
          {dirty.length > 0 && <button type="button" className="adm-btn adm-btn-ghost" disabled={busy} onClick={() => setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(`${field}:`))))}>Discard changes</button>}
        </div>
        {error && <p className="adm-err" role="alert" style={{ marginTop: 8 }}>{error}</p>}
        {results && <div role="status" style={{ marginTop: 10 }} data-matrix-results><b>{results.filter((r) => r.ok).length} of {results.length} saved.</b> Only working copies were changed; nothing was published.{results.some((r) => !r.ok) && <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{results.filter((r) => !r.ok).map((r) => <li key={r.id} style={{ color: "var(--a-warn)" }}>{r.title}: {r.message}</li>)}</ul>}</div>}
      </section>
    </>
  );
}
