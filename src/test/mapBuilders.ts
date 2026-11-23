import type { Map_Serialize, MapSummary_Serialize } from '../bindings';

let counter = 0;

export function mapSummaryBuilder(
  overrides: Partial<MapSummary_Serialize> = {},
): MapSummary_Serialize {
  const n = ++counter;
  return {
    id: `map${n}`,
    placeId: `place${n}`,
    name: `Map ${n}`,
    kind: 'interactive',
    isCombat: false,
    imageAssetId: 'a-map',
    width: 4200,
    height: 3000,
    folderId: null,
    sort: null,
    ...overrides,
  };
}

export const mapBuilder = (overrides: Partial<Map_Serialize> = {}): Map_Serialize => ({
  ...mapSummaryBuilder(),
  grid: {
    shape: 'square',
    size: 50,
    offsetX: 0,
    offsetY: 0,
    color: '#ffffff',
    opacity: 0.35,
    visible: true,
  },
  viewport: null,
  ...overrides,
});
