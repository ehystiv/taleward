import { folderBuilder } from '../../test/builders';
import { ancestorIds, flattenFolders, folderMoveOnDrop, subtreeIds } from './folderTree';

const lore = folderBuilder({ id: 'lore', name: 'Lore', sort: 2 });
const maps = folderBuilder({ id: 'maps', name: 'Maps', sort: 1 });
const myths = folderBuilder({ id: 'myths', name: 'Myths', parentId: 'lore' });
const gods = folderBuilder({ id: 'gods', name: 'Gods', parentId: 'myths' });
const folders = [lore, maps, myths, gods];

describe('folder tree helpers', () => {
  it('flattens parents before children, siblings by sort, with depth and path', () => {
    expect(flattenFolders(folders).map((n) => [n.folder.id, n.depth, n.path.join('/')])).toEqual([
      ['maps', 0, 'Maps'],
      ['lore', 0, 'Lore'],
      ['myths', 1, 'Lore/Myths'],
      ['gods', 2, 'Lore/Myths/Gods'],
    ]);
  });

  it('collects a folder with all its descendants', () => {
    expect([...subtreeIds(folders, 'lore')].sort()).toEqual(['gods', 'lore', 'myths']);
    expect([...subtreeIds(folders, 'maps')]).toEqual(['maps']);
  });

  it('collects the ancestors of folders', () => {
    expect([...ancestorIds(folders, ['gods'])].sort()).toEqual(['lore', 'myths']);
    expect(ancestorIds(folders, ['maps']).size).toBe(0);
  });
});

describe('folderMoveOnDrop', () => {
  const siblings = [
    folderBuilder({ id: 'x', name: 'X', sort: 1 }),
    folderBuilder({ id: 'y', name: 'Y', sort: 2 }),
    folderBuilder({ id: 'z', name: 'Z', sort: 3 }),
  ];

  it.each([
    ['onto a folder', 'x', 'folder:z', { parentId: 'z', afterId: null, beforeId: null }],
    ['onto the root row', 'x', 'folder:root', { parentId: null, afterId: null, beforeId: null }],
    [
      'between two folders',
      'z',
      'folder-before:y',
      { parentId: null, afterId: 'x', beforeId: 'y' },
    ],
    [
      'before the first folder',
      'z',
      'folder-before:x',
      { parentId: null, afterId: null, beforeId: 'x' },
    ],
    [
      'after the last folder',
      'x',
      'folder-after:z',
      { parentId: null, afterId: 'z', beforeId: null },
    ],
  ])('drops %s', (_name, active, over, expected) => {
    expect(folderMoveOnDrop(siblings, active, over)).toEqual({ id: active, ...expected });
  });

  it.each(['folder:x', 'folder-before:x', 'folder-after:x', 'folder-before:missing'])(
    'ignores a drop on %s',
    (over) => {
      expect(folderMoveOnDrop(siblings, 'x', over)).toBeNull();
    },
  );
});
