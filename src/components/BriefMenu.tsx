"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clearRef, parseRef, readRefRaw, refHref, subscribeRef } from "@/lib/briefRef";
import { resolveReference } from "@/lib/enquiry";
import { useContent } from "./ContentProvider";
import { useBrief } from "./BriefProvider";
import { TechPicture } from "./TechPicture";

/**
 * "Your project brief": the visitor's shortlist as a visual brief. Each technology is shown with its picture and category and can be
 * removed; the count against the limit is always stated; a reference project chosen with "Start a similar project" is summarised and
 * travels on to Contact. The list is stored in this browser and carried into the enquiry form, so nothing is lost on the way.
 * This is the same shortlist as before (BriefProvider), not a second selection system.
 */
export function BriefMenu() {
  const { items, remove, clear, limit, full } = useBrief();
  const { techBySlug, techCategories, projects, projectAliases } = useContent();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const refRaw = useSyncExternalStore(subscribeRef, readRefRaw, () => "");
  const stored = parseRef(refRaw);
  const refProject = stored ? resolveReference(projects, projectAliases, stored.slug, stored.id ?? null) : undefined;
  const ref = refProject ? { slug: refProject.slug, id: refProject.id } : null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const onDown = (e: PointerEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);

  const cat = (key: string) => techCategories.find((c) => c.key === key)?.label;
  const close = () => setOpen(false);
  const empty = items.length === 0 && !refProject;

  return (
    <div ref={root} className="bm">
      <button ref={btn} type="button" className="bm-btn" aria-expanded={open} aria-controls="bm-panel" onClick={() => setOpen((o) => !o)}>
        <span className="bm-ico" aria-hidden="true" />
        <span className="bm-lbl">Project brief</span>
        <span className="bm-n" data-zero={items.length === 0 || undefined} aria-label={`${items.length} selected`}>{items.length}</span>
      </button>
      {open && (
        <div id="bm-panel" className="bm-panel" role="region" aria-label="Your project brief" data-brief-panel>
          <div className="bm-head">
            <p className="bm-title">Your project brief</p>
            <p className="bm-count" data-brief-count>{items.length} of {limit} technologies</p>
          </div>
          {refProject && (
            <div className="bm-ref" data-brief-ref={refProject.slug}>
              <p className="eyebrow">Reference project</p>
              <p className="bm-ref-t"><Link href={`/work/${refProject.slug}`} onClick={close}>{refProject.title}</Link></p>
              <p className="muted">{[refProject.location, refProject.year || ""].filter(Boolean).join(" · ")}</p>
              <button type="button" className="bm-clear" data-brief-ref-remove onClick={clearRef}>Remove reference</button>
            </div>
          )}
          {items.length === 0 ? (
            <p className="muted bm-empty">{refProject ? "No technologies selected yet. The ones used on the reference project are suggested on the enquiry form." : "Nothing selected yet. Add technologies from the showroom or the catalogue and they will be carried into your enquiry."}</p>
          ) : (
            <ul className="bm-list">
              {items.map((s) => {
                const t = techBySlug(s), name = t?.name ?? s;
                return (
                  <li key={s} data-brief-item={s}>
                    <span className="bm-thumb">{t ? <TechPicture tech={t} sizes="72px" tag={false} /> : null}</span>
                    <span className="bm-item">
                      {t ? <Link href={`/technologies/${s}`} onClick={close}>{name}</Link> : <span>{name}</span>}
                      {t && cat(t.category) && <small>{cat(t.category)}</small>}
                    </span>
                    <button type="button" onClick={() => remove(s)} aria-label={`Remove ${name}`}>✕</button>
                  </li>
                );
              })}
            </ul>
          )}
          {full && <p className="bm-full" role="status" data-brief-limit>Your brief is full ({limit}). Remove one to add another, or tell us the rest in your message.</p>}
          <div className="bm-actions">
            <Link href="/technologies#browse" className="btn" data-brief-explore onClick={close}>Continue exploring</Link>
            {!empty && <Link href={refHref(ref, "#brief")} className="btn" data-brief-review onClick={close}>Review my brief</Link>}
            <Link href={refHref(ref)} className="btn btn-primary" data-brief-enquire onClick={close}>Start an enquiry →</Link>
          </div>
          {items.length > 0 && <button type="button" className="bm-clear" data-brief-clear onClick={clear}>Clear selection</button>}
        </div>
      )}
    </div>
  );
}
