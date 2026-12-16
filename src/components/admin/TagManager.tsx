"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTechnologyTags } from "@/app/(admin)/admin/actions/content";
import { listKey } from "@/lib/cms/schema";

export interface TagRow { key: string; label: string; state: "live" | "draft" | "retired" | "unknown"; retired: boolean; published: number; working: number; liveLabel?: string; usedBy: { id: string; title: string }[] }
const STATE: Record<TagRow["state"], string> = { live: "Public", draft: "Not public yet", retired: "Retired", unknown: "Removed from the list" };

/**
 * Add, rename and retire tags. Saving changes the working copy of Site settings only; the public site follows when Site settings
 * is published. A tag's key never changes, so renaming cannot break a technology. A tag in use cannot be deleted here: retire it.
 */
export function TagManager({ rows, version, settingsId, pending, untagged, total }: { rows: TagRow[]; version: number; settingsId: string; pending: boolean; untagged: number; total: number }) {
  const router = useRouter();
  const listed = rows.filter((r) => r.state !== "unknown");
  const orphans = rows.filter((r) => r.state === "unknown" && (r.working > 0 || r.published > 0));
  const [tags, setTags] = useState(() => listed.map((r) => ({ key: r.key, label: r.label, retired: r.retired })));
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, start] = useTransition();
  const dirty = JSON.stringify(tags) !== JSON.stringify(listed.map((r) => ({ key: r.key, label: r.label, retired: r.retired })));
  const clash = (label: string, except?: string) => { const k = listKey(label), l = label.trim().toLowerCase(); return tags.find((t) => t.key !== except && (t.key === k || t.label.trim().toLowerCase() === l)); };
  const newClash = name.trim() ? clash(name) : undefined;
  const add = () => { const label = name.trim(); if (!label || !listKey(label) || clash(label)) return; setTags([...tags, { key: listKey(label), label, retired: false }]); setName(""); setMsg(null); };
  const row = (key: string) => rows.find((r) => r.key === key);
  const save = () => start(async () => {
    const r = await saveTechnologyTags({ tags, expectedVersion: version });
    if (!r.ok) { setMsg({ kind: "error", text: r.error }); return; }
    setMsg({ kind: "ok", text: "Saved to the working copy of Site settings. Publish Site settings to make the change public." });
    router.refresh();
  });
  const shown = tags.filter((t) => !q.trim() || `${t.label} ${t.key}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div data-tag-manager>
      <p className="adm-help" data-tag-summary>{tags.length} tag{tags.length === 1 ? "" : "s"}. {untagged} of {total} technologies have no tag in their working copy{untagged > 0 ? <> (tags are optional; <Link href="/admin/content/technology">open the list</Link>, tick the records and use <b>Add tag</b>)</> : ""}.</p>
      {pending && !dirty && <p className="adm-alert adm-alert-info" role="status" data-tags-pending>Site settings has unpublished edits. Tags marked &quot;Not public yet&quot;, renames and retirements reach the public site when you <Link href={`/admin/content/setting/${settingsId}`}>publish Site settings</Link>.</p>}
      {msg && <p className={`adm-alert adm-alert-${msg.kind === "ok" ? "ok" : "error"}`} role={msg.kind === "ok" ? "status" : "alert"} data-tags-message>{msg.text}{msg.kind === "ok" && <> <Link href={`/admin/content/setting/${settingsId}`}>Open Site settings</Link></>}</p>}
      <div className="adm-card" style={{ display: "grid", gap: 12, marginBottom: 16 }}>
        <div className="adm-add">
          <label className="skip" htmlFor="tag-new">New tag name</label>
          <input id="tag-new" type="text" maxLength={40} value={name} placeholder="New tag, for example Sports" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} aria-invalid={!!newClash} aria-describedby="tag-new-help" data-tag-new />
          <button type="button" className="adm-btn" onClick={add} disabled={!name.trim() || !!newClash || tags.length >= 40} data-tag-add>Add tag</button>
        </div>
        <p className="adm-help" id="tag-new-help" role="status" data-tag-duplicate={newClash ? "yes" : undefined}>{newClash ? `"${newClash.label}" already exists${newClash.retired ? " (retired: bring it back instead)" : ""}. Each tag can exist only once.` : "A tag is created once and reused. Check the list before adding a near-duplicate such as Sport and Sports."}</p>
        {tags.length > 8 && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tags" aria-label="Search tags" />}
      </div>
      <table className="adm-table tag-table">
        <thead><tr><th scope="col">Tag</th><th scope="col">Status</th><th scope="col" className="num">On the public site</th><th scope="col" className="num">Working copies</th><th scope="col">Actions</th></tr></thead>
        <tbody>
          {shown.map((t) => { const r = row(t.key); const isNew = !r; const used = (r?.working ?? 0) + (r?.published ?? 0) > 0; const dup = clash(t.label, t.key); return (
            <tr key={t.key} data-tag-row={t.key} data-retired={t.retired}>
              <td data-label="Tag">
                <label className="skip" htmlFor={`tag-${t.key}`}>Name of the tag {t.key}</label>
                <input id={`tag-${t.key}`} type="text" maxLength={40} value={t.label} onChange={(e) => setTags(tags.map((x) => (x.key === t.key ? { ...x, label: e.target.value } : x)))} aria-invalid={!!dup || !t.label.trim()} data-tag-name />
                <span className="adm-help">Key: <span className="adm-mono">{t.key}</span>{r?.liveLabel && r.liveLabel !== t.label ? ` · shown publicly as "${r.liveLabel}" until Site settings is published` : ""}</span>
                {dup && <span className="adm-err" role="alert">Same name as &quot;{dup.label}&quot;.</span>}
              </td>
              <td data-label="Status"><span className="adm-badge" data-s={t.retired ? "archived" : isNew || r?.state === "draft" ? "draft" : "published"}>{t.retired ? "Retired" : isNew ? "New, not saved" : STATE[r!.state]}</span></td>
              <td className="num" data-label="On the public site">{r?.published ?? 0}</td>
              <td className="num" data-label="Working copies">
                {r && r.working > 0 ? <details><summary><Link href={`/admin/content/technology?tag=${encodeURIComponent(t.key)}`} data-tag-used>{r.working}</Link> <span className="adm-muted">show</span></summary><ul className="adm-help" style={{ margin: "6px 0 0", paddingLeft: "1.1rem", textAlign: "left" }}>{r.usedBy.slice(0, 12).map((u) => <li key={u.id}><Link href={`/admin/content/technology/${u.id}`}>{u.title}</Link></li>)}{r.usedBy.length > 12 && <li>and {r.usedBy.length - 12} more</li>}</ul></details> : 0}
              </td>
              <td data-label="Actions">
                <button type="button" className="adm-btn adm-btn-sm" onClick={() => setTags(tags.map((x) => (x.key === t.key ? { ...x, retired: !x.retired } : x)))} data-tag-retire title={t.retired ? "Visitors and the tag picker see it again once Site settings is published" : "Hides the tag from visitors and from the picker. Technologies keep it, so it can be brought back"}>{t.retired ? "Bring back" : "Retire"}</button>{" "}
                <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" disabled={used} title={used ? "In use: retire it instead, or remove it from the technologies first (tick them in the list and use Remove tag)" : "Remove this unused tag"} onClick={() => setTags(tags.filter((x) => x.key !== t.key))} data-tag-delete>Delete</button>
              </td>
            </tr>); })}
          {tags.length === 0 && <tr><td colSpan={5}><span className="adm-help">No tags yet. Add the first one above.</span></td></tr>}
        </tbody>
      </table>
      {orphans.length > 0 && (
        <p className="adm-alert adm-alert-warn" role="status" data-tag-orphans>Some technologies still carry a tag that is no longer in this list, so visitors never see it: {orphans.map((o, i) => <span key={o.key}>{i > 0 && ", "}<Link href={`/admin/content/technology?tag=${encodeURIComponent(o.key)}`}>{o.key} ({o.working})</Link></span>)}. Add a tag with the same name to restore it, or remove it from those records.</p>
      )}
      <div className="adm-savebar" role="region" aria-label="Save tags" style={{ marginTop: 16 }}>
        <span className="adm-help">{dirty ? "You have unsaved tag changes." : "No unsaved changes."} Saving never publishes anything.</span>
        <button type="button" className="adm-btn adm-btn-primary" disabled={!dirty || busy || tags.some((t) => !t.label.trim() || !!clash(t.label, t.key))} onClick={save} data-tags-save>{busy ? "Saving..." : "Save tags"}</button>
      </div>
    </div>
  );
}
