"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyOrder } from "@/app/(admin)/admin/actions/content";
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
  const apply = () => start(async () => {
    const r = await applyOrder(type);
    setMsg(r.ok ? { ok: true, text: r.data.changed ? `Applied order and featured settings to ${r.data.changed} live item(s).` : "The live site already uses this order." } : { ok: false, text: r.error });
  });
  return (
    <>
      {canImport && !adopted && !pendingImported && <button type="button" className="adm-btn" onClick={importNow} disabled={pending}>Import starter content as drafts</button>}
      {canImport && !adopted && pendingImported > 0 && isAdmin &&
        <ActivationReview type={type} scope="all" total={pendingImported} ids={null} />}
      {orderable && adopted && <button type="button" className="adm-btn" onClick={apply} disabled={pending} title="Applies order and featured flags only, never draft text">Apply order to live site</button>}
      {msg && <span className={msg.ok ? "adm-help" : "adm-err"} role="status">{msg.text}</span>}
    </>
  );
}
