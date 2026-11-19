import type { EntityData_Serialize, EntityLink, NpcData_Serialize } from '../../bindings';
import type { EntitySummary } from '../entities/types';

export const emptyNpcData: NpcData_Serialize = {
  stats: {},
  extra_boxes: [],
  notes_attacks: '',
  notes_spells: '',
  notes_gear: '',
};

/** The NPC part of an entity's `data`, with defaults for anything missing. */
export const npcDataOf = (data: EntityData_Serialize | { type: 'npc' }): NpcData_Serialize =>
  data.type === 'npc' ? { ...emptyNpcData, ...data } : emptyNpcData;

export interface LinkedLists {
  attacks: EntitySummary[];
  spells: EntitySummary[];
  gear: EntitySummary[];
}

/** Splits an NPC's links by what they point at; links to entities not in `targets` are skipped. */
export function linkedLists(links: EntityLink[], targets: EntitySummary[]): LinkedLists {
  const byId = new Map(targets.map((e) => [e.id, e]));
  const lists: LinkedLists = { attacks: [], spells: [], gear: [] };
  for (const link of [...links].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))) {
    const target = byId.get(link.toId);
    if (!target) continue;
    if (link.kind === 'has_item') lists.gear.push(target);
    else if (target.data.type === 'spell' && target.data.spell_kind === 'weapon')
      lists.attacks.push(target);
    else lists.spells.push(target);
  }
  return lists;
}

/** One entry per non-empty line of a free-text note. */
export const noteLines = (text: string) => text.split('\n').filter((line) => line.trim() !== '');
