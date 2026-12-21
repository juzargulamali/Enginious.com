// The ticked rows of the current content list, shared by every control on the page (row actions and section-wide actions) so that
// two publishing scopes can never be live at once. Plain subscribe/getSnapshot store for useSyncExternalStore; no persistence.
export interface Picked { id: string; title: string; state: string }
type Listener = () => void;
let current: readonly Picked[] = [];
const listeners = new Set<Listener>();
export const selection = {
  get: () => current,
  set(next: Picked[]) { if (next.length === current.length && next.every((n, i) => n.id === current[i].id && n.state === current[i].state)) return; current = Object.freeze(next.slice()); listeners.forEach((l) => l()); },
  clear() { selection.set([]); },
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
  serverSnapshot: (): readonly Picked[] => [],
};
