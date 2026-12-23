import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { requireStaffPage } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { dateTime } from "@/lib/cms/format";
import { EnquiryPanel } from "@/components/admin/EnquiryPanel";
import { notificationStatus } from "@/lib/notify";
import { briefRows, readEnquiry } from "@/lib/enquiry";
import { BUDGETS } from "@/content/site";
import { PrintButton } from "@/components/admin/PrintButton";

export const metadata: Metadata = { title: "Enquiry" };

const LABEL: Record<string, string> = { uae: "Dubai (Global HQ)", ksa: "Saudi Arabia", europe: "Europe (Poland)", event: "Event, exhibition or activation", permanent: "Experience centre or permanent installation", other: "Something else" };

export default async function EnquiryDetail({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaffPage();
  const { id } = await params;
  const sb = await supabaseUser();
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: e, error: loadError } = await sb.from("enquiries").select("*").eq("id", id).maybeSingle();
  // A read error is not "no such enquiry": say so and offer a retry, instead of a not-found page.
  if (loadError) return <><p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / <Link href="/admin/enquiries">Enquiries</Link></p><h1>Enquiry</h1><p className="adm-alert adm-alert-error" role="alert" data-enquiry-load-error>This enquiry could not be loaded just now. It has not been deleted. <Link href={`/admin/enquiries/${id}`}>Try again</Link>.</p></>;
  if (!e) notFound();
  // One reading of the stored row, shared with the staff email (lib/enquiry.ts): structured rows by their columns, earlier rows as written.
  const v = readEnquiry(e);
  const ref = v.reference;
  const chosen = v.technologies;
  // The records as they are NOW in the CMS, to tell staff what is verified: the reference project by its stable id (older enquiries: by
  // the slug they stored), the technologies by slug. What the visitor typed or ticked is labelled as theirs.
  const { data: refNow } = ref && (ref.id || ref.slug) ? await (ref.id ? sb.from("content_items").select("id,slug,title,status").eq("id", ref.id) : sb.from("content_items").select("id,slug,title,status").eq("type", "project").eq("slug", ref.slug!)).maybeSingle() : { data: null };
  const { data: techNow } = chosen.length || v.unmatched.length ? await sb.from("content_items").select("id,slug,title,status").eq("type", "technology").in("slug", [...chosen, ...v.unmatched]).limit(200) : { data: [] };
  const tech = new Map(((techNow ?? []) as { id: string; slug: string; title: string; status: string }[]).map((t) => [t.slug, t]));
  const brief = briefRows(v.brief);
  const [{ data: notes, error: noteError }, { data: atts, error: attachmentError }] = await Promise.all([
    sb.from("enquiry_notes").select("id,body,author_email,created_at").eq("enquiry_id", id).order("created_at", { ascending: true }),
    sb.from("enquiry_attachments").select("id,original_name,mime,bytes,created_at").eq("enquiry_id", id).order("created_at", { ascending: true }),
  ]);
  const ns = notificationStatus();
  return (
    <>
      <div className="adm-head">
        <div>
          <p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / <Link href="/admin/enquiries">Enquiries</Link> / {e.reference}</p>
          <h1>{e.name}</h1>
          <p>{e.company ? `${e.company} · ` : ""}{LABEL[e.region] ?? e.region} · received {dateTime(e.created_at)}</p>
        </div>
        <div className="adm-actions"><PrintButton /><a className="adm-btn" href={`mailto:${e.email}?subject=${encodeURIComponent(`Re: your Enginious enquiry ${e.reference}`)}`}>Reply by email</a></div>
      </div>
      <div className="adm-editor enq-print">
        <div>
          <section className="adm-card" data-enquiry-brief>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
              <h2>Project brief</h2>
              <p className="adm-help"><span className="enq-tag" data-k="visitor">Visitor</span> entered by the visitor, not verified · <span className="enq-tag" data-k="cms">CMS</span> checked against CMS records</p>
            </div>
            <h3 className="enq-h">Enquiry</h3>
            <dl className="adm-kv enq-kv">
              <dt>Reference</dt><dd className="adm-mono">{e.reference}</dd>
              <dt>Received</dt><dd>{dateTime(e.created_at)}</dd>
              <dt>Destination office</dt><dd data-enquiry-office={e.region}>{LABEL[e.region] ?? e.region}</dd>
              {v.sourcePath && <><dt>Sent from</dt><dd className="adm-mono" data-enquiry-source>{v.sourcePath}</dd></>}
            </dl>
            <h3 className="enq-h">Contact and organisation <span className="enq-tag" data-k="visitor">Visitor</span></h3>
            <dl className="adm-kv enq-kv">
              <dt>Name</dt><dd>{e.name}</dd>
              <dt>Email</dt><dd>{e.email}</dd>
              {e.company && <><dt>Organisation</dt><dd>{e.company}</dd></>}
            </dl>
            <h3 className="enq-h">Project <span className="enq-tag" data-k="visitor">Visitor</span></h3>
            <dl className="adm-kv enq-kv" data-enquiry-project>
              {e.project_type && <><dt>Type</dt><dd>{LABEL[e.project_type] ?? e.project_type}</dd></>}
              {brief.filter((r) => r.label === "Planning" || r.label === "Objectives" || r.label === "Experience preferences").map((r) => <Fragment key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></Fragment>)}
              {e.country && <><dt>Project country</dt><dd>{e.country}</dd></>}
              {brief.filter((r) => r.label === "City" || r.label === "Venue").map((r) => <Fragment key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></Fragment>)}
              {e.event_date && <><dt>{v.brief?.dateTo ? "Starts" : "Event date"}</dt><dd>{String(e.event_date).slice(0, 10)}</dd></>}
              {brief.filter((r) => r.label === "Runs until" || r.label === "Installation period" || r.label === "Available space" || r.label === "Expected attendance").map((r) => <Fragment key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></Fragment>)}
              {e.budget && <><dt>Indicative budget</dt><dd>{BUDGETS.find((b) => b.value === e.budget)?.label ?? e.budget}</dd></>}
              {v.brief?.finder && <><dt>Started in</dt><dd>Experience Finder</dd></>}
            </dl>
            <h3 className="enq-h">Selected technologies{chosen.length ? ` (${chosen.length})` : ""}</h3>
            {!v.checked && <p className="adm-alert adm-alert-warn" role="note" data-enquiry-unchecked>Not checked. The published catalogue could not be read when this enquiry was sent, so this selection is exactly what the visitor&apos;s browser sent. Nothing was left out. Confirm it with the visitor before relying on it.</p>}
            {chosen.length === 0 ? <p className="adm-hint" data-enquiry-tech>None</p> : (
              <ol className="enq-tech" data-enquiry-tech data-count={chosen.length}>
                {chosen.map((s2) => { const t = tech.get(s2); return (
                  <li key={s2} data-enquiry-tech-item={s2}>
                    {t ? <Link href={`/admin/content/technology/${t.id}`}>{t.title}</Link> : <span className="adm-mono">{s2}</span>}{" "}
                    {v.checked ? <span className="enq-tag" data-k="cms">{t ? (t.status === "published" ? "CMS: published" : `CMS: ${t.status} now`) : "No longer in the CMS"}</span> : <span className="enq-tag" data-k="visitor">{t ? "Visitor: not checked when sent" : "Visitor: not checked, no such record now"}</span>}
                  </li>); })}
              </ol>
            )}
            {v.unmatched.length > 0 && <p className="adm-help" data-enquiry-unmatched style={{ marginTop: 8 }}><b>Also selected, but not a published technology when the enquiry was sent ({v.unmatched.length}):</b> {v.unmatched.map((s2) => tech.get(s2)?.title ?? s2).join(", ")}. The visitor was told these were not included.</p>}
            {ref && <>
              <h3 className="enq-h">Reference project</h3>
              <div data-enquiry-ref={ref.slug ?? ref.id} data-enquiry-ref-state={ref.state}>
                {ref.state === "confirmed" ? <p><b>{ref.title ?? ref.slug}</b> <span className="adm-muted">(title when the enquiry was sent)</span> <span className="enq-tag" data-k="cms">CMS</span></p>
                  : ref.state === "not_published" ? <p><span className="adm-mono">{ref.slug ?? ref.id}</span> <span className="enq-tag" data-k="visitor">Visitor</span> <span className="adm-help">The link the visitor followed did not lead to a published project when the enquiry was sent.</span></p>
                  : <p><span className="adm-mono">{ref.slug ?? ref.id}</span> <span className="enq-tag" data-k="visitor">Visitor: not checked</span></p>}
                <p className="adm-help">{refNow ? <span data-enquiry-ref-now={refNow.status}>{refNow.status === "published" ? <a href={`/work/${refNow.slug}`} target="_blank" rel="noopener">Open the case study</a> : <>Not public now ({refNow.status})</>} · <Link href={`/admin/content/project/${refNow.id}`}>Open in the CMS</Link>{ref.title && refNow.title !== ref.title ? <> · now titled &quot;{refNow.title}&quot;</> : ref.state !== "confirmed" ? <> · &quot;{refNow.title}&quot;</> : null}</span>
                  : <span className="adm-muted" data-enquiry-ref-now="missing">This project is no longer in the CMS{ref.id ? "" : " under that address"}.</span>}</p>
              </div>
            </>}
            <h3 className="enq-h">Notes from the visitor <span className="enq-tag" data-k="visitor">Visitor</span></h3>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} data-enquiry-message>{e.message}</p>
            {v.legacy && <p className="adm-help" style={{ marginTop: 10 }} data-enquiry-legacy>Stored in the earlier form (before structured enquiry storage). Shown as it was recorded.</p>}
          </section>
          <EnquiryPanel notesUnavailable={!!noteError} filesUnavailable={!!attachmentError} enquiryId={e.id} status={e.status} notes={(notes ?? []) as never} attachments={(atts ?? []) as never} notification={{ status: e.notification_status, error: e.notification_error, attempts: e.notification_attempts, last: e.notification_last_at, configured: ns.configured, label: ns.label }} isAdmin={staff.role === "administrator"} />
        </div>
        <aside className="adm-sidepanel" aria-label="Summary">
          <section className="adm-card">
            <h2>Status</h2>
            <p style={{ marginTop: 8 }}><span className="adm-badge" data-s={e.status}>{e.status.replace("_", " ")}</span></p>
            <p className="adm-help" style={{ marginTop: 10 }}>Notes are internal and never shown publicly.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
