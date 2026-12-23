"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useContent } from "@/components/ContentProvider";
import { Photo } from "@/components/Photo";
import { SentNotes } from "@/components/SentNotes";
import { TechPicture } from "@/components/TechPicture";
import { useEnquiryScope, useStoredReference } from "@/components/useEnquiryScope";
import { BUDGETS, type RegionKey } from "@/content/site";
import { clearRef } from "@/lib/briefRef";
import { techCount } from "@/lib/briefScope";
import { MAX_ENQUIRY_TECH, spaceText } from "@/lib/enquiry";
import { isOffice, readOffice, writeOffice } from "@/lib/enquiryRegion";
import { submitEnquiry, type SubmitOutcome } from "@/lib/enquirySubmit";
import { trackEvent } from "@/components/ConsentGate";
import { firstTime } from "@/lib/consent";

import { SPACE_OPTIONS, cleanAnswers, visibleOptions, type FinderAnswers, type FinderConfig, type SpaceSize } from "@/lib/finder";
import { clearFinder, parseFinder, readFinderRaw, subscribeFinder, writeFinder } from "@/lib/finderStore";

const STEPS = [{ key: "selection", title: "Your selection" }, { key: "project", title: "Your project" }, { key: "contact", title: "Details and contact" }, { key: "review", title: "Review and send" }] as const;
type StepKey = (typeof STEPS)[number]["key"];
const isStep = (v: string | null): v is StepKey => STEPS.some((s) => s.key === v);
const OFFICE: Record<RegionKey, string> = { uae: "Dubai: Global Headquarters", ksa: "Riyadh: Saudi Arabia Branch", europe: "Poznań, Poland: European Branch" };
const MAX_FILES = 3, MAX_TOTAL = 4 * 1024 * 1024, ALLOWED_EXT = /\.(pdf|jpe?g|png|webp)$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const num = (s: string) => { const n = Number(s); return s.trim() !== "" && Number.isFinite(n) && n >= 0.1 && n <= 1000 ? Math.round(n * 100) / 100 : undefined; };
const noop = () => () => {};
type Done = { reference: string; attach?: SubmitOutcome; omitted: string[]; checked: boolean; referenceLost?: string };

/**
 * The project brief: a review-and-complete view of the SAME enquiry the header brief and the Contact form build. The selection is the
 * shared state (useEnquiryScope), the reference project is the session's, the Finder answers are the Finder's (lib/finderStore.ts), and
 * sending goes through the same call as Contact (lib/enquirySubmit.ts). Nothing here is a second shortlist.
 * Privacy: what the visitor types on this page (venue, notes, contact details, files) is held in memory only and is gone on reload;
 * only the selection and the non-personal Finder answers were already in the browser's storage.
 */
