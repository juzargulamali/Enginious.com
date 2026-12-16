"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bindReferenceIds } from "@/app/(admin)/admin/actions/health";

export function BindIdsButton({ count }: { count: number }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <button type="button" className="adm-btn" disabled={busy} onClick={() => {
        if (!window.confirm(`Tie ${count} slug-only link${count === 1 ? "" : "s"} to the stable identity of the record each one matches now?\n\nNo text, order, version or published content changes. Links whose slug was used by more than one record are left alone.`)) return;
        start(async () => {
          const r = await bindReferenceIds();
          setMsg(r.ok ? { ok: true, text: `Done: ${r.data!.drafts} working cop${r.data!.drafts === 1 ? "y" : "ies"} and ${r.data!.published} live version${r.data!.published === 1 ? "" : "s"} updated.` } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}>{busy ? "Working..." : "Tie links to stable identities"}</button>
      {msg && <span role="status" className={`adm-alert adm-alert-${msg.ok ? "ok" : "warn"}`} style={{ display: "inline-block", marginLeft: 8 }}>{msg.text}</span>}
    </>
  );
}
