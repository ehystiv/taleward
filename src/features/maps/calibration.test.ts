import { calibrateGrid } from './calibration';
import { cellCenter, gridSpec } from './canvas/grid';
import type { Grid } from '../../bindings';

const gridOf = (shape: Grid['shape'], c: NonNullable<ReturnType<typeof calibrateGrid>>): Grid => ({
  shape,
  ...c,
  color: '#ffffff',
  opacity: null,
  visible: true,
});

describe('calibrateGrid', () => {
  it.each([
    ['diagonal corners', { x: 112, y: 58 }, { x: 162, y: 108 }, 50, 12, 8],
    ['corners in reverse order', { x: 162, y: 108 }, { x: 112, y: 58 }, 50, 12, 8],
    ['uneven clicks average', { x: 100, y: 100 }, { x: 150, y: 148 }, 49, 2, 2],
  ])('square: %s', (_name, a, b, size, ox, oy) => {
    expect(calibrateGrid('square', a, b)).toEqual({ size, offsetX: ox, offsetY: oy });
  });

  it.each([
    ['hex width from the edges', { x: 100, y: 200 }, { x: 160, y: 200 }],
    ['hex clicked right to left', { x: 460, y: 333 }, { x: 400, y: 333 }],
  ])('%s makes the clicked hex center a cell center', (_name, a, b) => {
    const result = calibrateGrid('hex', a, b);
    if (!result) throw new Error('expected a calibration');
    const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

    const snapped = cellCenter(gridSpec(gridOf('hex', result)), center);

    expect(result.size).toBe(60);
    expect(snapped.x).toBeCloseTo(center.x, 0);
    expect(snapped.y).toBeCloseTo(center.y, 0);
  });

  it.each(['square', 'hex'] as const)('%s: ignores clicks that are too close', (shape) => {
    expect(calibrateGrid(shape, { x: 5, y: 5 }, { x: 5.4, y: 5.4 })).toBeNull();
  });
});
