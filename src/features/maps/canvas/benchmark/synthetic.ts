import { Texture } from 'pixi.js';
import type { MapDetail } from '../types';
import type { TileSource } from '../tiles';

export const WORLD = 8000;
const TILE = 512;
const TOKENS = 40;
const CELL = 70;

/** An 8000x8000 combat map with 40 tokens, a grid, pins and a text area; no files involved. */
export function syntheticDetail(): MapDetail {
  const cols = Math.ceil(WORLD / TILE);
  const alignments = ['ally', 'enemy', 'neutral'] as const;
  return {
    map: {
      id: 'benchmark',
      placeId: 'benchmark',
      name: 'Benchmark',
      kind: 'interactive',
      isCombat: true,
      imageAssetId: '',
      width: WORLD,
      height: WORLD,
      grid: {
        shape: 'square',
        size: CELL,
        offsetX: 0,
        offsetY: 0,
        color: '#d0ab6c',
        opacity: 0.4,
        visible: true,
      },
      viewport: null,
      folderId: null,
      sort: 0,
    },
    tiles: { size: TILE, cols, rows: cols, dir: '' },
    tokens: Array.from({ length: TOKENS }, (_, i) => ({
      id: `t${i}`,
      mapId: 'benchmark',
      entityId: null,
      label: String.fromCharCode(65 + (i % 26)),
      x: (500 + ((i * 1733) % 7000)) | 0,
      y: (500 + ((i * 2971) % 7000)) | 0,
      size: 1 + (i % 3 === 0 ? 1 : 0),
      alignment: alignments[i % 3] ?? 'neutral',
      hidden: i % 10 === 0,
      hp: null,
      hpMax: null,
      initiative: null,
      inInitiative: false,
      conditions: [],
    })),
    pins: Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`,
      mapId: 'benchmark',
      kind: i % 3 === 0 ? ('link' as const) : ('pin' as const),
      x: 800 + i * 550,
      y: 800 + ((i * 1300) % 6000),
      color: 'amber' as const,
      label: null,
      body: null,
      targetEntityId: null,
      targetMapId: null,
      icon: i % 2 ? 'castle' : null,
      scale: 1,
      hidden: false,
    })),
    areas: [
      { id: 'a0', mapId: 'benchmark', rect: { x: 3000, y: 3000, w: 1200, h: 800 }, body: null },
    ],
    entities: [],
  };
}

/** Tiles painted on an offscreen canvas, so the benchmark needs no image on disk. */
export const syntheticTiles: TileSource = {
  load: (col, row) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TILE;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = `hsl(${(col * 23 + row * 41) % 360} 30% ${22 + ((col + row) % 2) * 6}%)`;
      ctx.fillRect(0, 0, TILE, TILE);
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.strokeRect(0.5, 0.5, TILE - 1, TILE - 1);
    }
    return Promise.resolve(Texture.from(canvas));
  },
  release: (_col, _row, texture) => texture.destroy(true),
};
