/** Keeps a registry of display objects in step with a list of items, by id; no full rebuild. */
export function syncById<T extends { id: string }, V>(
  registry: Map<string, V>,
  items: readonly T[],
  hooks: { create(item: T): V; update(view: V, item: T): void; destroy(view: V): void },
) {
  const seen = new Set<string>();
  for (const item of items) {
    seen.add(item.id);
    const view = registry.get(item.id) ?? hooks.create(item);
    registry.set(item.id, view);
    hooks.update(view, item);
  }
  for (const [id, view] of registry) {
    if (seen.has(id)) continue;
    hooks.destroy(view);
    registry.delete(id);
  }
}
