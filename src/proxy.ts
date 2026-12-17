import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { findRedirect } from "@/lib/redirect-map";
import { cleanPath, FILE_LIKE, RESERVED, withIncomingQuery } from "@/lib/redirect-resolve";

/**
 * Proxy (Next 16 "middleware"):
 *  1. /admin and /api/admin: refresh the Supabase session cookie and, as an optimistic first gate, send signed-out visitors to
 *     the login page. This is NOT the security boundary: every page, Server Action and Route Handler re-checks the role, and the
 *     database enforces RLS. Admin responses are never cached and always carry noindex.
 *  2. Everything else: apply CMS-managed redirects (slug changes, migrated URLs), then the site's one address form.
 *
 * Trailing slashes are handled HERE, not by the framework (next.config.ts sets skipTrailingSlashRedirect). The framework's own
 * slash redirect runs before the proxy, so an old address typed with a slash used to cost two redirects: 308 to drop the slash,
 * then the CMS rule. Now the rule is looked up for the address in either form and answers in one step; only when no rule applies
 * does a trailing slash get the same 308 the framework used to send. /admin, /api and /_next never reach the rule lookup.
 */
const PUBLIC_ADMIN = [/^\/admin\/login\/?$/, /^\/admin\/forgot-password\/?$/, /^\/admin\/auth\//, /^\/admin\/set-password\/?$/];

async function adminGate(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    const open = PUBLIC_ADMIN.some((re) => re.test(pathname));
    if (!data.user && !open) {
      if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "no-store" } });
      const login = new URL("/admin/login", request.url);
      if (pathname !== "/admin") login.searchParams.set("next", pathname + request.nextUrl.search);
      return NextResponse.redirect(login);
    }
  }
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}

/** The 308 the framework used to send for "/page/": same origin by construction, query string carried over unchanged. */
function dropSlash(request: NextRequest, clean: string, search: string) {
  return NextResponse.redirect(new URL(request.nextUrl.origin + clean + search), 308);
}

export async function proxy(request: NextRequest) {
  // The path as requested, trailing slash included. (The framework has already re-serialised the query string by this point, so a
  // space sent as "%20" is carried as "+": the same value, and the same on every route.)
  const raw = new URL(request.url);
  const pathname = raw.pathname, search = raw.search;
  const slashed = pathname.length > 1 && pathname.endsWith("/");
  const clean = slashed ? cleanPath(pathname) : pathname;

  if (RESERVED.test(clean)) {
    if (slashed) return dropSlash(request, clean, search);
    return clean === "/admin" || clean.startsWith("/admin/") || clean.startsWith("/api/admin/") ? adminGate(request) : NextResponse.next();
  }

  if ((request.method === "GET" || request.method === "HEAD") && !FILE_LIKE.test(clean)) {
    const rule = await findRedirect(clean);
    if (rule) {
      // Defence in depth (the database already refuses unsafe targets): an internal rule must stay on this origin, an external one must be plain https.
      const internal = rule.target.startsWith("/");
      // The visitor's own parameters (campaign tags) are merged into an INTERNAL destination, destination values winning on a clash; an external
      // destination never receives them. The merge works on the text as written, so nothing is encoded twice.
      let dest: URL | null = null;
      try { dest = internal ? new URL(request.nextUrl.origin + withIncomingQuery(rule.target, search)) : new URL(rule.target); } catch { dest = null; }
      if (dest && internal && dest.origin !== request.nextUrl.origin) dest = null;
      if (dest && !internal && (dest.protocol !== "https:" || dest.username || dest.password)) dest = null;
      if (dest) return NextResponse.redirect(dest, rule.status as 301 | 302 | 307 | 308);
    }
  }
  return slashed ? dropSlash(request, clean, search) : NextResponse.next();
}

export const config = {
  // Files are skipped by their extension (so static assets, robots.txt, sitemap.xml, llms.txt and PDFs never cost a rule lookup).
  // Keep the extension list in step with FILE_LIKE in src/lib/redirect-resolve.ts.
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|webp|avif|gif|svg|ico|pdf|mp4|webm|woff2?|txt|xml|json|js|css|map)$).*)"],
};
