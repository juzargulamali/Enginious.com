import type { NextConfig } from "next";
import { indexingDecision, type IndexingEnv } from "./src/lib/seo/indexing-policy";

// Response headers. The noindex header is the safety net behind the <meta robots> tag and robots.txt:
//  - admin, API and internal routes are ALWAYS noindex, whatever the launch settings;
//  - every other route is noindex unless the shared policy opens indexing (src/lib/seo/indexing-policy.ts: a pure file with no
//    imports, read here and by the application, so the header and the page tags cannot disagree).
const indexingEnabled = () => indexingDecision(process.env as IndexingEnv).allowed;

const NOINDEX = { key: "X-Robots-Tag", value: "noindex, nofollow" };

// Baseline security headers for every response. (A full Content-Security-Policy needs a nonce strategy because the site embeds
// YouTube on demand and uses inline JSON-LD; see docs/security.md for the planned policy.)
const SECURITY = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];
// The CMS must never be framed (clickjacking) and must not leak its URLs in referrers.
const ADMIN_ONLY = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const nextConfig: NextConfig = {
  // Trailing slashes are normalised in src/proxy.ts AFTER the CMS redirect lookup, so an old address answers in one redirect whether
  // or not it was typed with a slash. Do not remove this without moving that logic: the proxy is then the only thing that keeps
  // "/page/" from being served as a second copy of "/page".
  skipTrailingSlashRedirect: true,
  async headers() {
    const always = [
      { source: "/:path*", headers: SECURITY },
      { source: "/admin/:path*", headers: [NOINDEX, { key: "Cache-Control", value: "no-store" }, ...ADMIN_ONLY] },
      { source: "/api/:path*", headers: [NOINDEX] },
      { source: "/setup-check", headers: [NOINDEX] },
    ];
    if (indexingEnabled()) return always;
    return [...always, { source: "/:path*", headers: [NOINDEX] }];
  },
};

export default nextConfig;
