// Pure redirect resolution, shared by proxy.ts and its unit tests (no imports, no I/O).
//
// One request gets at most ONE redirect, straight to the final address:
//  - a rule matches with or without a trailing slash on the request, and however the rule's own source was typed;
//  - a rule that points at another rule is followed here, in memory, so visitors and crawlers never walk a chain;
//  - an internal destination is written without a trailing slash (the site's canonical form), so the redirect cannot land on an
//    address that then needs a second, slash-only redirect;
//  - the query string is MERGED, never replaced: destination parameters first, then parameters of the rules passed on the way, then the
//    visitor's own (campaign tags such as utm_*). On a key clash the destination wins; repeated values and the original encoding are kept;
//    the destination's fragment is kept. Parameters are never forwarded to an external address;
//  - loops, self-redirects (including "same path plus a slash") and over-long chains are ignored: the address is then handled
//    as if no rule existed, which for an unknown address is an honest 404, never the homepage.
export type Rule = { target: string; status: number };
export type RuleRow = { source_path: string; target: string; status_code: number };

/** Paths no CMS rule may answer for, whatever the table says: the CMS itself, the APIs and the framework's own files. */
export const RESERVED = /^\/(?:admin|api|_next)(?:\/|$)/;
/** Addresses that are files by name. Rules are not consulted for them (the proxy does not even run for them without a trailing slash). */
export const FILE_LIKE = /\.(?:png|jpg|jpeg|webp|avif|gif|svg|ico|pdf|mp4|webm|woff2?|txt|xml|json|js|css|map)$/i;
const MAX_HOPS = 12; // the database trigger refuses longer chains too
const STATUSES = new Set([301, 302, 307, 308]);

/** "/a/b/" and "/a//b//" become "/a/b"; "/" stays "/". Only ever applied to a path, never to a query string. */
export function cleanPath(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, "/");
  return collapsed.length > 1 ? collapsed.replace(/\/$/, "") : collapsed || "/";
}

const isInternal = (target: string) => target.startsWith("/") && !target.startsWith("//") && !target.includes("\\");
type Parts = { path: string; query: string; fragment: string };
function splitParts(target: string): Parts {
  const h = target.indexOf("#"), withoutFragment = h === -1 ? target : target.slice(0, h), fragment = h === -1 ? "" : target.slice(h + 1);
  const q = withoutFragment.indexOf("?");
  return { path: q === -1 ? withoutFragment : withoutFragment.slice(0, q), query: q === -1 ? "" : withoutFragment.slice(q + 1), fragment };
}
const keyOf = (segment: string) => { const raw = segment.split("=")[0]; try { return decodeURIComponent(raw.replace(/\+/g, " ")); } catch { return raw; } };
/**
 * Merges query strings, highest precedence first. A parameter name that an earlier (higher) layer already has is dropped from the later layers;
 * within one layer every value is kept, in order (a repeated name stays repeated). Segments are copied exactly as written, so an
 * encoded value is never decoded and encoded again.
 */
export function mergeQueries(layers: string[]): string {
  const out: string[] = [], seen = new Set<string>();
  for (const layer of layers) {
    const here = new Set<string>();
    for (const segment of layer.replace(/^\?/, "").split("&")) {
      if (!segment) continue;
      const key = keyOf(segment);
      if (seen.has(key)) continue;
      out.push(segment); here.add(key);
    }
    for (const k of here) seen.add(k);
  }
  return out.join("&");
}
/** The address an INTERNAL rule sends a visitor to, with the visitor's own query string (as received, with or without "?") merged in. External targets are returned untouched. */
export function withIncomingQuery(target: string, incomingSearch: string): string {
  if (!isInternal(target)) return target;
  const { path, query, fragment } = splitParts(target);
  const merged = mergeQueries([query, incomingSearch]);
  return path + (merged ? "?" + merged : "") + (fragment ? "#" + fragment : "");
}

/** Enabled rows from the table, keyed by the clean source path. Unsafe or meaningless rows are dropped here, not at request time. */
export function normaliseRules(rows: RuleRow[]): Map<string, Rule> {
  const map = new Map<string, Rule>();
  for (const r of rows) {
    if (typeof r.source_path !== "string" || typeof r.target !== "string" || !r.source_path.startsWith("/")) continue;
    const key = cleanPath(r.source_path);
    if (RESERVED.test(key) || FILE_LIKE.test(key) || !STATUSES.has(r.status_code)) continue;
    if (!map.has(key)) map.set(key, { target: r.target.trim(), status: r.status_code });
  }
  return map;
}

/**
 * The single redirect for a request path, or null when the request should be handled normally.
 * `target` is either a clean internal path (plus the rule's own query or fragment, if it has one) or an external https address.
 */
export function resolveRule(rules: Map<string, Rule>, pathname: string): Rule | null {
  const start = cleanPath(pathname);
  if (RESERVED.test(start) || FILE_LIKE.test(start)) return null;
  let rule = rules.get(start);
  if (!rule) return null;
  const seen = new Set([start]);
  let temporary: number | null = null;
  const first = rule.status;
  const hops: Parts[] = []; // what each rule on the way says about the query and fragment
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if ((rule.status === 302 || rule.status === 307) && temporary === null) temporary = rule.status;
    // one temporary step makes the whole journey temporary: a browser must not remember it for ever
    const status = temporary ?? first;
    if (!isInternal(rule.target)) return /^https:\/\//i.test(rule.target) ? { target: rule.target, status } : null;
    const parts = splitParts(rule.target); hops.push(parts);
    const next = cleanPath(parts.path);
    if (seen.has(next) || RESERVED.test(next)) return null; // loop, self-redirect, or a rule aimed at the CMS or an API
    const onward = rules.get(next);
    if (!onward) {
      // the last rule's parameters win over the earlier rules'; the last fragment written wins
      const query = mergeQueries(hops.map((h) => h.query).reverse());
      const fragment = [...hops].reverse().find((h) => h.fragment)?.fragment ?? "";
      return { target: next + (query ? "?" + query : "") + (fragment ? "#" + fragment : ""), status };
    }
    seen.add(next);
    rule = onward;
  }
  return null;
}
