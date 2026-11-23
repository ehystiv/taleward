import type { Texture } from 'pixi.js';
import { TileLayer, type TileSource } from './tiles';

// Only the display-list surface the layer touches; WebGL is not needed to test which tiles load.
vi.mock('pixi.js', () => {
  class Container {
    children: unknown[] = [];
    addChild(child: unknown) {
      this.children.push(child);
    }
    removeChild(child: unknown) {
      this.children = this.children.filter((c) => c !== child);
    }
    destroy() {}
  }
  class Sprite {
    position = { set: vi.fn() };
    destroy = vi.fn();
  }
  return { Assets: {}, Container, Sprite };
});

const grid = { size: 100, cols: 10, rows: 10 };

const fakeSource = () => {
  const source = {
    load: vi.fn(() =>
      Promise.resolve({ source: { autoGenerateMipmaps: false, style: {} } } as unknown as Texture),
    ),
    release: vi.fn(),
  } satisfies TileSource;
  return source;
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TileLayer', () => {
  it('loads only the tiles around the view', async () => {
    const source = fakeSource();
    const layer = new TileLayer(grid, source);

    layer.update({ x: 450, y: 450, w: 10, h: 10 });

    // The tile under the view and a margin of one around it.
    expect(source.load).toHaveBeenCalledTimes(9);
    expect(source.load).toHaveBeenCalledWith(4, 4);
    expect(source.load).not.toHaveBeenCalledWith(9, 9);
    await settle();
  });

  it('does not load a tile twice while it stays in view', async () => {
    const source = fakeSource();
    const layer = new TileLayer(grid, source);

    layer.update({ x: 450, y: 450, w: 10, h: 10 });
    layer.update({ x: 455, y: 455, w: 10, h: 10 });

    expect(source.load).toHaveBeenCalledTimes(9);
    await settle();
  });

  it('releases the tiles that leave the view', async () => {
    const source = fakeSource();
    const layer = new TileLayer(grid, source);
    layer.update({ x: 0, y: 0, w: 10, h: 10 });
    await settle();

    layer.update({ x: 900, y: 900, w: 10, h: 10 });

    expect(source.release).toHaveBeenCalledWith(0, 0, expect.anything());
    await settle();
  });

  it('releases a tile that arrives after it left the view', async () => {
    const source = fakeSource();
    const layer = new TileLayer(grid, source);
    layer.update({ x: 0, y: 0, w: 10, h: 10 });

    layer.update({ x: 900, y: 900, w: 10, h: 10 });
    await settle();

    expect(source.release).toHaveBeenCalledWith(0, 0, expect.anything());
  });

  it('survives a tile that fails to load', async () => {
    const source = fakeSource();
    source.load.mockRejectedValueOnce(new Error('missing'));
    const layer = new TileLayer(grid, source);

    layer.update({ x: 0, y: 0, w: 10, h: 10 });

    await expect(settle()).resolves.toBeUndefined();
  });
});
