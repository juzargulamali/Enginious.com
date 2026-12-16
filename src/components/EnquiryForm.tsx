"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Edge } from "@/components/neon/Edge";
import { BUDGETS, PROJECT_TYPES, type RegionKey } from "@/content/site";
import { useBrief } from "./BriefProvider";
import { useContent } from "./ContentProvider";
import { Photo } from "./Photo";
import { MAX_ENQUIRY_TECH, resolveReference } from "@/lib/enquiry";
import { clearRef, parseRef, readRefRaw, subscribeRef, writeRef } from "@/lib/briefRef";
import { techCount } from "@/lib/briefScope";
import { useEnquiryScope } from "./useEnquiryScope";
import { TechPicture } from "./TechPicture";

type Errors = Record<string, string>;
type State = { s: "idle" } | { s: "sending" } | { s: "error"; message: string } | { s: "done"; reference: string; attach?: { stored: number; failed: string[] } };
const MAX_FILES = 3;
const MAX_TOTAL = 4 * 1024 * 1024;
const ALLOWED_EXT = /\.(pdf|jpe?g|png|webp)$/i;
const isRegion = (v: string | null): v is RegionKey => v === "uae" || v === "ksa" || v === "europe";

// Card text defaults (the CMS region record can override title and subtitle) and the built-in photograph slot for each office.
const CARD: Record<RegionKey, { title: string; sub: string; slot: string }> = { uae: { title: "Dubai", sub: "Global Headquarters", slot: "regionUae" }, ksa: { title: "Riyadh", sub: "Saudi Arabia Branch", slot: "regionKsa" }, europe: { title: "Poznań, Poland", sub: "European Branch", slot: "regionEurope" } };
const LABEL: Record<RegionKey, string> = { uae: "Global Headquarters", ksa: "Saudi Arabia Branch", europe: "European Branch" };
// Abstract crystalline forms, one per region (illustrations, not landmarks).
const SHARDS: Record<RegionKey, React.ReactNode> = {
  uae: <svg viewBox="0 0 100 120" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M50 4 L60 110 H40 Z" /><path d="M72 40 L82 110 H64 Z" opacity=".7" /><path d="M28 56 L38 110 H18 Z" opacity=".6" /></svg>,
  ksa: <svg viewBox="0 0 100 120" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M20 110 L42 18 L64 110 Z" /><path d="M54 110 L78 52 L96 110 Z" opacity=".7" /><path d="M42 18 L52 110" opacity=".5" /></svg>,
  europe: <svg viewBox="0 0 100 120" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M10 110 L40 40 L70 110 Z" /><path d="M50 110 L74 24 L96 110 Z" opacity=".7" /><path d="M40 40 L74 24" opacity=".5" /></svg>,
};

// The office the visitor chose explicitly (a card, the "Send to" list, or a link that named one). Kept for the browser session so a later
// "Start a similar project" does not fall back to the default office. It is applied by writing ?region= into the address, which stays
// the single record of the choice.
const REGION_KEY = "enginious.enquiry.region";
const readRegion = (): string | null => { try { return sessionStorage.getItem(REGION_KEY); } catch { return null; } };
const writeRegion = (k: string) => { try { sessionStorage.setItem(REGION_KEY, k); } catch { /* not remembered */ } };
const SUGGEST_FOLD = 6; // suggestions shown before "Show all"

