// Which projects the homepage "Selected work" section shows, and which verified result it quotes. One rule, in one place (documented in docs/cms-setup.md).
//  - Once the CMS owns projects, the editors' choice is authoritative: published projects marked Featured, in the CMS display order, at most HOME_PROJECT_CAP.
//    Nothing else is added, so 0 Featured means an empty section (the page then hides it), never a filler.
//  - Only genuine starter mode (no CMS project records yet) tops the list up with the built-in picks.
//  - A project listed twice (same slug) counts once.
//  - Proof figures come only from verified outcomes entered on the selected projects themselves, first outcome of each, at most HOME_PROOF_CAP; none means no proof block.
export const HOME_PROJECT_CAP = 6;
export const HOME_PROOF_CAP = 2;

type P = { slug: string; featured?: boolean; outcomes?: { value: string; label: string }[] | null };

export function homeProjects<T extends P>(projects: T[], source: "cms" | string | undefined, starterSlugs: readonly string[]): T[] {
  const featured = projects.filter((p) => p.featured);
  const picks = source === "cms" ? featured : [...featured, ...starterSlugs.map((s) => projects.find((p) => p.slug === s)).filter((p): p is T => !!p)];
  return [...new Map(picks.map((p) => [p.slug, p])).values()].slice(0, HOME_PROJECT_CAP);
}

export function homeProof<T extends P>(selected: T[]): { project: T; value: string; label: string }[] {
  return selected.flatMap((p) => (p.outcomes ?? []).filter((o) => o && o.value && o.label).slice(0, 1).map((o) => ({ project: p, value: o.value, label: o.label }))).slice(0, HOME_PROOF_CAP);
}
