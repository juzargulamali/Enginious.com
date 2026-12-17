import { getContent } from "@/lib/content/load";
import { indexingAllowed, publicOrigin } from "@/lib/seo/indexing";
import { buildLlmsTxt } from "@/lib/seo/llms";

/**
 * /llms.txt: a plain, factual index of the main public pages for AI assistants.
 * This is an EMERGING CONVENTION (llmstxt.org), not a standard: none of the major engines has committed to reading it, and it
 * replaces nothing (robots.txt, the sitemap and the pages themselves remain what crawlers use). It costs little, so it is offered.
 * It sits behind the same guard as the sitemap: while indexing is off (previews, and production until launch) it answers 404, so a
 * preview hostname is never advertised. It lists only what the sitemap lists (lib/seo/llms.ts applies the same rule to every link, including links into a page), and only
 * when AI search engines are allowed in Site settings.
 */
export async function GET(): Promise<Response> {
  const origin = publicOrigin();
  if (!indexingAllowed() || !origin) return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex, nofollow" } });
  const c = await getContent();
  if (!c.settings.crawlers.aiSearch) return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(buildLlmsTxt(c, origin), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
