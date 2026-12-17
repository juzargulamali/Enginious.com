/**
 * The indexing policy as PURE functions of an environment object: no imports, no globals. This one file is read by the application
 * (lib/seo/indexing.ts: metadata, robots.txt, sitemap, llms.txt, structured data) and by next.config.ts (the X-Robots-Tag header), so
 * the page tags and the response headers cannot disagree.
 *
 * Search engines may index a deployment only when ALL THREE hold:
 *   1. ALLOW_INDEXING is exactly "true"            (explicit owner opt-in; "TRUE", "1", "yes" or padded values do not count)
 *   2. VERCEL_ENV is exactly "production"          (explicit proof of a production deployment; unset, "preview", "development" or
 *                                                   anything else is closed. NODE_ENV is never consulted: every `next build` sets it.)
 *   3. NEXT_PUBLIC_SITE_URL is a valid public HTTPS origin (parsePublicOrigin below)
 *
 * Deployment assumption: the site runs on Vercel, which sets VERCEL_ENV itself. On any other host the operator must set
 * VERCEL_ENV=production deliberately, which is the intended explicit step. A local launch simulation sets all three by hand.
 */
export type IndexingEnv = { ALLOW_INDEXING?: string; VERCEL_ENV?: string; NEXT_PUBLIC_SITE_URL?: string; VERCEL_URL?: string };

/** Hosts that are deployment aliases, never a public address (the name itself or any name under it). */
const DEPLOYMENT_SUFFIXES = ["vercel.app", "vercel.dev", "vercel.sh", "now.sh"];
/** Top-level names that are local, private or reserved for testing and can never be a public site. */
const NON_PUBLIC_TLDS = new Set(["localhost", "local", "localdomain", "internal", "intranet", "lan", "home", "corp", "private", "test", "example", "invalid", "onion", "arpa"]);
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/**
 * Returns "https://host" for a valid public HTTPS origin, otherwise null. Strict on purpose:
 * only `https://host` or `https://host/` is accepted (any letter case; surrounding spaces ignored). Rejected: anything that does not parse,
 * another scheme, credentials, a port, a path beyond "/", a query, a fragment, a trailing dot, a single-label or local name, every IP
 * address (loopback, private or public: an address is not a public domain), Vercel deployment hosts, and reserved or private top-level
 * names. An internationalised name must be given in its punycode (xn--) form.
 */
export function parsePublicOrigin(raw: string | undefined | null): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (!s || s.length > 300) return null;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.pathname !== "/" || u.search || u.hash) return null;
  const host = u.hostname;
  // The text must be exactly the origin: this refuses forms the parser quietly repairs ("https:host", "https://host:443", "https://host/?",
  // "https://host/#", backslashes, embedded whitespace, numeric hosts rewritten as an IP address).
  if (s !== `https://${host}` && s !== `https://${host}/`) return null;
  if (host.endsWith(".") || host.includes(":") || host.startsWith("[")) return null; // trailing dot, IPv6
  const labels = host.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null; // single-label names such as "localhost" or "intranet"
  const tld = labels[labels.length - 1];
  if (!TLD.test(tld) || NON_PUBLIC_TLDS.has(tld)) return null; // IPv4 ends in digits and fails here
  if (DEPLOYMENT_SUFFIXES.some((d) => host === d || host.endsWith(`.${d}`))) return null; // "notvercel.app" and "vercel.app.example.com" are different names and pass
  return `https://${host}`;
}

export type IndexingDecision = { allowed: boolean; origin: string | null; reason: "open" | "no-opt-in" | "not-production" | "no-public-origin" };

export function indexingDecision(env: IndexingEnv): IndexingDecision {
  const origin = parsePublicOrigin(env.NEXT_PUBLIC_SITE_URL);
  if (env.ALLOW_INDEXING !== "true") return { allowed: false, origin, reason: "no-opt-in" };
  if (env.VERCEL_ENV !== "production") return { allowed: false, origin, reason: "not-production" };
  if (!origin) return { allowed: false, origin, reason: "no-public-origin" };
  return { allowed: true, origin, reason: "open" };
}

/**
 * A base address for RENDERING ONLY (Next's metadataBase, which turns relative sharing-image paths into full addresses, and the staff
 * link in notification emails). It never throws: the valid public origin, else this deployment's own Vercel host when that is a plain
 * host name, else localhost. It must never be used for canonical links, the sitemap, structured data or discovery files: those use the
 * decision's `origin` and are simply left out when it is null.
 */
export function renderingOrigin(env: IndexingEnv): string {
  const pub = parsePublicOrigin(env.NEXT_PUBLIC_SITE_URL);
  if (pub) return pub;
  const v = (env.VERCEL_URL ?? "").trim().toLowerCase();
  if (v && v.length <= 253 && !v.endsWith(".") && v.split(".").length >= 2 && v.split(".").every((l) => LABEL.test(l))) return `https://${v}`;
  return "http://localhost:3000";
}
