import type { Folder } from './types';

export interface FolderNode {
  folder: Folder;
  depth: number;
  /** Names from the top folder down to this one. */
  path: string[];
}

/** Folders in display order (parents before children, siblings by sort), with their depth. */
export function flattenFolders(folders: Folder[]): FolderNode[] {
  const children = new Map<string | null, Folder[]>();
  for (const f of folders) {
    const list = children.get(f.parentId) ?? [];
    list.push(f);
    children.set(f.parentId, list);
  }
  const out: FolderNode[] = [];
  const visit = (parentId: string | null, depth: number, path: string[]) => {
    const siblings = [...(children.get(parentId) ?? [])].sort(
      (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name),
    );
    for (const folder of siblings) {
      const here = [...path, folder.name];
      out.push({ folder, depth, path: here });
      visit(folder.id, depth + 1, here);
    }
  };
  visit(null, 0, []);
  return out;
}

/** The folder and all of its descendants, as ids. */
export function subtreeIds(folders: Folder[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** Ids of every ancestor of the given folders. */
export function ancestorIds(folders: Folder[], ofIds: Iterable<string>): Set<string> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out = new Set<string>();
  for (const id of ofIds) {
    let parent = byId.get(id)?.parentId;
    while (parent && !out.has(parent)) {
      out.add(parent);
      parent = byId.get(parent)?.parentId;
    }
  }
  return out;
}
