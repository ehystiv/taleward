import type { FogChange, FogOp } from '../../../bindings';

type Listener = (op: FogOp) => void;
const listeners = new Map<string, Set<Listener>>();

/** Forwards the core's fog ops to the open canvas of that map, which paints them in place. */
export function subscribeFog(mapId: string, listener: Listener): () => void {
  const set = listeners.get(mapId) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(mapId, set);
  return () => {
    set.delete(listener);
  };
}

export function publishFog({ mapId, op }: FogChange) {
  listeners.get(mapId)?.forEach((listener) => listener(op));
}
