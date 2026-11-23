import type { Area, MapDetail, Pin, Token } from './types';

export const tokenBuilder = (overrides: Partial<Token> = {}): Token => ({
  id: 't1',
  mapId: 'm1',
  entityId: null,
  label: 'Goblin',
  x: 100,
  y: 100,
  size: 1,
  alignment: 'enemy',
  hidden: false,
  ...overrides,
});

export const pinBuilder = (overrides: Partial<Pin> = {}): Pin => ({
  id: 'p1',
  mapId: 'm1',
  kind: 'pin',
  x: 200,
  y: 200,
  color: 'amber',
  label: null,
  body: null,
  targetEntityId: null,
  targetMapId: null,
  icon: null,
  scale: null,
  hidden: false,
  ...overrides,
});

export const areaBuilder = (overrides: Partial<Area> = {}): Area => ({
  id: 'a1',
  mapId: 'm1',
  rect: { x: 0, y: 0, w: 100, h: 100 },
  body: null,
  ...overrides,
});

export const mapDetailBuilder = (overrides: Partial<MapDetail> = {}): MapDetail => ({
  map: {
    id: 'm1',
    placeId: 'pl1',
    name: 'Gullet',
    kind: 'interactive',
    isCombat: false,
    imageAssetId: 'a1',
    width: 2000,
    height: 1000,
    grid: { shape: 'square', size: 50, offsetX: null, offsetY: null, color: '#d0ab6c', opacity: null, visible: true },
    viewport: null,
    folderId: null,
    sort: null,
  },
  tiles: { size: 512, cols: 4, rows: 2, dir: '/c/maps/m1' },
  tokens: [],
  pins: [],
  areas: [],
  entities: [],
  ...overrides,
});
