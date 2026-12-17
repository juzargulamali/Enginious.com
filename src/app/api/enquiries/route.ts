import { revalidateTag } from "next/cache";
import { after, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { labelBrief, legacyColumns, makeReference, parseEnquiry, resolveReference, settleSelection, structuredColumns, type CatalogueRead } from "@/lib/enquiry";
import { getContentChecked } from "@/lib/content/load";
import { finderLabel } from "@/lib/finder";
import { checkLimits, clientIp } from "@/lib/rate-limit";
import { notifyEnquiry } from "@/lib/enquiry-notify";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 20_000;

// Whether the database has the Phase 5 columns. Unknown until the first insert; "no" is re-tested after ten minutes so the
// application starts writing the structured form by itself once the migration has been applied.
let structured: boolean | null = null, structuredAt = 0;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request: Request) {
  // Same-origin only: blocks cross-site form posts.
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return json({ error: "forbidden" }, 403);

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return json({ error: "too_large" }, 413);

  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too_large" }, 413);
    raw = JSON.parse(text);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const parsed = parseEnquiry(raw);
  if (!parsed.ok) return json({ error: "validation", errors: parsed.errors }, 400);
  // Bots filling the hidden field get an inert success; nothing is stored or sent.
  if (parsed.honeypot) return json({ ok: true, reference: "ENQ-00000000" });

  const db = supabaseAdmin();
  if (!db) return json({ error: "unavailable" }, 503);

  const v = parsed.value;
  if (structured === false && Date.now() - structuredAt > 600_000) structured = null;
  // Persistent (database-backed) limits: per network address, and per email address, so a script cannot flood the inbox.
  const ip = clientIp(request.headers);
  const limited = await checkLimits([
    { name: "enq-ip-hour", value: ip, limit: 8, windowSeconds: 3600 },
    { name: "enq-ip-day", value: ip, limit: 30, windowSeconds: 86400 },
    { name: "enq-email-day", value: v.email.toLowerCase(), limit: 6, windowSeconds: 86400 },
  ]);
  if (limited) return json({ error: "rate_limited" }, 429, { "Retry-After": String(limited.retryAfter) });

  // The selection meets the PUBLISHED catalogue (lib/enquiry.ts settleSelection). Three outcomes are kept apart and none is silent:
  // published (confirmed), read but not published (recorded as unmatched and reported), and catalogue unreadable (kept as sent, marked
  // unchecked). `getContentChecked` says whether the catalogue was really read; the starter content that keeps pages alive during an
  // outage is never used to judge a selection.
  let cat: CatalogueRead = { readable: false };
  let finder: Awaited<ReturnType<typeof getContentChecked>>["content"]["finder"] = null;
  try {
    const { readable, content } = await getContentChecked();
    if (readable) {
      const slugs = new Set(content.technologies.map((t) => t.slug));
      // The stable id decides when the link carried one (a renamed project is still found; a slug reused by another project is not trusted).
      const ref = resolveReference(content.projects, content.projectAliases, v.referenceProject, v.referenceProjectId);
      cat = { readable: true, isTechnology: (x) => slugs.has(x), reference: ref ? { slug: ref.slug, title: ref.title, id: ref.id } : undefined };
      finder = content.finder;
    }
  } catch {
    /* unreadable: handled below, never treated as "nothing is published" */
  }
  // A failed read must not be remembered: the content cache would otherwise keep answering "unreadable" for minutes after the database is back.
  if (!cat.readable) { try { revalidateTag("content", { expire: 0 }); } catch { /* the cache corrects itself */ } }
  const settled = settleSelection(v, cat);
  // Labels come from the published Finder configuration (or the built-in list), never from the visitor's browser.
  const brief = labelBrief(v.brief, (q, key) => finderLabel(finder, q, key));
  const submittedPath = (raw as { sourcePath?: unknown } | null)?.sourcePath;
  // What the visitor is told about their selection, alongside the reference.
  const outcome = { checked: settled.checked, omitted: settled.unmatched, referenceKept: settled.reference ? settled.reference.state !== "not_published" : null };
  const base = { submission_id: v.submissionId, region: v.region, name: v.name, email: v.email, company: v.company, country: v.country, project_type: v.projectType, event_date: v.eventDate, budget: v.budget };

  for (let attempt = 0; attempt < 3; attempt++) {
    const reference = makeReference((n) => crypto.getRandomValues(new Uint8Array(n)));
    let data: { id: unknown } | null = null, error: { code?: string } | null = null;
    if (structured !== false) {
      ({ data, error } = await db.from("enquiries").insert({ reference, ...base, message: v.message, ...structuredColumns(settled, brief, submittedPath) }).select("id").single());
      // The Phase 5 columns are not there yet (the migration is applied after the application): store the earlier way from now on.
      if (error && (error.code === "PGRST204" || error.code === "42703")) { structured = false; structuredAt = Date.now(); }
      else if (!error) structured = true;
    }
    if (structured === false) {
      const legacy = legacyColumns(settled, brief, v.message, submittedPath);
      // Nothing is stored with something missing: the visitor keeps everything they entered and is told what to do.
      if (!legacy.ok && legacy.reason === "catalogue_unavailable") return json({ error: "catalogue_unavailable", retryable: true }, 503, { "Retry-After": "60" });
      if (!legacy.ok) return json({ error: "validation", errors: { message: `Please shorten your message by ${legacy.over} characters so the project details fit with it.` } }, 400);
      ({ data, error } = await db.from("enquiries").insert({ reference, ...base, ...legacy.columns }).select("id").single());
    }

    if (!error && data) {
      // The enquiry is STORED. Notifying staff happens afterwards and can fail without affecting this response.
      const id = data.id as string;
      after(() => notifyEnquiry(id));
      return json({ ok: true, reference, selection: outcome }, 201);
    }

    if (error?.code === "23505") {
      // Duplicate submission (double click / retry): return the original reference.
      const { data: existing } = await db.from("enquiries").select("reference").eq("submission_id", v.submissionId).maybeSingle();
      if (existing?.reference) return json({ ok: true, reference: existing.reference, duplicate: true });
      continue; // reference collision: try a new one
    }
    console.error("enquiry insert failed", error?.code); // never log the message, name or email
    return json({ error: "unavailable" }, 503);
  }
  return json({ error: "unavailable" }, 503);
}
