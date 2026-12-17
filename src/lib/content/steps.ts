// The Company process is a CMS list of { title, body }. A heading entered twice is shown once (owner decision, 17 December 2026: "Support"
// must not be repeated). The step keeps the place of its first appearance and the fuller of the descriptions; nothing else is changed and no
// two different headings are ever combined. Headings are compared ignoring case and surrounding or repeated spaces.
export interface Step { title: string; body?: string }

const keyOf = (title: string) => title.trim().replace(/\s+/g, " ").toLowerCase();

export function mergeRepeatedSteps<T extends Step>(steps: readonly T[]): T[] {
  const out: T[] = [];
  const at = new Map<string, number>();
  for (const s of steps) {
    const k = keyOf(s.title);
    const i = at.get(k);
    if (i === undefined) { at.set(k, out.length); out.push(s); continue; }
    if ((s.body ?? "").trim().length > (out[i].body ?? "").trim().length) out[i] = { ...out[i], body: s.body };
  }
  return out;
}
