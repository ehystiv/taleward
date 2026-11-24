import type { Rarity } from '../../../bindings';
import { itemBuilder, summaryOf } from '../../../test/builders';
import { catalogOf } from './catalogSort';

const item = (name: string, rarity: Rarity | null, value: number | null) => {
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

const names = (list: ReturnType<typeof catalogOf>) => list.map((i) => i.name);

describe('catalogOf', () => {
  it.each([
    ['name', ['Amulet', 'Key', 'Lantern', 'Plain rock', 'Rope']],
    ['value', ['Key', 'Plain rock', 'Rope', 'Amulet', 'Lantern']],
    ['rarity', ['Key', 'Rope', 'Lantern', 'Amulet', 'Plain rock']],
  ] as const)('sorts by %s', (sort, expected) => {
    expect(names(catalogOf(items, '', sort))).toEqual(expected);
  });

  it('filters by name ignoring case and keeps the source list intact', () => {
    expect(names(catalogOf(items, ' LAN ', 'name'))).toEqual(['Lantern']);
    expect(names(items)).toHaveLength(5);
  });
});
