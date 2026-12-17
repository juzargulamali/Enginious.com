import { serveCompanyProfile } from "@/lib/company-profile";

// The ONE historical address kept working (the previous website published its company profile here, and old links and printed
// material still point at it). It serves the latest published profile directly: no redirect, no storage address. This is not a
// general rule for old files: any other /wp-content/ address is an ordinary 404.
export const dynamic = "force-dynamic";
export const GET = (request: Request) => serveCompanyProfile(request);
export const HEAD = (request: Request) => serveCompanyProfile(request);
