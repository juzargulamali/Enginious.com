"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { checkDuplicate } from "@/app/(admin)/admin/actions/media";
import { formatBytes, LEGACY_LIMITS, limitCaveat, MAX_IMAGE_PIXELS, SMALL_UPLOAD_BYTES, tooLargeMessage, uploadLimit, type BucketLimits } from "@/lib/upload";
import { fileHash, TransferStatus, useMediaTransfer, type TransferResult } from "./MediaTransfer";
import { MediaQueue } from "./MediaQueue";

const STATUS_HELP: Record<string, string> = {
  real: "A genuine photograph or file supplied by Enginious or the person shown.",
  stock: "Licensed stock. Shown with an 'Illustrative image' label.",
  concept: "An illustrative concept, not a photograph of an Enginious project. Labelled 'Illustrative image'.",
  "preview-portrait": "A stand-in portrait, not an employee. Labelled 'Preview'.",
  "fictional-portrait": "A generated or fictional person, not real. Labelled 'Preview'.",
};

/** `limits`: what storage accepts right now, read on the server. Without it the known earlier limit is used and said to be unconfirmed. */
export function MediaUploader({ limits = LEGACY_LIMITS }: { limits?: BucketLimits }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState("scene");
  const [status, setStatus] = useState("concept");
  const [msg, setMsg] = useState<string | null>(null);
  const [dups, setDups] = useState<{ id: string; title: string }[]>([]);
  const isDoc = kind === "document";
  const [batch,setBatch] = useState<File[] | null>(null);
  const [queue,setQueue] = useState<File[]>([]);
  const [completed,setCompleted] = useState<string[]>([]);
  const active = useRef<File|null>(null);
  const check = useCallback((f:File|null)=>{
    active.current=f;
    setFile(f); setDups([]); setMsg(null);
    if (f) void fileHash(f).then(h=>h?checkDuplicate(h):null).then(r=>{
      if (r?.matches.length && active.current===f) setDups(r.matches);
    }).catch(()=>null);
  },[]);
  const onDone = useCallback((r: TransferResult) => { form.current?.reset();
    if (queue.length || completed.length) {
      setCompleted(old=>[...old,r.id]); check(queue[0]??null); setQueue(queue.slice(1));
      if(!queue.length) router.refresh();
    } else { check(null); router.push(`/admin/media/${r.id}`); router.refresh(); }
  }, [check,queue,completed.length,router]);
  const t = useMediaTransfer(onDone, limits);
  const imageLimit = uploadLimit(false, limits), pdfLimit = uploadLimit(true, limits);
  const tooLarge = file && file.size > (isDoc ? pdfLimit : imageLimit) ? tooLargeMessage(file.size, isDoc, limits) : null;

  // Has this exact file been uploaded before? Asked with the file's fingerprint only; a warning, never a block.
  const choose = (files: File[]) => {
    setCompleted([]); setQueue(files.slice(1)); check(files[0]??null); t.reset();

  };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (t.busy) return;
    if (!file) { setMsg("Choose a file first."); return; }
    if (tooLarge) return; // already explained under the file field; nothing is sent
    const fields: Record<string, string> = {};
    for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string") fields[k] = v;
    // Checked here as well as on the server, so a large file is not uploaded only to be refused for a missing description.
    if (!isDoc && !(fields.alt ?? "").trim()) { setMsg("Add alt text describing the image."); return; }
    setMsg(null);
    void t.start(file, fields, isDoc);
  }

  if (batch) return <MediaQueue files={batch} limits={limits} onClose={() => { setBatch(null); router.refresh(); }} />;
  return (
    <section className="adm-card" aria-labelledby="up-h">
      <h2 id="up-h">Upload</h2>
      <p className="adm-hint" style={{ margin: "6px 0 14px" }}><span data-testid="upload-limit" data-image-limit={imageLimit} data-pdf-limit={pdfLimit} data-confirmed={limits.confirmed ? "yes" : "no"}>JPEG, PNG or WebP images up to {formatBytes(imageLimit)} and {MAX_IMAGE_PIXELS / 1e6} megapixels (about 2400 px wide is plenty) and PDF documents up to {formatBytes(pdfLimit)}.</span> SVG and other formats are refused. Transparent backgrounds and animated WebP are kept as they are.</p>
      {!limits.confirmed && <p className="adm-alert adm-alert-info" role="status" data-testid="limit-unconfirmed" style={{ marginBottom: 14 }}>{limitCaveat(limits)}</p>}
      {!isDoc && <p className="adm-help">Select several files at once to open the upload queue: each file keeps its own description, rights and visibility, and you see every result.</p>}
      {!!(completed.length || queue.length) && <div role="status">
        {completed.length} uploaded · {queue.length+(file?1:0)} remaining
        {completed.map((id,i)=><span key={id}> · <Link target="_blank" href={"/admin/media/"+id}>File {i+1}</Link></span>)}
        {file && <button type="button" className="adm-btn" disabled={t.busy} onClick={()=>{
          form.current?.reset(); check(queue[0]??null); setQueue(queue.slice(1)); t.reset();
        }}>Skip this file</button>}
      </div>}
      <form ref={form} className="adm-form" onSubmit={submit} noValidate>
        <div className="adm-grid-2">
          <div className="adm-field"><label htmlFor="up-file">File<span className="req">*</span></label><input ref={input} id="up-file" type="file" multiple={!isDoc} accept={isDoc ? "application/pdf" : "image/jpeg,image/png,image/webp,application/pdf"} disabled={t.busy} onChange={e=>{
            const files=Array.from(e.target.files??[]);
            if (files.length > 1) { setBatch(files); e.target.value = ""; return; }
            if(queue.length && !window.confirm("Replace the remaining upload queue?")) {e.target.value="";return;}
            choose(files);
          }} />{file && <p className="adm-help">{file.name} · {formatBytes(file.size)}{file.size > SMALL_UPLOAD_BYTES ? " · large file: it is sent straight to storage, which can take a minute on a slow connection" : ""}</p>}</div>
          <div className="adm-field"><label htmlFor="up-kind">What is it?</label><select id="up-kind" name="kind" value={kind} disabled={t.busy} onChange={(e) => { setKind(e.target.value); if ((e.target.value==="document")!==isDoc) {choose([]); if(input.current) input.current.value="";} if (e.target.value === "document") setStatus("real"); }}><option value="scene">Image: scene, project or environment</option><option value="portrait">Image: portrait of a person</option><option value="logo">Image: logo</option><option value="document">Document (PDF)</option></select></div>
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
        {tooLarge && <p className="adm-alert adm-alert-error" role="alert" data-testid="too-large">{tooLarge} Nothing was uploaded.</p>}
        {msg && <p className="adm-alert adm-alert-error" role="alert">{msg}</p>}
        <TransferStatus state={t.state} onCancel={t.cancel} onRetry={t.retry} doneText={file && completed.length ? "Previous file uploaded. Review the next image." : "Uploaded."} />
      </form>
    </section>
  );
}
