import type {
  Asset_Serialize,
  BrokenSystem,
  GameSystem_Serialize,
  StatField_Serialize,
  SystemSummary,
  ExtraBox,
  NpcData_Serialize,
  QuestData_Serialize,
  SpellKind,
  Entity_Serialize,
  EntitySummary_Serialize,
  Folder_Serialize,
  Event_Serialize,
  JournalDate,
  GuidedStep_Serialize,
  SystemGroup,
} from '../bindings';
import { docToText } from '../features/entities/doc';
import { defaultRarities } from './fixtures';

let counter = 0;
const nextId = (prefix: string) => `${prefix}${++counter}`;

export function noteBuilder(overrides: Partial<Entity_Serialize> = {}): Entity_Serialize {
  return {
    id: nextId('n'),
    type: 'note',
    name: 'Harbor rumours',
    imageAssetId: null,
    body: null,
    bodyText: null,
    data: { type: 'note' },
    links: [],
    folderId: null,
    favorite: false,
    sort: 0,
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

export function folderBuilder(overrides: Partial<Folder_Serialize> = {}): Folder_Serialize {
  return {
    id: nextId('f'),
    scope: 'note',
    name: 'Folder',
    parentId: null,
    sort: 0,
    ...overrides,
  };
}

export function assetBuilder(overrides: Partial<Asset_Serialize> = {}): Asset_Serialize {
  const id = overrides.id ?? nextId('a');
  return {
    id,
    sha256: `${id}`.padEnd(64, '0'),
    fileName: `assets/${id}.png`,
    name: `${id}.png`,
    mime: 'image/png',
    width: 768,
    height: 1024,
    createdAt: '2026-01-01T00:00:00Z',
    usedBy: 0,
    sizeBytes: 214 * 1024,
    path: `/c/assets/${id}.png`,
    thumb256: `/c/assets/thumbs/${id}_256.webp`,
    thumb768: `/c/assets/thumbs/${id}_768.webp`,
    ...overrides,
  };
}

export const summaryOf = ({
  id,
  type,
  name,
  imageAssetId,
  folderId,
  favorite,
  sort,
  data,
  deletedAt,
  updatedAt,
  body,
}: Entity_Serialize): EntitySummary_Serialize => ({
  id,
  type,
  name,
  imageAssetId,
  folderId,
  favorite,
  sort,
  data,
  deletedAt,
  updatedAt,
  // Mirrors the core: first non-empty line of the description (length cap not needed in tests).
  excerpt:
    docToText(body)
      .split('\n')
      .find((line) => line.trim())
      ?.trim() ?? '',
});

export const fieldBuilder = (
  key: string,
  overrides: Partial<StatField_Serialize> = {},
): StatField_Serialize => ({ key, label: key.toUpperCase(), type: 'number', ...overrides });

/** A number field computed from `formula`. */
export const computedField = (
  key: string,
  formula: string,
  overrides: Partial<StatField_Serialize> = {},
): StatField_Serialize => ({ ...fieldBuilder(key, overrides), formula });

/** A format v3 system: ordered groups, with fields pointing at group ids. */
export const groupedSystemBuilder = (
  groups: SystemGroup[],
  fields: StatField_Serialize[],
  overrides: Partial<GameSystem_Serialize> = {},
) => ({ ...systemBuilder({ formatVersion: 3, fields, ...overrides }), groups });

export function systemBuilder(overrides: Partial<GameSystem_Serialize> = {}): GameSystem_Serialize {
  return {
    format: 'taleward-system',
    formatVersion: 2,
    id: 'seventh-tide',
    name: 'Seventh Tide 2e',
    version: '0.3.1',
    author: 'lantern_crew',
    license: 'CC-BY-SA-4.0',
    fields: [fieldBuilder('wounds', { role: 'hp' }), fieldBuilder('panache'), fieldBuilder('wits')],
    groups: [],
    conditions: [],
    rarities: defaultRarities,
    ...overrides,
  };
}

export const summaryOfSystem = (
  { id, name, version, author, license }: GameSystem_Serialize,
  origin: SystemSummary['origin'] = 'library',
): SystemSummary => ({ id, name, version, author, license, origin });

export const brokenBuilder = (overrides: Partial<BrokenSystem> = {}): BrokenSystem => ({
  file: 'old.taleward-system.json',
  reason: 'Not valid JSON.',
  ...overrides,
});
export const npcData = (data: Partial<NpcData_Serialize> = {}): Entity_Serialize['data'] => ({
  type: 'npc',
  stats: {},
  extra_boxes: [] as ExtraBox[],
  notes_attacks: '',
  notes_spells: '',
  notes_gear: '',
  ...data,
});

export const npcBuilder = (
  overrides: Partial<Entity_Serialize> = {},
  data: Partial<NpcData_Serialize> = {},
) => noteBuilder({ type: 'npc', name: 'Sera Vantolle', data: npcData(data), ...overrides });

export const spellBuilder = (spellKind: SpellKind, overrides: Partial<Entity_Serialize> = {}) =>
  noteBuilder({
    type: 'spell',
    name: 'Boarding cutlass',
    data: {
      type: 'spell',
      spell_kind: spellKind,
      range: null,
      area: null,
      duration: null,
      damage: null,
      concentration: false,
      higher_levels: null,
    },
    ...overrides,
  });

export const itemBuilder = (overrides: Partial<Entity_Serialize> = {}) =>
  noteBuilder({
    type: 'item',
    name: 'Tide key',
    data: {
      type: 'item',
      rarity: 'common',
      value: null,
      weight: null,
      attack: null,
      range: null,
      attack_bonus: null,
      in_party_chest: false,
    },
    ...overrides,
  });

export const placeBuilder = (overrides: Partial<Entity_Serialize> = {}) =>
  noteBuilder({
    type: 'place',
    name: 'Gullhaven',
    data: { type: 'place', place_kind: 'standard' },
    ...overrides,
  });

export const ruleBuilder = (overrides: Partial<Entity_Serialize> = {}) =>
  noteBuilder({ type: 'rule', name: 'Flanking', data: { type: 'rule' }, ...overrides });

export const factionBuilder = (overrides: Partial<Entity_Serialize> = {}) =>
  noteBuilder({
    type: 'faction',
    name: 'Lantern Wardens',
    data: { type: 'faction', color: 'blue', motto: '' },
    ...overrides,
  });

export const questBuilder = (
  data: Partial<QuestData_Serialize> = {},
  overrides: Partial<Entity_Serialize> = {},
) =>
  noteBuilder({
    type: 'quest',
    name: 'Debts in Saltmarket',
    data: {
      type: 'quest',
      category: 'main',
      status: 'active',
      objectives: [],
      reward: '',
      xp: null,
      ...data,
    },
    ...overrides,
  });

export const journalBuilder = (date: JournalDate, overrides: Partial<Entity_Serialize> = {}) =>
  noteBuilder({
    type: 'journal',
    name: 'The bells',
    data: { type: 'journal', date },
    ...overrides,
  });

export const eventBuilder = (overrides: Partial<Event_Serialize> = {}): Event_Serialize => ({
  id: nextId('ev'),
  gameDate: { year: 1, month: 1, day: 1, hour: 0, minute: 0 },
  title: 'Fall of the keep',
  body: null,
  kind: 'history',
  ...overrides,
});

/** The seven guided-path steps with every field empty, in order. */
export const emptyGuidedSteps = (): GuidedStep_Serialize[] => {
  const blank = () => ({ name: '', text: '' });
  return [
    { step: 'setting', ...blank() },
    { step: 'incident', ...blank() },
    { step: 'backstory', ...blank() },
    { step: 'antagonist', name: '', look: '', motivation: '' },
    { step: 'hooks', ...blank() },
    { step: 'fork', outcomes: [blank(), blank()] },
    { step: 'dungeon', name: '', rooms: [blank(), blank(), blank(), blank(), blank()] },
  ];
};
