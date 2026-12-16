import { getContent } from "@/lib/content/load";
import { PAGE_SEO_PATHS } from "@/lib/cms/schema";
import { indexingAllowed, publicOrigin } from "@/lib/seo/indexing";
import { OFFICE_KEYS, OFFICE_STANDARD, officeLine } from "@/lib/seo/offices";
import type { SeoFields } from "@/lib/content/types";

/**
 * /llms.txt: a plain, factual index of the main public pages for AI assistants.
 * This is an EMERGING CONVENTION (llmstxt.org), not a standard: none of the major engines has committed to reading it, and it
 * replaces nothing (robots.txt, the sitemap and the pages themselves remain what crawlers use). It costs little, so it is offered.
 * It sits behind the same guard as the sitemap: while indexing is off (previews, and production until launch) it answers 404, so a
 * preview hostname is never advertised. It lists only what the sitemap lists, and only when AI search engines are allowed in Site settings.
 */
const line = (s: string) => s.replace(/\s+/g, " ").trim();

export async function GET(): Promise<Response> {
  const origin = publicOrigin();
  if (!indexingAllowed() || !origin) return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex, nofollow" } });
  const c = await getContent();
  if (!c.settings.crawlers.aiSearch) return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const listed = (seo: SeoFields | undefined, path: string) => seo?.noindex !== true && (!seo?.canonical || seo.canonical === path);
  const item = (title: string, path: string, note?: string) => `- [${line(title)}](${origin}${path === "/" ? "" : path})${note && line(note) ? `: ${line(note)}` : ""}`;
  const FIXED: [string, string][] = [["work", "Work: delivered projects"], ["technologies", "Technologies"], ["solutions", "Solutions and services"], ["company", "Company"], ["team", "Team and leadership"], ["insights", "Insights"], ["careers", "Careers"], ["contact", "Contact"]];
  const s = c.settings;
  const out: string[] = [
    `# ${line(s.companyName)}`, "",
    ...(s.defaultSeo.description ? [`> ${line(s.defaultSeo.description)}`, ""] : []),
    "## Offices", ...OFFICE_KEYS.map((k) => OFFICE_STANDARD[k]).filter((o) => listed(c.pageSeo[o.pageKey], o.path)).map((o) => item(officeLine(o.key), o.path, c.shortAnswers.region[o.key])), "",
    "## Main pages", ...FIXED.filter(([k]) => listed(c.pageSeo[k], PAGE_SEO_PATHS[k])).map(([k, t]) => item(t, PAGE_SEO_PATHS[k], c.pageSeo[k]?.description)), "",
  ];
  if (c.solutions.length) out.push("## Services", ...c.solutions.map((x) => item(x.title, `/solutions#${x.slug}`, c.shortAnswers.solution[x.slug] ?? x.summary)), "");
  const techs = c.technologies.filter((t) => listed(t.seo, `/technologies/${t.slug}`));
  if (techs.length) out.push("## Technologies", ...techs.map((t) => item(t.name, `/technologies/${t.slug}`, c.shortAnswers.technology[t.slug] ?? t.summary)), "");
  const projects = c.projects.filter((p) => listed(p.seo, `/work/${p.slug}`));
  if (projects.length) out.push("## Projects", ...projects.map((p) => item(p.title, `/work/${p.slug}`, `${p.summary} (${[p.location, p.year > 0 ? String(p.year) : ""].filter(Boolean).join(", ")})`.replace(" ()", ""))), "");
  const articles = c.articles.filter((a) => listed(a.seo, `/insights/${a.slug}`));
  if (articles.length) out.push("## Articles", ...articles.map((a) => item(a.title, `/insights/${a.slug}`, a.excerpt)), "");
  return new Response(out.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
