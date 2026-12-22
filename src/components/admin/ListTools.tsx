"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyOrder, previewOrder, type OrderPreview } from "@/app/(admin)/admin/actions/content";
import { ActivationReview } from "./ActivationReview";
import { importStarterContent } from "@/app/(admin)/admin/actions/import";

export function ListTools({ type, orderable, canImport, isAdmin, adopted, pendingImported }: { type: string; orderable: boolean; canImport: boolean; isAdmin: boolean; adopted: boolean; pendingImported: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const importNow = () => {
    if (!window.confirm("Copy the built-in starter content for this type into the CMS as DRAFTS?\n\nNothing is published and the live site does not change. You review the drafts, then an administrator publishes them in a separate step.")) return;
    start(async () => {
      const r = await importStarterContent(type);
      setMsg(r.ok ? { ok: true, text: `Imported ${r.data.created} draft(s)${r.data.skipped ? `, ${r.data.skipped} already existed` : ""}. The live site is unchanged until the reviewed publishing step.` } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  };
  const [order, setOrder] = useState<OrderPreview | null>(null);
  const review = () => start(async () => {
    setMsg(null);
    const r = await previewOrder(type);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); setOrder(null); return; }
    setOrder(r.data);
  });
  const apply = () => start(async () => {
    if (!order) return;
    const r = await applyOrder(type, order.signature);
    setOrder(null);
    setMsg(r.ok ? { ok: true, text: r.data.changed ? `Applied order and featured settings to ${r.data.changed} live item(s). Draft text was not published.` : "The live site already uses this order." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  return (
    <>
      {canImport && !adopted && !pendingImported && <button type="button" className="adm-btn" onClick={importNow} disabled={pending}>Import starter content as drafts</button>}
      {canImport && !adopted && pendingImported > 0 && isAdmin &&
        <ActivationReview type={type} scope="all" total={pendingImported} ids={null} />}
      {orderable && adopted && <button type="button" className="adm-btn" onClick={review} disabled={pending} data-order-review title="Shows what would change on the live site. Applies order and featured flags only, never draft text">Review live order changes</button>}
      {order && <div className="adm-card" data-order-changes role="group" aria-label="Live order changes" style={{ flexBasis: "100%" }}>
        {order.changes.length === 0
          ? <p data-order-none>The live site already uses this order and these featured flags ({order.live} live record{order.live === 1 ? "" : "s"}). Nothing to apply.</p>
          : <>
            <p><b>{order.changes.length}</b> of {order.live} live record{order.live === 1 ? "" : "s"} would change position or featured status. Visitors see this as soon as you apply it.</p>
            <ul style={{ maxHeight: "30vh", overflowY: "auto", paddingLeft: "1.1rem" }} tabIndex={0} aria-label="Changes">
              {order.changes.map((c) => <li key={c.id} data-order-change>{c.title}: position {c.liveRank} → {c.newRank}{c.liveFeatured !== c.newFeatured ? `, ${c.newFeatured ? "now featured" : "no longer featured"}` : ""}</li>)}
            </ul>
          </>}
        {order.pendingText > 0 && <p className="adm-help" data-order-pending>{order.pendingText} live record{order.pendingText === 1 ? " has" : "s have"} unpublished text edits. Applying order does not publish them.</p>}
        <div style={{ display: "flex", gap: 8 }}>
          {order.changes.length > 0 && <button type="button" className="adm-btn adm-btn-primary" onClick={apply} disabled={pending} data-order-apply>Apply {order.changes.length} change{order.changes.length === 1 ? "" : "s"} to the live site</button>}
          <button type="button" className="adm-btn" onClick={() => setOrder(null)} data-order-cancel>{order.changes.length ? "Cancel" : "Close"}</button>
        </div>
      </div>}
      {msg && <span className={msg.ok ? "adm-help" : "adm-err"} role="status">{msg.text}</span>}
    </>
  );
}
