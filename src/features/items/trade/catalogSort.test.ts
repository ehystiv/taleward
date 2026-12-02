import { itemBuilder, summaryOf } from '../../../test/builders';
import { catalogOf } from './catalogSort';

const item = (name: string, rarity: string | null, value: number | null) => {
  const base = itemBuilder({ name });
  return summaryOf({ ...base, data: { ...base.data, rarity, value } as typeof base.data });
};

const items = [
  item('Rope', 'common', 12),
  item('Lantern', 'rare', 400),
  item('Plain rock', null, null),
  item('Amulet', 'legendary', 150),
  item('Key', 'common', null),
];

const defaultKeys = ['common', 'uncommon', 'rare', 'very_rare', 'legendary', 'artifact'];
const names = (list: ReturnType<typeof catalogOf>) => list.map((i) => i.name);

describe('catalogOf', () => {
  it.each([
    ['name', ['Amulet', 'Key', 'Lantern', 'Plain rock', 'Rope']],
    ['value', ['Key', 'Plain rock', 'Rope', 'Amulet', 'Lantern']],
    ['rarity', ['Key', 'Rope', 'Lantern', 'Amulet', 'Plain rock']],
  ] as const)('sorts by %s', (sort, expected) => {
    expect(names(catalogOf(items, '', sort, defaultKeys))).toEqual(expected);
  });

  it('filters by name ignoring case and keeps the source list intact', () => {
    expect(names(catalogOf(items, ' LAN ', 'name', defaultKeys))).toEqual(['Lantern']);
    expect(names(items)).toHaveLength(5);
  });
});

describe('catalogOf by rarity with the rarities of a system', () => {
  const systemOrder = ['junk', 'common', 'relic'];
  const withRarity = (name: string, rarity: string | null) => {
    const base = itemBuilder({ name });
    return summaryOf({ ...base, data: { ...base.data, rarity } as typeof base.data });
  };

  it('sorts by system order, then orphans by raw key, then items without rarity', () => {
    const list = [
      withRarity('Plain', null),
      withRarity('Zed', 'zeta'),
      withRarity('Relic item', 'relic'),
      withRarity('Odd', 'alpha'),
      withRarity('Junk b', 'junk'),
      withRarity('Junk a', 'junk'),
    ];

    expect(names(catalogOf(list, '', 'rarity', systemOrder))).toEqual([
      'Junk a',
      'Junk b',
      'Relic item',
      'Odd',
      'Zed',
      'Plain',
    ]);
  });
});

describe('catalogOf while the rarities load', () => {
  it('keeps the list order instead of ranking by name', () => {
    const list = ['Zed', 'Amulet'].map((name) => item(name, 'common', 1));

    expect(names(catalogOf(list, '', 'rarity', undefined))).toEqual(['Zed', 'Amulet']);
  });
});
