import type { FogMode } from '../../../bindings';
import { drawFogOp, maskToCovered, type FogSurface, type PaintableFogOp } from './fogDraw';

const SIZE = 20;

/** A tiny mask: one boolean per cell, painted with the same set semantics as the canvas. */
function gridSurface() {
  const cells = Array<boolean>(SIZE * SIZE).fill(false);
  const paint = (hit: (x: number, y: number) => boolean, cover: boolean) => {
    cells.forEach((_, i) => {
      if (hit((i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5)) cells[i] = cover;
    });
  };
  const distance = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
    const len = (x2 - x1) ** 2 + (y2 - y1) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / len));
    return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
  };
  const surface: FogSurface = {
    fill: (cover) => paint(() => true, cover),
    rect: (x, y, w, h, cover) =>
      paint((px, py) => px >= x && px <= x + w && py >= y && py <= y + h, cover),
    circle: (x, y, r, cover) => paint((px, py) => Math.hypot(px - x, py - y) <= r, cover),
    line: (x1, y1, x2, y2, width, cover) =>
      paint((px, py) => distance(px, py, x1, y1, x2, y2) <= width / 2, cover),
  };
  return { cells, surface };
}

const stroke = (mode: FogMode): PaintableFogOp => ({
  kind: 'Stroke',
  data: {
    points: [
      { x: 4, y: 4 },
      { x: 12, y: 8 },
    ],
    radius: 3,
    mode,
  },
});
const rect = (mode: FogMode): PaintableFogOp => ({
  kind: 'Rect',
  data: { rect: { x: 2, y: 2, w: 6, h: 5 }, mode },
});
const fill = (mode: FogMode): PaintableFogOp => ({ kind: 'Fill', data: mode });

describe('drawFogOp', () => {
  it('scales a rectangle from map to mask pixels', () => {
    const paint = vi.fn();

    drawFogOp({ ...gridSurface().surface, rect: paint }, rect('cover'), 0.5);

    expect(paint).toHaveBeenCalledWith(1, 1, 3, 2.5, true);
  });

  it('draws a single point as a dab', () => {
    const circle = vi.fn();
    const op: PaintableFogOp = {
      kind: 'Stroke',
      data: { points: [{ x: 10, y: 6 }], radius: 4, mode: 'reveal' },
    };

    drawFogOp({ ...gridSurface().surface, circle }, op, 0.5);

    expect(circle).toHaveBeenCalledWith(5, 3, 2, false);
  });

  it('joins consecutive points with lines as wide as the brush', () => {
    const line = vi.fn();

    drawFogOp({ ...gridSurface().surface, line }, stroke('cover'), 1);

    expect(line).toHaveBeenCalledWith(4, 4, 12, 8, 6, true);
  });

  it.each([
    ['cover stroke', stroke('cover')],
    ['reveal stroke', stroke('reveal')],
    ['rectangle', rect('cover')],
    ['fill', fill('reveal')],
  ])('leaves the same pixels when a %s is applied twice', (_name, op) => {
    const once = gridSurface();
    const twice = gridSurface();
    drawFogOp(once.surface, fill('cover'), 1);
    drawFogOp(twice.surface, fill('cover'), 1);

    drawFogOp(once.surface, op, 1);
    drawFogOp(twice.surface, op, 1);
    drawFogOp(twice.surface, op, 1);

    expect(twice.cells).toEqual(once.cells);
  });

  it('reveals what a cover stroke covered when the same path is revealed', () => {
    const { cells, surface } = gridSurface();

    drawFogOp(surface, stroke('cover'), 1);
    expect(cells.some(Boolean)).toBe(true);
    drawFogOp(surface, stroke('reveal'), 1);

    expect(cells.some(Boolean)).toBe(false);
  });
});

describe('maskToCovered', () => {
  it('uses the gray level as alpha and paints the pixel white', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);

    maskToCovered(rgba);

    expect([...rgba]).toEqual([255, 255, 255, 255, 255, 255, 255, 0]);
  });
});
