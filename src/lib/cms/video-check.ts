// Video compatibility check for the editor. Pure (the network calls are passed in), so the rules run under `node --test`.
// It runs ONLY when an editor asks for it ("Check this video"): never on page load and never for every record.
import { coverIdOf, parseVideoUrl, type ParsedVideo } from "../video.ts";
import { coverFor, type Cover } from "../listing.ts";

export type VideoCheckStatus = "invalid_url" | "unsupported_source" | "not_verified" | "verified";
export type VideoSource = "youtube" | "file" | "drive";
export interface VideoCheckResult { status: VideoCheckStatus; source: VideoSource | null; /** Plain language, safe to show as it is. */ message: string; /** The video's title, when the source told us. */ title?: string }

export const VIDEO_STATUS_LABEL: Record<VideoCheckStatus, string> = { invalid_url: "Not a valid address", unsupported_source: "Source not supported", not_verified: "Could not be verified", verified: "Verified" };

/** What each kind of video address can and cannot do on the site. Shown next to the video fields. */
export const MEDIA_COMPATIBILITY: { source: VideoSource; label: string; can: string; cannot: string }[] = [
  { source: "youtube", label: "YouTube", can: "Plays on the page and as a muted preview on cards. Public and unlisted videos work. The card can fall back to YouTube's own thumbnail.", cannot: "Private videos, and videos whose owner switched off embedding, do not play. Visitors must accept video cookies first." },
  { source: "file", label: "Direct video file (.mp4, .webm)", can: "Plays on the page and as a muted preview on cards, with no third party involved. Best choice for short loops.", cannot: "The address must be a public https link to the file itself, not a sharing page. There is no automatic thumbnail: choose a card cover." },
  { source: "drive", label: "Google Drive", can: "Plays on the page in Google's own player when the file is shared as \"Anyone with the link\".", cannot: "Cannot play as a card preview, and sharing settings cannot be checked from here. Without a card cover the card may show nothing." },
];
export const MEDIA_COMPATIBILITY_NOTE = "SharePoint, OneDrive, Dropbox and Vimeo links are not supported: they open a sharing or sign-in page, not a video. A card cover always works without a video.";

const result = (status: VideoCheckStatus, source: VideoSource | null, message: string, title?: string): VideoCheckResult => ({ status, source, message, ...(title ? { title } : {}) });

/** The part that needs no network: is it an address at all, and is it a source the site can play? */
export function classifyVideoUrl(raw: string | undefined | null): { parsed: ParsedVideo } | { result: VideoCheckResult } {
  const s = (raw ?? "").trim();
  if (!s) return { result: result("invalid_url", null, "Enter a video address first.") };
  let u: URL;
  try { u = new URL(s); } catch { return { result: result("invalid_url", null, "This is not a complete web address. It should start with https://") }; }
  if (u.protocol !== "https:") return { result: result("invalid_url", null, "The address must start with https://") };
  const parsed = parseVideoUrl(s);
  if (!parsed) return { result: result("unsupported_source", null, "This address is not a YouTube video, a Google Drive file or a direct video file (.mp4, .webm). Sharing pages from SharePoint, OneDrive, Dropbox or Vimeo cannot be played on the site.") };
  return { parsed };
}

/** Private, loopback and link-local addresses: the server must never be talked into requesting them. */
export function isPrivateAddress(ip: string): boolean {
  const a = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (v4) {
    const [p, q] = [Number(v4[1]), Number(v4[2])];
    return p === 0 || p === 10 || p === 127 || (p === 100 && q >= 64 && q <= 127) || (p === 169 && q === 254) || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 192 && q === 0) || (p === 198 && (q === 18 || q === 19)) || p >= 224;
  }
  if (!a.includes(":")) return false;
  return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("::ffff:") || a.startsWith("64:ff9b:");
}
/** Host names that are refused before any lookup: bare IP addresses in private ranges, localhost and internal-only names. */
export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || /\.(localhost|local|internal|lan|home|corp|test|invalid)$/.test(h) || !h.includes(".") && !h.includes(":")) return true;
  if (/^[\d.]+$/.test(h) || h.includes(":")) return isPrivateAddress(h) || !/^(\d{1,3}\.){3}\d{1,3}$|:/.test(h); // also refuses odd numeric forms such as "2130706433"
  return false;
}

export interface VideoCheckDeps {
  fetch: (url: string, init: { method: string; redirect: "manual"; signal: AbortSignal; headers?: Record<string, string> }) => Promise<{ status: number; headers: { get(name: string): string | null }; json?: () => Promise<unknown> }>;
  /** Resolve a host name to its addresses, so a public name that points at a private address is refused. Optional in tests. */
  lookup?: (hostname: string) => Promise<string[]>;
  timeoutMs?: number;
}

const NOT_REACHED = "The video could not be reached from the server just now. That does not mean it is broken: open the address in a private browser window to check it.";

