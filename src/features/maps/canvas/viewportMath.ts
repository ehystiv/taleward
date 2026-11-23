import type { Box, CameraState } from './types';

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;

export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** Zoom that shows the whole world inside the screen. */
export const fitZoom = (screenW: number, screenH: number, worldW: number, worldH: number) =>
  clampZoom(Math.min(screenW / worldW, screenH / worldH));

/** A saved camera, or null while it is incomplete (the map is then fitted to the screen). */
export function restoreCamera(
  saved: { x: number | null; y: number | null; zoom: number | null } | null,
): CameraState | null {
  if (saved?.x == null || saved.y == null || saved.zoom == null) return null;
  return { x: saved.x, y: saved.y, zoom: clampZoom(saved.zoom) };
}

export const containsBox = (outer: Box, inner: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

/** The box grown by `ratio` of its own size on every side. */
export const growBox = (b: Box, ratio: number): Box => ({
  x: b.x - b.w * ratio,
  y: b.y - b.h * ratio,
  w: b.w * (1 + 2 * ratio),
  h: b.h * (1 + 2 * ratio),
});

export const intersectBox = (a: Box, b: Box): Box => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x),
    h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y),
  };
};

export const tileKey = (col: number, row: number) => `${col}_${row}`;

/** Keys of the tiles that touch the box, grown by `margin` tiles. */
export function tilesInBox(
  box: Box,
  tiles: { size: number; cols: number; rows: number },
  margin = 1,
): Set<string> {
  const c0 = Math.max(0, Math.floor(box.x / tiles.size) - margin);
  const c1 = Math.min(tiles.cols - 1, Math.floor((box.x + box.w) / tiles.size) + margin);
  const r0 = Math.max(0, Math.floor(box.y / tiles.size) - margin);
  const r1 = Math.min(tiles.rows - 1, Math.floor((box.y + box.h) / tiles.size) + margin);
  const keys = new Set<string>();
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) keys.add(tileKey(c, r));
  return keys;
}

/** Flat line segments of a dashed rectangle outline. */
export function dashedRectSegments(b: Box, dash: number, gap: number): number[] {
  const out: number[] = [];
  const edge = (x1: number, y1: number, x2: number, y2: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    for (let d = 0; d < len; d += dash + gap) {
      const end = Math.min(d + dash, len);
      out.push(x1 + ux * d, y1 + uy * d, x1 + ux * end, y1 + uy * end);
    }
  };
  if (b.w <= 0 || b.h <= 0) return out;
  edge(b.x, b.y, b.x + b.w, b.y);
  edge(b.x + b.w, b.y, b.x + b.w, b.y + b.h);
  edge(b.x + b.w, b.y + b.h, b.x, b.y + b.h);
  edge(b.x, b.y + b.h, b.x, b.y);
  return out;
}
