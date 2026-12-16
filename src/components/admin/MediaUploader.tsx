"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { checkDuplicate } from "@/app/(admin)/admin/actions/media";
import { formatBytes, MAX_IMAGE_BYTES, MAX_PDF_BYTES, SMALL_UPLOAD_BYTES } from "@/lib/upload";
import { fileHash, TransferStatus, useMediaTransfer, type TransferResult } from "./MediaTransfer";

const STATUS_HELP: Record<string, string> = {
  real: "A genuine photograph or file supplied by Enginious or the person shown.",
  stock: "Licensed stock. Shown with an 'Illustrative image' label.",
  concept: "An illustrative concept, not a photograph of an Enginious project. Labelled 'Illustrative image'.",
  "preview-portrait": "A stand-in portrait, not an employee. Labelled 'Preview'.",
  "fictional-portrait": "A generated or fictional person, not real. Labelled 'Preview'.",
};

export function MediaUploader() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState("scene");
  const [status, setStatus] = useState("concept");
  const [msg, setMsg] = useState<string | null>(null);
  const [dups, setDups] = useState<{ id: string; title: string }[]>([]);
  const isDoc = kind === "document";
  const onDone = useCallback((r: TransferResult) => { setFile(null); form.current?.reset(); if (input.current) input.current.value = ""; router.push(`/admin/media/${r.id}`); router.refresh(); }, [router]);
  const t = useMediaTransfer(onDone);

  // Has this exact file been uploaded before? Asked with the file's fingerprint only; a warning, never a block.
  const choose = (f: File | null) => {
    setFile(f); setDups([]); setMsg(null); t.reset();
    if (f) void fileHash(f).then((h) => (h ? checkDuplicate(h) : null)).then((r) => { if (r?.matches.length && input.current?.files?.[0] === f) setDups(r.matches); }).catch(() => null);
  };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (t.busy) return;
    if (!file) { setMsg("Choose a file first."); return; }
    const fields: Record<string, string> = {};
    for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string") fields[k] = v;
    // Checked here as well as on the server, so a large file is not uploaded only to be refused for a missing description.
    if (!isDoc && !(fields.alt ?? "").trim()) { setMsg("Add alt text describing the image."); return; }
    setMsg(null);
    void t.start(file, fields, isDoc);
  }

  return (
    <section className="adm-card" aria-labelledby="up-h">
      <h2 id="up-h">Upload</h2>
      <p className="adm-hint" style={{ margin: "6px 0 14px" }}>JPEG, PNG or WebP images up to {formatBytes(MAX_IMAGE_BYTES)} (about 2400 px wide is plenty) and PDF documents up to {formatBytes(MAX_PDF_BYTES)}. SVG and other formats are refused. Transparent backgrounds and animated WebP are kept as they are.</p>
      <form ref={form} className="adm-form" onSubmit={submit} noValidate>
        <div className="adm-grid-2">
          <div className="adm-field"><label htmlFor="up-file">File<span className="req">*</span></label><input ref={input} id="up-file" type="file" accept={isDoc ? "application/pdf" : "image/jpeg,image/png,image/webp"} disabled={t.busy} onChange={(e) => choose(e.target.files?.[0] ?? null)} />{file && <p className="adm-help">{file.name} · {formatBytes(file.size)}{file.size > SMALL_UPLOAD_BYTES ? " · large file: it is sent straight to storage, which can take a minute on a slow connection" : ""}</p>}</div>
          <div className="adm-field"><label htmlFor="up-kind">What is it?</label><select id="up-kind" name="kind" value={kind} disabled={t.busy} onChange={(e) => { setKind(e.target.value); if (e.target.value === "document") setStatus("real"); }}><option value="scene">Image: scene, project or environment</option><option value="portrait">Image: portrait of a person</option><option value="logo">Image: logo</option><option value="document">Document (PDF)</option></select></div>
        </div>
        {dups.length > 0 && <p className="adm-alert adm-alert-warn" role="status">This looks like a file that is already in the library: {dups.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link href={`/admin/media/${d.id}`} target="_blank">{d.title}</Link></span>)}. You can use that one instead, or upload this copy anyway.</p>}
        <div className="adm-grid-2">
          <div className="adm-field"><label htmlFor="up-status">Status (be honest)</label><select id="up-status" name="status" value={status} onChange={(e) => setStatus(e.target.value)}>{Object.keys(STATUS_HELP).map((s) => <option key={s} value={s}>{s}</option>)}</select><p className="adm-help">{STATUS_HELP[status]}</p></div>
          <div className="adm-field"><label htmlFor="up-vis">Visibility</label><select id="up-vis" name="visibility" defaultValue="public"><option value="public">Public (can be used on pages)</option><option value="private">Private (staff only, never public)</option></select><p className="adm-help">Public files get a web address anyone can open. Private files are stored where only signed-in staff can reach them. You can change this later.</p></div>
        </div>
        <div className="adm-field"><label htmlFor="up-alt">{isDoc ? "Description" : "Alt text"}{!isDoc && <span className="req">*</span>}</label><input id="up-alt" name="alt" type="text" maxLength={300} placeholder={isDoc ? "Company profile 2026" : "Describe what the image shows, for people who cannot see it"} /></div>
        {!isDoc && (
          <div className="adm-grid-2">
            <div className="adm-field"><label htmlFor="up-credit">Credit</label><input id="up-credit" name="credit" type="text" maxLength={200} /></div>
            <div className="adm-field"><label htmlFor="up-licence">Licence</label><input id="up-licence" name="licence" type="text" maxLength={200} placeholder="Supplied by Enginious; Unsplash License..." /></div>
            <div className="adm-field"><label htmlFor="up-source">Source address</label><input id="up-source" name="source_url" type="url" maxLength={500} placeholder="https://..." /></div>
            <div className="adm-field"><label htmlFor="up-caption">Caption</label><input id="up-caption" name="caption" type="text" maxLength={400} /></div>
          </div>
        )}
        <div className="adm-actions"><button className="adm-btn adm-btn-primary" type="submit" disabled={t.busy || !file}>{t.busy ? "Uploading..." : "Upload"}</button></div>
        {msg && <p className="adm-alert adm-alert-error" role="alert">{msg}</p>}
        <TransferStatus state={t.state} onCancel={t.cancel} onRetry={t.retry} />
      </form>
    </section>
  );
}