/** "blocked": never request it. "unresolved": the name could not be looked up (not the editor's mistake, and not proof of anything). */
async function hostState(u: URL, deps: VideoCheckDeps): Promise<"ok" | "blocked" | "unresolved"> {
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443") || isBlockedHost(u.hostname)) return "blocked";
  if (!deps.lookup) return "ok";
  let ips: string[];
  try { ips = await deps.lookup(u.hostname); } catch { return "unresolved"; }
  return ips.length === 0 ? "unresolved" : ips.some(isPrivateAddress) ? "blocked" : "ok";
}

/** Ask the source whether the video is really there. One short request (a few for redirects), with a timeout. */
export async function checkVideoSource(raw: string | undefined | null, deps: VideoCheckDeps): Promise<VideoCheckResult> {
  const c = classifyVideoUrl(raw);
  if ("result" in c) return c.result;
  const p = c.parsed, timeout = deps.timeoutMs ?? 6000;
  if (p.kind === "drive") return result("not_verified", "drive", "Google Drive links cannot be checked from here. Make sure the file is shared as \"Anyone with the link\", then open the address in a private browser window: if it plays there without signing in, it will play on the site. Choose a card cover, because Drive cannot show a preview on cards.");
  if (p.kind === "youtube") {
    try {
      const r = await deps.fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${p.id}`)}&format=json`, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeout) });
      if (r.status === 200) { const j = (await r.json?.().catch(() => null)) as { title?: unknown } | null; const title = typeof j?.title === "string" ? j.title.slice(0, 200) : undefined; return result("verified", "youtube", title ? `YouTube confirms this video: "${title}". It can be embedded.` : "YouTube confirms this video exists and can be embedded.", title); }
      if (r.status === 401 || r.status === 403) return result("not_verified", "youtube", "YouTube says this video is private or its owner has switched off embedding. It will not play on the site until that is changed in YouTube.");
      if (r.status === 404 || r.status === 400) return result("not_verified", "youtube", "YouTube does not know this video. It may have been removed, or the address has a typing mistake.");
      return result("not_verified", "youtube", "YouTube did not give a clear answer just now. Try again in a minute.");
    } catch { return result("not_verified", "youtube", NOT_REACHED); }
  }
  // Direct file: HEAD only (no download), https only, never a private or internal host, redirects followed by hand so each hop is checked.
  let url = p.url;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const u = new URL(url);
      const host = await hostState(u, deps);
      if (host === "unresolved") return result("not_verified", "file", "The server name in this address could not be found just now. Check it for typing mistakes, or try again in a minute.");
      if (host === "blocked") return result(hop === 0 ? "invalid_url" : "not_verified", "file", hop === 0 ? "This address points at a private or internal network, which the public site cannot reach. Use a public https address." : "The address redirects somewhere that cannot be checked. Use the final public address of the video file.");
      let r = await deps.fetch(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(timeout) });
      if (r.status === 405 || r.status === 501) r = await deps.fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeout), headers: { Range: "bytes=0-0" } }); // some hosts refuse HEAD
      if (r.status >= 300 && r.status < 400) { const loc = r.headers.get("location"); if (!loc) break; url = new URL(loc, url).toString(); continue; }
      if (r.status === 200 || r.status === 206) {
        const type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        if (type.startsWith("video/")) return result("verified", "file", `The file answers and is a video (${type}).${type === "video/quicktime" ? " Note: .mov files do not play in every browser; .mp4 is safer." : ""}`);
        if (type === "text/html") return result("not_verified", "file", "The address answers with a web page, not a video file. It is probably a sharing or sign-in page. Use a direct link to the file.");
        return result("not_verified", "file", `The file answers, but the server does not label it as a video${type ? ` (it says ${type})` : ""}. It may still play: test it in the preview.`);
      }
      if (r.status === 401 || r.status === 403) return result("not_verified", "file", "The server refuses access to this file (it needs a sign-in or blocks automatic checks). Visitors may not be able to play it.");
      if (r.status === 404 || r.status === 410) return result("not_verified", "file", "There is no file at this address (not found). Check the address for typing mistakes.");
      return result("not_verified", "file", `The server answered with an error (${r.status}). Try again later.`);
    }
    return result("not_verified", "file", "The address redirects too many times to be checked. Use the final address of the video file.");
  } catch { return result("not_verified", "file", NOT_REACHED); }
}

/**
 * The card cover of a project or technology, from the record alone (the same decision the public cards make).
 * `missingCover` is true when no picture from the library covers the card: with a YouTube or Drive video the card then depends on
 * an outside thumbnail that may not answer; with a file video or no video it shows the plain text panel. A cover needs no video.
 */
export function videoCoverState(data: { video_url?: unknown; video_poster?: unknown; media?: unknown }, hasImage: (id: string) => boolean = () => true): { cover: Cover; missingCover: boolean } {
  const media = Array.isArray(data.media) ? data.media.filter((x): x is string => typeof x === "string") : [];
  const cover = coverFor({ poster: coverIdOf(data), media, parsed: typeof data.video_url === "string" ? parseVideoUrl(data.video_url) : null }, hasImage);
  return { cover, missingCover: cover.kind !== "image" };
}
