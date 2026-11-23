import { useQueries } from '@tanstack/react-query';
import type { EntityType } from '../bindings';
import { entitiesQuery, useTrash } from '../features/entities/api';
import type { EntitySummary } from '../features/entities/types';

/** Types a description can link to: the ones with a section screen. */
export const MENTION_TYPES: EntityType[] = [
  'npc',
  'place',
  'item',
  'spell',
  'note',
  'rule',
  'faction',
  'quest',
  'journal',
];

/** Live entities of every linkable type, from the query cache. */
export function useMentionTargets(): EntitySummary[] {
  return useQueries({
    queries: MENTION_TYPES.map(entitiesQuery),
    combine: (results) => results.flatMap((r) => r.data ?? []),
  });
}

/** The current state of a mention's target: live, trashed, or unknown (null). */
export function useMentionTarget(id: string): { entity: EntitySummary; trashed: boolean } | null {
  const live = useMentionTargets().find((e) => e.id === id);
  const trashed = useTrash().data?.find((e) => e.id === id);
  if (live) return { entity: live, trashed: false };
  return trashed ? { entity: trashed, trashed: true } : null;
}
