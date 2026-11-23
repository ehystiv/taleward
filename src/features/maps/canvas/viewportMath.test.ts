import {
  clampZoom,
  containsBox,
  dashedRectSegments,
  fitZoom,
  growBox,
  intersectBox,
  MAX_ZOOM,
  MIN_ZOOM,
  restoreCamera,
  tilesInBox,
} from './viewportMath';

describe('clampZoom', () => {
  it.each([
    [0.001, MIN_ZOOM],
    [1, 1],
    [99, MAX_ZOOM],
  ])('clamps %d to %d', (zoom, expected) => {
    expect(clampZoom(zoom)).toBe(expected);
  });
});

describe('fitZoom', () => {
  it.each([
    [1000, 500, 2000, 2000, 0.25],
    [1000, 500, 1000, 250, 1],
    [100, 100, 100000, 100, MIN_ZOOM],
  ])('fits a %dx%d screen to a %dx%d world at %d', (sw, sh, ww, wh, expected) => {
    expect(fitZoom(sw, sh, ww, wh)).toBe(expected);
  });
});

describe('restoreCamera', () => {
  it.each([
    [null, null],
    [{ x: null, y: null, zoom: null }, null],
    [{ x: 1, y: 2, zoom: null }, null],
    [{ x: 1, y: 2, zoom: 2 }, { x: 1, y: 2, zoom: 2 }],
    [{ x: 0, y: 0, zoom: 50 }, { x: 0, y: 0, zoom: MAX_ZOOM }],
  ])('restores %j as %j', (saved, expected) => {
    expect(restoreCamera(saved)).toEqual(expected);
  });
});

describe('boxes', () => {
  const outer = { x: 0, y: 0, w: 100, h: 100 };

  it.each([
    [{ x: 10, y: 10, w: 50, h: 50 }, true],
    [{ x: 0, y: 0, w: 100, h: 100 }, true],
    [{ x: 60, y: 10, w: 50, h: 50 }, false],
  ])('containsBox(outer, %j) is %s', (inner, expected) => {
    expect(containsBox(outer, inner)).toBe(expected);
  });

  it('grows a box by a ratio of its size on every side', () => {
    expect(growBox({ x: 10, y: 10, w: 20, h: 40 }, 0.5)).toEqual({ x: 0, y: -10, w: 40, h: 80 });
  });

  it.each([
    [{ x: 50, y: 50, w: 100, h: 100 }, { x: 50, y: 50, w: 50, h: 50 }],
    [{ x: 200, y: 200, w: 10, h: 10 }, { x: 200, y: 200, w: 0, h: 0 }],
  ])('intersects with %j', (other, expected) => {
    expect(intersectBox(outer, other)).toEqual(expected);
  });
});

describe('tilesInBox', () => {
  const tiles = { size: 512, cols: 16, rows: 16 };

  it('lists the tiles under the box without a margin', () => {
    const keys = tilesInBox({ x: 600, y: 10, w: 500, h: 100 }, tiles, 0);

    expect([...keys].sort()).toEqual(['1_0', '2_0']);
  });

  it('adds a margin of tiles and stays inside the grid', () => {
    const keys = tilesInBox({ x: 0, y: 0, w: 10, h: 10 }, tiles, 1);

    expect([...keys].sort()).toEqual(['0_0', '0_1', '1_0', '1_1']);
  });

  it('returns no tile for a box outside the map', () => {
    expect(tilesInBox({ x: 99999, y: 0, w: 10, h: 10 }, tiles, 0).size).toBe(0);
  });
});

describe('dashedRectSegments', () => {
  it('splits each edge into dashes', () => {
    // 40 + 20 wide edges, 20 tall edges: dash 10 gap 10 gives 3 + 1 dashes per pair of edges... counted below.
    const segments = dashedRectSegments({ x: 0, y: 0, w: 40, h: 20 }, 10, 10);

    // Edges of 40, 20, 40, 20 hold 2, 1, 2 and 1 dashes.
    expect(segments).toHaveLength(6 * 4);
  });

  it('clips the last dash to the edge end', () => {
    expect(dashedRectSegments({ x: 0, y: 0, w: 15, h: 5 }, 10, 10).slice(0, 4)).toEqual([0, 0, 10, 0]);
  });

  it('draws nothing for an empty box', () => {
    expect(dashedRectSegments({ x: 0, y: 0, w: 0, h: 10 }, 10, 10)).toEqual([]);
  });
});
