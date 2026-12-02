import type { Campaign_Serialize, GameSystem_Serialize } from '../bindings';

export const campaignFixture: Campaign_Serialize = {
  id: 'c1',
  name: 'The Drowned Lantern',
  locale: 'en',
  calendar: {
    months: [
      { name: 'January', days: 31 },
      { name: 'February', days: 28 },
    ],
    weekdays: ['Monday'],
    epochYear: 1,
  },
  gameTime: { year: 1, month: 1, day: 1, hour: 8, minute: 0 },
  weekday: 0,
  weather: null,
  statTemplateId: 't1',
  currency: 'gp',
  backgroundAssetId: null,
  folder: '/campaigns/The Drowned Lantern',
  createdAt: 'now',
  updatedAt: 'now',
};

/** What the core serves for a system that declares no rarities. */
export const defaultRarities: GameSystem_Serialize['rarities'] = [
  { key: 'common', label: 'Common', color: 'sage' },
  { key: 'uncommon', label: 'Uncommon', color: 'green' },
  { key: 'rare', label: 'Rare', color: 'blue' },
  { key: 'very_rare', label: 'Very rare', color: 'violet' },
  { key: 'legendary', label: 'Legendary', color: 'amber' },
  { key: 'artifact', label: 'Artifact', color: 'rose' },
];

const systemOf = (id: string, name: string, fields: GameSystem_Serialize['fields']) => ({
  format: 'taleward-system',
  formatVersion: 2,
  id,
  name,
  version: '1.0.0',
  author: 'Taleward',
  license: 'CC-BY-4.0',
  fields,
  groups: [],
  conditions: [],
  rarities: defaultRarities,
});

export const dnd5eSystem = systemOf('dnd5e', 'D&D 5e', [
  { key: 'hp_max', label: 'HP max', type: 'number', role: 'hp' },
  { key: 'ac', label: 'AC', type: 'number' },
  { key: 'init', label: 'Initiative', type: 'modifier', role: 'initiative' },
  { key: 'str', label: 'STR', type: 'number', group: 'Abilities' },
  { key: 'dex', label: 'DEX', type: 'number', group: 'Abilities' },
  { key: 'speed', label: 'Speed', type: 'text' },
  { key: 'hit_dice', label: 'Hit dice', type: 'dice' },
  { key: 'legendary', label: 'Legendary', type: 'bool' },
]);

export const genericSystem = systemOf('generic', 'Generic', [
  { key: 'health', label: 'Health', type: 'number', role: 'hp' },
  { key: 'speed', label: 'Pace', type: 'text' },
  { key: 'threat', label: 'Threat', type: 'modifier' },
]);
