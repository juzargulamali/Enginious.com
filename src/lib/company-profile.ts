import "server-only";
import { getContentChecked } from "@/lib/content/load";
import { COMPANY_PROFILE_PATH } from "@/lib/media";
import { publicOrigin } from "@/lib/seo/indexing";

/**
 * The company profile PDF, served by this site at two fixed addresses:
 *   /company-profile.pdf                                      the stable address every link on the site uses
 *   /wp-content/uploads/2023/12/Company-profile_web.pdf       the one historical address kept working for old links
 *
 * Source of truth: the PUBLISHED Site settings record (field "Company profile (PDF)") and the public media record it names.
 * A draft Site settings change, an unpublished upload or a private file never reaches this function, because it reads exactly what
 * the public site reads (anon key, row-level security). Replacing the PDF is a CMS action: upload, choose, publish. No code change.
 *
 * The file is streamed from the public `documents` bucket through this server, so the visitor's address bar and every link keep
 * the fixed address and never show a storage path. Nothing is signed and nothing private is read. Range requests are passed
 * through (large files, resumed downloads, in-browser PDF viewers).
 *
 * When there is no published profile the answer is an honest 404 in plain text; when the CMS or storage cannot be reached it is a
 * 503 with Retry-After. It never redirects to the homepage and never returns an HTML page under a .pdf address.
 */
const FILE_NAME = "Enginious-Company-Profile.pdf";
const UPSTREAM_TIMEOUT_MS = 20_000;

const plain = (status: number, message: string, extra: Record<string, string> = {}) =>
  new Response(message + "\n", { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", ...extra } });

const missing = () => plain(404, "The company profile is not available at the moment.");
const unavailable = () => plain(503, "The company profile is temporarily unavailable. Please try again shortly.", { "Retry-After": "120" });

/** Total size from "bytes 0-0/12345". */
const totalFrom = (contentRange: string | null) => { const m = /\/(\d+)\s*$/.exec(contentRange ?? ""); return m ? m[1] : null; };

export async function serveCompanyProfile(request: Request): Promise<Response> {
  const head = request.method === "HEAD";
  const { readable, content } = await getContentChecked();
  if (!readable) return unavailable(); // the CMS could not be read: say so, do not pretend the profile was removed
  const id = content.settings.companyProfile;
  // Set only when the published record names a published, public document in the media library (lib/content/assemble.ts).
  const source = content.settings.companyProfileUrl;
  if (!id || !source) return missing();

  // HEAD asks storage for one byte and reads the total from Content-Range, so it does not depend on storage answering HEAD.
  const range = head ? "bytes=0-0" : request.headers.get("range");
  let upstream: Response;
  try {
    upstream = await fetch(source, {
      headers: range ? { Range: range } : {}, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return unavailable();
  }
  if (upstream.status === 404 || upstream.status === 400) { await upstream.body?.cancel().catch(() => {}); return missing(); }
  if (upstream.status === 416) { await upstream.body?.cancel().catch(() => {}); return plain(416, "Requested range not satisfiable.", upstream.headers.get("content-range") ? { "Content-Range": upstream.headers.get("content-range")! } : {}); }
  if (upstream.status !== 200 && upstream.status !== 206) { await upstream.body?.cancel().catch(() => {}); return unavailable(); }
  // Only ever a PDF under a .pdf address (the documents bucket accepts nothing else; this is the second lock).
  if (!/^application\/pdf\b/i.test(upstream.headers.get("content-type") ?? "")) { await upstream.body?.cancel().catch(() => {}); return missing(); }

  // One upload is one immutable object (uploads never overwrite), so the media id identifies the bytes; storage's own tag is added when present.
  const etag = `"cp-${id.replace(/[^A-Za-z0-9-]/g, "")}${upstream.headers.get("etag") ? "-" + upstream.headers.get("etag")!.replace(/[^A-Za-z0-9]/g, "").slice(0, 40) : ""}"`;
  const url = new URL(request.url);
  const origin = publicOrigin();
  const headers = new Headers({
    "Content-Type": "application/pdf",
    "Content-Disposition": `${url.searchParams.get("download") === "1" ? "attachment" : "inline"}; filename="${FILE_NAME}"`,
    // Always revalidate: the address is permanent but the file behind it is replaced from the CMS, and a replacement must show at once.
    "Cache-Control": "public, max-age=0, must-revalidate",
    ETag: etag,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
  });
  const modified = upstream.headers.get("last-modified"); if (modified) headers.set("Last-Modified", modified);
  // After launch both addresses name the stable one as the address to index, so the old address is never a second copy in search.
  if (origin) headers.set("Link", `<${origin}${COMPANY_PROFILE_PATH}>; rel="canonical"`);

  const inm = request.headers.get("if-none-match");
  if (inm && inm.split(",").some((t) => t.trim().replace(/^W\//, "") === etag)) { await upstream.body?.cancel().catch(() => {}); headers.delete("Content-Type"); headers.delete("Content-Disposition"); return new Response(null, { status: 304, headers }); }

  if (head) {
    const total = upstream.status === 206 ? totalFrom(upstream.headers.get("content-range")) : upstream.headers.get("content-length");
    await upstream.body?.cancel().catch(() => {});
    if (total) headers.set("Content-Length", total);
    return new Response(null, { status: 200, headers });
  }
  const length = upstream.headers.get("content-length"); if (length) headers.set("Content-Length", length);
  if (upstream.status === 206) { const cr = upstream.headers.get("content-range"); if (cr) headers.set("Content-Range", cr); }
  return new Response(upstream.body, { status: upstream.status, headers });
}
