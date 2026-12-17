// Pure redirect resolution, shared by proxy.ts and its unit tests (no imports, no I/O).
//
// One request gets at most ONE redirect, straight to the final address:
//  - a rule matches with or without a trailing slash on the request, and however the rule's own source was typed;
//  - a rule that points at another rule is followed here, in memory, so visitors and crawlers never walk a chain;
//  - an internal destination is written without a trailing slash (the site's canonical form), so the redirect cannot land on an
//    address that then needs a second, slash-only redirect;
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
function splitTarget(target: string): { path: string; rest: string } {
  const i = target.search(/[?#]/);
  return i === -1 ? { path: target, rest: "" } : { path: target.slice(0, i), rest: target.slice(i) };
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
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if ((rule.status === 302 || rule.status === 307) && temporary === null) temporary = rule.status;
    // one temporary step makes the whole journey temporary: a browser must not remember it for ever
    const status = temporary ?? first;
    if (!isInternal(rule.target)) return /^https:\/\//i.test(rule.target) ? { target: rule.target, status } : null;
    const { path, rest } = splitTarget(rule.target);
    const next = cleanPath(path);
    if (seen.has(next) || RESERVED.test(next)) return null; // loop, self-redirect, or a rule aimed at the CMS or an API
    const onward = rules.get(next);
    if (!onward) return { target: next + rest, status };
    seen.add(next);
    rule = onward;
  }
  return null;
}
