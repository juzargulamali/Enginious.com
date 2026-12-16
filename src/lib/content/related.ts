// Relationships and recommendations between published records. Pure, deterministic and explainable: no scoring service, no AI.
//
// Who owns each relationship (the ONE place an editor records it); the other direction is derived here:
//   project.technologies      -> a technology page lists the project      (technology.projects is only an optional extra)
//   client.projects           -> a project can name its client record
//   testimonial.project       -> a project page shows the quote
//   faq.solutions / .technologies / .regions -> those pages show the question
//   solution.technologies / .projects, region.* -> picked on the solution or region (they are editorial highlights)
//   project.related, technology.related -> optional editorial picks, shown before any suggestion
//
// Every input is already public (published, resolved by lib/cms/refs.ts), so nothing here can surface a draft or archived record.
import type { Project } from "../../content/projects.ts";
import type { Technology } from "../../content/technologies.ts";
import type { Testimonial } from "../../content/testimonials.ts";
import type { Faq, Solution } from "./types.ts";

const uniq = <T,>(xs: T[]) => [...new Set(xs)];
const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();
/** The country a project was delivered in, read from "City, Country" (the last part). Empty when the location has no comma. */
export const countryOf = (location: string | undefined): string => { const parts = (location ?? "").split(",").map((x) => x.trim()).filter(Boolean); return parts.length > 1 ? parts[parts.length - 1] : ""; };

/** Projects that used a technology: the projects that list it (authoritative), then any extra the technology names. Newest first within each part. */
export function projectsForTechnology(tech: Pick<Technology, "slug" | "projects">, projects: readonly Project[]): Project[] {
  const by = new Map(projects.map((p) => [p.slug, p]));
  const fromProjects = projects.filter((p) => p.technologies.includes(tech.slug)).sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
  const extra = tech.projects.map((s) => by.get(s)).filter((p): p is Project => !!p);
  return uniq([...fromProjects, ...extra]);
}

/** Technologies used in a project: the project's own list (authoritative, in its order), then technologies that name the project as an extra. */
export function technologiesForProject(project: Pick<Project, "slug" | "technologies">, technologies: readonly Technology[]): Technology[] {
  const by = new Map(technologies.map((t) => [t.slug, t]));
  const own = project.technologies.map((s) => by.get(s)).filter((t): t is Technology => !!t);
  return uniq([...own, ...technologies.filter((t) => t.projects.includes(project.slug))]);
}

export interface Scored<T> { item: T; score: number; why: string[] }

/**
 * Related projects: the editor's picks first, then published projects ranked by what they share with this one.
 * Shared technology 3 points each, same industry 2, same project type 2, same region 1. Nothing is suggested on region alone.
 */
export function similarProjects(project: Project, projects: readonly Project[], limit = 3): Scored<Project>[] {
  const by = new Map(projects.map((p) => [p.slug, p]));
  const picked = (project.related ?? []).map((s) => by.get(s)).filter((p): p is Project => !!p && p.slug !== project.slug).map((item) => ({ item, score: Infinity, why: ["chosen by the editor"] }));
  const taken = new Set([project.slug, ...picked.map((x) => x.item.slug)]);
  const scored: Scored<Project>[] = [];
  for (const p of projects) {
    if (taken.has(p.slug)) continue;
    const why: string[] = []; let score = 0;
    const shared = p.technologies.filter((t) => project.technologies.includes(t)).length;
    if (shared) { score += 3 * shared; why.push(shared === 1 ? "one shared technology" : `${shared} shared technologies`); }
    if (norm(p.sector) && norm(p.sector) === norm(project.sector)) { score += 2; why.push("same industry"); }
    if (p.projectType && p.projectType === project.projectType) { score += 2; why.push("same project type"); }
    if (score > 0 && p.region === project.region) { score += 1; why.push("same region"); }
    if (score > 0) scored.push({ item: p, score, why });
  }
  scored.sort((a, b) => b.score - a.score || b.item.year - a.item.year || a.item.title.localeCompare(b.item.title));
  return [...picked, ...scored].slice(0, limit);
}

