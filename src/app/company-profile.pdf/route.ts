import { serveCompanyProfile } from "@/lib/company-profile";

// The stable address of the company profile. The file is whatever the published Site settings record names (see lib/company-profile.ts).
export const dynamic = "force-dynamic";
export const GET = (request: Request) => serveCompanyProfile(request);
export const HEAD = (request: Request) => serveCompanyProfile(request);
