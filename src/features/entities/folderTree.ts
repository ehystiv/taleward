import type { Folder } from './types';

export interface FolderNode {
  folder: Folder;
  depth: number;
  /** Names from the top folder down to this one. */
  path: string[];
}

const bySort = (a: Folder, b: Folder) =>
  (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name);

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
    const siblings = [...(children.get(parentId) ?? [])].sort(bySort);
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

export interface FolderMove {
  id: string;
  parentId: string | null;
  afterId: string | null;
  beforeId: string | null;
}

/** Droppable ids of a folder row: onto it (nest), and the gaps before and after it (reorder). */
export const folderDrop = {
  onto: (id: string | null) => `folder:${id ?? 'root'}`,
  before: (id: string) => `folder-before:${id}`,
  after: (id: string) => `folder-after:${id}`,
};
export const folderDragId = (id: string) => `folder-drag:${id}`;

/** The move_folder arguments for dropping folder `activeId` on the droppable `overId`, or null for a no-op. */
export function folderMoveOnDrop(
  folders: Folder[],
  activeId: string,
  overId: string,
): FolderMove | null {
  const [kind, target] = [
    overId.slice(0, overId.indexOf(':')),
    overId.slice(overId.indexOf(':') + 1),
  ];
  if (target === activeId) return null;
  const byId = new Map(folders.map((f) => [f.id, f]));
  const siblingsOf = (parentId: string | null) =>
    folders.filter((f) => f.parentId === parentId && f.id !== activeId).sort(bySort);
  if (kind === 'folder') {
    return {
      id: activeId,
      parentId: target === 'root' ? null : target,
      afterId: null,
      beforeId: null,
    };
  }
  const anchor = byId.get(target);
  if (!anchor) return null;
  const siblings = siblingsOf(anchor.parentId);
  if (kind === 'folder-after') {
    return { id: activeId, parentId: anchor.parentId, afterId: anchor.id, beforeId: null };
  }
  const index = siblings.findIndex((f) => f.id === anchor.id);
  return {
    id: activeId,
    parentId: anchor.parentId,
    afterId: siblings[index - 1]?.id ?? null,
    beforeId: anchor.id,
  };
}