/** Related technologies: the editor's picks first, then technologies sharing tags (2 points each) or the category (1 point). */
export function relatedTechnologies(tech: Technology, technologies: readonly Technology[], limit = 4): Scored<Technology>[] {
  const by = new Map(technologies.map((t) => [t.slug, t]));
  const picked = (tech.related ?? []).map((s) => by.get(s)).filter((t): t is Technology => !!t && t.slug !== tech.slug).map((item) => ({ item, score: Infinity, why: ["chosen by the editor"] }));
  const taken = new Set([tech.slug, ...picked.map((x) => x.item.slug)]);
  const scored: Scored<Technology>[] = [];
  for (const t of technologies) {
    if (taken.has(t.slug)) continue;
    const why: string[] = []; let score = 0;
    const shared = (t.tags ?? []).filter((k) => (tech.tags ?? []).includes(k)).length;
    if (shared) { score += 2 * shared; why.push(shared === 1 ? "one shared tag" : `${shared} shared tags`); }
    if (t.category && t.category === tech.category) { score += 1; why.push("same category"); }
    if (score > 0) scored.push({ item: t, score, why });
  }
  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return [...picked, ...scored].slice(0, limit);
}

/** A solution's technologies: its picks, then (for a commercial offering) technologies marked suitable for that kind of project. */
export function technologiesForSolution(solution: Pick<Solution, "technologies" | "kind">, technologies: readonly Technology[], limit = 8): Technology[] {
  const by = new Map(technologies.map((t) => [t.slug, t]));
  const own = solution.technologies.map((s) => by.get(s)).filter((t): t is Technology => !!t);
  const kinds = solution.kind === "event" ? ["event", "activation"] : solution.kind ? [solution.kind] : [];
  const auto = kinds.length ? technologies.filter((t) => (t.eventTypes ?? []).some((k) => kinds.includes(k))) : [];
  return uniq([...own, ...auto]).slice(0, limit);
}

/** A solution's projects: its picks, then (for a commercial offering) projects of the matching type, featured and newest first. */
export function projectsForSolution(solution: Pick<Solution, "projects" | "kind">, projects: readonly Project[], limit = 6): Project[] {
  const by = new Map(projects.map((p) => [p.slug, p]));
  const own = solution.projects.map((s) => by.get(s)).filter((p): p is Project => !!p);
  const kinds = solution.kind === "event" ? ["event", "activation"] : solution.kind ? [solution.kind] : [];
  const auto = kinds.length ? projects.filter((p) => p.projectType && kinds.includes(p.projectType)).sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || b.year - a.year || a.title.localeCompare(b.title)) : [];
  return uniq([...own, ...auto]).slice(0, limit);
}

/** Questions attached to a solution, a technology or a regional page (set on the FAQ record), in list order. */
export function faqsFor(faqs: readonly Faq[], where: "solutions" | "technologies" | "regions", key: string): Faq[] {
  return faqs.filter((f) => f[where].includes(key) && f.answer).sort((a, b) => a.order - b.order);
}

/** The approved quote attached to a project, featured first. */
export function testimonialForProject(testimonials: readonly Testimonial[], slug: string): Testimonial | undefined {
  return testimonials.filter((t) => t.published && !t.sample && t.projectSlug === slug).sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || a.order - b.order)[0];
}

/** Other technologies suited to the same kinds of project ("other experiences suitable for this application"). */
export function sameApplicationTechnologies(tech: Technology, technologies: readonly Technology[], exclude: readonly string[] = [], limit = 4): Technology[] {
  const kinds = tech.eventTypes ?? [];
  if (!kinds.length) return [];
  const skip = new Set([tech.slug, ...exclude]);
  return technologies.filter((t) => !skip.has(t.slug) && (t.eventTypes ?? []).some((k) => kinds.includes(k)))
    .sort((a, b) => (b.eventTypes ?? []).filter((k) => kinds.includes(k)).length - (a.eventTypes ?? []).filter((k) => kinds.includes(k)).length || a.name.localeCompare(b.name)).slice(0, limit);
}
