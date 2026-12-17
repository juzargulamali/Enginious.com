/**
 * Whether search engines may index this deployment, and which public address may be named. The rule itself lives in
 * ./indexing-policy.ts (pure, shared with next.config.ts so tags and headers agree); this file applies it to the real environment.
 *
 * Indexing is OFF unless ALLOW_INDEXING is exactly "true", VERCEL_ENV is exactly "production" and NEXT_PUBLIC_SITE_URL is a valid
 * public HTTPS origin. Admin, authentication, API and internal routes are excluded regardless (EXCLUDED_PREFIXES, next.config.ts, proxy.ts).
 */
import { indexingDecision, parsePublicOrigin, renderingOrigin, type IndexingEnv } from "./indexing-policy";

export const EXCLUDED_PREFIXES = ["/admin", "/api", "/setup-check"] as const;

const env = (): IndexingEnv => ({ ALLOW_INDEXING: process.env.ALLOW_INDEXING, VERCEL_ENV: process.env.VERCEL_ENV, NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL, VERCEL_URL: process.env.VERCEL_URL });

/** The valid public origin, or null when none is configured (then no canonical, sitemap entry, structured URL or discovery file names a host). */
export const publicOrigin = (): string | null => parsePublicOrigin(process.env.NEXT_PUBLIC_SITE_URL);

export const indexingAllowed = (): boolean => indexingDecision(env()).allowed;

/** Base address for rendering only (metadataBase, staff email link). Never throws; never a canonical. See renderingOrigin(). */
export const metadataOrigin = (): string => renderingOrigin(env());

export const isExcludedPath = (pathname: string) =>
  EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
