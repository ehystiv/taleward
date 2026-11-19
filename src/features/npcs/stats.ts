import type { FieldType, GameSystem, StatField, StatValue } from '../../bindings';

export type Stats = Record<string, StatValue>;
export type StatError = 'integer' | 'modifier' | 'dice';
export type StatParse = { ok: true; value: StatValue } | { ok: false; error: StatError };

const INTEGER = /^[+-]?\d+$/;
const DICE_TERM = /^(\d*d\d+|\d+)$/i;

/** Dice notation: terms like "2d6", "d20" or "3" joined by + or -, e.g. "2d6+3". */
export function isValidDice(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  return compact.split(/[+-]/).every((term) => DICE_TERM.test(term));
}

/** An explicit sign, as modifiers are always shown. */
export const formatModifier = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** The editable text of a stored value. */
export function statInputText(type: FieldType, value: StatValue | undefined): string {
  if (value === undefined || value === null || type === 'bool') return '';
  if (type === 'modifier' && typeof value === 'number') return formatModifier(value);
  return String(value);
}

/** Turns what the user typed into the stored value; empty text clears the stat. */
export function parseStatInput(type: FieldType, text: string): StatParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  switch (type) {
    case 'number':
    case 'modifier':
      return INTEGER.test(trimmed)
        ? { ok: true, value: Number(trimmed) }
        : { ok: false, error: type === 'number' ? 'integer' : 'modifier' };
    case 'dice':
      return isValidDice(trimmed) ? { ok: true, value: trimmed } : { ok: false, error: 'dice' };
    default:
      return { ok: true, value: text };
  }
}

/** Display text of a stored value; booleans are the caller's to translate. */
export function formatStat(type: FieldType, value: StatValue): string {
  return type === 'modifier' && typeof value === 'number' ? formatModifier(value) : String(value);
}

export const hasValue = (value: StatValue | undefined): value is Exclude<StatValue, null> =>
  value !== undefined && value !== null && value !== '';

export const fieldWithRole = (system: GameSystem, role: 'hp' | 'initiative') =>
  system.fields.find((f) => f.role === role);

/** Stored stats whose key the system does not define. */
export function otherStats(system: GameSystem, stats: Stats): [string, StatValue][] {
  const known = new Set(system.fields.map((f) => f.key));
  return Object.entries(stats).filter(([key, value]) => !known.has(key) && hasValue(value));
}

export interface FieldGroup {
  /** Null for fields outside any group. */
  group: string | null;
  fields: StatField[];
}

/** Role fields are shown as boxes; the rest are grouped by label in first-seen order. */
export function plainFieldGroups(system: GameSystem): FieldGroup[] {
  const groups: FieldGroup[] = [];
  for (const field of system.fields.filter((f) => !f.role)) {
    const group = field.group ?? null;
    const found = groups.find((g) => g.group === group);
    if (found) found.fields.push(field);
    else groups.push({ group, fields: [field] });
  }
  return groups;
}
