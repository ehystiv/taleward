import type { MapTarget, WorldPoint } from './types';

export type Hittable = MapTarget &
  (
    | { shape: 'circle'; x: number; y: number; r: number }
    | { shape: 'rect'; x: number; y: number; w: number; h: number }
  );

// Tokens sit above pins and links, which sit above text areas.
const PRIORITY: Record<MapTarget['kind'], number> = { token: 0, pin: 1, area: 2 };

const contains = (h: Hittable, p: WorldPoint) =>
  h.shape === 'circle'
    ? (p.x - h.x) ** 2 + (p.y - h.y) ** 2 <= h.r ** 2
    : p.x >= h.x && p.y >= h.y && p.x <= h.x + h.w && p.y <= h.y + h.h;

/** The object under the point: by kind priority, then the one drawn last (on top). */
export function hitTest(items: readonly Hittable[], p: WorldPoint): MapTarget | null {
  let best: Hittable | null = null;
  for (const item of items) {
    if (!contains(item, p)) continue;
    if (!best || PRIORITY[item.kind] <= PRIORITY[best.kind]) best = item;
  }
  return best && { kind: best.kind, id: best.id };
}
