import type { EntityData_Serialize, ItemData_Serialize, Rarity } from '../../bindings';
import { formatModifier } from '../npcs/stats';

export const rarities: Rarity[] = [
  'common',
  'uncommon',
  'rare',
  'very_rare',
  'legendary',
  'artifact',
];

export const emptyItemData: ItemData_Serialize = {
  rarity: null,
  value: null,
  weight: null,
  attack: null,
  range: null,
  attack_bonus: null,
  in_party_chest: false,
};

/** The item part of an entity's `data`, with defaults for anything missing. */
export const itemDataOf = (data: EntityData_Serialize): ItemData_Serialize =>
  data.type === 'item' ? { ...emptyItemData, ...data } : emptyItemData;

/** The rarity's theme color, e.g. `very_rare` is `--rarity-very-rare`. */
export const rarityColor = (rarity: Rarity) => `var(--rarity-${rarity.replace('_', '-')})`;

export interface Parsed {
  ok: boolean;
  value: number | null;
}

const NON_NEGATIVE = /^\d+(\.\d+)?$/;
const SIGNED_INTEGER = /^[+-]?\d+$/;

function parseWith(pattern: RegExp, text: string): Parsed {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  return pattern.test(trimmed) ? { ok: true, value: Number(trimmed) } : { ok: false, value: null };
}

/** A non-negative decimal such as "0.5"; empty text means no value. */
export const parseAmount = (text: string) => parseWith(NON_NEGATIVE, text);

/** A whole number such as "+3" or "-1"; empty text means no value. */
export const parseBonus = (text: string) => parseWith(SIGNED_INTEGER, text);

export const amountText = (n: number | null) => (n === null ? '' : String(n));
export const bonusText = (n: number | null) => (n === null ? '' : formatModifier(n));
