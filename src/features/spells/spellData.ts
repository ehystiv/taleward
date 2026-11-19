import type { EntityData_Serialize, SpellData_Serialize, SpellKind } from '../../bindings';

export const spellKinds: SpellKind[] = ['weapon', 'spell', 'ability'];

export const emptySpellData: SpellData_Serialize = {
  spell_kind: 'spell',
  range: null,
  area: null,
  duration: null,
  damage: null,
  concentration: false,
  higher_levels: null,
};

/** The weapon/spell part of an entity's `data`, with defaults for anything missing. */
export const spellDataOf = (data: EntityData_Serialize): SpellData_Serialize =>
  data.type === 'spell' ? { ...emptySpellData, ...data } : emptySpellData;
