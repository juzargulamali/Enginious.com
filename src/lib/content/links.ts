// Resolving stored links between content items for the public site. Pure: unit tested in src/lib/review.test.ts.

/**
 * The published project slugs a client's stored links stand for. A link counts when it is the slug of a published project, or when
 * the CMS holds exactly one enabled redirect from that old address (/work/<old>) to a published project (/work/<new>): that is the
 * redirect the CMS writes itself when a published slug is renamed. Nothing is matched by name or by similarity, and a link that
 * resolves to nothing is simply not shown (the CMS review notes list it for repair).
 */
export function resolveClientProjects(slugs: string[], published: ReadonlySet<string>, redirects: ReadonlyMap<string, string>): string[] {
  const out: string[] = [];
  for (const slug of slugs) {
    let hit: string | undefined = published.has(slug) ? slug : undefined;
    if (!hit) {
      const target = redirects.get(`/work/${slug}`);
      const m = target ? /^\/work\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(target) : null;
      if (m && published.has(m[1])) hit = m[1];
    }
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}
