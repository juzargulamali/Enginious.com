"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { mapIndustryValue } from "@/app/(admin)/admin/actions/content";

export interface StrayRow { value: string; published: number; working: number; suggestion?: { key: string; label: string }; usedBy: { id: string; title: string }[] }

/** Industry texts found on projects that are in no listed industry. Each is decided by a person: new industry, or another spelling of one. */
export function IndustryStrays({ strays, industries, version }: { strays: StrayRow[]; industries: { key: string; label: string }[]; version: number }) {
  const router = useRouter();
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, start] = useTransition();
  const run = (value: string, toKey: string | null) => start(async () => {
    const r = await mapIndustryValue({ value, toKey, expectedVersion: version });
    if (!r.ok) { setMsg({ kind: "error", text: r.error }); return; }
    setMsg({ kind: "ok", text: toKey === null ? `"${value}" was added to the list (working copy of Site settings).` : `"${value}" is now another spelling of "${industries.find((i) => i.key === toKey)?.label ?? toKey}" (working copy of Site settings).` });
    router.refresh();
  });
  return (
    <div data-industry-strays>
      {msg && <p className={`adm-alert adm-alert-${msg.kind === "ok" ? "ok" : "error"}`} role={msg.kind === "ok" ? "status" : "alert"} data-industry-message>{msg.text}{msg.kind === "ok" ? " Publish Site settings to make it public." : ""}</p>}
      <table className="adm-table">
        <thead><tr><th scope="col">Text on projects</th><th scope="col" className="num">Published</th><th scope="col" className="num">Working copies</th><th scope="col">Decide</th></tr></thead>
        <tbody>
          {strays.map((s) => { const to = choice[s.value] ?? s.suggestion?.key ?? ""; return (
            <tr key={s.value} data-industry-stray={s.value}>
              <td data-label="Text on projects"><b>{s.value}</b><br /><span className="adm-help">{s.usedBy.map((p, i) => <span key={p.id}>{i > 0 ? ", " : ""}<Link href={`/admin/content/project/${p.id}`}>{p.title}</Link></span>)}{s.working > s.usedBy.length ? ` and ${s.working - s.usedBy.length} more` : ""}</span></td>
              <td data-label="Published" className="num">{s.published}</td>
              <td data-label="Working copies" className="num">{s.working}</td>
              <td data-label="Decide">
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="button" className="adm-btn" disabled={busy} onClick={() => run(s.value, null)} data-industry-add>Add as an industry</button>
                  {industries.length > 0 && <>
                    <label className="skip" htmlFor={`ind-${s.value}`}>Industry that &quot;{s.value}&quot; is another spelling of</label>
                    <select id={`ind-${s.value}`} value={to} onChange={(e) => setChoice({ ...choice, [s.value]: e.target.value })} data-industry-target>
                      <option value="">Same as…</option>
                      {industries.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
                    </select>
                    <button type="button" className="adm-btn" disabled={busy || !to} onClick={() => run(s.value, to)} data-industry-alias>Record as another spelling</button>
                  </>}
                </div>
                {s.suggestion && <span className="adm-help" data-industry-suggestion>Looks like &quot;{s.suggestion.label}&quot;. Check before recording it.</span>}
              </td>
            </tr>
          ); })}
        </tbody>
      </table>
    </div>
  );
}