export function BriefConfigurator({ config, finderLive }: { config: FinderConfig; finderLive: boolean }) {
  const params = useSearchParams();
  const sp = params.get("step");
  const step: StepKey = isStep(sp) ? sp : "selection";
  const idx = STEPS.findIndex((s) => s.key === step);
  const top = useRef<HTMLHeadingElement>(null);
  const go = (k: StepKey) => {
    const url = new URL(window.location.href);
    if (k === "selection") url.searchParams.delete("step"); else url.searchParams.set("step", k);
    window.history.pushState(null, "", url);
    if (k === "review") trackEvent("brief_review", { technologies: sc.selected.length, with_project: !!ref });
    requestAnimationFrame(() => top.current?.focus());
  };

  const { regions, general, techBySlug, techCategories, imageById } = useContent();
  const ref = useStoredReference();
  const sc = useEnquiryScope(ref);
  const raw = useSyncExternalStore(subscribeFinder, readFinderRaw, () => "");
  const a = useMemo(() => cleanAnswers(parseFinder(raw), config), [raw, config]);
  const usedFinder = raw !== "";
  const set = (next: FinderAnswers) => writeFinder(next);

  // Typed on this page: memory only.
  const [f, setF] = useState({ country: "", city: "", venue: "", dateTo: "", installNote: "", attendance: "", budget: "", message: "", name: "", email: "", company: "", website: "" });
  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const [dims, setDims] = useState<{ width: string; depth: string; height: string } | null>(null);
  const dimText = dims ?? { width: a.dims?.width?.toString() ?? "", depth: a.dims?.depth?.toString() ?? "", height: a.dims?.height?.toString() ?? "" };
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ s: "idle" | "sending" } | { s: "error"; message: string } | ({ s: "done" } & Done)>({ s: "idle" });
  const [confirmClear, setConfirmClear] = useState(false);
  const idRef = useRef<string | null>(null);

  const storedOffice = useSyncExternalStore(noop, readOffice, () => null);
  const [picked, setPicked] = useState<RegionKey | null>(null);
  const region: RegionKey = picked ?? (isOffice(storedOffice) ? storedOffice : isOffice(a.market) ? a.market : "uae");
  const email = regions[region].email ?? general.email;

  const name = (s: string) => techBySlug(s)?.name ?? s;
  const cat = (k: string | undefined) => techCategories.find((c) => c.key === k)?.label;
  const opts = (k: "event" | "objectives" | "preferences") => visibleOptions(config, k);
  const labelOf = (k: "event" | "objectives" | "preferences", key: string) => opts(k).find((o) => o.key === key)?.label ?? key;
  const multi = (k: "objectives" | "preferences", key: string) => {
    const neutral = opts(k).find((o) => o.key === key)?.neutral, cur = a[k];
    set({ ...a, [k]: cur.includes(key) ? cur.filter((x) => x !== key) : neutral ? [key] : [...cur.filter((x) => !opts(k).find((o) => o.key === x)?.neutral), key] });
  };
  const refCover = ref ? [ref.cover, ...(ref.media ?? [])].find((id): id is string => !!id && !!imageById(id)) : undefined;
  const space = a.space ? { size: a.space, ...(a.space === "custom" ? a.dims : {}) } : undefined;

  const checkContact = () => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = "Please enter your name.";
    if (!EMAIL.test(f.email.trim())) e.email = "Please enter a valid email address.";
    if (f.message.trim().length < 10) e.message = "Please tell us a little about the project (at least 10 characters).";
    if (f.attendance.trim() && !/^\d{1,8}$/.test(f.attendance.trim())) e.attendance = "Please enter a whole number, or leave it empty.";
    if (f.dateTo && a.date && f.dateTo < a.date) e.dateTo = "The end date is before the start date.";
    return e;
  };
  const toReview = () => {
    const e = checkContact();
    setErrors(e);
    if (e.attendance || e.dateTo) { go("project"); return; }
    if (Object.keys(e).length) { requestAnimationFrame(() => document.querySelector<HTMLElement>(".pb [aria-invalid='true']")?.focus()); return; }
    go("review");
  };

  async function send() {
    if (state.s === "sending") return;
    const e = checkContact();
    setErrors(e);
    if (Object.keys(e).length) { go(e.attendance || e.dateTo ? "project" : "contact"); return; }
    if (sc.over > 0) { go("selection"); return; }
    const ev = a.event ? opts("event").find((o) => o.key === a.event) : undefined;
    const projectType = !ev ? undefined : ev.neutral ? "other" : (ev.projectTypes ?? []).some((p) => p === "permanent" || p === "centre") ? "permanent" : "event";
    const brief = {
      event: a.event, objectives: a.objectives, preferences: a.preferences, space,
      city: f.city.trim() || undefined, venue: f.venue.trim() || undefined, dateTo: f.dateTo || undefined, installNote: f.installNote.trim() || undefined,
      attendance: f.attendance.trim() ? Number(f.attendance.trim()) : undefined, finder: usedFinder && finderLive ? true : undefined,
    };
    setState({ s: "sending" });
    const r = await submitEnquiry({
      submissionId: (idRef.current ??= crypto.randomUUID()), region, name: f.name.trim(), email: f.email.trim(), company: f.company.trim(), country: f.country.trim(), projectType,
      eventDate: a.date ?? "", budget: f.budget, message: f.message.trim(), technologies: sc.selected, referenceProject: ref?.slug, referenceProjectId: ref?.id, website: f.website, sourcePath: window.location.pathname, brief,
    }, files, email, (i) => { if (firstTime(`enquiry:${idRef.current}`)) trackEvent("enquiry_success", { form: "project-brief", region: i.region, technologies: i.technologies, with_project: i.hasReference }); });
    if (r.kind === "done") {
      const lost = r.referenceKept === false ? ref?.title ?? "The reference project" : undefined;
      const omitted = r.omitted.map(name);
      // Stored: forget the whole completed enquiry (selection, reference project, left-out lists, Finder answers). The office is kept.
      sc.forgetEnquiry(); clearFinder(); setFiles([]); writeOffice(region);
      setState({ s: "done", reference: r.reference, attach: r.attach, omitted, checked: r.checked, referenceLost: lost });
      requestAnimationFrame(() => top.current?.focus());
      return;
    }
    if (r.kind === "fields") {
      setErrors(r.errors);
      setState({ s: "error", message: r.message });
      const where: StepKey = r.errors.technologies ? "selection" : r.errors.brief || r.errors.eventDate || r.errors.budget || r.errors.country ? "project" : "contact";
      go(where);
      return;
    }
    setState({ s: "error", message: r.message }); // nothing is cleared: every input stays exactly as it was
  }

  const fe = (k: string) => (errors[k] ? <p id={`pe-${k}`} className="err">{errors[k]}</p> : null);
  const inv = (k: string) => ({ "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `pe-${k}` : undefined }) as const;

  if (state.s === "done") {
    return (
      <div className="pb" data-brief-step="done">
        <div className="xf-panel pb-done" role="status">
          <p className="eyebrow">Project brief received</p>
          <h2 ref={top} tabIndex={-1}>Thank you. We have your brief.</h2>
          <p className="lede">Your reference is <strong className="accent" style={{ fontFamily: "var(--font-code)" }} data-brief-reference>{state.reference}</strong>. Keep it if you contact us about this project.</p>
          <SentNotes omitted={state.omitted} checked={state.checked} referenceLost={state.referenceLost} />
          {state.attach && state.attach.stored > 0 && <p className="muted">{state.attach.stored} file{state.attach.stored === 1 ? "" : "s"} attached and stored privately.</p>}
          {state.attach && state.attach.failed.length > 0 && <p className="err" role="alert">Your brief was received, but not every file could be attached: {state.attach.failed.join(" ")} You can email them to {email}, quoting the reference.</p>}
          <div className="xf-acts" style={{ marginTop: 18 }}><Link href="/work" className="btn">Explore our work</Link><Link href="/technologies" className="btn">Explore technologies</Link></div>
        </div>
      </div>
    );
  }

  const selection = (editable: boolean) => (
    <div data-brief-selection data-tech-total={sc.selected.length}>
      <p className="pb-total" role="status" data-enquiry-total>{sc.selected.length === 0 ? <>Start with your idea. You can add technologies later.</> : <><b>{techCount(sc.selected.length)}</b> will be sent with this brief</>}{ref ? <> · {sc.own.length} personally selected · {sc.chosen.length} from {ref.title}</> : null}</p>
      {ref && (
        <div className="pb-ref" data-ref-project={ref.slug}>
          {refCover && <span className="pb-ref-ph" aria-hidden="true"><Photo id={refCover} sizes="96px" label={false} /></span>}
          <div><p className="eyebrow">Reference project</p><p className="pb-ref-t"><Link href={`/work/${ref.slug}`}>{ref.title}</Link></p><p className="muted">Sent with your brief so the team knows what you have in mind.</p></div>
          {editable && <button type="button" className="btn" data-ref-project-remove onClick={clearRef} aria-label={`Remove the reference project ${ref.title}`}>Remove</button>}
        </div>
      )}
      {sc.own.length > 0 && (
        <div className="pb-group" data-tech-own>
          <p className="pb-glabel">{ref ? `Personally selected (${sc.own.length})` : `Selected technologies (${sc.own.length})`}</p>
          <ul className="pb-techs">
            {sc.own.map((s) => { const t = techBySlug(s); return (
              <li key={s} data-brief-tech={s}>
                <span className="pb-thumb" aria-hidden="true">{t ? <TechPicture tech={t} sizes="120px" tag={false} /> : null}</span>
                <span className="pb-tname">{t ? <Link href={`/technologies/${s}`}>{name(s)}</Link> : name(s)}{t && cat(t.category) && <small>{cat(t.category)}</small>}</span>
                {editable && <button type="button" className="pb-x" onClick={() => sc.removeOwn(s)} aria-label={`Remove ${name(s)}`} data-brief-tech-remove>✕</button>}
              </li>); })}
          </ul>
        </div>
      )}
      {ref && sc.suggestions.length > 0 && (
        <div className="pb-group" data-tech-suggested role="group" aria-label={`Technologies used on ${ref.title}`}>
          <p className="pb-glabel" role="status">From {ref.title}: {sc.chosen.length} of {sc.suggestions.length} included</p>
          <ul className="pb-chips">
            {(editable ? sc.suggestions : sc.chosen).map((s) => { const on = !sc.dismissed.includes(s); return <li key={s}>{editable ? <button type="button" className="chip" aria-pressed={on} data-ref-tech={s} data-selected={on ? "1" : "0"} onClick={() => sc.toggleSuggested(s)}><span aria-hidden="true">{on ? "✓" : "+"}</span> {name(s)}</button> : <span className="chip" data-ref-tech={s}>{name(s)}</span>}</li>; })}
          </ul>
          {editable && <p className="muted pb-small">Tap one to leave it out. The reference project itself is sent either way.</p>}
        </div>
      )}
      {sc.selected.length === 0 && !ref && <p className="muted" data-brief-empty>Describe what you have in mind and we will suggest what fits.</p>}
      {sc.over > 0 && <p className="err" role="alert" data-tech-limit>A brief can list up to {MAX_ENQUIRY_TECH} technologies and {sc.selected.length} are selected. Please leave out {sc.over}; you can describe the rest in your notes.</p>}
      {fe("technologies")}
    </div>
  );

  const projectRows: [string, string][] = [
    ...(a.event ? [["Planning", labelOf("event", a.event)] as [string, string]] : []),
    ...(a.objectives.length ? [["Objectives", a.objectives.map((k) => labelOf("objectives", k)).join(", ")] as [string, string]] : []),
    ...(a.preferences.length ? [["Experience preferences", a.preferences.map((k) => labelOf("preferences", k)).join(", ")] as [string, string]] : []),
    ...([["Project country", f.country], ["City", f.city], ["Venue", f.venue], [f.dateTo ? "Starts" : "Date", a.date ?? ""], ["Runs until", f.dateTo], ["Installation period", f.installNote], ["Available space", spaceText(space)], ["Expected attendance", f.attendance], ["Indicative budget", BUDGETS.find((b) => b.value === f.budget)?.label ?? ""]] as [string, string][]).filter(([, v]) => v.trim()),
  ];

  return (
    <div className="pb" data-brief-step={step}>
      <div className="xf-progress pb-progress" aria-label="Progress">
        <ol>
          {STEPS.map((x, i) => <li key={x.key} data-state={i === idx ? "current" : i < idx ? "done" : "todo"}><button type="button" onClick={() => (x.key === "review" ? toReview() : go(x.key))} aria-current={i === idx ? "step" : undefined} aria-label={`Step ${i + 1} of ${STEPS.length}: ${x.title}`}><span aria-hidden="true">{i + 1}</span></button></li>)}
        </ol>
        <p className="xf-count" role="status" data-brief-progress>Step {idx + 1} of {STEPS.length}: {STEPS[idx].title}</p>
      </div>

      {step !== "review" && (
        <details className="pb-summary" data-brief-summary>
          <summary aria-label={`Brief so far: ${sc.selected.length === 0 ? "no technologies yet" : techCount(sc.selected.length)}${ref ? `, reference project ${ref.title}` : ""}, going to ${OFFICE[region]}${projectRows.length > 0 ? `, ${projectRows.length} project ${projectRows.length === 1 ? "answer" : "answers"}` : ""}. Show or hide the details.`}>
            {sc.selected.length > 0 && <span data-brief-summary-count><b>{sc.selected.length}</b> {sc.selected.length === 1 ? "technology" : "technologies"}</span>}
            {ref && <span data-brief-summary-ref>Ref: {ref.title}</span>}
            <span data-brief-summary-office>To: {OFFICE[region].split(":")[0]}</span>
            {projectRows.length > 0 && <span data-brief-summary-answers>{projectRows.length} {projectRows.length === 1 ? "answer" : "answers"}</span>}
          </summary>
          <div className="pb-summary-b">
            <p><b>Technologies ({sc.selected.length})</b> {step !== "selection" && <button type="button" className="xf-link" onClick={() => go("selection")}>Edit</button>}</p>
            {sc.selected.length > 0 ? <p className="pb-summary-list" data-brief-summary-list>{sc.selected.map(name).join(" · ")}</p> : <p className="muted">None chosen. Technologies are optional.</p>}
            {ref && <p><b>Reference project</b> {ref.title}</p>}
            <p><b>Goes to</b> {OFFICE[region]} {step !== "contact" && <button type="button" className="xf-link" onClick={() => go("contact")}>Change</button>}</p>
            {projectRows.length > 0 && <><p><b>Project answers so far</b> {step !== "project" && <button type="button" className="xf-link" onClick={() => go("project")}>Edit</button>}</p><dl className="pb-summary-dl">{projectRows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
          </div>
        </details>
      )}

      <div className="xf-panel pb-panel">
        <h2 ref={top} tabIndex={-1} className="pb-h"><span className="xf-qn" aria-hidden="true">{String(idx + 1).padStart(2, "0")}</span>{STEPS[idx].title}</h2>

        {step === "selection" && (
          <>
            <p className="muted xf-hint">The technologies and reference project you have collected while exploring. Technologies are optional.</p>
            {selection(true)}
            <div className="pb-links">
              {finderLive && <Link href={usedFinder ? "/experience-finder?step=results" : "/experience-finder"} className="btn" data-brief-finder>{usedFinder ? "← Back to recommendations" : "Find technologies for my project"}</Link>}
              <Link href="/technologies#browse" className="btn" data-brief-explore>Continue exploring</Link>
              {sc.own.length > 0 && (confirmClear
                ? <span className="pb-confirm" role="alertdialog" aria-label="Clear your selection?">Remove all {sc.own.length} of your own technologies? <button type="button" className="btn" data-brief-clear-yes onClick={() => { sc.clearOwn(); setConfirmClear(false); }}>Yes, clear them</button> <button type="button" className="xf-link" onClick={() => setConfirmClear(false)}>Keep them</button></span>
                : <button type="button" className="xf-link" data-brief-clear onClick={() => setConfirmClear(true)}>Clear my selection</button>)}
            </div>
          </>
        )}

        {step === "project" && (
          <>
            <p className="muted xf-hint">Everything on this step is optional. Share what you know; leave the rest.</p>
            {usedFinder && finderLive && <p className="pb-from" data-brief-from-finder>Filled in from your Experience Finder answers. Change anything here.</p>}
            <fieldset className="pb-set"><legend>What are you planning?</legend><div className="pb-chips">{opts("event").map((o) => <button key={o.key} type="button" className="chip" aria-pressed={a.event === o.key} data-brief-option={o.key} onClick={() => set({ ...a, event: a.event === o.key ? undefined : o.key })}>{o.label}</button>)}</div></fieldset>
            <fieldset className="pb-set"><legend>What do you want to achieve?</legend><div className="pb-chips">{opts("objectives").map((o) => <button key={o.key} type="button" className="chip" aria-pressed={a.objectives.includes(o.key)} data-brief-option={o.key} onClick={() => multi("objectives", o.key)}>{o.label}</button>)}</div></fieldset>
            <div className="two-fields pb-fields">
              <div className="field"><label htmlFor="pb-country">Project country</label><input id="pb-country" className="input" maxLength={80} value={f.country} onChange={upd("country")} placeholder="Where will it happen?" {...inv("country")} />{fe("country")}</div>
              <div className="field"><label htmlFor="pb-city">City</label><input id="pb-city" className="input" maxLength={80} value={f.city} onChange={upd("city")} /></div>
              <div className="field pb-wide"><label htmlFor="pb-venue">Venue (if known)</label><input id="pb-venue" className="input" maxLength={160} value={f.venue} onChange={upd("venue")} placeholder="Exhibition centre, mall, museum, office…" /></div>
              <div className="field"><label htmlFor="pb-date">Opens on</label><input id="pb-date" type="date" className="input" value={a.date ?? ""} onChange={(e) => set({ ...a, date: e.target.value || undefined })} {...inv("eventDate")} />{fe("eventDate")}</div>
              <div className="field"><label htmlFor="pb-dateto">Runs until</label><input id="pb-dateto" type="date" className="input" value={f.dateTo} onChange={upd("dateTo")} {...inv("dateTo")} />{fe("dateTo")}</div>
              <div className="field pb-wide"><label htmlFor="pb-install">Installation period (if known)</label><input id="pb-install" className="input" maxLength={300} value={f.installNote} onChange={upd("installNote")} placeholder="For example: two nights before opening, overnight access only" /></div>
            </div>
            <fieldset className="pb-set"><legend>Available space</legend>
              <div className="pb-chips">{SPACE_OPTIONS.map((o) => <button key={o.key} type="button" className="chip" aria-pressed={a.space === o.key} data-brief-option={o.key} onClick={() => set({ ...a, space: a.space === o.key ? undefined : (o.key as SpaceSize), dims: o.key === "custom" ? a.dims : undefined })}>{o.label}</button>)}</div>
              {a.space === "custom" && <div className="xf-dims">{(["width", "depth", "height"] as const).map((d) => <div className="field" key={d}><label htmlFor={`pb-${d}`}>{d[0].toUpperCase() + d.slice(1)} (metres)</label><input id={`pb-${d}`} className="input" type="number" inputMode="decimal" min="0.1" max="1000" step="0.1" value={dimText[d]} onChange={(e) => { const t = { ...dimText, [d]: e.target.value }; setDims(t); set({ ...a, dims: { width: num(t.width), depth: num(t.depth), height: num(t.height) } }); }} /></div>)}</div>}
              {fe("brief")}
            </fieldset>
            <fieldset className="pb-set"><legend>Experience preferences</legend><div className="pb-chips">{opts("preferences").map((o) => <button key={o.key} type="button" className="chip" aria-pressed={a.preferences.includes(o.key)} data-brief-option={o.key} onClick={() => multi("preferences", o.key)}>{o.label}</button>)}</div></fieldset>
            <div className="two-fields pb-fields">
              <div className="field"><label htmlFor="pb-att">Estimated attendance (optional)</label><input id="pb-att" className="input" inputMode="numeric" maxLength={8} value={f.attendance} onChange={upd("attendance")} placeholder="Visitors over the whole period" {...inv("attendance")} />{fe("attendance")}</div>
              <div className="field"><label htmlFor="pb-budget">Indicative budget range (optional)</label><select id="pb-budget" className="select" value={f.budget} onChange={upd("budget")} {...inv("budget")}><option value="">Prefer not to say</option>{BUDGETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select>{fe("budget")}</div>
            </div>
            <p className="muted pb-small">A budget range helps us suggest the right scale. We do not publish prices, and nothing on this site is a quotation.</p>
          </>
        )}

        {step === "contact" && (
          <>
            <div className="field"><label htmlFor="pb-message">Tell us about the project <span className="req">*</span></label><textarea id="pb-message" className="textarea" style={{ minHeight: 130 }} maxLength={4000} value={f.message} onChange={upd("message")} placeholder="Your goals, anything specific you need, and any questions for our team." {...inv("message")} />{fe("message")}</div>
            <div className="field" style={{ marginTop: 16 }}>
              <label htmlFor="pb-files">Attach a brief or drawings (optional)</label>
              <input id="pb-files" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className="input" aria-describedby="pb-files-help"
                onChange={(e) => {
                  const pickedFiles = Array.from(e.target.files ?? []);
                  const bad = pickedFiles.find((x) => !ALLOWED_EXT.test(x.name));
                  const err = bad ? `${bad.name}: only PDF, JPEG, PNG or WebP files can be attached.` : pickedFiles.length > MAX_FILES ? `Attach at most ${MAX_FILES} files.` : pickedFiles.reduce((n, x) => n + x.size, 0) > MAX_TOTAL ? "The files total more than 4 MB. Attach smaller files, or email them to us." : "";
                  setErrors((x) => ({ ...x, files: err })); setFiles(err ? [] : pickedFiles); if (err) e.target.value = "";
                }} />
              <p id="pb-files-help" className="muted pb-small">{files.length > 0 ? `${files.length} file${files.length === 1 ? "" : "s"} chosen: ${files.map((x) => x.name).join(", ")}. ` : ""}Up to {MAX_FILES} files, 4 MB in total: PDF, JPEG, PNG or WebP. Stored privately; only our team can open them.</p>
              {errors.files && <p className="err" role="alert">{errors.files}</p>}
            </div>
            <div className="two-fields pb-fields">
              <div className="field"><label htmlFor="pb-name">Name <span className="req">*</span></label><input id="pb-name" className="input" autoComplete="name" maxLength={120} value={f.name} onChange={upd("name")} {...inv("name")} />{fe("name")}</div>
              <div className="field"><label htmlFor="pb-email">Work email <span className="req">*</span></label><input id="pb-email" type="email" className="input" autoComplete="email" maxLength={254} value={f.email} onChange={upd("email")} {...inv("email")} />{fe("email")}</div>
              <div className="field"><label htmlFor="pb-company">Company</label><input id="pb-company" className="input" autoComplete="organization" maxLength={160} value={f.company} onChange={upd("company")} {...inv("company")} />{fe("company")}</div>
              <div className="field" data-enquiry-destination={region}><label htmlFor="pb-dest">Send this brief to</label><select id="pb-dest" className="select" value={region} onChange={(e) => { if (isOffice(e.target.value)) { setPicked(e.target.value); writeOffice(e.target.value); } }}>{(Object.keys(OFFICE) as RegionKey[]).map((k) => <option key={k} value={k}>{regions[k].cardTitle && regions[k].cardSubtitle ? `${regions[k].cardTitle}: ${regions[k].cardSubtitle}` : OFFICE[k]}</option>)}</select></div>
            </div>
            <div aria-hidden="true" inert style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}><label>Leave this empty<input tabIndex={-1} autoComplete="off" value={f.website} onChange={upd("website")} /></label></div>
            <p className="muted pb-small">We use these details only to respond to your enquiry. They are not kept in your browser: if you reload this page you will need to type them again. <Link href="/privacy" className="accent">Privacy notice</Link></p>
          </>
        )}

        {step === "review" && (
          <div data-brief-review>
            <p className="muted xf-hint">Check everything before it goes to our team. Nothing has been sent yet.</p>
            <section className="pb-rev"><div className="pb-rev-h"><h3>Selection</h3><button type="button" className="xf-link" onClick={() => go("selection")} data-brief-edit="selection">Edit</button></div>{selection(false)}</section>
            <section className="pb-rev"><div className="pb-rev-h"><h3>Project</h3><button type="button" className="xf-link" onClick={() => go("project")} data-brief-edit="project">Edit</button></div>
              {projectRows.length ? <dl className="pb-dl" data-brief-project>{projectRows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <p className="muted">No project details given.</p>}</section>
            <section className="pb-rev"><div className="pb-rev-h"><h3>Details and contact</h3><button type="button" className="xf-link" onClick={() => go("contact")} data-brief-edit="contact">Edit</button></div>
              <dl className="pb-dl" data-brief-contact>
                <div><dt>Name</dt><dd>{f.name}</dd></div><div><dt>Email</dt><dd>{f.email}</dd></div>{f.company.trim() && <div><dt>Company</dt><dd>{f.company}</dd></div>}
                <div><dt>Goes to</dt><dd data-brief-office={region}>{regions[region].name}</dd></div>
                {files.length > 0 && <div><dt>Attachments</dt><dd>{files.map((x) => x.name).join(", ")}</dd></div>}
                <div className="pb-wide"><dt>Your notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{f.message}</dd></div>
              </dl></section>
          </div>
        )}

        <div aria-live="assertive">{state.s === "error" && <p className="err" role="alert" data-brief-error>{state.message}</p>}</div>
        <div className="xf-nav">
          {idx > 0 ? <button type="button" className="btn" onClick={() => go(STEPS[idx - 1].key)} data-brief-back>← Back</button> : <Link href="/contact" className="xf-link" data-brief-simple>Prefer a short form? Use the contact page</Link>}
          <span className="xf-nav-r">
            {step === "review"
              ? <button type="button" className="btn btn-primary btn-lg" onClick={send} disabled={state.s === "sending" || sc.over > 0} data-brief-send>{state.s === "sending" ? "Sending…" : "Send project brief →"}</button>
              : <button type="button" className="btn btn-primary" onClick={() => (step === "contact" ? toReview() : go(STEPS[idx + 1].key))} data-brief-next>{step === "contact" ? "Review before sending →" : "Next →"}</button>}
          </span>
        </div>
      </div>
    </div>
  );
}
