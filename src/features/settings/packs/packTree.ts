import { flattenFolders, subtreeIds } from '../../entities/folderTree';
import type { Folder } from '../../entities/types';

export interface PackItem {
  id: string;
  name: string;
  folderId: string | null;
}

/** A line of a section: a folder (with the entries under it) or one entry. */
export type PackRow =
  | { kind: 'folder'; id: string; name: string; depth: number; ids: string[] }
  | { kind: 'item'; id: string; name: string; depth: number };

export type CheckState = 'checked' | 'unchecked' | 'mixed';

/** The lines of a section, entries without a folder first; only entries matching `query` show. */
export function packRows(items: PackItem[], folders: Folder[], query: string): PackRow[] {
  const needle = query.trim().toLowerCase();
  const matching = items.filter((i) => i.name.toLowerCase().includes(needle));
  const known = new Set(folders.map((f) => f.id));
  const directly = (folderId: string | null) =>
    matching.filter((i) => (i.folderId && known.has(i.folderId) ? i.folderId : null) === folderId);
  const item = (i: PackItem, depth: number): PackRow => ({
    kind: 'item',
    id: i.id,
    name: i.name,
    depth,
  });
  const rows = directly(null).map((i) => item(i, 0));
  for (const { folder, depth } of flattenFolders(folders)) {
    const inside = subtreeIds(folders, folder.id);
    const shown = matching.filter((i) => i.folderId && inside.has(i.folderId));
    if (shown.length === 0) continue;
    rows.push({
      kind: 'folder',
      id: folder.id,
      name: folder.name,
      depth,
      ids: shown.map((i) => i.id),
    });
    rows.push(...directly(folder.id).map((i) => item(i, depth + 1)));
  }
  return rows;
}

export function checkState(ids: readonly string[], selected: ReadonlySet<string>): CheckState {
  const count = ids.filter((id) => selected.has(id)).length;
  if (count === 0) return 'unchecked';
  return count === ids.length ? 'checked' : 'mixed';
}

/** Ticks everything in `ids`, or unticks it all when it was all ticked. */
export function toggled(selected: ReadonlySet<string>, ids: readonly string[]): Set<string> {
  const next = new Set(selected);
  const untick = checkState(ids, selected) === 'checked';
  for (const id of ids) {
    if (untick) next.delete(id);
    else next.add(id);
  }
  return next;
}
