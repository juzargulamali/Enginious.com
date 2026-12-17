import { PAGE_SEO_PATHS } from "@/lib/cms/schema";
import { OFFICE_KEYS, OFFICE_STANDARD, officeLine } from "./offices";
import type { SiteContent as Content, SeoFields } from "@/lib/content/types";

/**
 * One rule for "may this address be advertised to crawlers" (sitemap and /llms.txt): the page is not hidden from search engines and
 * its canonical override, if any, is its own address. A page whose canonical points elsewhere is not listed under its own address.
 */
export const listedAt = (seo: SeoFields | undefined, path: string): boolean => seo?.noindex !== true && (!seo?.canonical || seo.canonical === path);

const line = (s: string) => s.replace(/\s+/g, " ").trim();
const FIXED: [string, string][] = [["work", "Work: delivered projects"], ["technologies", "Technologies"], ["solutions", "Solutions and services"], ["company", "Company"], ["team", "Team and leadership"], ["insights", "Insights"], ["careers", "Careers"], ["contact", "Contact"]];

export type LlmsContent = Pick<Content, "settings" | "pageSeo" | "shortAnswers" | "solutions" | "technologies" | "projects" | "articles">;

/**
 * The body of /llms.txt for an OPEN site (the route answers 404 while indexing is closed or AI search is switched off).
 * Every link obeys listedAt(). A link INTO a page (the service anchors `/solutions#slug`) follows its parent: when Solutions is hidden
 * from search engines, or its canonical points at another address, no service anchor is written, because the fragment belongs to a page
 * that may not be advertised and means nothing on an unrelated canonical destination. A heading with nothing under it is left out.
 */
export function buildLlmsTxt(c: LlmsContent, origin: string): string {
  const item = (title: string, path: string, note?: string) => `- [${line(title)}](${origin}${path === "/" ? "" : path})${note && line(note) ? `: ${line(note)}` : ""}`;
  const s = c.settings;
  const out: string[] = [`# ${line(s.companyName)}`, "", ...(s.defaultSeo.description ? [`> ${line(s.defaultSeo.description)}`, ""] : [])];
  const section = (heading: string, items: string[]) => { if (items.length) out.push(`## ${heading}`, ...items, ""); };
  section("Offices", OFFICE_KEYS.map((k) => OFFICE_STANDARD[k]).filter((o) => listedAt(c.pageSeo[o.pageKey], o.path)).map((o) => item(officeLine(o.key), o.path, c.shortAnswers.region[o.key])));
  section("Main pages", FIXED.filter(([k]) => listedAt(c.pageSeo[k], PAGE_SEO_PATHS[k])).map(([k, t]) => item(t, PAGE_SEO_PATHS[k], c.pageSeo[k]?.description)));
  section("Services", listedAt(c.pageSeo.solutions, PAGE_SEO_PATHS.solutions) ? c.solutions.map((x) => item(x.title, `/solutions#${x.slug}`, c.shortAnswers.solution[x.slug] ?? x.summary)) : []);
  section("Technologies", c.technologies.filter((t) => listedAt(t.seo, `/technologies/${t.slug}`)).map((t) => item(t.name, `/technologies/${t.slug}`, c.shortAnswers.technology[t.slug] ?? t.summary)));
  section("Projects", c.projects.filter((p) => listedAt(p.seo, `/work/${p.slug}`)).map((p) => item(p.title, `/work/${p.slug}`, `${p.summary} (${[p.location, p.year > 0 ? String(p.year) : ""].filter(Boolean).join(", ")})`.replace(" ()", ""))));
  section("Articles", c.articles.filter((a) => listedAt(a.seo, `/insights/${a.slug}`)).map((a) => item(a.title, `/insights/${a.slug}`, a.excerpt)));
  return out.join("\n");
}