export function EnquiryForm() {
  const params = useSearchParams();
  const brief = useBrief();
  const { regions: REGIONS, general: GENERAL_CONTACT, techBySlug, projects: PROJECTS, projectAliases, imageById, imageForSlot } = useContent();
  const [showAll, setShowAll] = useState(false);
  const [projectType, setProjectType] = useState<string>("event");
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<State>({ s: "idle" });
  const [files, setFiles] = useState<File[]>([]);
  const idRef = useRef<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const status = useRef<HTMLDivElement>(null);

  const r = params.get("region");
  const tech = params.get("tech");
  // The address is the single record of the chosen office: the cards, the "goes to" panel and the submitted region all read it, so a
  // refresh, a copied link and back/forward always agree with what is shown. Choosing an office adds a history entry and changes only
  // ?region= (tech, any other parameter and the #hash are kept); the form is not remounted, so what has been typed stays.
  const explicitRegion = isRegion(r);
  const region: RegionKey = explicitRegion ? r : "uae";
  const chooseRegion = (k: RegionKey) => {
    writeRegion(k);
    if (k === region && explicitRegion) return;
    const url = new URL(window.location.href);
    url.searchParams.set("region", k);
    window.history.pushState(null, "", url);
  };
  // An office named in the address is an explicit choice: remember it. With none in the address, restore the one chosen earlier in this
  // session (the address is rewritten in place, so Back does not gain a step). A reference project never changes the office by itself.
  useEffect(() => {
    if (explicitRegion) { writeRegion(region); return; }
    const earlier = readRegion();
    if (isRegion(earlier)) { const url = new URL(window.location.href); url.searchParams.set("region", earlier); window.history.replaceState(null, "", url); }
  }, [explicitRegion, region]);
  useEffect(() => {
    if (tech && techBySlug(tech) && !brief.has(tech)) brief.toggle(tech);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tech]);

  // ---- Reference project ("Start a similar project"): ?project=<slug>&pid=<stable id>. The id decides when present (a renamed project is
  // still found; a slug that another project took over is not trusted). Only a PUBLISHED project is recognised; anything else shows
  // nothing and sends nothing. EVERY technology of the project is listed as a suggestion, selected to begin with; the visitor switches
  // each one on or off. Nothing is cut and nothing is added when one is switched off: what is off stays off for this browser session.
  // The visitor's own selection (the brief) is separate and is never changed by the reference project.
  const projectParam = params.get("project");
  const pidParam = params.get("pid");
  const refProject = resolveReference(PROJECTS, projectAliases, projectParam, pidParam);
  // The selection itself is the shared state behind the header brief and the catalogue (useEnquiryScope): what is listed here is exactly
  // what the header counts and exactly what is submitted.
  const sc = useEnquiryScope(refProject);
  const { projectTech, suggestions, chosen: chosenSuggestions, selected: selectedTech, over: overLimit, dismissed, setDismissed, toggleSuggested, removeOwn } = sc;
  const removeReference = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("project"); url.searchParams.delete("pid");
    window.history.replaceState(null, "", url);
    clearRef();
  };
  // The header's visual brief shows the same reference project: remember it while it is valid, and follow a removal made there.
  const refSlug = refProject?.slug, refId = refProject?.id;
  // An address that names a project which is not a published one (unknown, unpublished, deleted, or an id that matches nothing) is an
  // explicit reference that failed: the project remembered from earlier is dropped too, so the header can never show a different
  // project from the one this page was asked for. The visitor's own selection and the chosen office are not touched.
  useEffect(() => { if (refSlug) writeRef({ slug: refSlug, id: refId }); else if (projectParam || pidParam) clearRef(); }, [refSlug, refId, projectParam, pidParam]);
  useEffect(() => subscribeRef(() => { if (!readRefRaw() && new URL(window.location.href).searchParams.has("project")) removeReference(); }), []);
  // Contact opened without a project in the address (the menu link, a typed address) while a reference project is still part of this
  // enquiry: put it back into the address, so this page, the header brief and what is submitted agree. A removed or completed reference
  // is cleared from the session first, so this never brings one back.
  useEffect(() => {
    if (projectParam || state.s === "done") return;
    const stored = parseRef(readRefRaw());
    if (!stored || !resolveReference(PROJECTS, projectAliases, stored.slug, stored.id ?? null)) return;
    const url = new URL(window.location.href);
    url.searchParams.set("project", stored.slug); if (stored.id) url.searchParams.set("pid", stored.id);
    window.history.replaceState(null, "", url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectParam]);
  // Where the reference project was delivered, offered as a choice when the visitor has not chosen an office and the project sits in
  // exactly one region. A project in several countries, or an international one, suggests nothing.
  const refRegion = refProject && isRegion(refProject.region) && (refProject.countries?.length ?? 0) <= 1 ? refProject.region : null;
  const suggestRegion = !explicitRegion && refRegion && refRegion !== region ? refRegion : null;
  const refCover = refProject ? [refProject.cover, ...(refProject.media ?? [])].find((id): id is string => !!id && !!imageById(id)) : undefined;

  const reg = REGIONS[region];
  const email = reg.email ?? GENERAL_CONTACT.email;
  const phone = reg.phone ?? GENERAL_CONTACT.phone;
  const tel = `tel:${phone.replace(/\s/g, "")}`;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state.s === "sending") return;
    const fd = new FormData(e.currentTarget);
    const val = (k: string) => String(fd.get(k) ?? "").trim();
    const body = { submissionId: (idRef.current ??= crypto.randomUUID()), region, name: val("name"), email: val("email"), company: val("company"), country: val("country"), projectType, eventDate: val("eventDate"), budget: val("budget"), message: val("message"), technologies: selectedTech, referenceProject: refProject?.slug, referenceProjectId: refProject?.id, website: val("website"), sourcePath: window.location.pathname };
    if (overLimit > 0) { setState({ s: "error", message: `Please deselect ${overLimit} technolog${overLimit === 1 ? "y" : "ies"}: an enquiry can list up to ${MAX_ENQUIRY_TECH}.` }); return; }
    setErrors({});
    setState({ s: "sending" });
    try {
      const res = await fetch("/api/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.reference) {
        // The enquiry is stored. Attachments (optional) are sent separately so a file problem can never lose the enquiry.
        let attach: { stored: number; failed: string[] } | undefined;
        if (files.length && data.reference !== "ENQ-00000000") {
          try {
            const up = new FormData();
            up.set("reference", data.reference); up.set("submissionId", body.submissionId);
            files.forEach((f) => up.append("files", f));
            const ar = await fetch("/api/enquiries/attachments", { method: "POST", body: up });
            const ad = await ar.json().catch(() => ({}));
            const results: { name: string; ok: boolean; error?: string }[] = ad.results ?? [];
            attach = { stored: ad.stored ?? 0, failed: results.filter((x) => !x.ok).map((x) => `${x.name}: ${x.error}`) };
            if (!results.length && !ar.ok) attach = { stored: 0, failed: [ad.message ?? "The files could not be attached."] };
          } catch { attach = { stored: 0, failed: ["The files could not be attached (network problem)."] }; }
        }
        setFiles([]);
        setState({ s: "done", reference: data.reference, attach });
        // The enquiry is stored: forget everything that belonged to it (own selection, reference project, what was left out) and take the
        // project out of the address, so a refresh, the header brief or "Send another enquiry" cannot bring the completed enquiry back.
        // The chosen office (?region=) is kept. A failed submission never reaches this point: everything stays as the visitor left it.
        sc.forgetEnquiry();
        const done = new URL(window.location.href);
        for (const k of ["project", "pid", "tech"]) done.searchParams.delete(k);
        done.hash = "";
        window.history.replaceState(null, "", done);
        requestAnimationFrame(() => status.current?.focus());
        return;
      }
      if (res.status === 429) {
        setState({ s: "error", message: `You have sent several enquiries in a short time. Please wait a little, or email ${email} directly. Your details are still here.` });
        return;
      }
      if (res.status === 400 && data.errors) {
        setErrors(data.errors);
        setState({ s: "error", message: "Please check the highlighted fields." });
        requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
        return;
      }
      setState({ s: "error", message: `We could not send your enquiry just now. Your details are still here. Please try again, or email ${email}.` });
    } catch {
      setState({ s: "error", message: `Network problem: your enquiry was not sent. Your details are still here. Please try again, or email ${email}.` });
    }
  }

  const fe = (k: string) => (errors[k] ? <p id={`e-${k}`} className="err">{errors[k]}</p> : null);
  const inv = (k: string) => ({ "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `e-${k}` : undefined }) as const;

  const side = () => (
    <>
      <div className="ct-card">
        <Edge variant="perimeter" duration={12} />
        <p className="eyebrow">Your enquiry goes to</p>
        <h3 style={{ marginTop: 6 }}>{reg.name}</h3>
        <p className="muted">{LABEL[region]}</p>
        <div className="row"><span className="ico" aria-hidden="true">✉</span><a href={`mailto:${email}`}>{email}</a></div>
        <div className="row"><span className="ico" aria-hidden="true">☎</span><a href={tel}>{phone}</a></div>
        <div className="row" style={{ marginTop: 16, flexWrap: "wrap" }}><a className="btn" href={`mailto:${email}`}>Email {reg.key === "uae" ? "Dubai" : reg.key === "ksa" ? "Riyadh" : "us"}</a><a className="btn" href={tel}>Call</a></div>
        {reg.email === null && <p className="muted" style={{ marginTop: 14, fontSize: "0.85rem" }}>Enquiries for Europe reach our general team, who connect you with the Poland branch.</p>}
        <div className="ct-route" aria-hidden="true">
          <div><i data-on={region === "uae"} />Dubai</div><span className="l" />
          <div><i data-on={region === "ksa"} />Riyadh</div><span className="l" />
          <div><i data-on={region === "europe"} />Poland</div>
        </div>
      </div>
    </>
  );

  const name = (s: string) => techBySlug(s)?.name ?? s;
  const shownSuggestions = showAll ? suggestions : suggestions.slice(0, SUGGEST_FOLD);
  const exp = () => (
    <div className="ct-exp" data-tech-total={selectedTech.length}>
      <p className="eyebrow">Selected experiences (optional)</p>
      {(selectedTech.length > 0 || refProject) && (
        <p className="ct-total" role="status" data-enquiry-total>
          <b>{selectedTech.length === 0 ? "No technologies" : techCount(selectedTech.length)}</b> will be sent with this enquiry
          {refProject ? <> · {brief.items.length} personally selected · {chosenSuggestions.length} from {refProject.title}{selectedTech.length === 0 ? " · the reference project is still sent" : ""}</> : null}
        </p>
      )}
      {brief.items.length === 0 && suggestions.length === 0 && <p className="muted" style={{ marginTop: 8, fontSize: "0.92rem" }}>None yet. <Link href="/technologies" className="accent">Explore technologies →</Link></p>}
      {brief.items.length > 0 && (
        <div className="ct-tgroup" data-tech-own>
          {refProject && <p className="ct-tlabel">Personally selected ({brief.items.length})</p>}
          <ul className="ct-tlist">
            {brief.items.map((s) => <li key={s}><button type="button" className="chip" data-ref-tech={s} data-selected="1" data-ref-tech-remove aria-label={`Remove ${name(s)} from your selection`} onClick={() => removeOwn(s)}>{techBySlug(s) && <span className="ct-thumb" aria-hidden="true"><TechPicture tech={techBySlug(s)!} sizes="56px" tag={false} /></span>}{name(s)}{projectTech.includes(s) && <small>also in this project</small>} ✕</button></li>)}
          </ul>
        </div>
      )}
      {refProject && suggestions.length > 0 && (
        <div className="ct-tgroup" data-tech-suggested role="group" aria-label={`Technologies used on ${refProject.title}`}>
          <div className="ct-thead">
            <p className="ct-tlabel" role="status" data-suggest-count>From {refProject.title}: {chosenSuggestions.length} of {suggestions.length} selected</p>
            <span className="ct-tact">
              <button type="button" className="wk-clear" data-suggest-all disabled={chosenSuggestions.length === suggestions.length} onClick={() => setDismissed(dismissed.filter((x) => !suggestions.includes(x)))}>Select all</button>
              <button type="button" className="wk-clear" data-suggest-none disabled={chosenSuggestions.length === 0} onClick={() => setDismissed([...dismissed, ...suggestions])}>Clear suggestions</button>
            </span>
          </div>
          <ul className="ct-tlist" id="ct-sug-list">
            {shownSuggestions.map((s) => { const on = !dismissed.includes(s); return <li key={s}><button type="button" className="chip ct-sug" aria-pressed={on} data-ref-tech={s} data-suggested="1" data-selected={on ? "1" : "0"} onClick={() => toggleSuggested(s)}><span aria-hidden="true">{on ? "✓" : "+"}</span> {name(s)}</button></li>; })}
          </ul>
          {suggestions.length > SUGGEST_FOLD && <button type="button" className="wk-clear" aria-expanded={showAll} aria-controls="ct-sug-list" data-suggest-more onClick={() => setShowAll((v) => !v)}>{showAll ? "Show fewer" : `Show all ${suggestions.length} (${suggestions.length - SUGGEST_FOLD} more)`}</button>}
          <p className="muted" style={{ fontSize: "0.82rem", margin: 0 }}>These were used on the reference project. Each one that is ticked is sent with your enquiry; tap to leave one out. The reference project itself is sent either way.</p>
        </div>
      )}
      {overLimit > 0 && <p className="err" role="alert" data-tech-limit>An enquiry can list up to {MAX_ENQUIRY_TECH} technologies and {selectedTech.length} are selected. Please deselect {overLimit}; you can describe the rest in your message.</p>}
      {fe("technologies")}
    </div>
  );

  return (
    <>
      <div className="ct-regions" role="radiogroup" aria-label="Choose the team you would like to contact">
        {(Object.values(REGIONS)).map((x) => {
          const d = CARD[x.key];
          const asset = (x.cardImage ? imageById(x.cardImage) : undefined) ?? imageForSlot(d.slot);
          return (
            <label key={x.key} className="ct-reg" data-on={region === x.key} data-media={asset ? "pending" : undefined}>
              <input type="radio" name="region" value={x.key} checked={region === x.key} onChange={() => chooseRegion(x.key)} className="sr-only" />
              {asset && <span className="ct-ph" aria-hidden="true"><Photo id={asset.id} sizes="(max-width: 760px) 100vw, 420px" /></span>}
              {region === x.key && <Edge variant="perimeter" duration={9} />}
              <span className="radio" aria-hidden="true" />
              <span className="t"><b>{x.cardTitle ?? d.title}</b><span>{x.cardSubtitle ?? d.sub}</span></span>
              {SHARDS[x.key]}
            </label>
          );
        })}
      </div>

      <div className="ct-main">
        {state.s === "done" ? (
          <div ref={status} tabIndex={-1} role="status" className="ct-form">
            <p className="eyebrow">Enquiry received</p>
            <h2>Thank you. We have your enquiry.</h2>
            <p className="lede">Your reference is <strong className="accent" style={{ fontFamily: "var(--font-code)" }}>{state.reference}</strong>. Keep it if you contact us about this project.</p>
            {state.attach && state.attach.stored > 0 && <p className="muted">{state.attach.stored} file{state.attach.stored === 1 ? "" : "s"} attached and stored privately.</p>}
            {state.attach && state.attach.failed.length > 0 && <p className="err" role="alert">Your enquiry was received, but not every file could be attached: {state.attach.failed.join(" ")} You can email them to {email}, quoting the reference.</p>}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link href="/work" className="btn">Explore our work</Link>
              <button type="button" className="btn" onClick={() => { idRef.current = null; setState({ s: "idle" }); }}>Send another enquiry</button>
            </div>
          </div>
        ) : (
          <form ref={form} onSubmit={onSubmit} noValidate className="ct-form">
            <h2>Your project starts here.</h2>
            <div className="two-fields">
              <div className="field"><label htmlFor="name">Name <span className="req">*</span></label><input id="name" name="name" className="input" autoComplete="name" placeholder="Your name" required maxLength={120} {...inv("name")} />{fe("name")}</div>
              <div className="field"><label htmlFor="email">Work email <span className="req">*</span></label><input id="email" name="email" type="email" className="input" autoComplete="email" placeholder="you@company.com" required maxLength={254} {...inv("email")} />{fe("email")}</div>
              <div className="field"><label htmlFor="company">Company</label><input id="company" name="company" className="input" autoComplete="organization" placeholder="Your company" maxLength={160} {...inv("company")} />{fe("company")}</div>
              <div className="field"><label htmlFor="country">Project country</label><input id="country" name="country" className="input" placeholder="Where will it happen?" maxLength={80} {...inv("country")} />{fe("country")}</div>
            </div>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="muted" style={{ fontSize: "0.85rem", marginBottom: 8 }}>Type of project</legend>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {PROJECT_TYPES.map((t) => <button key={t.value} type="button" className="chip" aria-pressed={projectType === t.value} onClick={() => setProjectType(t.value)}>{t.label}</button>)}
              </div>
            </fieldset>
            <div className="two-fields">
              <div className="field"><label htmlFor="eventDate">Event date (optional)</label><input id="eventDate" name="eventDate" type="date" className="input" {...inv("eventDate")} />{fe("eventDate")}</div>
              <div className="field"><label htmlFor="budget">Budget range (optional)</label><select id="budget" name="budget" className="select" defaultValue="" {...inv("budget")}><option value="">Select a range</option>{BUDGETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select>{fe("budget")}</div>
            </div>
            <div className="field"><label htmlFor="message">What are you planning? <span className="req">*</span></label><textarea id="message" name="message" className="textarea" style={{ minHeight: 120 }} required minLength={10} maxLength={5000} placeholder="Your goals, location, dates, and any experiences you have in mind." {...inv("message")} />{fe("message")}</div>
            <div className="field">
              <label htmlFor="files">Attach a brief (optional)</label>
              <input id="files" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className="input" aria-describedby="files-help files-err"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  const bad = picked.find((f) => !ALLOWED_EXT.test(f.name));
                  const err = bad ? `${bad.name}: only PDF, JPEG, PNG or WebP files can be attached.` : picked.length > MAX_FILES ? `Attach at most ${MAX_FILES} files.` : picked.reduce((n, f) => n + f.size, 0) > MAX_TOTAL ? "The files total more than 4 MB. Attach smaller files, or email them to us." : "";
                  setErrors((x) => ({ ...x, files: err }));
                  setFiles(err ? [] : picked);
                  if (err) e.target.value = "";
                }} />
              <p id="files-help" className="muted" style={{ fontSize: "0.82rem" }}>Up to {MAX_FILES} files, 4 MB in total: PDF, JPEG, PNG or WebP. Stored privately; only our team can open them.</p>
              <p id="files-err" className="err" role="alert" style={errors.files ? undefined : { display: "none" }}>{errors.files}</p>
            </div>
            {refProject && (
              <div className="ct-ref" data-ref-project={refProject.slug}>
                {refCover && <span className="ct-ref-ph" aria-hidden="true"><Photo id={refCover} sizes="96px" label={false} /></span>}
                <div className="ct-ref-tx">
                  <p className="eyebrow">Reference project</p>
                  <p className="ct-ref-t"><Link href={`/work/${refProject.slug}`}>{refProject.title}</Link></p>
                  <p className="muted">{[refProject.location, refProject.year || ""].filter(Boolean).join(" · ")}</p>
                  <p className="muted ct-ref-n">Sent with your enquiry so the team knows what you have in mind.</p>
                </div>
                <button type="button" className="btn ct-ref-x" data-ref-project-remove aria-label={`Remove the reference project ${refProject.title}`} onClick={removeReference}>Remove</button>
              </div>
            )}
            <div id="brief">{exp()}</div>
            <div className="ct-dest" data-enquiry-destination={region}>
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="dest">Send this enquiry to</label>
                <select id="dest" className="select" value={region} onChange={(e) => { if (isRegion(e.target.value)) chooseRegion(e.target.value); }}>
                  {Object.values(REGIONS).map((x) => <option key={x.key} value={x.key}>{x.cardTitle ?? CARD[x.key].title}: {x.cardSubtitle ?? CARD[x.key].sub}</option>)}
                </select>
              </div>
              {suggestRegion && (
                <p className="muted ct-dest-s" data-region-suggestion={suggestRegion}>
                  {refProject!.title} was delivered by our {CARD[suggestRegion].title} team. Your enquiry goes to {CARD[region].title} unless you change it.{" "}
                  <button type="button" className="wk-clear" onClick={() => chooseRegion(suggestRegion)}>Send to {CARD[suggestRegion].title} instead</button>{" "}
                  <button type="button" className="wk-clear" data-region-keep onClick={() => chooseRegion(region)}>Keep {CARD[region].title}</button>
                </p>
              )}
            </div>
            <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            <div aria-live="assertive">{state.s === "error" && <p className="err" role="alert">{state.message}</p>}</div>
            <button type="submit" className="btn btn-primary btn-lg" disabled={state.s === "sending"}>{state.s === "sending" ? "Sending…" : "Send enquiry →"}</button>
            <p className="muted" style={{ fontSize: "0.82rem" }}>We&apos;ll use these details to respond to your enquiry. <Link href="/privacy" className="accent">Privacy notice</Link></p>
          </form>
        )}

        <aside className="ct-side">
          <div className="ct-side-d">{side()}</div>
          <details className="ct-card ct-acc ct-opt">
            <summary>Prefer a conversation? Contact details</summary>
            {side()}
          </details>
        </aside>
      </div>
    </>
  );
}
