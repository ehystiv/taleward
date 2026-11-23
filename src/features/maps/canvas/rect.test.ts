import { cornersOf, gripAnchor, rectBetween } from './rect';

describe('rectBetween', () => {
  it.each([
    ['down right', { x: 10, y: 20 }, { x: 40, y: 50 }],
    ['up left', { x: 40, y: 50 }, { x: 10, y: 20 }],
    ['down left', { x: 40, y: 20 }, { x: 10, y: 50 }],
  ])('normalizes a drag %s', (_name, a, b) => {
    expect(rectBetween(a, b)).toEqual({ x: 10, y: 20, w: 30, h: 30 });
  });
});

describe('gripAnchor', () => {
  const box = { x: 0, y: 0, w: 100, h: 50 };

  it.each([
    ['top left', { x: 2, y: 1 }, { x: 100, y: 50 }],
    ['top right', { x: 99, y: 3 }, { x: 0, y: 50 }],
    ['bottom right', { x: 101, y: 49 }, { x: 0, y: 0 }],
    ['bottom left', { x: -2, y: 52 }, { x: 100, y: 0 }],
  ])('returns the opposite corner when the %s is grabbed', (_name, point, anchor) => {
    expect(gripAnchor(box, point, 8)).toEqual(anchor);
  });

  it('returns null away from the corners', () => {
    expect(gripAnchor(box, { x: 50, y: 25 }, 8)).toBeNull();
  });

  it('lists four corners', () => {
    expect(cornersOf(box)).toHaveLength(4);
  });
});
