import { convertFileSrc } from '@tauri-apps/api/core';
import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import type { MapTiles } from '../../../bindings';
import type { Box } from './types';
import { tilesInBox } from './viewportMath';

/** Where tile textures come from; the benchmark swaps in generated ones. */
export type TileSource = {
  load(col: number, row: number): Promise<Texture>;
  release(col: number, row: number, texture: Texture): void;
};

/** Tiles cut by the core, served through the asset protocol. */
export function fileTileSource(tiles: MapTiles): TileSource {
  const url = (col: number, row: number) => convertFileSrc(`${tiles.dir}/${col}_${row}.webp`);
  return {
    load: (col, row) => Assets.load<Texture>(url(col, row)),
    release: (col, row) => void Assets.unload(url(col, row)),
  };
}

type LiveTile = { col: number; row: number; sprite: Sprite | null; texture: Texture | null };

/** Shows only the tiles near the viewport and frees the rest. */
export class TileLayer {
  readonly container = new Container();
  private live = new Map<string, LiveTile>();

  constructor(
    private tiles: Pick<MapTiles, 'size' | 'cols' | 'rows'>,
    private source: TileSource,
  ) {}

  update(view: Box) {
    const wanted = tilesInBox(view, this.tiles);
    for (const key of this.live.keys()) if (!wanted.has(key)) this.unload(key);
    for (const key of wanted) if (!this.live.has(key)) this.load(key);
  }

  destroy() {
    for (const key of [...this.live.keys()]) this.unload(key);
    this.container.destroy({ children: true });
  }

  private load(key: string) {
    const [col = 0, row = 0] = key.split('_').map(Number);
    const tile: LiveTile = { col, row, sprite: null, texture: null };
    this.live.set(key, tile);
    this.source
      .load(col, row)
      .then((texture) => {
        if (this.live.get(key) !== tile) return this.source.release(col, row, texture);
        // Mipmaps keep the image sharp when zoomed far out.
        texture.source.autoGenerateMipmaps = true;
        texture.source.style.mipmapFilter = 'linear';
        tile.texture = texture;
        tile.sprite = new Sprite(texture);
        tile.sprite.position.set(col * this.tiles.size, row * this.tiles.size);
        this.container.addChild(tile.sprite);
      })
      // A missing tile leaves a hole instead of breaking the map.
      .catch(() => {});
  }

  private unload(key: string) {
    const tile = this.live.get(key);
    this.live.delete(key);
    if (!tile?.sprite || !tile.texture) return;
    tile.sprite.destroy();
    this.source.release(tile.col, tile.row, tile.texture);
  }
}
