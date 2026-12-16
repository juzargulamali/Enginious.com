import type { MetadataRoute } from "next";
import { getContent } from "@/lib/content/load";
import { indexingAllowed, publicOrigin } from "@/lib/seo/indexing";
import { buildRobots } from "@/lib/seo/robots";

// Disallow everything unless indexing is explicitly enabled for a real production deployment (see lib/seo/indexing.ts).
// Admin, API and internal routes stay disallowed even after launch.
// Once indexing is enabled, AI search engines and AI training crawlers are two further choices made in Site settings (see lib/seo/robots.ts).
// The CMS is read only in that case, so the closed state never depends on the database.
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!indexingAllowed()) return buildRobots({ indexing: false, origin: null, aiSearch: false, aiTraining: false });
  const { crawlers } = (await getContent()).settings;
  return buildRobots({ indexing: true, origin: publicOrigin(), aiSearch: crawlers.aiSearch, aiTraining: crawlers.aiTraining });
}
