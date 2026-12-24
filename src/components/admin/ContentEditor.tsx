"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { archiveItem, checkSlug, deleteItem, publishItem, restoreItem, restoreRevision, saveDraft, unpublishItem } from "@/app/(admin)/admin/actions/content";
import { FieldInput } from "./fields/Fields";
import { FiguresPanel } from "./FiguresPanel";
import { approveSetting } from "@/app/(admin)/admin/actions/content";
import { privacyPairComplete } from "@/lib/privacy-text";
import { ShowroomPreview } from "./ShowroomPreview";
import { SearchPreview } from "./SearchPreview";
import { VideoCheck } from "./VideoCheck";
import { ExperienceGallery } from "./ExperienceGallery";
import type { MediaOption, RefMap } from "./fields/types";
import type { ContentType, Data, Field } from "@/lib/cms/schema";
import { validateForPublish, TYPE_DEFS } from "@/lib/cms/schema";
import { reviewNotes, type ReviewContext } from "@/lib/cms/review";
import { pickRefIds } from "@/lib/cms/refs";
import { dateTime, timeAgo } from "@/lib/cms/format";
import { safeHealthReturn } from "@/lib/cms/admin-helpers";
import { resolveTechCategories, type TechCategoryDef } from "@/content/technologies";

export interface EditorItem {
  id: string; type: string; title: string; slug: string; status: "draft" | "published" | "archived"; version: number; publishedVersion: number | null;
  publishedAt: string | null; updatedAt: string; sortOrder: number; featured: boolean; data: Data;
}
export interface EditorDef { type: string; label: string; titleLabel: string; fields: Field[]; fixedSlugs?: string[]; orderable: boolean; featurable: boolean; featureLabel?: string; publicPath: string | null; slugPrefix: string }
export interface EditorRevision { id: number; kind: "draft" | "published"; version: number; title: string; created_at: string }

interface State { title: string; slug: string; data: Data; sortOrder: number; featured: boolean }
type Save = { s: "saved" | "dirty" | "saving" | "error"; text: string };

// Unsaved edits are also kept in this browser (localStorage), so they survive Back/Forward, a closed tab or a crash.
// One small entry per record: the record's content fields only (the same data the editor already holds), never credentials.
const LEAVE_TEXT = "You have unsaved changes. Leave this page without saving?";
const RECOVERY_MAX = 400_000; // characters; a larger working copy is not kept locally
const recoveryKey = (id: string) => `enginious-cms:unsaved:${id}`;
interface Recovery { v: number; t: number; s: State }
function readRecovery(id: string): Recovery | null {
  try {
    const r = JSON.parse(window.localStorage.getItem(recoveryKey(id)) ?? "null") as Recovery | null;
    return r && typeof r.v === "number" && typeof r.t === "number" && r.s && typeof r.s === "object" && typeof r.s.title === "string" && typeof r.s.slug === "string" && r.s.data && typeof r.s.data === "object" ? r : null;
  } catch { return null; }
}
function writeRecovery(id: string, version: number, s: State) {
  try {
    const text = JSON.stringify({ v: version, t: Date.now(), s } satisfies Recovery);
    if (text.length <= RECOVERY_MAX) window.localStorage.setItem(recoveryKey(id), text);
  } catch { /* storage full or unavailable: the on-page guards still apply */ }
}
function clearRecovery(id: string) { try { window.localStorage.removeItem(recoveryKey(id)); } catch { /* nothing to clear */ } }
const showValue = (v: unknown) => { const t = v === undefined ? "(empty)" : typeof v === "string" ? v : JSON.stringify(v, null, 1); return t.length > 1500 ? `${t.slice(0, 1500)} ...` : t; };

const stateOf = (i: EditorItem): State => ({ title: i.title, slug: i.slug, data: i.data, sortOrder: i.sortOrder, featured: i.featured });

type Auth = { privacy_status: string; company_figures: unknown[] };
const FIGURE_CLAIM = (r: Record<string, unknown>) => JSON.stringify([r.label, r.value, r.kind, r.suffix, r.unit, r.visible]);
/** Applies the server's approval decisions to the live editor state: ids and approved flags for the rows that were saved, nothing else. Rows edited since the save keep their edits and lose any approval. */
function mergeAuthoritative<T extends { data: Record<string, unknown> }>(saved: T, live: T, auth: Auth): T {
  const sRows = (Array.isArray(saved.data.company_figures) ? saved.data.company_figures : []) as Record<string, unknown>[];
  const lRows = (Array.isArray(live.data.company_figures) ? live.data.company_figures : []) as Record<string, unknown>[];
  const aRows = auth.company_figures as Record<string, unknown>[];
  const same = sRows.length === lRows.length && lRows.length === aRows.length;
  const rows = lRows.map((l, i) => {
    if (!same) return { ...l, approved: false };
    return FIGURE_CLAIM(l) === FIGURE_CLAIM(sRows[i]) ? aRows[i] : { ...l, id: aRows[i]?.id ?? l.id, approved: false };
  });
  const data = { ...live.data, privacy_status: auth.privacy_status } as Record<string, unknown>;
  if (rows.length) data.company_figures = rows;
  return { ...live, data };
}

