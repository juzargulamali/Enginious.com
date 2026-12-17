// Sending an enquiry from the browser: ONE implementation for the Contact form and the project-brief configurator, so both report the
// same outcomes in the same words. The enquiry is stored first; attachments are sent afterwards so a file problem can never lose it.
export interface SubmitOutcome { stored: number; failed: string[] }
export type SubmitResult =
  | { kind: "done"; reference: string; attach?: SubmitOutcome; /** Selected technologies that were not published any more and were not included. */ omitted: string[]; /** false: the catalogue could not be read, the selection was stored as sent. */ checked: boolean; /** false: the reference project is no longer published. null: none was sent. */ referenceKept: boolean | null }
  | { kind: "fields"; errors: Record<string, string>; message: string }
  | { kind: "error"; message: string };

/** Called once the server has confirmed the enquiry is stored. `technologies` is a count; no identifier of the enquiry is passed on. */
export type StoredNotice = (info: { region: unknown; technologies: number; hasReference: boolean }) => void;

export async function submitEnquiry(body: Record<string, unknown> & { submissionId: string }, files: File[], email: string, onStored?: StoredNotice): Promise<SubmitResult> {
  try {
    const res = await fetch("/api/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && data.reference) {
      // Stored. Reported before attachments are tried and whatever happens to them; ENQ-00000000 is the silent answer to a bot.
      if (data.reference !== "ENQ-00000000") try { onStored?.({ region: body.region, technologies: Array.isArray(body.technologies) ? body.technologies.length : 0, hasReference: !!body.referenceProject }); } catch { /* measurement never affects the enquiry */ }
      let attach: SubmitOutcome | undefined;
      if (files.length && data.reference !== "ENQ-00000000") {
        try {
          const up = new FormData();
          up.set("reference", data.reference); up.set("submissionId", body.submissionId);
          files.forEach((f) => up.append("files", f));
          const ar = await fetch("/api/enquiries/attachments", { method: "POST", body: up });
          const ad = await ar.json().catch(() => ({}));
          const results: { name: string; ok: boolean; error?: string }[] = ad.results ?? [];
          attach = { stored: ad.stored ?? 0, failed: results.filter((x) => !x.ok).map((x) => `${x.name}: ${x.error}`) };
          if (!results.length && !ar.ok) attach = { stored: 0, failed: [ad.message ?? "The files could not be attached."] };
        } catch { attach = { stored: 0, failed: ["The files could not be attached (network problem)."] }; }
      }
      const sel = (data.selection ?? {}) as { checked?: boolean; omitted?: unknown; referenceKept?: boolean | null };
      return { kind: "done", reference: data.reference, attach, omitted: Array.isArray(sel.omitted) ? sel.omitted.filter((x): x is string => typeof x === "string") : [], checked: sel.checked !== false, referenceKept: sel.referenceKept ?? null };
    }
    if (res.status === 429) return { kind: "error", message: `You have sent several enquiries in a short time. Please wait a little, or email ${email} directly. Your details are still here.` };
    if (res.status === 400 && data.errors) return { kind: "fields", errors: data.errors, message: "Please check the highlighted fields." };
    // The selection could not be confirmed against the catalogue and could not be stored safely: nothing was sent, nothing was dropped.
    if (res.status === 503 && data.error === "catalogue_unavailable") return { kind: "error", message: `We could not confirm your selected technologies just now, so nothing was sent. Everything you entered is still here: please try again in a minute, or email ${email}.` };
    return { kind: "error", message: `We could not send your enquiry just now. Your details are still here. Please try again, or email ${email}.` };
  } catch {
    return { kind: "error", message: `Network problem: your enquiry was not sent. Your details are still here. Please try again, or email ${email}.` };
  }
}
