import type { EntityType, SearchHit } from '../../bindings';

const TYPE_ORDER: EntityType[] = [
  'npc',
  'place',
  'item',
  'spell',
  'note',
  'rule',
  'quest',
  'faction',
  'journal',
];

export interface HitGroup {
  type: EntityType;
  hits: SearchHit[];
}

/** Groups hits by type in the fixed section order, keeping the rank order inside each group. */
export function groupHits(hits: SearchHit[]): HitGroup[] {
  return TYPE_ORDER.map((type) => ({ type, hits: hits.filter((h) => h.type === type) })).filter(
    (g) => g.hits.length > 0,
  );
}
