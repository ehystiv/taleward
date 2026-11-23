import type {
  PlayerMap,
  PlayerPin_Serialize,
  PlayerStatus_Serialize,
  PlayerToken_Serialize,
  PlayerView_Serialize,
} from '../bindings';

export const playerTokenBuilder = (
  overrides: Partial<PlayerToken_Serialize> = {},
): PlayerToken_Serialize => ({
  id: 't1',
  x: 100,
  y: 100,
  size: 1,
  alignment: 'enemy',
  label: 'Goblin',
  imagePath: null,
  conditions: [],
  ...overrides,
});

export const playerPinBuilder = (
  overrides: Partial<PlayerPin_Serialize> = {},
): PlayerPin_Serialize => ({
  id: 'p1',
  kind: 'pin',
  x: 200,
  y: 200,
  color: 'amber',
  label: null,
  icon: null,
  scale: 1,
  ...overrides,
});

export const playerMapBuilder = (overrides: Partial<PlayerMap> = {}): PlayerMap => ({
  id: 'm1',
  width: 2000,
  height: 1000,
  grid: {
    shape: 'square',
    size: 70,
    offsetX: 0,
    offsetY: 0,
    color: '#d0ab6c',
    opacity: 0.4,
    visible: true,
  },
  tiles: { size: 512, cols: 4, rows: 2, dir: '/c/maps/m1' },
  ...overrides,
});

/** A view with nothing shown yet. */
export const playerViewBuilder = (
  overrides: Partial<PlayerView_Serialize> = {},
): PlayerView_Serialize => ({
  map: null,
  tokens: [],
  pins: [],
  fog: null,
  view: null,
  image: null,
  blank: false,
  activeTokenId: null,
  ...overrides,
});

export const playerStatusBuilder = (
  overrides: Partial<PlayerStatus_Serialize> = {},
): PlayerStatus_Serialize => ({
  open: true,
  mapId: null,
  imageShown: false,
  blank: false,
  ...overrides,
});
