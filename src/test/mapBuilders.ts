import type {
  Combatant_Serialize,
  Encounter_Serialize,
  Map_Serialize,
  MapSummary_Serialize,
} from '../bindings';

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
    sort: 0,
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

export const combatantBuilder = (
  overrides: Partial<Combatant_Serialize> = {},
): Combatant_Serialize => ({
  tokenId: 't1',
  label: 'Goblin',
  entity: null,
  alignment: 'enemy',
  hp: 7,
  hpMax: 7,
  initiative: null,
  conditions: [],
  defeated: false,
  initiativeModifier: null,
  ...overrides,
});

export const encounterBuilder = (
  combatants: Combatant_Serialize[],
  overrides: Partial<Encounter_Serialize> = {},
): Encounter_Serialize => ({ round: 1, activeTokenId: null, combatants, ...overrides });
