import { cellCenter, DEFAULT_CELL, gridSegments, gridSpec, type GridSpec } from './grid';

const square: GridSpec = { shape: 'square', size: 50, ox: 0, oy: 0 };
const hex: GridSpec = { shape: 'hex', size: 100, ox: 0, oy: 0 };
const HEX_RADIUS = 100 / Math.sqrt(3);

describe('gridSpec', () => {
  it.each([
    [
      { size: 40, offsetX: 5, offsetY: 6 },
      { size: 40, ox: 5, oy: 6 },
    ],
    [
      { size: 0, offsetX: 0, offsetY: 0 },
      { size: DEFAULT_CELL, ox: 0, oy: 0 },
    ],
    [
      { size: 40, offsetX: 3.2e299, offsetY: -5 },
      { size: 40, ox: expect.any(Number), oy: 35 },
    ],
    [
      { size: 40, offsetX: Infinity, offsetY: NaN },
      { size: 40, ox: 0, oy: 0 },
    ],
  ])('resolves %j', (grid, expected) => {
    const spec = gridSpec({
      shape: 'square',
      color: '#fff',
      opacity: 0.35,
      visible: true,
      ...grid,
    });

    expect(spec).toEqual({ shape: 'square', ...expected });
  });
});

describe('a huge offset', () => {
  it('still draws a short, finite grid', () => {
    const grid = {
      size: 50,
      offsetX: 3.2e299,
      offsetY: 3.2e299,
      color: '#fff',
      opacity: 1,
      visible: true,
    };
    const box = { x: 0, y: 0, w: 500, h: 500 };

    for (const shape of ['square', 'hex'] as const) {
      const lines = gridSegments(gridSpec({ ...grid, shape }), box);

      expect(lines.length).toBeGreaterThan(0);
      expect(lines.length).toBeLessThan(10_000);
    }
  });
});

describe('cellCenter', () => {
  it.each([
    [square, { x: 1, y: 1 }, { x: 25, y: 25 }],
    [square, { x: 74, y: 51 }, { x: 75, y: 75 }],
    [square, { x: -1, y: -1 }, { x: -25, y: -25 }],
    [
      { ...square, ox: 10, oy: 20 },
      { x: 11, y: 21 },
      { x: 35, y: 45 },
    ],
    [hex, { x: 50, y: HEX_RADIUS }, { x: 50, y: HEX_RADIUS }],
    [hex, { x: 60, y: HEX_RADIUS + 5 }, { x: 50, y: HEX_RADIUS }],
    [hex, { x: 110, y: HEX_RADIUS * 2.4 }, { x: 100, y: HEX_RADIUS * 2.5 }],
    [hex, { x: 140, y: HEX_RADIUS }, { x: 150, y: HEX_RADIUS }],
  ])('snaps %j near %j to the cell center', (grid, point, expected) => {
    const center = cellCenter(grid, point);

    expect(center.x).toBeCloseTo(expected.x);
    expect(center.y).toBeCloseTo(expected.y);
  });

  it('is idempotent on hex centers', () => {
    const center = cellCenter(hex, { x: 333, y: 271 });

    expect(cellCenter(hex, center)).toEqual({
      x: expect.closeTo(center.x),
      y: expect.closeTo(center.y),
    });
  });
});

describe('gridSegments', () => {
  it('draws one vertical and one horizontal line per cell edge in the box', () => {
    const segments = gridSegments(square, { x: 0, y: 0, w: 100, h: 50 });

    // x = 0, 50, 100 and y = 0, 50.
    expect(segments).toHaveLength((3 + 2) * 4);
  });

  it('starts lines at the offset', () => {
    const segments = gridSegments({ ...square, ox: 20 }, { x: 0, y: 0, w: 80, h: 10 });

    expect(segments.filter((_, i) => i % 4 === 0).slice(0, 2)).toEqual([20, 70]);
  });

  it('gives each hex three edges so shared edges are not repeated', () => {
    const segments = gridSegments(hex, { x: 0, y: 0, w: 300, h: 300 });
    const edges = new Set<string>();
    for (let i = 0; i < segments.length; i += 4) {
      const [a, b, c, d] = segments.slice(i, i + 4).map((n) => n.toFixed(3));
      edges.add([`${a},${b}`, `${c},${d}`].sort().join('|'));
    }

    expect(edges.size).toBe(segments.length / 4);
  });
});
