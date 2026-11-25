import { folderBuilder } from '../../../test/builders';
import { checkState, packRows, toggled, type PackItem } from './packTree';

const item = (id: string, name: string, folderId: string | null = null): PackItem => ({
  id,
  name,
  folderId,
});

describe('packRows', () => {
  const act = folderBuilder({ id: 'act', name: 'Act 1', sort: 0 });
  const inner = folderBuilder({ id: 'inner', name: 'Inner', parentId: 'act', sort: 0 });
  const empty = folderBuilder({ id: 'empty', name: 'Empty', sort: 1 });
  const items = [
    item('a', 'Alpha'),
    item('b', 'Beta', 'act'),
    item('c', 'Gamma', 'inner'),
    item('d', 'Delta', 'gone'),
  ];

  it('lists loose entries first, then each folder with its entries', () => {
    const rows = packRows(items, [act, inner, empty], '');

    expect(rows.map((r) => [r.kind, r.id, r.depth])).toEqual([
      ['item', 'a', 0],
      ['item', 'd', 0],
      ['folder', 'act', 0],
      ['item', 'b', 1],
      ['folder', 'inner', 1],
      ['item', 'c', 2],
    ]);
  });

  it('lets a folder stand for every entry below it', () => {
    const rows = packRows(items, [act, inner], '');

    expect(rows.find((r) => r.id === 'act')).toMatchObject({ ids: ['b', 'c'] });
  });

  it('keeps only matching entries and the folders that still hold one', () => {
    const rows = packRows(items, [act, inner, empty], ' GAMMA ');

    expect(rows.map((r) => r.id)).toEqual(['act', 'inner', 'c']);
  });
});

describe('ticking', () => {
  it.each([
    [[], 'unchecked'],
    [['a'], 'mixed'],
    [['a', 'b'], 'checked'],
  ] as const)('shows %j of two as %s', (ticked, expected) => {
    expect(checkState(['a', 'b'], new Set(ticked))).toBe(expected);
  });

  it.each([
    [['a'], ['a', 'b']],
    [[], ['a', 'b']],
    [['a', 'b', 'x'], ['x']],
  ] as const)('toggling a group with %j ticked gives %j', (ticked, expected) => {
    expect([...toggled(new Set(ticked), ['a', 'b'])].sort()).toEqual(expected);
  });
});
