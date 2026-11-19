import { arrayMove } from '@dnd-kit/sortable';
import type { EntitySummary } from '../../features/entities/types';

export interface MovePlacement {
  folderId: string | null;
  afterId: string | null;
  beforeId: string | null;
}

/** Where `activeId` lands in `list` when dropped on `overId`, as neighbours for move_entity. */
export function placementAfterDrop(
  list: EntitySummary[],
  activeId: string,
  overId: string,
): MovePlacement | null {
  const from = list.findIndex((e) => e.id === activeId);
  const to = list.findIndex((e) => e.id === overId);
  const moved = list[from];
  if (!moved || to < 0 || from === to) return null;
  const next = arrayMove(list, from, to);
  return {
    folderId: moved.folderId,
    afterId: next[to - 1]?.id ?? null,
    beforeId: next[to + 1]?.id ?? null,
  };
}

/** Manual order only makes sense when every card shares one folder (sort is per folder). */
export function isReorderable(list: EntitySummary[]): boolean {
  return list.every((e) => e.folderId === list[0]?.folderId);
}
