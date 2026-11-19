import { folderBuilder } from '../../test/builders';
import { ancestorIds, flattenFolders, subtreeIds } from './folderTree';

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
