"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { clearRef, refHref } from "@/lib/briefRef";
import { badgeText, scopeSentence, techCount } from "@/lib/briefScope";
import { useContent } from "./ContentProvider";
import { TechPicture } from "./TechPicture";
import { useEnquiryScope, useStoredReference } from "./useEnquiryScope";

const PROJECT_FOLD = 6; // project technologies listed before "View all"

/**
 * "Your project brief": what the enquiry will contain, as a visual brief. It shows the same deduplicated list Contact submits
 * (useEnquiryScope): the visitor's own technologies, the reference project chosen with "Start a similar project", and the technologies
 * taken from that project. The badge is the number that will be sent; each group states its own count; anything can be removed here and
 * the removal holds on Contact and in the catalogue. The selection is stored in this browser only.
 */
export function BriefMenu() {
  const { techBySlug, techCategories } = useContent();
  const refProject = useStoredReference();
  const sc = useEnquiryScope(refProject);
  const [open, setOpen] = useState(false);
  const [allProject, setAllProject] = useState(false);
  const descId = useId();
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const ref = refProject ? { slug: refProject.slug, id: refProject.id } : null;

  // On a small screen the panel is placed against the screen (visual.css); it needs to know where the header ends.
  useEffect(() => {
    if (!open || !btn.current || !root.current) return;
    const header = btn.current.closest("header") ?? btn.current;
    root.current.style.setProperty("--bm-top", `${Math.round(header.getBoundingClientRect().bottom + 8)}px`);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const onDown = (e: PointerEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);

  const cat = (key: string) => techCategories.find((c) => c.key === key)?.label;
  const name = (s: string) => techBySlug(s)?.name ?? s;
  const close = () => setOpen(false);
  const empty = sc.total === 0 && !refProject;
  const sentence = scopeSentence(sc, refProject?.title);
  const shownProject = allProject ? sc.chosen : sc.chosen.slice(0, PROJECT_FOLD);

  return (
    <div ref={root} className="bm">
      {/* The name is stable ("Saved ideas") whether or not the visible text is shown (some header layouts hide it and keep the icon and count); the count or
          reference is a description, announced once. The badge is visible text only, so the count is not read twice. */}
      <button ref={btn} type="button" className="bm-btn" aria-label="Saved ideas" aria-describedby={empty ? undefined : descId} aria-expanded={open} aria-controls={open ? "bm-panel" : undefined} onClick={() => setOpen((o) => !o)}>
        <span className="bm-ico" aria-hidden="true" />
        <span className="bm-lbl" aria-hidden="true">Saved ideas</span>
        {!empty && <span className="bm-n" data-brief-badge data-ref={(sc.total === 0 && !!refProject) || undefined} aria-hidden="true">{badgeText(sc.total, !!refProject)}</span>}
      </button>
      {!empty && <span id={descId} className="sr-only">{sentence}</span>}
      {open && (
        <div id="bm-panel" className="bm-panel" role="region" aria-label="Your saved ideas" data-brief-panel>
          <div className="bm-head">
            <p className="bm-title">Your saved ideas</p>
            <p className="bm-count" data-brief-count>{sc.total === 0 ? "Nothing saved yet" : techCount(sc.total)}</p>
          </div>
          {refProject && (
            <ul className="bm-split" data-brief-breakdown aria-label="What this enquiry contains">
              <li><b>{sc.own.length}</b> personally selected</li>
              <li><b>{sc.chosen.length}</b> from {refProject.title}</li>
              {sc.leftOut.length > 0 && <li className="bm-out"><b>{sc.leftOut.length}</b> left out</li>}
            </ul>
          )}
          {refProject && (
            <div className="bm-ref" data-brief-ref={refProject.slug}>
              <p className="eyebrow">Reference project</p>
              <p className="bm-ref-t"><Link href={`/work/${refProject.slug}`} onClick={close}>{refProject.title}</Link></p>
              <p className="muted">{[refProject.location, refProject.year || ""].filter(Boolean).join(" · ")}</p>
              <p className="muted">Sent with your enquiry, with or without technologies.</p>
              <button type="button" className="bm-clear" data-brief-ref-remove onClick={clearRef}>Remove reference{sc.chosen.length > 0 ? ` and its ${techCount(sc.chosen.length)}` : ""}</button>
            </div>
          )}
          {empty && <p className="muted bm-empty">Nothing selected yet. Add technologies from the showroom or the catalogue and they will be carried into your enquiry.</p>}
          {sc.own.length > 0 && (
            <div className="bm-group" data-brief-own>
              <p className="bm-glabel">Personally selected · {sc.own.length} of {sc.ownLimit}</p>
              <ul className="bm-list">
                {sc.own.map((s) => {
                  const t = techBySlug(s);
                  return (
                    <li key={s} data-brief-item={s}>
                      <span className="bm-thumb">{t ? <TechPicture tech={t} sizes="72px" tag={false} /> : null}</span>
                      <span className="bm-item">
                        {t ? <Link href={`/technologies/${s}`} onClick={close}>{name(s)}</Link> : <span>{name(s)}</span>}
                        {t && cat(t.category) && <small>{cat(t.category)}</small>}
                      </span>
                      <button type="button" onClick={() => sc.removeOwn(s)} aria-label={`Remove ${name(s)}`}>✕</button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {refProject && sc.suggestions.length > 0 && (
            <div className="bm-group" data-brief-project>
              <p className="bm-glabel">From {refProject.title} · {sc.chosen.length} of {sc.suggestions.length}</p>
              {sc.chosen.length > 0 ? (
                <ul className="bm-chips" id="bm-project-list">
                  {shownProject.map((s) => <li key={s} data-brief-project-item={s}><span>{name(s)}</span><button type="button" onClick={() => sc.toggleSuggested(s)} aria-label={`Leave out ${name(s)}`}>✕</button></li>)}
                </ul>
              ) : <p className="muted bm-empty">None of this project&apos;s technologies are included.</p>}
              <div className="bm-row">
                {sc.chosen.length > PROJECT_FOLD && <button type="button" className="bm-clear" aria-expanded={allProject} aria-controls="bm-project-list" data-brief-project-more onClick={() => setAllProject((v) => !v)}>{allProject ? "Show fewer" : `View all ${sc.chosen.length}`}</button>}
                {sc.leftOut.length > 0 && <button type="button" className="bm-clear" data-brief-project-restore onClick={() => sc.setDismissed(sc.dismissed.filter((x) => !sc.suggestions.includes(x)))}>Include all {sc.suggestions.length} again</button>}
              </div>
            </div>
          )}
          {sc.ownFull && <p className="bm-full" role="status" data-brief-limit>Your own selection is full ({sc.ownLimit}). Remove one to add another, or tell us the rest in your message.</p>}
          {sc.over > 0 && <p className="bm-full" role="status" data-brief-over>An enquiry can list up to {sc.total - sc.over} technologies. Please leave out {sc.over} before sending.</p>}
          <div className="bm-actions">
            <Link href="/technologies#browse" className="btn" data-brief-explore onClick={close}>Continue exploring</Link>
            {!empty && <Link href="/project-brief" className="btn" data-brief-review onClick={close}>Review my brief</Link>}
            <Link href={refHref(ref)} className="btn btn-primary" data-brief-enquire onClick={close}>Start an enquiry →</Link>
          </div>
          {sc.own.length > 0 && <button type="button" className="bm-clear" data-brief-clear onClick={sc.clearOwn}>Clear my own selection</button>}
        </div>
      )}
    </div>
  );
}
