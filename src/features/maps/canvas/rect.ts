import type { Box, WorldPoint } from './types';

/** The box with the two points as opposite corners, whichever way it was dragged. */
export const rectBetween = (a: WorldPoint, b: WorldPoint): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

/** Corners clockwise from the top left. */
export const cornersOf = (b: Box): WorldPoint[] => [
  { x: b.x, y: b.y },
  { x: b.x + b.w, y: b.y },
  { x: b.x + b.w, y: b.y + b.h },
  { x: b.x, y: b.y + b.h },
];

/** The corner opposite to the one within `radius` of the point (the fixed point of a resize), or null. */
export function gripAnchor(box: Box, p: WorldPoint, radius: number): WorldPoint | null {
  const corners = cornersOf(box);
  const grabbed = corners.findIndex((c) => Math.hypot(c.x - p.x, c.y - p.y) <= radius);
  return grabbed < 0 ? null : (corners[(grabbed + 2) % 4] ?? null);
}
