import type { MetadataRoute } from "next";
import { getContent } from "@/lib/content/load";
import { indexingAllowed, publicOrigin } from "@/lib/seo/indexing";
import { PAGE_SEO_PATHS } from "@/lib/cms/schema";
import { finderPublic } from "@/lib/finder-public";
import type { SeoFields } from "@/lib/content/types";

/**
 * The sitemap lists only published, indexable public pages, on the configured PUBLIC origin. While indexing is off (previews,
 * and production until launch) it is empty, so a Vercel preview hostname can never be advertised.
 * Items marked "hide from search engines" in the CMS are excluded, and so are pages whose canonical override points at ANOTHER
 * address (a sitemap should list only the address search engines are asked to keep). Unpublished and archived items are not in the data at all.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = publicOrigin();
  if (!indexingAllowed() || !origin) return [];
  const c = await getContent();
  const listed = (seo: SeoFields | undefined, path: string) => seo?.noindex !== true && (!seo?.canonical || seo.canonical === path);
  const fixed = Object.entries(PAGE_SEO_PATHS).filter(([key, path]) => key !== "privacy" && listed(c.pageSeo[key], path)).map(([, path]) => ({ url: `${origin}${path === "/" ? "" : path}` }));
  return [
    ...fixed,
    ...(c.build.live ? [{ url: `${origin}/inside-the-build` }] : []),
    ...(finderPublic(c).readiness.ready ? [{ url: `${origin}/experience-finder` }] : []),
    ...c.technologies.filter((t) => listed(t.seo, `/technologies/${t.slug}`)).map((t) => ({ url: `${origin}/technologies/${t.slug}` })),
    ...c.projects.filter((p) => listed(p.seo, `/work/${p.slug}`)).map((p) => ({ url: `${origin}/work/${p.slug}` })),
    ...c.articles.filter((a) => listed(a.seo, `/insights/${a.slug}`)).map((a) => ({ url: `${origin}/insights/${a.slug}`, lastModified: a.updatedAt })),
    ...c.roles.filter((r) => listed(r.seo, `/careers/${r.slug}`)).map((r) => ({ url: `${origin}/careers/${r.slug}`, lastModified: r.publishedAt })),
  ];
}
