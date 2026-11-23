import type { FogOp } from '../../../bindings';

/** What the fog mask is painted with; coordinates are mask pixels. Painting is a set operation. */
export type FogSurface = {
  fill(cover: boolean): void;
  rect(x: number, y: number, w: number, h: number, cover: boolean): void;
  circle(x: number, y: number, r: number, cover: boolean): void;
  /** A line with round caps. */
  line(x1: number, y1: number, x2: number, y2: number, width: number, cover: boolean): void;
};

export type PaintableFogOp = Exclude<FogOp, { kind: 'Reset' }>;

/** Paints a core op (map pixels) onto the mask; `scale` is mask pixels per map pixel. */
export function drawFogOp(surface: FogSurface, op: PaintableFogOp, scale: number) {
  if (op.kind === 'Fill') return surface.fill(op.data === 'cover');
  if (op.kind === 'Rect') {
    const { x, y, w, h } = op.data.rect;
    return surface.rect(x * scale, y * scale, w * scale, h * scale, op.data.mode === 'cover');
  }
  const { points, radius, mode } = op.data;
  const cover = mode === 'cover';
  const r = radius * scale;
  const [first] = points;
  if (first && points.length === 1) surface.circle(first.x * scale, first.y * scale, r, cover);
  points.slice(1).forEach((p, i) => {
    const from = points[i];
    if (from) surface.line(from.x * scale, from.y * scale, p.x * scale, p.y * scale, r * 2, cover);
  });
}

/** Turns decoded grayscale RGBA pixels (255 = covered) into white pixels whose alpha is the coverage. */
export function maskToCovered(rgba: Uint8ClampedArray) {
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i + 3] = rgba[i] ?? 0;
    rgba[i] = rgba[i + 1] = rgba[i + 2] = 255;
  }
}