export function ContentEditor({ activationRequired, item, def, media, refs, revisions, role, builtInCategories, review, panels, liveProblems = [], liveSite, approvalsReady = true, seoFallbackKeys = [] }: { activationRequired?: boolean; item: EditorItem; def: EditorDef; media: MediaOption[]; refs: RefMap; revisions: EditorRevision[]; role: "administrator" | "editor"; builtInCategories?: TechCategoryDef[]; review?: ReviewContext; /** Server-rendered panels: draft versus live, and where this record is used. */ panels?: { compare?: React.ReactNode; usedBy?: React.ReactNode }; /** Review notes on the LIVE copy (problems visitors can meet now). */ liveProblems?: string[]; /** Site settings only: the published copy. */ liveSite?: { readable: boolean; data: Record<string, unknown> | null }; /** Site settings: false when the database update that records approvals is not installed. */ approvalsReady?: boolean; seoFallbackKeys?: string[] }) {
  const router = useRouter();
  const [state, setState] = useState<State>(() => stateOf(item));
  const [baseline, setBaseline] = useState(() => JSON.stringify(stateOf(item)));
  const [version, setVersion] = useState(item.version);
  const [status, setStatus] = useState(item.status);
  const [publishedVersion, setPublishedVersion] = useState(item.publishedVersion);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [save, setSave] = useState<Save>({ s: "saved", text: "All changes saved" });
  const [banner, setBanner] = useState<{ kind: "ok" | "error" | "warn"; text: string; reload?: boolean; list?: string[] } | null>(null);
  const [slugNote, setSlugNote] = useState("");
  const [pending, start] = useTransition();
  const stateRef = useRef(state);
  const approvalChanged = useRef(false); // the last save changed an approval: publishing must wait for a review
  useEffect(() => { stateRef.current = state; });

  const dirty = useMemo(() => JSON.stringify(state) !== baseline, [state, baseline]);
  const shown: Save = save.s === "saving" ? save : dirty ? (save.s === "error" ? { s: "error", text: "Not saved: fix the problems shown" } : { s: "dirty", text: "Unsaved changes" }) : { s: "saved", text: save.s === "saved" ? save.text : "All changes saved" };

  const [recovery, setRecovery] = useState<Recovery | null>(null);
  // Warn before losing unsaved edits: closing/reloading the tab, following any in-app link, and the browser's Back/Forward buttons.
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      if (!window.confirm(LEAVE_TEXT)) { e.preventDefault(); e.stopPropagation(); }
    };
    // Back/Forward: the Navigation API reports a history move before it happens and lets it be cancelled (Chromium, and newer
    // Safari and Firefox). Where the browser has no such API, or does not allow this move to be cancelled, nothing can stop it:
    // the copy kept in this browser (below) is then offered again when the editor is reopened.
    type NavEvent = Event & { navigationType?: string; cancelable: boolean; hashChange?: boolean };
    const nav = (window as unknown as { navigation?: EventTarget }).navigation;
    const onNavigate = (ev: Event) => {
      const e = ev as NavEvent;
      if (e.navigationType !== "traverse" || e.hashChange) return;
      if (!recovery) writeRecovery(item.id, version, stateRef.current);
      if (e.cancelable && !window.confirm(LEAVE_TEXT)) e.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    nav?.addEventListener?.("navigate", onNavigate);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", onClick, true); nav?.removeEventListener?.("navigate", onNavigate); };
  }, [dirty, recovery, item.id, version]);

  // Recovery copy of unsaved edits, kept in this browser. Written shortly after each change and whenever the page is left;
  // removed when the edits are saved or undone. While an older copy is waiting for a decision it is not overwritten.
  const wasDirty = useRef(false);
  useEffect(() => {
    const r = readRecovery(item.id);
    if (!r) return;
    if (r.v === item.version && JSON.stringify(r.s) === JSON.stringify(stateOf(item))) { clearRecovery(item.id); return; }
    const t = window.setTimeout(() => setRecovery(r), 0);
    return () => window.clearTimeout(t);
    // Only when the editor opens for this record: later saves manage the copy themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);
  useEffect(() => {
    if (recovery) return;
    if (!dirty) { if (wasDirty.current) { wasDirty.current = false; clearRecovery(item.id); } return; }
    wasDirty.current = true;
    const flush = () => writeRecovery(item.id, version, stateRef.current);
    const t = window.setTimeout(flush, 700);
    window.addEventListener("pagehide", flush);
    return () => { window.clearTimeout(t); window.removeEventListener("pagehide", flush); };
  }, [state, dirty, recovery, item.id, version]);
  // Leaving the editor inside the CMS (a link, Back/Forward) with unsaved edits: keep the latest copy, whatever the timer had reached.
  const keepCopy = useRef<() => void>(() => {});
  useEffect(() => { keepCopy.current = () => { if (dirty && !recovery) writeRecovery(item.id, version, stateRef.current); }; });
  useEffect(() => () => keepCopy.current(), []);
  const restoreRecovery = () => { if (!recovery) return; setState(recovery.s); setRecovery(null); setBanner({ kind: "warn", text: "Unsaved edits restored. They are not saved yet: check them, then use Save draft." }); };
  const discardRecovery = () => { clearRecovery(item.id); setRecovery(null); };
  const params = useSearchParams();
  const backToHealth = safeHealthReturn(params.get("from"));
  const list = "/admin/content/"+item.type;
  const back = params.get("back") || "";
  const queue = (params.get("queue") || "").split(",").slice(0,50).filter(id=>/^[a-f0-9-]{36}$/i.test(id));
  const pos = queue.indexOf(item.id);
  const pg = /^(\d{1,4})\.(\d{1,4})$/.exec(params.get("pg") || "");
  const pageNo = pg ? Number(pg[1]) : 1, pageCount = pg ? Number(pg[2]) : 1;
  const nextPageHref = (() => {
    if (!(pos >= 0 && pos === queue.length - 1 && pageNo < pageCount && back.startsWith("?"))) return "";
    const q = new URLSearchParams(back.slice(1)); q.set("page", String(pageNo + 1)); return list + "?" + q.toString();
  })();
  const adjacent = (i:number) => list+"/"+queue[i]+"?"+params.toString();
  const next = pos>=0 && pos+1<queue.length ? adjacent(pos+1) : "";
  const [advance,setAdvance] = useState(false);
  useEffect(()=>{
    if (!advance || pending) return;
    if (!dirty && next) router.push(next);
  },[advance,pending,dirty,next,router]);

  const setData = (key: string, v: unknown) => setState((s) => {
    const data = { ...s.data };
    if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) delete data[key]; else data[key] = v;
    // A link field: the record that was picked is remembered by its identity, and a removed link loses the identity it had.
    const refField = def.fields.find((f) => f.key === key && (f.type === "ref" || f.type === "refs") && f.refType);
    if (refField) return { ...s, data: pickRefIds(data, key, s.data[key], v, refs[refField.refType!] ?? []) };
    return { ...s, data };
  });

  const doSave = useCallback(async (): Promise<boolean> => {
    const cur = stateRef.current;
    setSave({ s: "saving", text: "Saving..." });
    const r = await saveDraft({ id: item.id, expectedVersion: version, title: cur.title, slug: cur.slug, data: cur.data, sortOrder: cur.sortOrder, featured: cur.featured });
    if (r.ok) {
      setVersion(r.data.version);
      // The server decides every approval. Show exactly that, without overwriting anything typed while this save was in flight.
      const auth = r.data.authoritative;
      const merged = auth ? mergeAuthoritative(cur, stateRef.current, auth) : null;
      const snap = auth ? { ...cur, data: { ...cur.data, privacy_status: auth.privacy_status, ...(auth.company_figures.length ? { company_figures: auth.company_figures } : {}) } } : cur;
      if (merged) { stateRef.current = merged as typeof cur; setState(merged as typeof cur); }
      setBaseline(JSON.stringify(snap));
      setErrors({});
      setSave({ s: "saved", text: `Saved ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` });
      if (!recovery) clearRecovery(item.id);
      approvalChanged.current = !!r.data.notes?.length;
      setBanner(r.data.notes?.length ? { kind: "error", text: "Saved, with a change to approvals. Nothing was published: review the figures summary and the privacy approval, then publish.", list: r.data.notes } : null);
      router.refresh(); // the comparison with the live version and the where-used list follow the saved copy
      return true;
    }
    setErrors(r.fieldErrors ?? {});
    setSave({ s: "error", text: "Not saved" });
    setBanner({ kind: "error", text: r.error, reload: r.code === "conflict" && !r.fieldErrors });
    if (r.fieldErrors) window.requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-invalid="true"] input, [data-invalid="true"] textarea, [data-invalid="true"] select, [data-invalid="true"] button')?.focus());
    return false;
  }, [item.id, version, router, recovery]);

  // Ctrl/Cmd+S saves.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (stateRef.current && !pending) start(async () => { await doSave(); }); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [doSave, pending]);

  const onSlugBlur = async () => {
    if (def.fixedSlugs || state.slug === item.slug) { setSlugNote(""); return; }
    const r = await checkSlug({ type: item.type, slug: state.slug, exceptId: item.id });
    setSlugNote(r.ok ? (r.available ? "Available." : r.message ?? "Not available.") : "");
  };

  const approveSettingAction = (kind: "privacy" | "figure", rowId?: string) => start(async () => {
    const r = await approveSetting({ id: item.id, expectedVersion: version, kind, rowId });
    if (r.ok) {
      setVersion(r.data.version);
      const next = mergeAuthoritative(stateRef.current, stateRef.current, r.data.authoritative);
      stateRef.current = next as typeof stateRef.current; setState(next as typeof stateRef.current); setBaseline(JSON.stringify(next));
      setBanner({ kind: "ok", text: kind === "figure" ? "Approved. Nothing is live yet: publish Site settings to show it." : "Approved. Publish to make it live." }); router.refresh();
    } else setBanner({ kind: "error", text: r.error, reload: r.code === "conflict" });
  });
  const publish = () => start(async () => {
    approvalChanged.current = false;
    if (dirty && !(await doSave())) return;
    if (approvalChanged.current) return; // an approval was withdrawn by this save: keep the warning, do not publish
    const r = await publishItem(item.id);
    if (r.ok) {
      setStatus("published"); setPublishedVersion(r.data.version); setVersion(r.data.version); setErrors({});
      setBanner({ kind: "ok", text: "Published. The public page now shows this version." });
      router.refresh();
    } else {
      setErrors(r.fieldErrors ?? {});
      const why = Object.entries(r.fieldErrors ?? {}).map(([k, m]) => { const f = def.fields.find((x) => x.key === k.split(".")[0]); return f && !m.startsWith(f.label) ? `${f.label}: ${m}` : m; });
      setBanner({ kind: "error", text: `${r.error}${r.code === "validation" ? " Your draft is saved; the live page has not changed." : ""}`, list: why });
      // Focus moves to the first field that needs attention (as after a refused save), so keyboard and screen reader users land on the problem.
      window.requestAnimationFrame(() => { const el = document.querySelector<HTMLElement>('[data-invalid="true"] input, [data-invalid="true"] textarea, [data-invalid="true"] select, [data-invalid="true"] button'); if (el) el.focus(); else document.querySelector<HTMLElement>('[data-invalid="true"]')?.scrollIntoView({ block: "center", behavior: "smooth" }); });
    }
  });
  const simple = (fn: (id: string) => Promise<{ ok: boolean; error?: string }>, ok: string, confirmText?: string, after?: () => void) => () => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      const r = await fn(item.id);
      if (r.ok) { setBanner({ kind: "ok", text: ok }); after?.(); router.refresh(); } else setBanner({ kind: "error", text: r.error ?? "Failed" });
    });
  };
  const unpublish = simple(unpublishItem, "Unpublished. The item is no longer public and is back to a draft.", "Unpublish this item? It disappears from the public site and the sitemap straight away. Your content is kept as a draft.", () => { setStatus("draft"); setPublishedVersion(null); });
  const archive = simple(archiveItem, "Archived.", "Archive this item? It is removed from the public site and hidden from lists. You can restore it later.", () => { setStatus("archived"); setPublishedVersion(null); });
  const restore = simple(restoreItem, "Restored as a draft.", undefined, () => setStatus("draft"));
  const remove = () => {
    if (!window.confirm(`Permanently delete "${item.title}" and its history?${live ? " It is live now and disappears from the public site immediately." : ""} This cannot be undone.`)) return;
    start(async () => { const r = await deleteItem(item.id); if (r.ok) router.push(`/admin/content/${item.type}`); else setBanner({ kind: "error", text: r.error }); });
  };
  const restoreRev = (id: number) => {
    if (dirty && !window.confirm("Restoring replaces your unsaved edits with that version. Continue?")) return;
    if (!window.confirm("Restore this version as the current draft? The live page does not change until you publish.")) return;
    start(async () => { const r = await restoreRevision(item.id, id, version); if (r.ok) { setBanner({ kind: "ok", text: "Restored as a new draft version." }); window.location.reload(); } else setBanner({ kind: "error", text: r.error }); });
  };

  const groups = useMemo(() => {
    const out: { name: string; fields: Field[] }[] = [];
    for (const f of def.fields) { const g = f.group ?? "Details"; let grp = out.find((x) => x.name === g); if (!grp) { grp = { name: g, fields: [] }; out.push(grp); } grp.fields.push(f); }
    return out;
  }, [def.fields]);

  // Long forms: any group can be folded away. The choice is remembered per content type in this browser; a group with an error is always shown.
  const groupsKey = `enginious-cms:groups:${def.type}`;
  // Read after hydration (the server cannot know it), as an external store so no effect has to set state.
  const foldedRaw = useSyncExternalStore((cb) => { window.addEventListener("enginious-cms:groups", cb); return () => window.removeEventListener("enginious-cms:groups", cb); }, () => { try { return window.localStorage.getItem(groupsKey) ?? "{}"; } catch { return "{}"; } }, () => "{}");
  const closed = useMemo<Record<string, boolean>>(() => { try { const v = JSON.parse(foldedRaw); return v && typeof v === "object" ? v : {}; } catch { return {}; } }, [foldedRaw]);
  const setFolded = (next: Record<string, boolean>) => { try { window.localStorage.setItem(groupsKey, JSON.stringify(next)); } catch { /* not remembered */ } window.dispatchEvent(new Event("enginious-cms:groups")); };
  const filled = (f: Field) => { const v = state.data[f.key]; return !(v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0)); };
  const groupHasError = (g: { fields: Field[] }) => g.fields.some((f) => Object.keys(errors).some((k) => k === f.key || k.startsWith(`${f.key}.`)));
  const gid = (name: string) => `g-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  // What still stands between this record and a good public page: needed to publish, and recommended (never blocking).
  // The SAME rule set the server enforces on publish (validateForPublish), so this list, the content list filters, Content health and the server agree.
  const needed = (() => {
    const out: { key: string; label: string; group: string }[] = [];
    for (const [k, msg] of Object.entries(validateForPublish(TYPE_DEFS[def.type as ContentType], state.title, state.data))) {
      const base = k.split(".")[0];
      if (out.some((n) => n.key === base)) continue;
      if (base === "title") { out.push({ key: "title", label: def.titleLabel, group: "" }); continue; }
      const f = def.fields.find((x) => x.key === base);
      out.push({ key: base, label: f ? f.label : msg, group: f ? (f.group ?? "Details") : "" });
    }
    return out;
  })();
  const advised = def.fields.filter((f) => f.recommended && !f.required && !filled(f)).map((f) => ({ key: f.key, label: f.label, group: f.group ?? "Details" }));

  // Review notes follow what is typed. They never stop a draft from being saved; a "block" note stops publishing (the server checks it too).
  const notes = useMemo(() => (review ? reviewNotes({ type: def.type as ContentType, fields: def.fields }, { title: state.title, data: state.data }, review) : []), [review, def.type, def.fields, state.title, state.data]);

  const live = status === "published";
  const pendingEdits = live && publishedVersion !== version;
  const errorCount = Object.keys(errors).length;
  const stateLine = status === "archived" ? "Archived: not on the public site and hidden from lists."
    : !live ? "Draft with no published version: nothing of this record is on the public site."
    : pendingEdits ? `Published. Visitors see version ${publishedVersion}; the saved working copy (version ${version}) has edits that are not live.`
    : "Published. The public site shows this saved version.";
  const hasSeo = def.fields.some((f) => f.key === "seo_title");
  const str = (k: string) => (typeof state.data[k] === "string" ? (state.data[k] as string) : undefined);

  return (
    <>
      <div className="adm-head">
        <div>
          {backToHealth && <p className="ed-back"><Link className="adm-btn adm-btn-sm" href={backToHealth} data-back-to-health>&larr; Back to Content health results</Link></p>}
          <p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / <Link href={list+(back.startsWith("?") ? back : "")}>{def.label}</Link> / {state.title || "Untitled"}</p>
          <h1>{state.title || "Untitled"}</h1>
          <p><span className="adm-badge" data-s={status}>{status}</span> {pendingEdits && <span className="adm-badge" data-s="pending">unpublished edits</span>} {dirty && <span className="adm-badge" data-s="draft">unsaved changes</span>}</p>
          <p className="adm-help" data-state-line style={{ marginTop: 4 }}>{stateLine}{dirty ? " You also have changes in this browser that are not saved yet." : ""}</p>
        </div>
        <div className="adm-actions">
          {def.publicPath && live && <a className="adm-btn" href={def.publicPath} target="_blank" rel="noopener">View live page</a>}
          {pos>=0 && <span className="adm-hint" data-queue-position>Record {pos + 1} of {queue.length} on page {pageNo} of {pageCount}</span>}
          {pos>=0 && <Link className="adm-btn" href={list+(back.startsWith("?")?back:"")} data-back-to-results>Back to results</Link>}
          {nextPageHref && <Link className="adm-btn" href={nextPageHref} data-next-page>End of this page: continue on page {pageNo + 1}</Link>}
          {pos>0 && <Link className="adm-btn" href={adjacent(pos-1)}>Previous</Link>}
          {next && <Link className="adm-btn" href={next}>Next</Link>}
          <a className="adm-btn" href={`/admin/content/${item.type}/${item.id}/preview`} target="_blank" rel="noopener">Preview draft</a>
        </div>
      </div>

      {(() => {
        // Site settings only: the saved category list is what technologies can be assigned to. Say plainly which built-in categories it lacks.
        if (item.type !== "setting" || !builtInCategories) return null;
        const saved = Array.isArray(state.data.technology_categories) ? (state.data.technology_categories as Record<string, unknown>[]) : [];
        if (!saved.length) return null;
        const have = resolveTechCategories(saved).map((c) => c.key);
        const missing = builtInCategories.filter((c) => !have.includes(c.key));
        if (!missing.length) return null;
        return (
          <p className="adm-alert adm-alert-warn" role="status" style={{ marginBottom: 14 }}>
            Your saved Technology categories do not include: <b>{missing.map((c) => c.label).join(", ")}</b>. Technologies cannot be assigned to a category that is not in this list. A category can be left out only while no published technology uses it: Site settings cannot be published otherwise, and nothing is moved to another category for you. A category with no published technology is simply not shown to visitors.{" "}
            <button type="button" className="adm-btn adm-btn-sm" onClick={() => setState((s) => ({ ...s, data: { ...s.data, technology_categories: [...saved, ...missing.map((c) => ({ label: c.label, key: c.key, blurb: c.blurb }))] } }))}>Add {missing.length === 1 ? "it" : "them"}</button>
          </p>
        );
      })()}

      {recovery && (() => {
        const same = recovery.v === version;
        const when = dateTime(new Date(recovery.t).toISOString());
        const changed: { label: string; value: unknown }[] = [];
        if (recovery.s.title !== state.title) changed.push({ label: def.titleLabel, value: recovery.s.title });
        if (recovery.s.slug !== state.slug) changed.push({ label: "Slug", value: recovery.s.slug });
        for (const f of def.fields) if (JSON.stringify(recovery.s.data[f.key]) !== JSON.stringify(state.data[f.key])) changed.push({ label: f.label, value: recovery.s.data[f.key] });
        if (recovery.s.sortOrder !== state.sortOrder) changed.push({ label: "Display order", value: recovery.s.sortOrder });
        if (recovery.s.featured !== state.featured) changed.push({ label: def.featureLabel ?? "Featured", value: recovery.s.featured });
        return (
          <div className={`adm-alert adm-alert-${same ? "info" : "warn"} ed-recovery`} role="status" data-recovery={same ? "same-version" : "other-version"}>
            {same
              ? <p><b>This browser holds unsaved edits to this record from {when}.</b> They were never saved to the CMS. Restore them to carry on, or discard them.</p>
              : <p><b>This browser holds unsaved edits from {when}, made on version {recovery.v}.</b> The record has been saved since then and is now version {version}, so those edits are not put back automatically: doing so could undo the newer saved changes. Look at them below, copy anything you still need into the fields, then discard them.</p>}
            <div>
              {same && <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={restoreRecovery} data-recovery-restore>Restore unsaved edits from {when}</button>}
              <button type="button" className="adm-btn adm-btn-sm" onClick={() => { if (window.confirm("Discard the unsaved edits kept in this browser? This cannot be undone.")) discardRecovery(); }} data-recovery-discard>Discard</button>
            </div>
            <details data-recovery-view open={!same}>
              <summary>{changed.length ? `View the unsaved edits (${changed.length} field${changed.length === 1 ? "" : "s"} differ from what is shown now)` : "The unsaved edits match what is shown now"}</summary>
              <dl>{changed.map((c) => <div key={c.label}><dt>{c.label}</dt><dd>{showValue(c.value)}</dd></div>)}</dl>
            </details>
          </div>
        );
      })()}

      <div aria-live="polite">
        {banner && <p className={`adm-alert adm-alert-${banner.kind === "ok" ? "ok" : banner.kind === "warn" ? "warn" : "error"}`} role={banner.kind === "error" ? "alert" : "status"} style={{ marginBottom: 14 }}>{banner.text} {banner.reload && <button type="button" className="adm-btn adm-btn-sm" onClick={() => window.location.reload()}>Reload</button>}</p>}
        {banner?.list && banner.list.length > 0 && <ul className="adm-alert adm-alert-error" data-publish-problems style={{ marginBottom: 14, paddingLeft: 30 }}>{banner.list.slice(0, 8).map((t) => <li key={t}>{t}</li>)}</ul>}
        {live && liveProblems.length > 0 && <div className="adm-alert adm-alert-warn" role="status" data-live-problems style={{ marginBottom: 14 }}><b>{liveProblems.length} problem{liveProblems.length === 1 ? "" : "s"} on the live version (visitors can meet {liveProblems.length === 1 ? "it" : "them"} now):</b><ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{liveProblems.slice(0, 5).map((t) => <li key={t}>{t}</li>)}</ul></div>}
        {errorCount > 0 && !banner && <p className="adm-alert adm-alert-error" role="alert" style={{ marginBottom: 14 }}>{errorCount} field{errorCount === 1 ? "" : "s"} need attention.</p>}
        {notes.length > 0 && <p className="adm-alert adm-alert-warn" role="status" data-review-summary style={{ marginBottom: 14 }}>{notes.length} review note{notes.length === 1 ? "" : "s"} below ({[...new Set(notes.map((n) => def.fields.find((f) => f.key === n.field)?.label ?? n.field))].join(", ")}). You can keep saving this draft{notes.some((n) => n.level === "block") ? "; the one marked Required stops publishing" : ""}.</p>}
      </div>

      <div className="adm-editor">
        <form onSubmit={(e) => { e.preventDefault(); start(async () => { await doSave(); }); }} noValidate>
          <fieldset className="adm-fieldset">
            <legend>Title and address</legend>
            <div className="adm-field" data-invalid={!!errors.title}>
              <label htmlFor="ed-title">{def.titleLabel}<span className="req">*</span></label>
              <input id="ed-title" type="text" value={state.title} maxLength={200} onChange={(e) => setState((s) => ({ ...s, title: e.target.value }))} aria-invalid={!!errors.title} aria-describedby={errors.title ? "ed-title-err" : undefined} />
              {errors.title && <p className="adm-err" id="ed-title-err" role="alert">{errors.title}</p>}
            </div>
            <div className="adm-field" data-invalid={!!errors.slug}>
              <label htmlFor="ed-slug">Slug</label>
              {def.fixedSlugs ? <input id="ed-slug" type="text" value={state.slug} readOnly aria-readonly="true" /> : (
                <input id="ed-slug" type="text" value={state.slug} maxLength={80} onChange={(e) => { setSlugNote(""); setState((s) => ({ ...s, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-") })); }} onBlur={onSlugBlur} aria-invalid={!!errors.slug} aria-describedby="ed-slug-help" />
              )}
              <p className="adm-help" id="ed-slug-help">{def.publicPath ? <>Public address: <span className="adm-mono">{def.slugPrefix}{state.slug || "..."}</span></> : "Used internally to identify this item."}{def.fixedSlugs ? " This slug is fixed." : ""}</p>
              {live && state.slug !== item.slug && !def.fixedSlugs && <p className="adm-alert adm-alert-warn">Changing the slug of a published page changes its web address. When you publish, the old address redirects to the new one automatically.</p>}
              {slugNote && <p className={slugNote === "Available." ? "adm-help" : "adm-err"} role="status">{slugNote}</p>}
              {errors.slug && <p className="adm-err" role="alert">{errors.slug}</p>}
            </div>
          </fieldset>

          {(needed.length > 0 || advised.length > 0) && (
            <div className="adm-note ed-ready" role="status" data-readiness>
              {needed.length > 0 && <p data-readiness-needed><b>Needed to publish:</b> {needed.map((n, i) => <span key={n.key}>{i > 0 && ", "}<a href={n.group ? `#${gid(n.group)}` : "#ed-title"} onClick={() => { if (n.group && closed[n.group]) setFolded({ ...closed, [n.group]: false }); }}>{n.label}</a></span>)}. A draft can be saved without them.</p>}
              {advised.length > 0 && <p data-readiness-advised><b>Recommended</b> (the page is better with these, but nothing here stops publishing): {advised.map((n, i) => <span key={n.key}>{i > 0 && ", "}<a href={`#${gid(n.group)}`} onClick={() => { if (closed[n.group]) setFolded({ ...closed, [n.group]: false }); }}>{n.label}</a></span>)}.</p>}
            </div>
          )}
          {groups.length > 3 && (
            <nav className="ed-groups" aria-label="Sections of this form" data-group-nav>
              {groups.map((g) => <a key={g.name} href={`#${gid(g.name)}`} className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => { if (closed[g.name]) setFolded({ ...closed, [g.name]: false }); }}>{g.name} <span className="adm-muted">{g.fields.filter(filled).length}/{g.fields.length}</span></a>)}
              <button type="button" className="adm-btn adm-btn-sm" onClick={() => setFolded(Object.values(closed).some(Boolean) ? {} : Object.fromEntries(groups.map((g) => [g.name, true])))} data-group-toggle-all>{Object.values(closed).some(Boolean) ? "Expand all" : "Collapse all"}</button>
            </nav>
          )}
          {groups.map((g) => { const open = !closed[g.name] || groupHasError(g); return (
            <fieldset className="adm-fieldset" key={g.name} id={gid(g.name)} data-group={g.name} data-open={open}>
              <legend><button type="button" className="ed-fold" aria-expanded={open} onClick={() => setFolded({ ...closed, [g.name]: open })}>{g.name} <span className="adm-muted">{g.fields.every((f) => f.internal) ? "internal, never public · " : ""}{g.fields.filter(filled).length} of {g.fields.length} filled</span></button></legend>
              {open && item.type === "setting" && item.slug === "site" && g.name === "Homepage company figures" && (() => {
                const field = (k: string) => g.fields.find((f) => f.key === k)!;
                const input = (k: string, onChange?: (v: unknown) => void) => <FieldInput field={field(k)} value={state.data[k]} onChange={onChange ?? ((v) => setData(k, v))} error={errors[k]} errors={errors} path={k} media={media} refs={refs} siblings={state.data} itemTitle={state.title} savedVersion={version} />;
                // A new row starts visible: an unticked Visible box was the quiet reason a typed figure never reached the homepage.
                const rowsChange = (v: unknown) => setData("company_figures", Array.isArray(v) ? v.map((r) => (r && typeof r === "object" && !(r as Record<string, unknown>).id && (r as Record<string, unknown>).visible === undefined ? { ...(r as Record<string, unknown>), visible: true } : r)) : v);
                let savedData: Record<string, unknown> | null = null; try { savedData = (JSON.parse(baseline) as State).data; } catch { /* no saved copy to compare */ }
                const figureKeys = new Set(["figures_show", "figures_heading", "company_figures", "_figures_evidence"]);
                const live = liveSite?.data;
                const otherChanges = liveSite?.readable && live && savedData ? def.fields.filter((f) => !f.hidden && !f.internal && !figureKeys.has(f.key) && JSON.stringify(savedData![f.key] ?? null) !== JSON.stringify(live[f.key] ?? null) && !(savedData![f.key] === undefined && live[f.key] === undefined)).map((f) => f.label) : [];
                return <FiguresPanel ready={approvalsReady} data={state.data} saved={savedData} live={liveSite} dirty={dirty} pending={pending} role={role}
                  switchField={input("figures_show")} headingField={input("figures_heading")} rowsField={<div data-figures-rows>{input("company_figures", rowsChange)}</div>} evidenceField={input("_figures_evidence")}
                  onApprove={(rowId) => approveSettingAction("figure", rowId)} onPublish={publish} otherChanges={otherChanges.slice(0, 8)} />;
              })()}
              {open && (item.type === "project" || item.type === "technology") && g.name === "Experience gallery" && (() => {
                const generic = (key: string) => { const f = g.fields.find((x) => x.key === key); if (!f) return null; return (
                  <div key={f.key} style={{ display: "grid", gap: 6 }}>
                    <FieldInput field={f} value={state.data[f.key]} onChange={(v) => setData(f.key, v)} error={errors[f.key]} errors={errors} path={f.key} media={media} refs={refs} siblings={state.data} itemTitle={state.title} savedVersion={version} />
                    {f.video && f.type === "url" && <VideoCheck url={str(f.key)} />}
                    {notes.filter((n) => n.field === f.key).map((n) => <p key={n.text} className={`adm-alert adm-alert-${n.level === "info" ? "info" : "warn"}`} role="status" data-review={n.level} data-review-field={f.key} style={{ fontSize: "0.84rem" }}>{n.level === "block" && <b>Required to publish. </b>}{n.text}</p>)}
                  </div>); };
                return <ExperienceGallery kind={item.type === "project" ? "project" : "technology"} title={state.title} data={state.data} setData={setData} media={media} renderField={generic} statusText={shown.text} />;
              })()}
              {open && !(item.type === "setting" && item.slug === "site" && g.name === "Homepage company figures") && !((item.type === "project" || item.type === "technology") && g.name === "Experience gallery") && g.fields.filter((f) => !f.hidden).map((f) => (
                <div key={f.key} style={{ display: "grid", gap: 6 }}>
                  <FieldInput field={f} value={state.data[f.key]} onChange={(v) => setData(f.key, v)} error={errors[f.key]} errors={errors} path={f.key} media={media} refs={refs} siblings={state.data} itemTitle={state.title} relationship={typeof state.data.relationship === "string" ? state.data.relationship : undefined} savedVersion={version} />
                  {f.video && f.type === "url" && <VideoCheck url={str(f.key)} />}
                  {notes.filter((n) => n.field === f.key).map((n) => <p key={n.text} className={`adm-alert adm-alert-${n.level === "info" ? "info" : "warn"}`} role="status" data-review={n.level} data-review-field={f.key} style={{ fontSize: "0.84rem" }}>{n.level === "block" && <b>Required to publish. </b>}{n.text}</p>)}
                </div>
              ))}
            </fieldset>
          ); })}

          {hasSeo && (
            <fieldset className="adm-fieldset" data-search-preview>
              <legend>Search and sharing preview</legend>
              <SearchPreview title={state.title} seoTitle={str("seo_title")} description={str("seo_description")} fallbackDescription={seoFallbackKeys.map(str).find(Boolean)} path={def.publicPath} siteName="Enginious" imageUrl={(() => { const idv = str("seo_image") ?? str("video_poster") ?? str("cover"); return idv ? media.find((m) => m.id === idv)?.thumb ?? undefined : undefined; })()} noindex={state.data.seo_noindex === true} />
            </fieldset>
          )}
          {item.type === "setting" && item.slug === "site" && (
            <fieldset className="adm-fieldset" data-approvals>
              <legend>Approval of the privacy wording</legend>
              <p className="adm-help">Saving never approves anything. An administrator approves the <b>saved</b> version here. Changing an approved figure or the privacy wording clears its approval.{dirty ? " You have unsaved changes: save first, then approve." : ""}</p>
              {(() => {
                const pStatus = state.data.privacy_status === "approved" ? "approved" : "provisional";
                const canApprove = approvalsReady && role === "administrator" && !dirty && !pending;
                return <>
                  {!approvalsReady && <p className="adm-alert adm-alert-warn" role="status" data-approvals-setup>Setup unavailable: the database update that records administrator approvals has not been applied here, so the privacy wording cannot be approved yet.</p>}
                  <ul data-approval-list-privacy style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
                    <li data-privacy-approval data-state={pStatus}>
                      <b>Privacy wording</b>: {pStatus === "approved" ? "approved" : "provisional"}{pStatus !== "approved" && !privacyPairComplete(state.data) ? " (write both the notice and the retention wording, and save, before it can be approved)" : ""}.
                      {pStatus !== "approved" && privacyPairComplete(state.data) && role === "administrator" && <> <button type="button" className="adm-btn adm-btn-sm" disabled={!canApprove} onClick={() => approveSettingAction("privacy")}>Approve the saved wording</button></>}
                    </li>
                  </ul>
                  {role !== "administrator" && <p className="adm-help">Only an administrator can approve. You can still edit and save drafts.</p>}
                </>;
              })()}
            </fieldset>
          )}
          <div className="adm-savebar" role="region" aria-label="Save">
            <span className="status" data-s={shown.s} role="status">{shown.text}</span>
            <button type="submit" className="adm-btn" disabled={pending || !dirty}>Save draft</button>
            {next && dirty && <button type="button" className="adm-btn" disabled={pending || !!recovery} onClick={()=>start(async()=>{
              const snapshot = stateRef.current;
              if (await doSave() && snapshot===stateRef.current) setAdvance(true);
            })}>Save draft &amp; next</button>}
            {activationRequired ? <span>Save a draft, then <Link href={list}>review first publication on the list</Link> (administrator).</span> : <button type="button" className="adm-btn adm-btn-primary" onClick={publish} disabled={pending || status === "archived" || (!dirty && live && !pendingEdits)}>{live ? (pendingEdits || dirty ? "Save and update live page" : "Published") : "Save and publish"}</button>}
          </div>
        </form>

        <aside className="adm-sidepanel" aria-label="Workflow and history">
          {item.type === "technology" && <ShowroomPreview data={state.data} media={media} />}
          <section className="adm-card">
            <h2>Status</h2>
            <dl className="adm-kv" style={{ marginTop: 10 }}>
              <dt>State</dt><dd>{status}{pendingEdits ? ", with unpublished edits" : ""}</dd>
              <dt>Draft version</dt><dd>{version}</dd>
              <dt>Live version</dt><dd>{live && publishedVersion ? publishedVersion : "none"}</dd>
              <dt>Published</dt><dd>{item.publishedAt ? dateTime(item.publishedAt) : "never"}</dd>
              <dt>Last edited</dt><dd>{timeAgo(item.updatedAt)}</dd>
            </dl>
            <div className="adm-actions" style={{ marginTop: 14 }}>
              {live && <button type="button" className="adm-btn" onClick={unpublish} disabled={pending}>Unpublish</button>}
              {status !== "archived" ? <button type="button" className="adm-btn" onClick={archive} disabled={pending}>Archive</button> : <button type="button" className="adm-btn" onClick={restore} disabled={pending}>Restore</button>}
              {role === "administrator" && !def.fixedSlugs && <button type="button" className="adm-btn adm-btn-danger" onClick={remove} disabled={pending}>Delete permanently</button>}
            </div>
          </section>

          {panels?.compare}
          {panels?.usedBy}
          {(def.orderable || def.featurable) && (
            <section className="adm-card">
              <h2>Order and featuring</h2>
              <div className="adm-form" style={{ marginTop: 10 }}>
                {def.orderable && (
                  <div className="adm-field">
                    <label htmlFor="ed-order">Display order</label>
                    <input id="ed-order" type="number" value={state.sortOrder} onChange={(e) => setState((s) => ({ ...s, sortOrder: Number(e.target.value) || 0 }))} />
                    <p className="adm-help">Lower numbers come first. You can also reorder from the list.</p>
                  </div>
                )}
                {def.featurable && <label className="adm-check"><input type="checkbox" checked={state.featured} onChange={(e) => setState((s) => ({ ...s, featured: e.target.checked }))} /><span>{def.featureLabel ?? "Featured"}</span></label>}
                <p className="adm-help">Order and featured status go live when you publish, or use Apply order on the list page.</p>
              </div>
            </section>
          )}

          <section className="adm-card">
            <h2>History</h2>
            {revisions.length === 0 ? <p className="adm-hint" style={{ marginTop: 8 }}>No history yet.</p> : (
              <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 8 }}>
                {revisions.slice(0, 12).map((r) => (
                  <li key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                    <span><span className="adm-badge" data-s={r.kind === "published" ? "published" : "draft"}>{r.kind === "published" ? "published" : "draft"} v{r.version}</span><span className="adm-help" style={{ display: "block" }}>{timeAgo(r.created_at)}</span></span>
                    <button type="button" className="adm-btn adm-btn-sm" onClick={() => restoreRev(r.id)} disabled={pending}>Restore</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
