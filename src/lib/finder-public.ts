// What the public site may show of the Experience Finder: the published configuration and published technologies only.
import { finderReadiness, type FinderTech, type Readiness, type TechFit } from "./finder";
import type { SiteContent } from "./content/types";

const NO_FIT: TechFit = { events: [], objectives: [], preferences: [], spaces: [], pairs: [], avoid: [] };
export function finderCatalogue(c: Pick<SiteContent, "technologies">): FinderTech[] {
  return c.technologies.map((t) => ({ slug: t.slug, name: t.name, category: t.category, tags: t.tags ?? [], eventTypes: t.eventTypes ?? [], markets: t.markets ?? [], fit: t.finder ?? NO_FIT }));
}
/** Whether the Finder is offered (page exists, links shown): published, switched on, and enough recorded suitability to be reliable. */
export function finderPublic(c: Pick<SiteContent, "technologies" | "finder">): { readiness: Readiness; catalogue: FinderTech[] } {
  const catalogue = finderCatalogue(c);
  return { readiness: finderReadiness(c.finder, catalogue, !!c.finder), catalogue };
}
