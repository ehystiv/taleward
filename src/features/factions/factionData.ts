import type { EntityData_Serialize, FactionData_Serialize } from '../../bindings';

export const emptyFactionData: FactionData_Serialize = { color: 'blue', motto: '' };

/** The faction part of an entity's `data`, with defaults for anything missing. */
export const factionDataOf = (data: EntityData_Serialize): FactionData_Serialize =>
  data.type === 'faction' ? { ...emptyFactionData, ...data } : emptyFactionData;
